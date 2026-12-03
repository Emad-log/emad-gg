// Draws the cover, the data page and the paper pages on 2D canvases, in
// millimetres.
//
// Page canvas conventions
//   recto (right-hand page): canvas x = 0 at the spine, x = W at the fore-edge
//   verso (left-hand page):  canvas x = 0 at the fore-edge, x = W at the spine
//   landscape content (identity spread, read with the book turned 90 degrees):
//   content (cx, cy) -> canvas (cy, H - cx); content is H wide and W tall.

import * as THREE from 'three';
import { makeNoise, rng, worleyTile } from './noise.js';
import { securityBackground, guillocheBand, rosette, patternBand, inkStamp } from './security.js';
import { spreadArt, scene, facingScene, securityPrint } from './engrave.js';
export { scene };
import { PERSON, PROJECTS, ENTRIES, RESEARCH, TABS, LINKS } from './content.js';
import foilUrl from './cover-foil.png';

export const PAGE_W = 87, PAGE_H = 123;   // mm, page block
export const COVER_W = 88, COVER_H = 125; // mm, cover

const INK = '#1f2a36';
const INK_SOFT = '#5b6772';
const INK_BLUE = '#2f4f86';
const MONO = '"IBM Plex Mono", ui-monospace, monospace';
const SANS = 'Inter, system-ui, sans-serif';
const GEO = 'Jost, Futura, sans-serif';
const SERIF = 'Newsreader, Georgia, serif';
const OCR = '"B612 Mono", "IBM Plex Mono", monospace';

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.round(w); c.height = Math.round(h);
  return c;
}

// ---------- small drawing helpers (mm units) ----------

function font(ctx, weight, size, fam) { ctx.font = `${weight} ${size}px ${fam}`; }

function spaced(ctx, text, x, y, spacing = 0, align = 'left') {
  const chars = [...text];
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  // the gap after each character; beside a full stop it is half, so a dot in
  // tracked capitals ("EMAD.GG") is not set loose
  const gaps = chars.map((ch, i) => (i === chars.length - 1 ? 0 : ch === '.' || chars[i + 1] === '.' ? spacing * 0.5 : spacing));
  const total = widths.reduce((a, b) => a + b, 0) + gaps.reduce((a, b) => a + b, 0);
  let cx = align === 'right' ? x - total : align === 'center' ? x - total / 2 : x;
  const prev = ctx.textAlign; ctx.textAlign = 'left';
  chars.forEach((ch, i) => { ctx.fillText(ch, cx, y); cx += widths[i] + gaps[i]; });
  ctx.textAlign = prev;
  return total;
}

// Text in the fixed-pitch OCR face, except for the full stop. The face gives
// it a whole cell with the dot sitting in it, so "KOA.UNIVERSITY" reads as
// "KOA. UNIVERSITY". It takes a cell as wide as its ink plus the same small
// gap each side that the letters have, and is drawn centred in it.
function ocrText(ctx, text, x, y, spacing = 0) {
  const prev = ctx.textAlign; ctx.textAlign = 'left';
  let cx = x;
  for (const ch of text) {
    const w = ctx.measureText(ch).width;
    if (ch === '.') {
      const m = ctx.measureText(ch), inkW = m.actualBoundingBoxLeft + m.actualBoundingBoxRight, gap = w * 0.12;
      ctx.fillText(ch, cx + gap + m.actualBoundingBoxLeft, y); cx += inkW + 2 * gap + spacing;
    } else { ctx.fillText(ch, cx, y); cx += w + spacing; }
  }
  ctx.textAlign = prev;
  return cx - x;
}

function wrap(ctx, text, maxW) {
  const words = text.split(' ');
  const lines = []; let line = '';
  for (const w of words) {
    const t = line ? line + ' ' + w : w;
    if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t;
  }
  if (line) lines.push(line);
  return lines;
}
// A sentence that needs two lines is broken where the two come out closest in
// length, so it never ends on a single stranded word.
function wrapBalanced(ctx, text, maxW) {
  const lines = wrap(ctx, text, maxW);
  if (lines.length !== 2) return lines;
  const words = text.split(' '); let best = lines, bestD = Infinity;
  for (let k = 1; k < words.length; k++) {
    const a = words.slice(0, k).join(' '), b = words.slice(k).join(' ');
    const wa = ctx.measureText(a).width, wb = ctx.measureText(b).width;
    if (wa <= maxW && wb <= maxW && Math.abs(wa - wb) < bestD) { bestD = Math.abs(wa - wb); best = [a, b]; }
  }
  return best;
}

function para(ctx, text, x, y, maxW, lh) {
  const lines = wrap(ctx, text, maxW);
  lines.forEach((l, i) => ctx.fillText(l, x, y + i * lh));
  return y + lines.length * lh;
}

// Paper grain tile, shared.
let _grain = null;
function grainTile() {
  if (_grain) return _grain;
  const n = 256, c = canvas(n, n), ctx = c.getContext('2d');
  const img = ctx.createImageData(n, n), r = rng(99), nz = makeNoise(5);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = (y * n + x) * 4;
    const v = 128 + (r() - 0.5) * 70 + nz.n2(x / 9, y / 9) * 40 + nz.n2(x / 2.5, y / 31) * 25;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  _grain = c;
  return c;
}

// Contour-line landscape (marching squares on a noise field), drawn on its
// own layer so the soft fade never punches through the page colour.
function contours(ctx, { x0, y0, w, h, seed, color, levels = 9, alpha = 0.5, lw = 0.16, fade = 'up', scale = 0.045 }) {
  const m = ctx.getTransform();
  const k = Math.hypot(m.a, m.b);
  const layer = canvas(Math.ceil(w * k), Math.ceil(h * k)), lc = layer.getContext('2d');
  lc.setTransform(k, 0, 0, k, -x0 * k, -y0 * k);
  const nz = makeNoise(seed);
  const step = 1.2; // mm
  const nx = Math.ceil(w / step) + 1, ny = Math.ceil(h / step) + 1;
  const f = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const X = x0 + i * step, Y = y0 + j * step;
    f[j * nx + i] = nz.fbm(X * scale, Y * scale * 1.35, 4) + (Y - y0) / h * 0.35;
  }
  lc.strokeStyle = color; lc.lineWidth = lw; lc.lineCap = 'round';
  for (let L = 0; L < levels; L++) {
    const iso = -0.35 + (L / (levels - 1)) * 0.95;
    lc.beginPath();
    for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = f[j * nx + i], b = f[j * nx + i + 1], c = f[(j + 1) * nx + i + 1], d = f[(j + 1) * nx + i];
      const pts = [];
      const X = x0 + i * step, Y = y0 + j * step;
      const edge = (va, vb, xa, ya, xb, yb) => {
        if ((va < iso) !== (vb < iso)) { const t = (iso - va) / (vb - va); pts.push([xa + (xb - xa) * t, ya + (yb - ya) * t]); }
      };
      edge(a, b, X, Y, X + step, Y);
      edge(b, c, X + step, Y, X + step, Y + step);
      edge(c, d, X + step, Y + step, X, Y + step);
      edge(d, a, X, Y + step, X, Y);
      for (let q = 0; q + 1 < pts.length; q += 2) { lc.moveTo(pts[q][0], pts[q][1]); lc.lineTo(pts[q + 1][0], pts[q + 1][1]); }
    }
    lc.globalAlpha = alpha * (fade === 'up' ? 0.35 + 0.65 * (L / levels) : 1);
    lc.stroke();
  }
  if (fade === 'up') {
    lc.globalAlpha = 1;
    const g = lc.createLinearGradient(0, y0, 0, y0 + h * 0.45);
    g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    lc.globalCompositeOperation = 'destination-out'; lc.fillStyle = g;
    lc.fillRect(x0, y0, w, h * 0.45);
  }
  ctx.drawImage(layer, x0, y0, w, h);
}

// Toronto skyline as one continuous line (personal mark; not an official one).
function skylinePath(ctx, x, y, s) {
  const P = [
    [0, 9], [1.2, 9.6], [2.0, 8.6], [4, 8.6], [4, 0], [9, 0], [9, -6], [14, -6], [14, 4], [18, 4], [18, -12], [23, -12],
    [23, -4], [27, -4], [27, 6], [31, 6], [31, -8], [35, -8], [35, 6], [37.6, 6],
    [38.7, -28], [37.0, -30.2], [37.0, -33.6], [38.75, -35], [39.45, -47], [39.75, -60],
    [40.05, -47], [40.75, -35], [42.5, -33.6], [42.5, -30.2], [40.8, -28], [41.9, 6],
    [45, 6],
  ];
  ctx.beginPath();
  ctx.moveTo(x + P[0][0] * s, y + P[0][1] * s);
  for (let i = 1; i < P.length; i++) ctx.lineTo(x + P[i][0] * s, y + P[i][1] * s);
  // dome
  ctx.arc(x + 51 * s, y + 6 * s, 6 * s, Math.PI, 0, false);
  const Q = [[57, 6], [60, 6], [60, -2], [64, -2], [64, -10], [68, -10], [68, 2], [72, 2], [72, 8.6], [74, 8.6], [74.8, 9.6], [76, 9]];
  for (const q of Q) ctx.lineTo(x + q[0] * s, y + q[1] * s);
}

