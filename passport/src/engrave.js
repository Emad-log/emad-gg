// Procedural line engraving for full-bleed page art (mm units).
// Scenes are original (Toronto waterfront, northern lake, rooftops, night
// sky); nothing reproduces official passport artwork.

import { makeNoise, rng } from './noise.js';

function mixHex(a, b, t) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16)), pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return 'rgb(' + pa.map((v, i) => Math.round(v + (pb[i] - v) * t)).join(',') + ')';
}

// A line whose stroke width follows a tone function, drawn as a filled ribbon.
function ribbon(ctx, pts, widths) {
  const n = pts.length;
  if (n < 2) return;
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const [x, y] = pts[i], w = widths[i] / 2;
    const [ax, ay] = pts[Math.max(0, i - 1)], [bx, by] = pts[Math.min(n - 1, i + 1)];
    let nx = -(by - ay), ny = bx - ax; const L = Math.hypot(nx, ny) || 1; nx /= L; ny /= L;
    if (i === 0) ctx.moveTo(x + nx * w, y + ny * w); else ctx.lineTo(x + nx * w, y + ny * w);
  }
  for (let i = n - 1; i >= 0; i--) {
    const [x, y] = pts[i], w = widths[i] / 2;
    const [ax, ay] = pts[Math.max(0, i - 1)], [bx, by] = pts[Math.min(n - 1, i + 1)];
    let nx = -(by - ay), ny = bx - ax; const L = Math.hypot(nx, ny) || 1; nx /= L; ny /= L;
    ctx.lineTo(x - nx * w, y - ny * w);
  }
  ctx.closePath();
  ctx.fill();
}

// Horizontal tone lines across a band; tone(x, y) in 0..1, wave(x, y) offset.
function toneLines(ctx, { x0, x1, y0, y1, spacing, minW, maxW, tone, wave = () => 0, step = 0.5, color, alpha = 1 }) {
  ctx.save(); ctx.globalAlpha = alpha;
  for (let y = y0; y <= y1; y += spacing) {
    ctx.fillStyle = typeof color === 'function' ? color((y - y0) / Math.max(1e-3, y1 - y0)) : color;
    const pts = [], ws = [];
    for (let x = x0; x <= x1 + 0.01; x += step) {
      const t = Math.max(0, Math.min(1, tone(x, y)));
      pts.push([x, y + wave(x, y)]);
      ws.push(t < 0.02 ? 0 : minW + (maxW - minW) * t);
    }
    // split where width is 0 so lines break up in highlights
    let seg = [], sw = [];
    for (let i = 0; i < pts.length; i++) {
      if (ws[i] > 0) { seg.push(pts[i]); sw.push(ws[i]); }
      else if (seg.length) { ribbon(ctx, seg, sw); seg = []; sw = []; }
    }
    if (seg.length) ribbon(ctx, seg, sw);
  }
  ctx.restore();
}

// Hatch a clipped region with parallel lines at an angle.
function hatch(ctx, clipFn, { x0, y0, w, h, angle = Math.PI / 2, spacing = 0.5, width = 0.16, color, alpha = 1, tone = null }) {
  ctx.save();
  clipFn(); ctx.clip();
  ctx.fillStyle = color; ctx.globalAlpha = alpha;
  const cx = x0 + w / 2, cy = y0 + h / 2, R = Math.hypot(w, h) / 2 + 2;
  const dx = Math.cos(angle), dy = Math.sin(angle), px = -dy, py = dx;
  for (let o = -R; o <= R; o += spacing) {
    const pts = [], ws = [];
    for (let t = -R; t <= R; t += 0.8) {
      const x = cx + px * o + dx * t, y = cy + py * o + dy * t;
      pts.push([x, y]); ws.push(width * (tone ? Math.max(0.05, tone(x, y)) : 1));
    }
    ribbon(ctx, pts, ws);
  }
  ctx.restore();
}

// Toronto skyline silhouette as a polygon of [x, y] tops (y down), on baseY.
function skylinePoly(x0, x1, baseY, scale, towerX, seed) {
  const r = rng(seed);
  const pts = [[x0, baseY]];
  let x = x0;
  while (x < x1) {
    const nearTower = Math.abs(x - towerX) < 30 * scale;
    const w = (2.2 + r() * 4.5) * scale;
    const hgt = (nearTower ? 6 + r() * 16 : 2 + r() * 8) * scale;
    if (Math.abs(x - towerX) < 2.4 * scale) {
      // the tower: shaft, pod, antenna
      const s = scale;
      pts.push([towerX - 1.3 * s, baseY], [towerX - 0.9 * s, baseY - 26 * s], [towerX - 2.2 * s, baseY - 27 * s], [towerX - 2.2 * s, baseY - 29.5 * s],
        [towerX - 0.7 * s, baseY - 30.5 * s], [towerX - 0.35 * s, baseY - 38 * s], [towerX - 0.12 * s, baseY - 47 * s], [towerX + 0.12 * s, baseY - 47 * s],
        [towerX + 0.35 * s, baseY - 38 * s], [towerX + 0.7 * s, baseY - 30.5 * s], [towerX + 2.2 * s, baseY - 29.5 * s], [towerX + 2.2 * s, baseY - 27 * s],
        [towerX + 0.9 * s, baseY - 26 * s], [towerX + 1.3 * s, baseY]);
      x = towerX + 2.4 * s;
      // dome next to it
      for (let a = Math.PI; a >= 0; a -= Math.PI / 14) pts.push([x + 5 * s + Math.cos(a) * 5 * s, baseY - 1.5 * s - Math.sin(a) * 3.4 * s]);
      x += 10.5 * s;
      continue;
    }
    pts.push([x, baseY - hgt], [x + w, baseY - hgt]);
    if (r() < 0.25) pts.push([x + w, baseY - hgt - 1.6 * scale], [x + w + 0.6 * scale, baseY - hgt - 1.6 * scale]);
    x += w + r() * 0.6 * scale;
  }
  pts.push([x1, baseY]);
  return pts;
}

function polyPath(ctx, pts) { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); }

// Height of the silhouette above baseY at x (for reflections).
function heightAt(pts, x, baseY) {
  let best = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
    if ((x >= ax && x <= bx) || (x >= bx && x <= ax)) {
      const t = bx === ax ? 0 : (x - ax) / (bx - ax);
      best = Math.max(best, baseY - (ay + (by - ay) * t));
    }
  }
  return best;
}

export const PALETTES = {
  niagara: { sky: '#3f74b8', city: '#2f5a4a', water: '#1d6a6a', tint: ['#eef3f2', '#f5f4ee', '#e8f1ee'],
    fill: { skyTop: '#9cc6ea', skyLow: '#f2ecdc', city: '#b3abe0', water: '#6fa9c4', waterLow: '#2f5f86' } },
  quebec: { sky: '#3f6aa8', city: '#6a4a3a', water: '#2a6a8a', tint: ['#f2efe8', '#f6f3ec', '#eceee8'],
    fill: { skyTop: '#9cc0e6', skyLow: '#f2ece0', city: '#b3abe0', water: '#5a8ab0', waterLow: '#2a5a80' } },
  peggys: { sky: '#4a6aa8', city: '#4a4038', water: '#1f5a78', tint: ['#f4efe6', '#f6f2ea', '#ecefee'],
    fill: { skyTop: '#86aede', skyLow: '#f4cfa0', city: '#b3abe0', water: '#3a6a90', waterLow: '#1f4a6a' } },
  // summer waterfront
  waterfront: { sky: '#3f74b8', city: '#36478f', water: '#1d8597', tint: ['#eef3f7', '#f6f2e6', '#e9f3ef'],
    fill: { skyTop: '#9cc6ea', skyLow: '#f6dfb2', city: '#b3abe0', water: '#6fa9c4', waterLow: '#2f5f86' } },
  // autumn forest
  forest: { sky: '#c9733d', city: '#7b3f2a', water: '#2f7598', tint: ['#f6efe4', '#f7f1e6', '#eef1ea'],
    fill: { skyTop: '#f0b87a', skyLow: '#f7e2bf', city: '#d98d5e', water: '#7fb3c8', waterLow: '#3f6f8a' } },
  // spring rooftops
  rooftops: { sky: '#6f9a4e', city: '#9a4a5e', water: '#6d7f9c', tint: ['#f3f5ea', '#f7f2ee', '#f0eef4'],
    fill: { skyTop: '#c3e2a6', skyLow: '#f3e8c8', city: '#e7aab5', water: '#bcc6e2', waterLow: '#dde1ef' } },
  // winter night
  night: { sky: '#46509e', city: '#2e3572', water: '#5f72bf', tint: ['#eceef8', '#f4f4f9', '#eaeef8'],
    fill: { skyTop: '#a7aee6', skyLow: '#ddd9f0', city: '#9ca2d8', water: '#b6c3ec', waterLow: '#6f7fc4' } },
};

// Draw a full scene into [0, W] x [0, H].
export function scene(ctx, W, H, kind, seed = 1, { lineOnly = false, shore: withShore = true, fill = 0.3, ink = 0.8, sun: withSun = true, palette = null, cityAlpha = 0.16 } = {}) {
  const P0 = PALETTES[kind];
  const P = palette ? { ...P0, ...palette, fill: { ...P0.fill, ...(palette.fill || {}) } } : P0;
  const nz = makeNoise(seed), r = rng(seed + 1);
  // paper tint gradient
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, P.tint[0]); g.addColorStop(0.5, P.tint[1]); g.addColorStop(1, P.tint[2]);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const horizon = H * (kind === 'rooftops' ? 0.66 : kind === 'waterfront' ? 0.66 : 0.62);
  const A = ink; // ink alpha: full-bleed seasonal scene, dense and contrasty
  const band0 = 0, band1 = H; // edge to edge
  const fadeIn = () => 1, fadeOut = () => 1;
  // colour fills under the linework: sky, water/ground
  if (!lineOnly) {
    const F = P.fill;
    const sg = ctx.createLinearGradient(0, 0, 0, horizon);
    sg.addColorStop(0, F.skyTop); sg.addColorStop(1, F.skyLow);
    ctx.globalAlpha = fill; ctx.fillStyle = sg; ctx.fillRect(0, 0, W, horizon);
    const wg = ctx.createLinearGradient(0, horizon, 0, H);
    wg.addColorStop(0, F.water); wg.addColorStop(1, F.waterLow);
    ctx.globalAlpha = fill; ctx.fillStyle = wg; ctx.fillRect(0, horizon, W, H - horizon); ctx.globalAlpha = 1;
    // sun / moon disc with rings
    const sx = W * (kind === 'night' ? 0.22 : 0.3), sy = horizon * 0.42;
    const sun = ctx.createRadialGradient(sx, sy, 0, sx, sy, 22);
    sun.addColorStop(0, kind === 'night' ? 'rgba(250,250,255,0.9)' : 'rgba(255,240,200,0.95)'); sun.addColorStop(1, 'rgba(255,255,255,0)');
    if (withSun) { ctx.fillStyle = sun; ctx.fillRect(0, 0, W, horizon); }
  }
  if (kind === 'night') {
    // star trails: concentric arcs around a pole above the page
    const cx = W * 0.62, cy = -H * 0.15;
    ctx.save(); ctx.strokeStyle = P.sky; ctx.lineCap = 'round';
    for (let k = 0; k < 140; k++) {
      const R = 20 + r() * (H * 1.1), a0 = r() * Math.PI * 2, len = 0.15 + r() * 0.5;
      ctx.globalAlpha = A * (0.15 + r() * 0.4); ctx.lineWidth = 0.06 + r() * 0.16;
      ctx.beginPath(); ctx.arc(cx, cy, R, a0, a0 + len); ctx.stroke();
    }
    ctx.restore();
    toneLines(ctx, { x0: 0, x1: W, y0: band0, y1: horizon, spacing: 0.9, minW: 0.04, maxW: 0.32, color: P.sky, alpha: A * 0.55,
      tone: (x, y) => fadeIn(y) * (0.15 + 0.75 * Math.pow(y / horizon, 2) + 0.15 * nz.fbm(x / 20, y / 12, 2)) });
  } else {
    // sky: lines thicken toward the horizon, clouds thin them out
    if (!lineOnly) toneLines(ctx, { x0: 0, x1: W, y0: band0, y1: horizon, spacing: 0.4, minW: 0.03, maxW: 0.26, color: (t) => mixHex(P.sky, '#c9813f', Math.pow(t, 1.6) * 0.7) /* rows warm toward the horizon */, alpha: A * 1.1,
      tone: (x, y) => {
        const base = fadeIn(y) * (0.12 + 0.6 * Math.pow(y / horizon, 1.6));
        const cloud = Math.max(0, nz.fbm(x / 26, y / 7, 3) * 1.6 - 0.05);
        return base - cloud * 0.55;
      } });
  }
  // land / city on the horizon
  let sky = null;
  if (kind === 'waterfront' || kind === 'night') {
    sky = skylinePoly(-2, W + 2, horizon, lineOnly ? 0.62 : kind === 'night' ? 1.15 : 1.6, W * 0.58, seed + 5); // small city behind data
    // the city is cross-hatched, not filled: a second hatch angle deepens the
    // lower storeys so the skyline has engraved tone instead of a flat strip
    if (!lineOnly) { ctx.save(); ctx.globalAlpha = cityAlpha; ctx.fillStyle = P.fill.city; polyPath(ctx, sky); ctx.fill(); ctx.restore(); }
    hatch(ctx, () => polyPath(ctx, sky), { x0: 0, y0: horizon - 60, w: W, h: 61, angle: Math.PI * 0.28, spacing: 0.6, width: 0.09, color: P.city, alpha: A * 0.8,
      tone: (x, y) => Math.max(0, (y - (horizon - 18)) / 18) });
    hatch(ctx, () => polyPath(ctx, sky), { x0: 0, y0: horizon - 60, w: W, h: 61, angle: Math.PI / 2, spacing: 0.4, width: 0.15, color: P.city, alpha: A * 1.5,
      tone: (x, y) => 0.55 + 0.45 * ((horizon - y) / 40) });
    // lit windows
    ctx.save(); ctx.fillStyle = P.tint[1]; ctx.globalAlpha = 0.8;
    for (let k = 0; k < 360; k++) { const x = r() * W, y = horizon - r() * 14; if (heightAt(sky, x, horizon) > horizon - y + 0.8) ctx.fillRect(x, y, 0.35, 0.45); }
    ctx.restore();
  } else if (kind === 'forest') {
    // far hills and pines
    ctx.save(); ctx.fillStyle = P.city;
    const hill = [[0, horizon]];
    for (let x = 0; x <= W; x += 2) hill.push([x, horizon - 6 - 5 * nz.fbm(x / 40, 1, 3) - 3 * Math.sin(x / 31)]);
    hill.push([W, horizon]);
    if (!lineOnly) { ctx.save(); ctx.globalAlpha = 0.7; ctx.fillStyle = P.fill.city; polyPath(ctx, hill); ctx.fill(); ctx.restore(); }
    hatch(ctx, () => polyPath(ctx, hill), { x0: 0, y0: horizon - 20, w: W, h: 21, angle: Math.PI / 3, spacing: 0.55, width: 0.16, color: P.city, alpha: A });
    // autumn maples: stippled crowns of small leaf strokes in warm colours
    const leafCols = ['#c8502e', '#e07a2e', '#d9a03a', '#a8402c', '#b8862e'];
    for (let k = 0; k < 16; k++) {
      const cx = r() * W, cy = horizon - 6 - r() * 10, R = 4 + r() * 5;
      ctx.strokeStyle = '#6b4a34'; ctx.lineWidth = 0.22; ctx.globalAlpha = A;
      ctx.beginPath(); ctx.moveTo(cx, horizon + 0.5); ctx.lineTo(cx + 0.4, cy); ctx.stroke();
      for (let q = 0; q < 260; q++) {
        const a = r() * Math.PI * 2, rr = R * Math.sqrt(r()), x = cx + Math.cos(a) * rr * 1.1, y = cy + Math.sin(a) * rr * 0.8;
        const shade = (y - cy) / R; // darker underneath
        ctx.strokeStyle = leafCols[(q + k) % leafCols.length]; ctx.globalAlpha = A * (0.55 + 0.35 * r()) * (1 + 0.3 * shade);
        ctx.lineWidth = 0.18 + 0.12 * r(); const L = 0.5 + r() * 0.6, ang = r() * Math.PI;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(ang) * L, y + Math.sin(ang) * L); ctx.stroke();
      }
    }
    // engraved pines: a trunk and tapering, drooping branch strokes, two tones
    for (let k = 0; k < 30; k++) {
      const x = r() * W, hgt = 9 + r() * 24, bw = hgt * 0.3, y = horizon + 0.5 + r() * 3;
      ctx.globalAlpha = A * 1.1; ctx.strokeStyle = '#2f4a32'; ctx.lineWidth = 0.18;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - hgt); ctx.stroke();
      for (let t = 0.04; t <= 1; t += 0.028) {
        const yy = y - hgt + hgt * t, hw = bw * t * (0.72 + 0.28 * r());
        for (const side of [-1, 1]) {
          ctx.strokeStyle = side < 0 ? '#2f4a32' : '#4f7044'; ctx.lineWidth = 0.08 + 0.2 * t * (side < 0 ? 1 : 0.7);
          ctx.beginPath(); ctx.moveTo(x, yy); ctx.quadraticCurveTo(x + side * hw * 0.6, yy + hw * 0.08, x + side * hw, yy + hw * 0.38); ctx.stroke();
        }
      }
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  } else if (kind === 'rooftops') {
    // bay-and-gable house fronts with hatched roofs
    let x = -3;
    while (x < W) {
      const w = 11 + r() * 8, roof = 6 + r() * 5, wall = 14 + r() * 8, top = horizon - wall;
      const house = [[x, horizon + 30], [x, top], [x + w / 2, top - roof], [x + w, top], [x + w, horizon + 30]];
      const hc = ['#e8aab6', '#efc79a', '#b9c8ea', '#cfe0ae'][Math.floor(r() * 4)];
      if (!lineOnly) { ctx.save(); ctx.globalAlpha = 0.28; ctx.fillStyle = hc; polyPath(ctx, house); ctx.fill(); ctx.restore(); } // tint, not flat stripes
      hatch(ctx, () => polyPath(ctx, [[x, top], [x + w / 2, top - roof], [x + w, top]]), { x0: x, y0: top - roof, w, h: roof, angle: Math.PI * 0.25, spacing: 0.45, width: 0.18, color: P.city, alpha: A * 1.4 });
      hatch(ctx, () => polyPath(ctx, house.slice(0, 2).concat([[x + w, top], [x + w, horizon + 30]])), { x0: x, y0: top, w, h: 44, angle: Math.PI / 2, spacing: 0.7, width: 0.12, color: P.city, alpha: A * 0.7 });
      ctx.save(); ctx.strokeStyle = P.city; ctx.globalAlpha = A * 1.2; ctx.lineWidth = 0.22;
      polyPath(ctx, house); ctx.stroke();
      // bay window and door
      ctx.strokeRect(x + w * 0.18, top + 3, w * 0.36, 6); ctx.strokeRect(x + w * 0.66, top + 10, w * 0.18, 9);
      ctx.restore();
      x += w + 0.4;
    }
    // overhead streetcar wire
    ctx.save(); ctx.strokeStyle = P.city; ctx.globalAlpha = A; ctx.lineWidth = 0.2;
    ctx.beginPath(); ctx.moveTo(0, horizon - 34); ctx.quadraticCurveTo(W / 2, horizon - 29, W, horizon - 35); ctx.stroke(); ctx.restore();
  }
  // water (or street) below
  const bottom = H - 1;
  if (kind === 'rooftops') {
    toneLines(ctx, { x0: 0, x1: W, y0: horizon + 0.6, y1: band1, spacing: 0.8, minW: 0.04, maxW: 0.22, color: P.water, alpha: A * 0.8,
      tone: (x, y) => fadeOut(y) * (0.3 + 0.4 * ((y - horizon) / (H - horizon))) });
  } else {
    toneLines(ctx, { x0: 0, x1: W, y0: horizon + 0.6, y1: band1, spacing: 0.7, minW: 0.03, maxW: 0.3, color: P.water, alpha: A,
      wave: (x, y) => 0.25 * Math.sin(x * 0.9 + y * 2.3) + 0.15 * Math.sin(x * 2.1 - y),
      tone: (x, y) => {
        const d = (y - horizon) / (H - horizon);
        let t = 0.18 + 0.35 * d;
        if (sky) { const hh = heightAt(sky, x + 0.6 * Math.sin(y * 3), horizon); if (hh > (y - horizon) * 1.25) t += 0.45 * (1 - d); }
        if (kind === 'forest') t += 0.3 * Math.max(0, 1 - (y - horizon) / 10);
        return fadeOut(y) * (t + 0.18 * nz.n2(x / 3, y * 1.5));
      } });
  }
  // a second, denser ripple layer in a deeper tone gives the water depth
  if (kind !== 'rooftops' && !lineOnly) {
    toneLines(ctx, { x0: 0, x1: W, y0: horizon + 1.0, y1: H, spacing: 0.4, minW: 0.02, maxW: 0.18, color: (t) => mixHex(kind === 'night' ? '#3a4a9a' : '#1f8a96', kind === 'night' ? '#26306e' : '#1c3f7a', t), alpha: A * 0.85,
      wave: (x, y) => 0.18 * Math.sin(x * 1.7 - y * 3.1) + 0.1 * Math.sin(x * 3.3 + y),
      tone: (x, y) => { const d = (y - horizon) / (H - horizon); return (0.1 + 0.55 * d) * (0.5 + 0.5 * nz.n2(x / 6, y / 2)); } });
  }
  // dense foreground shore along the bottom: hatched rocks, reeds and grasses,
  // so the lower page is scenery, not open water
  if (withShore && (kind === 'waterfront' || kind === 'forest' || kind === 'night')) {
    const top = H - 15;
    const shore = [[-1, H + 1], [-1, top + 4]];
    for (let x = 0; x <= W + 1; x += 2) shore.push([x, top + 2.5 * nz.fbm(x / 9, 7, 3) + 2.2 * Math.sin(x / 13)]);
    shore.push([W + 1, H + 1]);
    if (!lineOnly) { ctx.save(); ctx.globalAlpha = 0.28; ctx.fillStyle = kind === 'night' ? '#e6e9f6' : '#a9bf86'; polyPath(ctx, shore); ctx.fill(); ctx.restore(); }
    hatch(ctx, () => polyPath(ctx, shore), { x0: 0, y0: top - 4, w: W, h: 20, angle: Math.PI * 0.2, spacing: 0.38, width: 0.13, color: kind === 'night' ? '#46509e' : '#6b5a3a', alpha: A,
      tone: (x, y) => 0.35 + 0.5 * nz.n2(x / 4, y / 3) + (y - top) / 20 });
    // (no boulders: their clipped hatching went solid black at the data page's
    // 18 px/mm and read as cartoon lumps on the visa pages)
    // reeds and grasses
    ctx.save(); ctx.lineCap = 'round';
    for (let k = 0; k < 700; k++) {
      const gx = r() * W, gy = top + 2 + r() * 13, gh = 2 + r() * 6, lean = (r() - 0.4) * 1.6;
      ctx.strokeStyle = ['#5d7a3c', '#7a8a3e', '#4a6a44', '#8a6a3a'][k % 4]; ctx.globalAlpha = A * (0.6 + 0.4 * r()); ctx.lineWidth = 0.08 + r() * 0.1;
      ctx.beginPath(); ctx.moveTo(gx, gy); ctx.quadraticCurveTo(gx + lean * 0.3, gy - gh * 0.6, gx + lean, gy - gh); ctx.stroke();
      if (k % 9 === 0) { ctx.lineWidth = 0.45; ctx.strokeStyle = '#6a4a2e'; ctx.beginPath(); ctx.moveTo(gx + lean, gy - gh); ctx.lineTo(gx + lean * 1.05, gy - gh - 1.2); ctx.stroke(); }
    }
    ctx.restore();
  }
  // small life in the scene: gulls in the sky
  if (kind === 'waterfront' || kind === 'forest') {
    ctx.save(); ctx.strokeStyle = '#2d3a55'; ctx.lineCap = 'round';
    for (let k = 0; k < 9; k++) {
      const gx = r() * W, gy = horizon * (0.15 + r() * 0.5), s2 = 0.8 + r() * 1.4;
      ctx.globalAlpha = 0.7; ctx.lineWidth = 0.16;
      ctx.beginPath(); ctx.moveTo(gx - 1.4 * s2, gy - 0.3 * s2); ctx.quadraticCurveTo(gx - 0.6 * s2, gy - 0.9 * s2, gx, gy); ctx.quadraticCurveTo(gx + 0.6 * s2, gy - 0.9 * s2, gx + 1.4 * s2, gy - 0.3 * s2); ctx.stroke();
    }
    ctx.restore();
  }
}

