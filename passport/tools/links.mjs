// Dev only: every link printed in the book. Opens each spread, scans the
// screen for link regions, and reports where each link sits and that a click
// in the middle of it opens that link and nothing else.
//   node tools/links.mjs <url>
import { chromium } from 'playwright';
import { ENTRIES, LINKS } from '../src/content.js';

const U = process.argv[2] || 'http://127.0.0.1:4174/';
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 1000, height: 640 }, deviceScaleFactor: 0.5 });
const p = await ctx.newPage(); p.setDefaultTimeout(900000);
p.on('pageerror', (e) => console.log('[error]', e.message));
await p.goto(U + '?still');
await p.waitForFunction(() => window.__passport && window.__passport.ready());
await p.evaluate(() => { window.__opened = []; window.open = (u) => { window.__opened.push(u); }; });
// what each spread should link to (entry i is on page 4 + i; spread 2 holds entry 0, spread 3 entries 1 and 2, ...)
const want = { 1: Object.values(LINKS), 2: [], 3: [], 4: [], 5: [] };
ENTRIES.forEach((e, i) => { const s = 2 + Math.floor((i + 1) / 2); if (e.url) want[s].push(e.url); if (e.source) want[s].push(e.source); });
let bad = 0;
for (const s of [1, 2, 3, 4, 5]) {
  await p.evaluate((s) => window.__passport.setSpread(s), s);
  for (let i = 0; i < 4; i++) { await p.waitForTimeout(350); await p.screenshot({ type: 'jpeg', quality: 10 }); }
  const pts = await p.evaluate(() => { const o = {}; for (let y = 20; y < 630; y += 3) for (let x = 20; x < 990; x += 4) { const r = window.__passport.pick(x, y); const h = r && r.link && r.link.href; if (h) (o[h] = o[h] || []).push([x, y]); } return o; });
  const found = Object.keys(pts), missing = want[s].filter((u) => !found.includes(u)), extra = found.filter((u) => !want[s].includes(u));
  const opened = [];
  for (const [href, list] of Object.entries(pts)) {
    // click the point nearest the middle of the region
    const cx = list.reduce((a, q) => a + q[0], 0) / list.length, cy = list.reduce((a, q) => a + q[1], 0) / list.length;
    const [x, y] = list.reduce((b, q) => (Math.hypot(q[0] - cx, q[1] - cy) < Math.hypot(b[0] - cx, b[1] - cy) ? q : b));
    await p.evaluate(() => { window.__opened.length = 0; });
    if (href.startsWith('mailto:')) { opened.push(href + ' (mail link: not clicked)'); continue; }
    await p.mouse.click(x, y); await p.waitForTimeout(250);
    const got = await p.evaluate(() => window.__opened.slice());
    opened.push(got.length === 1 && got[0] === href ? href : `${href} -> opened ${JSON.stringify(got)} !!`);
    if (!(got.length === 1 && got[0] === href)) bad++;
    await p.evaluate((s) => window.__passport.setSpread(s), s); await p.waitForTimeout(300);
  }
  if (missing.length || extra.length) bad++;
  console.log(`spread ${s}: ${found.length} link(s)${opened.length ? ': ' + opened.join(', ') : ''}${missing.length ? ' | MISSING ' + missing.join(' ') : ''}${extra.length ? ' | UNEXPECTED ' + extra.join(' ') : ''}`);
}
console.log(bad ? `${bad} problem(s)` : 'every printed link is where it should be and opens what it says; nothing else is a link');
await browser.close();
process.exit(bad ? 1 : 0);
