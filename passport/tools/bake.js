// Dev only (never built): draws every page of the passport, exactly as the
// browser used to at load, so tools/bake.mjs can save them as images.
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
await Promise.all(specs.map((s) => document.fonts.load(s)));
const portrait = await TX.loadPortrait(pfpUrl);
const artCache = {};
const art = (kind, seed) => artCache[kind] || (artCache[kind] = spreadArt(kind, seed, TX.PAGE_W, TX.PAGE_H, 12));

// name -> page ({ canvas, hot, W, H }); the order is the order the site loads them in
const data = TX.pageData(portrait);
const PAGES = {
  insideFront: TX.pageInsideFront(),
  data,
  contents: TX.pageContents(art('niagara', 3).verso),
  p0: TX.pageProject(0, 'recto', art('niagara', 3).recto),
  p1: TX.pageProject(1, 'verso', art('quebec', 8).verso),
  p2: TX.pageProject(2, 'recto', art('quebec', 8).recto),
  p3: TX.pageProject(3, 'verso', art('rooftops', 13).verso),
  p4: TX.pageProject(4, 'recto', art('rooftops', 13).recto),
  p5: TX.pageProject(5, 'verso', art('peggys', 21).verso),
  research: TX.pageResearch(art('peggys', 21).recto),
  insideBack: TX.pageInsideBack(),
  blankR: TX.pageBlank('recto', 70),
  blankV: TX.pageBlank('verso', 71),
};
// the data page laminate's relief (a normal map): lossless
const relief = TX.reliefNormal(data.canvas);

const b64 = (blob) => new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result.split(',')[1]); r.readAsDataURL(blob); });
const blobOf = (c, type, q) => new Promise((res) => c.toBlob(res, type, q));
// a 1/24 scale preview of each page, inlined in the manifest: what a page shows
// until its image arrives (a soft blur of itself, not a blank sheet)
const thumbOf = (c) => {
  const t = document.createElement('canvas'); t.width = 44; t.height = Math.round(c.height * 44 / c.width);
  const g = t.getContext('2d'); g.imageSmoothingQuality = 'high';
  // step down by halves: one big reduction aliases the fine line work
  let src = c;
  while (src.width > t.width * 2) { const h = document.createElement('canvas'); h.width = Math.ceil(src.width / 2); h.height = Math.ceil(src.height / 2); const hg = h.getContext('2d'); hg.imageSmoothingQuality = 'high'; hg.drawImage(src, 0, 0, h.width, h.height); src = h; }
  g.drawImage(src, 0, 0, t.width, t.height);
  return t.toDataURL('image/webp', 0.55);
};
const HIDDEN = ['insideBack', 'blankR', 'blankV'];
const shrink = (c, k) => { const t = document.createElement('canvas'); t.width = Math.round(c.width / k); t.height = Math.round(c.height / k); const g = t.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, t.width, t.height); return t; };
// Each image is saved as horizontal strips of at most `stripPx` pixels: the
// site hands a page to the GPU one strip per frame, so no frame carries a
// whole page (the data page is 14 MB of pixels).
const strips = async (c, base, type, q, stripPx, files) => {
  const n = Math.max(1, Math.ceil(c.width * c.height / stripPx)), rows = Math.ceil(c.height / n), parts = [];
  for (let i = 0, y = 0; y < c.height; i++, y += rows) {
    const h = Math.min(rows, c.height - y), t = document.createElement('canvas'); t.width = c.width; t.height = h;
    t.getContext('2d').drawImage(c, 0, y, c.width, h, 0, 0, c.width, h);
    const file = `${base}.${i}.webp`;
    files[file] = await b64(await blobOf(t, type, q));
    parts.push({ file, y, h });
  }
  return parts;
};
window.__bake = async (quality, stripPx) => {
  const out = { pages: {}, files: {} };
  for (const [name, pg] of Object.entries(PAGES)) {
    // pages no turn ever uncovers (the blank leaves, the back lining) only show
    // as slivers at the fore-edge: a quarter of the resolution, a sixteenth of the memory
    const c = HIDDEN.includes(name) ? shrink(pg.canvas, 4) : pg.canvas;
    out.pages[name] = { W: pg.W, H: pg.H, w: c.width, h: c.height, parts: await strips(c, name, 'image/webp', quality, stripPx, out.files), hot: pg.hot, thumb: thumbOf(pg.canvas) };
  }
  out.relief = { w: relief.width, h: relief.height, parts: await strips(relief, 'data-relief', 'image/webp', 1, stripPx, out.files) }; // quality 1 = lossless
  return out;
};
window.__png = async (name) => b64(await blobOf(PAGES[name].canvas, 'image/png'));
window.__ready = true;
