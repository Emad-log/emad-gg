import '@fontsource/inter/latin-500.css'; // the section tabs; every page's type is printed into its baked image
import './style.css';

import * as THREE from 'three';
import { Book, DIM, TUNE } from './book.js';
import { buildEnvironment, KEY_DIR } from './env.js';
import * as TX from './textures.js';
// The pages are drawn ahead of time (tools/bake.mjs) and shipped as images:
// drawing them in the visitor's browser took seconds of main-thread time,
// which is what stalled the first turn of every page.
import BAKED from './baked/pages.json';
const BAKED_URL = import.meta.glob('./baked/*.webp', { eager: true, query: '?url', import: 'default' });
import { makeDesk } from './desk.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { ENTRIES, RESEARCH, SECTIONS, TABS, PERSON, LINKS } from './content.js';
import { Thumb } from './hand.js';
import { makeHoloMask, makeHoloMask2, makeInsideFrontMask, makeChipMask, makeBackMask, THERMO, VLI } from './holo.js';

// boot timings (ms since navigation), read by the tools: window.__passport.boot
const BOOT = {}; const mark = (k) => { BOOT[k] = Math.round(performance.now()); };
const coverFoil = TX.loadCoverFoil().catch(() => null); // the cover's foil artwork: fetched while the room and desk are built
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const params = new URLSearchParams(location.search);
const STILL = params.has('still'); // screenshot mode: no idle sway, no auto-open
const IDS = params.has('ids');     // test only: every sheet face a flat colour of its own, so a frame can be asked which pages it shows

const MAX_SPREAD = 5;

// ---------------------------------------------------------------------------
// boot

// --- page images: fetched and decoded off the main thread, in the order the
// book is read, then handed to the GPU one per frame (see uploadOne)
// Decoding to an ImageBitmap keeps the work off the main thread, but the page
// has to come out the right way up in every browser: ask for a flipped bitmap
// and check that this browser really flips one made from a file (older Safari
// ignores the option). If it does not, a plain <img> is decoded instead.
const FLIP_OK = params.has('nobitmap') ? Promise.resolve(false) : (async () => { // (?nobitmap: test only, forces the <img> path older browsers take)
  try {
    const c = document.createElement('canvas'); c.width = 1; c.height = 2;
    const g = c.getContext('2d'); g.fillStyle = '#f00'; g.fillRect(0, 0, 1, 1); g.fillStyle = '#00f'; g.fillRect(0, 1, 1, 1);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    const bmp = await createImageBitmap(blob, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    g.clearRect(0, 0, 1, 2); g.drawImage(bmp, 0, 0); bmp.close();
    const d = g.getImageData(0, 0, 1, 1).data;
    return d[2] > 200 && d[0] < 50; // the blue row is on top now
  } catch { return false; }
})();
async function decodeImage(url) {
  if (await FLIP_OK) {
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error('page image ' + r.status);
      return { image: await createImageBitmap(await r.blob(), { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }), flipY: false };
    } catch { /* (a host that serves the file under an odd type, say: let <img> have a go) */ }
  }
  const img = new Image(); img.decoding = 'async'; img.src = url; await img.decode();
  return { image: img, flipY: true };
}
// An image is baked as a few horizontal strips (tools/bake.mjs). Each strip is
// a job here; `img` is the whole image they fill: { w, h, parts, srgb, apply }
// (`apply` hands the finished texture to its materials; boot() sets it).
const loadQ = [], uploads = []; let loadingN = 0, loadsLeft = 0;
function queueImage(img, spread) {
  img.left = img.parts.length; img.tex = null; img.apply = null;
  for (const part of img.parts) { loadQ.push({ url: BAKED_URL['./baked/' + part.file], part, img, spread, tries: 0 }); loadsLeft++; }
  return img;
}
function pumpLoads() {
  while (loadingN < 4 && loadQ.length) {
    const job = loadQ.shift(); loadingN++;
    decodeImage(job.url).then((d) => { uploads.push({ job, ...d }); }, () => {
      // a dropped connection: try again a few times, then leave the page its preview
      if (++job.tries < 4) setTimeout(() => { loadQ.unshift(job); pumpLoads(); }, 1200 * job.tries); else loadsLeft--;
    }).finally(() => { loadingN--; pumpLoads(); });
  }
}
// the pages the visitor is heading for jump the queue
function loadFirst(spread) { loadQ.sort((a, b) => Math.abs(a.spread - spread) - Math.abs(b.spread - spread)); }
const pagesLoaded = () => loadsLeft === 0;
// Every image is asked for the moment the script runs, in the order the book
// is read (name: the spread it is first seen on), while the room, desk and
// cover are still being built.
const IMAGES = {};
for (const [name, spread] of [['insideFront', 1], ['data', 1], ['relief', 1], ['contents', 2], ['p0', 2], ['p1', 3], ['p2', 3], ['p3', 4], ['p4', 4], ['p5', 5], ['research', 5], ['blankR', 6], ['blankV', 6], ['insideBack', 6]]) {
  const b = name === 'relief' ? BAKED.relief : BAKED.pages[name];
  IMAGES[name] = queueImage({ w: b.w, h: b.h, parts: b.parts, srgb: name !== 'relief' }, spread);
}
pumpLoads();
// the little preview each page shows until its image arrives (inlined in the manifest)
const THUMBS = Promise.all(Object.entries(BAKED.pages).map(([name, b]) => {
  const img = new Image(); img.src = b.thumb;
  return img.decode().then(() => [name, img], () => [name, null]);
})).then(Object.fromEntries);

const canvasEl = document.getElementById('scene');
// the canvas spans the large viewport (under Safari's translucent bars), so
// size and pointer maths follow the canvas, not window.innerHeight
function viewW() { return canvasEl.clientWidth || innerWidth; }
function viewH() { return canvasEl.clientHeight || innerHeight; }
const renderer = new THREE.WebGLRenderer({ canvas: canvasEl, antialias: true, alpha: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 0.8; // (0.74 on the dark desk: pages overexposed; on white they read a little dull and yellow)
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(26, 1, 6, 400); // near 6: nothing sits closer, and sheets 0.04 mm apart get three times the depth precision
scene.add(camera);
// The page is white, so the book is drawn on a transparent background and
// laid over white at the very end. (Tone mapping and the colour grade belong
// to the book; a white page is not "exposed" to anything and must stay
// #ffffff.) The pipeline: render with alpha, un-premultiply so the tone
// mapping sees true colours, tone map, then grade the book and composite it
// over white. ?nodof is kept as a name for "no post-processing" in the tools.
const useDOF = !params.has('nodof') && !IDS;
let composer = null;
if (useDOF) {
  // The composer renders into its own target, where the canvas's antialias
  // flag does not apply: without samples every fine line aliased, and the
  // stack of sub-pixel sheet edges beat into a braid. Give it 4x MSAA.
  const rt = new THREE.WebGLRenderTarget(viewW() * renderer.getPixelRatio(), viewH() * renderer.getPixelRatio(), { type: THREE.HalfFloatType, samples: 4 });
  composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  const FSQ_VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }';
  composer.addPass(new ShaderPass({
    uniforms: { tDiffuse: { value: null } },
    vertexShader: FSQ_VERT,
    fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv;
      void main() { vec4 c = texture2D( tDiffuse, vUv ); gl_FragColor = vec4( c.a > 0.0 ? c.rgb / c.a : vec3( 0.0 ), c.a ); }`,
  }));
  composer.addPass(new OutputPass());
  composer.addPass(new ShaderPass({
    uniforms: { tDiffuse: { value: null } },
    vertexShader: FSQ_VERT,
    fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv;
      void main() {
        vec4 c = texture2D( tDiffuse, vUv );
        // phone-photo grade for the book: a little more colour and a gentle S-curve
        float lum = dot( c.rgb, vec3( 0.299, 0.587, 0.114 ) );
        c.rgb = mix( vec3( lum ), c.rgb, 1.16 );
        c.rgb = clamp( c.rgb, 0.0, 1.0 );
        c.rgb = c.rgb * c.rgb * ( 3.0 - 2.0 * c.rgb ) * 0.35 + c.rgb * 0.65;
        // over white: the book where it is, the soft shadow where it is dark, pure white elsewhere
        gl_FragColor = vec4( mix( vec3( 1.0 ), c.rgb, c.a ), 1.0 );
      }`,
  }));
}

// Where does the EMAD foil look in the closed, held pose? Put the window slit
// just there so a grazing flare crosses part of the word.
// The book lies on a desk. tilt = camera elevation away from straight down
// (bigger shows more page edge); spin = the book's turn on the desk.
// White version: the book faces the camera square on in every state (closed,
// open, turned), with no tilt, spin or sway, so it is aligned and centred.
const POSE = { tiltRead: 0, tiltReadTurned: 0, tilt: 0, tiltOpen: 0, tiltTurned: 0, spinClosed: 0, spinOpen: 0, spinTurned: 0, tiltPhone: 0, spinPhone: 0, tiltOpenPhone: 0, tiltTurnedPhone: 0 };
function closedFoilReflection() {
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -POSE.tilt)
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), POSE.spinClosed));
  const n = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
  const p = new THREE.Vector3(3.3, 4.3, 0.25).applyQuaternion(q); // the 'D' of EMAD
  const v = p.sub(new THREE.Vector3(0, 0, 58)).normalize();
  return v.reflect(n).normalize();
}
// Where does the data page look on the identity spread? Put the mullioned
// window there, so the laminate shows it as a distinct, warped reflection
// over the upper right of the page (ghost image side), clear of the fields.
function identityReflection(lx, ly) {
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -POSE.tiltTurned)
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -Math.PI / 2 + POSE.spinTurned))
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -(Math.PI - DIM.openAngle) / 2));
  const n = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
  const p = new THREE.Vector3(lx, ly, 0).applyQuaternion(q);
  const v = p.sub(new THREE.Vector3(0, 0, 58)).normalize();
  return v.reflect(n).normalize();
}
const WIN_DIR = identityReflection(0.9, 6.3);
mark('script');
const env = buildEnvironment(renderer, { slitDir: closedFoilReflection(), winDir: WIN_DIR });
mark('env');
// The same window, evaluated analytically in the laminate shader so its
// reflection keeps crisp edges and mullions (a prefiltered env map smears a
// window this small into a haze). Frame vectors are world space.
const WIN = (() => {
  const c = WIN_DIR.clone();
  const r = new THREE.Vector3(0, 1, 0).cross(c).normalize().applyAxisAngle(c, 0.12);
  const u = c.clone().cross(r).normalize();
  return { c, r, u };
})();
// The glare: one soft overhead light, steered. Wherever the pointer is, or
// however the phone is tilted, its reflection falls at the matching spot on
// the passport as a diagonal band: a bright core with a soft skirt on the
// laminate, a broad matte sheen on paper and on the cover's grain, a hard
// glint on foil. GLARE.n is the normal of the great circle of reflection
// directions the band occupies. updateGlare() re-aims it every frame so the
// band crosses the steered point in the current pose; a page that lifts or
// bows then carries the band across itself as its own normal turns.
const GLARE = { n: { value: new THREE.Vector3(0, 1, 0) }, w: { value: 1 } }; // w: band width (narrower on a narrow screen)
// Page-wide tilt for the devices that change with the angle as a whole (the
// lens image, the colour-shifting inks): the glare's own steer, -1..1.
const TILT = { value: new THREE.Vector2(0.3, -0.3) };
// The heat-sensitive leaf: warmed by a cursor resting on it or a finger
// pressed on it, it fades out, and comes back slowly once let go.
const HEAT = { value: 0 }, heat = { hover: false, touch: false };
const glare = { x: 0.3, y: -0.3, restX: 0.3, restY: -0.3, angle: 0.96 }; // rest: across the right of the lower page, clear of most of the type; the band leans 55 degrees
const _gN = new THREE.Vector3(), _gP = new THREE.Vector3(), _gV = new THREE.Vector3(), _gR = new THREE.Vector3(), _gA = new THREE.Vector3();
function updateGlare(dt) {
  // pointer on desktop, tilt on phones (a highlight runs toward the raised
  // edge), plus a slow drift so a still page is never dead
  const moving = reduced || STILL ? 0 : 1;
  // (under the cursor while it is over the page; at its rest place otherwise)
  // (the rest place: on the gold of the closed cover, so the foil is never
  // dull; across the right of the lower page once the book is open)
  const open = Math.min(1, book.cover.p * 1.5), rx = -0.18 + (glare.restX + 0.18) * open, ry = -0.26 + (glare.restY + 0.26) * open;
  const bx = pointer.on ? pointer.x : rx, by = pointer.on ? pointer.y : ry;
  const tx = Math.max(-1, Math.min(1, bx - devTilt.x * 1.4)) + moving * 0.05 * Math.sin(clock * 0.31);
  const ty = Math.max(-1, Math.min(1, by - devTilt.y * 1.4)) + moving * 0.04 * Math.sin(clock * 0.23 + 1.7);
  const k = moving ? Math.min(1, dt * 8) : 1;
  glare.x += (tx - glare.x) * k; glare.y += (ty - glare.y) * k;
  TILT.value.set(glare.x, glare.y);
  const warm = heat.hover || heat.touch;
  HEAT.value += ((warm ? 1 : 0) - HEAT.value) * Math.min(1, dt * (warm ? 3.2 : 0.55));
  // the point on the framed passport where the reflection should fall
  const hh = cam.d * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), hw = hh * camera.aspect;
  _gP.set(cam.x + glare.x * hw, cam.y + glare.y * hh, 0);
  _gN.set(0, 0, 1).applyQuaternion(holder.quaternion);
  _gV.copy(_gP).sub(camera.position).normalize();
  _gR.copy(_gV).addScaledVector(_gN, -2 * _gV.dot(_gN)); // the mirror direction at that point
  // The band's run on the page: a diagonal on screen, laid into the page
  // plane. Moving along the page by A turns the mirror direction by
  // A - (A.v)v + 2(A.v)(v.N)N (per unit distance), so the great circle
  // through R and that vector is the band that runs along A.
  _gA.set(Math.cos(glare.angle), Math.sin(glare.angle), 0); _gA.addScaledVector(_gN, -_gA.dot(_gN)).normalize();
  const av = _gA.dot(_gV);
  _gA.addScaledVector(_gV, -av).addScaledVector(_gN, 2 * av * _gV.dot(_gN));
  GLARE.n.value.crossVectors(_gR, _gA).normalize();
  // the band is a fixed angle wide; a portrait phone shows a narrow slice of
  // the scene, so there it is drawn slimmer to cross the page as the same stripe
  GLARE.w.value = Math.max(0.45, Math.min(1, camera.aspect * 0.85));
}
scene.environment = env.texture;
scene.environmentIntensity = 0.45; // soft fill only; the key does the modelling