function pageBase(ctx, W, H, { tint, wash = [], seed = 1, art = null, grain = 0.07 }) {
  ctx.fillStyle = tint; ctx.fillRect(0, 0, W, H);
  for (const [cx, cy, r, col, a] of wash) {
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, col); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.globalAlpha = a; ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1;
  }
  if (art) contours(ctx, { seed, ...art });
  // paper grain
  const pat = ctx.createPattern(grainTile(), 'repeat');
  ctx.save();
  ctx.globalAlpha = grain; ctx.globalCompositeOperation = 'multiply';
  ctx.scale(0.12, 0.12); ctx.fillStyle = pat; ctx.fillRect(0, 0, W / 0.12, H / 0.12);
  ctx.restore();
}

function thumbTab(ctx, W, H, side, tabId, label) {
  const t = TABS[tabId]; if (!t) return;
  const y0 = t.from * H, y1 = t.to * H, w = 4.2;
  const x = side === 'recto' ? W - w : 0;
  ctx.fillStyle = t.color; ctx.fillRect(x, y0, w, y1 - y0);
  ctx.save();
  ctx.fillStyle = t.ink; font(ctx, 600, 1.75, SANS);
  ctx.translate(x + w / 2, (y0 + y1) / 2);
  ctx.rotate(side === 'recto' ? Math.PI / 2 : -Math.PI / 2);
  ctx.textBaseline = 'middle';
  spaced(ctx, label.toUpperCase(), 0, 0.1, 0.42, 'center');
  ctx.restore();
}

function folio(ctx, W, H, side, num, label) {
  ctx.fillStyle = INK; ctx.strokeStyle = 'rgba(31,42,54,0.55)'; ctx.lineWidth = 0.18;
  const y = H - 8.2;
  font(ctx, 500, 5.2, GEO);
  if (side === 'verso') {
    ctx.fillText(String(num), 9, y);
    const nw = ctx.measureText(String(num)).width;
    ctx.beginPath(); ctx.moveTo(9 + nw + 2.5, y - 0.6); ctx.lineTo(9 + nw + 20, y - 0.6); ctx.stroke();
    font(ctx, 600, 2.1, SANS); ctx.fillStyle = INK_SOFT;
    spaced(ctx, label.toUpperCase(), 9 + nw + 22, y - 0.1, 0.5);
  } else {
    ctx.textAlign = 'right';
    ctx.fillText(String(num), W - 9, y);
    const nw = ctx.measureText(String(num)).width;
    ctx.textAlign = 'left';
    ctx.beginPath(); ctx.moveTo(W - 9 - nw - 2.5, y - 0.6); ctx.lineTo(W - 9 - nw - 20, y - 0.6); ctx.stroke();
    font(ctx, 600, 2.1, SANS); ctx.fillStyle = INK_SOFT;
    spaced(ctx, label.toUpperCase(), W - 9 - nw - 22, y - 0.1, 0.5, 'right');
  }
}

function label(ctx, text, x, y) {
  font(ctx, 600, 1.85, SANS); ctx.fillStyle = INK_SOFT;
  spaced(ctx, text.toUpperCase(), x, y, 0.38);
}

// ---------- page factory ----------

const PX_PER_MM = 12; // paper pages: 1044 x 1476

function makePage(draw, { pxmm = PX_PER_MM, W = PAGE_W, H = PAGE_H } = {}) {
  const c = canvas(W * pxmm, H * pxmm), ctx = c.getContext('2d');
  ctx.setTransform(pxmm, 0, 0, pxmm, 0, 0);
  ctx.textBaseline = 'alphabetic';
  const hot = [];
  draw(ctx, W, H, hot);
  return { canvas: c, hot, W, H, gloss: hot.gloss || null };
}

function landscape(ctx, W, H, fn) {
  ctx.save(); ctx.translate(0, H); ctx.rotate(-Math.PI / 2);
  fn(H, W); // content width, height
  ctx.restore();
}

// The identity spread's inks: blue running through violet to a blue-green,
// left to right, the 2023 data page's own pastel family.
const TORONTO_PRINT = { inks: [[48, 84, 180], [108, 86, 172], [30, 126, 152]] };

// The Toronto harbour engraving, reprinted in those inks. Drawn once, at the
// inside cover's size, and shared by the facing page and the data page.
let _toronto = null;
function torontoArt() {
  if (_toronto) return _toronto;
  const cw = COVER_H, ch = COVER_W, k = PX_PER_MM, off = canvas(cw * k, ch * k), og = off.getContext('2d');
  og.setTransform(k, 0, 0, k, 0, 0);
  facingScene(og, cw, ch, 52); securityPrint(off, TORONTO_PRINT);
  return (_toronto = off);
}

// Tints
const T = {
  identity: '#eef1f2',
  projects: '#e7efe6',
  research: '#ece8f2',
  blank: '#efebd8',
};

// ---------- specific pages ----------

const SEC = {
  identity: { tint: '#edf2f3', c1: '#7fb0c0', c2: '#a497cf', c3: '#93c4b4' },
  projects: { tint: '#e9f0ef', c1: '#6fae9c', c2: '#8ea4d6', c3: '#a9c6a0' },
  research: { tint: '#eeebf3', c1: '#a596cc', c2: '#8fb3c9', c3: '#c3a9c9' },
  blank: { tint: '#eeedE2', c1: '#b7b48d', c2: '#9fb7c2', c3: '#c2b0a0' },
};

function visaBase(ctx, W, H, sec, seed, density = 1) {
  const S = SEC[sec];
  pageBase(ctx, W, H, { tint: S.tint, seed, grain: 0.06, wash: [[W * 0.3, H * 0.25, 70, '#ffffff', 0.35], [W * 0.7, H * 0.8, 70, S.c3, 0.18]] });
  const gr = ctx.createLinearGradient(0, 0, W, H);
  gr.addColorStop(0, S.c1); gr.addColorStop(0.5, 'rgba(255,255,255,0)'); gr.addColorStop(1, S.c2);
  ctx.globalAlpha = 0.22; ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1;
  securityBackground(ctx, W, H, { c1: S.c1, c2: S.c2, c3: S.c3, seed, density, alpha: 0.2 });
  rosette(ctx, { cx: W * 0.5, cy: H * 0.55, R: 30, a: 1.3, n: 40, rings: 26, color: S.c2, alpha: 0.26, lw: 0.08, twist: 1.6 });
}

function cornerNumber(ctx, W, H, side, num, labelTxt) {
  // big number in the top outer corner, folio with rule at the foot
  ctx.fillStyle = INK; font(ctx, 500, 4.6, GEO);
  if (side === 'recto') { ctx.textAlign = 'right'; ctx.fillText(String(num), W - 7, 11); ctx.textAlign = 'left'; }
  else ctx.fillText(String(num), 7, 11);
  folio(ctx, W, H, side, num, labelTxt);
}

function fieldPair(ctx, en, fr, val, x, y, { vs = 2.55, mono = true, maxW = 60 } = {}) {
  font(ctx, 600, 1.45, SANS); ctx.fillStyle = '#33497e';
  const w = spaced(ctx, en.toUpperCase(), x, y, 0.22);
  if (fr) { font(ctx, 400, 1.35, SANS); ctx.fillStyle = '#7d8bab'; ctx.fillText(' / ' + fr, x + w, y); }
  ctx.fillStyle = '#060708';
  if (mono) { font(ctx, 500, vs, MONO); spaced(ctx, val.toUpperCase(), x, y + vs + 0.9, 0.08); return y + vs + 0.9; }
  font(ctx, 400, vs, SANS);
  return para(ctx, val, x, y + vs + 0.9, maxW, vs * 1.32);
}

