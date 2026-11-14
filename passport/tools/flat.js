// Dev only (never built): draws page / cover textures flat, without the 3D
// scene, so print work can be reviewed in seconds instead of minutes.
//   npx vite --port 5190   then   /tools/flat.html?page=p1
//   pages: cover, coverN, coverORM, data, insideFront, insideBack, contents,
//          p0..p5, research, blank, spread2..spread5
import '@fontsource/jost/latin-300.css';
import '@fontsource/jost/latin-400.css';
import '@fontsource/jost/latin-500.css';
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import '@fontsource/ibm-plex-mono/latin-500.css';
import '@fontsource/newsreader/latin-400.css';
import '@fontsource/newsreader/latin-600.css';
import '@fontsource/b612-mono/latin-400.css';
import * as TX from '../src/textures.js';
import pfpUrl from '../src/portrait.png';
import { spreadArt } from '../src/engrave.js';

const specs = ['300 20px Jost', '400 20px Jost', '500 20px Jost', '400 20px Inter', '500 20px Inter', '600 20px Inter', '400 20px "IBM Plex Mono"', '500 20px "IBM Plex Mono"', '400 20px Newsreader', '600 20px Newsreader', '400 20px "B612 Mono"'];
await Promise.all(specs.map((s) => document.fonts.load(s).catch(() => null)));

const q = new URLSearchParams(location.search), name = q.get('page') || 'p1';
const artCache = {};
const art = (kind, seed) => artCache[kind] || (artCache[kind] = spreadArt(kind, seed, TX.PAGE_W, TX.PAGE_H, 12));
const SPREADS = { 2: ['niagara', 3], 3: ['quebec', 8], 4: ['rooftops', 13], 5: ['peggys', 21] };
const PAGES = {
  contents: () => TX.pageContents(art('niagara', 3).verso),
  p0: () => TX.pageProject(0, 'recto', art('niagara', 3).recto),
  p1: () => TX.pageProject(1, 'verso', art('quebec', 8).verso),
  p2: () => TX.pageProject(2, 'recto', art('quebec', 8).recto),
  p3: () => TX.pageProject(3, 'verso', art('rooftops', 13).verso),
  p4: () => TX.pageProject(4, 'recto', art('rooftops', 13).recto),
  p5: () => TX.pageProject(5, 'verso', art('peggys', 21).verso),
  research: () => TX.pageResearch(art('peggys', 21).recto),
  blank: () => TX.pageBlank('recto', 70),
  insideFront: () => TX.pageInsideFront(),
  insideBack: () => TX.pageInsideBack(),
};
const LEFT = { 2: 'contents', 3: 'p1', 4: 'p3', 5: 'p5' }, RIGHT = { 2: 'p0', 3: 'p2', 4: 'p4', 5: 'research' };

const t0 = performance.now();
let out;
if (name === 'cover' || name === 'coverN' || name === 'coverORM') {
  const c = TX.coverTextures(await TX.loadCoverFoil());
  out = name === 'cover' ? c.color : name === 'coverN' ? c.normal : c.orm;
} else if (name === 'felt' || name === 'feltN') {
  const { makeDesk } = await import('../src/desk.js');
  const m = makeDesk(8, q.has('small')).top.material;
  out = name === 'felt' ? m.map.image : m.normalMap.image;
} else if (name === 'data') {
  out = TX.pageData(await TX.loadPortrait(pfpUrl)).canvas;
} else if (name.startsWith('spread')) {
  // both pages of a spread side by side, as they lie in the open book
  const s = +name.slice(6), l = PAGES[LEFT[s]]().canvas, r = PAGES[RIGHT[s]]().canvas;
  out = document.createElement('canvas'); out.width = l.width + r.width; out.height = l.height;
  const g = out.getContext('2d'); g.drawImage(l, 0, 0); g.drawImage(r, l.width, 0);
} else if (name === 'identity') {
  // the identity spread as read: book turned 90 degrees, facing page above the data page
  const a = TX.pageInsideFront().canvas, b = TX.pageData(await TX.loadPortrait(pfpUrl)).canvas;
  const k = a.height / b.height * (TX.PAGE_H / TX.COVER_H), bw = Math.round(b.height * k), bh = Math.round(b.width * k);
  out = document.createElement('canvas'); out.width = a.height; out.height = a.width + bh;
  const g = out.getContext('2d'); g.fillStyle = '#222'; g.fillRect(0, 0, out.width, out.height);
  // verso (cover inside): canvas (x, y) -> content rotated a quarter turn
  g.save(); g.translate(0, 0); g.rotate(Math.PI / 2); g.translate(0, -a.height); g.drawImage(a, 0, 0); g.restore();
  g.save(); g.translate((out.width - bw) / 2, a.width); g.rotate(Math.PI / 2); g.translate(0, -bw); g.drawImage(b, 0, 0, bh, bw); g.restore();
} else {
  out = PAGES[name]().canvas;
}
window.__ms = Math.round(performance.now() - t0);
out.id = 'out'; out.style.cssText = 'display:block;max-width:100vw';
document.body.appendChild(out);
window.__done = true;