const key = new THREE.SpotLight(0xfff9f2, 10.0, 0, 0.36, 1.0, 0); // one clear directional key, near-neutral so paper reads white on a white page, feathered
key.position.copy(KEY_DIR).multiplyScalar(60);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
Object.assign(key.shadow.camera, { near: 20, far: 110 });
key.target.position.set(-6, 6, 0); // pool centred up-left: light falls off clearly across the spread
key.shadow.bias = -0.0003;
key.shadow.normalBias = 0.012;
key.shadow.radius = 4; // a firmer contact shadow
key.shadow.intensity = 0.9; // real contact shadows
key.shadow.blurSamples = 16;
scene.add(key);
scene.add(key.target);
const fill = new THREE.HemisphereLight(0xeef1f5, 0xb9b2aa, 0.14); // neutral bounce off the white page
scene.add(fill);
// a cool window off to the left: soft, wide, no shadow; it modulates the
// surface and the sheen and stops the scene reading as a dark void
const windowLight = new THREE.SpotLight(0xdfe9ff, 1.3, 0, 0.9, 1.0, 0);
windowLight.position.set(-70, 35, 40);
windowLight.target.position.set(0, 6, 0);
scene.add(windowLight, windowLight.target);

// groups: holder (pose) -> vtilt (symmetric V when open) -> center -> book
const holder = new THREE.Group();
const vtilt = new THREE.Group();
const center = new THREE.Group();
scene.add(holder); holder.add(vtilt); vtilt.add(center);
const desk = makeDesk();
mark('desk');
scene.add(desk.group);
const _deskInv = new THREE.Matrix4(), _v = new THREE.Vector3();
// lowest point of the book in the desk frame, so it rests on the top
// (It depends only on the covers' own shape and how far the book is open:
// turning the book on the desk or swaying the camera does not change it, so it
// is recomputed only when a cover is rebuilt, not every frame. Because the
// answer is kept, it has to be right the first time: every transform between
// the desk and the covers is brought up to date before measuring. Measured
// against last frame's transforms, a jump straight to a spread left the book
// floating over the desk.)
let _bottom = 0, _bottomKey = -1;
function bookBottom() {
  const key = book.front.version * 4096 + book.back.version + book.cover.p;
  if (key === _bottomKey) return _bottom;
  _bottomKey = key;
  desk.group.updateMatrixWorld(); holder.updateMatrixWorld(true);
  _deskInv.copy(desk.group.matrixWorld).invert();
  let zmin = 1e9;
  for (const sh of [book.front, book.back]) {
    const a = sh.geo.attributes.position.array, m = sh.mesh.matrixWorld;
    for (let i = 0; i < a.length; i += 9) { _v.set(a[i], a[i + 1], a[i + 2]).applyMatrix4(m).applyMatrix4(_deskInv); if (_v.z < zmin) zmin = _v.z; }
  }
  return (_bottom = zmin);
}

let book, pages = {}, faces = {};

