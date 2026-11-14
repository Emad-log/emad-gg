// Dev only: CPU cost of the book geometry during a page turn (no WebGL).
//   node tools/bench-turn.mjs [path/to/another/book.js]
import * as THREE from 'three';
import { pathToFileURL } from 'node:url';
const { Book, DIM } = await import(process.argv[2] ? pathToFileURL(process.argv[2]).href : '../src/book.js');

const m = new THREE.MeshBasicMaterial();
const leaves = Array.from({ length: 1 + DIM.nPaper }, () => [m, m, m]);
const book = new Book({ cover: [m, m, m], back: [m, m, m], leaves });
const time = (frame) => { const N = 240; for (let i = 0; i < 60; i++) frame(i); const t0 = performance.now(); for (let i = 0; i < N; i++) frame(i); return ((performance.now() - t0) / N).toFixed(2); };
// a paper leaf turning: only that leaf changes shape
book.cover.p = 1; book.turn[0].p = 1; book.turn[1].p = 1; book.update();
const leaf = (twist) => (i) => { const p = (i % 60) / 59; book.turn[2].p = p; book.turn[2].bend = 0.8 * Math.sin(Math.PI * p); book.turn[2].twist = twist * Math.sin(Math.PI * p); book.update(); };
console.log('ms per frame, turning one leaf (no twist):', time(leaf(0)));
console.log('ms per frame, turning one leaf (twist)   :', time(leaf(0.3)));
// the data card turning: the whole right-hand stack lifts as it comes off, so every sheet changes shape
book.turn.forEach((T) => { T.p = 0; T.bend = 0; T.twist = 0; }); book.update();
console.log('ms per frame, turning the data card      :', time((i) => { const p = (i % 60) / 59; book.turn[0].p = p; book.turn[0].bend = 0.08 * Math.sin(Math.PI * p); book.update(); }));
// the cover opening: every page's gutter shading changes
console.log('ms per frame, opening the cover          :', time((i) => { const p = (i % 60) / 59; book.turn[0].p = 0; book.turn[0].bend = 0; book.cover.p = p; book.update(); }));
