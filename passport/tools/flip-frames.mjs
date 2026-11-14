// Dev only: step page turns frame by frame on a fixed clock and ask every
// frame which page faces it shows (?ids). A turn must never show a page other
// than the turning leaf and the two pages it lies between, and once a leaf has
// landed the page under it must be covered.
//   node tools/flip-frames.mjs [url] [--before]     (--before: the old limits, to reproduce the flash; ONLY=burst runs the matching sequences)
import { chromium } from 'playwright';

const U = process.argv.find((a) => a.startsWith('http')) || 'http://127.0.0.1:4174/';
const BEFORE = process.argv.includes('--before');
const ONLY = process.env.ONLY ? new RegExp(process.env.ONLY) : null; // run only the sequences whose name matches
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome',
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
let failures = 0;
for (const [device, w, h, dpr] of [['desktop', 1120, 700, 1], ['phone', 390, 844, 1]]) { // the same framing as 1440x900 and a phone; fewer pixels to count
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, hasTouch: w < 700 });
  const p = await ctx.newPage();
  p.setDefaultTimeout(600000);
  p.on('pageerror', (e) => console.log('  [error]', e.message));
  await p.goto(U + '?ids');
  await p.waitForFunction(() => window.__passport && window.__passport.ready(), null, { timeout: 600000 });
  await p.waitForTimeout(2500); // the landing
  await p.evaluate((before) => { const P = window.__passport; if (before) { P.tune.restBounds = false; P.tune.landCurl = false; } window.__manual = { steps: 0, dt: 1 / 60 }; }, BEFORE);
  // one fixed 1/60 s step, rendered; returns the pixel count of every sheet face in that frame
  const step = () => p.evaluate(() => new Promise((res) => { window.__manual.done = res; window.__manual.steps = 1; }));
  const steps = async (n) => { let r = null; for (let i = 0; i < n; i++) r = await step(); return r.ids; };
  const key = (k, face) => (k === 0 ? 0 : k + 1) * 3 + face; // turnable k: 0 = front cover, k >= 1 = leaf k-1 (sheet k+1)

  // One sequence: put the book on spread S, run `drive` (which starts the motion), then step until it rests.
  // `n` leaves (k .. k+n-1) may be in the air together (a visitor flipping in a
  // hurry); `at` is a list of [frame, fn, ...args] inputs sent while it runs.
  async function sequence(name, S, k, to, drive, { n = 1, at = [] } = {}) {
    if (ONLY && !ONLY.test(name)) return;
    await p.evaluate((S) => window.__passport.setSpread(S), S);
    const rest0 = await steps(45); // camera settled on the resting spread
    const allowed = new Set([key(k + n, 0)]); if (k >= 1) allowed.add(key(k - 1, 1));
    for (let j = k; j < k + n; j++) { allowed.add(key(j, 0)); allowed.add(key(j, 1)); }
    const covered = n > 1 ? -1 : to === 1 ? (k >= 1 ? key(k - 1, 1) : -1) : key(k + 1, 0); // the page the leaf lands on
    // Measured against the area of a page in the same frame (the largest face
    // on screen), so the camera pulling back or zooming does not change the
    // answer. Sheets are trimmed a little differently, so a sliver of rim of a
    // deeper page always shows (about 1% of a page); a wrong page is many times that.
    const measure = (hst) => {
      let page = 1, wrong = 0;
      for (const [q, c] of Object.entries(hst)) { const face = q % 3, idx = (q - face) / 3; if (face === 2) continue; if (allowed.has(+q) || idx < 2) page = Math.max(page, c); else wrong = Math.max(wrong, c); }
      return { wrong: wrong / page, cov: covered >= 0 ? (hst[covered] || 0) / page : 0 };
    };
    const base = measure(rest0);
    await drive();
    let maxWrong = 0, wrongAt = null, maxCov = 0, covAt = null, frames = 0, done = 0, last = null;
    for (let f = 0; f < 400; f++) {
      for (const [when, fn, ...a] of at) if (when === f) await p.evaluate(fn, a);
      const fr = await step(), st = { p: fr.leaves[k][0], bend: fr.leaves[k][1], anims: fr.anims }; frames++;
      const m = measure(fr.ids); last = m;
      if (m.wrong > maxWrong) { maxWrong = m.wrong; wrongAt = { f, p: +st.p.toFixed(3) }; }
      // once the leaf is within 1.5% of where it lands, the page beneath must be as covered as it will be at rest
      if (Math.abs(st.p - to) < 0.015 && m.cov > maxCov) { maxCov = m.cov; covAt = { f, p: +st.p.toFixed(4), bend: +st.bend.toFixed(3) }; }
      if (!st.anims) { if (++done > 20) break; } else done = 0;
    }
    const showThrough = maxCov - last.cov; // beyond the rim that shows at rest
    const bad = maxWrong > 0.03 || showThrough > 0.03;
    if (bad) failures++;
    console.log(`${device.padEnd(7)} ${name.padEnd(42)} ${String(frames).padStart(3)} frames | deeper pages: at most ${(maxWrong * 100).toFixed(1)}% of a page${maxWrong > 0.03 ? ' at ' + JSON.stringify(wrongAt) : ''} (rest ${(base.wrong * 100).toFixed(1)}%) | page beneath while landing: ${(showThrough * 100).toFixed(1)}% of a page showing through${showThrough > 0.03 ? ' at ' + JSON.stringify(covAt) : ''} ${bad ? ' <-- WRONG PAGE SHOWN' : 'ok'}`);
  }
  const P = (fn, ...a) => p.evaluate(fn, a);
  // a finger drags the leaf from p0 to p1 over n frames, then lets go at speed v toward `to`
  const dragRelease = (k, dir, p0, p1, n, v, to, yn) => async () => {
    for (let i = 1; i <= n; i++) { await P(([k, pp, dir, yn]) => window.__passport.hold(k, pp, dir, yn), k, p0 + (p1 - p0) * i / n, dir, yn); await step(); }
    await P(([k, v, to]) => { const L = window.__passport.leaf(k); window.__passport.release(k, L.p, L.bend, L.twist, v, to); }, k, v, to);
  };
  for (const S of [2, 3]) {
    const k = S; // forward: the leaf on the right; backward from S+1: the same leaf
    await sequence(`tap forward ${S}->${S + 1}`, S, k, 1, () => P(([s]) => window.__passport.goTo(s), S + 1));
    await sequence(`tap backward ${S + 1}->${S}`, S + 1, k, 0, () => P(([s]) => window.__passport.goTo(s), S));
    await sequence(`drag forward ${S}->${S + 1}, let go, completes`, S, k, 1, dragRelease(k, 1, 0, 0.62, 26, 1.6, 1, 0.6));
    await sequence(`drag forward ${S}->${S + 1} slowly to the end`, S, k, 1, dragRelease(k, 1, 0, 0.97, 60, 0.3, 1, -0.7));
    await sequence(`drag forward from ${S}, let go, falls back`, S, k, 0, dragRelease(k, 1, 0, 0.24, 14, -0.6, 0, 0.5));
    await sequence(`drag backward ${S + 1}->${S}, let go, completes`, S + 1, k, 0, dragRelease(k, -1, 1, 0.38, 26, -1.6, 0, 0.6));
    await sequence(`drag backward ${S + 1}->${S} slowly to the end`, S + 1, k, 0, dragRelease(k, -1, 1, 0.03, 60, -0.3, 0, -0.7));
    await sequence(`drag backward from ${S + 1}, let go, falls back`, S + 1, k, 1, dragRelease(k, -1, 1, 0.76, 14, 0.6, 1, 0.5));
  }
  await sequence('tap forward 1->2 (data page)', 1, 1, 1, () => P(([s]) => window.__passport.goTo(s), 2));
  await sequence('tap backward 2->1 (data page)', 2, 1, 0, () => P(([s]) => window.__passport.goTo(s), 1));
  await sequence('open the cover 0->1', 0, 0, 1, () => P(([s]) => window.__passport.goTo(s), 1));
  // flipping in a hurry: an input every few frames, pages overlapping in the air, turns taken back in mid-air
  const go = ([d]) => { const P = window.__passport; P.goTo(P.state().target + d); };
  await sequence('burst forward 2->5, a flip every 8 frames', 2, 2, 1, () => P(go, 1), { n: 3, at: [[8, go, 1], [16, go, 1]] });
  await sequence('burst backward 5->2, a flip every 8 frames', 5, 2, 0, () => P(go, -1), { n: 3, at: [[8, go, -1], [16, go, -1]] });
  await sequence('burst forward 2->5, a flip every 3 frames', 2, 2, 1, () => P(go, 1), { n: 3, at: [[3, go, 1], [6, go, 1]] });
  await sequence('forward 3->4, taken back in mid-air', 3, 3, 0, () => P(go, 1), { at: [[16, go, -1]] });
  await sequence('backward 4->3, sent on again in mid-air', 4, 3, 1, () => P(go, -1), { at: [[14, go, 1]] });
  await sequence('forward twice 2->4, both taken back in mid-air', 2, 2, 0, () => P(go, 1), { n: 2, at: [[7, go, 1], [20, go, -1], [26, go, -1]] });
  await sequence('opening, then on through the data page at once 0->3', 0, 0, 1, () => P(go, 1), { n: 3, at: [[10, go, 1], [20, go, 1]] });
  await ctx.close();
}
await browser.close();
console.log(failures ? `${failures} sequence(s) showed a wrong page` : 'no frame of any sequence showed a wrong page');
process.exit(failures ? 1 : 0);