// Thumb contact occlusion, evaluated on the book's own surfaces: each
// fragment darkens with its distance to the thumb's centre line (a capsule
// from pad to base). It stays on the paper and never darkens the air past
// the page edge the way a floating shadow quad does.
const CONTACT = { cA: { value: new THREE.Vector3(1e4, 0, 0) }, cB: { value: new THREE.Vector3(1e4, 0, 1) }, cK: { value: 0 } };
function withContactAO(m, tag) {
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    if (prev) prev.call(m, sh, r);
    Object.assign(sh.uniforms, CONTACT);
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 vCWorld;\nvoid main() {')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n  vCWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', `varying vec3 vCWorld;
uniform vec3 cA, cB; uniform float cK;
float contactAO( vec3 p ) {
  vec3 ab = cB - cA; float t = clamp( dot( p - cA, ab ) / dot( ab, ab ), 0.0, 1.0 );
  float d = length( p - ( cA + ab * t ) );
  return 1.0 - cK * ( 0.5 * ( 1.0 - smoothstep( 0.5, 1.9, d ) ) + 0.42 * ( 1.0 - smoothstep( 0.52, 0.9, d ) ) );
}
void main() {`).replace('#include <opaque_fragment>', 'outgoingLight *= contactAO( vCWorld );\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'cao-' + tag;
  return m;
}


let live = false, wantOpen = false;
async function boot() {
  const anisotropy = renderer.capabilities.getMaxAnisotropy();
  const tex = (c, o = {}) => TX.tex(c, { aniso: anisotropy, ...o });

  // --- textures
  const cov = TX.coverTextures(await coverFoil);
  const coverColor = tex(cov.color);
  const coverORM = tex(cov.orm, { srgb: false });
  const coverNormal = tex(cov.normal, { srgb: false });
  const tileRep = [book_cm(DIM.leafW + 0.4) / (cov.tileMM / 10), DIM.coverH / (cov.tileMM / 10)];
  const grainN = tex(cov.grainNormalTile, { srgb: false, repeat: tileRep });
  const paperN = tex(TX.paperNormalTile(), { srgb: false, repeat: [7, 10] });
  const polyN = tex(TX.polyWaveNormal(), { srgb: false });

  mark('cover');
  // Each page starts as a small soft preview of itself and takes its printed
  // image when that arrives. Nothing on the closed book needs either, so the
  // first paint never waits on them.
  const thumbs = await THUMBS;
  let polyData = null;
  const page = (name, spread = 99) => {
    const b = BAKED.pages[name], c = document.createElement('canvas');
    c.width = 44; c.height = Math.round(44 * b.h / b.w);
    const g = c.getContext('2d');
    if (thumbs[name]) g.drawImage(thumbs[name], 0, 0, c.width, c.height); else { g.fillStyle = '#ece9e2'; g.fillRect(0, 0, c.width, c.height); }
    const pg = { name, canvas: c, hot: b.hot, W: b.W, H: b.H, mats: [], spread, loaded: false };
    IMAGES[name].apply = (t) => { for (const m of pg.mats) { const old = m.map; m.map = t; if (old !== t) old.dispose(); } pg.loaded = true; };
    return pg;
  };
  pages.insideFront = page('insideFront', 1);
  pages.data = page('data', 1);
  // the data page's laminate also takes the relief of its own engraving
  IMAGES.relief.apply = (t) => { polyData.clearcoatNormalMap = t; };
  pages.contents = page('contents', 2);
  pages.p0 = page('p0', 2);
  pages.p1 = page('p1', 3);
  pages.p2 = page('p2', 3);
  pages.p3 = page('p3', 4);
  pages.p4 = page('p4', 4);
  pages.p5 = page('p5', 5);
  pages.research = page('research', 5);
  pages.insideBack = page('insideBack');
  const blankR = page('blankR'), blankV = page('blankV'); // (no turn ever uncovers the blank leaves or the back lining: nothing waits on them)
  allPages = [...Object.values(pages), blankR, blankV];
  // One strip a frame goes to the GPU, so no frame carries more than a small
  // upload, and a page is whole on the GPU before it is turned to. The
  // texture is allocated empty and each strip written into its rows with the
  // same call three.js makes for a whole image; the page takes the texture
  // (and its mipmaps are built) once its last strip is in.
  const gl = renderer.getContext();
  uploadOne = () => {
    if (!uploads.length) return;
    const u = uploads.shift(), { img, part } = u.job, t0 = performance.now();
    if (!img.tex) {
      const t = img.tex = new THREE.DataTexture(null, img.w, img.h);
      t.source.dataReady = false; // storage only
      t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
      if (img.srgb) t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = anisotropy; t.needsUpdate = true;
      renderer.initTexture(t);
    }
    renderer.state.bindTexture(gl.TEXTURE_2D, renderer.properties.get(img.tex).__webglTexture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, u.flipY);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    // (a texture's rows count up from the bottom of the page; a strip arrives bottom row first)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, img.h - part.y - part.h, gl.RGBA, gl.UNSIGNED_BYTE, u.image);
    if (--img.left === 0) gl.generateMipmap(gl.TEXTURE_2D);
    renderer.state.unbindTexture();
    if (u.image.close) u.image.close(); // the pixels live on the GPU now
    if (img.left === 0) img.apply(img.tex);
    UPLOADS.push([u.job.url.split('/').pop().split('-')[0], Math.round(performance.now() - t0), Math.round(t0)]);
    loadsLeft--;
    if (!BOOT.identity && pages.insideFront.loaded && pages.data.loaded) mark('identity');
    if (!loadsLeft) mark('pages');
  };

  // the Kinegram's mask (linear data, drawn once; see src/holo.js)
  const HOLO_TEX = new THREE.CanvasTexture(makeHoloMask());
  HOLO_TEX.colorSpace = THREE.NoColorSpace; HOLO_TEX.anisotropy = anisotropy;
  // and the other optically variable things, each a small mask drawn once (src/holo.js)
  const maskTex = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.anisotropy = anisotropy; return t; };
  const HOLO2_TEX = maskTex(makeHoloMask2()), INK_TEX = maskTex(makeInsideFrontMask()), CHIP_TEX = maskTex(makeChipMask()), BACK_TEX = maskTex(makeBackMask());
  // --- materials
  const NAVY = new THREE.Color('#101e2f');
  const coverOuter = new THREE.MeshPhysicalMaterial({
    map: coverColor, roughnessMap: coverORM, metalnessMap: coverORM, roughness: 1, metalness: 1,
    normalMap: coverNormal, normalScale: new THREE.Vector2(1.15, 1.15),
    // The real cover is a deep navy that goes near black in shade. Sheen and
    // clear coat at the old strengths hazed it to periwinkle at the grazing
    // angle the closed book is seen from, so both are a trace now and the
    // colour comes from the navy itself.
    sheen: 0.08, sheenRoughness: 0.6, sheenColor: new THREE.Color('#2c3a5e'),
    specularIntensity: 0.42, envMapIntensity: 1.0,
    clearcoat: 0.1, clearcoatRoughness: 0.5,
  });
  // leatherette: the glare smeared by the matte grain into a broad, faint
  // band; foil is a mirror, and catches the same light as a hard glint that
  // runs along the strokes it crosses and dies off them
  coverOuter.onBeforeCompile = (sh) => {
    sh.uniforms.glareN = GLARE.n; sh.uniforms.glareW = GLARE.w;
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'uniform vec3 glareN;\nuniform float glareW;\nvoid main() {')
      .replace('#include <opaque_fragment>', `{
        vec3 vd = normalize( vViewPosition );
        vec3 Ns = normalize( mix( nonPerturbedNormal, normal, 0.18 ) ); // smooth, a hint of grain
        vec3 R = ( vec4( reflect( -vd, Ns ), 0.0 ) * viewMatrix ).xyz;
        float bd = dot( R, glareN ) / glareW;
        float sheenB = exp( -pow( bd / 0.22, 2.0 ) ) * 0.028 + exp( -pow( bd / 0.08, 2.0 ) ) * 0.01; // pebbled leatherette is matte: a dull, wide lift, no streak
        outgoingLight += vec3( 0.75, 0.82, 0.95 ) * sheenB * ( 1.0 - metalnessFactor );
        vec3 Rm = ( vec4( reflect( -vd, normal ), 0.0 ) * viewMatrix ).xyz;
        float bm = dot( Rm, glareN ) / glareW;
        // hot-stamped foil is a metal: dull bronze-gold away from the light,
        // bright only where the light lands on it, and broken by the grain
        // pressed through it into a sparkle rather than a flat yellow
        float fl = exp( -pow( bm / 0.3, 2.0 ) );
        outgoingLight = mix( outgoingLight, outgoingLight * ( 0.58 + 0.6 * fl ), metalnessFactor );
        float glint = exp( -pow( bm / 0.03, 2.0 ) ) * 3.0 + exp( -pow( bm / 0.12, 2.0 ) ) * 0.7;
        outgoingLight += diffuseColor.rgb * glint * metalnessFactor;
      }
      #include <opaque_fragment>`);
  };
  withContactAO(coverOuter, 'cover');
  const backOuter = new THREE.MeshPhysicalMaterial({
    color: NAVY, roughness: 0.8, metalness: 0, normalMap: grainN, normalScale: new THREE.Vector2(0.75, 0.75),
    sheen: 0.1, sheenRoughness: 0.6, sheenColor: new THREE.Color('#2c3a5e'), specularIntensity: 0.42, envMapIntensity: 0.5,
  });
  // the back cover: a large maple leaf pressed into the leatherette (it shows
  // only where light rakes across its groove) and red metallic-foil leaves
  // climbing the outer edge, with the same light behaviour as the front's gold
  backOuter.onBeforeCompile = (sh) => {
    sh.uniforms.glareN = GLARE.n; sh.uniforms.glareW = GLARE.w; sh.uniforms.backMap = { value: BACK_TEX };
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec2 vBUv;\nvoid main() {').replace('#include <uv_vertex>', '#include <uv_vertex>\n  vBUv = uv;');
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'uniform vec3 glareN;\nuniform float glareW;\nuniform sampler2D backMap;\nvarying vec2 vBUv;\nvoid main() {')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      {
        vec2 e = vec2( 1.2 / 528.0, 1.2 / 750.0 );
        float gx = texture2D( backMap, vBUv + vec2( e.x, 0.0 ) ).g - texture2D( backMap, vBUv - vec2( e.x, 0.0 ) ).g;
        float gy = texture2D( backMap, vBUv + vec2( 0.0, e.y ) ).g - texture2D( backMap, vBUv - vec2( 0.0, e.y ) ).g;
        normal = normalize( normal + tbn * vec3( gx, gy, 0.0 ) * 1.25 ); // a groove: its walls face each other
      }`)
      .replace('#include <opaque_fragment>', `{
        float fm = texture2D( backMap, vBUv ).r;
        vec3 vd = normalize( vViewPosition );
        vec3 Rm = ( vec4( reflect( -vd, normal ), 0.0 ) * viewMatrix ).xyz;
        float bm = dot( Rm, glareN ) / glareW;
        float fl = exp( -pow( bm / 0.3, 2.0 ) ), glint = exp( -pow( bm / 0.04, 2.0 ) ) * 2.2 + exp( -pow( bm / 0.14, 2.0 ) ) * 0.5;
        vec3 red = vec3( 0.5, 0.06, 0.07 );
        outgoingLight = mix( outgoingLight, red * ( 0.3 + 0.7 * fl ) + red * glint + vec3( 1.0, 0.62, 0.58 ) * glint * 0.12, fm );
      }
      #include <opaque_fragment>`);
  };
  withContactAO(backOuter, 'back');
  const coverEdge = new THREE.MeshStandardMaterial({ color: '#1b2c44', roughness: 0.6, vertexColors: true });
  const paper = (page, thru = 0.22, ink = null) => {
    const m = new THREE.MeshStandardMaterial({
      map: tex(page.canvas), color: '#ebe8e2', roughness: 0.74, metalness: 0, vertexColors: true, specularIntensity: 0.3, // matte paper with a faint sheen // uncoated paper still rolls off a soft sheen
      normalMap: paperN, normalScale: new THREE.Vector2(0.38, 0.38), // paper tooth
    });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.glareN = GLARE.n; sh.uniforms.glareW = GLARE.w; sh.uniforms.keyDirW = { value: KEY_DIR }; sh.uniforms.thru = { value: thru };
      sh.uniforms.inkMap = { value: ink }; sh.uniforms.tiltV = TILT;
      sh.fragmentShader = (ink ? '#define INK_MAP\n' : '') + sh.fragmentShader.replace('void main() {', 'uniform vec3 glareN, keyDirW;\nuniform float thru, glareW;\nuniform sampler2D inkMap;\nuniform vec2 tiltV;\nvoid main() {')
        .replace('#include <opaque_fragment>', `{
          vec3 vd = normalize( vViewPosition );
          vec3 R = ( vec4( reflect( -vd, normal ), 0.0 ) * viewMatrix ).xyz;
          float bd = dot( R, glareN ) / glareW;
          float sh2 = exp( -pow( bd / 0.3, 2.0 ) ) * 0.014; // uncoated security paper: barely a lift where the light falls, never a streak
          outgoingLight += vec3( 1.0, 0.98, 0.95 ) * sh2; // uncoated paper: a soft matte sheen where the light falls, never a mirror
          #if defined( INK_MAP ) && defined( USE_MAP )
          {
            // Inside the front cover (src/holo.js makeInsideFrontMask). The deer is
            // printed in optically variable ink: gold-bronze one way, green the
            // other, each facet of it its own shade, in fine intaglio lines.
            vec4 im = texture2D( inkMap, vMapUv );
            float deer = smoothstep( 0.5, 0.58, im.r ), facet = im.r;
            float s = smoothstep( -0.45, 0.45, tiltV.x * 0.85 - tiltV.y * 0.3 + bd * 0.45 );
            vec3 ovi = mix( vec3( 0.74, 0.54, 0.2 ), vec3( 0.3, 0.56, 0.22 ), s ) * ( 0.5 + 0.62 * facet );
            float lines = 0.86 + 0.14 * sin( ( vMapUv.x * 88.0 - vMapUv.y * 125.0 ) * 6.2832 / 0.32 );
            float lumI = dot( outgoingLight, vec3( 0.3, 0.59, 0.11 ) );
            outgoingLight = mix( outgoingLight, ( 0.55 + 0.35 * lumI ) * ovi * lines, deer * 0.95 ); // a dense metallic ink: it darkens the paper, it doesn't tint it
            // The snowflake is magnetic colour-shifting ink: a dark teal, with a
            // bright green bar that rolls along its arms as the page tilts.
            float pos = 0.5 + 0.46 * clamp( tiltV.x * 0.9 + bd * 0.5, -1.0, 1.0 );
            float bar = exp( -pow( ( im.b - pos ) / 0.13, 2.0 ) );
            vec3 fcol = mix( vec3( 0.06, 0.24, 0.23 ), vec3( 0.52, 0.95, 0.3 ), bar );
            outgoingLight = mix( outgoingLight, ( 0.7 + 0.3 * lumI ) * fcol + vec3( 0.3, 0.6, 0.2 ) * bar * 0.06, im.g * 0.96 ); // dense ink: dark teal, the bar bright lime
          }
          #endif
          // Thin paper glows when the light is behind it: the far side of a
          // page in mid-turn is lit through the sheet, warm, not black.
          vec3 Lv = normalize( ( viewMatrix * vec4( keyDirW, 0.0 ) ).xyz );
          float nl = dot( normal, Lv );
          outgoingLight += diffuseColor.rgb * vec3( 1.0, 0.93, 0.84 ) * saturate( -nl ) * thru;
          // And an open book lights itself: the lit spread throws light back at
          // any page (or cover lining) that has turned away from the lamp.
          outgoingLight += diffuseColor.rgb * vec3( 1.0, 0.97, 0.92 ) * saturate( 0.5 - 0.5 * nl ) * 0.15;
        }
        #include <opaque_fragment>`);
    };
    withContactAO(m, ink ? 'paper-ink' : 'paper'); // the ink define changes the program: its own cache key
    if (page.mats) page.mats.push(m);
    return m;
  };
  const polyMat = (page, relief = null, holo = 0, chip = 0) => {
    const m = new THREE.MeshPhysicalMaterial({
      map: tex(page.canvas), color: '#ecebe8', roughness: 0.75, metalness: 0, vertexColors: true,
      clearcoat: 1, clearcoatRoughness: 0.03,
      iridescence: 0.0, iridescenceIOR: 1.32, iridescenceThicknessMinimum: 260, iridescenceThicknessMaximum: 420, clearcoatNormalMap: relief || polyN, clearcoatNormalScale: relief ? new THREE.Vector2(0.045, 0.045) : new THREE.Vector2(0.06, 0.06),
      specularIntensity: 0.0, ior: 1.58,
    });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.winC = { value: WIN.c }; sh.uniforms.winR = { value: WIN.r }; sh.uniforms.winU = { value: WIN.u }; sh.uniforms.glareN = GLARE.n; sh.uniforms.glareW = GLARE.w; sh.uniforms.holo = { value: holo }; sh.uniforms.holoMap = { value: HOLO_TEX };
      sh.uniforms.holoMap2 = { value: HOLO2_TEX }; sh.uniforms.chipMap = { value: CHIP_TEX }; sh.uniforms.chip = { value: chip }; sh.uniforms.tiltV = TILT; sh.uniforms.heat = HEAT;
      sh.fragmentShader = sh.fragmentShader
        .replace('void main() {', 'uniform vec3 winC, winR, winU, glareN;\nuniform float holo, glareW, chip, heat;\nuniform vec2 tiltV;\nuniform sampler2D holoMap, holoMap2, chipMap;\nfloat tactile( vec2 p ) { float b = texture2D( holoMap, p ).b; return smoothstep( 0.15, 0.25, b ) * ( 1.0 - smoothstep( 0.32, 0.4, b ) ); }\nvoid main() {')
        // the room's bright panels mirrored in the laminate read as a milky fog:
        // keep only a fraction of the indirect clear-coat reflection
        .replace('( clearcoatSpecularDirect + clearcoatSpecularIndirect ) * material.clearcoat;', '( clearcoatSpecularDirect + clearcoatSpecularIndirect * 0.05 ) * material.clearcoat;')
        .replace('#include <opaque_fragment>', `float glareBd = 0.0;
        {
          vec3 vd = normalize( vViewPosition );
          vec3 Rv = reflect( -vd, clearcoatNormal );
          vec3 R = ( vec4( Rv, 0.0 ) * viewMatrix ).xyz; // view -> world
          float cz = dot( R, winC );
          if ( cz > 0.0 ) {
            float a = dot( R, winR ) / cz, b = dot( R, winU ) / cz;
            float e = 0.0035;
            float pane = smoothstep( 0.06 + e, 0.06 - e, abs( a ) ) * smoothstep( 0.043 + e, 0.043 - e, abs( b ) );
            float bars = smoothstep( 0.0042, 0.0028, abs( a - 0.012 ) ) + smoothstep( 0.0036, 0.0022, abs( b - 0.014 ) );
            pane *= 1.0 - clamp( bars, 0.0, 1.0 ) * 0.92;
            float sky = 1.0 - 0.25 * ( b / 0.043 * 0.5 + 0.5 );
            float halo = exp( -pow( max( 0.0, max( abs( a ) - 0.06, abs( b ) - 0.043 ) ) / 0.03, 2.0 ) ) * 0.06;
            float cosT = saturate( dot( vd, clearcoatNormal ) );
            float F = 0.045 + 0.955 * pow( 1.0 - cosT, 5.0 );
            outgoingLight += vec3( 0.93, 0.96, 1.0 ) * pane * sky * F * 2.0; // small crisp window, no halo
          }
          {
            // the laminate's glare, as on a real polycarbonate page: colourless
            // cool white, a broad frosted body with a tighter lit core that
            // sweeps across as the angle changes. No colour in it at all.
            float bd = dot( R, glareN ) / glareW; glareBd = bd;
            float core = exp( -pow( bd / 0.06, 2.0 ) ), soft = exp( -pow( bd / 0.2, 2.0 ) ), wide = exp( -pow( bd / 0.5, 2.0 ) );
            // off the glare the clear laminate shows the dim room, so the page sits a
            // little grey; in it, the page washes out toward white
            outgoingLight *= 0.84 + 0.16 * clamp( soft * 0.6 + wide * 0.5, 0.0, 1.0 );
            outgoingLight += vec3( 0.93, 0.96, 1.0 ) * ( core * 0.2 + soft * 0.15 + wide * 0.07 );
            if ( holo > 0.5 ) {
              // the laser-engraved type and portrait stand a hair proud of the
              // page: their edges catch pin-point highlights in the light
              float edge = clamp( length( clearcoatNormal - nonPerturbedNormal ) * 16.0, 0.0, 1.0 );
              outgoingLight += vec3( 0.95, 0.97, 1.0 ) * edge * ( exp( -pow( bd / 0.07, 2.0 ) ) * 0.6 + exp( -pow( bd / 0.22, 2.0 ) ) * 0.12 );
            }
          }
        }
        #ifdef USE_MAP
        if ( holo > 0.5 ) {
          // Everything optically variable answers to the glare: colours slide
          // as the light crosses, and brighten where it is near.
          vec2 hu = vMapUv;
          // security-printed polycarbonate is paler and greyer than the baked page art: ease the saturation back
          outgoingLight = mix( vec3( dot( outgoingLight, vec3( 0.3, 0.59, 0.11 ) ) ), outgoingLight, 0.58 ) * vec3( 0.97, 1.0, 1.0 );
          float lit = exp( -pow( glareBd / 0.3, 2.0 ) );
          // the small ghost portrait: a faint silver-grey shimmer, a trace of green at its angle
          float m = smoothstep( 0.0, 0.02, hu.x - 0.142 ) * smoothstep( 0.0, 0.02, 0.325 - hu.x ) * smoothstep( 0.0, 0.02, hu.y - 0.845 ) * smoothstep( 0.0, 0.02, 0.945 - hu.y );
          outgoingLight += mix( vec3( 0.9, 0.93, 0.96 ), vec3( 0.74, 0.9, 0.8 ), 0.35 * smoothstep( 0.1, 0.5, abs( glareBd ) ) ) * m * ( 0.015 + 0.09 * lit );
          // The Kinegram (src/holo.js): two silver medallions and a ribbed scroll
          // beside the photo, grey like aluminium. The fine lines catch the light
          // only inside a narrow range of angles, each ring at its own angle, so a
          // bright band sweeps outward across them; at most a faint gold and green.
          vec4 hm = texture2D( holoMap, hu );
          float fv = hm.r, ph = hm.g;
          float anyF = smoothstep( 0.2, 0.26, fv );
          float scrollM = anyF * ( 1.0 - smoothstep( 0.34, 0.4, fv ) );
          float leafM = smoothstep( 0.86, 0.96, fv );
          float ringM = smoothstep( 0.62, 0.7, fv ) * ( 1.0 - leafM );
          float discM = smoothstep( 0.4, 0.46, fv ) * ( 1.0 - ringM ) * ( 1.0 - leafM );
          float sw = glareBd * 1.15 - ( ph - 0.5 ) * 1.0;
          float sel = exp( -pow( sw / 0.2, 2.0 ) );
          float near = exp( -pow( glareBd / 0.45, 2.0 ) );
          vec3 foilWhite = vec3( 0.94, 0.96, 0.99 );
          outgoingLight = mix( outgoingLight, outgoingLight * 0.5 + vec3( 0.04, 0.045, 0.055 ), anyF * 0.8 ); // dull aluminium at rest
          outgoingLight *= 1.0 - 0.2 * discM - 0.3 * scrollM; // the medallion's disc and the scroll's ribs read darker than the page, the rim and lines bright on it
          outgoingLight += foilWhite * ( discM * ( 0.03 + 0.2 * sel ) + ringM * ( 0.1 + 0.5 * sel ) + scrollM * ( 0.02 + 0.28 * sel ) );
          // the leaves: dark bronze-grey off their angle, silver-white at it
          // (the medallion's own leaf is the red one, as on the real Kinegram: dark
          // wine off its angle, bright red on it; the lower leaf stays silver)
          float redLeaf = leafM * ( 1.0 - step( 0.45, ph ) );
          vec3 leafCol = mix( vec3( 0.25, 0.21, 0.2 ), vec3( 0.93, 0.95, 0.97 ), clamp( sel * 1.1 + near * 0.15, 0.0, 1.0 ) );
          leafCol = mix( leafCol, mix( vec3( 0.36, 0.05, 0.06 ), vec3( 0.86, 0.17, 0.14 ), clamp( sel + near * 0.25, 0.0, 1.0 ) ), redLeaf / max( leafM, 1e-3 ) );
          outgoingLight = mix( outgoingLight, leafCol, leafM * 0.86 );
          // its halo: blue-violet tilted one way, a warm white-gold the other
          vec3 halo = mix( vec3( 0.48, 0.5, 0.96 ), vec3( 1.0, 0.9, 0.64 ), smoothstep( -0.25, 0.25, sw ) );
          float lumH = dot( outgoingLight, vec3( 0.3, 0.59, 0.11 ) );
          outgoingLight = mix( outgoingLight, halo * ( 0.35 + 0.9 * lumH ), ( ringM * 0.7 + discM * 0.3 ) * clamp( sel * 0.8 + near * 0.35, 0.0, 1.0 ) * 0.6 );
          // a faint gold-to-green tint on the lit lines, never more than a hint
          float lumF = dot( outgoingLight, vec3( 0.3, 0.59, 0.11 ) );
          vec3 tint = mix( vec3( 0.86, 0.74, 0.5 ), vec3( 0.55, 0.74, 0.64 ), smoothstep( -0.25, 0.25, sw ) );
          outgoingLight = mix( outgoingLight, tint * lumF * 1.05, ( ringM + leafM * 0.5 + scrollM * 0.5 ) * sel * 0.25 );
          // the round diffractive patch over the photo's lower right: the one place with colour,
          // muted green sliding to bronze across it as the angle changes
          float pb = hm.b;
          float pchM = smoothstep( 0.4, 0.5, pb );
          float pline = smoothstep( 0.72, 0.8, pb ) * ( 1.0 - smoothstep( 0.9, 0.96, pb ) );
          float pleaf = smoothstep( 0.9, 0.97, pb );
          vec3 pcol = mix( vec3( 0.42, 0.76, 0.38 ), vec3( 0.92, 0.56, 0.3 ), smoothstep( -0.35, 0.35, glareBd * 1.1 + ( hu.x - 0.5 ) * 0.9 - ( hu.y - 0.1 ) * 0.4 ) );
          outgoingLight = mix( outgoingLight, outgoingLight * pcol * 1.18 + pcol * 0.04, pchM * ( 0.2 + 0.32 * near ) * ( 0.65 + 0.35 * sin( hu.y * 140.0 + hu.x * 90.0 ) * sin( hu.x * 210.0 - hu.y * 60.0 ) ) );
          outgoingLight += foilWhite * ( pline * 0.38 + pleaf * 0.1 ) * ( 0.25 + 0.75 * near );
          // optically variable ink: the gold leaf turns green as the light comes onto it
          float om = smoothstep( 0.0, 0.01, hu.x - 0.6 ) * smoothstep( 0.0, 0.01, 0.71 - hu.x ) * smoothstep( 0.0, 0.01, hu.y - 0.872 ) * smoothstep( 0.0, 0.01, 0.948 - hu.y );
          float gold = smoothstep( 0.1, 0.28, diffuseColor.r - diffuseColor.b ) * om;
          float turn = smoothstep( 0.3, 0.04, abs( glareBd ) );
          vec3 ovi = mix( vec3( 0.8, 0.66, 0.36 ), vec3( 0.46, 0.6, 0.52 ), turn ); // colour-shifting ink: muted bronze-gold turning to a grey-green
          float lum = dot( outgoingLight, vec3( 0.3, 0.59, 0.11 ) );
          outgoingLight = mix( outgoingLight, ovi * ( 0.45 + 0.9 * lum ) + ovi * 0.2 * turn, gold * 0.85 );
          // --- the second mask (src/holo.js makeHoloMask2)
          vec4 h2 = texture2D( holoMap2, hu );
          float xm = hu.y * 123.0, ym = hu.x * 87.0; // content millimetres
          // The clear window round the second portrait: no print in it, a little
          // of the dark beyond showing through, a shadow line inside its edge and
          // a rim that lights up as the glare crosses it.
          float winI = smoothstep( 0.5, 0.58, h2.b );
          float rimD = smoothstep( 0.74, 0.8, h2.b ) * ( 1.0 - smoothstep( 0.88, 0.94, h2.b ) );
          float rimB = smoothstep( 0.93, 0.98, h2.b );
          outgoingLight = mix( outgoingLight, outgoingLight * vec3( 0.88, 0.91, 0.94 ) + vec3( 0.01, 0.015, 0.02 ), winI * 0.6 );
          outgoingLight *= 1.0 - rimD * 0.32;
          outgoingLight += vec3( 0.96, 0.98, 1.0 ) * rimB * ( 0.12 + 0.88 * exp( -pow( glareBd / 0.12, 2.0 ) ) ) * 0.75;
          // The variable laser image: a leaf-shaped lens of fine ribs. Tilted one
          // way it shows the portrait, the other way a number; between, both.
          float vl = smoothstep( 0.3, 0.38, h2.r );
          if ( vl > 0.001 ) {
            float vnum = smoothstep( 0.8, 0.95, h2.r );
            float t = smoothstep( -0.32, 0.32, tiltV.x + glareBd * 0.5 );
            vec2 lc = vec2( xm - ${VLI.x.toFixed(2)}, ym - ${VLI.y.toFixed(2)} ) / ${VLI.s.toFixed(2)};
            vec2 puv = vec2( ( 20.6 + lc.y * 15.5 ) / 87.0, ( 110.0 + lc.x * 12.0 ) / 123.0 ); // the second portrait's engraving, seen again through the lens
            float pl = dot( texture2D( map, puv ).rgb, vec3( 0.3, 0.59, 0.11 ) );
            float photoF = clamp( ( pl / 0.8 - 0.6 ) * 1.3 + 0.7, 0.15, 1.05 );
            float lens = 0.5 + 0.5 * sin( ym * 6.2832 / 0.42 );
            float numF = mix( 0.96, 0.22, vnum );
            float vrim = smoothstep( 0.55, 0.6, h2.r ) * ( 1.0 - smoothstep( 0.66, 0.72, h2.r ) );
            float f = mix( mix( photoF, 1.0, 0.15 ), numF, t ) * ( 0.88 + 0.14 * lens );
            outgoingLight = mix( outgoingLight, outgoingLight * 0.94 * f, vl );
            outgoingLight += vec3( 0.9, 0.95, 1.0 ) * vl * lens * exp( -pow( glareBd / 0.1, 2.0 ) ) * 0.14; // the ribs catch the light
            outgoingLight = mix( outgoingLight, outgoingLight * 0.72 + vec3( 0.95, 0.97, 1.0 ) * 0.4 * exp( -pow( glareBd / 0.15, 2.0 ) ), vrim * 0.7 ); // its rim, dark, lit where the glare crosses
          }
          // The heat-sensitive leaf: red ink that clears when warmed (heat 0..1)
          outgoingLight = mix( outgoingLight, outgoingLight * vec3( 0.86, 0.12, 0.11 ), h2.g * ( 1.0 - smoothstep( 0.05, 0.95, heat ) ) * 0.9 );
          // Tactile relief: small leaves pressed into the plastic, seen only as
          // light catches one edge of each and the other falls into shade.
          if ( xm > 40.0 && xm < 82.0 && ym > 53.0 && ym < 65.0 ) {
            vec2 e = vec2( 1.5 / 522.0, 1.5 / 738.0 );
            float gx = tactile( hu + vec2( e.x, 0.0 ) ) - tactile( hu - vec2( e.x, 0.0 ) );
            float gy = tactile( hu + vec2( 0.0, e.y ) ) - tactile( hu - vec2( 0.0, e.y ) );
            float rak = ( gx * 0.7 + gy * 0.7 ) * ( glareBd > 0.0 ? 1.0 : -1.0 );
            float n2 = exp( -pow( glareBd / 0.3, 2.0 ) );
            outgoingLight += vec3( 0.95, 0.97, 1.0 ) * max( rak, 0.0 ) * ( 0.1 + 0.55 * n2 );
            outgoingLight *= 1.0 - max( -rak, 0.0 ) * ( 0.1 + 0.22 * n2 );
          }
        }
        if ( chip > 0.5 ) {
          // The back of the data page (src/holo.js makeChipMask): a clear hexagonal
          // window with the chip module and its antenna coil inside the plastic.
          vec4 cm = texture2D( chipMap, vMapUv );
          float cwin = smoothstep( 0.5, 0.58, cm.r ), crim = smoothstep( 0.93, 0.98, cm.r );
          float carrier = smoothstep( 0.4, 0.46, cm.g ) * ( 1.0 - smoothstep( 0.9, 0.96, cm.g ) ), die = smoothstep( 0.9, 0.96, cm.g );
          float nearC = exp( -pow( glareBd / 0.2, 2.0 ) ), coreC = exp( -pow( glareBd / 0.06, 2.0 ) );
          outgoingLight = mix( outgoingLight, outgoingLight * vec3( 0.8, 0.84, 0.88 ), cwin * 0.6 );
          vec3 copper = vec3( 0.72, 0.42, 0.26 );
          outgoingLight = mix( outgoingLight, copper * ( 0.28 + 0.5 * nearC ) + vec3( 1.0, 0.8, 0.6 ) * coreC * 0.5, cm.b * cwin * 0.6 );
          outgoingLight = mix( outgoingLight, mix( outgoingLight * vec3( 0.42, 0.42, 0.44 ), vec3( 0.32, 0.3, 0.27 ), 0.5 ) * ( 0.85 + 0.5 * nearC ), carrier * 0.8 ); // the epoxy carrier, seen through the plastic
          outgoingLight = mix( outgoingLight, vec3( 0.62, 0.5, 0.34 ) * ( 0.42 + 0.6 * nearC ) * ( 0.85 + 0.15 * sin( vMapUv.x * 87.0 * 18.0 ) ) + vec3( 1.0, 0.9, 0.7 ) * coreC * 0.5, die * 0.9 ); // the die: dull gold, fine-ruled
          outgoingLight += vec3( 0.96, 0.98, 1.0 ) * crim * ( 0.1 + 0.9 * nearC ) * 0.6;
        }
        #endif
        #include <opaque_fragment>`);
    };
    return withContactAO(m, holo ? 'poly-holo' : 'poly');
  };
  // paper edges scatter light through the sheet: a little self-light keeps the
  // block reading as pale paper even where it faces away from the window
  const edgeMat = (base, tab) => new THREE.MeshStandardMaterial({ map: tex(TX.edgeTexture(base, tab)), color: '#c8bca4', roughness: 0.95, vertexColors: true, emissive: new THREE.Color(base).multiplyScalar(0.24) }); // off-white, handled paper; enough self-light that the closed block's edge reads as paper in the cover's shade
  const polyEdge = new THREE.MeshPhysicalMaterial({ color: '#dfe3df', roughness: 0.35, clearcoat: 1, vertexColors: true, emissive: new THREE.Color('#dfe7e8').multiplyScalar(0.06) });

  const leafMats = [];
  // leaf 0: polycarbonate data page / contents
  polyData = polyMat(pages.data, polyN, 1); pages.data.mats.push(polyData); // (its relief map arrives with the page)
  const polyBack = polyMat(pages.contents, null, 0, 1); pages.contents.mats.push(polyBack);
  leafMats.push([polyData, polyBack, polyEdge]);
  leafMats.push([paper(pages.p0), paper(pages.p1), edgeMat('#d4e2d2', 'projects')]);
  leafMats.push([paper(pages.p2), paper(pages.p3), edgeMat('#d2e0d8', 'projects')]);
  leafMats.push([paper(pages.p4), paper(pages.p5), edgeMat('#d6e2cf', 'projects')]);
  leafMats.push([paper(pages.research), paper(blankV), edgeMat('#ddd6ea', 'research')]);
  const blankMatR = paper(blankR), blankMatV = paper(blankV), blankEdge = edgeMat('#e6dcc6', null);
  for (let i = 5; i < 1 + DIM.nPaper; i++) leafMats.push([blankMatR, blankMatV, blankEdge]);

  const insideFront = paper(pages.insideFront, 0.08, INK_TEX); // cover board passes no light; this is only the room's bounce
  const insideBack = paper(pages.insideBack, 0.08);
  book = new Book({
    cover: [coverOuter, insideFront, coverEdge],
    back: [insideBack, backOuter, coverEdge],
    leaves: leafMats,
  });
  center.add(book.group);
  if (IDS) applyIds();

  // which page is on which face (for hotspots and captions)
  faces = {
    front: [null, pages.insideFront],
    back: [pages.insideBack, null],
    0: [pages.data, pages.contents],
    1: [pages.p0, pages.p1], 2: [pages.p2, pages.p3], 3: [pages.p4, pages.p5], 4: [pages.research, null],
  };
  start();
}
const book_cm = (x) => x;
let allPages = [], uploadOne = () => {};
const UPLOADS = []; // (read by tools/flip-perf.mjs: what each upload cost the main thread)

