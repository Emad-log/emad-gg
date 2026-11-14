// A desk for the book to lie on: one satin-finished oak top, drawn once on
// a canvas (grain, rays, pores, a few soft scuffs), plus a soft contact
// shadow that sits under the book's footprint. No photos, nothing fetched.

import * as THREE from 'three';
import { makeNoise, rng } from './noise.js';

// Honed warm limestone: soft mottling at several scales, fine speckle and
// the odd fossil fleck, honed (mostly matte) with a little roughness drift.
// Dark grey wool felt: thousands of short fibres at random angles over a
// softly mottled base. No weave grid, so nothing reads as a repeating tile.
// Fibres that cross an edge are drawn again on the far side (seamless).
function feltCanvases(W = 1536) {
  const H = W, T = W / 3; // one tile of fibres, laid 3 x 3
  const col = document.createElement('canvas'); col.width = W; col.height = H;
  const rough = document.createElement('canvas'); rough.width = 4; rough.height = 4;
  const nrm = document.createElement('canvas'); nrm.width = W; nrm.height = H;
  const g = col.getContext('2d', { willReadFrequently: true }), gr = rough.getContext('2d'), gn = nrm.getContext('2d');
  const r = rng(7), nz = makeNoise(41), TAU = Math.PI * 2;
  // mottled base, tileable (noise sampled on a torus). It has no fine detail,
  // so it is computed small and scaled up.
  { const M = 256, small = document.createElement('canvas'); small.width = small.height = M;
    const sg = small.getContext('2d'), img = sg.createImageData(M, M);
    for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) {
      const a = x / M * TAU, b = y / M * TAU;
      const m = nz.fbm(Math.cos(a) * 1.3 + 4, Math.sin(a) * 1.3 + Math.cos(b) * 0.9, 4) + 0.5 * nz.fbm(Math.sin(b) * 5 - 2, Math.cos(b) * 5 + Math.sin(a) * 3, 3);
      const L = 0.3 + 0.035 * m, o = (y * M + x) * 4;
      img.data[o] = L * 1.03 * 255; img.data[o + 1] = L * 1.0 * 255; img.data[o + 2] = L * 0.95 * 255; img.data[o + 3] = 255; // warm grey felt
    }
    sg.putImageData(img, 0, 0);
    g.imageSmoothingQuality = 'high'; g.drawImage(small, 0, 0, W, H); }
  // Fibres: thousands of short strokes at random angles. They are drawn once
  // on a small tile that wraps at its own edges, and the tile is laid 3 x 3,
  // each copy turned or flipped differently, so nothing repeats to the eye and
  // the load draws a ninth of the strokes. (A fibre cut at a copy's edge is a
  // few pixels of very faint line: it does not show.)
  const tile = document.createElement('canvas'); tile.width = tile.height = T;
  const tg = tile.getContext('2d'); tg.lineCap = 'round';
  for (let k = 0, N = Math.round(T * T * 0.0381); k < N; k++) {
    const x = r() * T, y = r() * T, ang = r() * Math.PI, len = 3 + r() * 10, curve = (r() - 0.5) * 4;
    const light = r() < 0.5;
    tg.strokeStyle = light ? `rgba(150,152,158,${0.05 + r() * 0.08})` : `rgba(10,10,12,${0.06 + r() * 0.1})`;
    tg.lineWidth = 0.6 + r() * 0.8;
    for (const ox of [0, -T, T]) for (const oy of [0, -T, T]) {
      if ((ox && x > len && x < T - len) || (oy && y > len && y < T - len)) continue;
      const x0 = x + ox, y0 = y + oy, dx = Math.cos(ang) * len, dy = Math.sin(ang) * len;
      tg.beginPath(); tg.moveTo(x0 - dx / 2, y0 - dy / 2); tg.quadraticCurveTo(x0 + curve, y0 - curve, x0 + dx / 2, y0 + dy / 2); tg.stroke();
    }
  }
  for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
    g.save(); g.translate(i * T + T / 2, j * T + T / 2); g.rotate(Math.floor(r() * 4) * Math.PI / 2); if (r() < 0.5) g.scale(-1, 1);
    g.drawImage(tile, -T / 2, -T / 2); g.restore();
  }
  // roughness: matte wool throughout
  gr.fillStyle = 'rgb(255,240,0)'; gr.fillRect(0, 0, 4, 4);
  // normals from the colour's luminance (fibres stand proud)
  const d = g.getImageData(0, 0, W, H).data, lum = new Float32Array(W * H);
  for (let i = 0, o = 0; i < W * H; i++, o += 4) lum[i] = (d[o] + d[o + 1] + d[o + 2]) / 765;
  const ni = gn.createImageData(W, H), nd = ni.data;
  for (let y = 0; y < H; y++) {
    const y0 = y * W, yu = ((y + H - 1) % H) * W, yd = ((y + 1) % H) * W;
    for (let x = 0; x < W; x++) {
      const nx = -(lum[y0 + (x + 1) % W] - lum[y0 + (x + W - 1) % W]) * 5, ny = (lum[yd + x] - lum[yu + x]) * 5;
      const l = Math.sqrt(nx * nx + ny * ny + 1), o = (y0 + x) * 4;
      nd[o] = (nx / l * 0.5 + 0.5) * 255; nd[o + 1] = (ny / l * 0.5 + 0.5) * 255; nd[o + 2] = (1 / l * 0.5 + 0.5) * 255; nd[o + 3] = 255;
    }
  }
  gn.putImageData(ni, 0, 0);
  return { col, rough, nrm };
}

