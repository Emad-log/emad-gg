// Capture stills of the passport. Usage:
//   npm run build && npx vite preview --port 4174 &
//   node tools/shoot.mjs [outDir] [baseUrl]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const out = process.argv[2] || 'shots/latest';
const U = process.argv[3] || 'http://127.0.0.1:4174/';
const only = process.env.ONLY ? process.env.ONLY.split(',') : null;
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome',
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const errs = [];

async function page(w, h, dpr = 1, q = '') {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, hasTouch: w < 700 });
  const p = await ctx.newPage();
  p.setDefaultTimeout(420000); // SwiftShader on a loaded box can take minutes per frame
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (c) => { if (c.type() === 'error' || c.type() === 'info') console.log('  [console]', c.text()); });
  await p.goto(U + q);
  await p.waitForFunction(() => window.__passport && window.__passport.ready() && window.__passport.loaded(), null, { timeout: 600000 }); // (every page image in: a still must not catch a preview)
  return p;
}
const settle = (p, ms = 1500) => p.waitForTimeout(ms);
async function state(p, fn, arg) { await p.evaluate(fn, arg); await settle(p, 700); await p.screenshot({ type: 'jpeg', quality: 10 }); await settle(p, 600); await p.screenshot({ type: 'jpeg', quality: 10 }); await settle(p, 300); }

const want = (n) => !only || only.includes(n);

// Still pages are shared: one browser page per viewport takes every still of
// that size in turn (a fresh page per still spent most of a capture booting).
const Q = '?still' + (process.env.Q || '');
const clean = (p) => p.evaluate(() => { window.__freeze = false; const P = window.__passport; if (P.setPointer) P.setPointer(0, 0, false); P.setFocus(0); });

