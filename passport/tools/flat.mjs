// Dev only: save page / cover textures flat (no 3D) for quick print review.
//   npx vite --port 5190 &
//   node tools/flat.mjs <outDir> page[,page...] [maxWidth]
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';

const out = process.argv[2] || 'shots/flat';
const pages = (process.argv[3] || 'p1').split(',');
const maxW = +(process.argv[4] || 0);
const U = process.env.FLAT_URL || 'http://127.0.0.1:5190/tools/flat.html';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
for (const name of pages) {
  const p = await browser.newPage();
  p.on('pageerror', (e) => console.log('  [error]', name, e.message));
  await p.goto(`${U}?page=${name}`);
  await p.waitForFunction(() => window.__done, null, { timeout: 180000 });
  const { url, ms, w, h } = await p.evaluate((maxW) => {
    let c = document.getElementById('out');
    if (maxW && c.width > maxW) { const d = document.createElement('canvas'); d.width = maxW; d.height = Math.round(c.height * maxW / c.width); const g = d.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, d.width, d.height); c = d; }
    return { url: c.toDataURL('image/png'), ms: window.__ms, w: c.width, h: c.height };
  }, maxW);
  writeFileSync(`${out}/${name}.png`, Buffer.from(url.split(',')[1], 'base64'));
  console.log(name, `${w}x${h}`, `${ms} ms`);
  await p.close();
}
await browser.close();
