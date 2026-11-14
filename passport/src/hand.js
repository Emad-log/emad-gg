// One right thumb holding the book's lower outer corner. No full hand:
// a stylised hand reads worse than none, so only the thumb is visible and
// it leaves the frame at the bottom right.
// Local frame: origin = pad contact on the page, +X = toward the thumb tip,
// +Z = page normal, +Y = Z x X.

import * as THREE from 'three';
import { makeNoise, rng } from './noise.js';

// ---- shape -----------------------------------------------------------------

// centre line of the thumb: [x, z, halfWidth, halfHeight]
const SPINE = [
  [1.8, 0.44, 0.04, 0.04],
  [1.76, 0.44, 0.22, 0.19],
  [1.66, 0.46, 0.38, 0.3],
  [1.5, 0.49, 0.52, 0.4],
  [1.28, 0.52, 0.64, 0.48],
  [1.0, 0.54, 0.73, 0.53],
  [0.64, 0.56, 0.79, 0.57],
  [0.22, 0.58, 0.83, 0.6],
  [-0.3, 0.62, 0.88, 0.63],
  [-0.8, 0.66, 0.97, 0.67], // interphalangeal knuckle
  [-1.2, 0.6, 0.95, 0.65],
  [-1.7, 0.42, 0.97, 0.67],
  [-2.3, 0.12, 1.06, 0.72],
  [-3.0, -0.28, 1.25, 0.8],
  [-3.8, -0.72, 1.55, 0.92],
  [-4.8, -1.2, 2.0, 1.08],
  [-6.2, -1.85, 2.6, 1.3],
  [-8.0, -2.6, 3.1, 1.55],
  [-10.5, -3.6, 3.5, 1.9],
  [-14, -5.2, 3.7, 2.0],
  [-19, -7.6, 3.6, 2.0],
  [-19.3, -7.7, 0.05, 0.05],
];
const SEGS = 40;
// On the desk the hand can't wrap behind the book: past the knuckle the
// thumb and hand rise gently off the page and leave the frame low right.
const SPINE_DESK = SPINE.map(([x, z, w, h]) => [x, x < -1.7 ? 0.42 + (-1.7 - x) * 0.3 : z, w, h]);

// side of the index finger under the book edge: tip at +X, leaving at -X
export const FINGER = [
  [4.2, 0, 0.05, 0.05], [4.15, 0, 0.42, 0.4], [4.0, 0.02, 0.62, 0.58], [3.6, 0.05, 0.74, 0.7], [2.9, 0.08, 0.78, 0.74],
  [2.1, 0.12, 0.82, 0.78], [1.4, 0.16, 0.86, 0.82], [0.6, 0.2, 0.9, 0.86], [-0.4, 0.24, 0.95, 0.9], [-1.6, 0.3, 1.02, 0.96],
  [-3.0, 0.4, 1.15, 1.05], [-4.6, 0.55, 1.5, 1.2], [-6.5, 0.7, 2.1, 1.4], [-9, 0.85, 2.8, 1.6], [-13, 1.0, 3.2, 1.8], [-18, 1.1, 3.2, 1.8], [-18.3, 1.1, 0.05, 0.05],
];

function ringPoint(i, t, out, sp = SPINE) {
  // elliptical section, pad side flattened, slight asymmetric bulge
  const [x, z, w, h] = sp[i];
  const sn = Math.sin(t), cs = Math.cos(t);
  const pad = sn < 0 ? -Math.pow(-sn, 0.5) * (i < 9 ? 0.55 : 0.8) : sn * (1 - 0.06 * cs); // pad flattens where it presses
  out.set(x, w * cs, z + h * pad);
  return out;
}