// ---------------------------------------------------------------------------
// turnables: 0 = front cover, k >= 1 = leaf k-1

function turnable(k) { return k === 0 ? book.cover : book.turn[k - 1]; }
const STIFF = (k) => (k === 0 ? 0.1 : k === 1 ? 0.1 : 0.9); // bend amplitude
function spreadNow() {
  let s = 0;
  if (book.cover.p > 0.5) s = 1;
  for (let i = 0; i < 6; i++) if (book.turn[i].p > 0.5) s = i + 2;
  return s;
}
function spreadContinuous() {
  let s = book.cover.p;
  for (let i = 0; i < MAX_SPREAD; i++) s += book.turn[i].p;
  return s;
}

// animations
const anims = new Map(); // k -> anim
let targetSpread = 0;
let lastTurnEnd = 0;

// Timed turns run on their own clock. When the visitor flips faster than a
// page turns, several pages are in the air at once, and that clock runs
// faster for all of them together: the book keeps up with the hand, and
// because every page speeds up by the same amount none overtakes another.
let tclock = 0, hurry = 1;
const speed = new Float64Array(MAX_SPREAD + 1), lastP = new Float64Array(MAX_SPREAD + 1); // how fast each page is turning right now

function animate(k, to, { delay = 0, dur } = {}) {
  const T = turnable(k);
  const from = T.p;
  if (Math.abs(to - from) < 1e-4) { anims.delete(k); return; }
  const cur = anims.get(k);
  if (cur && Math.abs(speed[k]) > 0.05 && !reduced) {
    // Sent somewhere else in mid-air (a flip taken back, or flipped on again):
    // the page keeps its momentum and swings round, instead of stopping dead
    // to start a fresh timed turn.
    anims.set(k, { spring: true, from, to, v: Math.max(-6, Math.min(6, speed[k])), tl: clock, dir: Math.sign(to - from), twist0: T.twist, bend0: T.bend });
    return;
  }
  const full = (k === 0 ? 1.0 : k === 1 ? 0.8 : 0.95) * (isNarrow() ? 0.82 : 1); // a thumb flick turns a page a little quicker than a click
  const d = dur ?? (reduced ? 0.5 : full) * Math.max(0.35, Math.abs(to - from));
  anims.set(k, { from, to, t0: tclock + delay, dur: d, dir: Math.sign(to - from), twist0: T.twist });
}

// A turn waits for the pages it uncovers: every page seen up to the spread
// being turned to must be whole on the GPU, or the leaf would show its blurry
// preview, or the page beneath, for the length of the turn. So a flip asked
// for early is held a beat and then made, and never held for long (a very
// slow connection gets the previews rather than a book that will not turn).
const HOLD_MAX_MS = 15000;
let held = null; // { s, at }: the turn being waited for
const spreadReady = (s) => !allPages.some((pg) => !pg.loaded && pg.spread <= s);
function goTo(s, now = false) {
  s = Math.max(0, Math.min(MAX_SPREAD, s));
  if (!now && !STILL && s > targetSpread && !spreadReady(s)) { held = { s, at: performance.now() }; loadFirst(s); return; }
  held = null;
  if (s === targetSpread) return;
  loadFirst(s);
  const cur = targetSpread;
  // phones: pull back to the whole spread for the turn, hold it a moment so
  // the scenery reads, then glide onto the first page read in that direction
  focusT = 0; pendingFocus = isNarrow() && s >= 2 ? (s < cur ? 1 : -1) : null; pendingAt = clock;
  targetSpread = s;
  let delay = 0;
  const step = reduced ? 0.08 : 0.16;
  if (s > cur) for (let k = cur; k < s; k++) { animate(k, 1, { delay }); delay += step; }
  else for (let k = cur - 1; k >= s; k--) { animate(k, 0, { delay }); delay += step; }
  hideHint();
}

function ease(q) { return q < 0.5 ? 4 * q * q * q : 1 - Math.pow(-2 * q + 2, 3) / 2; }