// Soft pastel ribbon made of many fine parallel lines, like a brush stroke.
function lineRibbon(ctx, path, { width = 6, lines = 22, colors, alpha = 0.5, lw = 0.12 }) {
  const n = path.length;
  for (let k = 0; k < lines; k++) {
    const o = (k / (lines - 1) - 0.5) * width;
    const c = colors[Math.min(colors.length - 1, Math.floor(k / lines * colors.length))];
    ctx.strokeStyle = c; ctx.lineWidth = lw; ctx.globalAlpha = alpha * (0.55 + 0.45 * Math.sin(Math.PI * k / (lines - 1)));
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const [x, y] = path[i], [ax, ay] = path[Math.max(0, i - 1)], [bx, by] = path[Math.min(n - 1, i + 1)];
      let nx = -(by - ay), ny = bx - ax; const L = Math.hypot(nx, ny) || 1; nx /= L; ny /= L;
      const t = i / (n - 1), taper = Math.sin(Math.PI * Math.min(1, t * 1.15)) ** 0.6;
      const X = x + nx * o * taper, Y = y + ny * o * taper;
      if (i) ctx.lineTo(X, Y); else ctx.moveTo(X, Y);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function catmull(pts, steps = 10) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    for (let k = 0; k < steps; k++) {
      const t = k / steps, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map((d) => 0.5 * ((2 * p1[d]) + (-p0[d] + p2[d]) * t + (2 * p0[d] - 5 * p1[d] + 4 * p2[d] - p3[d]) * t2 + (-p0[d] + 3 * p1[d] - 3 * p2[d] + p3[d]) * t3)));
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

// A quick ballpoint signature, "Emad", with a looping underline.
function signature(ctx, x, y, sx, sy) {
  const strokes = [
    [[4.2, 1.2], [2.2, 1.6], [1.6, 2.8], [3.4, 4.1], [1.4, 4.6], [0.6, 6.4], [1.8, 8.0], [4.0, 7.7], [5.6, 6.6], [6.1, 5.2], [6.3, 8.0], [6.9, 5.6], [7.9, 5.2], [8.1, 8.0], [8.7, 5.6], [9.7, 5.3], [10.1, 7.9], [11.0, 8.0],
      [12.4, 6.0], [11.3, 5.5], [10.8, 7.0], [11.4, 8.0], [12.6, 7.2], [13.0, 5.5], [13.2, 7.8], [14.2, 8.0], [15.8, 6.0], [14.7, 5.6], [14.2, 7.2], [14.8, 8.0], [16.1, 7.2],
      [17.2, 3.0], [17.6, 0.4], [17.0, 1.6], [16.7, 5.6], [16.9, 8.1], [18.2, 7.4], [20.6, 5.8]],
    [[21.5, 5.6], [17.5, 9.4], [9, 10.6], [2.5, 10.2], [-0.6, 9.1], [2.0, 8.9]],
  ];
  ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const st of strokes) {
    const pts = catmull(st.map(([a, b]) => [x + a * sx, y + b * sy]), 12);
    for (let i = 1; i < pts.length; i++) {
      const t = i / pts.length;
      const sp = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      ctx.lineWidth = (0.36 - Math.min(0.12, sp * 0.09)) * Math.min(1, t * 8, (1 - t) * 6 + 0.25);
      ctx.strokeStyle = `rgba(28,38,92,${0.86 - 0.12 * Math.sin(t * 40)})`;
      ctx.beginPath(); ctx.moveTo(pts[i - 1][0], pts[i - 1][1]); ctx.lineTo(pts[i][0], pts[i][1]); ctx.stroke();
    }
  }
  ctx.restore();
}

export function pageInsideFront() {
  // Facing the data page: a near-white signature page with pastel ribbons,
  // like the real page opposite the polycarbonate leaf (personal art only).
  return makePage((ctx, W, H) => {
    pageBase(ctx, W, H, { tint: '#f5f5f2', seed: 4, grain: 0.05 });
    landscape(ctx, W, H, (cw, ch) => {
      // full-bleed autumn scene with fine security linework over it
      // printed light, like the real facing page: the scene at reduced ink over white
      // engraved, intaglio-style waterfront in line work, full bleed
      ctx.drawImage(torontoArt(), 0, 0, cw, ch);
      // fine security guilloche over the water band and a light pattern over all
      // the lower panel under the waterfront: crisp light guilloche, where the signature sits
      guillocheBand(ctx, { x0: 0, y0: 59.8, w: cw, h: ch - 59.8, lines: 64, amp: 1.5, waves: 5.5, color: '#3f58b8', alpha: 0.24, lw: 0.055, phase: 2 });
      guillocheBand(ctx, { x0: 0, y0: 59.8, w: cw, h: ch - 59.8, lines: 40, amp: 2.4, waves: 2.6, color: '#2f8a9a', alpha: 0.2, lw: 0.055, phase: 5, drift: -1 });
      securityBackground(ctx, cw, ch, { c1: '#3f58b8', c2: '#7458b0', c3: '#2f8a9a', seed: 5, density: 2.6, alpha: 0.18, lws: 0.5 });
      // (no pale panel behind the signature: it sits on the printed page)
      // page number
      ctx.save(); ctx.fillStyle = DOC_BLUE; ctx.translate(7.5, 11.4); ctx.scale(0.86, 1); font(ctx, 600, 6.2, SANS); ctx.fillText('1', 0, 0); ctx.restore();
      // signature line with a ballpoint signature over it
      signature(ctx, 31, 61.2, 1.75, 1.0);
      ctx.strokeStyle = 'rgba(40,60,120,0.75)'; ctx.lineWidth = 0.14;
      ctx.beginPath(); ctx.moveTo(22, 72.2); ctx.lineTo(104, 72.2); ctx.stroke();
      font(ctx, 600, 1.55, SANS); ctx.fillStyle = '#16245a';
      ctx.fillText('Signature of holder', 22, 75.2);
      font(ctx, 400, 1.55, SANS); ctx.fillText(' · Signature du titulaire', 22 + ctx.measureText('Signature of holder').width, 75.2);
      ctx.fillStyle = '#0c1640'; font(ctx, 500, 1.6, SANS);
      ctx.fillText('This personal booklet is issued by emad.gg. It is a portfolio, not a travel document.', 22, 79.6);
      ctx.fillText('Ce livret personnel est émis par emad.gg. C\u2019est un portfolio, pas un document de voyage.', 22, 82.6);
    });
    const pat = ctx.createPattern(grainTile(), 'repeat');
    ctx.save(); ctx.globalAlpha = 0.04; ctx.globalCompositeOperation = 'multiply'; ctx.scale(0.12, 0.12); ctx.fillStyle = pat; ctx.fillRect(0, 0, W / 0.12, H / 0.12); ctx.restore();
    coverTurnIn(ctx, W, H);
  }, { W: COVER_W, H: COVER_H });
}

// The cover material wraps round its edges: a ~2 mm dark navy border where the
// endpaper stops short, with a faint shadow line at the paper's edge.
function coverTurnIn(ctx, W, H, b = 2.1) {
  ctx.save();
  ctx.fillStyle = '#13233a';
  ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.rect(b, b, W - 2 * b, H - 2 * b); ctx.fill('evenodd');
  ctx.strokeStyle = 'rgba(20,24,40,0.35)'; ctx.lineWidth = 0.25; ctx.strokeRect(b + 0.12, b + 0.12, W - 2 * b - 0.24, H - 2 * b - 0.24);
  ctx.restore();
}

export function pageInsideBack() {
  return makePage((ctx, W, H) => {
    pageBase(ctx, W, H, { tint: '#e4dccb', seed: 12, grain: 0.07 }); // cream inner cover, so its ledge isn't a white band
    securityBackground(ctx, W, H, { c1: '#8aa9cf', c2: '#a596cc', c3: '#86bdb5', seed: 9, density: 0.7, alpha: 0.28 });
    coverTurnIn(ctx, W, H);
  }, { W: COVER_W, H: COVER_H, pxmm: 6 });
}

// Data-page field in the 2023 style: a small mixed-case bilingual label in
// periwinkle, the value under it in an OCR-style face, near black.
function dataField(ctx, en, fr, val, x, y, { vs = 3.0 } = {}) {
  font(ctx, 600, 2.05, SANS); ctx.fillStyle = '#0e1f66';
  ctx.fillText(fr ? `${en}/${fr}` : en, x, y);
  font(ctx, 400, vs, OCR);
  ctx.fillStyle = 'rgba(255,255,255,0.55)'; ocrText(ctx, val.toUpperCase(), x - 0.05, y + vs + 0.56, 0.06); // the lit lip of the engraved groove
  ctx.fillStyle = '#17191f';
  ocrText(ctx, val.toUpperCase(), x, y + vs + 0.6, 0.06);
  ocrText(ctx, val.toUpperCase(), x + 0.025, y + vs + 0.6, 0.06); // laser-engraved weight, no blur
}

export const loadPortrait = (url) => loadImage(url); // (the bake passes the file: the site itself never loads it)

export function pageData(img) {
  return makePage((ctx, W, H, hot) => {
    pageBase(ctx, W, H, { tint: '#f6f7f8', seed: 21, grain: 0.012 });
    landscape(ctx, W, H, (cw, ch) => {
      // cw = 123, ch = 87. Top of content = spine side.
      // Near-white polycarbonate. Colour lives in a few soft pastel zones and
      // in fine single-weight line art, never in a wash over the whole page.
      const wash = (cx, cy, r, c, a) => { const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r); g.addColorStop(0, c); g.addColorStop(1, 'rgba(255,255,255,0)'); ctx.globalAlpha = a; ctx.fillStyle = g; ctx.fillRect(0, 0, cw, ch); ctx.globalAlpha = 1; };
      // full-page colour engraved scenery (original Toronto waterfront), kept
      // a touch lighter than the visa pages so the engraved data stays crisp
      // dense fine line art over the right two-thirds, like the real page
      // iridescent pastel zones like the real polycarbonate print
      { const g = ctx.createLinearGradient(0, 0, cw, ch); g.addColorStop(0, '#e9f2f4'); g.addColorStop(0.6, '#eef0f6'); g.addColorStop(1, '#e8f3ee');
        ctx.fillStyle = g; ctx.fillRect(0, 0, cw, ch); } // pale tinted polycarbonate
      // the engraved waterfront printed underneath (multiplied, so the tint stays)
      // (the same engraving as the facing page, drawn once and shared: the
      // skyline carries across the fold, and the load does not pay for it twice)
      { const k = PX_PER_MM, off = canvas(cw * k, ch * k), og = off.getContext('2d'); og.drawImage(torontoArt(), 0, 0, off.width, off.height); og.setTransform(k, 0, 0, k, 0, 0);
        og.globalCompositeOperation = 'destination-out'; for (let q = 0; q < 7; q++) { og.globalAlpha = 0.11; og.fillRect(38 + q, 10 + q, 82 - 2 * q, 44 - 2 * q); } // a feathered reserve under the fields
        for (let q = 0; q < 6; q++) { og.globalAlpha = 0.3; og.fillRect(5 + q * 0.6, 12 + q * 0.6, 34 - q * 1.2, 43.6 - q * 1.2); og.fillRect(102 + q * 0.5, 11.5 + q * 0.5, 15.2 - q, 18 - q); } // and clear under both portraits: no towers through the face
        ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = 0.62; ctx.drawImage(off, 0, 0, cw, ch); ctx.restore(); }
      // the polycarbonate print drifts through soft pastel colour across the
      // page (teal, lavender, peach), like the real data page, never a wash
      { const g = ctx.createLinearGradient(0, ch, cw, 0); [['#bfe0dc', 0], ['#d8d0ee', 0.45], ['#f2dcc8', 0.75], ['#cfe6d6', 1]].forEach(([c, t]) => g.addColorStop(t, c));
        ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = 0.3; ctx.fillStyle = g; ctx.fillRect(0, 0, cw, ch); ctx.restore(); }
      // dense fine guilloche edge to edge, three colours
      securityBackground(ctx, cw, ch, { c1: '#1f4aa0', c2: '#3a5ab0', c3: '#127f8f', seed: 31, density: 3.8, alpha: 0.5, lws: 0.45 }); // crisp fine guilloche over the printed scenery
      rosette(ctx, { cx: 100, cy: 40, R: 22, a: 1.2, n: 44, rings: 36, color: '#5a7ab8', alpha: 0.12, lw: 0.05, twist: 1.4 }); // faint, single colour
      rosette(ctx, { cx: 24, cy: 30, R: 16, a: 2, n: 13, rings: 22, color: '#3f93ad', alpha: 0.26, lw: 0.06 });
      // a soft lift behind the field block so the engraving reads
      { const g = ctx.createLinearGradient(0, 60, 0, 80); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.3, 'rgba(255,255,255,0.03)'); g.addColorStop(0.8, 'rgba(255,255,255,0.03)'); g.addColorStop(1, 'rgba(255,255,255,0.01)'); ctx.fillStyle = g; ctx.fillRect(0, 60, cw, 20); }

      // header row, where the 2023 page names the document (top left) and its
      // issuer (centre), in the same wide periwinkle caps -- with this
      // booklet's own words
      ctx.save(); ctx.fillStyle = '#5565cc';
      font(ctx, 500, 2.5, GEO); spaced(ctx, 'PORTFOLIO', 6.5, 6.3, 0.32); spaced(ctx, 'PORTEFEUILLE', 6.5, 9.7, 0.32);
      font(ctx, 500, 6.0, GEO); spaced(ctx, 'EMAD.GG', 41, 9.7, 0.62);
      ctx.restore();

      // photo, laser engraved, high key
      // a pale reserve behind the portrait so the scenery doesn't show through the face
    { const g = ctx.createRadialGradient(22, 34, 6, 22, 34, 26); g.addColorStop(0, 'rgba(236,242,244,0.5)'); g.addColorStop(0.7, 'rgba(236,242,244,0.38)'); g.addColorStop(1, 'rgba(236,242,244,0)'); ctx.fillStyle = g; ctx.fillRect(4, 11, 36, 46); }
    if (img) drawPhoto(ctx, img, 6.5, 13.6, 31, 40.5, { contrast: 1.15, lines: false, k: 30, lift: 0.1, feather: 1.6 }); // a real passport photo: soft, light, greyscale
      // The second portrait, as the 2023 page carries it: in a maple-leaf-
      // shaped window, clearer than the page round it, with a fine double
      // outline. Low contrast, line screen.
      // (the head sits in the leaf's top lobe, the shoulders in its body)
      { const lx = 110, ly = 25.6, ls = 27;
        ctx.save(); mapleLeafPath(ctx, lx, ly, ls); ctx.clip();
        ctx.fillStyle = 'rgba(246,249,251,0.86)'; ctx.fillRect(lx - 16, ly - 16, 32, 32);
        ctx.globalAlpha = 0.58; if (img) drawPhoto(ctx, img, lx - 5.6, ly - 12.6, 11.2, 14.7, { contrast: 0.9, lines: true, lift: 0.1, feather: 1.1 });
        ctx.restore();
        ctx.save(); ctx.lineJoin = 'round'; ctx.strokeStyle = '#3f58b8';
        ctx.globalAlpha = 0.75; ctx.lineWidth = 0.14; mapleLeafPath(ctx, lx, ly, ls); ctx.stroke();
        ctx.globalAlpha = 0.4; ctx.lineWidth = 0.08; mapleLeafPath(ctx, lx, ly + 0.1, ls * 1.06); ctx.stroke();
        ctx.restore(); }

      // a clean two-column grid; the long Role value has a row to itself
      { const cA = 41, cB = 81, top = 13.4, pitch = 6.8;
        const F = (en, fr, v, x, row, href) => { const y = top + row * pitch; dataField(ctx, en, fr, v, x, y); if (href) hot.push({ x: x - 1, y: y - 2.2, w: 36, h: pitch, landscape: true, action: { href } }); };
        F('Type', 'Type', 'PF', cA, 0); F('Edition', 'Édition', '2026', cB, 0); // the issuer is the header now; the real page's first field is its two-letter type
        F('Name', 'Nom', PERSON.name, cA, 1); F('Based in', 'Lieu', PERSON.place, cB, 1);
        F('Role', 'Fonction', PERSON.role, cA, 2);
        // the employer is a field of its own, under the role, the way a passport gives every fact its own labelled line
        F('Employer', 'Employeur', PERSON.employer, cA, 3); F('Projects', 'Projets', String(PROJECTS.length).padStart(2, '0'), cB, 3);
        F('Email', 'Courriel', PERSON.email, cA, 4, LINKS.email); F('X handle', 'Compte X', PERSON.x, cB, 4, LINKS.x);
        F('GitHub', null, PERSON.github, cA, 5, LINKS.github); F('Research', 'Recherche', RESEARCH.status, cB, 5); }

      // two-line machine-style band in an OCR-style face, placeholder words only
      ctx.fillStyle = '#16181c';
      ocrLine(ctx, chevronLine(['emad.gg', 'emad']), 6.5, 67.4, cw - 13, 3.5);
      ocrLine(ctx, chevronLine(['hi@emad.gg', 'x/_emadg', 'github/emad-log']), 6.5, 74.6, cw - 13, 3.5);
      hot.push({ x: 4, y: 69, w: cw - 8, h: 7, landscape: true, action: { href: LINKS.github } });
      font(ctx, 500, 1.35, SANS); ctx.fillStyle = '#3e4a6a';
      ctx.fillText('Personal booklet issued by emad.gg. Not a travel document.', 6.5, ch - 3.6);
      // optically variable ink: a small maple leaf printed in a gold that the
      // shader shifts toward green as the page tilts (uv box in main.js)
      ctx.save(); ctx.fillStyle = '#c9a23a'; mapleLeaf(ctx, 112, 57.2, 8); ctx.restore();
      ctx.save(); ctx.beginPath(); ctx.rect(107.5, 52.8, 9, 8.8); ctx.clip(); guillocheBand(ctx, { x0: 107.5, y0: 52.8, w: 9, h: 8.8, lines: 14, amp: 0.6, waves: 3, color: '#8a6a1a', alpha: 0.35, lw: 0.05 }); ctx.restore();
    });
    // (no perforated number here: the polycarbonate leaf is not perforated)
  }, { pxmm: 18 });
}

