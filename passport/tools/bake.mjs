// Dev only: bake every page of the passport into src/baked/ (WebP images and
// a manifest of their link regions). The site loads these instead of drawing
// its pages in the visitor's browser, where drawing them took seconds of main
// thread time and stalled page turns. Run after any change to the pages'
// content or printing (src/content.js, textures.js, engrave.js, security.js)
// and commit the result; `npm run build` runs it first.
//   node tools/bake.mjs [quality 0..1] [outDir] [--png name,name]
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { mkdirSync, writeFileSync, readdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { QUALITY, STRIP_PX, sourceHash } from './bake-source.mjs';

const args = process.argv.slice(2), pngAt = args.indexOf('--png');
const pngs = pngAt >= 0 ? args.splice(pngAt, 2)[1].split(',') : [];
const quality = +(args[0] || QUALITY);
const root = fileURLToPath(new URL('..', import.meta.url)), out = args[1] ? args[1].replace(/\/?$/, '/') : root + 'src/baked/';
// Chrome wraps each WebP in the extended container to carry an sRGB colour
// profile. The pages are sRGB anyway: keep the image, drop the wrapping
// (half the bytes of every preview).
function bare(buf) {
  if (buf.toString('latin1', 12, 16) !== 'VP8X') return buf;
  const keep = [];
  for (let o = 12; o + 8 <= buf.length; ) {
    const cc = buf.toString('latin1', o, o + 4), n = buf.readUInt32LE(o + 4), end = o + 8 + n + (n & 1);
    if (cc === 'ALPH' || cc === 'ANIM') return buf;
    if (cc === 'VP8 ' || cc === 'VP8L') keep.push(buf.subarray(o, end));
    o = end;
  }
  if (keep.length !== 1) return buf;
  const head = Buffer.alloc(12); head.write('RIFF', 0, 'latin1'); head.writeUInt32LE(4 + keep[0].length, 4); head.write('WEBP', 8, 'latin1');
  return Buffer.concat([head, keep[0]]);
}
const server = await createServer({ root, server: { port: 5193, strictPort: false, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const port = server.httpServer.address().port;
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
try {
  const p = await browser.newPage();
  p.on('pageerror', (e) => { console.error('[bake error]', e.message); process.exitCode = 1; });
  await p.goto(`http://127.0.0.1:${port}/tools/bake.html`);
  await p.waitForFunction(() => window.__ready, null, { timeout: 300000 });
  const res = await p.evaluate(([q, px]) => window.__bake(q, px), [quality, +(process.env.STRIP_PX || STRIP_PX)]);
  mkdirSync(out, { recursive: true });
  for (const f of readdirSync(out)) rmSync(out + f);
  let total = 0;
  for (const [name, b64] of Object.entries(res.files)) { const buf = bare(Buffer.from(b64, 'base64')); writeFileSync(out + name, buf); total += buf.length; }
  for (const pg of Object.values(res.pages)) pg.thumb = 'data:image/webp;base64,' + bare(Buffer.from(pg.thumb.split(',')[1], 'base64')).toString('base64');
  for (const n of pngs) writeFileSync(out + n + '.png', Buffer.from(await p.evaluate((k) => window.__png(k), n), 'base64'));
  // `source` ties the bake to what it was drawn from: the build refuses a stale one
  writeFileSync(out + 'pages.json', JSON.stringify({ source: sourceHash(root), quality, relief: res.relief, pages: res.pages }, null, 1) + '\n');
  console.log(`${Object.keys(res.files).length} files, ${Math.round(total / 1024)} KB, quality ${quality}`);
} finally {
  await browser.close();
  await server.close();
}
