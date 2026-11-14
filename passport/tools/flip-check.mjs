// Dev only: does a turning leaf ever pass through its neighbours? (no WebGL)
// Steps every turn at 60 fps with the same motion as main.js and reports the
// worst clearance between the turning leaf and the sheets it lies against.
//   node tools/flip-check.mjs [--verbose]
import * as THREE from 'three';
import { Book, DIM } from '../src/book.js';

const verbose = process.argv.includes('--verbose');
const m = new THREE.MeshBasicMaterial();
const mk = () => new Book({ cover: [m, m, m], back: [m, m, m], leaves: Array.from({ length: 1 + DIM.nPaper }, () => [m, m, m]) });
const ease = (q) => (q < 0.5 ? 4 * q * q * q : 1 - Math.pow(-2 * q + 2, 3) / 2);
const STIFF = (k) => (k === 0 ? 0.1 : k === 1 ? 0.1 : 0.9);
const turnable = (book, k) => (k === 0 ? book.cover : book.turn[k - 1]);
const sheetOf = (book, k) => (k === 0 ? book.front : book.leaves[k - 1]);

// How far does sheet B's visible face (fb: 0 front, 1 back) stand ABOVE sheet
// A where A lies over it? Seen from above (the camera looks down the book's
// z axis in this cross-section), B should be hidden wherever A spans the same
// x: any positive value is B showing through A. Adjacent sheets do overlap
// inside the gutter ramp by construction, so depth order is what matters.
function poke(A, B, fb, sMin = 0.08) {
  const pa = A.geo.attributes.position.array, pb = B.geo.attributes.position.array;
  const NUa = A.NU + 1, NUb = B.NU + 1, offB = fb ? B.gridN : 0;
  let worst = -Infinity, at = null;
  const rows = [0, 2, 5, 8, Math.floor(A.NR / 2), A.NR - 9, A.NR - 6, A.NR - 3, A.NR - 1];
  for (const j of rows) {
    const jb = Math.min(B.NR - 1, j);
    for (let q = 1; q < NUb; q++) {
      const sB = B.sArr[jb * NUb + q]; if (sB < sMin) continue;
      const b = (offB + jb * NUb + q) * 3, xB = pb[b], zB = pb[b + 2];
      // A's topmost z at xB, over both of its faces
      let zA = -Infinity;
      for (const off of [0, A.gridN]) for (let i = 0; i < NUa - 1; i++) {
        const a0 = (off + j * NUa + i) * 3, a1 = a0 + 3, x0 = pa[a0], x1 = pa[a1];
        if ((xB - x0) * (xB - x1) > 0 || x0 === x1) continue;
        const z = pa[a0 + 2] + (pa[a1 + 2] - pa[a0 + 2]) * (xB - x0) / (x1 - x0);
        if (z > zA) zA = z;
      }
      if (zA === -Infinity) continue; // A does not lie over this point: B is rightly visible
      const d = zB - zA;
      if (d > worst) { worst = d; at = { row: j, s: +sB.toFixed(2), x: +xB.toFixed(2) }; }
    }
  }
  return { worst: worst === -Infinity ? -1 : worst, at };
}