function drawPhoto(ctx, img, x, y, w, h, { contrast = 1.1, lines = false, k = 14, lift = 0, feather = 0 } = {}) {
  const c = canvas(w * k, h * k), g = c.getContext('2d');
  const sw = img.width * 0.70, sh = sw * h / w;
  const sx = (img.width - sw) / 2, sy = Math.max(0, img.height * 0.04);
  g.drawImage(img, sx, sy, sw, Math.min(sh, img.height - sy), 0, 0, c.width, c.height);
  const d = g.getImageData(0, 0, c.width, c.height), a = d.data;
  for (let i = 0; i < a.length; i += 4) {
    let l = (0.3 * a[i] + 0.59 * a[i + 1] + 0.11 * a[i + 2]) / 255;
    l = Math.min(1, Math.max(0, (l - 0.5) * contrast + 0.52 + lift));
    l = Math.pow(l, 1.05);
    if (l > 0.8) l = 0.8 + (l - 0.8) * 1.6; // the light backdrop goes to page white
    l = Math.min(1, l);
    // laser engraving: a fine line screen whose line width follows the tone
    if (lines) {
      const row = Math.floor(i / 4 / c.width), col = (i / 4) % c.width;
      const s0 = 0.5 + 0.5 * Math.sin((row + 0.35 * Math.sin(col * 0.05)) * Math.PI * 2 / 3.2);
      const eng = l > s0 * 0.9 + 0.05 ? 1 : 0.18;
      l = 0.72 * l + 0.28 * eng * Math.min(1, l * 1.25 + 0.1);
    }
    l = 6 + l * 244;
    a[i] = l * 0.97; a[i + 1] = l * 0.99; a[i + 2] = l * 1.02;
  }
  g.putImageData(d, 0, 0);
  if (feather > 0) { // fade the edges out (transparent = no change under multiply)
    const f = feather * k, mk = canvas(c.width, c.height), mg = mk.getContext('2d');
    mg.filter = `blur(${Math.round(f * 0.5)}px)`; mg.fillStyle = '#000'; mg.fillRect(f * 0.8, f * 0.8, c.width - f * 1.6, c.height - f * 1.6);
    g.globalCompositeOperation = 'destination-in'; g.drawImage(mk, 0, 0); g.globalCompositeOperation = 'source-over';
  }
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.drawImage(c, x, y, w, h);
  ctx.restore();
}

