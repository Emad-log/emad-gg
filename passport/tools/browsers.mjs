// Dev only: the same site in more than one browser engine. For each engine
// that is installed (Chrome, Firefox, WebKit): does it boot without errors,
// which way does it decode the page images, and do the identity spread and a
// project spread come out the right way up and complete? Each engine is also
// run with ?nobitmap, which forces the <img> path that browsers without a
// working flipped ImageBitmap take (Safari before 17).
//   node tools/browsers.mjs <url> <outDir> [chrome,firefox,webkit]
import { chromium, firefox, webkit } from 'playwright';
import { mkdirSync } from 'node:fs';

const U = process.argv[2] || 'http://127.0.0.1:4174/', out = process.argv[3] || 'shots/browsers';
const only = (process.argv[4] || 'chrome,firefox,webkit').split(',');
mkdirSync(out, { recursive: true });
const engines = {
  chrome: () => chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }),
  firefox: () => firefox.launch({ firefoxUserPrefs: { 'webgl.force-enabled': true, 'webgl.disabled': false } }),
  webkit: () => webkit.launch(),
};
for (const name of only) {
  let browser;
  try { browser = await engines[name](); } catch (e) { console.log(`${name}: cannot launch here (${String(e.message).split('\n')[0].slice(0, 80)})`); continue; }
  for (const mode of process.env.LIVE_ONLY ? [] : ['', 'nobitmap']) {
    const ctx = await browser.newContext({ viewport: { width: 1000, height: 640 }, deviceScaleFactor: 1 });
    const p = await ctx.newPage(); p.setDefaultTimeout(900000);
    const errs = [];
    p.on('pageerror', (e) => errs.push(e.message));
    p.on('console', (c) => { if (c.type() === 'error' && !/404|favicon/.test(c.text())) errs.push(c.text()); });
    const t0 = Date.now();
    try {
      await p.goto(U + '?still' + (mode ? '&' + mode : ''));
      await p.waitForFunction(() => window.__passport && window.__passport.ready(), null, { timeout: 900000 });
      const info = await p.evaluate(async () => ({ loader: await window.__passport.loader(), unfilled: window.__passport.unfilled(), webgl: (() => { const g = document.createElement('canvas').getContext('webgl2'); const e = g && g.getExtension('WEBGL_debug_renderer_info'); return g ? (e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'webgl2') : 'none'; })() }));
      for (const [tag, s] of [['identity', 1], ['spread3', 3]]) {
        await p.evaluate((s) => window.__passport.setSpread(s), s);
        for (let i = 0; i < 3; i++) { await p.waitForTimeout(500); await p.screenshot({ type: 'jpeg', quality: 10 }); }
        await p.screenshot({ path: `${out}/${name}${mode ? '-' + mode : ''}-${tag}.png` });
      }
      console.log(`${name}${mode ? ' ?' + mode : ''}: ready in ${Math.round((Date.now() - t0) / 1000)} s, pages decoded as ${info.loader}, missing pages ${JSON.stringify(info.unfilled)}, ${String(info.webgl).slice(0, 50)}, errors: ${errs.length ? JSON.stringify(errs.slice(0, 3)) : 'none'}`);
    } catch (e) { console.log(`${name}${mode ? ' ?' + mode : ''}: FAILED ${String(e.message).split('\n')[0].slice(0, 160)}; errors so far: ${JSON.stringify(errs.slice(0, 3))}`); }
    await ctx.close();
  }
  // live: the real timeline (landing, then input), keys on a desktop page and a tap on a phone-sized one
  for (const [device, w, h] of [['desktop', 1000, 640], ['phone', 390, 844]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, hasTouch: device === 'phone', isMobile: device === 'phone' && name !== 'firefox' });
    const p = await ctx.newPage(); p.setDefaultTimeout(900000);
    const errs = [];
    p.on('pageerror', (e) => errs.push(e.message));
    try {
      await p.goto(U);
      await p.waitForFunction(() => window.__passport && window.__passport.ready() && window.__passport.loaded(), null, { timeout: 900000 });
      const rest = (s) => p.waitForFunction((s) => { const st = window.__passport.state(); return st.target === s && !st.anims; }, s, { timeout: 900000 });
      const log = [];
      if (device === 'phone') { await p.touchscreen.tap(w / 2, h / 2); await rest(1); log.push('tap opens'); }
      else {
        await p.keyboard.press('ArrowRight'); await rest(1); log.push('key opens');
        for (let i = 0; i < 4; i++) await p.keyboard.press('ArrowRight');
        await rest(5); log.push('four quick flips reach the last spread');
        await p.keyboard.press('ArrowLeft'); await p.keyboard.press('ArrowLeft'); await rest(3); log.push('two back');
        await p.mouse.move(w * 0.72, h * 0.62); await p.waitForTimeout(300); await p.mouse.click(w * 0.72, h * 0.62); await rest(4); log.push('a click on the right page turns it');
      }
      const st = await p.evaluate(() => window.__passport.state());
      console.log(`${name} live ${device}: ${log.join(', ')}; ends on spread ${st.target}; errors: ${errs.length ? JSON.stringify(errs.slice(0, 3)) : 'none'}`);
    } catch (e) { console.log(`${name} live ${device}: FAILED ${String(e.message).split('\n')[0].slice(0, 160)}; state ${JSON.stringify(await p.evaluate(() => window.__passport && window.__passport.state()).catch(() => null))}; errors: ${JSON.stringify(errs.slice(0, 3))}`); }
    await ctx.close();
  }
  await browser.close();
}