// Draw a spread-wide scene and split it into verso (left) and recto (right)
// page canvases. Verso canvas x = 0 is its fore-edge; recto x = 0 its spine.
export function spreadArt(kind, seed, pageW, pageH, pxmm) {
  const W = pageW * 2, c = document.createElement('canvas');
  c.width = Math.round(W * pxmm); c.height = Math.round(pageH * pxmm);
  const g = c.getContext('2d');
  g.setTransform(pxmm, 0, 0, pxmm, 0, 0);
  spreadScene(g, W, pageH, kind, seed);
  const print = PRINT[kind] || PRINT.niagara;
  securityPrint(c, print);
  const half = (x0, side) => {
    const p = document.createElement('canvas'); p.width = Math.round(pageW * pxmm); p.height = c.height;
    p.getContext('2d').drawImage(c, Math.round(x0 * pxmm), 0, p.width, p.height, 0, 0, p.width, p.height);
    // the two or three inks this page was printed in, spine side last on a
    // verso and first on a recto, for the page's own guilloche and type
    const n = print.inks.length, mid = print.inks[(n - 1) >> 1];
    p.inks = side === 'verso' ? [print.inks[0], mid] : [mid, print.inks[n - 1]];
    p.place = print.place;
    return p;
  };
  return { verso: half(0, 'verso'), recto: half(pageW, 'recto') };
}

// How each spread is printed. A real visa page is not a colour picture: it is
// two or three pastel spot inks laid from one split ink fountain, so the
// colour drifts across the sheet, and the scene exists only as fine linework
// and line-pattern tints in those inks. `inks` run left to right across the
// spread; `place` is the small printed place name.
export const PRINT = {
  niagara: { inks: [[34, 122, 132], [44, 132, 104], [52, 104, 168]], place: 'NIAGARA FALLS \u00b7 ONTARIO' },
  quebec: { inks: [[178, 72, 100], [204, 116, 52], [124, 84, 160]], place: 'VIEUX-QU\u00c9BEC \u00b7 QU\u00c9BEC' },
  rooftops: { inks: [[44, 98, 176], [30, 134, 142], [58, 128, 92]], place: 'MORAINE LAKE \u00b7 ALBERTA' },
  peggys: { inks: [[104, 88, 176], [58, 108, 184], [196, 108, 96]], place: "PEGGY'S COVE \u00b7 NOVA SCOTIA" },
};

// Reprint a painted scene as security printing: every pixel becomes an ink
// density (how dark and how coloured the scene was there), laid in the
// spread's own inks, which blend across the width like a split fountain, over
// near-white stock. Linework stays linework; flat fills become pale tints;
// nothing is darker than a pastel. A trace of the scene's own hue is kept so
// water still parts from rock.
export function securityPrint(c, { inks, paper = [249, 247, 241], strength = 0.82, keep = 0.14, curve = 1.45 }) {
  const g = c.getContext('2d'), w = c.width, h = c.height, img = g.getImageData(0, 0, w, h), d = img.data;
  const lut = new Float32Array(w * 3), n = inks.length - 1;
  for (let x = 0; x < w; x++) {
    const u = (x / (w - 1)) * n, i = Math.min(n - 1, Math.floor(u)), f = u - i, t = f * f * (3 - 2 * f);
    for (let k = 0; k < 3; k++) lut[x * 3 + k] = (inks[i][k] + (inks[i + 1][k] - inks[i][k]) * t) / 255;
  }
  for (let y = 0, o = 0; y < h; y++) for (let x = 0; x < w; x++, o += 4) {
    const r = d[o], gg = d[o + 1], b = d[o + 2];
    const L = (0.299 * r + 0.587 * gg + 0.114 * b) / 255, mx = r > gg ? (r > b ? r : b) : (gg > b ? gg : b), mn = r < gg ? (r < b ? r : b) : (gg < b ? gg : b);
    let dn = (0.955 - L) * 1.2 + ((mx - mn) / 255) * 0.3; dn = dn < 0 ? 0 : dn > 1 ? 1 : dn;
    const a = Math.pow(dn, curve) * strength, x3 = x * 3; // the curve keeps flat tints pale and lets linework carry the ink
    for (let k = 0; k < 3; k++) {
      const v = paper[k] * (1 - a * (1 - lut[x3 + k])), own = 255 - (255 - d[o + k]) * 0.5;
      d[o + k] = v * (1 - keep) + (own < v ? v + (own - v) * 0.6 : own) * keep; // the kept hue may tint, never darken much
    }
  }
  g.putImageData(img, 0, 0);
}


// Dense fine-line icons in a few colours (original northern/Toronto motifs:
// pines, snowflakes, birds, fish, cabins, canoes, waves, stars).
export function lineIcons(ctx, x0, y0, w, h, seed, colors, n = 140, alpha = 1) {
  const r = rng(seed);
  ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (let k = 0; k < n; k++) {
    const x = x0 + r() * w, y = y0 + r() * h, s = 1.2 + r() * 2.4, t = Math.floor(r() * 8);
    ctx.strokeStyle = colors[k % colors.length]; ctx.lineWidth = 0.11 + r() * 0.07; ctx.globalAlpha = (0.7 + r() * 0.3) * alpha;
    ctx.save(); ctx.translate(x, y); ctx.rotate((r() - 0.5) * 0.4); ctx.scale(s, s);
    ctx.beginPath();
    if (t === 0) { ctx.moveTo(0, -1); ctx.lineTo(-0.45, -0.3); ctx.lineTo(-0.2, -0.3); ctx.lineTo(-0.6, 0.4); ctx.lineTo(0.6, 0.4); ctx.lineTo(0.2, -0.3); ctx.lineTo(0.45, -0.3); ctx.closePath(); ctx.moveTo(0, 0.4); ctx.lineTo(0, 0.7); }
    else if (t === 1) { for (let a = 0; a < 6; a++) { const c = Math.cos(a * Math.PI / 3), d = Math.sin(a * Math.PI / 3); ctx.moveTo(0, 0); ctx.lineTo(c * 0.7, d * 0.7); ctx.moveTo(c * 0.4 - d * 0.15, d * 0.4 + c * 0.15); ctx.lineTo(c * 0.5, d * 0.5); ctx.lineTo(c * 0.4 + d * 0.15, d * 0.4 - c * 0.15); } }
    else if (t === 2) { ctx.moveTo(-0.6, 0); ctx.quadraticCurveTo(-0.3, -0.35, 0, 0); ctx.quadraticCurveTo(0.3, -0.35, 0.6, 0); }
    else if (t === 3) { ctx.moveTo(-0.6, 0); ctx.quadraticCurveTo(0, -0.4, 0.4, 0); ctx.quadraticCurveTo(0, 0.4, -0.6, 0); ctx.moveTo(0.4, 0); ctx.lineTo(0.7, -0.25); ctx.lineTo(0.7, 0.25); ctx.closePath(); }
    else if (t === 4) { ctx.moveTo(-0.5, 0.5); ctx.lineTo(-0.5, -0.1); ctx.lineTo(0, -0.55); ctx.lineTo(0.5, -0.1); ctx.lineTo(0.5, 0.5); ctx.closePath(); ctx.moveTo(-0.12, 0.5); ctx.lineTo(-0.12, 0.15); ctx.lineTo(0.12, 0.15); ctx.lineTo(0.12, 0.5); }
    else if (t === 5) { ctx.moveTo(-0.8, 0); ctx.quadraticCurveTo(0, 0.35, 0.8, 0); ctx.quadraticCurveTo(0, 0.12, -0.8, 0); ctx.moveTo(0.1, 0.1); ctx.lineTo(0.3, -0.5); }
    else if (t === 6) { for (let q = 0; q < 3; q++) { ctx.moveTo(-0.7, q * 0.25); for (let xx = -0.7; xx <= 0.7; xx += 0.1) ctx.lineTo(xx, q * 0.25 + 0.08 * Math.sin(xx * 9)); } }
    else { for (let a = 0; a <= 10; a++) { const rr = a % 2 ? 0.25 : 0.6, an = -Math.PI / 2 + a * Math.PI / 5; if (a) ctx.lineTo(Math.cos(an) * rr, Math.sin(an) * rr); else ctx.moveTo(Math.cos(an) * rr, Math.sin(an) * rr); } }
    ctx.restore(); ctx.stroke();
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Pass 20: layered spread scenes. Each spread is one panorama across both
// pages with a distinct subject, a framing foreground, a midground and a pale
// atmospheric background, drawn in fine linework over light colour.
// Hatching here uses plain clipped strokes (bounded widths) rather than the
// ribbon hatch, which went solid black on small clipped shapes at high res.

function strokeHatch(ctx, clip, { x0, y0, w, h, angle = Math.PI / 2, spacing = 0.45, lw = 0.1, color, alpha = 1, lwAt = null }) {
  spacing *= 0.52; lw *= 0.45; // engraved: fine, closely spaced lines
  ctx.save(); clip(); ctx.clip();
  ctx.strokeStyle = color; ctx.globalAlpha = alpha; ctx.lineCap = 'butt';
  const cx = x0 + w / 2, cy = y0 + h / 2, R = Math.hypot(w, h) / 2 + 1;
  const dx = Math.cos(angle), dy = Math.sin(angle), px = -dy, py = dx;
  for (let o = -R; o <= R; o += spacing) {
    const mx = cx + px * o, my = cy + py * o;
    const k = lwAt ? Math.max(0.15, Math.min(2.2, lwAt(mx, my))) : 1;
    ctx.lineWidth = lw * k;
    ctx.beginPath(); ctx.moveTo(mx - dx * R, my - dy * R); ctx.lineTo(mx + dx * R, my + dy * R); ctx.stroke();
  }
  ctx.restore();
}

// Tonal hatching at any angle: toneLines drawn in a rotated frame and clipped
// to a shape. tone(x, y) is in page coordinates and is sampled all along each
// line, so a line swells into shadow and thins out in the light (strokeHatch
// only sets one weight per line, which reads flat on large areas).
function toneHatch(ctx, clip, { x0, y0, w, h, angle = 0, spacing, minW, maxW, tone, wave = () => 0, step = 0.4, color, alpha = 1 }) {
  const cx = x0 + w / 2, cy = y0 + h / 2, ca = Math.cos(angle), sa = Math.sin(angle);
  const ru = (Math.abs(w * ca) + Math.abs(h * sa)) / 2 + 1, rv = (Math.abs(w * sa) + Math.abs(h * ca)) / 2 + 1;
  const toW = (u, v) => [cx + u * ca - v * sa, cy + u * sa + v * ca];
  ctx.save(); clip(); ctx.clip();
  ctx.translate(cx, cy); ctx.rotate(angle);
  toneLines(ctx, { x0: -ru, x1: ru, y0: -rv, y1: rv, spacing, minW, maxW, step, color, alpha,
    tone: (u, v) => { const [x, y] = toW(u, v); return x < x0 - 0.5 || x > x0 + w + 0.5 || y < y0 - 0.5 || y > y0 + h + 0.5 ? 0 : tone(x, y); },
    wave: (u, v) => { const [x, y] = toW(u, v); return wave(x, y); } });
  ctx.restore();
}

// An engraved conifer: tiers of drooping bough "skirts", each a paper-light
// shape hatched along its length (heavier toward the shadowed underside),
// with a serrated dark lower edge; the shadow side is darker. Crisp ink on
// light paper, like the spruce in a banknote vignette.
function pine(ctx, r, x, y, hgt, { dark = '#1f3624', light = '#4a6a46', alpha = 0.95, snow = false } = {}) {
  const bw = hgt * 0.3, groundLit = snow ? '#a8b0d8' : '#6e8a5c', groundShade = snow ? '#7a82b4' : '#46603f';
  ctx.save(); ctx.lineCap = 'round';
  ctx.strokeStyle = dark; ctx.globalAlpha = alpha; ctx.lineWidth = Math.max(0.08, hgt * 0.009);
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - hgt * 0.1); ctx.stroke();
  const tiers = Math.max(4, Math.round(hgt / 2.1));
  for (let i = 0; i < tiers; i++) {
    const t = (i + 1) / tiers, by = y - hgt + hgt * t * 0.94 + (r() - 0.5) * hgt * 0.01;
    const hw0 = Math.max(0.5, bw * Math.pow(t, 0.92)), th = Math.max(0.5, hgt * 0.055 * (0.7 + 0.6 * r()));
    for (const side of [-1, 1]) {
      if (i > 2 && r() < 0.12) continue; // gaps between boughs
      const hw = hw0 * (0.55 + 0.7 * r()); // ragged, uneven boughs
      const droop = hw * (0.48 + 0.3 * r()), tip = [x + side * hw, by + droop]; // spruce boughs hang
      const n = Math.max(4, Math.round(hw / 0.55));
      const path = () => {
        ctx.beginPath(); ctx.moveTo(x, by - th * 0.15);
        ctx.quadraticCurveTo(x + side * hw * 0.55, by + droop * 0.1, tip[0], tip[1]);
        // serrated lower edge back to the trunk
        for (let q = 1; q <= n; q++) { const u = q / n, ex = tip[0] + (x - tip[0]) * u, ey = tip[1] + th * 0.55 + (by + th * 1.05 - (tip[1] + th * 0.55)) * u; ctx.lineTo(ex + side * 0.12, ey + (q % 2 ? th * 0.28 : 0)); }
        ctx.closePath();
      };
      ctx.save(); path(); ctx.fillStyle = side < 0 ? groundShade : groundLit; ctx.globalAlpha = 1; ctx.fill(); ctx.restore();
      const shadow = side < 0;
      strokeHatch(ctx, path, { x0: x - hw - 1, y0: by - th, w: hw * 2 + 2, h: droop + th * 2.2, angle: side < 0 ? Math.PI - 0.6 : 0.6, spacing: shadow ? 0.62 : 0.85, lw: shadow ? 0.55 : 0.38, color: shadow ? dark : light, alpha,
        lwAt: (xx, yy) => 0.35 + 1.4 * Math.max(0, Math.min(1, (yy - by) / (droop + th))) });
      // each bough casts a dark shadow line along its underside and catches
      // light along its upper edge: that is what separates the tiers
      ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.strokeStyle = dark; ctx.globalAlpha = alpha; ctx.lineWidth = Math.max(0.08, Math.min(0.55, th * 0.24));
      ctx.beginPath(); ctx.moveTo(tip[0], tip[1] + th * 0.3);
      for (let q = 1; q <= n; q++) { const u = q / n; ctx.lineTo(tip[0] + (x - tip[0]) * u + side * 0.12, tip[1] + th * 0.55 + (by + th * 1.05 - (tip[1] + th * 0.55)) * u + (q % 2 ? th * 0.28 : 0)); }
      ctx.stroke();
      ctx.strokeStyle = snow ? '#ffffff' : '#9ab884'; ctx.globalAlpha = alpha * (snow ? 0.9 : 0.55); ctx.lineWidth = Math.max(0.05, Math.min(0.24, th * 0.1));
      ctx.beginPath(); ctx.moveTo(x + side * hw * 0.1, by + droop * 0.02); ctx.quadraticCurveTo(x + side * hw * 0.55, by + droop * 0.1, tip[0] - side * 0.3, tip[1] - 0.05); ctx.stroke();
      ctx.restore();
      // hanging needle tips along the lower edge break the shape
      ctx.save(); ctx.strokeStyle = dark; ctx.globalAlpha = alpha; ctx.lineCap = 'round';
      for (let q = 0; q < n * 2; q++) { const u = r(), ex = tip[0] + (x - tip[0]) * u, ey = tip[1] + th * 0.5 + (by + th * 1.05 - (tip[1] + th * 0.5)) * u; const L = th * (0.35 + 0.5 * r()); ctx.lineWidth = Math.max(0.04, Math.min(0.12, hgt * 0.0014)); ctx.beginPath(); ctx.moveTo(ex, ey - L * 0.3); ctx.lineTo(ex + side * L * 0.25, ey + L); ctx.stroke(); }
      ctx.restore();
      if (snow) { ctx.save(); ctx.strokeStyle = '#ffffff'; ctx.globalAlpha = 0.95; ctx.lineWidth = Math.max(0.08, th * 0.25); ctx.beginPath(); ctx.moveTo(x, by - th * 0.1); ctx.quadraticCurveTo(x + side * hw * 0.55, by + droop * 0.12, tip[0] - side * 0.2, tip[1] - 0.1); ctx.stroke(); ctx.restore(); }
    }
  }
  ctx.restore();
}

// An engraved maple: a forked trunk and a crown of rounded leaf masses, each
// a light autumn tint hatched diagonally and heavier underneath, with leaf
// ticks along its lower edge.
function maple(ctx, r, x, y, R, cols = ['#9a1c14', '#c43a1e', '#f0b070', '#7a1a10']) {
  ctx.save(); ctx.lineCap = 'round'; ctx.strokeStyle = '#3a2418';
  ctx.lineWidth = R * 0.07; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + R * 0.04, y - R * 0.95); ctx.stroke();
  for (const [dx, dy, w] of [[-0.55, -1.35, 0.035], [0.6, -1.3, 0.035], [-0.2, -1.7, 0.03], [0.25, -1.6, 0.028]]) { ctx.lineWidth = R * w; ctx.beginPath(); ctx.moveTo(x, y - R * 0.75); ctx.quadraticCurveTo(x + dx * R * 0.4, y - R * 1.0, x + dx * R, y + dy * R * 0.75); ctx.stroke(); }
  ctx.restore();
  const masses = [];
  for (let k = 0; k < 11; k++) masses.push([x + (r() - 0.5) * 1.9 * R, y - R * 1.45 + (r() - 0.5) * 1.1 * R, R * (0.32 + 0.2 * r())]);
  masses.sort((a, b) => a[1] - b[1]);
  for (const [mx, my, mr] of masses) {
    const lump = () => { ctx.beginPath(); for (let a = 0; a <= 18; a++) { const t = a / 18 * Math.PI * 2, q = mr * (1 + 0.12 * Math.sin(t * 5 + mx)); if (a) ctx.lineTo(mx + Math.cos(t) * q, my + Math.sin(t) * q * 0.85); else ctx.moveTo(mx + Math.cos(t) * q, my + Math.sin(t) * q * 0.85); } ctx.closePath(); };
    ctx.save(); lump(); ctx.fillStyle = cols[1]; ctx.globalAlpha = 0.8; ctx.fill(); ctx.restore();
    strokeHatch(ctx, lump, { x0: mx - mr, y0: my - mr, w: mr * 2, h: mr * 2, angle: Math.PI * 0.25, spacing: 0.75, lw: 0.55, color: cols[0], alpha: 0.95, lwAt: (xx, yy) => 0.4 + 1.3 * Math.max(0, (yy - (my - mr * 0.4)) / (mr * 1.4)) });
    strokeHatch(ctx, lump, { x0: mx - mr, y0: my, w: mr * 2, h: mr, angle: Math.PI * 0.75, spacing: 0.9, lw: 0.5, color: cols[3], alpha: 0.9, lwAt: (xx, yy) => Math.max(0, (yy - my) / mr) * 1.5 });
    ctx.save(); ctx.strokeStyle = cols[2]; ctx.lineWidth = 0.18; ctx.globalAlpha = 0.9; for (let a2 = 0; a2 < 9; a2++) { const t2 = Math.PI * (1.1 + 0.6 * a2 / 8), px = mx + Math.cos(t2) * mr * 0.75, py = my + Math.sin(t2) * mr * 0.6; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + 0.5, py - 0.3); ctx.stroke(); } ctx.restore();
    ctx.save(); ctx.strokeStyle = cols[3]; ctx.lineWidth = 0.16; ctx.globalAlpha = 0.9;
    for (let a = 0; a < 12; a++) { const t = Math.PI * (0.1 + 0.8 * a / 11), px = mx + Math.cos(t) * mr, py = my + Math.sin(t) * mr * 0.85; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + Math.cos(t) * 0.6, py + Math.sin(t) * 0.6 + 0.2); ctx.stroke(); }
    ctx.restore();
  }
}