const D1 = ['closed', 'opening', 'identity', 'turn', 'project', 'spreads', 'flip', 'peek', 'glare'];
if (D1.some(want)) {
  const p = await page(1440, 900, 1, Q);
  const shot = async (name, fn, arg, clip) => { await clean(p); await state(p, fn, arg); await p.screenshot({ path: `${out}/${name}.png`, ...(clip ? { clip } : {}) }); };
  if (want('closed')) await shot('closed-1440', () => { window.__passport.setSpread(0); });
  if (want('opening')) await shot('opening-1440', () => { window.__passport.setSpread(0); window.__passport.setTurn(0, 0.42, 0.12); window.__freeze = true; });
  if (want('identity')) await shot('identity-1440', () => { window.__passport.setSpread(1); });
  if (want('turn')) await shot('mid-turn-1440', () => { window.__passport.setSpread(2); window.__passport.setTurn(2, 0.45, 0.5, 0.22); window.__freeze = true; });
  if (want('project')) await shot('project-spread-1440', () => { window.__passport.setSpread(3); });
  // every scenery spread, for review (Niagara/contents, Moraine Lake, Peggy's Cove)
  if (want('spreads')) for (const s of [2, 4, 5]) await shot(`spread-${s}-1440`, (s) => { window.__passport.setSpread(s); }, s);
  if (want('flip')) {
    // one page through its turn, frame by frame, for the gutter shadow: it
    // must fade and narrow with the lift, never pop
    const frames = [[0, 0], [0.035, 0.17], [0.1, 0.5], [0.25, 0.75], [0.5, 0.9], [0.75, 0.6], [0.95, 0.2]];
    for (let i = 0; i < frames.length; i++) await shot(`flip-${i}`, ([pp, b]) => { window.__passport.setSpread(3); window.__passport.setTurn(3, pp, b); }, frames[i], { x: 140, y: 60, width: 1160, height: 780 });
  }
  if (want('peek')) {
    // hover peek on both pages of a project spread: the lifted leaf must hide
    // the pages under it (it used to sink into the stack and show them)
    for (const [side, k, pp, bend] of [['right', 3, 0.035, 0.175], ['left', 2, 0.965, -0.175]])
      await shot(`hover-peek-${side}-1440`, ([k, pp, bend]) => { window.__passport.setSpread(3); window.__passport.setTurn(k, pp, bend); window.__freeze = true; }, [k, pp, bend]);
  }
  if (want('glare')) {
    // the glare follows the pointer: three cursor positions over the data
    // page, one over the cover foil, one over a paper spread
    for (const [name, s, x, y] of [['identity-a', 1, -0.35, -0.2], ['identity-b', 1, 0.0, -0.45], ['identity-c', 1, 0.32, -0.3], ['cover', 0, -0.4, -0.05], ['paper', 3, -0.3, 0.1]]) {
      await clean(p);
      await state(p, ([s, x, y]) => { window.__passport.setSpread(s); window.__passport.setPointer(x, y); }, [s, x, y]);
      await p.screenshot({ path: `${out}/glare-${name}.png` });
    }
  }
  await p.context().close();
}
const D2 = ['gutter', 'edge', 'thumb'];
if (D2.some(want)) {
  const p = await page(1440, 900, 2, Q);
  const shot = async (name, fn, arg, clip) => { await clean(p); await state(p, fn, arg); await p.screenshot({ path: `${out}/${name}.png`, clip }); };
  if (want('gutter')) await shot('gutter-zoom', () => { window.__passport.setSpread(3); }, null, { x: 630, y: 330, width: 200, height: 300 });
  if (want('edge')) await shot('foreedge-zoom', () => { window.__passport.setSpread(0); }, null, { x: 560, y: 680, width: 440, height: 190 }); // the closed book's lower corner: the page block between the covers
  if (want('thumb')) await shot('thumb-zoom', () => { window.__passport.setSpread(1); }, null, { x: 780, y: 560, width: 400, height: 340 });
  await p.context().close();
}
const P1 = ['identity390', 'project390', 'phonebars', 'pages390'];
if (P1.some(want)) {
  // phone framing: centred in the visible screen in every state, at full
  // height, a short Safari-with-bars height, and with simulated opaque bars
  for (const [h, q, tag] of [[844, '', '844'], [664, '', '664'], [844, '&vv=50,130', '844bars']]) {
    if (tag !== '844' && !want('phonebars')) continue;
    const p = await page(390, h, 2, Q + q);
    const shot = async (name, s, f) => { await clean(p); await state(p, ([s, f]) => { window.__passport.setSpread(s); window.__passport.setFocus(f); }, [s, f]); await p.screenshot({ path: `${out}/${name}.png` }); };
    if (tag === '844' && want('identity390')) await shot('identity-390', 1, 0);
    if (tag === '844' && want('project390')) await shot('project-spread-390', 3, 0);
    if (want('phonebars')) for (const [name, s, f] of [['closed', 0, 0], ['identity', 1, 0], ['identity-zoom', 1, 1], ['glance', 3, 0], ['zoom-left', 3, -1], ['zoom-right', 3, 1]]) await shot(`phone-${tag}-${name}`, s, f);
    // every printed page as a phone reads it (zoomed onto the page): contents, the entries, research
    if (tag === '844' && want('pages390')) for (const [s, f, n] of [[2, -1, 3], [2, 1, 4], [3, -1, 5], [3, 1, 6], [4, -1, 7], [4, 1, 8], [5, -1, 9], [5, 1, 10]]) await shot(`phone-page-${String(n).padStart(2, '0')}`, s, f);
    await p.context().close();
  }
}
if (want('interact')) {
  // drag, keys, tap-a-link, reduced motion
  const p = await page(1440, 900, 1, '');
  await p.waitForTimeout(2500);
  console.log('stays closed', JSON.stringify(await p.evaluate(() => window.__passport.state())));
  await p.mouse.click(720, 450);
  await p.waitForFunction(() => window.__passport.state().cover === 1 && !window.__passport.state().anims, null, { timeout: 420000 });
  console.log('after click-to-open', JSON.stringify(await p.evaluate(() => window.__passport.state())));
  // identity view is turned 90 deg: fore-edge at the bottom; drag the data page upward
  await p.mouse.move(720, 700); await p.mouse.down();
  for (let i = 1; i <= 12; i++) { await p.mouse.move(720, 700 - i * 40); await p.waitForTimeout(30); }
  await p.screenshot({ path: `${out}/drag-mid.png` });
  await p.mouse.up();
  await p.waitForFunction(() => !window.__passport.state().anims, null, { timeout: 420000 });
  console.log('after drag', JSON.stringify(await p.evaluate(() => window.__passport.state())));
  await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight');
  await p.waitForFunction(() => !window.__passport.state().anims, null, { timeout: 300000 });
  console.log('after 3x ArrowRight', JSON.stringify(await p.evaluate(() => window.__passport.state())));
  await p.keyboard.press('ArrowLeft');
  await p.waitForFunction(() => !window.__passport.state().anims, null, { timeout: 300000 });
  console.log('after ArrowLeft', JSON.stringify(await p.evaluate(() => window.__passport.state())));
  // the section labels are keyboard-only: focus one and press Enter
  await p.focus('.tab[data-id="identity"]'); await p.keyboard.press('Enter');
  await p.waitForFunction(() => !window.__passport.state().anims, null, { timeout: 300000 });
  console.log('after Identity tab', JSON.stringify(await p.evaluate(() => window.__passport.state())));
  // tap the right page (forward)
  await p.evaluate(() => { window.__opened = []; window.open = (u) => { window.__opened.push(u); }; });
  await p.mouse.click(720, 560);
  await p.waitForTimeout(300);
  await p.waitForFunction(() => !window.__passport.state().anims, null, { timeout: 300000 });
  console.log('after tap', JSON.stringify(await p.evaluate(() => window.__passport.state())), 'opened', JSON.stringify(await p.evaluate(() => window.__opened)));
  await p.context().close();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const r = await ctx.newPage();
  r.setDefaultTimeout(420000);
  await r.goto(U);
  await r.waitForFunction(() => window.__passport && window.__passport.ready() && window.__passport.loaded(), null, { timeout: 240000 });
  await r.waitForTimeout(300);
  console.log('reduced motion start', JSON.stringify(await r.evaluate(() => window.__passport.state())));
  await r.keyboard.press('ArrowRight');
  await r.waitForTimeout(150);
  console.log('reduced motion turning', JSON.stringify(await r.evaluate(() => window.__passport.state())));
  await ctx.close();
}
if (want('links')) {
  const p = await page(1440, 900, 1, '?still');
  await state(p, () => { window.__passport.setSpread(1); window.__opened = []; window.open = (u) => { window.__opened.push(u); }; });
  await p.screenshot({ path: `${out}/links-identity.png` });
  // find where each link sits in the current pose, then click it on a fresh identity spread
  const found = {};
  for (let y = 420; y <= 860; y += 10) for (let x = 420; x <= 1100; x += 12) {
    const k = await p.evaluate(([x, y]) => { const r = window.__passport.pick(x, y); return r && r.link && r.link.href; }, [x, y]);
    if (k) (found[k] = found[k] || []).push([x, y]);
  }
  // click the centre of each link's region, not its first-found edge point
  // a link can have several regions (field + machine band): click the middle of the densest one
  for (const k of Object.keys(found)) { const pts = found[k]; let best = pts[0], bn = -1; for (const p of pts) { const n = pts.filter((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 18).length; if (n > bn) { bn = n; best = p; } } const cl = pts.filter((q) => Math.hypot(q[0] - best[0], q[1] - best[1]) < 30); found[k] = [Math.round(cl.reduce((a, p) => a + p[0], 0) / cl.length), Math.round(cl.reduce((a, p) => a + p[1], 0) / cl.length)]; }
  console.log('link positions', JSON.stringify(found));
  for (const [x, y] of Object.values(found)) {
    await p.evaluate(() => window.__passport.setSpread(1)); await p.waitForTimeout(1200);
    await p.mouse.move(x, y); await p.mouse.down(); await p.waitForTimeout(60); await p.mouse.up(); await p.waitForTimeout(300);
  }
  const opened = await p.evaluate(() => window.__opened);
  const need = ['mailto:hi@emad.gg', 'https://x.com/_emadg', 'https://github.com/Emad-log'];
  console.log('identity links opened', JSON.stringify(opened), need.every((u) => opened.includes(u)) ? 'ALL OK' : 'MISSING ' + need.filter((u) => !opened.includes(u)).join(' '));
  await state(p, () => { window.__passport.setSpread(3); });
  await p.screenshot({ path: `${out}/links-s3.png` });
  await p.context().close();
}
if (want('phone')) {
  // thumb interaction at 390 px: tap to open, swipe to turn, nothing under the book
  const p = await page(390, 844, 2, '');
  await p.waitForTimeout(2500);
  console.log('phone stays closed', JSON.stringify(await p.evaluate(() => window.__passport.state())));
  await p.touchscreen.tap(195, 380);
  await p.waitForFunction(() => window.__passport.state().cover === 1 && !window.__passport.state().anims, null, { timeout: 420000 });
  console.log('phone after tap-to-open', JSON.stringify(await p.evaluate(() => window.__passport.state())));
  await p.waitForTimeout(1500);
  await p.screenshot({ path: `${out}/phone-open-390.png` });
  // real touch swipes (touch pointers, no hover afterwards), as a phone sends them
  const cdp = await p.context().newCDPSession(p);
  const swipe = async (x0, x1, y) => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y }] });
    for (let i = 1; i <= 8; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + (x1 - x0) * i / 8, y }] }); await p.waitForTimeout(20); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  await swipe(320, 80, 400);
  await p.waitForFunction(() => !window.__passport.state().anims, null, { timeout: 420000 });
  console.log('phone after swipe left', JSON.stringify(await p.evaluate(() => window.__passport.state())));
  // page focus: the spread holds whole for a moment, then the camera glides onto the left page
  const settled = (f) => p.waitForFunction((f) => { const s = window.__passport.state(); return !s.anims && s.pending === null && Math.abs(s.focus - f) < 0.02 && s.cam < 0.02; }, f, { timeout: 300000 }); // the camera has stopped, not just the focus
  await p.screenshot({ path: `${out}/phone-glance-390.png` });
  await settled(-1); await p.waitForTimeout(1500);
  console.log('phone page focus left', JSON.stringify(await p.evaluate(() => window.__passport.state())));
  await p.screenshot({ path: `${out}/phone-page-left-390.png` });
  await swipe(320, 80, 400); await settled(1); await p.waitForTimeout(1500);
  console.log('phone swipe across to right page', JSON.stringify(await p.evaluate(() => window.__passport.state())));
  await p.screenshot({ path: `${out}/phone-page-right-390.png` });
  await swipe(320, 80, 400);
  await p.waitForFunction(() => window.__passport.state().target === 3 && !window.__passport.state().anims, null, { timeout: 240000 });
  await settled(-1); await p.waitForTimeout(1500);
  console.log('phone next spread, left page', JSON.stringify(await p.evaluate(() => window.__passport.state())));
  await p.screenshot({ path: `${out}/phone-project-page-390.png` });
  await p.touchscreen.tap(195, 660); await settled(0); await p.waitForTimeout(1500);
  console.log('phone tap to see whole spread', JSON.stringify(await p.evaluate(() => window.__passport.state())));
  await p.screenshot({ path: `${out}/phone-project-spread-390.png` });
  await p.touchscreen.tap(300, 420); await settled(1);
  console.log('phone tap right page to zoom', JSON.stringify(await p.evaluate(() => window.__passport.state())));
  await swipe(70, 310, 400); await settled(-1);
  console.log('phone swipe back across', JSON.stringify(await p.evaluate(() => window.__passport.state())));
  await swipe(70, 310, 400);
  await p.waitForFunction(() => !window.__passport.state().anims && window.__passport.state().target === 2, null, { timeout: 240000 });
  console.log('phone swipe back to previous spread', JSON.stringify(await p.evaluate(() => window.__passport.state())));
  await settled(1); // going back lands on the right page
  await swipe(70, 310, 400); await settled(-1);
  await swipe(70, 310, 400);
  await p.waitForFunction(() => !window.__passport.state().anims, null, { timeout: 420000 });
  console.log('phone after swipe right', JSON.stringify(await p.evaluate(() => window.__passport.state())));
  // hold the identity page part-way through a turn (drag up: the spread is turned 90 degrees), then let go
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 195, y: 640 }] });
  for (let i = 1; i <= 10; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 195, y: 640 - i * 26 }] }); await p.waitForTimeout(30); }
  await p.waitForTimeout(2500);
  console.log('phone holding mid-turn', JSON.stringify(await p.evaluate(() => window.__passport.state())));
  await p.screenshot({ path: `${out}/phone-hold-mid-turn-390.png` });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await p.waitForFunction(() => !window.__passport.state().anims, null, { timeout: 240000 });
  console.log('phone released', JSON.stringify(await p.evaluate(() => window.__passport.state())));
  // device tilt moves the glare: synthetic orientation events
  for (const [b, g, name] of [[30, 0, 'a'], [30, 14, 'b']]) {
    for (let q = 0; q < 6; q++) { await p.evaluate(([b, g]) => window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: b, gamma: g })), [b, g]); await p.waitForTimeout(120); }
    await p.waitForTimeout(1200);
    console.log('phone tilt', name, JSON.stringify(await p.evaluate(() => window.__passport.tilt())));
    await p.screenshot({ path: `${out}/phone-tilt-${name}-390.png` });
  }
  console.log('phone chrome visible', await p.evaluate(() => { const c = document.getElementById('caption').getBoundingClientRect(); return c.width > 2 || document.querySelectorAll('.pg').length > 0; }));
  await p.context().close();
}
if (want('live')) {
  // real timeline: auto-open within about a second
  const p = await page(1440, 900, 1, '');
  await p.waitForTimeout(700);
  await p.screenshot({ path: `${out}/live-0700ms.png` });
  await p.waitForTimeout(1500);
  await p.screenshot({ path: `${out}/live-2200ms.png` });
  await p.keyboard.press('ArrowRight');
  // (on the software renderer 450 ms is one frame and the cover has not moved yet: wait for the turn itself)
  await p.waitForFunction(() => window.__passport.state().cover > 0.3, null, { timeout: 420000 });
  await p.screenshot({ path: `${out}/live-turning.png` });
  await p.context().close();
}
await browser.close();
console.log('errors:', errs.length ? errs : 'none');