export function pageContents(art) {
  return makePage((ctx, W, H, hot) => {
    artPage(ctx, W, H, art, 'verso');
    const inks = pageInks(art), x = 8.5, w = W - 17, r = x + w, top = 17.5;
    reserve(ctx, x - 3, top - 2.5, w + 6, 82);
    entryHeader(ctx, x, top, w, 'CONTENTS  /  SOMMAIRE', null, inks);
    const row = (name, num, y, big, action) => {
      font(ctx, big ? 600 : 400, big ? 3.7 : 3.05, SANS);
      ctx.fillStyle = big ? DOC_INK : '#2a2e36';
      const nx = big ? x : x + 4.2;
      ctx.fillText(name, nx, y);
      const nw = ctx.measureText(name).width;
      font(ctx, 400, big ? 3.0 : 2.7, OCR); ctx.fillStyle = DOC_BLUE;
      ctx.textAlign = 'right'; ctx.fillText(String(num).padStart(2, '0'), r, y); ctx.textAlign = 'left';
      ctx.save(); ctx.strokeStyle = 'rgba(39,64,156,0.42)'; ctx.setLineDash([0.22, 1.05]); ctx.lineWidth = 0.22; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(nx + nw + 1.8, y - 0.5); ctx.lineTo(r - 6.2, y - 0.5); ctx.stroke(); ctx.restore();
      if (action) hot.push({ x: x - 1, y: y - 4.6, w: w + 2, h: 6.2, action });
    };
    row('Identity', 2, top + 11, true, { section: 'identity' });
    row('Projects', 4, top + 20.5, true, { section: 'projects' });
    ENTRIES.forEach((p, i) => row(p.name, 4 + i, top + 27 + i * 5.6, false, { spread: 2 + Math.floor((i + 1) / 2) }));
    row('Research', 4 + ENTRIES.length, top + 63.6, true, { section: 'research' });
    font(ctx, 400, 2.7, SANS); ctx.fillStyle = '#434a58'; ctx.fillText(`${RESEARCH.name}. ${RESEARCH.status[0] + RESEARCH.status.slice(1).toLowerCase()}.`, x + 4.2, top + 68.9);
    ctx.fillStyle = '#22252b'; ocrLine(ctx, chevronLine(['contents', 'emad', 'gg']), x, top + 76.2, w, 2.05);
    printGrain(ctx, W, H);
    perforation(ctx, W, H, 'verso');
    folio2023(ctx, W, H, 'verso', 3, 'Contents');
    placeName(ctx, W, H, art);
  });
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
}

// Placeholder machine-style line: words joined by '<' and padded with '<'
// fillers to a fixed width. No document type, country code, number or
// check digit, so it is not a machine-readable zone.
export function chevronLine(words, n = 44) {
  let t = words.map((w) => w.toUpperCase().replace(/[^A-Z]/g, '<')).join('<<');
  while (t.length < n) t += '<';
  return t.slice(0, n);
}
function ocrLine(ctx, text, x, y, width, size) {
  font(ctx, 400, size, OCR);
  const pitch = width / text.length;
  // MRZ-style: fixed pitch, centred cells, a slightly heavier double strike
  const prev = ctx.textAlign; ctx.textAlign = 'center';
  for (let i = 0; i < text.length; i++) { const cx = x + (i + 0.5) * pitch; ctx.fillText(text[i], cx, y); ctx.fillText(text[i], cx + size * 0.008, y); }
  ctx.textAlign = prev;
}

// ---------- visa pages ----------

const DOC_BLUE = '#27409c'; // the royal blue the 2023 series prints its folios and labels in
const DOC_INK = '#17191f';  // engraved values
const css = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const deep = (c, k = 0.66) => c.map((v) => Math.round(v * k)); // the same ink, laid heavier
const pageInks = (art) => (art && art.inks) || [[70, 110, 170], [110, 96, 170]];

// A feathered reserve: the scene is printed lighter under the type, with no
// edge, so text reads without a panel being pasted on the page.
function reserve(ctx, x, y, w, h) {
  ctx.save(); ctx.fillStyle = '#fcfbf6';
  for (let k = 0; k < 9; k++) { ctx.globalAlpha = 0.072; roundRect(ctx, x + k * 0.55, y + k * 0.55, w - k * 1.1, h - k * 1.1, 2.4); ctx.fill(); }
  ctx.restore();
}

// Small-caps header between hairlines, in the page's own ink laid heavy.
function entryHeader(ctx, x, y, w, text, right, inks) {
  const ink = css(deep(inks[0], 0.6));
  ctx.fillStyle = ink; font(ctx, 600, 1.6, SANS);
  spaced(ctx, text, x, y + 2.6, 0.26);
  if (right) spaced(ctx, right, x + w, y + 2.6, 0.26, 'right');
  ctx.save(); ctx.strokeStyle = ink; ctx.globalAlpha = 0.75; ctx.lineWidth = 0.13;
  ctx.beginPath(); ctx.moveTo(x, y + 3.9); ctx.lineTo(x + w, y + 3.9); ctx.moveTo(x, y + 4.35); ctx.lineTo(x + w, y + 4.35); ctx.stroke(); ctx.restore();
}

// A field label as the data page prints them: small, mixed case, bilingual.
function entryLabel(ctx, en, fr, x, y) {
  font(ctx, 600, 1.75, SANS); ctx.fillStyle = DOC_BLUE;
  ctx.fillText(fr ? `${en}/${fr}` : en, x, y);
}
// An OCR-style value, struck twice like the data page's engraving.
function entryValue(ctx, val, x, y, size, color = DOC_INK) {
  font(ctx, 400, size, OCR); ctx.fillStyle = color;
  ocrText(ctx, val, x, y, size * 0.02); ocrText(ctx, val, x + size * 0.012, y, size * 0.02);
}

// One project, printed into the page the way the data page prints its
// fields: bilingual labels in the document blue, the name and status in the
// OCR-style face, the description in a plain sans large enough to read on a
// phone, and a two-line machine-style band. Returns the block's bottom and
// the site line's box (the link).
function projectEntry(ctx, x, y, w, p, { header = 'PROJECT ENTRY  /  ENTRÉE DE PROJET', num = null, inks, band }) {
  font(ctx, 500, 3.15, SANS); const what = wrapBalanced(ctx, p.what, w - 1);
  font(ctx, 400, 2.75, SANS); const more = p.more ? wrapBalanced(ctx, p.more, w - 1) : [];
  // The second row of fields: where to find it (a site, linked), who the
  // holder is to it (a role), where its code is, or that there is nothing to
  // open. At most two, each its own labelled field.
  const rows = p.fields ? [p.fields.slice(0, 2), p.fields.slice(2, 4)].filter((r) => r.length) : null;
  const left = rows ? rows[0][0] : p.site ? { en: 'Site', fr: 'Site web', val: p.site, href: p.url }
    : p.kind === 'work' && p.role ? { en: 'Role', fr: 'Fonction', val: p.role }
      : p.access ? { en: 'Access', fr: 'Accès', val: p.access } : null;
  const right = rows ? rows[0][1] || null : p.source ? { en: 'Source', fr: 'Code', val: 'GitHub', href: p.source }
    : p.site && p.role ? { en: 'Role', fr: 'Rôle', val: p.role } : null;
  const h = 19.6 + (left ? 8.8 : 0) + (rows && rows[1] ? 8.8 : 0) + 4.4 + what.length * 4.15 + (more.length ? 0.7 + more.length * 3.7 : 0) + 9.6;
  reserve(ctx, x - 3, y - 2.5, w + 6, h + 4.5);
  entryHeader(ctx, x, y, w, header, num ? `N° ${String(num).padStart(2, '0')}` : null, inks);
  const x2 = x + w * 0.66;
  entryLabel(ctx, 'Name', 'Nom', x, y + 8.4);
  entryValue(ctx, p.name.toUpperCase(), x, y + 14.2, 5.3);
  entryLabel(ctx, 'Status', 'Statut', x2, y + 8.4);
  entryValue(ctx, p.status, x2, y + 12.6, 3.0);
  let yy = y + 19.6; const links = [];
  if (left) {
    for (const [f, fx, fw] of [[left, x, right ? w * 0.62 : w], [right, x2, w - (x2 - x)]]) {
      if (!f) continue;
      entryLabel(ctx, f.en, f.fr, fx, yy);
      entryValue(ctx, f.val.toUpperCase(), fx, yy + 4.1, 3.0, f.href ? '#1c3a8a' : DOC_INK); // (link ink only on what can be opened)
      if (f.href) links.push({ x: fx - 1.5, y: yy - 2.6, w: fw + (fx === x ? 1.5 : 3), h: 8.6, href: f.href });
    }
    yy += 8.8;
  }
  if (rows && rows[1]) {
    for (const [f, fx, fw] of [[rows[1][0], x, w * 0.62], [rows[1][1], x2, w - (x2 - x)]]) {
      if (!f) continue;
      entryLabel(ctx, f.en, f.fr, fx, yy);
      entryValue(ctx, f.val.toUpperCase(), fx, yy + 4.1, 3.0, f.href ? '#1c3a8a' : DOC_INK);
      if (f.href) links.push({ x: fx - 1.5, y: yy - 2.6, w: fw + (fx === x ? 1.5 : 3), h: 8.6, href: f.href });
    }
    yy += 8.8;
  }
  entryLabel(ctx, 'About', 'À propos', x, yy);
  yy += 4.4;
  font(ctx, 500, 3.15, SANS); ctx.fillStyle = DOC_INK;
  what.forEach((l, k) => ctx.fillText(l, x, yy + k * 4.15)); yy += what.length * 4.15;
  if (more.length) { yy += 0.7; font(ctx, 400, 2.75, SANS); ctx.fillStyle = '#2a2e36'; more.forEach((l, k) => ctx.fillText(l, x, yy + k * 3.7)); yy += more.length * 3.7; }
  ctx.fillStyle = '#22252b';
  ocrLine(ctx, chevronLine(band[0]), x, yy + 2.6, w, 2.05);
  ocrLine(ctx, chevronLine(band[1]), x, yy + 5.8, w, 2.05);
  return { bottom: y + h, links };
}