function run(label, S, dir, { twist = 0, phone = false, style = 'tap' } = {}) {
  const book = mk();
  const set = (s) => { for (let k = 0; k <= 5; k++) { const T = turnable(book, k); T.p = k < s ? 1 : 0; T.bend = 0; T.twist = 0; } };
  set(S);
  const k = dir > 0 ? S : S - 1, T = turnable(book, k), L = sheetOf(book, k);
  const from = dir > 0 ? 0 : 1, to = 1 - from;
  const full = (k === 0 ? 1.0 : k === 1 ? 0.8 : 0.95) * (phone ? 0.82 : 1), frames = Math.round(full * 60);
  let worst = -Infinity, info = null;
  for (let f = 0; f <= frames; f++) {
    const q = f / frames, e = ease(q);
    T.p = from + (to - from) * e;
    if (style === 'tap') T.bend = dir * STIFF(k) * Math.sin(Math.PI * e) * (1 - 1.55 * e);
    else { const qq = dir > 0 ? T.p : 1 - T.p; T.bend = dir * STIFF(k) * Math.sin(Math.PI * qq) * 1.1; T.twist = dir * (k === 1 ? 0.06 : 0.42) * twist * Math.sin(Math.PI * Math.min(1, qq * 1.3)); }
    if (f === frames) { T.bend = 0; T.twist = 0; }
    book.update();
    // the page under it on the right (front face up), the page under it on the left (back face up)
    const right = k + 1 <= DIM.nPaper + 1 ? sheetOf(book, k + 1) : book.back, left = k === 0 ? null : sheetOf(book, k - 1);
    const checks = [['right', poke(L, right, 0)]];
    if (left) checks.push(['left', poke(L, left, 1)]);
    for (const [side, c] of checks) {
      if (verbose && c.worst > 0.0005) console.log(`  ${label} f${f} p=${T.p.toFixed(3)} bend=${T.bend.toFixed(3)} ${side} shows through by ${c.worst.toFixed(4)} at`, c.at);
      if (c.worst > worst) { worst = c.worst; info = { frame: f, p: +T.p.toFixed(3), side, ...c.at }; }
    }
  }
  const through = worst > 0.0005;
  console.log(`${label.padEnd(34)} page beneath stands ${worst.toFixed(4)} cm above the leaf`, through ? '  <-- SHOWS THROUGH' : '', JSON.stringify(info));
  return through ? 1 : 0;
}

let bad = 0;
for (const S of [1, 2, 3, 4]) { if (run(`tap forward  spread ${S}->${S + 1}`, S, 1)) bad++; }
for (const S of [2, 3, 4, 5]) { if (run(`tap backward spread ${S}->${S - 1}`, S, -1)) bad++; }
if (run('cover open   0->1', 0, 1)) bad++;
if (run('cover close  1->0', 1, -1)) bad++;
for (const tw of [-1, 1]) for (const S of [2, 3]) { if (run(`drag fwd  ${S}->${S + 1} twist ${tw}`, S, 1, { style: 'drag', twist: tw })) bad++; if (run(`drag back ${S + 1}->${S} twist ${tw}`, S + 1, -1, { style: 'drag', twist: tw })) bad++; }
// and the general case: any position, any bend of either sign, any twist a hand
// or a spring release can leave in the leaf
{
  let worst = -Infinity, info = null, n = 0;
  for (const S of [2, 3, 4]) for (const k of [S]) {
    const book = mk();
    for (let q = 0; q <= 5; q++) { const T = turnable(book, q); T.p = q < S ? 1 : 0; T.bend = 0; T.twist = 0; }
    const T = turnable(book, k), L = sheetOf(book, k);
    for (const p of [0, 0.002, 0.005, 0.01, 0.02, 0.04, 0.07, 0.1, 0.9, 0.93, 0.96, 0.98, 0.99, 0.995, 0.998, 1]) for (const bend of [-1, -0.5, -0.2, -0.05, 0, 0.05, 0.2, 0.5, 1]) for (const tw of [-0.42, 0, 0.42]) {
      T.p = p; T.bend = bend * STIFF(k); T.twist = tw; book.update(); n++;
      for (const [side, c] of [['right', poke(L, sheetOf(book, k + 1), 0)], ['left', poke(L, sheetOf(book, k - 1), 1)]]) if (c.worst > worst) { worst = c.worst; info = { S, p, bend, tw, side, ...c.at }; }
    }
  }
  const through = worst > 0.0005; if (through) bad++;
  console.log(`sweep of ${n} poses near lift-off and landing: page beneath stands ${worst.toFixed(4)} cm above the leaf`, through ? '  <-- SHOWS THROUGH' : '', JSON.stringify(info));
}
console.log(bad ? `${bad} case(s) show the page beneath through the turning leaf` : 'no pose shows the page beneath through the turning leaf');
process.exit(bad ? 1 : 0);
