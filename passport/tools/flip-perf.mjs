// Dev only: how smooth is fast flipping? There is no GPU here, so this does
// not measure frame rate. It measures what the main thread does, with the CPU
// throttled to phone speed: long tasks, script time per frame, and how long
// each input waits before the page answers it.
//
// Scenario: an impatient visitor. The moment the book is ready they open it,
// then flip five spreads forward and five back, one input every 300 ms; then
// the same burst again once everything has loaded (steady state).
//   node tools/flip-perf.mjs <url> [label] [--out file.json] [--profile | --profile-first] [--only desktop|phone]
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';

const U = process.argv.find((a) => a.startsWith('http')) || 'http://127.0.0.1:4174/';
const label = process.argv.slice(2).find((a) => !a.startsWith('http') && !a.startsWith('--') && !a.endsWith('.json') && a !== 'desktop' && a !== 'phone') || '';
const outFile = process.argv.includes('--out') ? process.argv[process.argv.indexOf('--out') + 1] : null;
const RATE = +(process.env.CPU || 4), GAP = +(process.env.GAP || 300);

const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome',
  // 2D canvas on the CPU: through the software GL it runs many times slower than on any real device
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-accelerated-2d-canvas'],
});
const q = (a, p) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const results = {};
// A small pixel ratio: the script does the same work at any resolution, and the
// software renderer then finishes frames fast enough not to hold the main
// thread's inputs behind its own drawing.
const DPR = +(process.env.DPR || 0.4), PROFILE_FIRST = process.argv.includes('--profile-first'), PROFILE = PROFILE_FIRST || process.argv.includes('--profile');
const ONLY = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null;
for (const [device, w, h, dpr] of [['desktop', 1440, 900, DPR], ['phone', 390, 844, DPR]]) {
  if (ONLY && ONLY !== device) continue;
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, hasTouch: w < 700 });
  const p = await ctx.newPage();
  p.setDefaultTimeout(900000);
  p.on('pageerror', (e) => console.log('  [error]', e.message));
  await p.addInitScript(() => {
    const P = (window.__perf = { frames: [], long: [], inputs: [], events: [] });
    const raf = window.requestAnimationFrame.bind(window);
    // script time of every animation frame
    window.requestAnimationFrame = (cb) => raf((t) => { const t0 = performance.now(); cb(t); P.frames.push([t0, performance.now() - t0]); });
    try { new PerformanceObserver((l) => { for (const e of l.getEntries()) P.long.push([e.startTime, e.duration]); }).observe({ entryTypes: ['longtask'] }); } catch {}
    // how long each input waited for the main thread, and how long its handlers ran
    try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (/^(keydown|pointerdown|pointerup|touchend)$/.test(e.name)) P.events.push([e.name, e.startTime, e.processingStart - e.startTime, e.processingEnd - e.processingStart]); }).observe({ type: 'event', durationThreshold: 16, buffered: true }); } catch {}
    for (const type of ['keydown', 'pointerdown', 'pointerup']) addEventListener(type, (e) => P.inputs.push([type, e.timeStamp, performance.now() - e.timeStamp]), true);
  });
  let uploadsOut;
  const cdp = await ctx.newCDPSession(p);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: RATE });
  const t0 = Date.now();
  await p.goto(U, { waitUntil: 'commit' });
  await p.waitForFunction(() => window.__passport && window.__passport.ready(), null, { timeout: 900000 });
  const boot = await p.evaluate(() => ({ marks: window.__passport.boot || null, now: performance.now() }));
  const swipe = async (fwd) => {
    const x0 = fwd ? 320 : 70, x1 = fwd ? 70 : 320, y = 420;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y }] });
    for (let i = 1; i <= 5; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + (x1 - x0) * i / 5, y }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  const flip = (fwd) => (device === 'phone' ? swipe(fwd) : p.keyboard.press(fwd ? 'ArrowRight' : 'ArrowLeft'));
  const settle = () => p.waitForFunction(() => { const s = window.__passport.state(); return !s.anims; }, null, { timeout: 900000 });
  const burst = async (name) => {
    const a = await p.evaluate(() => performance.now());
    for (let i = 0; i < 5; i++) { await flip(true); await p.waitForTimeout(GAP); }
    for (let i = 0; i < 5; i++) { await flip(false); await p.waitForTimeout(GAP); }
    await settle(); await p.waitForTimeout(600);
    const b = await p.evaluate(() => performance.now());
    const P = await p.evaluate(() => window.__perf);
    const inWin = (t) => t >= a && t <= b;
    const long = P.long.filter(([t]) => inWin(t)).map(([, d]) => d);
    const frames = P.frames.filter(([t]) => inWin(t)).map(([, d]) => d);
    const delay = P.inputs.filter(([, t]) => inWin(t)).map(([, , d]) => d);
    const handlers = P.events.filter(([, t]) => inWin(t)).map(([, , , d]) => d);
    return { name, windowMs: Math.round(b - a), longTasks: long.length, longMax: Math.round(Math.max(0, ...long)), blockedMs: Math.round(long.reduce((s, d) => s + Math.max(0, d - 50), 0)),
      frames: frames.length, frameP50: +q(frames, 0.5).toFixed(1), frameP95: +q(frames, 0.95).toFixed(1), frameMax: +Math.max(0, ...frames).toFixed(1),
      inputDelayP50: Math.round(q(delay, 0.5)), inputDelayMax: Math.round(Math.max(0, ...delay)), handlerMax: Math.round(Math.max(0, ...handlers)), end: await p.evaluate(() => window.__passport.state().target) };
  };
  // the frames with more than 50 ms of script, by phase: page image to the GPU / book geometry / pose, hands, labels / drawing
  let seen = 0;
  const slowFrames = async (when) => {
    const ph = await p.evaluate(() => window.__perf.phases || []);
    const slow = ph.slice(seen).filter((f) => f[1] + f[2] + f[3] + f[4] > 50).map((f) => `${Math.round(f[1] + f[2] + f[3] + f[4])} = ${f.slice(1).map((x) => Math.round(x)).join('/')}`);
    seen = ph.length;
    if (slow.length) console.log(`  frames over 50 ms ${when} (upload/geometry/pose/draw): ` + slow.join(', '));
  };
  const profileStart = async () => { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 }); await cdp.send('Profiler.start'); };
  const profileStop = async (which) => {
    const { profile } = await cdp.send('Profiler.stop');
    // self time by function, from the sampled call tree
    const dt = profile.timeDeltas, self = new Map(), byId = new Map(profile.nodes.map((n) => [n.id, n]));
    profile.samples.forEach((id, i) => { const n = byId.get(id), f = n.callFrame, k = `${f.functionName || '(anonymous)'} ${f.url.split('/').pop().slice(0, 28)}:${f.lineNumber}`; self.set(k, (self.get(k) || 0) + (dt[i] || 0)); });
    const total = [...self.values()].reduce((a, b) => a + b, 0);
    console.log(`  profile of the ${which} burst (${device}), self time, top 22 of ${(total / 1000).toFixed(0)} ms:`);
    [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 22).forEach(([k, v]) => console.log(`    ${(v / 1000).toFixed(0).padStart(6)} ms ${(100 * v / total).toFixed(1).padStart(5)}%  ${k}`));
  };
  // the impatient visitor: open at once, then flip
  if (PROFILE_FIRST) await profileStart();
  if (device === 'phone') await p.touchscreen.tap(195, 420); else await p.keyboard.press('ArrowRight');
  await p.waitForTimeout(900);
  const first = await burst('first burst, straight after opening');
  if (PROFILE_FIRST) await profileStop('first');
  const ups = await p.evaluate(() => (window.__passport.uploadLog ? window.__passport.uploadLog() : null));
  if (ups && ups.length) console.log(`  page images to the GPU so far: ${ups.length} strips, one a frame; main thread ms each: median ${q(ups.map((u) => u[1]), 0.5)}, longest ${Math.max(...ups.map((u) => u[1]))}`);
  uploadsOut = ups;
  await slowFrames('so far');
  if (PROFILE && !PROFILE_FIRST) await profileStart();
  const second = await burst('second burst, everything loaded');
  if (PROFILE && !PROFILE_FIRST) await profileStop('second');
  await slowFrames('in the second burst');
  results[device] = { readyMs: Math.round(boot.now), boot: boot.marks, first, second, uploads: uploadsOut };
  const row = (r) => `${r.name.padEnd(38)} long tasks ${String(r.longTasks).padStart(2)} (longest ${String(r.longMax).padStart(5)} ms, ${String(r.blockedMs).padStart(5)} ms blocked) | frame script p50 ${String(r.frameP50).padStart(5)} p95 ${String(r.frameP95).padStart(6)} max ${String(r.frameMax).padStart(7)} ms | input waits p50 ${String(r.inputDelayP50).padStart(4)} max ${String(r.inputDelayMax).padStart(5)} ms | slowest handler ${String(r.handlerMax).padStart(5)} ms | ${r.windowMs} ms, ends on spread ${r.end}`;
  console.log(`${label} ${device} (CPU x${RATE}): ready at ${Math.round(boot.now)} ms`);
  console.log('  ' + row(first)); console.log('  ' + row(second));
  await ctx.close();
  void t0;
}
await browser.close();
if (outFile) writeFileSync(outFile, JSON.stringify({ label, url: U, cpu: RATE, gap: GAP, results }, null, 1));