function thumbGeometry(sp = SPINE) {
  const SPINE_ = sp;
  const n = sp.length;
  const pos = [], uv = [], idx = [];
  const p = new THREE.Vector3();
  // cumulative length for u
  const len = [0];
  for (let i = 1; i < n; i++) len.push(len[i - 1] + Math.hypot(SPINE_[i][0] - SPINE_[i - 1][0], SPINE_[i][1] - SPINE_[i - 1][1]));
  const L = len[n - 1];
  for (let i = 0; i < n; i++) for (let k = 0; k <= SEGS; k++) {
    const t = (k / SEGS) * Math.PI * 2;
    ringPoint(i, t, p, SPINE_);
    pos.push(p.x, p.y, p.z);
    uv.push(Math.sqrt(len[i] / L), k / SEGS);
  }
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < SEGS; k++) {
    const a = i * (SEGS + 1) + k, b = a + 1, c = a + SEGS + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.userData.L = L;
  g.userData.len = len;
  return g;
}

// Nail: a patch that hugs the top of the distal segment.
function nailGeometry() {
  const iA = 2, iB = 6; // ring range (tip side -> joint side)
  const ang0 = Math.PI / 2 - 0.8, ang1 = Math.PI / 2 + 0.8;
  const NU = 14, NV = 12;
  const pos = [], uv = [], idx = [];
  const p = new THREE.Vector3(), q = new THREE.Vector3();
  for (let a = 0; a <= NU; a++) {
    // interpolate along rings
    const f = a / NU, fi = iA + (iB - iA) * (1 - f);
    const i0 = Math.floor(fi), i1 = Math.min(SPINE.length - 1, i0 + 1), fr = fi - i0;
    for (let b = 0; b <= NV; b++) {
      // narrower at the base, square-ish free edge at the tip
      const taper = 0.78 + 0.22 * Math.sin(Math.min(1, f * 1.3) * Math.PI / 2);
      const t = Math.PI / 2 + (ang0 - Math.PI / 2 + (ang1 - ang0) * (b / NV)) * taper;
      ringPoint(i0, t, p); ringPoint(i1, t, q); p.lerp(q, fr);
      // lift above the skin, more at the free edge, plus transverse curve
      const cb = b / NV * 2 - 1;
      const lift = 0.014 + 0.032 * (1 - cb * cb) + 0.03 * Math.pow(f, 5);
      const nrm = new THREE.Vector3(0, p.y, p.z - SPINE[i0][1]).normalize();
      p.addScaledVector(nrm, lift);
      pos.push(p.x, p.y, p.z);
      uv.push(f, b / NV);
    }
  }
  for (let a = 0; a < NU; a++) for (let b = 0; b < NV; b++) {
    const i = a * (NV + 1) + b, j = i + 1, k = i + NV + 1, l = k + 1;
    idx.push(i, j, k, j, l, k);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Generic tube along an arbitrary 3D path with rotation-minimising frames.
// pts: [{ p: Vector3, w, h }]; nail side = +sin(t) = along frame normal.
function tubeFrames(pts, up0) {
  const n = pts.length, T = [], N = [], B = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)].p, b = pts[Math.min(n - 1, i + 1)].p;
    T.push(new THREE.Vector3().subVectors(b, a).normalize());
  }
  let nrm = up0.clone().addScaledVector(T[0], -up0.dot(T[0])).normalize();
  for (let i = 0; i < n; i++) {
    if (i > 0) { const q = new THREE.Quaternion().setFromUnitVectors(T[i - 1], T[i]); nrm = nrm.clone().applyQuaternion(q); }
    N.push(nrm.clone()); B.push(new THREE.Vector3().crossVectors(T[i], nrm).normalize());
  }
  return { T, N, B };
}
function tubePoint(pts, F, i, t, out) {
  const { p, w, h } = pts[i];
  const sn = Math.sin(t), cs = Math.cos(t);
  const pad = sn < 0 ? -Math.pow(-sn, 0.62) * 0.82 : sn;
  return out.copy(p).addScaledVector(F.B[i], w * cs).addScaledVector(F.N[i], h * pad);
}
function tubeGeometry(pts, up0, segs = 36, uvPow = 0.5) {
  const F = tubeFrames(pts, up0), n = pts.length;
  const len = [0];
  for (let i = 1; i < n; i++) len.push(len[i - 1] + pts[i].p.distanceTo(pts[i - 1].p));
  const L = len[n - 1];
  const pos = [], uv = [], idx = [], q = new THREE.Vector3();
  for (let i = 0; i < n; i++) for (let k = 0; k <= segs; k++) {
    tubePoint(pts, F, i, (k / segs) * Math.PI * 2, q);
    pos.push(q.x, q.y, q.z); uv.push(Math.pow(len[i] / L, uvPow), k / segs);
  }
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < segs; k++) {
    const a = i * (segs + 1) + k, b = a + 1, c = a + segs + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  g.userData = { L, len, F };
  return g;
}
function tubeNail(pts, F, i0, i1) {
  const NU = 12, NV = 10, pos = [], uv = [], idx = [], q = new THREE.Vector3(), r = new THREE.Vector3();
  for (let a = 0; a <= NU; a++) {
    const f = a / NU, fi = i1 + (i0 - i1) * f, j0 = Math.floor(fi), j1 = Math.min(pts.length - 1, j0 + 1), fr = fi - j0;
    for (let b = 0; b <= NV; b++) {
      const t = Math.PI / 2 + (b / NV - 0.5) * 2.0;
      tubePoint(pts, F, j0, t, q); tubePoint(pts, F, j1, t, r); q.lerp(r, fr);
      const nn = F.N[j0].clone().multiplyScalar(Math.sin(t)).addScaledVector(F.B[j0], Math.cos(t)).normalize();
      q.addScaledVector(nn, 0.012 + 0.02 * Math.pow(f, 5));
      pos.push(q.x, q.y, q.z); uv.push(f, b / NV);
    }
  }
  for (let a = 0; a < NU; a++) for (let b = 0; b < NV; b++) { const i = a * (NV + 1) + b, j = i + 1, k = i + NV + 1, l = k + 1; idx.push(i, j, k, j, l, k); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

// A fingertip curling round the book's outer edge from behind.
// Frame: +X outward past the edge, +Z toward the viewer, origin on the edge
// at mid-thickness. Tip first, then back behind the book.
function fingertipPath(width, reach) {
  const P = [];
  const add = (x, z, w, h) => P.push({ p: new THREE.Vector3(x, 0, z), w, h });
  const pts = [
    [0.05 + reach * 0.15, 0.62, 0.05], [0.1 + reach * 0.2, 0.6, 0.32], [0.25 + reach * 0.3, 0.55, 0.52], [0.45 + reach * 0.5, 0.42, 0.68],
    [0.7 + reach * 0.7, 0.18, 0.76], [0.82 + reach * 0.8, -0.15, 0.8], [0.75 + reach * 0.75, -0.55, 0.84], [0.45, -0.95, 0.88],
    [-0.2, -1.2, 0.92], [-1.2, -1.3, 0.96], [-2.6, -1.35, 1.0], [-4.5, -1.4, 1.05],
  ];
  for (const [x, z, f] of pts) add(x, z, width * f, width * 0.92 * f);
  return P;
}
const FINGER_UP = new THREE.Vector3(1, 0, 0.6).normalize();

// ---- textures --------------------------------------------------------------

function skinTextures(L, len, { knuckles = null, joint2 = null, separations = null, uvPow = 0.5 } = {}) {
  const W = 1024, H = 512;
  const col = document.createElement('canvas'); col.width = W; col.height = H;
  const nrmC = document.createElement('canvas'); nrmC.width = W; nrmC.height = H;
  const g = col.getContext('2d');
  const nz = makeNoise(7), r = rng(17);
  const img = g.createImageData(W, H);
  const hgt = new Float32Array(W * H);
  // u = along (0 tip .. 1 wrist), v = around (0.25 = top/nail side, 0.75 = pad)
  const uKnuckle = knuckles != null ? knuckles : len[9] / L, uJoint2 = joint2 != null ? joint2 : len[15] / L;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = Math.pow(x / W, 1 / uvPow), v = y / H;
    const top = Math.max(0, Math.sin(v * Math.PI * 2)); // 1 on the nail side
    const pad = Math.max(0, -Math.sin(v * Math.PI * 2));
    // base tone (warm medium), redder toward the tip and on the pad, paler on top
    let R = 0.64, G = 0.52, B = 0.46;
    const tip = Math.max(0, 1 - u / 0.1);
    R += 0.11 * tip + 0.05 * pad; G -= 0.07 * tip + 0.03 * pad; B -= 0.05 * tip + 0.01 * pad; // blood under the pressed tip
    R -= 0.02 * top; G += 0.005 * top;
    // pink over the knuckles, yellower toward the palm
    const kn = (Array.isArray(uKnuckle) ? uKnuckle : [uKnuckle]).reduce((a, uk) => a + Math.exp(-Math.pow((u - uk) / 0.05, 2)), 0) * top;
    R += 0.12 * kn; G -= 0.07 * kn; B -= 0.03 * kn;
    const vein = top * Math.max(0, u - 0.3) * Math.pow(Math.max(0, 1 - Math.abs(nz.n2(u * 9, v * 3 + 4) * 4 - 0.6)), 6);
    R -= 0.05 * vein; G -= 0.02 * vein; B += 0.03 * vein;
    const base = Math.max(0, (u - 0.45) / 0.55);
    R += 0.01 * base; G += 0.02 * base; B -= 0.035 * base;
    const mott = nz.fbm(u * 40, v * 20, 3) * 0.06, blot = Math.max(0, nz.fbm(u * 90 + 7, v * 45, 2)) * 0.06;
    R += mott + blot * 0.6; G += mott * 0.8 - blot * 0.5; B += mott * 0.7 - blot * 0.3;
    // knuckle creases on top: a few curved lines
    let crease = 0;
    for (const uk of (Array.isArray(uKnuckle) ? uKnuckle : [uKnuckle])) {
      for (let c = -2; c <= 2; c++) {
        // a few gently curved folds, each with its own drift and break-up
        const du = (u - uk - c * 0.009 - 0.0018 * Math.sin(v * 7 + c * 1.9) - 0.002 * nz.n2(v * 14 + c * 3, c)) * 300;
        const breakup = 0.55 + 0.45 * Math.max(0, nz.n2(v * 22 + c * 7, uk * 40));
        crease += Math.exp(-du * du) * (1 - Math.abs(c) * 0.25) * breakup;
      }
    }
    crease *= top * top;
    if (separations) for (const us of separations) { const du = (u - us - 0.003 * Math.sin(v * 18)) * 120; crease += 1.6 * Math.exp(-du * du) * Math.max(0, Math.cos((v - 0.25) * Math.PI * 2)); }
    const crease2 = Math.exp(-Math.pow((u - uJoint2) * 160, 2)) * top * 0.6;
    // pores / fine skin lines
    const pore = (r() < 0.07 ? 1 : 0) * 0.45 + Math.max(0, nz.n2(u * 520, v * 260)) * 0.45;
    const lines = Math.pow(Math.abs(Math.sin((u * 220 + nz.n2(u * 30, v * 30) * 2.5) * Math.PI)), 18) * 0.25 * pad * Math.max(0, 1 - u / 0.2)
      + (Math.pow(Math.abs(Math.sin((u * 160 + v * 60 + nz.n2(u * 20, v * 9) * 3) * Math.PI)), 30) + Math.pow(Math.abs(Math.sin((u * 150 - v * 70 + nz.n2(u * 17 + 5, v * 11) * 3) * Math.PI)), 30)) * 0.035 * (1 - pad);
    const dark = 0.32 * crease + 0.18 * crease2 + 0.09 * pore + 0.14 * lines;
    const o = (y * W + x) * 4;
    img.data[o] = Math.min(255, (R - dark * 1.05) * 255);
    img.data[o + 1] = Math.min(255, (G - dark) * 255);
    img.data[o + 2] = Math.min(255, (B - dark * 0.95) * 255);
    img.data[o + 3] = 255;
    const poreMask = 0.35 + 0.65 * Math.max(0, nz.fbm(u * 14 + 3, v * 7, 2) + 0.4);
    hgt[y * W + x] = -crease * 1.0 - crease2 * 0.6 - pore * 0.1 * poreMask - lines * 0.45 + nz.fbm(u * 120, v * 60, 2) * 0.05;
  }
  g.putImageData(img, 0, 0);
  const ng = nrmC.getContext('2d'), nimg = ng.createImageData(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const xl = Math.max(0, x - 1), xr = Math.min(W - 1, x + 1);
    const yu = (y + H - 1) % H, yd = (y + 1) % H;
    const dx = hgt[y * W + xr] - hgt[y * W + xl], dy = hgt[yd * W + x] - hgt[yu * W + x];
    let nx = -dx * 3.0, ny = dy * 3.0, nzv = 1; const l = Math.hypot(nx, ny, nzv);
    const o = (y * W + x) * 4;
    nimg.data[o] = (nx / l * 0.5 + 0.5) * 255; nimg.data[o + 1] = (ny / l * 0.5 + 0.5) * 255; nimg.data[o + 2] = (nzv / l * 0.5 + 0.5) * 255; nimg.data[o + 3] = 255;
  }
  ng.putImageData(nimg, 0, 0);
  const tc = new THREE.CanvasTexture(col); tc.colorSpace = THREE.SRGBColorSpace; tc.wrapT = THREE.RepeatWrapping;
  const tn = new THREE.CanvasTexture(nrmC); tn.wrapT = THREE.RepeatWrapping;
  return { map: tc, normal: tn };
}

function nailTexture() {
  // u: 0 = cuticle (base) .. 1 = free edge ; v: across
  const W = 256, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'), nz = makeNoise(5);
  const img = g.createImageData(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = x / W, v = y / H, cv = Math.abs(v - 0.5) * 2;
    // nail bed pink, lunula paler near the base, free edge pale translucent
    let R = 0.8, G = 0.66, B = 0.62;
    const lun = Math.max(0, 1 - Math.hypot((u - 0.02) / 0.2, cv / 0.75));
    R += 0.08 * lun; G += 0.1 * lun; B += 0.1 * lun;
    const edgeLine = 0.91 + 0.03 * cv * cv;
    const free = Math.min(1, Math.max(0, (u - edgeLine) / 0.025));
    R += (0.9 - R) * free * 0.8; G += (0.84 - G) * free * 0.8; B += (0.8 - B) * free * 0.8;
    const hyp = Math.exp(-Math.pow((u - edgeLine) * 60, 2)); // pink line before free edge
    R += 0.03 * hyp; G -= 0.05 * hyp; B -= 0.04 * hyp;
    // longitudinal ridges
    const ridge = Math.pow(Math.abs(Math.sin(v * 46 + nz.n2(u * 4, v * 8))), 6) * 0.01;
    R -= ridge; G -= ridge; B -= ridge;
    // cuticle: soft darker skin fold at the base and sides
    const cut = Math.max(Math.exp(-Math.pow(u / 0.05, 2)), Math.pow(cv, 10) * 0.8);
    R = R * (1 - cut) + 0.62 * cut; G = G * (1 - cut) + 0.44 * cut; B = B * (1 - cut) + 0.38 * cut;
    // outline: U-shaped cuticle at the base, straight sides, gently rounded free edge
    let half = 0.86;
    if (u < 0.22) half *= Math.sqrt(Math.max(0, 1 - Math.pow((0.22 - u) / 0.22, 2)));
    if (u > 0.94) half *= Math.sqrt(Math.max(0, 1 - Math.pow((u - 0.94) / 0.06, 2)));
    const inside = half - cv;
    const rim = Math.max(0, 1 - inside / 0.08);
    R *= 1 - 0.18 * rim; G *= 1 - 0.22 * rim; B *= 1 - 0.2 * rim;
    const o = (y * W + x) * 4;
    img.data[o] = R * 255; img.data[o + 1] = G * 255; img.data[o + 2] = B * 255; img.data[o + 3] = inside > 0 ? 255 : 0;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function knitNormal() {
  const W = 256, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'), img = g.createImageData(W, H), nz = makeNoise(3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    // ribbed knit: vertical ribs (along u) with small loops
    const a = (y / H) * Math.PI * 2 * 48, b = (x / W) * Math.PI * 2 * 90;
    const dx = 0.3 * Math.cos(b) * (0.6 + 0.4 * Math.sin(a)), dy = 0.9 * Math.cos(a) + 0.1 * nz.n2(x / 6, y / 6);
    let nx = -dx, ny = dy, nzv = 1; const l = Math.hypot(nx, ny, nzv);
    const o = (y * W + x) * 4;
    img.data[o] = (nx / l * 0.5 + 0.5) * 255; img.data[o + 1] = (ny / l * 0.5 + 0.5) * 255; img.data[o + 2] = (nzv / l * 0.5 + 0.5) * 255; img.data[o + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 1);
  return t;
}

function contactTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(0,0,0,0.55)'); grd.addColorStop(0.45, 'rgba(0,0,0,0.3)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  const core = g.createRadialGradient(64, 64, 0, 64, 64, 30);
  core.addColorStop(0, 'rgba(0,0,0,0.6)'); core.addColorStop(0.75, 'rgba(0,0,0,0.35)'); core.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = core; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

// ---- material: wrapped diffuse with warm transmission (cheap subsurface) ---

function skinMaterial(maps) {
  const m = new THREE.MeshPhysicalMaterial({
    map: maps.map, normalMap: maps.normal, normalScale: new THREE.Vector2(0.6, 0.6),
    roughness: 0.52, specularIntensity: 0.5, sheen: 0.25, sheenColor: new THREE.Color('#f2cdbd'), sheenRoughness: 0.7,
  });
  m.onBeforeCompile = (sh) => {
    const chunk = THREE.ShaderChunk.lights_physical_pars_fragment.replace(
      'reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );',
      `float nlRaw = dot( geometryNormal, directLight.direction );
       float wrapNL = saturate( ( nlRaw + 0.5 ) / 1.5 );
       vec3 sss = vec3( 0.9, 0.5, 0.42 ) * max( 0.0, wrapNL - saturate( nlRaw ) ) * 0.6;
       reflectedLight.directDiffuse += ( irradiance + directLight.color * sss ) * diffuseBRDF * ( 1.0 - F );`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_physical_pars_fragment>', chunk)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { vec3 vd = normalize( vViewPosition ); float rim = pow( 1.0 - saturate( abs( dot( normal, vd ) ) ), 3.0 ); totalEmissiveRadiance += vec3( 0.5, 0.15, 0.09 ) * rim * 0.16; }`);
  };
  return m;
}

export class Thumb {
  constructor({ desk = false } = {}) {
    this.group = new THREE.Group();
    this.desk = desk;
    const geo = thumbGeometry(desk ? SPINE_DESK : SPINE);
    const maps = skinTextures(geo.userData.L, geo.userData.len);
    const skin = skinMaterial(maps);
    const thumb = new THREE.Mesh(geo, skin);
    const nail = new THREE.Mesh(nailGeometry(), new THREE.MeshPhysicalMaterial({
      map: nailTexture(), roughness: 0.62, specularIntensity: 0.25, side: THREE.DoubleSide, alphaTest: 0.5,
    }));
    const contact = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 3.0), new THREE.MeshBasicMaterial({
      map: contactTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, toneMapped: false,
    }));
    // the pad presses ~0.5 mm into the page; keep the shadow just above the
    // undented sheet so it is not buried outside the dent
    contact.position.set(-0.5, -0.05, 0.075);
    contact.scale.set(0.95, 0.85, 1);
    contact.renderOrder = 2;
    for (const m of [thumb, nail]) { m.castShadow = true; m.receiveShadow = true; this.group.add(m); }
    this.group.add(contact);
    this.contactMesh = contact;
    this.fingers = [];
    // hand blade behind the lower outer corner, linking thumb base and fingers.
    // Corner frame: +X screen-right (outward), +Y screen-up along the edge, +Z toward viewer.
    const blade = [];
    // palm sits behind the lower corner: only the heel shows below the book
    const bp = [[1.3, -9, -2.7, 3.2, 1.7], [1.0, -6, -2.4, 3.0, 1.6], [0.55, -3.4, -2.2, 2.75, 1.5], [-0.15, -1.2, -2.25, 2.55, 1.42], [-0.85, 1.0, -2.4, 2.3, 1.3], [-1.15, 2.4, -2.5, 1.6, 1.0], [-1.2, 2.8, -2.5, 0.05, 0.05]];
    for (const [x, y, z, w, h] of bp) blade.push({ p: new THREE.Vector3(x, y, z), w, h });
    const bg = tubeGeometry(blade, new THREE.Vector3(1, 0, 0.35).normalize(), 40, 1);
    const bmaps = skinTextures(bg.userData.L, bg.userData.len, { knuckles: [0.62, 0.77, 0.9], joint2: 2, separations: [0.7, 0.84, 0.97], uvPow: 1 });
    this.blade = new THREE.Mesh(bg, skinMaterial(bmaps));
    this.blade.castShadow = true; this.blade.receiveShadow = true;
    // index finger lying flat against the back cover, running up the outer
    // edge; nail faces away from the viewer, only its side peeks past the edge
    {
      const fp = [[-1.3, -1.5, -2.0, 0.95], [-1.05, 0.5, -1.25, 0.86], [-0.8, 2.4, -0.86, 0.8], [-0.5, 3.7, -0.8, 0.76], [-0.05, 4.5, -0.7, 0.7], [0.5, 4.85, -0.3, 0.65], [0.74, 5.0, 0.25, 0.62], [0.5, 5.15, 0.9, 0.57], [0.08, 5.25, 1.08, 0.5], [-0.22, 5.3, 1.08, 0.36], [-0.38, 5.32, 1.06, 0.14], [-0.41, 5.32, 1.05, 0.03]].reverse();
      const pts = fp.map(([x, y, z, w]) => ({ p: new THREE.Vector3(x, y, z), w, h: w * 0.9 }));
      const fg = tubeGeometry(pts, new THREE.Vector3(0, 0, -1), 36, 1);
      const fmaps = skinTextures(fg.userData.L, fg.userData.len, { knuckles: [0.16, 0.36], joint2: 0.62, uvPow: 1 });
      const finger = new THREE.Mesh(fg, skinMaterial(fmaps));
      finger.castShadow = true; finger.receiveShadow = true;
      const fnail = new THREE.Mesh(tubeNail(pts, fg.userData.F, 1, 4), nail.material);
      // the fingertip wraps the fore-edge; while the book rolls open it slides
      // back behind the cover instead of cutting through the pages
      this.finger = new THREE.Group();
      this.finger.add(finger, fnail);
      this.blade.add(this.finger);
    }
    // dark knit sleeve cuff right after the hand, leaving the frame
    const sleevePts = [];
    for (const [x, y, z, w, h] of [[1.75, -8.7, -2.3, 3.55, 2.2], [1.85, -9.3, -2.15, 3.85, 2.45], [2.3, -12.5, -1.3, 3.95, 2.55], [3.2, -17.5, 0.4, 4.0, 2.6], [4.6, -26, 3.6, 4.2, 2.8], [6.6, -40, 8.4, 4.4, 3.0]])
      sleevePts.push({ p: new THREE.Vector3(x, y, z), w, h });
    const sg = tubeGeometry(sleevePts, new THREE.Vector3(1, 0, 0.3).normalize(), 48);
    const sleeve = new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ color: '#23262c', roughness: 0.97, normalMap: knitNormal(), normalScale: new THREE.Vector2(0.9, 0.9) }));
    sleeve.castShadow = true; sleeve.receiveShadow = true; this.blade.add(sleeve);
    this.lift = 0;
    this.side = 1;
  }
}
