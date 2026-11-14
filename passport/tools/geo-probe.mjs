// Prints the cross-section of the open book near the gutter (debug aid).
import * as THREE from 'three';
import { Book } from '../src/book.js';

const m = new THREE.MeshBasicMaterial();
const mats = { cover: [m, m, m], back: [m, m, m], leaves: Array.from({ length: 19 }, () => [m, m, m]) };
const b = new Book(mats);
const spread = Number(process.argv[2] || 3);
b.cover.p = spread > 0 ? 1 : 0;
for (let i = 0; i < spread - 1; i++) b.turn[i].p = 1;
b.update();
const show = (name, sh) => {
  const pos = sh.geo.attributes.position.array; const j = Math.floor(sh.NR / 2);
  const out = [];
  for (let i = 0; i <= 12; i++) { const v = j * (sh.NU + 1) + i; out.push(`(${pos[v * 3].toFixed(3)},${(pos[v * 3 + 2] + b.offset.z).toFixed(3)})`); }
  console.log(name.padEnd(10), out.join(' '));
};
show('front', b.front); show('back', b.back);
const top = spread - 1;
if (top >= 1) show(`L${top - 1} left`, b.leaves[top - 1]);
show(`L${top} right`, b.leaves[top]);
show('L18', b.leaves[18]);
console.log('S', b.S.toFixed(3), 'Lc', b.Lc.toFixed(3), 'offset', b.offset.z.toFixed(3));
