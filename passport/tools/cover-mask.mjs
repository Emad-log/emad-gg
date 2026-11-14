// Dev only: rasterise the reference cover (reference/canadian-passport-cover.svg,
// from Wikimedia) into the foil mask the cover textures are built from, so
// the wording, leaf line, arms and chip symbol are the reference's own paths.
// Run once (and again only if the reference changes); commit src/cover-foil.png.
//   node tools/cover-mask.mjs
import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const W = 1232, H = 1750, SS = 2; // the cover texture's size (88 x 125 mm at 14 px/mm), supersampled
const svg = readFileSync(new URL('../reference/canadian-passport-cover.svg', import.meta.url));
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
const p = await browser.newPage();
const url = await p.evaluate(async ([b64, W, H, SS]) => {
  const img = new Image();
  await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = 'data:image/svg+xml;base64,' + b64; });
  const big = document.createElement('canvas'); big.width = W * SS; big.height = H * SS;
  const g = big.getContext('2d'); g.drawImage(img, 0, 0, big.width, big.height);
  const d = g.getImageData(0, 0, big.width, big.height), a = d.data;
  // foil = how yellow a pixel is between the cover's navy (23,44,73) and its yellow (251,221,20)
  for (let i = 0; i < a.length; i += 4) {
    const m = Math.max(0, Math.min(1, (Math.min(a[i], a[i + 1]) - a[i + 2] + 50) / 251)) * (a[i + 3] / 255);
    a[i] = a[i + 1] = a[i + 2] = Math.round(m * 255); a[i + 3] = 255;
  }
  g.putImageData(d, 0, 0);
  const out = document.createElement('canvas'); out.width = W; out.height = H;
  const og = out.getContext('2d'); og.imageSmoothingQuality = 'high'; og.drawImage(big, 0, 0, W, H);
  return out.toDataURL('image/png');
}, [svg.toString('base64'), W, H, SS]);
await browser.close();
const tmp = new URL('../src/cover-foil.rgba.png', import.meta.url).pathname, dst = new URL('../src/cover-foil.png', import.meta.url).pathname;
writeFileSync(tmp, Buffer.from(url.split(',')[1], 'base64'));
// 8-bit greyscale, optimised
execFileSync('python3', ['-c', `from PIL import Image; import os; Image.open(${JSON.stringify(tmp)}).convert('L').save(${JSON.stringify(dst)}, optimize=True); os.remove(${JSON.stringify(tmp)})`]);
console.log('wrote src/cover-foil.png');