function stepAnims(dt) {
  let air = 0;
  for (const a of anims.values()) if (!a.spring && a.t0 <= tclock) air++;
  const want = reduced ? 1 : 1 + 0.32 * Math.min(3, Math.max(0, air - 1)); // two in the air: 1.3x; four or more: 2x
  hurry += (want - hurry) * Math.min(1, dt * 7);
  if (!window.__freeze) tclock += dt * hurry;
  for (const [k, a] of anims) {
    const T = turnable(k);
    if (a.spring) {
      // let go: carry on at the hand's speed and settle without a hitch
      const dt = Math.min(0.05, clock - a.tl); a.tl = clock;
      const w = reduced ? 16 : 9.5;
      for (let s = 0; s < 2; s++) { const h = dt / 2; a.v += (w * w * (a.to - T.p) - 2 * w * a.v) * h; T.p += a.v * h; }
      if (T.p < 0 || T.p > 1) { T.p = Math.max(0, Math.min(1, T.p)); a.v = 0; }
      const q = a.dir > 0 ? T.p : 1 - T.p, sp = Math.min(1, Math.abs(a.v) / 2.5);
      // leading curl while it lifts, a trailing tip as it lands (the same shape
      // as a tap turn): carrying the lift-off curl into the landing pressed
      // the page's outer half down into the stack it was landing on
      const cb = a.dir * STIFF(k) * Math.sin(Math.PI * q) * (0.35 + 0.55 * sp) * (TUNE.landCurl ? 1 - 1.55 * q : 1);
      a.bend0 = a.bend0 + (cb - a.bend0) * Math.min(1, dt * 10); T.bend = a.bend0;
      T.twist = a.twist0 * Math.max(0, Math.abs(a.to - T.p) / Math.max(1e-3, Math.abs(a.to - a.from)));
      if (Math.abs(a.to - T.p) < 0.0015 && Math.abs(a.v) < 0.03) { T.p = a.to; T.bend = 0; T.twist = 0; anims.delete(k); lastTurnEnd = clock; }
      continue;
    }
    let q = (tclock - a.t0) / a.dur;
    if (q < 0) continue;
    if (q >= 1) q = 1;
    const e = ease(q);
    T.p = a.from + (a.to - a.from) * e;
    // bow: tip leads early, lags as the page lands, then settles
    const A = STIFF(k) * Math.min(1, Math.abs(a.to - a.from) * 1.4);
    const qq = e;
    T.bend = a.dir * A * Math.sin(Math.PI * qq) * (1 - 1.55 * qq);
    T.twist = a.twist0 * (1 - q);
    if (q >= 1) { T.p = a.to; T.bend = 0; T.twist = 0; anims.delete(k); lastTurnEnd = clock; }
  }
}

// ---------------------------------------------------------------------------
// pose + framing

const isNarrow = () => viewW() < 720;
let clock = 0;
const pointer = { x: 0, y: 0, sx: 0, sy: 0, on: false };
// Device tilt (phones): turning the phone turns the passport under the room's
// light, so the laminate glare and page sheen slide the way a real one does.
// The resting angle is whatever the visitor holds; it drifts back to neutral
// over a few seconds, so only movement moves the glare.
const devTilt = { x: 0, y: 0, sx: 0, sy: 0, on: false, base: null, t: 0 };
function onOrient(e) {
  if (e.beta == null || e.gamma == null) return;
  const a = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
  let x = e.gamma, y = e.beta;
  if (a === 90) { x = e.beta; y = -e.gamma; } else if (a === -90 || a === 270) { x = -e.beta; y = e.gamma; } else if (a === 180) { x = -e.gamma; y = -e.beta; }
  const now = performance.now(), dt = Math.min(0.2, (now - (devTilt.t || now)) / 1000); devTilt.t = now;
  if (!devTilt.base) devTilt.base = { x, y };
  const kb = 1 - Math.exp(-dt / 3.5); devTilt.base.x += (x - devTilt.base.x) * kb; devTilt.base.y += (y - devTilt.base.y) * kb;
  devTilt.x = Math.max(-1, Math.min(1, (x - devTilt.base.x) / 22));
  devTilt.y = Math.max(-1, Math.min(1, -(y - devTilt.base.y) / 22));
}
// Returns a promise while iOS is asking the visitor (null otherwise), so the
// gesture that triggered the question can wait for the answer.
function enableTilt() {
  if (devTilt.on || devTilt.asked || reduced) return null;
  const DOE = window.DeviceOrientationEvent;
  if (!DOE) return null;
  devTilt.asked = true;
  const listen = () => { devTilt.on = true; addEventListener('deviceorientation', onOrient); };
  // iOS asks once, from a user gesture; a refusal just leaves the glare at rest
  if (typeof DOE.requestPermission === 'function') return DOE.requestPermission().then((r) => { if (r === 'granted') listen(); }).catch(() => {});
  listen();
  return null;
}
const coarse = matchMedia('(pointer: coarse)').matches;
if (coarse && !(window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission === 'function')) enableTilt();
const cam = { x: 0, y: 0, d: 60, init: false, vx: 0, vy: 0, vd: 0 };
// Intro: the closed passport settles onto the desk -- dropped the last couple
// of centimetres with a gentle turn, eased out over 1.5 s on wall-clock time
// (not frame steps), so a slow frame never makes it jump.
let introStart = Infinity;
const INTRO_MS = 1500;
// the landing clock starts on the third drawn frame: until then the book
// holds at the top of its drop, so a slow first frame can't eat the motion
let introPending = !(STILL || reduced), introFrames = 0;
function introLift() {
  if (STILL || reduced) return 0;
  if (introPending) return 1;
  if (introStart === Infinity) return 0;
  const q = Math.min(1, Math.max(0, (performance.now() - introStart) / INTRO_MS));
  const e = 1 - Math.pow(1 - q, 3); // ease-out cubic
  return 1 - e;
}
let readS = 0; // 0 = showing the whole book (turning), 1 = settled reading view
// Phone page focus (spreads after the identity page): -1 left page, 0 the
// whole spread, +1 right page. focusS eases toward focusT; the camera's own
// smoothing on top turns that into a soft ease-in-out glide.
let focusT = 0, focusS = 0, pendingFocus = null, pendingAt = 0;
const focusTw = { from: 0, to: 0, t0: 0, dur: 0.4 };
const GLANCE = 0.4; // seconds the whole spread holds before the camera moves in
// the data page's block of fields, in book coordinates (cm): x from the spine, y along it
const FIELDS = { x0: 0.35, x1: 5.7, y0: -2.5, y1: 4.85 }; // header to last row; first column to just past the second
// a turn has visually landed once every animating page is within a hair of
// where it's going; the glance starts then, not when the spring's tail rests
let landed = true, landAt = 0;

function roll(sc) {
  // turned 90 degrees to read the data page on the identity spread
  const sm = (x) => x * x * (3 - 2 * x);
  if (sc <= 1) return -Math.PI / 2 * sm(Math.max(0, sc));
  if (sc <= 2) return -Math.PI / 2 * (1 - sm(sc - 1));
  return 0;
}

// scratch objects for pose(): it runs every frame and used to allocate a
// dozen quaternions and vectors each time
const AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0), AZ = new THREE.Vector3(0, 0, 1);
const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion(), _q4 = new THREE.Quaternion(), _q5 = new THREE.Quaternion();
const _pv = new THREE.Vector3(), _pts = Array.from({ length: 6 }, () => new THREE.Vector3());
function pose(dt) {
  const sc = spreadContinuous();
  const r = roll(sc);
  const rollAmt = Math.abs(r) / (Math.PI / 2);
  const openK = Math.min(1, book.cover.p * 1.5);
  // A closed passport is a portrait rectangle, like a phone screen: on phones
  // it lies almost square to the screen and is seen from higher up, so it
  // fills the frame instead of sitting small and turned away.
  const tiltC = isNarrow() ? POSE.tiltPhone : POSE.tilt, spinC = isNarrow() ? POSE.spinPhone : POSE.spinClosed;
  // Phones also swing less far back for a turn: the book stays larger on the
  // small screen and the camera has less distance to travel every page.
  const tiltO = isNarrow() ? POSE.tiltOpenPhone : POSE.tiltOpen, tiltT = isNarrow() ? POSE.tiltTurnedPhone : POSE.tiltTurned;
  const tilt0 = (tiltC + (tiltO - tiltC) * openK) * (1 - rollAmt) + tiltT * rollAmt;
  const spin = (spinC + (POSE.spinOpen - spinC) * openK) * (1 - rollAmt) + POSE.spinTurned * rollAmt;
  // Reading view: while the book opens or a page turns, the camera pulls back
  // and tilts up so the whole book and its thickness show; once it settles,
  // it eases in, more face-on, until the open pages are readable (still
  // never cropping the spread on phones).
  let turning = anims.size > 0 || !!(drag && drag.moved);
  if (!turning) for (let k = 0; k <= MAX_SPREAD; k++) { const p = turnable(k).p; if (p > 0.06 && p < 0.94) { turning = true; break; } }
  const readT = turning ? 0 : 1;
  { let l = !(drag && drag.moved); if (l) for (const [k, a] of anims) { if (Math.abs(turnable(k).p - a.to) > 0.025) { l = false; break; } }
    if (l && !landed) landAt = clock; landed = l; }
  if (!isNarrow() || targetSpread < 1) { focusT = 0; pendingFocus = null; } // (the identity spread has one focus: the data page's fields)
  if (!landed) focusT = 0;
  else if (pendingFocus !== null && clock - Math.max(landAt, pendingAt) > (reduced ? 0.3 : GLANCE)) { focusT = pendingFocus; pendingFocus = null; }
  if (focusTw.to !== focusT) { focusTw.from = focusS; focusTw.to = focusT; focusTw.t0 = clock; focusTw.dur = 0.22 + 0.07 * Math.abs(focusT - focusS); } // glide ~0.29 s, pan ~0.36 s
  if (STILL || reduced) focusS = focusT;
  else { const u = Math.min(1, (clock - focusTw.t0) / focusTw.dur), e = u * u * u * (u * (u * 6 - 15) + 10); focusS = focusTw.from + (focusTw.to - focusTw.from) * e; }
  const fAbs = Math.abs(focusS) * openK;
  if (STILL || reduced) readS = readT; else readS += (readT - readS) * Math.min(1, dt * (readT > readS ? 1.0 : 3.4));
  const readE = readS * readS * (3 - 2 * readS) * openK;
  const tilt = 0; void tilt0; // square to the screen
  const idle = reduced || STILL ? 0 : 1;
  pointer.sx += (pointer.x - pointer.sx) * Math.min(1, dt * 3);
  pointer.sy += (pointer.y - pointer.sy) * Math.min(1, dt * 3);
  const sx = 0;
  const sy = 0;
  const introE = introLift();
  const sz = 0.07 * introE;
  devTilt.sx += (devTilt.x - devTilt.sx) * Math.min(1, dt * 6); devTilt.sy += (devTilt.y - devTilt.sy) * Math.min(1, dt * 6);
  const px = 0, py = 0; // (the pointer steers the glare only; it never tips the book)
  const qX = _q1.setFromAxisAngle(AX, -tilt + sx - py);
  // sway and pointer parallax move the whole world (desk and book), like a
  // hand-held camera; the book only ever turns about the desk normal
  const qY = _q2.setFromAxisAngle(AY, sy + px);
  const qZ = _q3.setFromAxisAngle(AZ, r + spin + sz);
  desk.group.quaternion.copy(qX).multiply(qY);
  holder.quaternion.copy(desk.group.quaternion).multiply(qZ);
  holder.position.set(0, 0, 0); void idle;
  desk.group.position.copy(holder.position);

  // symmetric V when open
  vtilt.rotation.y = -((Math.PI - DIM.openAngle) / 2) * book.cover.p;
  // centre the visible object
  const fe = book.extent.fe, be = book.extent.be;
  const minX = Math.min(0, fe.x), maxX = Math.max(be.x, fe.x);
  center.position.x = -(minX + maxX) / 2;
  center.position.z = -book.extent.z / 2;
  // rest the book on the desk, contact shadow under its footprint
  {
    const zb = bookBottom();
    desk.top.position.z = zb - 0.002;
    desk.props.position.z = zb;
    desk.spin.rotation.z = r + spin + sz;
    desk.shadow.position.set(0, 0, zb + 0.004);
    desk.off.position.set(0.28, -0.55, 0); // the light is up and to the left: the shadow falls a little down and right
    desk.setShadow(maxX - minX, DIM.coverH, 1 + 1.4 * introE, 1 - 0.55 * introE); // softer and fainter while it lands
  }
  // lift the book off the desk along its normal while it lands
  if (introE > 0) holder.position.addScaledVector(_pv.set(0, 0, 1).applyQuaternion(desk.group.quaternion), 2.2 * introE);

  // framing target from the un-swayed pose
  const qb = _q4.setFromAxisAngle(AX, -tilt).multiply(_q5.setFromAxisAngle(AZ, r + spin));
  const H = DIM.coverH / 2;
  const pts = _pts; let np = 0;
  // desktop identity view: frame the data card and most of the facing page,
  // letting the top of the facing page run off frame, like a close photo
  const fitMinX = minX; // White version: the whole book is framed and centred on the identity spread too (the old close crop let the top page run off the screen)
  const gm = 0.3, fr = Math.max(0, focusS) * openK, fl = Math.max(0, -focusS) * openK;
  let lo = fitMinX + (-gm - fitMinX) * fr, hi = maxX + (gm - maxX) * fl; // one page, just past the gutter
  let yLo = -H, yHi = H;
  // Phones, identity spread: its one close-up is the data page's fields. The
  // page already spans the screen's width, so reading it up close means
  // cropping to the block of fields (and the leaf window beside it).
  if (rollAmt > 0.5 && fr > 0) { const k = fr * (rollAmt - 0.5) * 2; lo += (FIELDS.x0 - lo) * k; hi += (FIELDS.x1 - hi) * k; yLo += (FIELDS.y0 - yLo) * k; yHi += (FIELDS.y1 - yHi) * k; }
  for (let ix = 0; ix < 3; ix++) for (let iy = 0; iy < 2; iy++) pts[np++].set((ix === 0 ? lo : ix === 1 ? hi : (lo + hi) / 2) + center.position.x, iy ? yHi : yLo, 0).applyQuaternion(qb);
  const aspect = viewW() / viewH();
  const tanH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const narrow = isNarrow();
  const capFrac = narrow ? captionFrac : 0;   // part of the screen kept for the caption
  // open spreads fill the frame on desktop; phones keep the whole book with room around it
  const fillK = Math.min(1, book.cover.p * 1.4);
  // White version: the book is framed with white room round it. Closed, it
  // stands about three quarters of the screen's height (or four fifths of a
  // phone's width); open spreads grow to just under nine tenths.
  const mx = narrow ? 0.8 + 0.08 * fillK + 0.04 * readE - 0.05 * fAbs : 0.74 + 0.16 * fillK + 0.03 * readE, my = narrow ? 0.8 + 0.14 * fillK + 0.03 * readE : 0.74 + 0.16 * fillK + 0.02 * readE;
  let minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9;
  for (const p of pts) { minx = Math.min(minx, p.x); maxx = Math.max(maxx, p.x); miny = Math.min(miny, p.y); maxy = Math.max(maxy, p.y); }
  // on phones with the hand on, nudge the book left so the hand has room
  const cx = (minx + maxx) / 2 + (narrow && hands.length ? (maxx - minx) * 0.07 : 0), cyy = (miny + maxy) / 2;
  let d = 0;
  // phones fit and centre the book in the visible band, not the whole canvas
  const hf = narrow ? vis.b - vis.t : 1, wf = narrow ? vis.r - vis.l : 1;
  const yc = narrow ? 1 - (vis.t + vis.b) : 0, xc = narrow ? vis.l + vis.r - 1 : 0; // NDC of the visible centre
  const availY = my * (1 - capFrac) * hf;
  for (const p of pts) {
    d = Math.max(d, Math.abs(p.x - cx) / (tanH * aspect * mx * wf) + p.z, Math.abs(p.y - cyy) / (tanH * availY) + p.z);
  }
  const ty = cyy - (capFrac + yc) * d * tanH, tx = cx - xc * d * tanH * aspect;
  if (!cam.init) { cam.x = tx; cam.y = ty; cam.d = d; cam.vx = cam.vy = cam.vd = 0; cam.init = true; }
  const k = reduced || STILL ? 1 : 1 - Math.exp(-dt * (narrow ? 3.4 : 2.6));
  cam.err = Math.hypot(tx - cam.x, ty - cam.y, d - cam.d);
  if (reduced || STILL) { cam.x = tx; cam.y = ty; cam.d = d; cam.vx = cam.vy = cam.vd = 0; }
  else {
    // critically damped: the camera gathers speed and settles, never jumps off
    const w = narrow ? 9.0 : 5.0, n = 3, h = Math.min(0.1, dt) / n; // phones track the quicker glide without lag
    for (let s = 0; s < n; s++) {
      cam.vx += (w * w * (tx - cam.x) - 2 * w * cam.vx) * h; cam.x += cam.vx * h;
      cam.vy += (w * w * (ty - cam.y) - 2 * w * cam.vy) * h; cam.y += cam.vy * h;
      cam.vd += (w * w * (d - cam.d) - 2 * w * cam.vd) * h; cam.d += cam.vd * h;
    }
  }
  void k;
  camera.position.set(cam.x, cam.y, cam.d);
  camera.lookAt(cam.x, cam.y, 0);
}