const STAMP_INK = ['#2c4f93', '#5b3d8e', '#1f6b5a', '#8a3b2e', '#245f7a'];

// Paper tooth: a tile of tiny light flecks where the ink skipped the fibres.
let _tooth = null;
function toothTile() {
  if (_tooth) return _tooth;
  const n = 256, c = canvas(n, n), g = c.getContext('2d'), r = rng(4242);
  for (let k = 0; k < 2600; k++) { g.fillStyle = `rgba(255,253,246,${0.25 + r() * 0.6})`; const s = r() < 0.8 ? 1 : 2; g.fillRect(Math.floor(r() * n), Math.floor(r() * n), s, s); }
  return (_tooth = c);
}

// Laser-perforated document number: a dot-matrix string burned through every
// sheet near the top edge. Seen from the back of a leaf it reads mirrored.
const PERF_FONT = {
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'], G: ['01110', '10001', '10000', '10111', '10001', '10001', '01111'],
  0: ['01110', '10001', '10011', '10101', '11001', '10001', '01110'], 1: ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  2: ['01110', '10001', '00001', '00010', '00100', '01000', '11111'], 6: ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
};
function perforation(ctx, W, H, side, text = 'EG202601') {
  // 2023-series scale: a row of large dot-matrix characters across most of
  // the page head, about 7 mm tall
  const p = 1.0, x0 = 15, y0 = 6.4;
  ctx.save();
  let cx = x0;
  for (const ch of text) {
    const gl = PERF_FONT[ch];
    for (let j = 0; j < 7; j++) for (let i = 0; i < 5; i++) if (gl[j][i] === '1') {
      const xr = cx + i * p, x = side === 'verso' ? W - xr : xr, y = y0 + j * p;
      ctx.globalAlpha = 0.5; ctx.fillStyle = '#5a4838'; ctx.beginPath(); ctx.arc(x, y, 0.3, 0, Math.PI * 2); ctx.fill(); // scorched rim
      ctx.globalAlpha = 0.95; ctx.fillStyle = '#2a231d'; ctx.beginPath(); ctx.arc(x - 0.04, y - 0.04, 0.2, 0, Math.PI * 2); ctx.fill(); // the hole's shadowed wall
      ctx.globalAlpha = 0.85; ctx.fillStyle = '#efe9da'; ctx.beginPath(); ctx.arc(x + 0.05, y + 0.06, 0.12, 0, Math.PI * 2); ctx.fill(); // the sheet below, seen through
    }
    cx += 5 * p + 1.5;
  }
  ctx.restore();
}

// A visa page: the spread's scene, already reprinted as pastel security ink
// (engrave.js), under the page's own fine guilloche in the same two inks, a
// guilloche medallion run toward the outer edge, paper fibres and grain.
function artPage(ctx, W, H, art, side = 'recto') {
  const inks = pageInks(art);
  ctx.fillStyle = '#f9f7f1'; ctx.fillRect(0, 0, W, H);
  if (art) {
    ctx.drawImage(art, 0, 0, W, H);
    // the paper's tooth breaks up every tint
    ctx.save(); ctx.globalCompositeOperation = 'screen'; ctx.globalAlpha = 0.2; ctx.scale(1 / PX_PER_MM, 1 / PX_PER_MM); ctx.fillStyle = ctx.createPattern(toothTile(), 'repeat'); ctx.fillRect(0, 0, W * PX_PER_MM, H * PX_PER_MM); ctx.restore();
  }
  securityBackground(ctx, W, H, { c1: css(inks[0]), c2: css(inks[1]), c3: css(inks[0]), seed: 17, density: 3.2, alpha: 0.2, lws: 0.5 });
  { const ox = side === 'verso' ? 6.2 : W - 6.2, oy = H * 0.3, mi = css(deep(side === 'verso' ? inks[0] : inks[1], 0.85));
    rosette(ctx, { cx: ox, cy: oy, R: 6.6, a: 0.75, n: 24, rings: 13, color: mi, alpha: 0.5, lw: 0.055, twist: 0.5 });
    rosette(ctx, { cx: ox, cy: oy, R: 2.8, a: 0.22, n: 12, rings: 9, color: mi, alpha: 0.55, lw: 0.05, twist: 1 }); }
  // paper fibres: a few short, faint coloured and grey hairs in the sheet
  { const fr = rng(777); ctx.save(); ctx.lineCap = 'round'; for (let k = 0; k < 260; k++) { const x = fr() * W, y = fr() * H, a = fr() * Math.PI, L = 0.6 + fr() * 2.2; ctx.strokeStyle = ['#7a8aa0', '#a08a7a', '#6a7ab0', '#b07a8a', '#8a8a80'][k % 5]; ctx.globalAlpha = 0.16 + fr() * 0.2; ctx.lineWidth = 0.03 + fr() * 0.03; ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + Math.cos(a) * L * 0.5 + 0.3, y + Math.sin(a) * L * 0.5, x + Math.cos(a) * L, y + Math.sin(a) * L); ctx.stroke(); } ctx.restore(); }
  const pat = ctx.createPattern(grainTile(), 'repeat');
  ctx.save(); ctx.globalAlpha = 0.045; ctx.globalCompositeOperation = 'multiply'; ctx.scale(0.12, 0.12); ctx.fillStyle = pat; ctx.fillRect(0, 0, W / 0.12, H / 0.12); ctx.restore();
}

// The place the spread shows, as a small imprint line at the foot of its
// left-hand page.
function placeName(ctx, W, H, art) {
  if (!art || !art.place) return;
  ctx.save(); ctx.fillStyle = css(deep(pageInks(art)[0], 0.55)); ctx.globalAlpha = 0.9; font(ctx, 600, 1.5, SANS);
  spaced(ctx, art.place, 8.5, H - 4.4, 0.34);
  ctx.restore();
}

// a light print/paper grain over everything, so stickers and ink stop reading as vector
function printGrain(ctx, W, H) {
  const pat = ctx.createPattern(grainTile(), 'repeat');
  ctx.save(); ctx.globalAlpha = 0.09; ctx.globalCompositeOperation = 'multiply'; ctx.scale(0.06, 0.06); ctx.fillStyle = pat; ctx.fillRect(0, 0, W / 0.06, H / 0.06); ctx.restore();
}

// 2023-series footer: a bold page number, a hairline and the section name in
// spaced caps, all in the document blue, set in the inner half of the page so
// the two folios of a spread face each other across the gutter
// ("14 ---- VISAS | VISAS ---- 15").
function folio2023(ctx, W, H, side, num, labelTxt) {
  const y = H * 0.915, n = String(num), label = labelTxt.toUpperCase(), sq = 0.86, rule = 10.5;
  ctx.save(); ctx.fillStyle = DOC_BLUE; ctx.strokeStyle = DOC_BLUE; ctx.lineWidth = 0.15;
  const numW = (() => { font(ctx, 600, 7.3, SANS); return ctx.measureText(n).width * sq; })();
  const drawNum = (x) => { ctx.save(); ctx.translate(x, y); ctx.scale(sq, 1); font(ctx, 600, 7.3, SANS); ctx.fillText(n, 0, 0); ctx.restore(); };
  font(ctx, 600, 2.3, SANS);
  if (side === 'verso') {
    const x0 = W * 0.47;
    drawNum(x0);
    const r0 = x0 + numW + 1.9;
    ctx.beginPath(); ctx.moveTo(r0, y - 0.1); ctx.lineTo(r0 + rule, y - 0.1); ctx.stroke();
    font(ctx, 600, 2.3, SANS); spaced(ctx, label, r0 + rule + 1.9, y, 0.62);
  } else {
    const x1 = W * 0.53;
    drawNum(x1 - numW);
    const r1 = x1 - numW - 1.9;
    ctx.beginPath(); ctx.moveTo(r1 - rule, y - 0.1); ctx.lineTo(r1, y - 0.1); ctx.stroke();
    font(ctx, 600, 2.3, SANS); spaced(ctx, label, r1 - rule - 1.9, y, 0.62, 'right');
  }
  ctx.restore();
}