function shadowTexture() {
  // soft rounded-rect occlusion: tight dark core at the edges of contact,
  // a long soft falloff around it
  const n = 256, c = document.createElement('canvas'); c.width = c.height = n;
  const g = c.getContext('2d'), img = g.createImageData(n, n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = (x / (n - 1)) * 2 - 1, v = (y / (n - 1)) * 2 - 1;
    // distance outside a rounded rect that is 80% of the quad
    const qx = Math.max(0, Math.abs(u) - 0.72), qy = Math.max(0, Math.abs(v) - 0.76);
    const d = Math.hypot(qx, qy) - 0.04;
    const inside = Math.max(0, -d);
    const dd = Math.max(0, d), edge = Math.min(1, Math.max(0, (1 - Math.max(Math.abs(u), Math.abs(v))) / 0.14)); // fade to zero at the quad border
    const a = (d > 0 ? 0.85 * Math.exp(-dd / 0.014) + 0.45 * Math.exp(-dd / 0.08) + 0.22 * Math.exp(-dd / 0.3) : 0.92) * edge * edge * (3 - 2 * edge); // tight contact line + soft halo
    const o = (y * n + x) * 4;
    img.data[o] = img.data[o + 1] = img.data[o + 2] = Math.min(255, a * 255); img.data[o + 3] = 255; // alphaMap reads green
  }
  g.putImageData(img, 0, 0);
  return new THREE.CanvasTexture(c);
}

