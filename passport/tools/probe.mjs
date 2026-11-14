// Dev only: a few quick 3D stills from one browser session, for iterating on
// a change without the full capture.
//   node tools/probe.mjs <outDir> shots=closed:0,identity:1,s3:3,s3left:3:-1 w=1440 h=900 dpr=1 q=nodof url=http://127.0.0.1:5190/
// Each shot is name:spread[:focus[:turnK/p/bend[:pointerX/pointerY]]]; q adds query flags.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const out = process.argv[2] || 'shots/probe';
const a = Object.fromEntries(process.argv.slice(3).map((s) => { const i = s.indexOf('='); return [s.slice(0, i), s.slice(i + 1)]; }));
const w = +(a.w || 1440), h = +(a.h || 900), dpr = +(a.dpr || 1);
const U = a.url || 'http://127.0.0.1:5190/';
const shots = (a.shots || 'closed:0').split(',').map((s) => { const [name, spread, focus, turn, ptr] = s.split(':'); return { name, spread: +spread, focus: +(focus || 0), turn: turn || '', ptr: ptr || '' }; });
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome',
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, hasTouch: w < 700 });
const p = await ctx.newPage();
p.setDefaultTimeout(900000);
p.on('pageerror', (e) => console.log('  [error]', e.message));
p.on('console', (c) => { if (c.type() === 'error' && !/404/.test(c.text())) console.log('  [console]', c.text()); });
const t0 = Date.now();
await p.goto(U + '?still' + (a.q ? '&' + a.q.split(',').join('&') : ''));
await p.waitForFunction(() => window.__passport && window.__passport.ready(), null, { timeout: 900000 });
console.log('ready', Date.now() - t0, 'ms', 'boot marks (ms since navigation):', JSON.stringify(await p.evaluate(() => window.__passport.boot || null)));
for (const s of shots) {
  await p.evaluate(([sp, f, turn, ptr]) => {
    const P = window.__passport;
    window.__freeze = false;
    P.setSpread(sp); P.setFocus(f);
    if (turn) { const [k, pp, b] = turn.split('/').map(Number); P.setTurn(k, pp, b || 0); window.__freeze = true; }
    if (P.setPointer) { const [x, y] = ptr ? ptr.split('/').map(Number) : [0, 0]; P.setPointer(x, y, !!ptr); }
  }, [s.spread, s.focus, s.turn, s.ptr]);
  for (let i = 0; i < 3; i++) { await p.waitForTimeout(400); await p.screenshot({ type: 'jpeg', quality: 10 }); }
  await p.screenshot({ path: `${out}/${s.name}.png` });
  console.log('saved', s.name, Date.now() - t0, 'ms');
}
await browser.close();