// ---------------------------------------------------------------------------
// input

const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
let drag = null;

function ray(e) {
  const r = canvasEl.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
}
const _inv = new THREE.Matrix4(), _lo = new THREE.Vector3(), _ld = new THREE.Vector3();
function localPoint() {
  // intersect with the page plane in book-group space
  _inv.copy(book.group.matrixWorld).invert();
  _lo.copy(raycaster.ray.origin).applyMatrix4(_inv);
  _ld.copy(raycaster.ray.direction).transformDirection(_inv);
  if (Math.abs(_ld.z) < 1e-6) return null;
  const t = (book.extent.z - _lo.z) / _ld.z;
  return { x: _lo.x + _ld.x * t, y: _lo.y + _ld.y * t, z: _lo.z + _ld.z * t };
}
// Only the covers and the leaves either side of the open spread can be under
// the pointer; testing all 26 sheets, triangle by triangle, on every pointer
// event was a long task at the start of each swipe.
function hit() {
  const S = targetSpread, m = [book.front.mesh, book.back.mesh];
  for (let k = Math.max(1, S - 1); k <= Math.min(MAX_SPREAD + 1, S + 2); k++) if (book.leaves[k - 1]) m.push(book.leaves[k - 1].mesh);
  const hits = raycaster.intersectObjects(m, false);
  return hits[0] || null;
}
function hitAt(x, y) { ray({ clientX: x, clientY: y }); return hit(); }

function candidate(lp) {
  const S = targetSpread;
  if (!lp) return null;
  if (Math.abs(lp.y) > DIM.coverH / 2 + 0.6) return null;
  if (lp.x > -0.2 && lp.x < book.coverW + 0.6 && S < MAX_SPREAD) return { k: S, dir: 1 };
  if (lp.x < 0.2 && lp.x > -book.coverW - 0.6 && S > 0) return { k: S - 1, dir: -1 };
  return null;
}

canvasEl.addEventListener('pointerdown', (e) => {
  if (!live) { wantOpen = true; return; }
  ray(e);
  const lp = localPoint();
  const c = candidate(lp);
  const touchMode = isNarrow();
  if (e.pointerType === 'touch') heat.touch = onThermo(hit()); // a finger held on the red leaf warms it
  if (!c && !touchMode && !hit()) return;
  canvasEl.setPointerCapture(e.pointerId);
  // (what exactly is under the pointer is only needed if this turns out to be
  // a tap on a link: it is looked up then, not on every touch-down)
  drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: performance.now(), lp0: lp, c, moved: false, hist: [], touch: touchMode, mode: null, f0: focusT };
  // Phones: the camera pulls back from the page to the whole spread as a
  // turn starts, which would slide the page under a finger that has not
  // moved. So a touch scrub is measured on the screen: how many centimetres
  // of page one pixel was worth when the finger came down.
  if (touchMode && lp) {
    ray({ clientX: e.clientX + 16, clientY: e.clientY }); const lx = localPoint();
    ray({ clientX: e.clientX, clientY: e.clientY + 16 }); const ly = localPoint();
    if (lx && ly) { drag.ax = (lx.x - lp.x) / 16; drag.ay = (ly.x - lp.x) / 16; }
  }
});

canvasEl.addEventListener('pointermove', (e) => {
  pointer.x = (e.clientX / viewW()) * 2 - 1;
  pointer.y = -((e.clientY / viewH()) * 2 - 1);
  pointer.on = true;
  if (!book) return;
  if (!drag) { if (e.pointerType !== 'touch') { hoverAt.x = e.clientX; hoverAt.y = e.clientY; hoverAt.dirty = hoverAt.inside = true; } return; } // hover is resolved once a frame (stepHover)
  ray(e);
  const dist = Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0);
  if (drag.touch && !drag.mode) {
    // phones: a drag along the page turns it under the finger (hold it
    // anywhere, release to settle); a swipe while reading one page first
    // pans across to the facing page; anything else resolves on release
    if (dist < 10) return;
    const lp = localPoint(), S = targetSpread;
    drag.mode = 'swipe';
    if (lp && drag.lp0) {
      const dlx = lp.x - drag.lp0.x, dly = lp.y - drag.lp0.y, fwd = dlx < 0;
      const paged = isNarrow() && S >= 2 && pendingFocus === null;
      const pan = paged && ((fwd && focusT === -1) || (!fwd && focusT === 1));
      if (!pan && Math.abs(dlx) > Math.abs(dly) * 0.8) {
        const c = fwd ? (S < MAX_SPREAD ? { k: S, dir: 1 } : null) : (S > 0 ? { k: S - 1, dir: -1 } : null);
        if (c && !anims.has(c.k)) { drag.mode = 'scrub'; drag.c = c; }
      }
    }
  }
  if (drag.touch && drag.mode !== 'scrub') return;
  if (!drag.moved && dist > 6 && drag.c && !anims.has(drag.c.k)) {
    // (a page grabbed before the pages beneath it have arrived is not lifted yet)
    const need = drag.c.dir > 0 ? drag.c.k + 1 : drag.c.k;
    if (!STILL && !spreadReady(need) && performance.now() - drag.t0 < HOLD_MAX_MS) { loadFirst(need); return; }
    drag.moved = true;
    targetSpread = drag.c.dir > 0 ? drag.c.k + 1 : drag.c.k;
    loadFirst(targetSpread);
    drag.hist.push([drag.t0, turnable(drag.c.k).p]); // where the page was when the finger came down: even a flick of a single move has a speed, and is not sent back
    hideHint();
  }
  if (!drag.moved) return;
  canvasEl.style.cursor = 'grabbing';
  let lp = localPoint(); if (!lp) return;
  if (drag.touch && drag.ax != null) lp = { x: drag.lp0.x + drag.ax * (e.clientX - drag.x0) + drag.ay * (e.clientY - drag.y0), y: lp.y };
  const { k, dir } = drag.c;
  const T = turnable(k);
  // the grabbed point swings about the spine on a circle: the leaf angle is
  // the one that puts that point under the finger (seen flat on the page
  // plane), so the page tracks the hand instead of sliding linearly
  const W = DIM.leafW, sg = dir > 0 ? 1 : -1, xs0 = sg * drag.lp0.x, xs = sg * lp.x;
  const rr = Math.max(xs0, W * 0.6);
  const pm = Math.acos(Math.max(-1, Math.min(1, (xs - xs0 + rr) / rr))) / Math.PI;
  const p = dir > 0 ? pm : 1 - pm;
  drag.pT = p;
  drag.yn = Math.max(-1, Math.min(1, drag.lp0.y / (DIM.leafH / 2)));
  drag.hist.push([performance.now(), p]);
  if (drag.hist.length > 6) drag.hist.shift();
});

// While a page is held: it chases the finger with a short lag, and curls more
// the faster it moves (the free edge trails the hand), easing flat as it slows.
function stepDrag(dt) {
  if (!drag || !drag.moved || !drag.c || drag.pT == null) return;
  const { k, dir } = drag.c, T = turnable(k);
  const prev = T.p;
  T.p += (drag.pT - T.p) * Math.min(1, dt * (reduced ? 40 : 20));
  const v = (T.p - prev) / Math.max(1e-3, dt);
  drag.v = (drag.v ?? 0) + (v - (drag.v ?? 0)) * Math.min(1, dt * 12);
  const q = dir > 0 ? T.p : 1 - T.p;
  const speed = Math.min(1, Math.abs(drag.v) / 2.5);
  T.bend = dir * STIFF(k) * Math.sin(Math.PI * q) * (0.78 + 0.32 * speed);
  T.twist = dir * (k === 1 ? 0.06 : 0.42) * (drag.yn || 0) * Math.sin(Math.PI * Math.min(1, q * 1.3));
}

function endDrag(e) {
  const asking = e.pointerType === 'touch' && !devTilt.on ? enableTilt() : null; // iOS: the permission prompt needs a gesture
  if (e.pointerType === 'touch') { pointer.x = pointer.y = 0; pointer.on = false; } // a lifted finger leaves the glare to the tilt
  else if (e.type === 'pointerup') { hoverAt.x = e.clientX; hoverAt.y = e.clientY; hoverAt.inside = true; } // where the mouse let go is where it now hovers
  if (!drag || e.pointerId !== drag.id) return;
  const d = drag; drag = null;
  canvasEl.style.cursor = 'default';
  if (d.touch && !(d.mode === 'scrub' && d.moved)) {
    const dx = e.clientX - d.x0, dy = e.clientY - d.y0;
    const paged = isNarrow() && targetSpread >= 2 && landed;
    if (Math.hypot(dx, dy) > 28) { // swipe: left or up = forward
      const fwd = Math.abs(dx) > Math.abs(dy) ? dx < 0 : dy < 0;
      // reading one page: a swipe first moves across to the facing page
      if (paged && pendingFocus === null && fwd && focusT === -1) { focusT = 1; return; }
      if (paged && pendingFocus === null && !fwd && focusT === 1) { focusT = -1; return; }
      goTo(targetSpread + (fwd ? 1 : -1));
    } else {
      // In the whole-spread glance a link is a few pixels tall and a tap means
      // "show me this page": links only fire once that page is up close.
      const link = linkAt(hitAt(d.x0, d.y0)), close = !paged || (focusT !== 0 && pendingFocus === null);
      if (link && close) return followLink(link);
      // The first tap opens the book, and on iOS it is also the gesture that
      // asks for motion access: the cover waits for the answer, so the
      // opening is not played behind a system dialog.
      if (targetSpread === 0) { if (asking) asking.then(() => goTo(1)); else goTo(1); }
      else if (targetSpread === 1 && landed) focusT = focusT ? 0 : 1; // identity: tap to read the fields up close, tap again for the whole spread
      else if (paged) {
        // tap a page to read it up close; tap again to see the whole spread
        if (focusT !== 0 || pendingFocus !== null) { focusT = 0; pendingFocus = null; }
        else focusT = (d.lp0 ? d.lp0.x < 0 : e.clientX < viewW() / 2) ? -1 : 1;
      } else goTo(targetSpread + (e.clientX > viewW() / 2 ? 1 : -1));
    }
    return;
  }
  if (!d.moved) {
    // tap: link first, then turn by side
    const link = linkAt(hitAt(d.x0, d.y0));
    if (link) return followLink(link);
    if (d.c) goTo(d.c.dir > 0 ? targetSpread + 1 : targetSpread - 1);
    return;
  }
  const { k, dir } = d.c;
  const T = turnable(k);
  let v = 0;
  if (d.hist.length > 1) {
    const [ta, pa] = d.hist[0], [tb, pb] = d.hist[d.hist.length - 1];
    v = (pb - pa) / Math.max(1, tb - ta) * 1000;
  }
  const q = dir > 0 ? T.p : 1 - T.p;
  const qv = dir * v;
  const complete = q > 0.32 || qv > 1.1;
  const to = complete ? (dir > 0 ? 1 : 0) : (dir > 0 ? 0 : 1);
  const tdir = Math.sign(to - T.p) || dir;
  anims.set(k, { spring: true, from: T.p, to, v: Math.max(-6, Math.min(6, v)), tl: clock, dir: tdir, twist0: T.twist, bend0: T.bend });
  targetSpread = complete ? (dir > 0 ? k + 1 : k) : (dir > 0 ? k : k + 1);
  // phones: after a hand turn, the same glance-then-glide as any other turn;
  // a turn let go back returns to the page that was being read
  focusT = 0; pendingAt = clock;
  pendingFocus = isNarrow() && targetSpread >= 2 ? (complete ? (dir > 0 ? -1 : 1) : (d.f0 || null)) : null;
}
canvasEl.addEventListener('pointerup', endDrag);
canvasEl.addEventListener('pointercancel', endDrag);
for (const ev of ['pointerup', 'pointercancel']) canvasEl.addEventListener(ev, () => { heat.touch = false; });
canvasEl.addEventListener('pointerleave', () => { heat.hover = false; hover = null; hoverAt.inside = hoverAt.dirty = false; pointer.x = pointer.y = 0; pointer.on = false; });