export function makeDesk(aniso = 8, small = false) {
  const { col, rough, nrm } = feltCanvases(small ? 1152 : 1536); // phones see fewer felt pixels, so they get a smaller tile
  const size = 30; // cm covered by one seamless felt tile
  const map = new THREE.CanvasTexture(col); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = aniso;
  const rmap = new THREE.CanvasTexture(rough); rmap.anisotropy = aniso;
  const nmap = new THREE.CanvasTexture(nrm); nmap.anisotropy = aniso;
  const mat = new THREE.MeshPhysicalMaterial({
    map, roughnessMap: rmap, roughness: 1, normalMap: nmap, normalScale: new THREE.Vector2(0.7, 0.7),
    specularIntensity: 0.4,
  });
  const group = new THREE.Group();
  const top = new THREE.Mesh(new THREE.PlaneGeometry(size * 7, size * 7), mat);
  map.wrapS = map.wrapT = rmap.wrapS = rmap.wrapT = nmap.wrapS = nmap.wrapT = THREE.RepeatWrapping;
  for (const t of [map, rmap, nmap]) t.repeat.set(10, 10);
  // break the tile: soft drape (dips only, so nothing rises into the book)
  // and a large non-repeating tone drift carried in vertex colours
  {
    const geo = new THREE.PlaneGeometry(size * 10, size * 10, 220, 220), pa = geo.attributes.position, nz = makeNoise(88);
    const col = new Float32Array(pa.count * 3);
    for (let i = 0; i < pa.count; i++) {
      const x = pa.getX(i), y = pa.getY(i);
      pa.setZ(i, -0.35 * Math.max(0, nz.fbm(x / 28, y / 22, 3) + 0.1) * Math.min(1, Math.hypot(x, y) / 14));
      const t = 0.88 + 0.22 * nz.fbm(x / 18 + 9, y / 18, 3) + 0.05 * nz.n2(x / 3, y / 3);
      col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = t;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeVertexNormals();
    top.geometry = geo;
    mat.vertexColors = true;
  }
  top.receiveShadow = true;
  group.add(top);
  // contact shadow under the book; spun and sized every frame
  const spin = new THREE.Group();
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
    map: shadowTexture(), transparent: true, depthWrite: false, toneMapped: false, color: 0x000000,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  }));
  shadow.material.alphaMap = shadow.material.map; shadow.material.map = null;
  shadow.renderOrder = 1;
  spin.add(shadow);
  group.add(spin);
  // a few props on the desk, well away from the book; depth of field
  // softens them into a believable room rather than a void
  const props = new THREE.Group();
  group.add(props);
  {
    // a ceramic mug, back left
    const prof = [[0, 0], [3.6, 0], [3.9, 0.3], [4.05, 4], [4.1, 8.6], [3.8, 8.7], [3.7, 4], [3.5, 0.6], [0, 0.6]].map(([x, y]) => new THREE.Vector2(x, y));
    const mugMat = new THREE.MeshPhysicalMaterial({ color: '#efece6', roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.15 });
    const mug = new THREE.Mesh(new THREE.LatheGeometry(prof, 64), mugMat);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.42, 16, 40, Math.PI), mugMat);
    handle.position.set(4.0, 4.4, 0); handle.rotation.z = -Math.PI / 2;
    const coffee = new THREE.Mesh(new THREE.CircleGeometry(3.68, 48), new THREE.MeshPhysicalMaterial({ color: '#2a170c', roughness: 0.15, clearcoat: 1 }));
    coffee.rotation.x = -Math.PI / 2; coffee.position.y = 7.2;
    const m = new THREE.Group(); m.add(mug, handle, coffee); m.rotation.x = Math.PI / 2; m.rotation.y = 0.6; m.position.set(-17, 14.5, 0); // clear of every book footprint (open, rolled, spun)
    props.add(m);
    // a pen lying at an angle, front right
    const pen = new THREE.Group();
    const lacquer = new THREE.MeshPhysicalMaterial({ color: '#141518', roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.08 });
    const chrome = new THREE.MeshStandardMaterial({ color: '#d8d8dc', metalness: 1, roughness: 0.18 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.4, 12, 32), lacquer);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 4.6, 32), lacquer); cap.position.y = 7.6;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 0.35, 32), chrome); band.position.y = 5.5;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.4, 1.2, 32), chrome); tip.position.y = -6.6; tip.rotation.z = Math.PI;
    const clip = new THREE.Mesh(new THREE.BoxGeometry(0.16, 3.6, 0.3), chrome); clip.position.set(0, 7.9, 0.55);
    pen.add(body, cap, band, tip, clip);
    pen.rotation.z = Math.PI / 2 + 0.35; pen.position.set(17.5, -10.5, 0.47);
    props.add(pen);
    props.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  }
  return { group, top, spin, shadow, props };
}