function caption() {
  // (the place name is printed by the page itself now, as an imprint line at
  // its foot, clear of the perforated number: see placeName in textures.js)
}

// a rounded granite boulder, hatched along its curve and darker underneath
function boulder(ctx, r, nz, cx, cy, rw, rh, fill = '#d6cfc4', ink = '#5a5248', A = 1) {
  const sd = r() * 10;
  const path = () => { ctx.beginPath(); for (let a = 0; a <= 28; a++) { const t = a / 28 * Math.PI * 2, q = 1 + 0.12 * nz.n2(Math.cos(t) * 2 + sd, Math.sin(t) * 2); const px = cx + Math.cos(t) * rw * q, py = cy + Math.sin(t) * rh * q * (Math.sin(t) > 0 ? 0.7 : 1); if (a) ctx.lineTo(px, py); else ctx.moveTo(px, py); } ctx.closePath(); };
  ctx.save(); path(); ctx.fillStyle = fill; ctx.fill(); ctx.restore();
  // lit from the upper left: lines bow over the dome, thin to nothing on the
  // crown and swell into the shadowed underside; cross-hatch in the deepest shade
  const sh = (x, y) => { const u = (x - cx) / rw, v = (y - cy) / rh; return 0.08 + 0.72 * Math.max(0, u * 0.45 + v * 0.95 + 0.2) + 0.3 * Math.max(0, Math.hypot(u, v) - 0.7) + 0.16 * nz.n2(x / 1.3 + sd, y / 0.9); };
  const bow = (x) => -rh * 0.22 * (1 - Math.min(1, Math.pow((x - cx) / rw, 2)));
  toneHatch(ctx, path, { x0: cx - rw * 1.25, y0: cy - rh * 1.25, w: rw * 2.5, h: rh * 2.5, angle: Math.PI * 0.04, spacing: 0.3, minW: 0.02, maxW: 0.24, color: ink, alpha: A, tone: sh, wave: bow });
  toneHatch(ctx, path, { x0: cx - rw * 1.25, y0: cy - rh * 1.25, w: rw * 2.5, h: rh * 2.5, angle: Math.PI * 0.64, spacing: 0.4, minW: 0.02, maxW: 0.16, color: ink, alpha: A * 0.85, tone: (x, y) => (sh(x, y) - 0.55) * 2 });
  // a crack or two across the granite
  ctx.save(); path(); ctx.clip(); ctx.strokeStyle = ink; ctx.lineCap = 'round'; ctx.globalAlpha = A * 0.9;
  for (let q = 0; q < 2; q++) { let px = cx + (r() - 0.5) * rw, py = cy - rh * (0.4 + 0.5 * r()); for (let k = 0; k < 10; k++) { const nx2 = px + (r() - 0.35) * rw * 0.12, ny2 = py + rh * 0.16; ctx.lineWidth = 0.14 * (1 - k / 12); ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(nx2, ny2); ctx.stroke(); px = nx2; py = ny2; } }
  ctx.restore();
  ctx.save(); ctx.strokeStyle = ink; ctx.globalAlpha = A * 0.9; ctx.lineWidth = 0.16; path(); ctx.stroke(); ctx.restore();
}

// rows of microprint under the whole scene, too small to read at a glance
function microprint(ctx, W, H, color, alpha) {
  ctx.save(); ctx.fillStyle = color; ctx.globalAlpha = alpha; ctx.font = '500 0.42px Inter, sans-serif';
  const t = 'PORTFOLIO · PORTEFEUILLE · EMAD.GG · ';
  for (let y = 1.2, k = 0; y < H; y += 2.3, k++) { let line = ''; while (ctx.measureText(line).width < W + 8) line += t; ctx.fillText(line, -((k * 3.7) % 6), y); }
  ctx.restore();
}

function skyLayer(ctx, W, hz, top, bottom, A, nz) {
  // a flowing burin sky: iso-lines of a smooth field (height plus cloud
  // swells larger than the line pitch), so the lines bend, gather and part
  // around cloud masses instead of running as parallel stripes, heavier at the
  // zenith and hair-fine toward the horizon. Lighter than the identity page's
  // so the project entries over it stay readable. Each cell is visited once and
  // only the levels crossing it are traced.
  const step = 0.36, gx = Math.ceil(W / step) + 1, gy = Math.ceil((hz + 2) / step) + 1, f = new Float32Array(gx * gy);
  for (let j = 0; j < gy; j++) for (let i = 0; i < gx; i++) { const X = i * step, Y = j * step; f[j * gx + i] = Y + 3.2 * nz.fbm(X / 26 + 7, Y / 8, 3) + 1.3 * Math.sin(X * 0.03 + Y * 0.05) + 0.45 * nz.n2(X / 6, Y / 3); }
  const levels = []; for (let lev = -4; lev < hz + 3; ) { const t = Math.max(0, Math.min(1, lev / hz)); levels.push(lev); lev += 0.42 + 0.2 * t; }
  const segs = levels.map(() => []);
  for (let j = 0; j < gy - 1; j++) for (let i = 0; i < gx - 1; i++) {
    const a = f[j * gx + i], b = f[j * gx + i + 1], c = f[(j + 1) * gx + i + 1], d = f[(j + 1) * gx + i];
    const lo = Math.min(a, b, c, d), hi = Math.max(a, b, c, d), X = i * step, Y = j * step;
    let li = 0, lj = levels.length - 1; while (li < lj) { const m = (li + lj) >> 1; if (levels[m] < lo) li = m + 1; else lj = m; }
    for (let L = li; L < levels.length && levels[L] <= hi; L++) {
      const lev = levels[L], pts = [];
      const e = (va, vb, xa, ya, xb, yb) => { if ((va < lev) !== (vb < lev)) { const q = (lev - va) / (vb - va); pts.push(xa + (xb - xa) * q, ya + (yb - ya) * q); } };
      e(a, b, X, Y, X + step, Y); e(b, c, X + step, Y, X + step, Y + step); e(c, d, X + step, Y + step, X, Y + step); e(d, a, X, Y + step, X, Y);
      for (let q = 0; q + 3 < pts.length; q += 4) segs[L].push(pts[q], pts[q + 1], pts[q + 2], pts[q + 3]);
    }
  }
  ctx.save(); ctx.lineCap = 'round';
  levels.forEach((lev, L) => {
    const t = Math.max(0, Math.min(1, lev / hz)), sg = segs[L]; if (!sg.length) return;
    ctx.strokeStyle = mixHex(top, bottom, Math.pow(t, 1.5)); ctx.lineWidth = 0.035 + 0.12 * Math.pow(1 - t, 1.4); ctx.globalAlpha = A * (0.45 + 0.4 * (1 - t));
    ctx.beginPath(); for (let q = 0; q < sg.length; q += 4) { ctx.moveTo(sg[q], sg[q + 1]); ctx.lineTo(sg[q + 2], sg[q + 3]); } ctx.stroke();
  });
  ctx.restore();
}

function cumulus(ctx, r, cx, cy, w, h, ink, paper, A) {
  const blobs = [];
  for (let k = 0; k < 13; k++) { const u = r() - 0.5; blobs.push([cx + u * w, cy - r() * h * (0.7 - Math.abs(u)), h * (0.22 + r() * 0.42) * (1 - Math.abs(u) * 0.8)]); }
  const path = () => { ctx.beginPath(); for (const [x, y, rr] of blobs) { ctx.moveTo(x + rr, y); ctx.arc(x, y, rr, 0, Math.PI * 2); } ctx.rect(cx - w * 0.6, cy - h * 0.1, w * 1.2, h * 0.35); };
  ctx.save(); path(); ctx.fillStyle = paper; ctx.globalAlpha = 0.9; ctx.fill(); ctx.restore();
  // shaded underside: lines thicken toward the base of the cloud
  strokeHatch(ctx, path, { x0: cx - w, y0: cy - h * 1.6, w: w * 2, h: h * 2.2, angle: Math.PI * 0.02, spacing: 0.42, lw: 0.07, color: ink, alpha: A,
    lwAt: (x, y) => Math.max(0, (y - (cy - h * 0.9)) / (h * 1.1)) * 1.6 });
}

function ridge(ctx, nz, W, base, amp, freq, seed, ink, paper, A, spacing, angle = Math.PI * 0.32) {
  const pts = [[-1, base + 0.6]]; // the fill stops at the ridge's foot
  for (let x = -1; x <= W + 1; x += 1) pts.push([x, base - amp * (0.55 + 0.45 * nz.fbm(x * freq + seed, seed * 0.7, 4)) - amp * 0.35 * Math.pow(Math.abs(Math.sin(x * freq * 0.9 + seed)), 3)]);
  pts.push([W + 1, base + 0.6]);
  const path = () => polyPath(ctx, pts);
  ctx.save(); path(); ctx.fillStyle = paper; ctx.globalAlpha = 1; ctx.fill(); ctx.restore();
  strokeHatch(ctx, path, { x0: 0, y0: base - amp * 1.4, w: W, h: amp * 1.4 + 2, angle, spacing, lw: 0.09, color: ink, alpha: A,
    lwAt: (x, y) => 0.4 + 1.2 * Math.max(0, Math.min(1, (y - (base - amp)) / (amp * 1.2))) });
  ctx.save(); ctx.strokeStyle = ink; ctx.globalAlpha = A; ctx.lineWidth = 0.12; ctx.beginPath(); pts.slice(1, -1).forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); ctx.restore();
  return pts;
}

// open water in perspective: line spacing, wave size and weight grow toward the viewer
function perspWater(ctx, nz, W, hz, yb, near, far, A, reflectFrom = null) {
  // Lines space out toward the viewer; each line rides slow swells, its
  // ripple frequency and weight drift along its length (drawn in short
  // segments), and troughs are darker -- so nothing repeats like a tile.
  const N = 120;
  ctx.save(); ctx.lineCap = 'round';
  for (let k = 1; k <= N; k++) {
    const t = k / N, y = hz + (yb - hz) * Math.pow(t, 1.55), amp = 0.05 + 0.55 * t;
    const base = mixHex(far, near, t);
    let px = null, py = null;
    for (let x = 0; x <= W; x += 0.5) {
      const gap = nz.n2(x / (3 + 9 * t) + k * 0.13, k * 0.37) > 0.38;
      const swell = 1.4 * t * nz.fbm(x / 22 + 3, k * 0.045, 3);
      const f = (1.6 - 1.1 * t) * (0.75 + 0.5 * (nz.n2(x / 30, k * 0.21) * 0.5 + 0.5));
      const ph = Math.sin(x * f + k * 1.7 + nz.n2(x / 11, k * 0.3) * 2.2);
      const yy = y + swell + amp * ph * (0.55 + 0.45 * nz.n2(x / 9, k));
      if (gap) { px = null; continue; }
      if (px !== null) {
        const trough = 0.5 + 0.5 * ph; // darker and heavier in the troughs
        ctx.strokeStyle = base; ctx.globalAlpha = A * (0.2 + 0.72 * t) * (0.6 + 0.4 * trough);
        ctx.lineWidth = (0.02 + 0.12 * t) * (0.55 + 0.9 * trough * (0.5 + 0.5 * nz.n2(x / 6, k * 0.7)));
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(x, yy); ctx.stroke();
      }
      px = x; py = yy;
    }
  }
  // broken vertical reflections under whatever stands on the horizon
  if (reflectFrom) {
    ctx.strokeStyle = far; ctx.lineWidth = 0.12;
    for (let x = 0; x < W; x += 0.55) {
      const hh = reflectFrom(x); if (hh <= 0.5) continue;
      for (let q = 0; q < 6; q++) { const y0 = hz + 0.6 + q * 1.3; if (y0 > hz + hh * 0.7) break; ctx.globalAlpha = A * 0.5 * (1 - q / 6); ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x + 0.2 * Math.sin(q + x), y0 + 0.8); ctx.stroke(); }
    }
  }
  ctx.restore();
}

function reeds(ctx, r, x0, x1, yTop, yBot, n, A) {
  ctx.save(); ctx.lineCap = 'round';
  for (let k = 0; k < n; k++) {
    const gx = x0 + r() * (x1 - x0), gy = yTop + r() * (yBot - yTop), d = (gy - yTop) / (yBot - yTop), gh = (3 + r() * 6) * (0.6 + d), lean = (r() - 0.4) * 1.8;
    ctx.strokeStyle = ['#4a6a3c', '#6a7a3a', '#3f5f44', '#7a5f38'][k % 4]; ctx.globalAlpha = A * (0.5 + 0.5 * r()); ctx.lineWidth = 0.04 + 0.08 * d;
    ctx.beginPath(); ctx.moveTo(gx, gy); ctx.quadraticCurveTo(gx + lean * 0.3, gy - gh * 0.6, gx + lean, gy - gh); ctx.stroke();
    if (k % 11 === 0) { ctx.lineWidth = 0.35 + 0.3 * d; ctx.strokeStyle = '#5a3f26'; ctx.beginPath(); ctx.moveTo(gx + lean, gy - gh); ctx.lineTo(gx + lean * 1.05, gy - gh - 1.4); ctx.stroke(); }
  }
  ctx.restore();
}