export function pageProject(i, side, art) {
  const p = ENTRIES[i], work = p.kind === 'work';
  return makePage((ctx, W, H, hot) => {
    artPage(ctx, W, H, art, side);
    const x = 8.5, w = W - 17, top = 17.5;
    const e = projectEntry(ctx, x, top, w, p, {
      header: work ? 'EMPLOYMENT  /  EMPLOI' : undefined, num: i + 1, inks: pageInks(art),
      band: [[work ? 'work' : 'project', p.name, 'emad', 'gg'], [p.site || p.name, p.status]],
    });
    for (const l of e.links) hot.push({ x: l.x, y: l.y, w: l.w, h: l.h, action: { href: l.href } });
    // Stamps struck in the clear lower half of the page, each at its own
    // angle, and they say how the entry stands: something alive carries two
    // (a round one with its status, a boxed ENTRY); something finished
    // carries its ENTRY and EXIT with their dates; an idea that was shelved
    // gets a single faint strike.
    const m = side === 'recto' ? 1 : -1, cx = W / 2, sy = Math.min(88.5, Math.max(e.bottom + 14, 80));
    const name = p.name.toUpperCase(), rotA = [-0.34, 0.27, -0.12, 0.41, -0.3, 0.22][i % 6], rotB = [0.16, -0.2, 0.24, -0.09, 0.2, -0.17][i % 6];
    const ax = cx + m * (20 + (i % 2) * 3), ay = sy - 1 + (i % 3), bx = cx - m * (17 + (i % 3) * 2), by = sy + 1 - (i % 2) * 2;
    if (p.quiet) {
      inkStamp(ctx, { ink: 0.5, cx: cx + m * 6, cy: sy, size: 25, rot: rotB, color: STAMP_INK[(i + 2) % 5], kind: 'rect', title: p.status, ring: 'PROJECTS \u00b7 TORONTO', line: name, seed: 120 + i });
    } else if (p.from && p.to) {
      inkStamp(ctx, { ink: 0.78, cx: bx, cy: by, size: 25, rot: rotB, color: STAMP_INK[(i + 2) % 5], kind: 'rect', title: 'ENTRY', ring: `${p.from} \u00b7 TORONTO`, line: name, seed: 120 + i });
      inkStamp(ctx, { ink: 0.8, cx: ax, cy: ay, size: 25, rot: rotA, color: STAMP_INK[i % 5], kind: 'rect', title: 'EXIT', ring: `${p.to} \u00b7 TORONTO`, line: name, seed: 90 + i });
    } else {
      inkStamp(ctx, { ink: 0.82, cx: ax, cy: ay, size: 23, rot: rotA, color: STAMP_INK[i % 5], ring: (p.site || p.name).toUpperCase(), title: p.status, sub: 'TORONTO', seed: 90 + i });
      inkStamp(ctx, { ink: 0.78, cx: bx, cy: by, size: 25, rot: rotB, color: STAMP_INK[(i + 2) % 5], kind: 'rect', title: work ? 'WORK' : 'ENTRY', ring: work ? 'EMPLOYMENT \u00b7 TORONTO' : 'PROJECTS \u00b7 TORONTO', line: name, seed: 120 + i });
    }
    printGrain(ctx, W, H);
    perforation(ctx, W, H, side);
    folio2023(ctx, W, H, side, 4 + i, work ? 'Work' : 'Projects');
    if (side === 'verso') placeName(ctx, W, H, art);
  });
}

export function pageResearch(art) {
  return makePage((ctx, W, H, hot) => {
    artPage(ctx, W, H, art, 'recto');
    const e = projectEntry(ctx, 8.5, 17.5, W - 17, RESEARCH,
      { header: 'RESEARCH  /  RECHERCHE', inks: pageInks(art), band: [['research', 'emad', 'gg'], [RESEARCH.name, RESEARCH.status]] });
    for (const l of e.links) hot.push({ x: l.x, y: l.y, w: l.w, h: l.h, action: { href: l.href } });
    printGrain(ctx, W, H);
    perforation(ctx, W, H, 'recto');
    folio2023(ctx, W, H, 'recto', 4 + ENTRIES.length, 'Research');
  });
}

export function pageBlank(side, seed) {
  return makePage((ctx, W, H) => { visaBase(ctx, W, H, 'blank', seed, 0.6); }, { pxmm: 5 });
}

// ---------- cover ----------

// An original eleven-point maple leaf: three-lobed top, two side lobes, a short
// stem; drawn from my own coordinates (y down), centred, `size` mm tall.
function mapleLeafPath(g, cx, cy, size) {
  const R = [[0, -0.5], [0.07, -0.37], [0.15, -0.41], [0.12, -0.17], [0.26, -0.3], [0.29, -0.23], [0.43, -0.27], [0.37, -0.12], [0.45, -0.07],
    [0.24, 0.07], [0.28, 0.15], [0.06, 0.12], [0.035, 0.13], [0.03, 0.42]];
  const pts = R.concat(R.slice().reverse().map(([x, y]) => [-x, y]));
  g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(cx + x * size, cy + y * size) : g.moveTo(cx + x * size, cy + y * size))); g.closePath();
}
function mapleLeaf(g, cx, cy, size) { mapleLeafPath(g, cx, cy, size); g.fill(); }

export const loadCoverFoil = () => loadImage(foilUrl);

// The front cover, after the reference Emad supplied (reference/, the 2023
// Canadian cover from Wikimedia): CANADA / PASSPORT / PASSEPORT top right, the
// single-line maple leaf, the arms lower left, the chip symbol lower right,
// all in one gold foil. `foil` is that artwork as a mask (src/cover-foil.png,
// rasterised from the reference SVG by tools/cover-mask.mjs), so every shape
// is the reference's own path. Here it becomes hot foil debossed into
// pebbled navy leatherette: colour, normal and ORM maps.
export function coverTextures(foil) {
  const k = 14; // px per mm -> 1232 x 1750 (fine foil lines stay sharp)
  const W = COVER_W, H = COVER_H, w = Math.round(W * k), h = Math.round(H * k);
  const n = w * h, m = new Float32Array(n);
  if (foil) {
    const fc = canvas(w, h), fg = fc.getContext('2d', { willReadFrequently: true });
    fg.drawImage(foil, 0, 0, w, h);
    const F = fg.getImageData(0, 0, w, h).data;
    for (let i = 0; i < n; i++) m[i] = F[i * 4] / 255;
  }
  // wear: rubbed corners/edges, faint scuffs, a little foil loss
  const wear = new Float32Array(n);
  {
    const wn = makeNoise(611), wr = rng(612);
    const rr = 3.2 * k, wearN = lowRes(w, h, 4, (x, y) => wn.fbm(x / 40, y / 40, 3)); // smooth noise, sampled coarsely
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const ex = Math.min(x, w - 1 - x), ey = Math.min(y, h - 1 - y);
      let d = Math.min(ex, ey);
      if (ex < rr && ey < rr) d = rr - Math.hypot(rr - ex, rr - ey);
      const nn = wearN(x, y);
      wear[y * w + x] = Math.max(0, 1 - d / (2.2 * k)) * (0.55 + 0.45 * nn) + Math.max(0, nn - 0.32) * 0.35;
    }
    const cg = document.createElement('canvas'); cg.width = w; cg.height = h;
    const sc = cg.getContext('2d'); sc.strokeStyle = '#fff'; sc.lineCap = 'round';
    for (let q = 0; q < 70; q++) {
      const x0 = wr() * w, y0 = wr() * h, a = wr() * Math.PI, L = (2 + wr() * 9) * k;
      sc.globalAlpha = 0.25 + wr() * 0.4; sc.lineWidth = 0.6 + wr() * 1.4;
      sc.beginPath(); sc.moveTo(x0, y0); sc.quadraticCurveTo(x0 + Math.cos(a) * L * 0.5 + wr() * 8, y0 + Math.sin(a) * L * 0.5, x0 + Math.cos(a) * L, y0 + Math.sin(a) * L); sc.stroke();
    }
    const SD = sc.getImageData(0, 0, w, h).data;
    for (let i = 0; i < n; i++) {
      wear[i] = Math.min(1, wear[i] + SD[i * 4] / 255 * 0.18);
      // foil loss specks where worn
      if (m[i] > 0 && wn.n2((i % w) / 3.1, Math.floor(i / w) / 3.1) > 0.93 - wear[i] * 0.3) m[i] *= 0.75;
    }
  }
  const mBlur = boxBlur(boxBlur(m, w, h, 2), w, h, 2);

  // pebble grain (tileable worley)
  const T = 384, { f1, f2 } = worleyTile(T, 62, 3); // ~0.45 mm pebbles: a fine, tight grain
  const nz = makeNoise(17);
  const grainH = new Float32Array(T * T);
  for (let i = 0; i < T * T; i++) {
    const edge = Math.min(1, (f2[i] - f1[i]) / 0.38);
    grainH[i] = Math.pow(edge, 0.4) * (1 - 0.55 * f1[i] * f1[i]); // rounded pebble tops, crisp valleys
  }
  const Hh = new Float32Array(n), lowN = lowRes(w, h, 8, (x, y) => nz.n2(x / 90, y / 90));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    const g = grainH[(y % T) * T + (x % T)];
    const low = lowN(x, y) * 0.25;
    // hot foil is pressed into the leatherette: a shallow debossed channel
    // whose floor keeps a trace of the pebble grain
    Hh[i] = 0.72 * g * (1 - m[i]) + 0.1 * g * m[i] + low * (1 - m[i]) - m[i] * 2.2 + (mBlur[i] - m[i]) * 1.4;
  }
  const color = canvas(w, h), orm = canvas(w, h), normal = canvas(w, h);
  const cI = color.getContext('2d').createImageData(w, h);
  const oI = orm.getContext('2d').createImageData(w, h);
  const nI = normal.getContext('2d').createImageData(w, h);
  const strength = 2.2;
  const navy = [0x10, 0x1e, 0x2f]; // the reference's navy (#172c49 once lit): deep, a little toward teal, near black in shade
  const gold = [250, 206, 56]; // one yellow-gold foil for everything, as on the reference
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, o = i * 4;
    const xl = x > 0 ? i - 1 : i, xr = x < w - 1 ? i + 1 : i;
    const yu = y > 0 ? i - w : i, yd = y < h - 1 ? i + w : i;
    let nx = -(Hh[xr] - Hh[xl]) * strength, ny = (Hh[yd] - Hh[yu]) * strength, nzv = 1;
    const L = Math.hypot(nx, ny, nzv); nx /= L; ny /= L; nzv /= L;
    nI.data[o] = (nx * 0.5 + 0.5) * 255; nI.data[o + 1] = (ny * 0.5 + 0.5) * 255; nI.data[o + 2] = (nzv * 0.5 + 0.5) * 255; nI.data[o + 3] = 255;
    const g = grainH[(y % T) * T + (x % T)];
    const shade = 0.9 + 0.12 * g + 0.16 * wear[i]; // corners and edges only just rubbed: a book that is carried, not battered
    const fb = m[i], fc = 1 - fb;
    // where the foil drops into the cover its edges sit in shadow
    const lip = Math.max(0, mBlur[i] - m[i]) * 1.3 + Math.max(0, m[i] - mBlur[i]) * 0.9; // a crisp foil edge, less dark halo
    for (let c = 0; c < 3; c++) cI.data[o + c] = ((navy[c] * shade + (52 - navy[c]) * 0.16 * wear[i]) * fc + gold[c] * fb * (0.94 + 0.08 * g)) * (1 - 0.45 * Math.min(1, lip));
    cI.data[o + 3] = 255;
    // Foil is a thin metal layer over grain: mostly mirror, but enough of a
    // diffuse yellow that it reads as gold from every angle, not only where
    // a light happens to be reflected.
    const rough = (0.84 - 0.1 * g - 0.22 * wear[i]) * fc + (0.24 + 0.12 * wear[i]) * fb;
    oI.data[o] = 255; oI.data[o + 1] = rough * 255; oI.data[o + 2] = fb * 0.72 * 255; oI.data[o + 3] = 255;
  }
  color.getContext('2d').putImageData(cI, 0, 0);
  orm.getContext('2d').putImageData(oI, 0, 0);
  normal.getContext('2d').putImageData(nI, 0, 0);

  // plain grain tile for the back cover / spine
  const tileN = canvas(T, T), tI = tileN.getContext('2d').createImageData(T, T);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const i = y * T + x, o = i * 4;
    const l = grainH[y * T + ((x + T - 1) % T)], r = grainH[y * T + ((x + 1) % T)];
    const u = grainH[((y + T - 1) % T) * T + x], d = grainH[((y + 1) % T) * T + x];
    let nx = -(r - l) * strength, ny = (d - u) * strength, nzv = 1; const L = Math.hypot(nx, ny, nzv);
    tI.data[o] = (nx / L * 0.5 + 0.5) * 255; tI.data[o + 1] = (ny / L * 0.5 + 0.5) * 255; tI.data[o + 2] = (nzv / L * 0.5 + 0.5) * 255; tI.data[o + 3] = 255;
  }
  tileN.getContext('2d').putImageData(tI, 0, 0);
  return { color, orm, normal, grainNormalTile: tileN, tileMM: T / k };
}

