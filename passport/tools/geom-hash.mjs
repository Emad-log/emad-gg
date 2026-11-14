// Dev only: a fingerprint of the book's geometry (every sheet's positions,
// normals and vertex colours) through a set of poses. An optimisation of
// src/book.js that is meant to change nothing must print the same lines.
//   node tools/geom-hash.mjs
import * as THREE from 'three';
import { createHash } from 'node:crypto';
import { Book, DIM } from '../src/book.js';

const m = new THREE.MeshBasicMaterial();
const leaves = Array.from({ length: 1 + DIM.nPaper }, () => [m, m, m]);
const book = new Book({ cover: [m, m, m], back: [m, m, m], leaves });
const sheets = [book.front, book.back, ...book.leaves];
const print = (name) => {
  book.update();
  const h = createHash('sha256');
  for (const s of sheets) for (const a of ['position', 'normal', 'color']) { const arr = s.geo.attributes[a].array; h.update(Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength)); }
  console.log(name.padEnd(34), h.digest('hex').slice(0, 20));
};
const set = (cover, ps, bends = {}, twists = {}) => { book.cover.p = cover; book.cover.bend = bends.c || 0; book.cover.twist = twists.c || 0; book.turn.forEach((T, i) => { T.p = ps[i] || 0; T.bend = bends[i] || 0; T.twist = twists[i] || 0; }); };
set(0, []); print('closed');
set(0.4, [], { c: 0.05 }); print('cover opening');
set(1, []); print('identity');
set(1, [0.45], { 0: 0.06 }); print('data card turning');
set(1, [0.62], { 0: -0.04 }); print('data card past half');
set(1, [1, 0.3], { 1: 0.7 }); print('leaf 1 turning');
set(1, [1, 1, 0.55], { 2: 0.8 }, { 2: 0.3 }); print('leaf 2 turning, twisted');
set(1, [1, 1, 0.97, 0.4, 0], { 2: -0.1, 3: 0.6 }); print('two leaves in the air');
set(1, [1, 1, 1, 0.035], { 3: 0.17 }); print('corner peek');
set(1, [1, 1, 1, 1]); print('last spread');
set(0.5, [0.5, 0.5, 0.5, 0.5], { c: 0.03, 0: 0.05, 1: 0.5, 2: -0.5, 3: 0.2 }, { 1: -0.2 }); print('everything mid-air');
