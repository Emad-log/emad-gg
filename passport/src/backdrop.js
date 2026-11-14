// An out-of-focus room behind the book: painted once on a canvas and
// blurred by repeated down/up-sampling (works in every browser), then shown
// on a plane that rides with the camera. No photos, no tables.

import * as THREE from 'three';
import { rng } from './noise.js';

function paintRoom(w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'), r = rng(42);
  // warm plaster wall, lit from the window side
  const wall = g.createLinearGradient(0, 0, w, h);
  wall.addColorStop(0, '#e9e3d9'); wall.addColorStop(0.45, '#cfc6b8'); wall.addColorStop(1, '#8f8679');
  g.fillStyle = wall; g.fillRect(0, 0, w, h);
  // window, upper left, with mullions and a little sky gradient
  const wx = w * 0.04, wy = h * 0.02, ww = w * 0.34, wh = h * 0.56;
  const sky = g.createLinearGradient(0, wy, 0, wy + wh);
  sky.addColorStop(0, '#f7f9fb'); sky.addColorStop(1, '#e7ecef');
  g.fillStyle = sky; g.fillRect(wx, wy, ww, wh);
  g.fillStyle = '#a49c90';
  g.fillRect(wx + ww * 0.48, wy, ww * 0.035, wh); g.fillRect(wx, wy + wh * 0.42, ww, wh * 0.03);
  g.fillStyle = '#8c857a'; g.fillRect(wx - w * 0.012, wy + wh, ww + w * 0.024, h * 0.02); // sill
  // sheer curtain on the window edge
  const cur = g.createLinearGradient(wx + ww * 0.82, 0, wx + ww * 1.08, 0);
  cur.addColorStop(0, 'rgba(240,236,228,0)'); cur.addColorStop(0.5, 'rgba(236,231,222,0.9)'); cur.addColorStop(1, 'rgba(214,207,196,0.7)');
  g.fillStyle = cur; g.fillRect(wx + ww * 0.8, 0, ww * 0.32, h * 0.68);
  // plant on the left: leafy dark green mass
  g.fillStyle = '#4f5a44';
  for (let k = 0; k < 40; k++) {
    const a = -Math.PI * (0.15 + r() * 0.7), L = h * (0.12 + r() * 0.22);
    const bx = w * 0.07, by = h * 0.78;
    g.save(); g.translate(bx + Math.cos(a) * L * 0.6, by + Math.sin(a) * L * 0.6); g.rotate(a + Math.PI / 2);
    g.beginPath(); g.ellipse(0, 0, w * 0.012, L * 0.38, 0, 0, Math.PI * 2); g.fill(); g.restore();
  }
  g.fillStyle = '#6a5a4a'; g.fillRect(w * 0.035, h * 0.78, w * 0.075, h * 0.22); // pot
  // armchair / sofa mass lower right
  g.fillStyle = '#5b5047';
  g.beginPath(); g.moveTo(w * 0.55, h); g.lineTo(w * 0.6, h * 0.7); g.quadraticCurveTo(w * 0.8, h * 0.6, w, h * 0.66); g.lineTo(w, h); g.closePath(); g.fill();
  g.fillStyle = '#6d6056'; g.fillRect(w * 0.62, h * 0.8, w * 0.38, h * 0.2);
  // lamp glow on the right
  const lamp = g.createRadialGradient(w * 0.86, h * 0.32, 0, w * 0.86, h * 0.32, w * 0.16);
  lamp.addColorStop(0, 'rgba(255,236,200,0.95)'); lamp.addColorStop(0.35, 'rgba(255,224,178,0.45)'); lamp.addColorStop(1, 'rgba(255,220,170,0)');
  g.fillStyle = lamp; g.fillRect(0, 0, w, h);
  g.fillStyle = '#f6e7cc'; g.beginPath(); g.moveTo(w * 0.83, h * 0.27); g.lineTo(w * 0.89, h * 0.27); g.lineTo(w * 0.9, h * 0.35); g.lineTo(w * 0.82, h * 0.35); g.closePath(); g.fill();
  // picture frame on the wall
  g.fillStyle = '#7d7468'; g.fillRect(w * 0.5, h * 0.14, w * 0.14, h * 0.2);
  g.fillStyle = '#d9d2c4'; g.fillRect(w * 0.51, h * 0.155, w * 0.12, h * 0.17);
  return c;
}

function blur(src, passes = 4) {
  // downsample by 2 each pass, then scale back up with smoothing
  let cur = src;
  const sizes = [];
  for (let i = 0; i < passes; i++) {
    const c = document.createElement('canvas');
    c.width = Math.max(8, cur.width >> 1); c.height = Math.max(8, cur.height >> 1);
    const g = c.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.drawImage(cur, 0, 0, c.width, c.height);
    sizes.push(c); cur = c;
  }
  for (let i = passes - 2; i >= -1; i--) {
    const target = i >= 0 ? sizes[i] : src;
    const c = document.createElement('canvas'); c.width = target.width; c.height = target.height;
    const g = c.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.drawImage(cur, 0, 0, c.width, c.height);
    cur = c;
  }
  return cur;
}

function bokeh(c) {
  // a few soft highlight discs near the window and lamp
  const g = c.getContext('2d'), r = rng(9), w = c.width, h = c.height;
  g.globalCompositeOperation = 'lighter';
  for (let k = 0; k < 14; k++) {
    const nearLamp = k % 3 === 0;
    const x = nearLamp ? w * (0.78 + r() * 0.16) : w * (0.05 + r() * 0.34), y = nearLamp ? h * (0.2 + r() * 0.3) : h * (0.05 + r() * 0.5);
    const R = w * (0.012 + r() * 0.022);
    const gr = g.createRadialGradient(x, y, R * 0.6, x, y, R);
    gr.addColorStop(0, nearLamp ? 'rgba(255,220,170,0.12)' : 'rgba(255,255,255,0.1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, R, 0, Math.PI * 2); g.fill();
  }
  g.globalCompositeOperation = 'source-over';
  return c;
}

export function makeBackdrop(camera, dist = 260) {
  const room = bokeh(blur(paintRoom(1024, 640), 5));
  const tex = new THREE.CanvasTexture(room);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, depthWrite: true });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
  plane.position.set(0, 0, -dist);
  plane.renderOrder = -1;
  camera.add(plane);
  const fit = () => {
    const h = 2 * dist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 1.12;
    const w = h * camera.aspect;
    // cover the view while keeping the painting's aspect
    const ar = room.width / room.height;
    if (w / h > ar) plane.scale.set(w, w / ar, 1); else plane.scale.set(h * ar, h, 1);
  };
  fit();
  return { plane, fit };
}
