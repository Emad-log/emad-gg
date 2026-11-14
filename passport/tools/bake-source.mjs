// What the baked pages (src/baked/) are drawn from. tools/bake.mjs records a
// hash of these files in src/baked/pages.json and the build compares it, so a
// change to the pages can never ship with last week's images.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

export const QUALITY = 0.82;
export const STRIP_PX = 0.8e6; // pixels per strip: a page of 1056 x 1500 is two strips, the data page four
export const SOURCES = ['src/content.js', 'src/textures.js', 'src/engrave.js', 'src/security.js', 'src/noise.js', 'src/portrait.png', 'tools/bake.js', 'tools/bake-source.mjs'];
export function sourceHash(root) {
  const h = createHash('sha256');
  for (const f of SOURCES) { h.update(f); h.update(readFileSync(root + f)); }
  return h.digest('hex').slice(0, 16);
}