function sail(ctx, x, y, s, ink, paper, A) {
  const tri = () => { ctx.beginPath(); ctx.moveTo(x, y - s * 1.7); ctx.lineTo(x + s * 0.85, y); ctx.lineTo(x, y); ctx.closePath(); ctx.moveTo(x - 0.1, y - s * 1.35); ctx.lineTo(x - s * 0.55, y); ctx.lineTo(x - 0.1, y); ctx.closePath(); };
  ctx.save(); tri(); ctx.fillStyle = paper; ctx.fill(); ctx.restore();
  strokeHatch(ctx, tri, { x0: x - s, y0: y - s * 1.8, w: s * 2, h: s * 1.9, angle: Math.PI / 2, spacing: 0.32, lw: 0.06, color: ink, alpha: A * 0.7, lwAt: (xx) => (xx < x ? 1.4 : 0.6) });
  ctx.save(); ctx.strokeStyle = ink; ctx.globalAlpha = A; ctx.lineWidth = 0.1; tri(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x - s * 0.7, y + 0.1); ctx.lineTo(x + s * 0.95, y + 0.1); ctx.lineTo(x + s * 0.7, y + s * 0.3); ctx.lineTo(x - s * 0.5, y + s * 0.3); ctx.closePath(); ctx.fillStyle = ink; ctx.fill(); ctx.restore();
}