let hover = null, hoverLink = null;
// Desktop hover (cursor, corner peek, link under the pointer): a mouse sends
// many moves per frame, and each one used to cast a ray through the book.
const hoverAt = { x: 0, y: 0, dirty: false, inside: false, n: 0 };
function stepHover() {
  if (drag) return;
  // The book also moves under a pointer that is not moving: a click or a key
  // turned the page, the camera eased in. So while the pointer is over the
  // canvas it is looked up again a few times a second, and the cursor and
  // the corner that lifts belong to the spread now under it (they used to
  // wait for the mouse to move).
  if (hoverAt.inside && ++hoverAt.n >= 8) hoverAt.dirty = true;
  if (!hoverAt.dirty) return;
  hoverAt.dirty = false; hoverAt.n = 0;
  ray({ clientX: hoverAt.x, clientY: hoverAt.y });
  const lp = localPoint(), c = candidate(lp), h = c || !anims.size ? hit() : null;
  hover = c && !anims.size ? c : null;
  hoverLink = linkAt(h);
  heat.hover = onThermo(h);
  const cur = hoverLink ? 'pointer' : c || h ? 'grab' : 'default';
  if (canvasEl.style.cursor !== cur) canvasEl.style.cursor = cur;
}
const peek = { k: -1, v: 0 };
function stepPeek(dt) {
  // (a peek lifts a corner off the next spread, so it waits until that
  // spread's pages have arrived: a preview must never be what it reveals)
  const want = hover && !drag && !anims.has(hover.k) && !allPages.some((pg) => !pg.loaded && pg.spread <= targetSpread + 1) ? hover : null;
  if (want && peek.k !== want.k) { if (peek.v < 0.002) { peek.k = want.k; peek.dir = want.dir; } }
  const target = want && peek.k === want.k ? 0.035 : 0;
  peek.v += (target - peek.v) * Math.min(1, dt * 7);
  if (!target && peek.v < 1e-4) peek.v = 0; // let go completely: a corner that only ever approached flat was never at rest, and was reshaped whenever a neighbour turned
  if (peek.k >= 0 && !anims.has(peek.k) && !(drag && drag.moved && drag.c.k === peek.k)) {
    const T = turnable(peek.k);
    const base = peek.dir > 0 ? 0 : 1;
    if (Math.abs(T.p - base) < 0.06) {
      T.p = base + peek.dir * peek.v;
      T.bend = peek.dir * peek.v * (peek.k === 0 ? 3 : 5); // a gentle corner lift, not a curl
      T.twist = 0;
    }
  }
}

// is this hit on the heat-sensitive leaf of the data page?
function onThermo(h) {
  if (!h || !h.uv) return false;
  const f = faces[h.object.userData.sheet], pg = f && f[h.face.materialIndex];
  if (!pg || pg !== pages.data) return false;
  const x = h.uv.y * pg.H, y = h.uv.x * pg.W; // landscape content mm (as linkAt)
  return Math.hypot(x - THERMO.x, y - THERMO.y) < THERMO.s * 0.75;
}
function linkAt(h) {
  if (!h || !h.uv) return null;
  const key = h.object.userData.sheet;
  const f = faces[key]; if (!f) return null;
  const page = f[h.face.materialIndex]; if (!page || !page.hot.length) return null;
  const X = h.uv.x * page.W, Y = (1 - h.uv.y) * page.H;
  for (const s of page.hot) {
    let x = X, y = Y;
    if (s.landscape) { x = page.H - Y; y = X; }
    if (x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h) return s.action;
  }
  return null;
}
function followLink(a) {
  if (a.href) { window.open(a.href, a.href.startsWith('mailto:') ? '_self' : '_blank', 'noopener'); return; }
  if (a.section) { const s = SECTIONS.find((x) => x.id === a.section); if (s) goTo(s.spread); return; }
  if (a.spread != null) goTo(a.spread);
}

addEventListener('keydown', (e) => {
  if (!live) { if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(e.key)) wantOpen = true; return; }
  if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === 'PageDown' || e.key === ' ') { goTo(targetSpread + 1); e.preventDefault(); }
  if (e.key === 'ArrowLeft' || e.key === 'ArrowUp' || e.key === 'PageUp') { goTo(targetSpread - 1); e.preventDefault(); }
  if (e.key === 'Home') goTo(1);
  if (e.key === 'End') goTo(MAX_SPREAD);
});

// ---------------------------------------------------------------------------
// HTML: edge labels, caption, hint

const tabsEl = document.getElementById('tabs');
const capEl = document.getElementById('caption');
const capText = document.createElement('div'); capEl.appendChild(capText);

const hintEl = document.getElementById('hint');
let captionFrac = 0.2;

const tabEls = SECTIONS.map((s) => {
  const b = document.createElement('button');
  b.className = 'tab'; b.type = 'button'; b.dataset.id = s.id;
  b.innerHTML = `<span class="sw" style="background:${TABS[s.id].color}"></span><span class="tx">${s.label}</span>`;
  b.addEventListener('click', () => goTo(s.spread));
  tabsEl.appendChild(b);
  return { el: b, s };
});
const lastSpread = { identity: 1, projects: 4, research: 5 };

let lastActivity = -1e9;
for (const ev of ['pointermove', 'pointerdown', 'keydown', 'touchstart']) addEventListener(ev, () => { lastActivity = performance.now(); }, { passive: true });
function placeTabs() {
  // The section labels only ever show for keyboard focus; without it there
  // is nothing to place, and no layout to read or write every frame.
  if (!tabsEl.contains(document.activeElement)) { if (tabsOn) { tabsOn = false; document.body.classList.remove('tabs-on'); } return; }
  if (!tabsOn) { tabsOn = true; document.body.classList.add('tabs-on'); }
  const S = targetSpread;
  const fe = book.extent.fe, be = book.extent.be;
  // on phones the open upright spread fills the width; the printed tabs and
  // the caption carry navigation there
  const off = isNarrow() && spreadContinuous() > 0.3;
  for (const { el } of tabEls) el.classList.toggle('off', off);
  for (const { el, s } of tabEls) {
    const t = TABS[s.id];
    const yMid = DIM.leafH / 2 - ((t.from + t.to) / 2) * DIM.leafH;
    let side = 0;
    if (S < s.spread) side = 1; else if (S > lastSpread[s.id]) side = -1;
    el.classList.toggle('here', side === 0);
    const x = side >= 0 ? be.x + 0.55 : fe.x - 0.55;
    const v = new THREE.Vector3(x, yMid, 0).applyMatrix4(book.group.matrixWorld).project(camera);
    const px = (v.x * 0.5 + 0.5) * viewW(), py = (-v.y * 0.5 + 0.5) * viewH();
    const w = el.offsetWidth || 90, h = el.offsetHeight || 22;
    tabRects.push({ el, side, x: side < 0 ? px - w : px, y: py - h / 2, w, h });
    el.classList.toggle('left', side < 0);
  }
  // when the book is turned for the identity page, the fore-edge is at the
  // bottom (where the thumbs are): stack the labels beside the book instead
  if (Math.abs(roll(spreadContinuous())) > Math.PI / 4 && !isNarrow()) {
    const pts = [[book.extent.be.x, DIM.coverH / 2], [book.extent.be.x, -DIM.coverH / 2], [book.extent.fe.x, DIM.coverH / 2], [book.extent.fe.x, -DIM.coverH / 2]]
      .map(([x, y]) => new THREE.Vector3(x, y, 0).applyMatrix4(book.group.matrixWorld).project(camera));
    const right = Math.max(...pts.map((v) => (v.x * 0.5 + 0.5) * viewW()));
    const midY = (Math.min(...pts.map((v) => (-v.y * 0.5 + 0.5) * viewH())) + Math.max(...pts.map((v) => (-v.y * 0.5 + 0.5) * viewH()))) / 2;
    tabRects.forEach((r, i) => { r.x = right + 28; r.y = midY - 40 + i * 30; r.el.classList.remove('left'); });
  }
  // keep labels from overlapping (they line up horizontally when the book is turned)
  const rs = tabRects.sort((a, b) => a.x - b.x);
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) {
      const a = rs[i], b = rs[j];
      const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      if (ox > -6 && oy > 0) {
        if (ox + 6 < oy * 3) { const d = (ox + 6) / 2; a.x -= d; b.x += d; }
        else { const d = oy / 2 + 2; if (a.y < b.y) { a.y -= d; b.y += d; } else { a.y += d; b.y -= d; } }
      }
    }
  }
  for (const r of rs) {
    r.x = Math.max(4, Math.min(viewW() - r.w - 4, r.x));
    r.el.style.transform = `translate(${r.x.toFixed(1)}px, ${r.y.toFixed(1)}px)`;
  }
  tabRects.length = 0;
}
const tabRects = [];
let tabsOn = false;

function captionFor(S) {
  const link = (href, text) => `<a href="${href}"${href.startsWith('http') ? ' target="_blank" rel="noopener"' : ''}>${text}</a>`;
  const proj = (p) => `<div class="cp"><b>${p.name}</b> ${p.site ? link(p.url, p.site) : ''}<span>${p.what}${p.more ? ' ' + p.more : ''} (${p.status.toLowerCase()})</span></div>`;
  switch (S) {
    case 0: return `<div class="cp"><b>Emad</b><span>A passport from emad.gg. Tap it to open.</span></div>`;
    case 1: return `<div class="cp"><b>Emad</b><span>${PERSON.role}, ${PERSON.employer}. ${PERSON.place}.</span><span class="ln">${link(LINKS.email, PERSON.email)} · ${link(LINKS.x, PERSON.x)} · ${link(LINKS.github, 'GitHub')}</span></div>`;
    case 2: return `<div class="cp"><b>Contents</b><span>Identity · Projects · Research</span></div>` + proj(ENTRIES[0]);
    case 3: return proj(ENTRIES[1]) + proj(ENTRIES[2]);
    case 4: return proj(ENTRIES[3]) + proj(ENTRIES[4]);
    case 5: return proj(ENTRIES[5]) + `<div class="cp"><b>${RESEARCH.name}</b> ${RESEARCH.fields.map((f) => link(f.href, f.en.toLowerCase())).join(' · ')}<span>${RESEARCH.what} ${RESEARCH.more} (${RESEARCH.status.toLowerCase()})</span></div>`;
  }
  return '';
}
let capShown = -1;
function updateCaption() {
  const S = targetSpread;
  if (S === capShown) return;
  capShown = S;
  capText.innerHTML = captionFor(S);

}

let hintTimer = 0;
function hideHint() { hintEl.classList.add('gone'); }

// ---------------------------------------------------------------------------
// loop

// The part of the canvas a visitor can actually see. The canvas spans the
// large viewport (so the felt runs under translucent bars), but Safari's
// opaque bars, the home indicator and the notch cover some of it; phones
// frame the book in what is left, from visualViewport and the safe-area
// insets, so it sits centred in the visible screen in every state.
const vis = { t: 0, b: 1, l: 0, r: 1 };
const safeProbe = document.createElement('div');
safeProbe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
document.body.appendChild(safeProbe);
function measureVisible() {
  const W = viewW(), H = viewH(), rc = canvasEl.getBoundingClientRect(), vv = window.visualViewport;
  let top = 0, bot = H, left = 0, right = W;
  if (vv) { top = Math.max(top, vv.offsetTop - rc.top); bot = Math.min(bot, vv.offsetTop + vv.height - rc.top); left = Math.max(left, vv.offsetLeft - rc.left); right = Math.min(right, vv.offsetLeft + vv.width - rc.left); }
  else bot = Math.min(bot, innerHeight - rc.top);
  const cs = getComputedStyle(safeProbe), px = (v) => parseFloat(v) || 0;
  top += px(cs.paddingTop); bot -= px(cs.paddingBottom); left += px(cs.paddingLeft); right -= px(cs.paddingRight);
  const sim = params.get('vv'); // test only: simulate browser bars, "hidden css px at top,bottom"
  if (sim) { const [a, b] = sim.split(',').map(Number); top = Math.max(top, a || 0); bot = Math.min(bot, H - (b || 0)); }
  if (bot - top < H * 0.3 || right - left < W * 0.3) { top = 0; bot = H; left = 0; right = W; }
  vis.t = top / H; vis.b = bot / H; vis.l = left / W; vis.r = right / W;
}
function resize() {
  const w = viewW(), h = viewH();
  measureVisible();
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  if (composer) { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h); }
  captionFrac = 0; // nothing on screen but the passport
  // phones: a tall frame sees far more desk than the key light's pool, which
  // fell to black above and below the book and read as letterboxing. Widen
  // the pool and lift the bounce so the felt runs to every edge.
  const n = isNarrow();
  // The depth-of-field pass draws the whole scene a second time (for depth)
  // and blurs it. On a phone the book fills the frame and nothing behind it
  // is far enough to blur, so that work bought nothing: skip it there.
  key.angle = n ? 0.78 : 0.36;
  fill.intensity = n ? 0.3 : 0.14;
  windowLight.intensity = n ? 1.8 : 1.3;
}
addEventListener('resize', resize);
addEventListener('orientationchange', () => setTimeout(resize, 120));
if (window.visualViewport) { visualViewport.addEventListener('resize', resize); visualViewport.addEventListener('scroll', measureVisible); }

let last = performance.now();
let openAt = Infinity;
// The first opening reshapes every sheet of the book on every frame, and a
// JavaScript engine runs code it has only seen once several times slower
// than code it has optimised: those first frames were the slowest of the
// whole visit. So, before anything is shown, the book is put through an
// opening, the data card coming off and a held, twisted page (nothing is
// drawn), and a few pointer rays are cast, then everything is put back.
function warmUp() {
  const T = [book.cover, ...book.turn.slice(0, MAX_SPREAD)], saved = T.map((t) => [t.p, t.bend, t.twist]);
  for (let i = 1; i <= 14; i++) {
    const u = i / 14;
    book.cover.p = Math.min(1, u * 2);
    book.turn[0].p = Math.max(0, u * 2 - 1);
    book.turn[1].p = Math.max(0, u * 2 - 1.2); book.turn[1].bend = 0.6 * u; book.turn[1].twist = i % 2 ? 0.3 * u : 0;
    book.update();
  }
  T.forEach((t, i) => { [t.p, t.bend, t.twist] = saved[i]; });
  book.update();
  scene.updateMatrixWorld();
  for (let i = 0; i < 3; i++) hitAt(viewW() * (0.35 + 0.15 * i), viewH() * 0.5);
}
function start() {
  resize();
  // stays closed until the visitor opens it (click, tap, drag, swipe or a key)
  book.update();
  // warm up: compile every shader and upload textures while the canvas is
  // still transparent, so the first visible frames don't stall
  pose(0); updateGlare(0); scene.updateMatrixWorld();
  renderer.compile(scene, camera);
  if (composer) { composer.render(); composer.render(); } else { renderer.render(scene, camera); renderer.render(scene, camera); }
  mark('compiled');
  warmUp();
  mark('ready');
  // The canvas fades in and the closed passport lands at once: nothing else
  // runs during the landing (the page images are arriving and decoding off
  // the main thread meanwhile). The book answers input once it lies still; a
  // tap or key that came earlier is kept, and opens it the moment it can.
  const resume = resumeFrom();
  if (resume) introPending = false; // back from a lost context: no landing, straight to the page being read
  document.body.classList.add('ready');
  last = performance.now();
  requestAnimationFrame(frame);
  setTimeout(() => {
    if (resume) window.__passport.setSpread(resume);
    live = true; mark('live');
    if (wantOpen && !resume) goTo(1);
  }, reduced || STILL || resume ? 0 : INTRO_MS + 60);
}