// A smooth field evaluated on a coarse grid and read back bilinearly: the
// cover's wear and low undulation have no detail finer than the grid, so a
// per-pixel evaluation was a couple of million noise calls for nothing.
function lowRes(w, h, step, fn) {
  const gw = Math.ceil(w / step) + 2, gh = Math.ceil(h / step) + 2, g = new Float32Array(gw * gh);
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) g[j * gw + i] = fn(i * step, j * step);
  return (x, y) => {
    const fx = x / step, fy = y / step, i = fx | 0, j = fy | 0, u = fx - i, v = fy - j, o = j * gw + i;
    const a = g[o] + (g[o + 1] - g[o]) * u, b = g[o + gw] + (g[o + gw + 1] - g[o + gw]) * u;
    return a + (b - a) * v;
  };
}

function boxBlur(src, w, h, r) {
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h), d = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    let s = 0;
    for (let x = -r; x <= r; x++) s += src[y * w + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) {
      tmp[y * w + x] = s / d;
      s += src[y * w + Math.min(w - 1, x + r + 1)] - src[y * w + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0;
    for (let y = -r; y <= r; y++) s += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = s / d;
      s += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
    }
  }
  return out;
}

// Paper micro-normal and polycarbonate lamination waviness.
export function paperNormalTile() {
  const n = 256, c = canvas(n, n), ctx = c.getContext('2d'), img = ctx.createImageData(n, n);
  const nz = makeNoise(77), r = rng(4);
  const hgt = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    // tileable by sampling on a torus-ish blend
    const u = x / n, v = y / n;
    const f = (a, b) => nz.fbm(a * 8, b * 8, 3);
    const h0 = f(u, v) * (1 - u) * (1 - v) + f(u - 1, v) * u * (1 - v) + f(u, v - 1) * (1 - u) * v + f(u - 1, v - 1) * u * v;
    hgt[y * n + x] = h0 + (r() - 0.5) * 0.08;
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const o = (y * n + x) * 4;
    const dx = hgt[y * n + (x + 1) % n] - hgt[y * n + (x + n - 1) % n];
    const dy = hgt[((y + 1) % n) * n + x] - hgt[((y + n - 1) % n) * n + x];
    let nx = -dx * 1.6, ny = dy * 1.6, nzv = 1; const L = Math.hypot(nx, ny, nzv);
    img.data[o] = (nx / L * 0.5 + 0.5) * 255; img.data[o + 1] = (ny / L * 0.5 + 0.5) * 255; img.data[o + 2] = (nzv / L * 0.5 + 0.5) * 255; img.data[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

// Normal map for the data page clear coat: lamination waviness plus the
// tactile relief of the laser-engraved type and portrait (ink is raised).
export function reliefNormal(src, { scale = 0.36, ink = 0.45 } = {}) {
  const w = Math.round(src.width * scale), h = Math.round(src.height * scale);
  const c = canvas(w, h), g = c.getContext('2d');
  g.drawImage(src, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data, hgt = new Float32Array(w * h), nz = makeNoise(303);
  for (let i = 0; i < w * h; i++) {
    const l = (0.3 * d[i * 4] + 0.59 * d[i * 4 + 1] + 0.11 * d[i * 4 + 2]) / 255;
    const x = i % w, y = (i / w) | 0;
    hgt[i] = Math.max(0, 0.55 - l) * ink + nz.fbm(x / (w / 2), y / (h / 2), 2) * 2 + 0.12 * nz.n2(x / 18, y / 70);
  }
  const img = g.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, o = i * 4;
    const dx = hgt[y * w + Math.min(w - 1, x + 1)] - hgt[y * w + Math.max(0, x - 1)];
    const dy = hgt[Math.min(h - 1, y + 1) * w + x] - hgt[Math.max(0, y - 1) * w + x];
    let nx = -dx, ny = dy, nzv = 1; const L = Math.hypot(nx, ny, nzv);
    img.data[o] = (nx / L * 0.5 + 0.5) * 255; img.data[o + 1] = (ny / L * 0.5 + 0.5) * 255; img.data[o + 2] = (nzv / L * 0.5 + 0.5) * 255; img.data[o + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}

export function polyWaveNormal() {
  const n = 256, c = canvas(n, n), ctx = c.getContext('2d'), img = ctx.createImageData(n, n);
  const nz = makeNoise(303);
  const hgt = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) hgt[y * n + x] = nz.fbm(x / 120, y / 90, 2) + 0.04 * nz.n2(x / 14, y / 60);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const o = (y * n + x) * 4;
    const dx = hgt[y * n + Math.min(n - 1, x + 1)] - hgt[y * n + Math.max(0, x - 1)];
    const dy = hgt[Math.min(n - 1, y + 1) * n + x] - hgt[Math.max(0, y - 1) * n + x];
    let nx = -dx * 2.2, ny = dy * 2.2, nzv = 1; const L = Math.hypot(nx, ny, nzv);
    img.data[o] = (nx / L * 0.5 + 0.5) * 255; img.data[o + 1] = (ny / L * 0.5 + 0.5) * 255; img.data[o + 2] = (nzv / L * 0.5 + 0.5) * 255; img.data[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

// Edge strip texture: x = position along page height (top at x=0),
// y = across sheet thickness. Optional thumb-index colour band.
export function edgeTexture(base, tabId) {
  const w = 512, h = 16, c = canvas(w, h), ctx = c.getContext('2d');
  ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
  // handled edges: faint grey-brown grime and uneven tone along the cut
  { const r = rng(tabId ? tabId.length * 7 : 3); for (let k = 0; k < 220; k++) { ctx.globalAlpha = 0.04 + r() * 0.08; ctx.fillStyle = r() < 0.5 ? '#8a7f6e' : '#6f7a80'; ctx.fillRect(r() * w, 0, 1 + r() * 12, h); } ctx.globalAlpha = 1; }
  const t = tabId && TABS[tabId];
  if (t) { ctx.fillStyle = t.color; ctx.fillRect(t.from * w, 0, (t.to - t.from) * w, h); }
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, 'rgba(60,52,42,0.42)'); g.addColorStop(0.26, 'rgba(60,52,42,0)');
  g.addColorStop(0.74, 'rgba(60,52,42,0)'); g.addColorStop(1, 'rgba(60,52,42,0.42)'); // sheet lines, kept below the contrast that aliases into a braid
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  return c;
}

export function loadImage(url) {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
}

export function tex(c, { srgb = true, aniso = 8, repeat = null } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  t.needsUpdate = true;
  return t;
}