export function spreadScene(ctx, W, H, kind, seed = 1) {
  const P = PALETTES[kind], nz = makeNoise(seed), r = rng(seed + 1), A = 1.0; // full-strength ink
  const paper = P.tint[1];
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, P.tint[0]); g.addColorStop(0.5, P.tint[1]); g.addColorStop(1, P.tint[2]);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  microprint(ctx, W, H, P.city, 0.24);
  const F = P.fill;
  // colour washes feather 14 mm past their ends so bands blend, never stack
  const rgba = (hex, a) => { const v = [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16)); return `rgba(${v[0]},${v[1]},${v[2]},${a})`; };
  const wash = (y0, y1, c0, c1, a) => {
    const f = 14, ya = y0 - f, yb = y1 + f, L = yb - ya, gr = ctx.createLinearGradient(0, ya, 0, yb);
    gr.addColorStop(0, rgba(c0, 0)); gr.addColorStop(f / L, rgba(c0, a)); gr.addColorStop(1 - f / L, rgba(c1, a)); gr.addColorStop(1, rgba(c1, 0));
    ctx.fillStyle = gr; ctx.fillRect(0, Math.max(0, ya), W, Math.min(H, yb) - Math.max(0, ya));
  };

  if (kind === 'waterfront') {
    // summer harbour: clouds over a small pale skyline, islands, sails, a pier
    // running out to the horizon on the right page, a big pine framing the left
    const hz = H * 0.56, vx = W * 0.66;
    wash(0, hz, F.skyTop, F.skyLow, 0.61); wash(hz, H, F.water, F.waterLow, 0.53);
    skyLayer(ctx, W, hz, '#3f74b8', '#c98a4a', A * 0.9, nz);
    for (let k = 0; k < 7; k++) cumulus(ctx, r, r() * W, hz * (0.2 + r() * 0.45), 12 + r() * 22, 4 + r() * 5, '#4a6aa0', paper, A * 0.8);
    const sky = skylinePoly(W * 0.05, W * 0.62, hz, 0.62, W * 0.36, seed + 5);
    ctx.save(); ctx.fillStyle = paper; polyPath(ctx, sky); ctx.fill(); ctx.restore();
    strokeHatch(ctx, () => polyPath(ctx, sky), { x0: 0, y0: hz - 32, w: W, h: 33, angle: Math.PI / 2, spacing: 0.42, lw: 0.2, color: '#4a4f8a', alpha: A * 0.95, lwAt: (x, y) => 0.5 + 1.4 * Math.max(0, (y - (hz - 26)) / 26) });
    ridge(ctx, nz, W, hz + 0.3, 2.2, 0.06, seed * 1.3, '#4f7a55', paper, A * 0.7, 0.45, Math.PI * 0.3);
    perspWater(ctx, nz, W, hz + 0.5, H, '#1c5f7a', '#7fb0c8', A, (x) => heightAt(sky, x, hz) * 0.8);
    for (let k = 0; k < 6; k++) { const bx = W * (0.08 + r() * 0.5), d = r(); sail(ctx, bx, hz + 1.5 + d * 9, 1 + d * 2.8, '#2a3a60', paper, A); }
    // pier in perspective
    const pl = [W * 0.7, H + 2], pr = [W * 0.7 + 13, H + 2], vy = hz, endT = 0.72; // a small pier, part of the scene
    const lerp = (p, t) => [p[0] + (vx - p[0]) * t, p[1] + (vy - p[1]) * t];
    const e1 = lerp(pl, endT), e2 = lerp(pr, endT);
    const deck = () => polyPath(ctx, [pl, pr, e2, e1]);
    // the pier's shadow and reflection on the water beside it
    { const sh = () => { const e = lerp(pl, endT); polyPath(ctx, [[pl[0] - 7, pl[1]], [pl[0], pl[1]], e, [e[0] - 1.2, e[1] + 0.4]]); };
      strokeHatch(ctx, sh, { x0: pl[0] - 9, y0: hz, w: 12, h: H - hz + 4, angle: 0, spacing: 0.34, lw: 0.14, color: '#1c4a66', alpha: A * 0.75, lwAt: (x, y) => 0.4 + 1.3 * Math.max(0, (y - hz) / (H - hz)) }); }
    ctx.save(); deck(); ctx.fillStyle = paper; ctx.fill(); ctx.restore(); // the deck hides the water; linework carries all the tone
    // tonal shading: denser toward the far end and the shadowed left edge
    strokeHatch(ctx, deck, { x0: pl[0] - 2, y0: hz, w: pr[0] - pl[0] + 4, h: H - hz + 4, angle: Math.PI * 0.42, spacing: 0.5, lw: 0.1, color: '#4a3826', alpha: A * 0.7, lwAt: (x, y) => 0.3 + 1.2 * (1 - Math.max(0, (y - hz) / (H - hz))) + 0.8 * Math.max(0, 1 - (x - pl[0]) / 6) });
    // individual boards: each a slightly different tone, dark gaps between,
    // so the deck has grain and depth instead of reading as one slab
    { const NB = 46; for (let k = 0; k < NB; k++) { const t0 = endT * (1 - Math.pow(1 - k / NB, 1.8)), t1 = endT * (1 - Math.pow(1 - (k + 1) / NB, 1.8));
        const a0 = lerp(pl, t0), b0 = lerp(pr, t0), a1 = lerp(pl, t1), b1 = lerp(pr, t1);
        ctx.save(); polyPath(ctx, [a0, b0, b1, a1]); ctx.fillStyle = ['#c9b08a', '#b89a72', '#d4bd98', '#a98d68'][(k * 7) % 4]; ctx.globalAlpha = 0.55; ctx.fill(); ctx.restore(); } }
    // the deck's far edge in shadow, a lit near rail and the right-hand side face
    { const e1 = lerp(pl, endT), e2 = lerp(pr, endT);
      const face = () => polyPath(ctx, [pr, e2, [e2[0] + 0.2, e2[1] + 0.35], [pr[0] + 0.9, pr[1] + 2.6]]);
      strokeHatch(ctx, face, { x0: pr[0] - 4, y0: hz, w: 8, h: H - hz + 4, angle: Math.PI * 0.42, spacing: 0.28, lw: 0.16, color: '#2e2216', alpha: A });
      ctx.save(); ctx.strokeStyle = '#f3e7cf'; ctx.lineWidth = 0.16; ctx.globalAlpha = 0.9; ctx.beginPath(); ctx.moveTo(pl[0] + 0.15, pl[1]); ctx.lineTo(e1[0] + 0.05, e1[1]); ctx.stroke(); ctx.restore(); }
    // planks: fine lines whose spacing and weight shrink with distance
    ctx.save(); ctx.strokeStyle = '#3e2e1e'; ctx.lineCap = 'butt';
    for (let k = 0; k <= 46; k++) { const t = endT * (1 - Math.pow(1 - k / 46, 1.8)); const a = lerp(pl, t), b = lerp(pr, t); ctx.globalAlpha = A * 0.95; ctx.lineWidth = 0.05 + 0.16 * (1 - t); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); }
    // wood grain along the deck, very fine
    for (let g = 0.1; g < 1; g += 0.12) { const a = [pl[0] + (pr[0] - pl[0]) * g, pl[1]], e = lerp(a, endT); ctx.globalAlpha = A * 0.3; ctx.lineWidth = 0.03; ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...e); ctx.stroke(); }
    // the deck's side face, hatched dark
    const side = () => { const e = lerp([pl[0], pl[1]], endT); polyPath(ctx, [pl, e, [e[0], e[1] + 0.25], [pl[0] - 0.4, pl[1] + 1.6]]); };
    ctx.restore();
    strokeHatch(ctx, side, { x0: pl[0] - 2, y0: hz, w: 8, h: H - hz + 4, angle: Math.PI * 0.1, spacing: 0.3, lw: 0.12, color: '#3a2c1c', alpha: A });
    ctx.save(); ctx.strokeStyle = '#3a2c1c'; ctx.lineCap = 'butt';
    for (let k = 0; k <= 22; k++) { const t = endT * Math.pow(k / 22, 0.85); for (const p of [pl, pr]) { const a = lerp(p, t), len = 4.5 * (1 - t) + 0.5; ctx.globalAlpha = A * 0.85; ctx.lineWidth = 0.05 + 0.22 * (1 - t); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(a[0], a[1] + len); ctx.stroke();
      // broken reflection of the piling
      ctx.globalAlpha = A * 0.3; ctx.lineWidth *= 0.7; for (let q = 0; q < 4; q++) { const y0 = a[1] + len + 0.4 + q * len * 0.45; ctx.beginPath(); ctx.moveTo(a[0], y0); ctx.lineTo(a[0] + 0.15 * Math.sin(q * 2 + k), y0 + len * 0.25); ctx.stroke(); } } }
    ctx.restore();
    reeds(ctx, r, W * 0.8, W, H - 26, H, 420, A);
    pine(ctx, r, 9, H + 3, 98, { alpha: 0.95 }); pine(ctx, r, 24, H + 6, 62, { alpha: 0.9 });
    caption(ctx, 'TORONTO · ONTARIO', 6, 8.4, '#23306e');
  } else if (kind === 'forest') {
    // autumn lake valley: three ridges receding into haze, a canoe, maples and
    // tall pines framing both outer edges
    const hz = H * 0.6;
    wash(0, hz, F.skyTop, F.skyLow, 0.65); wash(hz, H, F.water, F.waterLow, 0.49);
    skyLayer(ctx, W, hz - 18, '#5f86b0', '#d9955a', A * 0.85, nz);
    for (let k = 0; k < 5; k++) cumulus(ctx, r, r() * W, (hz - 18) * (0.2 + r() * 0.5), 14 + r() * 20, 4 + r() * 5, '#6a7aa0', paper, A * 0.7);
    ridge(ctx, nz, W, hz - 6, 26, 0.022, seed * 0.9, '#8a8fb0', '#f3ece2', A * 0.5, 0.6);
    ridge(ctx, nz, W, hz - 1, 18, 0.035, seed * 1.7, '#9a6a4a', '#f2e4d2', A * 0.7, 0.48);
    const near = ridge(ctx, nz, W, hz + 1, 11, 0.05, seed * 2.3, '#6a3f2a', '#efd9c2', A * 0.9, 0.38);
    // autumn colour flecks on the near ridge
    // the hillside in autumn: hundreds of small round crowns, maples among dark evergreens
    ctx.save(); for (let k = 0; k < 700; k++) { const x = r() * W, yTop = heightAt(near, x, hz + 1); const y = hz + 1 - r() * yTop * 0.95, rr = 0.35 + r() * 0.55; const c = ['#c8301e', '#e0602a', '#e8a032', '#a8201a', '#2f4a32'][k % 5];
      ctx.globalAlpha = 0.9; ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x, y, rr, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#4a1a10'; ctx.lineWidth = 0.07; ctx.globalAlpha = 0.6; ctx.beginPath(); ctx.arc(x, y, rr, 0.2, Math.PI - 0.2); ctx.stroke(); } ctx.restore();
    perspWater(ctx, nz, W, hz + 1.2, H, '#1f4f6a', '#9ab8c8', A, (x) => heightAt(near, x, hz + 1) * 0.6);
    // canoe
    ctx.save(); ctx.translate(W * 0.42, hz + 12); ctx.fillStyle = '#7a3a22'; ctx.globalAlpha = 0.9;
    ctx.beginPath(); ctx.moveTo(-7, 0); ctx.quadraticCurveTo(0, 1.6, 7, 0); ctx.quadraticCurveTo(0, 0.7, -7, 0); ctx.fill();
    ctx.strokeStyle = '#2a1a10'; ctx.lineWidth = 0.14; ctx.beginPath(); ctx.moveTo(-2, 0.2); ctx.lineTo(-2.4, -2.6); ctx.moveTo(2.5, 0.2); ctx.lineTo(2.2, -2.2); ctx.moveTo(-3.4, -1.2); ctx.lineTo(-0.6, 1.6); ctx.stroke(); ctx.restore();
    // a common loon on the lake
    { const lx = W * 0.64, ly = hz + 18, s = 1.4; ctx.save(); ctx.translate(lx, ly); ctx.scale(s, s);
      ctx.fillStyle = '#16181c'; ctx.beginPath(); ctx.ellipse(0, 0, 4, 1.1, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.moveTo(2.6, -0.4); ctx.quadraticCurveTo(3.4, -2.6, 4.4, -2.4); ctx.lineTo(5.9, -2.2); ctx.lineTo(4.4, -1.9); ctx.quadraticCurveTo(3.8, -1.2, 3.6, -0.2); ctx.fill();
      ctx.fillStyle = '#f4f2ea'; for (let q = 0; q < 14; q++) ctx.fillRect(-3 + (q % 7) * 0.7, -0.5 + Math.floor(q / 7) * 0.45, 0.22, 0.18);
      ctx.strokeStyle = '#16181c'; ctx.lineWidth = 0.1; for (let q = 0; q < 4; q++) { ctx.globalAlpha = 0.6 - q * 0.12; ctx.beginPath(); ctx.moveTo(-4.5 - q * 0.8, 1.4 + q * 0.6); ctx.lineTo(4.5 + q * 0.8, 1.4 + q * 0.6); ctx.stroke(); }
      ctx.restore(); }
    reeds(ctx, r, 0, W * 0.25, H - 20, H, 300, A);
    // two engraved maples in full autumn colour, in the open
    maple(ctx, r, W * 0.33, H + 1, 10.5);
    maple(ctx, r, W * 0.61, H + 2, 12.5, ['#8a2a10', '#d0581c', '#f4c070', '#6a2008']);
    for (const [x, h] of [[7, 104], [19, 72], [W - 8, 110], [W - 22, 80], [W - 33, 58]]) pine(ctx, r, x, H + 4, h, { alpha: 0.95 });
    caption(ctx, 'ALGONQUIN PARK · ONTARIO', 6, 8.4, '#5a2a1a');
  } else if (kind === 'niagara') {
    // Niagara Falls from the Canadian side: the Horseshoe Falls curving across
    // the spread, the green water at the lip, mist off the plunge pool with a
    // rainbow, the Skylon Tower on the bank, a tour boat in the gorge
    const hz = H * 0.5; // the falls drop through the lower half of the page, below the printed entries
    wash(0, hz, '#8fbde6', '#eef2f2', 0.55);
    skyLayer(ctx, W, hz, '#2f5fa0', '#b8cfe0', A * 0.8, nz);
    for (let k = 0; k < 4; k++) cumulus(ctx, r, W * (0.15 + 0.22 * k + 0.05 * r()), hz * (0.25 + r() * 0.4), 14 + r() * 14, 3 + r() * 3, '#4a6aa0', paper, A * 0.75);
    ridge(ctx, nz, W, hz + 1.5, 3.2, 0.09, seed * 1.7, '#2f4a32', '#c9d8c0', A * 0.9, 0.4, Math.PI * 0.35);
    // the Skylon Tower: a slim concrete shaft, yellow elevators, the round top house
    { const sx = W * 0.2, base = hz + 1.5, top = hz - 30;
      const shaft = () => { ctx.beginPath(); ctx.rect(sx - 0.9, top + 3, 1.8, base - top - 3); };
      ctx.save(); shaft(); ctx.fillStyle = '#e4e2dc'; ctx.fill(); ctx.restore();
      strokeHatch(ctx, shaft, { x0: sx - 1, y0: top, w: 2, h: base - top, angle: Math.PI / 2, spacing: 0.35, lw: 0.2, color: '#3a3a44', alpha: A, lwAt: (x) => (x > sx ? 1.4 : 0.5) });
      ctx.save(); ctx.fillStyle = '#e0b020'; ctx.fillRect(sx + 0.9, top + 9, 0.7, 1.4); ctx.fillRect(sx - 1.6, top + 16, 0.7, 1.4); ctx.restore();
      const pod = () => { ctx.beginPath(); ctx.ellipse(sx, top + 2, 4.2, 1.7, 0, 0, Math.PI * 2); };
      ctx.save(); pod(); ctx.fillStyle = '#d8d6d0'; ctx.fill(); ctx.restore();
      strokeHatch(ctx, pod, { x0: sx - 4.5, y0: top, w: 9, h: 4, angle: 0, spacing: 0.32, lw: 0.3, color: '#2a2a34', alpha: A, lwAt: (x, y) => 0.4 + 1.2 * Math.max(0, (y - top - 1) / 2.5) });
      ctx.save(); ctx.strokeStyle = '#22222a'; ctx.lineWidth = 0.12; pod(); ctx.stroke(); ctx.beginPath(); ctx.moveTo(sx, top + 0.3); ctx.lineTo(sx, top - 4); ctx.stroke(); ctx.restore(); }
    // the upper river runs to the crest; the crest bows upstream in the middle
    const crest = (x) => hz + 9.5 - 5.5 * Math.exp(-Math.pow((x - W * 0.64) / (W * 0.16), 2)) + 0.6 * nz.n2(x / 4, 3);
    const fallH = (x) => 21 + 3 * Math.exp(-Math.pow((x - W * 0.64) / (W * 0.16), 2));
    const x0f = W * 0.3, x1f = W;
    toneLines(ctx, { x0: x0f, x1: x1f, y0: hz + 2, y1: hz + 9, spacing: 0.45, minW: 0.03, maxW: 0.2, color: '#2f6a6a', alpha: A * 0.9, tone: (x, y) => (y < crest(x) ? 0.5 + 0.3 * nz.n2(x / 5, y) : 0) });
    // the falling curtain: paper, then streaks of white and green water
    const curtain = () => { ctx.beginPath(); ctx.moveTo(x0f, crest(x0f)); for (let x = x0f; x <= x1f + 0.1; x += 1) ctx.lineTo(x, crest(x)); for (let x = x1f; x >= x0f - 0.1; x -= 1) ctx.lineTo(x, crest(x) + fallH(x)); ctx.closePath(); };
    ctx.save(); curtain(); ctx.fillStyle = '#eef6f2'; ctx.fill(); ctx.clip(); ctx.lineCap = 'round';
    for (let x = x0f; x <= x1f; x += 0.3) { const y0 = crest(x), h = fallH(x);
      for (let q = 0; q < 3; q++) { const a = y0 + r() * h * 0.4, b = a + h * (0.25 + r() * 0.6);
        ctx.strokeStyle = r() < 0.55 ? '#5a9a8a' : '#9fcac0'; ctx.globalAlpha = 0.5 + 0.4 * r(); ctx.lineWidth = 0.08 + r() * 0.18;
        ctx.beginPath(); ctx.moveTo(x, a); ctx.lineTo(x + (r() - 0.5) * 0.3, b); ctx.stroke(); } }
    ctx.restore();
    // the green lip: smooth water just going over
    ctx.save(); ctx.beginPath(); for (let x = x0f; x <= x1f; x += 1) ctx.lineTo(x, crest(x)); for (let x = x1f; x >= x0f; x -= 1) ctx.lineTo(x, crest(x) + 2.4); ctx.closePath(); ctx.fillStyle = '#5aa88a'; ctx.globalAlpha = 0.75; ctx.fill(); ctx.restore();
    ctx.save(); ctx.strokeStyle = '#1f4a40'; ctx.lineWidth = 0.14; ctx.beginPath(); for (let x = x0f; x <= x1f; x += 1) ctx.lineTo(x, crest(x)); ctx.stroke(); ctx.restore();
    // the gorge below, dark water to the foot of the page
    const base = (x) => crest(x) + fallH(x);
    wash(base(W * 0.64) - 1, H, '#4f9a8a', '#1f5a52', 0.5);
    perspWater(ctx, nz, W, base(W * 0.64) - 1, H, '#0f3a3a', '#3f7a72', A);
    // mist rising off the plunge pool, a rainbow through it
    { ctx.save();
      const puff = (mx, my, mr, a) => { const g2 = ctx.createRadialGradient(mx, my, 0, mx, my, mr); g2.addColorStop(0, `rgba(252,254,255,${a})`); g2.addColorStop(0.55, `rgba(246,250,252,${a * 0.55})`); g2.addColorStop(1, 'rgba(246,250,252,0)'); ctx.fillStyle = g2; ctx.beginPath(); ctx.arc(mx, my, mr, 0, Math.PI * 2); ctx.fill(); };
      // spray boiling up off the plunge pool along the whole foot of the falls
      for (let k = 0; k < 170; k++) { const mx = x0f - 4 + r() * (x1f - x0f + 8), t = Math.pow(r(), 1.6); puff(mx, base(mx) + 3 - t * fallH(mx) * 0.95, 2.5 + r() * 5 + t * 4, 0.3 * (1 - t * 0.55)); }
      // and the tall plume that stands over the middle of the horseshoe
      for (let k = 0; k < 70; k++) { const t = r(), mx = W * 0.64 + (r() - 0.5) * (14 + 26 * t), my = base(W * 0.64) - t * (fallH(W * 0.64) + 26); puff(mx, my, 3 + r() * 5 + t * 6, 0.22 * (1 - t * 0.7)); }
      ctx.restore(); }
    ctx.save(); ctx.lineWidth = 0.7; ctx.globalAlpha = 0.32;
    ['#d84a3a', '#e8902a', '#e8d040', '#5aa84a', '#3a7ac8', '#6a4ab8'].forEach((c, q) => { ctx.strokeStyle = c; ctx.beginPath(); ctx.arc(W * 0.6, base(W * 0.6) + 36, 40 - q * 0.7, Math.PI * 1.12, Math.PI * 1.88); ctx.stroke(); });
    ctx.restore();
    // a tour boat heading into the mist
    { const bx = W * 0.42, by = H - 22, s = 1.3; ctx.save(); ctx.translate(bx, by); ctx.scale(s, s);
      ctx.fillStyle = '#f4f2ec'; ctx.strokeStyle = '#1c2230'; ctx.lineWidth = 0.12; ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(8, 0); ctx.lineTo(6.5, 2.2); ctx.lineTo(-7, 2.2); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillRect(-5, -2.4, 9, 2.4); ctx.strokeRect(-5, -2.4, 9, 2.4); ctx.fillStyle = '#c8302a'; for (let q = 0; q < 14; q++) ctx.fillRect(-4.6 + q * 0.62, -1.9 - (q % 2) * 0.25, 0.42, 1.1);
      ctx.fillStyle = '#1c2230'; ctx.fillRect(-7, 1.4, 14, 0.5); ctx.restore();
      for (let q = 0; q < 4; q++) { ctx.save(); ctx.strokeStyle = '#ffffff'; ctx.globalAlpha = 0.8 - q * 0.15; ctx.lineWidth = 0.16; ctx.beginPath(); ctx.moveTo(bx + 10 + q * 3, by + 2 + q * 0.6); ctx.lineTo(bx + 14 + q * 3.5, by + 2.6 + q * 0.6); ctx.stroke(); ctx.restore(); } }
    // the Canadian bank in the foreground: rock and spruce
    { const y0c = crest(x0f) + 3, pts = [[-1, H + 1], [-1, hz + 2], [x0f + 1, hz + 2]]; for (let y = y0c; y <= H; y += 2) pts.push([x0f + 1 - (y - y0c) * 0.42 + 3 * nz.n2(y / 9, 2), y]); pts.push([0, H + 1]);
      const bank = () => polyPath(ctx, pts);
      ctx.save(); bank(); ctx.fillStyle = '#e2d9c6'; ctx.fill(); ctx.restore();
      // the escarpment is layered dolomite and shale: horizontal beds, each a
      // pale ledge over a dark undercut, split by vertical joints, wet and dark low down
      const bed = (x, y) => { const yy = y + 2.2 * nz.n2(x / 11, y / 30) + 1.2 * nz.n2(x / 3, y / 6), th = 2.4 + 1.6 * (0.5 + nz.n2(3.3, Math.floor(yy / 3) * 0.9)), f = (yy / th) % 1, joint = Math.pow(1 - Math.min(1, Math.abs(nz.n2(x / 3.1, Math.floor(yy / th) * 1.7)) * 5), 10) * (nz.n2(x / 9, y / 7) > -0.1 ? 1 : 0.2);
        return 0.15 + 0.45 * Math.pow(f, 2.2) + 0.32 * Math.max(0, (y - hz) / (H - hz)) + 0.7 * joint + 0.14 * nz.n2(x / 1.4, y / 0.9); };
      toneHatch(ctx, bank, { x0: -1, y0: hz + 1, w: x0f + 4, h: H - hz + 1, angle: 0, spacing: 0.3, minW: 0.02, maxW: 0.26, color: '#3a3128', alpha: A, tone: bed, wave: (x, y) => 0.25 * nz.n2(x / 5, y / 2) });
      toneHatch(ctx, bank, { x0: -1, y0: hz + 1, w: x0f + 4, h: H - hz + 1, angle: Math.PI * 0.55, spacing: 0.4, minW: 0.02, maxW: 0.16, color: '#2e2620', alpha: A * 0.85, tone: (x, y) => (bed(x, y) - 0.6) * 1.8 });
      // the lip: a strip of lawn and the Niagara Parkway railing along the edge
      const lawn = () => { ctx.beginPath(); ctx.rect(-1, hz + 1.6, x0f + 2.2, 1.5); };
      ctx.save(); lawn(); ctx.fillStyle = '#9ab878'; ctx.fill(); ctx.restore();
      toneHatch(ctx, lawn, { x0: -1, y0: hz + 1.6, w: x0f + 2.2, h: 1.5, angle: Math.PI / 2, spacing: 0.26, minW: 0.02, maxW: 0.14, color: '#2e4a24', alpha: A, tone: (x, y) => 0.3 + 0.5 * (y - hz - 1.6) / 1.5 });
      ctx.save(); ctx.strokeStyle = '#1e2228'; ctx.globalAlpha = A; ctx.lineWidth = 0.1;
      for (const yy of [hz + 0.2, hz + 0.9]) { ctx.beginPath(); ctx.moveTo(W * 0.02, yy); ctx.lineTo(x0f + 0.8, yy); ctx.stroke(); }
      for (let x = W * 0.02; x < x0f + 1; x += 1.6) { ctx.beginPath(); ctx.moveTo(x, hz - 0.2); ctx.lineTo(x, hz + 1.8); ctx.stroke(); }
      ctx.lineWidth = 0.16; ctx.beginPath(); ctx.moveTo(-1, hz + 3.1); ctx.lineTo(x0f + 1.2, hz + 3.1); ctx.stroke(); ctx.restore(); }
    for (const [x, h] of [[8, 96], [21, 64]]) pine(ctx, r, x, H + 4, h, { alpha: 0.95 });
    caption(ctx, 'NIAGARA FALLS \u00b7 ONTARIO', 6, 8.4, '#23306e');
  } else if (kind === 'quebec') {
    // Old Québec from the river: the Château Frontenac on Cap Diamant, the
    // Dufferin Terrace and its kiosks, the funicular down the cliff, the stone
    // houses of the lower town along the quay, a ferry crossing to Lévis
    const hz = H * 0.5, ry = H * 0.8, c = W * 0.42, qy = ry - 1.7, tEnd = W * 0.76;
    wash(0, hz, '#9cc0e6', '#f2ece0', 0.55); wash(ry, H, '#5a8ab0', '#2a5a80', 0.45);
    skyLayer(ctx, W, hz, '#2f5a9a', '#d8b88a', A * 0.8, nz);
    for (let k = 0; k < 4; k++) cumulus(ctx, r, W * (0.08 + 0.25 * k + 0.05 * r()), hz * (0.2 + r() * 0.3), 14 + r() * 14, 3 + r() * 3, '#4a6aa0', paper, A * 0.75);
    // the cliff top: level under the château and the terrace, climbing toward
    // the Citadel on the left, dropping to the lower town on the right
    const top = (x) => (x < tEnd ? hz - 4.5 * Math.pow(Math.max(0, (W * 0.14 - x) / (W * 0.14)), 1.3) : hz + Math.min(1, (x - tEnd) / (W * 0.06)) * 13) + 0.45 * nz.n2(x / 5, 9);
    const ch = qy - hz;
    { const pts = [[-1, qy + 0.5]]; for (let x = -1; x <= W + 1; x += 0.8) pts.push([x, top(x)]); pts.push([W + 1, qy + 0.5]);
      const cliff = () => polyPath(ctx, pts);
      ctx.save(); cliff(); ctx.fillStyle = '#ece3d0'; ctx.fill(); ctx.restore();
      // slate rock: strata lines that swell into shadow, broken by lit
      // shelves and narrow dark clefts, darker toward the foot of the cliff
      const rock = (x, y) => {
        const d = Math.max(0, Math.min(1, (y - hz) / ch)), warp = nz.n2(y / 9, x / 30) * 3;
        const cleft = Math.pow(1 - Math.min(1, Math.abs(nz.n2((x + warp) / 2.8, y / 11)) * 3), 9);
        const shelf = Math.max(0, nz.fbm(x / 11 + 4, y / 3.2, 3)) * 2.2;
        return 0.3 + 0.3 * d + 0.6 * cleft - 0.5 * shelf + 0.16 * nz.n2(x / 1.6, y / 1.1) + 0.12 * nz.n2(x / 6, y / 4);
      };
      toneHatch(ctx, cliff, { x0: -1, y0: hz - 6, w: W + 2, h: ch + 7, angle: Math.PI * 0.035, spacing: 0.3, minW: 0.02, maxW: 0.25, tone: rock, color: '#3a3128', alpha: A, wave: (x, y) => 0.45 * nz.n2(x / 7, y / 2.4) });
      toneHatch(ctx, cliff, { x0: -1, y0: hz - 6, w: W + 2, h: ch + 7, angle: Math.PI * 0.6, spacing: 0.42, minW: 0.02, maxW: 0.17, tone: (x, y) => (rock(x, y) - 0.5) * 1.9, color: '#2e2620', alpha: A * 0.85 }); }
    // the terrace's stone retaining wall along the cliff edge
    { const x0 = c - 36, x1 = tEnd, wy = hz, wh = 2.2, p = () => { ctx.beginPath(); ctx.rect(x0, wy, x1 - x0, wh); };
      ctx.save(); p(); ctx.fillStyle = '#e8dfcc'; ctx.fill(); ctx.restore();
      toneHatch(ctx, p, { x0, y0: wy, w: x1 - x0, h: wh, angle: Math.PI / 2, spacing: 0.32, minW: 0.02, maxW: 0.14, color: '#4a4036', alpha: A, tone: (x, y) => 0.3 + 0.5 * (y - wy) / wh + 0.2 * nz.n2(x / 2, 3) });
      ctx.save(); ctx.strokeStyle = '#3a3028'; ctx.globalAlpha = A; ctx.lineWidth = 0.09; for (let yy = wy + 0.7; yy < wy + wh; yy += 0.7) { ctx.beginPath(); ctx.moveTo(x0, yy); ctx.lineTo(x1, yy); ctx.stroke(); }
      ctx.lineWidth = 0.15; ctx.beginPath(); ctx.moveTo(x0, wy + wh); ctx.lineTo(x1, wy + wh); ctx.stroke(); ctx.restore(); }
    // trees on the cliff: clumps of rounded crowns lit from the upper left,
    // hatched darker underneath with a dark rim, a few in autumn colour
    const crown = (mx, my, mr, col) => {
      const lump = () => { ctx.beginPath(); for (let a = 0; a <= 22; a++) { const t = a / 22 * Math.PI * 2, q = mr * (1 + 0.13 * Math.sin(t * 6 + mx * 3.1) + 0.06 * Math.sin(t * 11 + my)); const px = mx + Math.cos(t) * q, py = my + Math.sin(t) * q * 0.82; a ? ctx.lineTo(px, py) : ctx.moveTo(px, py); } ctx.closePath(); };
      ctx.save(); lump(); ctx.fillStyle = col[0]; ctx.globalAlpha = 1; ctx.fill(); ctx.restore();
      toneHatch(ctx, lump, { x0: mx - mr * 1.2, y0: my - mr, w: mr * 2.4, h: mr * 2, angle: Math.PI * 0.22, spacing: 0.27, minW: 0.02, maxW: 0.21, color: col[1], alpha: A, tone: (x, y) => 0.05 + Math.max(0, Math.min(1, ((y - my) * 0.85 + (x - mx) * 0.4) / mr + 0.4)) });
      ctx.save(); ctx.strokeStyle = col[1]; ctx.globalAlpha = A; ctx.lineWidth = Math.min(0.2, mr * 0.11); ctx.beginPath(); ctx.ellipse(mx, my, mr * 1.02, mr * 0.84, 0, 0.1, Math.PI - 0.1); ctx.stroke();
      ctx.strokeStyle = col[2]; ctx.lineWidth = 0.1; ctx.globalAlpha = A * 0.9; for (let q = 0; q < 5; q++) { const t = Math.PI * (1.15 + 0.45 * q / 4), px = mx + Math.cos(t) * mr * 0.7, py = my + Math.sin(t) * mr * 0.55; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + 0.45, py - 0.22); ctx.stroke(); } ctx.restore(); };
    const GREEN = [['#cad9b6', '#22402a', '#f0f4e4'], ['#bccfa6', '#1e3a24', '#e8f0d8'], ['#d4dfc0', '#2a4630', '#f4f6ea']], FALL = [['#ecc898', '#6a2a12', '#f8e6c8'], ['#e6b48a', '#5a2210', '#f6dcc0']];
    { const clumps = [];
      for (let k = 0; k < 52; k++) { const x = -2 + r() * (tEnd + 4), y = top(x) + 3.5 + Math.pow(r(), 0.6) * (ch - 8); clumps.push([x, y]); }
      clumps.sort((p1, p2) => p1[1] - p2[1]);
      for (const [x, y] of clumps) { const n = 3 + Math.floor(r() * 5), ms = [];
        for (let q = 0; q < n; q++) ms.push([x + (r() - 0.5) * 6, y + (r() - 0.5) * 2.6, 0.9 + r() * 1.1]);
        ms.sort((m1, m2) => m1[1] - m2[1]);
        for (const [mx, my, mr] of ms) crown(mx, my, mr, r() < 0.16 ? FALL[Math.floor(r() * 2)] : GREEN[Math.floor(r() * 3)]); } }
    // the château: brick wings, round turrets, the central tower, steep copper roofs
    const wall = (x0, y0, w, h, shade) => { const p = () => { ctx.beginPath(); ctx.rect(x0, y0, w, h); };
      ctx.save(); p(); ctx.fillStyle = shade ? '#c08c6c' : '#e0b294'; ctx.fill(); ctx.restore();
      // brick coursing: horizontal tone lines, heavier in the shade and under the eaves
      toneHatch(ctx, p, { x0, y0, w, h, angle: 0, spacing: 0.34, minW: 0.02, maxW: 0.2, color: '#5a2a1a', alpha: A,
        tone: (x, y) => (shade ? 0.6 : 0.22) + 0.55 * Math.exp(-(y - y0) / 1.4) + 0.12 * nz.n2(x / 1.3, y / 0.9) + (shade ? 0 : 0.25 * Math.max(0, (x - (x0 + w * 0.7)) / (w * 0.3))) });
      ctx.save(); ctx.fillStyle = '#26283a'; for (let wy = y0 + 1.4; wy < y0 + h - 1; wy += 2.1) for (let wx = x0 + 0.7; wx < x0 + w - 0.8; wx += 1.6) ctx.fillRect(wx, wy, 0.55, 1.0);
      ctx.fillStyle = shade ? '#d8a888' : '#f4dcc8'; for (let wy = y0 + 1.4; wy < y0 + h - 1; wy += 2.1) for (let wx = x0 + 0.7; wx < x0 + w - 0.8; wx += 1.6) ctx.fillRect(wx - 0.08, wy + 1.0, 0.71, 0.14);
      ctx.restore();
      ctx.save(); ctx.strokeStyle = '#3a1e12'; ctx.lineWidth = 0.12; p(); ctx.stroke(); ctx.restore(); };
    const roof = (pts) => { const p = () => polyPath(ctx, pts), xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
      const rx0 = Math.min(...xs), rx1 = Math.max(...xs), ry0 = Math.min(...ys), ry1 = Math.max(...ys);
      ctx.save(); p(); ctx.fillStyle = '#84b8a0'; ctx.fill(); ctx.restore();
      // verdigris copper: standing seams, darker toward the shaded right side and the eaves
      toneHatch(ctx, p, { x0: rx0 - 0.5, y0: ry0 - 0.5, w: rx1 - rx0 + 1, h: ry1 - ry0 + 1, angle: Math.PI / 2, spacing: 0.4, minW: 0.03, maxW: 0.22, color: '#1f4a3a', alpha: A,
        tone: (x, y) => 0.25 + 0.5 * Math.max(0, (x - (rx0 + rx1) / 2) / Math.max(1, rx1 - rx0)) * 2 + 0.25 * (y - ry0) / Math.max(1, ry1 - ry0) });
      ctx.save(); ctx.strokeStyle = '#173a2e'; ctx.lineWidth = 0.13; p(); ctx.stroke(); ctx.restore(); };
    for (const [x0, w] of [[c - 30, 21], [c + 9, 21]]) { wall(x0, hz - 13, w, 13, x0 > c); roof([[x0 - 0.4, hz - 13], [x0 + 2.2, hz - 19], [x0 + w - 2.2, hz - 19], [x0 + w + 0.4, hz - 13]]);
      for (let d = x0 + 3; d < x0 + w - 3; d += 4.5) roof([[d, hz - 15], [d + 1.2, hz - 17.8], [d + 2.4, hz - 15]]); }
    for (const tx of [c - 33, c + 29.5]) { wall(tx, hz - 17, 4.2, 17, tx > c); roof([[tx - 0.5, hz - 17], [tx + 2.1, hz - 25], [tx + 4.7, hz - 17]]); }
    wall(c - 6, hz - 30, 12, 30, false); wall(c + 1.5, hz - 30, 4.5, 30, true);
    roof([[c - 6.6, hz - 30], [c - 3.5, hz - 37], [c, hz - 45], [c + 3.5, hz - 37], [c + 6.6, hz - 30]]);
    for (const tx of [c - 7.4, c + 5.8]) { wall(tx, hz - 34, 1.6, 6, tx > c); roof([[tx - 0.3, hz - 34], [tx + 0.8, hz - 38.5], [tx + 1.9, hz - 34]]); }
    ctx.save(); ctx.strokeStyle = '#173a2e'; ctx.lineWidth = 0.14; ctx.beginPath(); ctx.moveTo(c, hz - 45); ctx.lineTo(c, hz - 48); ctx.stroke(); ctx.restore();
    // the Dufferin Terrace: boardwalk, railing and its little green kiosks
    ctx.save(); ctx.strokeStyle = '#3a2e22'; ctx.lineWidth = 0.14; ctx.beginPath(); ctx.moveTo(c + 34, hz - 0.3); ctx.lineTo(tEnd, hz - 0.3); ctx.stroke();
    ctx.lineWidth = 0.07; for (let x = c + 34; x < tEnd; x += 0.6) { ctx.beginPath(); ctx.moveTo(x, hz - 0.3); ctx.lineTo(x, hz - 1.1); ctx.stroke(); } ctx.restore();
    for (let x = c + 37; x < W * 0.74; x += 7) { wall(x, hz - 3.4, 2.2, 3.1, false); roof([[x - 0.6, hz - 3.4], [x + 1.1, hz - 5.6], [x + 2.8, hz - 3.4]]); }
    // the funicular: a glass car on a steep track from the terrace down to the lower town
    { const ax = c + 35.5, ay = hz + 2.2, bx = c + 43, by = qy - 6.5, L = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / L, uy = (by - ay) / L, nx = -uy, ny = ux;
      const band = () => polyPath(ctx, [[ax + nx * 1.1, ay + ny * 1.1], [bx + nx * 1.1, by + ny * 1.1], [bx - nx * 1.1, by - ny * 1.1], [ax - nx * 1.1, ay - ny * 1.1]]);
      ctx.save(); band(); ctx.fillStyle = '#ece4d2'; ctx.fill(); ctx.restore();
      ctx.save(); ctx.strokeStyle = '#2a2420'; ctx.globalAlpha = A; ctx.lineWidth = 0.13;
      for (const o of [-1.1, -0.45, 0.45, 1.1]) { ctx.beginPath(); ctx.moveTo(ax + nx * o, ay + ny * o); ctx.lineTo(bx + nx * o, by + ny * o); ctx.stroke(); }
      ctx.lineWidth = 0.07; for (let t = 0.3; t < L; t += 0.55) { ctx.beginPath(); ctx.moveTo(ax + ux * t - nx * 1.1, ay + uy * t - ny * 1.1); ctx.lineTo(ax + ux * t + nx * 1.1, ay + uy * t + ny * 1.1); ctx.stroke(); }
      const t0 = L * 0.38, cxp = ax + ux * t0, cyp = ay + uy * t0;
      ctx.translate(cxp, cyp); ctx.rotate(Math.atan2(uy, ux) - Math.PI / 2);
      ctx.fillStyle = '#d4e2ea'; ctx.strokeStyle = '#1c2230'; ctx.lineWidth = 0.12;
      ctx.beginPath(); ctx.rect(-1.4, -1.9, 2.8, 3.8); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#1c2230'; ctx.fillRect(-1.4, -1.9, 2.8, 0.45); for (let q = 0; q < 3; q++) ctx.fillRect(-1.4, -0.9 + q * 1.15, 2.8, 0.1);
      ctx.restore(); }
    // the lower town: stone houses with steep tin roofs and tall chimneys
    // along the quay, and the little church of Notre-Dame-des-Victoires
    { const ST = ['#efe6d4', '#e4d8c2', '#f2ecdf', '#dcd0bc'], RF = ['#a2aab2', '#8e979f', '#b0443a', '#5f8a6e', '#a2aab2'];
      const house = (x, w, h, k) => { const y0 = qy - h, p = () => { ctx.beginPath(); ctx.rect(x, y0, w, h); };
        ctx.save(); p(); ctx.fillStyle = ST[k % 4]; ctx.fill(); ctx.restore();
        toneHatch(ctx, p, { x0: x, y0, w, h, angle: Math.PI / 2, spacing: 0.36, minW: 0.02, maxW: 0.14, color: '#4a4238', alpha: A, tone: (xx, yy) => 0.12 + 0.35 * Math.max(0, (xx - x) / w - 0.55) * 2 + 0.25 * (yy - y0) / h });
        ctx.save(); ctx.fillStyle = '#242838'; for (let wy = y0 + 1.1; wy < qy - 1.6; wy += 1.9) for (let wx = x + 0.6; wx < x + w - 0.7; wx += 1.35) ctx.fillRect(wx, wy, 0.48, 0.85);
        ctx.fillStyle = '#3a2a22'; ctx.fillRect(x + w * 0.5 - 0.35, qy - 1.5, 0.7, 1.5);
        ctx.strokeStyle = '#2a2620'; ctx.lineWidth = 0.1; p(); ctx.stroke();
        const rh = 2.2 + w * 0.32, rc = RF[(k * 3 + 1) % 5], rp = () => polyPath(ctx, [[x - 0.35, y0], [x + 0.9, y0 - rh], [x + w - 0.9, y0 - rh], [x + w + 0.35, y0]]);
        ctx.fillStyle = rc; rp(); ctx.fill(); ctx.restore();
        toneHatch(ctx, rp, { x0: x - 0.5, y0: y0 - rh - 0.3, w: w + 1, h: rh + 0.6, angle: Math.PI / 2, spacing: 0.34, minW: 0.02, maxW: 0.16, color: '#20242c', alpha: A * 0.9, tone: (xx, yy) => 0.2 + 0.4 * (yy - (y0 - rh)) / rh });
        ctx.save(); ctx.strokeStyle = '#20242c'; ctx.lineWidth = 0.1; rp(); ctx.stroke();
        ctx.fillStyle = '#f2ecdf'; for (let dx = x + 1.3; dx < x + w - 1.6; dx += 2.2) { ctx.beginPath(); ctx.rect(dx, y0 - rh * 0.62, 0.8, 0.9); ctx.fill(); ctx.stroke(); }
        ctx.fillStyle = ST[(k + 2) % 4]; for (const cxh of [x + 0.2, x + w - 1.1]) { ctx.beginPath(); ctx.rect(cxh, y0 - rh - 1.3, 0.9, rh + 1.3); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#3a3a40'; ctx.fillRect(cxh - 0.1, y0 - rh - 1.5, 1.1, 0.25); ctx.fillStyle = ST[(k + 2) % 4]; }
        ctx.restore(); };
      let k = 0, church = false;
      for (let x = -1.5; x < W * 0.8; k++) {
        if (!church && x > W * 0.5) { church = true; // the church: a gabled stone front with a small belfry
          const cw = 6.5, cy0 = qy - 8.5, cp = () => polyPath(ctx, [[x, qy], [x, cy0], [x + cw / 2, cy0 - 3], [x + cw, cy0], [x + cw, qy]]);
          ctx.save(); cp(); ctx.fillStyle = '#efe7d6'; ctx.fill(); ctx.restore();
          toneHatch(ctx, cp, { x0: x, y0: cy0 - 3, w: cw, h: qy - cy0 + 3, angle: Math.PI / 2, spacing: 0.36, minW: 0.02, maxW: 0.12, color: '#4a4238', alpha: A, tone: (xx) => 0.15 + 0.3 * Math.max(0, (xx - x) / cw - 0.5) * 2 });
          ctx.save(); ctx.strokeStyle = '#2a2620'; ctx.lineWidth = 0.11; cp(); ctx.stroke();
          ctx.fillStyle = '#242838'; ctx.beginPath(); ctx.moveTo(x + cw / 2 - 0.9, qy); ctx.lineTo(x + cw / 2 - 0.9, qy - 2.6); ctx.arc(x + cw / 2, qy - 2.6, 0.9, Math.PI, 0); ctx.lineTo(x + cw / 2 + 0.9, qy); ctx.fill();
          ctx.beginPath(); ctx.arc(x + cw / 2, cy0 + 0.6, 0.6, 0, Math.PI * 2); ctx.fill();
          const bx = x + cw / 2, by = cy0 - 3; ctx.fillStyle = '#efe7d6'; ctx.beginPath(); ctx.rect(bx - 0.7, by - 2.2, 1.4, 2.2); ctx.fill(); ctx.stroke();
          ctx.fillStyle = '#a2aab2'; ctx.beginPath(); ctx.moveTo(bx - 0.9, by - 2.2); ctx.lineTo(bx, by - 5.6); ctx.lineTo(bx + 0.9, by - 2.2); ctx.closePath(); ctx.fill(); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(bx, by - 5.6); ctx.lineTo(bx, by - 6.6); ctx.moveTo(bx - 0.35, by - 6.2); ctx.lineTo(bx + 0.35, by - 6.2); ctx.stroke(); ctx.restore();
          x += cw + 0.4; continue; }
        const w = 3.4 + r() * 3.8, h = 4.2 + r() * 3.6; house(x, w, h, k); x += w + (r() < 0.25 ? 0.9 : 0.15); } }
    // the right page: houses stepping up the Côte de la Montagne, a spire above
    for (let x = W * 0.8; x < W; ) { const w = 3 + r() * 3.5, h = 4 + r() * 4, y0 = top(x) + 0.5; const p = () => { ctx.beginPath(); ctx.rect(x, y0 - h, w, h); };
      ctx.save(); p(); ctx.fillStyle = '#e2dccf'; ctx.fill(); ctx.restore();
      toneHatch(ctx, p, { x0: x, y0: y0 - h, w, h, angle: Math.PI / 2, spacing: 0.36, minW: 0.02, maxW: 0.14, color: '#4a4640', alpha: A, tone: (xx, yy) => 0.15 + 0.4 * Math.max(0, (xx - x) / w - 0.55) * 2 + 0.2 * (yy - (y0 - h)) / h });
      const rp = () => polyPath(ctx, [[x - 0.3, y0 - h], [x + w / 2, y0 - h - 2.6], [x + w + 0.3, y0 - h]]); ctx.save(); rp(); ctx.fillStyle = '#b8bcc4'; ctx.fill(); ctx.strokeStyle = '#3a3e48'; ctx.lineWidth = 0.1; ctx.stroke();
      ctx.fillStyle = '#242838'; for (let wx = x + 0.7; wx < x + w - 0.7; wx += 1.4) ctx.fillRect(wx, y0 - h + 1.2, 0.48, 0.85); ctx.restore();
      x += w + 0.5; }
    { const sx = W * 0.88, sy = top(sx) - 7; ctx.save(); ctx.strokeStyle = '#2a2a34'; ctx.lineWidth = 0.14; ctx.fillStyle = '#c9ccd4'; ctx.beginPath(); ctx.moveTo(sx - 1.2, sy); ctx.lineTo(sx, sy - 8); ctx.lineTo(sx + 1.2, sy); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore(); }
    // the quay wall: dressed stone courses at the water's edge
    { const p = () => { ctx.beginPath(); ctx.rect(-1, qy, W + 2, ry - qy + 0.3); };
      ctx.save(); p(); ctx.fillStyle = '#d8cfbe'; ctx.fill(); ctx.restore();
      toneHatch(ctx, p, { x0: -1, y0: qy, w: W + 2, h: ry - qy + 0.3, angle: 0, spacing: 0.28, minW: 0.02, maxW: 0.2, color: '#3a3228', alpha: A, tone: (x, y) => 0.3 + 0.5 * (y - qy) / (ry - qy) + 0.15 * nz.n2(x / 1.5, y) });
      ctx.save(); ctx.strokeStyle = '#2a2420'; ctx.lineWidth = 0.14; ctx.beginPath(); ctx.moveTo(-1, qy); ctx.lineTo(W + 1, qy); ctx.stroke();
      ctx.lineWidth = 0.07; for (let x = 0; x < W; x += 2.4) { ctx.beginPath(); ctx.moveTo(x + (Math.floor(x / 2.4) % 2) * 1.2, qy + 0.2); ctx.lineTo(x + (Math.floor(x / 2.4) % 2) * 1.2, ry); ctx.stroke(); } ctx.restore(); }
    // the St. Lawrence, the town broken up in its reflection, and the ferry to Lévis
    perspWater(ctx, nz, W, ry + 0.4, H, '#163e66', '#5a8ab0', A, (x) => (x < W * 0.8 ? 7 : 4));
    { const fx = W * 0.66, fy = ry + 9; ctx.save(); ctx.fillStyle = '#f4f2ec'; ctx.strokeStyle = '#1c2230'; ctx.lineWidth = 0.12;
      ctx.beginPath(); ctx.moveTo(fx - 9, fy); ctx.lineTo(fx + 9, fy); ctx.lineTo(fx + 7.5, fy + 2.4); ctx.lineTo(fx - 8, fy + 2.4); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillRect(fx - 5, fy - 2.6, 9, 2.6); ctx.strokeRect(fx - 5, fy - 2.6, 9, 2.6); ctx.fillStyle = '#1f4a8a'; ctx.fillRect(fx - 8.6, fy + 1.1, 17, 0.6); ctx.fillStyle = '#1c2230'; for (let q = 0; q < 9; q++) ctx.fillRect(fx - 4.4 + q, fy - 2, 0.5, 0.8);
      ctx.fillStyle = '#c03a2a'; ctx.fillRect(fx + 1.6, fy - 4.2, 1.2, 1.6); ctx.strokeRect(fx + 1.6, fy - 4.2, 1.2, 1.6); ctx.restore();
      // its wake and a darker shadow on the water under the hull
      ctx.save(); ctx.strokeStyle = '#f4f6f4'; ctx.globalAlpha = 0.85; ctx.lineCap = 'round'; for (let q = 0; q < 6; q++) { ctx.lineWidth = 0.22 - q * 0.025; ctx.beginPath(); ctx.moveTo(fx - 9 - q * 2.2, fy + 2.1 + q * 0.12); ctx.lineTo(fx - 10.6 - q * 2.2, fy + 2.2 + q * 0.12); ctx.stroke(); } ctx.restore(); }
    caption(ctx, 'VIEUX-QUÉBEC · QUÉBEC', 6, 8.4, '#23306e');
  } else if (kind === 'peggys') {
    // Peggy's Cove, Nova Scotia: the white lighthouse with its red lantern on
    // bare granite, the Atlantic beyond, a fishing shack and lobster traps
    const hz = H * 0.48;
    wash(0, hz, '#86aede', '#f4cfa0', 0.6); wash(hz, H, '#3a6a90', '#1f4a6a', 0.45);
    skyLayer(ctx, W, hz, '#2a4a8a', '#d0783a', A * 0.85, nz);
    for (let k = 0; k < 5; k++) cumulus(ctx, r, W * (0.06 + 0.2 * k + 0.05 * r()), hz * (0.2 + r() * 0.45), 14 + r() * 16, 3 + r() * 4, '#4a5a90', '#fbf1e4', A * 0.75);
    perspWater(ctx, nz, W, hz + 0.4, H * 0.8, '#123a5a', '#5a86b0', A);
    // granite: a field of smooth boulders across the foreground
    const rocks = [];
    for (let k = 0; k < 26; k++) rocks.push([r() * W, H * 0.66 + r() * H * 0.34, 6 + r() * 14, 3.5 + r() * 6]);
    rocks.push([W * 0.6, H * 0.69, 20, 6]); // the outcrop under the lighthouse
    rocks.sort((a, b) => a[1] - b[1]);
    for (const [bx, by, rw, rh] of rocks) boulder(ctx, r, nz, bx, by, rw, rh, '#dcd2c4', '#5a5046', A);
    // surf where the sea meets the rock
    ctx.save(); ctx.strokeStyle = '#ffffff'; ctx.lineCap = 'round'; for (let k = 0; k < 120; k++) { const x = r() * W, y = H * 0.64 + r() * 6; ctx.globalAlpha = 0.7; ctx.lineWidth = 0.14 + r() * 0.2; ctx.beginPath(); ctx.arc(x, y, 0.8 + r() * 1.6, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke(); } ctx.restore();
    // the lighthouse: tapering white octagon, gallery, red lantern room and cap
    { const lx = W * 0.6, base = H * 0.66, ht = 36, b0 = 4.8, b1 = 3.3, top = base - ht;
      const body = (side) => { ctx.beginPath(); if (side < 0) { ctx.moveTo(lx - b0, base); ctx.lineTo(lx - b1, top); ctx.lineTo(lx, top); ctx.lineTo(lx, base); } else { ctx.moveTo(lx, base); ctx.lineTo(lx, top); ctx.lineTo(lx + b1, top); ctx.lineTo(lx + b0, base); } ctx.closePath(); };
      for (const side of [-1, 1]) { ctx.save(); body(side); ctx.fillStyle = side < 0 ? '#fbfaf4' : '#e4e4e4'; ctx.fill(); ctx.restore();
        strokeHatch(ctx, () => body(side), { x0: lx - b0, y0: top, w: b0 * 2, h: ht, angle: Math.PI / 2, spacing: side < 0 ? 1.4 : 0.6, lw: side < 0 ? 0.08 : 0.26, color: '#6a6e7a', alpha: A }); }
      ctx.save(); ctx.strokeStyle = '#3a3e48'; ctx.lineWidth = 0.14; body(-1); ctx.stroke(); body(1); ctx.stroke();
      ctx.fillStyle = '#2a2e3a'; ctx.fillRect(lx - 0.9, base - 3.4, 1.8, 3.2); ctx.fillRect(lx - 0.5, top + 9, 1, 1.6); ctx.fillRect(lx - 0.5, top + 19, 1, 1.6);
      ctx.fillStyle = '#c0302a'; ctx.fillRect(lx - 4.6, top - 1, 9.2, 1.1);   // gallery
      ctx.lineWidth = 0.08; for (let x = lx - 4.4; x <= lx + 4.4; x += 0.7) { ctx.beginPath(); ctx.moveTo(x, top - 1); ctx.lineTo(x, top - 2.4); ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(lx - 4.5, top - 2.4); ctx.lineTo(lx + 4.5, top - 2.4); ctx.stroke();
      ctx.fillStyle = '#c0302a'; ctx.fillRect(lx - 2.6, top - 6.2, 5.2, 3.8);   // lantern room
      ctx.fillStyle = '#2a3448'; for (let q = 0; q < 3; q++) ctx.fillRect(lx - 2.2 + q * 1.6, top - 5.6, 1.1, 2.6);
      ctx.fillStyle = '#a8261f'; ctx.beginPath(); ctx.ellipse(lx, top - 6.2, 2.8, 1.9, 0, Math.PI, 0); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(lx, top - 8.1); ctx.lineTo(lx, top - 9.6); ctx.stroke(); ctx.restore(); }
    // a fishing shack on stilts and stacked lobster traps
    { const sx = W * 0.13, sy = H * 0.7; ctx.save(); ctx.strokeStyle = '#2a1a14'; ctx.lineWidth = 0.4; for (const px of [sx + 1, sx + 6, sx + 11]) { ctx.beginPath(); ctx.moveTo(px, sy); ctx.lineTo(px, sy + 5); ctx.stroke(); } ctx.restore();
      const wallP = () => { ctx.beginPath(); ctx.rect(sx, sy - 7, 12, 7); };
      ctx.save(); wallP(); ctx.fillStyle = '#b83228'; ctx.fill(); ctx.restore(); strokeHatch(ctx, wallP, { x0: sx, y0: sy - 7, w: 12, h: 7, angle: Math.PI / 2, spacing: 0.6, lw: 0.2, color: '#5a1410', alpha: A });
      ctx.save(); ctx.strokeStyle = '#f4f2ec'; ctx.lineWidth = 0.3; wallP(); ctx.stroke(); ctx.fillStyle = '#f4f2ec'; ctx.fillRect(sx + 4.8, sy - 5, 2.4, 2.2); ctx.restore();
      const roofP = () => polyPath(ctx, [[sx - 0.8, sy - 7], [sx + 6, sy - 11.5], [sx + 12.8, sy - 7]]); ctx.save(); roofP(); ctx.fillStyle = '#4a4a52'; ctx.fill(); ctx.restore();
      strokeHatch(ctx, roofP, { x0: sx - 1, y0: sy - 12, w: 14, h: 5.2, angle: Math.PI * 0.6, spacing: 0.45, lw: 0.24, color: '#1a1a22', alpha: A });
      ctx.save(); ctx.strokeStyle = '#3a2a1a'; ctx.lineWidth = 0.1; for (let q = 0; q < 6; q++) { const tx = sx + 14 + (q % 3) * 3.2, ty = sy + 1 - Math.floor(q / 3) * 2.2; ctx.fillStyle = '#8a6a3a'; ctx.fillRect(tx, ty - 2, 3, 2); for (let g = 0.5; g < 3; g += 0.5) { ctx.beginPath(); ctx.moveTo(tx + g, ty - 2); ctx.lineTo(tx + g, ty); ctx.stroke(); } } ctx.restore(); }
    ctx.save(); ctx.strokeStyle = '#1c2860'; ctx.lineCap = 'round'; ctx.lineWidth = 0.15;
    for (let k = 0; k < 8; k++) { const gx = r() * W, gy = hz * (0.15 + r() * 0.6), s2 = 0.8 + r() * 1.4; ctx.globalAlpha = 0.85; ctx.beginPath(); ctx.moveTo(gx - 1.4 * s2, gy - 0.3 * s2); ctx.quadraticCurveTo(gx - 0.6 * s2, gy - 0.9 * s2, gx, gy); ctx.quadraticCurveTo(gx + 0.6 * s2, gy - 0.9 * s2, gx + 1.4 * s2, gy - 0.3 * s2); ctx.stroke(); }
    ctx.restore();
    caption(ctx, "PEGGY'S COVE \u00b7 NOVA SCOTIA", 6, 5.5, '#23306e');
  } else if (kind === 'rooftops') {
    // the Rockies: ten jagged peaks over a turquoise glacial lake, spruce along
    // the shore, a red canoe (a Moraine Lake-style view, original drawing)
    const hz = H * 0.62;
    wash(0, hz, '#86b8e6', '#e6eef4', 0.6); wash(hz, H, '#3fb6c6', '#18627e', 0.55);
    skyLayer(ctx, W, hz - 24, '#2f5fa0', '#a8c4dc', A * 0.8, nz);
    for (let k = 0; k < 4; k++) cumulus(ctx, r, r() * W, (hz - 30) * (0.25 + r() * 0.4), 12 + r() * 16, 3 + r() * 4, '#4a6aa0', paper, A * 0.75);
    ridge(ctx, nz, W, hz - 12, 13, 0.035, seed * 3.1, '#8a9ab8', '#e6edf6', A * 0.5, 0.5, Math.PI * 0.3); // far range in haze
    const peaks = [];
    for (let k = 0; k < 10; k++) peaks.push([W * (0.03 + k * 0.105 + (r() - 0.5) * 0.04), hz - 18 - r() * 22, 1.1 + r() * 0.7, 1.1 + r() * 0.7]);
    const prof = (x) => { let y = hz; for (const [ax, ay, sl, sr] of peaks) y = Math.min(y, ay + (x < ax ? sl * (ax - x) : sr * (x - ax)) + 2.6 * nz.fbm(x / 4.5, ay * 0.1, 3) + 0.9 * nz.n2(x / 1.2, ay)); return y; }; // jagged ridgelines
    const ridgePts = [[-1, hz + 0.5]]; for (let x = -1; x <= W + 1; x += 0.6) ridgePts.push([x, prof(x)]); ridgePts.push([W + 1, hz + 0.5]);
    const mtn = () => polyPath(ctx, ridgePts);
    ctx.save(); mtn(); ctx.fillStyle = '#f3f5f9'; ctx.fill(); ctx.restore();
    // below a jagged snowline the rock is engraved in strata following the
    // slopes; above it the snow stays white with blue shade on each peak's far
    // side; couloirs streak down from the summits
    const snowY = (x) => prof(x) + 4.5 + 4.5 * nz.fbm(x / 5, 17, 3);
    const rock = () => { ctx.beginPath(); ctx.moveTo(-1, hz + 0.5); for (let x = -1; x <= W + 1; x += 0.5) ctx.lineTo(x, Math.max(snowY(x), prof(x))); ctx.lineTo(W + 1, hz + 0.5); ctx.closePath(); };
    ctx.save(); rock(); ctx.fillStyle = '#c4bdb2'; ctx.fill(); ctx.restore();
    const rk = (x, y) => 0.22 + 0.5 * Math.max(0, Math.min(1, (y - snowY(x)) / 22)) + 0.55 * Math.pow(1 - Math.min(1, Math.abs(nz.n2(x / 2.4, y / 9)) * 3), 8) - 0.3 * Math.max(0, nz.fbm(x / 6, y / 3, 3)) + 0.14 * nz.n2(x / 1.3, y / 1.1);
    toneHatch(ctx, rock, { x0: -1, y0: hz - 46, w: W + 2, h: 47, angle: Math.PI * 0.4, spacing: 0.32, minW: 0.02, maxW: 0.24, color: '#3e352c', alpha: A * 0.95, tone: rk, wave: (x, y) => 0.3 * nz.n2(x / 4, y / 2) });
    toneHatch(ctx, rock, { x0: -1, y0: hz - 46, w: W + 2, h: 47, angle: Math.PI * 0.64, spacing: 0.42, minW: 0.02, maxW: 0.16, color: '#4e4438', alpha: A * 0.8, tone: (x, y) => (rk(x, y) - 0.5) * 1.8 });
    for (const [ax, ay, sl] of peaks) {
      const sface = () => { ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(ax - (hz - ay) / sl, hz); ctx.lineTo(ax + 1.5, hz); ctx.closePath(); };
      ctx.save(); mtn(); ctx.clip(); toneHatch(ctx, sface, { x0: ax - (hz - ay) / sl - 1, y0: ay, w: (hz - ay) / sl + 3, h: hz - ay, angle: Math.PI * 0.64, spacing: 0.36, minW: 0.02, maxW: 0.22, color: '#33405e', alpha: A * 0.85, tone: (x, y) => 0.25 + 0.6 * Math.max(0, (y - ay) / (hz - ay)) + 0.12 * nz.n2(x / 1.5, y / 1.5) }); ctx.restore();
      ctx.save(); mtn(); ctx.clip(); ctx.strokeStyle = '#2a2420'; ctx.lineCap = 'round';
      for (let q = 0; q < 5; q++) { let px = ax + (r() - 0.5) * 5, py = ay + 1.5 + r() * 4; const len = 6 + r() * 12, dir = r() < 0.5 ? -1 : 1;
        for (let k = 0; k < 12; k++) { const nx2 = px + dir * (0.3 + r() * 0.5), ny2 = py + len / 12; ctx.globalAlpha = 0.85; ctx.lineWidth = 0.32 * (1 - k / 12) + 0.06; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(nx2, ny2); ctx.stroke(); px = nx2; py = ny2; } }
      ctx.restore();
    }
    ctx.save(); ctx.strokeStyle = '#26304c'; ctx.lineWidth = 0.14; ctx.globalAlpha = A; ctx.beginPath(); ridgePts.slice(1, -1).forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); ctx.restore();
    // spruce along the far shore
    for (let k = 0; k < 70; k++) pine(ctx, r, r() * W, hz + 1 + r() * 1.5, 3 + r() * 5, { dark: '#1f3a2c', light: '#3f6a4a', alpha: 0.95 });
    perspWater(ctx, nz, W, hz + 2, H, '#0e5266', '#5cc2cf', A, (x) => (hz - prof(x)) * 0.75);
    // a red canoe
    ctx.save(); ctx.translate(W * 0.58, hz + 13); ctx.fillStyle = '#b8281e'; ctx.globalAlpha = 0.95;
    ctx.beginPath(); ctx.moveTo(-7, 0); ctx.quadraticCurveTo(0, 1.7, 7, 0); ctx.quadraticCurveTo(0, 0.8, -7, 0); ctx.fill();
    ctx.strokeStyle = '#2a1a10'; ctx.lineWidth = 0.14; ctx.beginPath(); ctx.moveTo(-2, 0.2); ctx.lineTo(-2.3, -2.4); ctx.moveTo(2.4, 0.2); ctx.lineTo(2.1, -2.1); ctx.stroke(); ctx.restore();
    // the Rockpile at the outlet, and the canoe dock's red canoes
    for (const [bx, by, rw, rh] of [[W * 0.84, H - 16, 14, 7], [W * 0.74, H - 9, 11, 6], [W * 0.93, H - 6, 12, 6], [W * 0.8, H - 2, 15, 6], [W * 0.66, H - 1, 9, 5]]) boulder(ctx, r, nz, bx, by, rw, rh, '#cfc7bc', '#4a4238', A);
    for (const [cx2, cy2, sc] of [[W * 0.42, hz + 18, 0.8], [W * 0.5, hz + 26, 1.1]]) { ctx.save(); ctx.translate(cx2, cy2); ctx.scale(sc, sc); ctx.fillStyle = '#b8281e'; ctx.beginPath(); ctx.moveTo(-7, 0); ctx.quadraticCurveTo(0, 1.7, 7, 0); ctx.quadraticCurveTo(0, 0.8, -7, 0); ctx.fill(); ctx.restore(); }
    for (const [x, h] of [[8, 104], [21, 70], [W - 9, 100], [W - 24, 66]]) pine(ctx, r, x, H + 4, h, { alpha: 0.95 });
    caption(ctx, 'MORAINE LAKE · ALBERTA', 6, 8.4, '#23306e');
  } else {
    // winter night: aurora over snowy peaks, a frozen lake, snowy spruce
    const hz = H * 0.6;
    wash(0, hz, '#9ca6df', '#dcd8f0', 0.75); wash(hz, H, '#dfe6f7', '#f3f5fb', 0.75);
    toneLines(ctx, { x0: 0, x1: W, y0: 0.5, y1: hz, spacing: 0.5, minW: 0.03, maxW: 0.3, color: (t) => mixHex('#2a3270', '#6a74c0', t), alpha: A * 0.8, tone: (x, y) => 0.55 - 0.35 * (y / hz) + 0.1 * nz.n2(x / 20, y / 8) });
    // aurora ribbons
    ctx.save(); ctx.lineCap = 'round';
    for (let band = 0; band < 3; band++) for (let k = 0; k < 40; k++) {
      ctx.strokeStyle = ['#3fd0a0', '#5fe0c0', '#8ad0e8'][band]; ctx.globalAlpha = 0.18 + 0.2 * Math.sin(Math.PI * k / 40); ctx.lineWidth = 0.12;
      ctx.beginPath(); for (let x = 0; x <= W; x += 1) { const y = 10 + band * 9 + k * 0.28 + 6 * Math.sin(x * 0.03 + band * 2) + 2 * nz.n2(x / 15, band); if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); } ctx.stroke();
    }
    for (let k = 0; k < 120; k++) { const x = r() * W, y = r() * hz * 0.8, s = 0.2 + r() * 0.5; ctx.strokeStyle = '#ffffff'; ctx.globalAlpha = 0.8; ctx.lineWidth = 0.08; ctx.beginPath(); ctx.moveTo(x - s, y); ctx.lineTo(x + s, y); ctx.moveTo(x, y - s); ctx.lineTo(x, y + s); ctx.stroke(); }
    ctx.restore();
    ridge(ctx, nz, W, hz - 2, 30, 0.03, seed * 1.1, '#3a4290', '#eef1fa', A * 1.0, 0.4, Math.PI * 0.62);
    const near = ridge(ctx, nz, W, hz + 1, 9, 0.06, seed * 2.1, '#2e3672', '#eef1fa', A * 0.85, 0.36);
    for (let k = 0; k < 40; k++) { const x = r() * W; pine(ctx, r, x, hz + 1.5, 4 + r() * 5, { dark: '#232a5a', light: '#3a4280', alpha: 0.85, snow: true }); }
    perspWater(ctx, nz, W, hz + 1.5, H, '#6a7ac0', '#c8d0ee', A * 0.7, (x) => heightAt(near, x, hz + 1) * 0.5);
    // an inukshuk standing on the snow
    { const bx = W * 0.66, by = H - 9, s = 1.25;
      const stones = [[-4.2, -5.5, 2.6, 5.5], [1.6, -5.5, 2.6, 5.5], [-6.5, -8.2, 13, 2.7], [-2.4, -13.5, 4.8, 5.3], [-1.6, -16.6, 3.2, 3.1]];
      ctx.save(); ctx.fillStyle = 'rgba(40,50,110,0.25)'; ctx.beginPath(); ctx.ellipse(bx + 1.5, by + 0.6, 9 * s, 1.2 * s, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      for (const [x, y, w, h] of stones) {
        const rect = () => { ctx.beginPath(); ctx.rect(bx + x * s, by + y * s, w * s, h * s); };
        ctx.save(); rect(); ctx.fillStyle = '#5a6298'; ctx.fill(); ctx.restore();
        strokeHatch(ctx, rect, { x0: bx + x * s, y0: by + y * s, w: w * s, h: h * s, angle: Math.PI * 0.55, spacing: 0.3, lw: 0.22, color: '#1c2252', alpha: A });
        ctx.save(); ctx.fillStyle = '#ffffff'; ctx.globalAlpha = 0.9; ctx.fillRect(bx + x * s, by + y * s - 0.25, w * s, 0.45); ctx.strokeStyle = '#141a44'; ctx.lineWidth = 0.12; rect(); ctx.stroke(); ctx.restore();
      } }
    for (const [x, h] of [[8, 100], [21, 66], [W - 10, 96], [W - 25, 60]]) pine(ctx, r, x, H + 4, h, { dark: '#1f2652', light: '#38407a', alpha: 0.95, snow: true });
    caption(ctx, 'NORTHERN LIGHTS · NUNAVUT', 6, 8.4, '#1c2252');
  }
}


// The page facing the data page: Toronto waterfront engraved in line work.
// Colour comes from the lines themselves (sky lines run deep blue to warm,
// water lines teal to navy) over only a light wash; the skyline is hatched.
export function facingScene(ctx, W, H, seed = 52) {
  const nz = makeNoise(seed), r = rng(seed + 1), A = 1;
  const hz = H * 0.5, paper = '#f6f2e8', wb = hz + 16; // skyline, then a band of water; the lower panel is printed guilloche
  ctx.fillStyle = paper; ctx.fillRect(0, 0, W, H);
  { const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, 'rgba(90,140,205,0.3)'); g.addColorStop(hz / H - 0.02, 'rgba(240,180,110,0.3)'); g.addColorStop(hz / H + 0.02, 'rgba(50,140,168,0.26)'); g.addColorStop(wb / H, 'rgba(28,86,128,0.34)'); g.addColorStop(wb / H + 0.012, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
  // sky: flowing burin lines -- iso-lines of a smooth field (height plus a
  // cloud swell bigger than the line pitch), so lines bend, converge and part
  // around cloud masses instead of running as parallel stripes; at still size
  // they average into an even tone. Weight gives depth: deep at the zenith,
  // hair-fine and warm at the horizon.
  {
    const step = 0.34, gx = Math.ceil(W / step) + 1, gy = Math.ceil(hz / step) + 1, f = new Float32Array(gx * gy);
    for (let j = 0; j < gy; j++) for (let i = 0; i < gx; i++) { const X = i * step, Y = j * step; f[j * gx + i] = Y + 3.4 * nz.fbm(X / 24, Y / 8, 3) + 1.4 * Math.sin(X * 0.032 + Y * 0.05) + 0.5 * nz.n2(X / 6, Y / 3); }
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    let lev = -4;
    while (lev < hz + 4) {
      const t = Math.max(0, Math.min(1, lev / hz));
      ctx.strokeStyle = mixHex('#15347c', '#c26a2c', Math.pow(t, 1.7));
      ctx.lineWidth = 0.04 + 0.085 * Math.pow(1 - t, 1.4); ctx.globalAlpha = A * (0.55 + 0.3 * (1 - t)); // hair lines, a little heavier at the zenith
      ctx.beginPath();
      for (let j = 0; j < gy - 1; j++) for (let i = 0; i < gx - 1; i++) {
        const a = f[j * gx + i], b = f[j * gx + i + 1], c = f[(j + 1) * gx + i + 1], d = f[(j + 1) * gx + i];
        if ((a < lev) === (b < lev) && (b < lev) === (c < lev) && (c < lev) === (d < lev)) continue;
        const X = i * step, Y = j * step, pts = [];
        const e = (va, vb, xa, ya, xb, yb) => { if ((va < lev) !== (vb < lev)) { const q = (lev - va) / (vb - va); pts.push(xa + (xb - xa) * q, ya + (yb - ya) * q); } };
        e(a, b, X, Y, X + step, Y); e(b, c, X + step, Y, X + step, Y + step); e(c, d, X + step, Y + step, X, Y + step); e(d, a, X, Y + step, X, Y);
        for (let q = 0; q + 3 < pts.length; q += 4) { ctx.moveTo(pts[q], pts[q + 1]); ctx.lineTo(pts[q + 2], pts[q + 3]); }
      }
      ctx.stroke();
      lev += 0.4 + 0.22 * t;
    }
    ctx.restore();
  }
  // The skyline, laid out by hand from the harbour view (looking north from
  // the Islands), not generated: west to east, the CityPlace condominiums,
  // the stadium dome at the foot of the CN Tower, the tower itself, then the
  // Financial District -- the dark slabs, the tall white tower, the one with
  // the notched crown, the spire -- the curved-top tower by the waterfront
  // and lower blocks running east. Heights are to scale against the tower.
  // Everything is intaglio: light comes from the west, so each mass has a
  // lit face in a few hair lines and a shaded face in swelling mullions with
  // a cross-hatch, fine floor lines, windows as breaks in the ink.
  const hmap = new Float32Array(Math.ceil(W) + 2); // front-row heights, for reflections
  const INK = '#15205a', INK_FAR = '#4a5394';
  const tower = (x, w, h, { top = 'flat', tone = 0.42, back = false, lit = 0.4, mast = 0 } = {}) => {
    const y0 = hz - h, xr = x + w, ink = back ? INK_FAR : INK;
    let sil;
    if (top === 'notch') { const n = w * 0.2, d = Math.min(1.6, h * 0.08); sil = [[x, hz], [x, y0 + 2 * d], [x + n * 0.5, y0 + 2 * d], [x + n * 0.5, y0 + d], [x + n, y0 + d], [x + n, y0], [xr - n, y0], [xr - n, y0 + d], [xr - n * 0.5, y0 + d], [xr - n * 0.5, y0 + 2 * d], [xr, y0 + 2 * d], [xr, hz]]; }
    else if (top === 'step') { const n = w * 0.22, d = Math.min(1.8, h * 0.1); sil = [[x, hz], [x, y0 + d], [x + n, y0 + d], [x + n, y0], [xr - n, y0], [xr - n, y0 + d * 0.55], [xr, y0 + d * 0.55], [xr, hz]]; }
    else if (top === 'slope') sil = [[x, hz], [x, y0 + Math.min(2.4, h * 0.14)], [xr, y0], [xr, hz]];
    else if (top === 'curve') { sil = [[x, hz]]; for (let k = 0; k <= 12; k++) { const u = k / 12; sil.push([x + w * u, y0 + Math.min(3.2, h * 0.2) * Math.pow(u, 2.4)]); } sil.push([xr, hz]); }
    else if (top === 'point') sil = [[x, hz], [x, y0 + w * 0.55], [x + w / 2, y0], [xr, y0 + w * 0.55], [xr, hz]];
    else sil = [[x, hz], [x, y0], [xr, y0], [xr, hz]];
    const clip = () => polyPath(ctx, sil);
    ctx.save(); clip(); ctx.fillStyle = back ? '#f1f2f8' : '#e9ecf5'; ctx.fill(); ctx.restore();
    const lw = w * lit, gy = 0.2 + 0.35 * ((x * 7.31) % 1), k = back ? 0.62 : 1;
    // lit west face: hair lines that all but vanish where the glass takes the sky
    toneHatch(ctx, clip, { x0: x, y0, w: lw, h, angle: Math.PI / 2, spacing: back ? 0.46 : 0.36, minW: 0.018, maxW: 0.2 * k, color: ink, alpha: A,
      tone: (xx, yy) => { const v = (yy - y0) / h; return tone * 0.42 + 0.26 * v * v - 0.3 * Math.exp(-Math.pow((v - gy) / 0.15, 2)) + 0.06 * nz.n2(xx / 1.1, yy / 2.6); } });
    // shaded east face: heavier mullions that swell toward the street, cross-hatched
    toneHatch(ctx, clip, { x0: x + lw, y0, w: w - lw, h, angle: Math.PI / 2, spacing: back ? 0.42 : 0.31, minW: 0.02, maxW: 0.27 * k, color: ink, alpha: A,
      tone: (xx, yy) => { const v = (yy - y0) / h; return tone * 0.95 + 0.2 + 0.3 * v * v - 0.07 * Math.exp(-Math.pow((v - gy) / 0.2, 2)) + 0.07 * nz.n2(xx / 1.1, yy / 2.6); } });
    toneHatch(ctx, clip, { x0: x + lw, y0, w: w - lw, h, angle: Math.PI * 0.27, spacing: back ? 0.62 : 0.44, minW: 0.018, maxW: 0.16 * k, color: ink, alpha: A * 0.85, tone: (xx, yy) => (back ? -0.12 : tone * 0.5 - 0.05) + 0.6 * ((yy - y0) / h) });
    strokeHatch(ctx, clip, { x0: x, y0, w, h, angle: 0, spacing: back ? 2.6 : 2.0, lw: back ? 0.09 : 0.13, color: ink, alpha: A * 0.65 }); // floor lines
    // windows: small breaks in the ink, more of them lit on the shaded face
    ctx.save(); clip(); ctx.clip(); ctx.fillStyle = '#f7f1e0';
    for (let wy = y0 + 1.3; wy < hz - 0.9; wy += back ? 1.5 : 1.15) for (let wx = x + 0.3; wx < xr - 0.4; wx += back ? 1.2 : 0.9) { if (r() < (wx < x + lw ? 0.8 : 0.45)) continue; ctx.globalAlpha = 0.85; ctx.fillRect(wx, wy, 0.28, 0.4); }
    ctx.restore();
    // the corner between the two faces, and the outline
    ctx.save(); ctx.strokeStyle = ink; ctx.lineJoin = 'miter';
    ctx.globalAlpha = 0.7; ctx.lineWidth = back ? 0.06 : 0.09; ctx.beginPath(); ctx.moveTo(x + lw, y0 + (top === 'flat' ? 0 : 0.4)); ctx.lineTo(x + lw, hz); ctx.stroke();
    ctx.globalAlpha = 1; ctx.lineWidth = back ? 0.08 : 0.14; ctx.beginPath(); sil.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py))); ctx.stroke();
    if (mast) { ctx.lineWidth = back ? 0.08 : 0.12; ctx.beginPath(); ctx.moveTo(x + w / 2, y0); ctx.lineTo(x + w / 2, y0 - mast); ctx.stroke(); }
    ctx.restore();
    if (!back) for (let xx = Math.max(0, Math.floor(x)); xx <= Math.min(hmap.length - 1, xr); xx++) hmap[xx] = Math.max(hmap[xx], h);
  };
  const TXc = W * 0.43, TH = Math.min(hz - 5, 38), u = TH / 553; // CN Tower centre line and height; u = mm per metre
  // back row: the city behind, paler (atmosphere)
  for (const [x, w, m, top] of [[2, 4.2, 96, 'flat'], [7.4, 3.4, 128, 'step'], [12, 4.6, 104, 'flat'], [17.8, 3.2, 150, 'slope'], [22.4, 4.4, 118, 'flat'], [28.2, 3.6, 142, 'flat'], [33, 4.2, 110, 'step'], [38.5, 3.4, 96, 'flat'],
    [58.6, 4.2, 150, 'flat'], [63.6, 3.6, 176, 'step'], [68.4, 4.8, 188, 'flat'], [74.6, 3.8, 232, 'point'], [79.6, 4.6, 205, 'flat'], [85.6, 4.0, 252, 'slope'], [90.8, 4.4, 196, 'flat'], [96.4, 3.6, 170, 'step'], [101.2, 4.6, 146, 'flat'], [107, 3.8, 124, 'flat'], [112, 4.6, 104, 'step'], [117.8, 4.2, 88, 'flat'], [122.6, 4, 72, 'flat']])
    tower(x, w, m * u, { top, back: true, tone: 0.3 });
  // the stadium dome, west of the tower's foot
  { const DX = TXc - 9.4, rx = 6.2, ry = 86 * u * 0.92;
    const dome = () => { ctx.beginPath(); ctx.ellipse(DX, hz, rx, ry, 0, Math.PI, 0); ctx.closePath(); };
    ctx.save(); dome(); ctx.fillStyle = '#eef0f7'; ctx.fill(); ctx.restore();
    toneHatch(ctx, dome, { x0: DX - rx, y0: hz - ry, w: rx * 2, h: ry, angle: 0, spacing: 0.3, minW: 0.02, maxW: 0.2, color: INK, alpha: A,
      tone: (xx, yy) => 0.12 + 0.5 * Math.max(0, (xx - DX) / rx) + 0.35 * ((yy - (hz - ry)) / ry) });
    ctx.save(); ctx.strokeStyle = INK; ctx.lineWidth = 0.07; ctx.globalAlpha = 0.8;
    for (let q = -4; q <= 4; q++) { ctx.beginPath(); ctx.ellipse(DX, hz, Math.abs(q) * rx / 4.6 + 0.01, ry, 0, Math.PI, 2 * Math.PI); ctx.stroke(); } // the roof's panel seams
    ctx.globalAlpha = 1; ctx.lineWidth = 0.14; dome(); ctx.stroke(); ctx.restore();
    for (let xx = Math.floor(DX - rx); xx <= DX + rx; xx++) if (xx >= 0 && xx < hmap.length) hmap[xx] = Math.max(hmap[xx], ry * 0.8); }
  // the CN Tower: a tapering shaft with a lit and a shaded flank, the main
  // pod over its white ring, the SkyPod, and the stepped antenna mast
  { const yAt = (m) => hz - m * u, half = (m) => 0.5 + 1.75 * Math.pow(1 - Math.min(1, m / 335), 1.6); // the legs flare toward the ground
    const flank = (side) => { ctx.beginPath(); ctx.moveTo(TXc, hz); for (let m = 0; m <= 335; m += 15) ctx.lineTo(TXc + side * half(m), yAt(m)); ctx.lineTo(TXc, yAt(335)); ctx.closePath(); };
    for (const side of [-1, 1]) {
      ctx.save(); flank(side); ctx.fillStyle = side < 0 ? '#f3f4f9' : '#e2e5f1'; ctx.fill(); ctx.restore();
      toneHatch(ctx, () => flank(side), { x0: TXc - 2.4, y0: yAt(335), w: 4.8, h: 335 * u, angle: Math.PI / 2, spacing: 0.3, minW: 0.02, maxW: side < 0 ? 0.11 : 0.26, color: INK, alpha: A,
        tone: (xx, yy) => (side < 0 ? 0.16 : 0.62) + 0.25 * ((yy - yAt(335)) / (335 * u)) });
      if (side > 0) toneHatch(ctx, () => flank(side), { x0: TXc, y0: yAt(335), w: 2.4, h: 335 * u, angle: Math.PI * 0.3, spacing: 0.42, minW: 0.02, maxW: 0.14, color: INK, alpha: A * 0.8, tone: (xx, yy) => 0.2 + 0.5 * ((yy - yAt(335)) / (335 * u)) });
    }
    ctx.save(); ctx.strokeStyle = INK; ctx.lineWidth = 0.12; ctx.lineJoin = 'round';
    for (const side of [-1, 1]) { ctx.beginPath(); ctx.moveTo(TXc + side * half(0), hz); for (let m = 15; m <= 335; m += 15) ctx.lineTo(TXc + side * half(m), yAt(m)); ctx.stroke(); }
    ctx.lineWidth = 0.07; ctx.beginPath(); ctx.moveTo(TXc, hz); ctx.lineTo(TXc, yAt(335)); ctx.stroke(); ctx.restore();
    // a band: an ellipse-ended slab between two heights, hatched darker on its east side and underside
    const band = (m0, m1, r0, r1, fill) => {
      const ya = yAt(m1), yb = yAt(m0), path = () => { ctx.beginPath(); ctx.moveTo(TXc - r1, ya); ctx.lineTo(TXc + r1, ya); ctx.lineTo(TXc + r0, yb); ctx.lineTo(TXc - r0, yb); ctx.closePath(); };
      ctx.save(); path(); ctx.fillStyle = fill; ctx.fill(); ctx.restore();
      toneHatch(ctx, path, { x0: TXc - Math.max(r0, r1), y0: ya, w: 2 * Math.max(r0, r1), h: yb - ya, angle: 0, spacing: 0.2, minW: 0.02, maxW: 0.16, color: INK, alpha: A,
        tone: (xx, yy) => 0.15 + 0.5 * Math.max(0, (xx - TXc) / Math.max(r0, r1)) + 0.3 * ((yy - ya) / Math.max(0.01, yb - ya)) });
      ctx.save(); ctx.strokeStyle = INK; ctx.lineWidth = 0.11; path(); ctx.stroke(); ctx.restore();
    };
    band(335, 342, 2.9, 3.1, '#f6f7fb');           // the white ring under the pod
    band(342, 366, 3.1, 2.5, '#e6e9f3');           // the main pod, wider at its foot
    band(366, 372, 1.7, 1.4, '#eceef6');           // its roof
    band(372, 444, 0.62, 0.5, '#eef0f7');          // the upper shaft
    band(444, 452, 1.15, 1.0, '#e6e9f3');          // the SkyPod
    ctx.save(); ctx.strokeStyle = INK; ctx.lineCap = 'butt';
    for (const [m0, m1, lwm] of [[452, 490, 0.34], [490, 522, 0.22], [522, 553, 0.12]]) { ctx.lineWidth = lwm; ctx.beginPath(); ctx.moveTo(TXc, yAt(m0)); ctx.lineTo(TXc, yAt(m1)); ctx.stroke(); } // the mast, in three stages
    ctx.restore();
  }
  // front row: the towers that make the skyline, darker; [x, width, metres, top, tone, mast]
  for (const [x, w, m, top, tone, mast] of [
    [3.2, 3.6, 150, 'flat', 0.4, 0], [8.2, 3.0, 182, 'slope', 0.36, 0], [12.6, 3.8, 136, 'flat', 0.45, 0], [18.2, 3.2, 196, 'step', 0.38, 0], [23.2, 3.4, 164, 'flat', 0.42, 0], [28.6, 3.0, 142, 'slope', 0.4, 0], [33.4, 3.6, 120, 'flat', 0.46, 0],
    [58.2, 4.0, 138, 'flat', 0.4, 0], [63.2, 3.8, 168, 'step', 0.44, 0],
    [68.2, 4.6, 223, 'flat', 0.82, 0],             // a dark slab
    [73.6, 4.2, 183, 'flat', 0.8, 0],              // and its shorter twin
    [78.6, 5.0, 298, 'flat', 0.22, 5.2],           // the tall white tower, with its masts
    [84.4, 4.4, 275, 'notch', 0.56, 0],            // the notched crown
    [89.6, 4.2, 239, 'flat', 0.34, 0],             // the silver slab
    [94.6, 3.6, 261, 'point', 0.44, 3.4],          // the spire
    [99.2, 4.4, 208, 'step', 0.5, 0],
    [104.6, 4.0, 205, 'curve', 0.36, 0],           // the curved-top tower by the water
    [109.6, 3.8, 150, 'flat', 0.44, 0], [114.4, 4.2, 122, 'slope', 0.4, 0], [119.6, 3.8, 96, 'flat', 0.46, 0]])
    tower(x, w, m * u, { top, tone, mast });
  // the harbourfront in front of them: low quays and sheds
  for (let x = -1; x < W; ) { const w = 3 + r() * 5.5, h = 1.6 + r() * 2.6; if (Math.abs(x + w / 2 - TXc) > 3.4) tower(x, w, h, { tone: 0.5 + 0.2 * r(), lit: 0.5 }); x += w + 0.8 + r() * 3.5; }
  // waterline
  ctx.save(); ctx.strokeStyle = '#1c2860'; ctx.lineWidth = 0.16; ctx.globalAlpha = 0.9; ctx.beginPath(); ctx.moveTo(0, hz + 0.2); ctx.lineTo(W, hz + 0.2); ctx.stroke(); ctx.restore();
  // water, with reflections of the front buildings
  for (let xx = Math.floor(TXc - 1); xx <= TXc + 1; xx++) hmap[xx] = 26;
  perspWater(ctx, nz, W, hz + 0.6, wb, '#0c3a60', '#3a86a8', A, (x) => (hmap[Math.max(0, Math.min(hmap.length - 1, Math.round(x)))] || 0) * 0.9);
  // the harbour edge: a fine double rule where the water band ends
  ctx.save(); ctx.strokeStyle = '#1c2860'; ctx.globalAlpha = 0.8; ctx.lineWidth = 0.14; ctx.beginPath(); ctx.moveTo(0, wb); ctx.lineTo(W, wb); ctx.stroke(); ctx.lineWidth = 0.08; ctx.beginPath(); ctx.moveTo(0, wb + 0.5); ctx.lineTo(W, wb + 0.5); ctx.stroke(); ctx.restore();
  // the Toronto Islands low on the water: a hatched tree line
  { const iy = hz + 4, pts = [[-1, iy + 0.8]]; for (let x = -1; x <= W + 1; x += 0.8) pts.push([x, iy - 0.5 - 1.3 * Math.max(0, nz.fbm(x / 7, 4, 3) + 0.15)]); pts.push([W + 1, iy + 0.8]); // a thin island treeline
    const isl = () => polyPath(ctx, pts);
    ctx.save(); isl(); ctx.fillStyle = '#cfe0d2'; ctx.fill(); ctx.restore();
    strokeHatch(ctx, isl, { x0: 0, y0: iy - 5, w: W, h: 8, angle: Math.PI * 0.35, spacing: 0.4, lw: 0.26, color: '#1f4a3a', alpha: A }); }
  // a sailboat and gulls
  { const bx = W * 0.1, by = hz + 11.5, s = 2.4; ctx.save(); ctx.fillStyle = '#f4ecd8'; ctx.strokeStyle = '#141e52'; ctx.lineWidth = 0.12;
    ctx.beginPath(); ctx.moveTo(bx, by - s * 1.8); ctx.lineTo(bx + s * 0.9, by); ctx.lineTo(bx, by); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(bx - 0.1, by - s * 1.4); ctx.lineTo(bx - s * 0.6, by); ctx.lineTo(bx - 0.1, by); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#141e52'; ctx.beginPath(); ctx.moveTo(bx - s * 0.7, by + 0.1); ctx.lineTo(bx + s, by + 0.1); ctx.lineTo(bx + s * 0.7, by + s * 0.3); ctx.lineTo(bx - s * 0.5, by + s * 0.3); ctx.closePath(); ctx.fill(); ctx.restore(); }
  ctx.save(); ctx.strokeStyle = '#1c2860'; ctx.lineCap = 'round'; ctx.lineWidth = 0.14;
  for (let k = 0; k < 7; k++) { const gx = r() * W, gy = hz * (0.12 + r() * 0.4), s2 = 0.8 + r() * 1.2; ctx.globalAlpha = 0.85; ctx.beginPath(); ctx.moveTo(gx - 1.4 * s2, gy - 0.3 * s2); ctx.quadraticCurveTo(gx - 0.6 * s2, gy - 0.9 * s2, gx, gy); ctx.quadraticCurveTo(gx + 0.6 * s2, gy - 0.9 * s2, gx + 1.4 * s2, gy - 0.3 * s2); ctx.stroke(); }
  ctx.restore();
}