const frameLog = [];
// test only (tools/flip-perf.mjs): where each frame's script time went
const PHASES = window.__perf ? (window.__perf.phases = []) : null;
// A phone that cannot hold the frame rate gets fewer pixels, not a slower
// passport: if frames run long for most of a second, step the pixel ratio
// down (never below 1.25, never back up, and not under test automation,
// where the software renderer is always slow).
const adapt = { on: coarse && !navigator.webdriver && !STILL, n: 0, slow: 0, pr: Math.min(devicePixelRatio, 2) };
function adaptQuality(ms) {
  if (!adapt.on || ms > 250) return; // a stall (tab switch, page build) is not a frame rate
  adapt.n++; if (ms > 25) adapt.slow++;
  if (adapt.n < 50) return;
  if (adapt.slow > 30 && adapt.pr > 1.25) {
    adapt.pr = Math.max(1.25, adapt.pr - 0.25);
    renderer.setPixelRatio(adapt.pr); resize();
  }
  adapt.n = adapt.slow = 0;
}
function frame(now) {
  if (frameLog.length < 400) frameLog.push(now - last);
  adaptQuality(now - last);
  // test only: window.__manual = { steps, dt } is a fixed clock, one step per requested frame
  const man = window.__manual;
  if (man && man.steps <= 0 && !man.draw) { last = now; requestAnimationFrame(frame); return; } // paused: nothing moves, nothing to draw
  const dt = man ? (man.steps > 0 ? (man.steps--, man.dt || 1 / 60) : 0) : Math.min(0.1, (now - last) / 1000); last = now;
  if (man) man.draw = false;
  if (introPending && ++introFrames >= 3) { introPending = false; introStart = now; }
  if (!window.__freeze) clock += dt;
  if (now >= openAt) { openAt = Infinity; goTo(1); }
  if (held && (spreadReady(held.s) || performance.now() - held.at > HOLD_MAX_MS)) goTo(held.s, true);
  // Page images that have arrived go to the GPU a strip a frame; none while
  // the book is visibly dropping, only over the last, slow part of the
  // landing (stills take them all at once).
  const ph0 = PHASES ? performance.now() : 0;
  if (introLift() <= 0.08) do uploadOne(); while (STILL && uploads.length);
  const ph1 = PHASES ? performance.now() : 0;
  stepAnims(dt);
  stepDrag(dt);
  stepHover();
  stepPeek(dt);
  // Pages never pass through each other, however the turns were started (a
  // held page, a flick, taps in a hurry): no page is further over than the
  // one before it.
  for (let k = 1; k <= MAX_SPREAD; k++) {
    const a = turnable(k - 1), b = turnable(k);
    if (b.p <= a.p) continue;
    b.p = a.p;
    // held back with nothing left driving it (its own turn ended first): it follows the page ahead home
    if (!anims.has(k) && !(drag && drag.moved && drag.c && drag.c.k === k)) anims.set(k, { spring: true, from: b.p, to: k < targetSpread ? 1 : 0, v: 0, tl: clock, dir: 1, twist0: 0, bend0: 0 });
  }
  for (let k = 0; k <= MAX_SPREAD; k++) { const pk = turnable(k).p; if (dt > 0) speed[k] = (pk - lastP[k]) / dt; lastP[k] = pk; }
  book.update();
  const ph2 = PHASES ? performance.now() : 0;
  pose(dt);
  updateGlare(dt);
  scene.updateMatrixWorld();
  placeHands(dt);
  scene.updateMatrixWorld();
  placeTabs();
  updateCaption();
  const ph3 = PHASES ? performance.now() : 0;
  if (composer) composer.render(); else renderer.render(scene, camera);
  if (PHASES) PHASES.push([ph0, ph1 - ph0, ph2 - ph1, ph3 - ph2, performance.now() - ph3]); // upload, book, pose and DOM, render
  if (man && man.done && dt > 0) { const d = man.done; man.done = null; d({ ids: IDS ? readIds() : null, anims: anims.size, leaves: [book.cover, ...book.turn.slice(0, 6)].map((T) => [T.p, T.bend, T.twist]) }); }
  requestAnimationFrame(frame);
}

// Test only (?ids): each face of each sheet is drawn in a flat colour that
// encodes which sheet and which face it is, with no lighting, desk or
// post-processing; readIds() then counts the pixels of every face on screen.
function applyIds() {
  const mat = (idx, face) => new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB((10 * (idx + 1)) / 255, (60 + 60 * face) / 255, 250 / 255, THREE.SRGBColorSpace), toneMapped: false });
  [book.front, book.back, ...book.leaves].forEach((sh, idx) => { sh.mesh.material = [mat(idx, 0), mat(idx, 1), mat(idx, 2)]; });
  desk.group.visible = false; renderer.shadowMap.enabled = false;
}
let idBuf = null;
function readIds() {
  const gl = renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
  if (!idBuf || idBuf.length !== w * h * 4) idBuf = new Uint8Array(w * h * 4);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, idBuf);
  const hist = {};
  for (let i = 0; i < idBuf.length; i += 4) {
    if (idBuf[i + 2] < 247) continue;
    const r = idBuf[i], g = idBuf[i + 1], ri = Math.round(r / 10), gi = Math.round((g - 60) / 60);
    if (ri < 1 || gi < 0 || gi > 2 || Math.abs(r - ri * 10) > 2 || Math.abs(g - 60 - gi * 60) > 2) continue; // an antialiased edge, not a face
    const key = (ri - 1) * 3 + gi; hist[key] = (hist[key] || 0) + 1;
  }
  return hist;
}

// ---------------------------------------------------------------------------
// hands: thumbs over the bottom edge at the book's on-screen lower corners

// No hand by default: the book alone. ?hands brings the old thumb back.
const hands = params.has('hands') ? [new Thumb({ desk: true })] : []; // no hand by default; ?hands shows the thumb
hands.forEach((h) => { scene.add(h.group); scene.add(h.blade); h.fingers.forEach((f) => scene.add(f)); });
const hv = { N: new THREE.Vector3(), R: new THREE.Vector3(), D: new THREE.Vector3(), C: new THREE.Vector3(), X: new THREE.Vector3(), Y: new THREE.Vector3(), m: new THREE.Matrix4() };
const handRay = new THREE.Raycaster();
function placeHands(dt) {
  if (!hands.length) return;
  const bm = book.group.matrixWorld;
  const { N, R, D, C, X, Y, m } = hv;
  N.set(0, 0, 1).transformDirection(bm);
  R.set(1, 0, 0).applyQuaternion(camera.quaternion); R.addScaledVector(N, -R.dot(N)).normalize();
  D.set(0, -1, 0).applyQuaternion(camera.quaternion); D.addScaledVector(N, -D.dot(N)).normalize();
  const fe = book.extent.fe, be = book.extent.be, H = DIM.coverH / 2;
  const xs = [Math.min(0, fe.x), Math.max(be.x, fe.x)];
  const corners = [];
  for (const x of xs) for (const y of [-H, H]) corners.push(new THREE.Vector3(x, y, 0).applyMatrix4(bm));
  C.set(0, 0, 0); corners.forEach((c) => C.add(c)); C.multiplyScalar(1 / corners.length);
  const want = anims.size || (drag && drag.moved) ? 1 : 0;
  for (const h of hands) {
    const s = h.side;
    let best = null, bs = -1e9;
    for (const c of corners) { const v = c.clone().sub(C); const sc = v.dot(R) * s + v.dot(D); if (sc > bs) { bs = sc; best = c; } }
    // on the turned identity spread the thumb holds the lower margin, below the machine band
    const turned = Math.abs(roll(spreadContinuous())) > Math.PI / 4;
    const target = best.clone().addScaledVector(R, -s * (turned ? (isNarrow() ? 2.3 : 2.6) : 1.25)).addScaledVector(D, turned ? -0.72 : -1.05);
    if (h.lift < 0.05 || !h.contact) {
      handRay.set(target.clone().addScaledVector(N, 8), N.clone().negate());
      const hit = handRay.intersectObjects(book.meshes(), false)[0];
      h.contact = hit ? hit.point.clone() : target;
      // a slight dent in the sheet under the pad
      if (hit) {
        const lp = hit.point.clone().applyMatrix4(new THREE.Matrix4().copy(bm).invert());
        const key = hit.object.userData.sheet;
        h.dent = { key, s: Math.abs(lp.x) + 0.15, y: lp.y };
      }
    }
    h.lift += (want - h.lift) * Math.min(1, dt * 7);
    if (h.dent) book.setDent(h.dent.key, h.dent.s, h.dent.y, 0.07 * (1 - h.lift));
    h.contactMesh.visible = false;
    CONTACT.cK.value = 1 - h.lift;
    if (isNarrow()) X.copy(D).multiplyScalar(-0.38).addScaledVector(R, -s * 0.92).normalize();
    else if (turned) X.copy(D).multiplyScalar(-0.1).addScaledVector(R, -s * 0.99).normalize();
    else X.copy(D).multiplyScalar(-0.7).addScaledVector(R, -s * 0.7).normalize();
    Y.crossVectors(N, X);
    m.makeBasis(X, Y, N);
    h.group.quaternion.setFromRotationMatrix(m);
    // seat the pad: pressed slightly into the (dented) page
    h.group.position.copy(h.contact).addScaledVector(N, h.lift * 1.5 - 0.06 * (1 - h.lift)).addScaledVector(X, -h.lift * 1.4);
    // hand blade behind the corner
    { const bx = R.clone().multiplyScalar(s), by = D.clone().negate(), bz = N.clone(); m.makeBasis(bx, by, bz); h.blade.quaternion.setFromRotationMatrix(m); h.blade.position.copy(best); }
    h.group.updateMatrixWorld();
    CONTACT.cA.value.set(1.35, 0, 0.5).applyMatrix4(h.group.matrixWorld);
    CONTACT.cB.value.set(-2.6, 0, h.desk ? 0.7 : 0.15).applyMatrix4(h.group.matrixWorld);
    if (h.desk) h.blade.visible = false; // palm and fingers would sit under the desk
    if (h.finger) { const cp = Math.min(1, Math.max(0, book.cover.p)); const tuck = Math.sin(Math.PI * cp); h.finger.position.set(-0.6 * tuck, 0, -2.6 * tuck); h.finger.visible = tuck < 0.98; }
    // fingertips round the outer edge, above the thumb, from behind the book
  }
}

// test hooks for screenshots
window.__passport = {
  hands, CONTACT, desk,
  goTo, setSpread(s) { anims.clear(); for (let k = 0; k <= MAX_SPREAD; k++) { const T = turnable(k); T.p = k < s ? 1 : 0; T.bend = 0; T.twist = 0; } targetSpread = s; cam.init = false; },
  get book() { return book; },
  ready: () => live && (!(STILL || IDS) || pagesLoaded()), // stills wait for every page image; a visitor does not
  loaded: pagesLoaded, uploadLog: () => UPLOADS.slice(),
  loader: () => FLIP_OK.then((ok) => (ok ? 'bitmap' : 'img')), // test hook: which way this browser decodes the page images
  frames: () => frameLog.slice(),
  boot: BOOT,
  pick(x, y) { ray({ clientX: x, clientY: y }); const h = hit(); if (!h) return null; const f = faces[h.object.userData.sheet]; const pg = f && f[h.face.materialIndex]; return { sheet: h.object.userData.sheet, mi: h.face.materialIndex, uv: h.uv && [h.uv.x, h.uv.y], hot: pg ? pg.hot.length : -1, W: pg && pg.W, link: linkAt(h) }; },
  setFocus(f) { focusT = f; pendingFocus = null; }, // test hook: read one page (phones)
  setPointer(x, y, on = true) { pointer.x = pointer.sx = x; pointer.y = pointer.sy = y; pointer.on = on; }, // test hook: steer the glare (-1..1)
  setTurn(k, p, bend = 0) { const T = turnable(k); T.p = p; T.bend = bend; T.twist = 0; }, // test hook: pose one leaf mid-turn
  setHeat(v) { HEAT.value = v; }, // test hook: the red leaf warmed (1) or cool (0)
  tilt: () => ({ on: devTilt.on, x: +devTilt.sx.toFixed(3), y: +devTilt.sy.toFixed(3) }),
  tune: TUNE,
  // test hook: let go of a held page exactly as endDrag does (k, where it is, how it is bent, its speed, where it settles)
  release(k, p, bend, twist, v, to) { const T = turnable(k); T.p = p; T.bend = bend; T.twist = twist; anims.set(k, { spring: true, from: p, to, v, tl: clock, dir: Math.sign(to - p) || 1, twist0: twist, bend0: bend }); targetSpread = to > 0.5 ? k + 1 : k; },
  // test hook: hold a page mid-turn the way a finger does (stepDrag's shape at rest speed)
  hold(k, p, dir, yn = 0) { const T = turnable(k), q = dir > 0 ? p : 1 - p; T.p = p; T.bend = dir * STIFF(k) * Math.sin(Math.PI * q) * 0.78; T.twist = dir * (k === 1 ? 0.06 : 0.42) * yn * Math.sin(Math.PI * Math.min(1, q * 1.3)); },
  leaf: (k) => { const T = turnable(k); return { p: T.p, bend: T.bend, twist: T.twist }; },
  unfilled: () => allPages.filter((pg) => !pg.loaded).map((pg) => pg.name),
  state: () => ({ target: targetSpread, now: spreadNow(), cover: book.cover.p, turn: book.turn.slice(0, 5).map((t) => +t.p.toFixed(3)), anims: anims.size, focus: +focusS.toFixed(2), focusT, pending: pendingFocus, cam: +((cam.err || 0) + Math.hypot(cam.vx, cam.vy, cam.vd)).toFixed(3) }),
};

// Safari can drop the WebGL context of a tab left in the background; every
// texture here is generated, so the clean recovery is to start again, on
// the spread the visitor was reading.
canvasEl.addEventListener('webglcontextlost', (e) => { e.preventDefault(); try { sessionStorage.setItem('passport-spread', String(targetSpread)); } catch {} });
canvasEl.addEventListener('webglcontextrestored', () => location.reload());
function resumeFrom() {
  let s = 0; try { s = +(sessionStorage.getItem('passport-spread') || 0); sessionStorage.removeItem('passport-spread'); } catch {}
  return s > 0 && s <= MAX_SPREAD ? s : 0;
}

boot().catch((e) => { console.error(e); document.body.classList.add('failed'); });
