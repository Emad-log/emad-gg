// Security-print artwork, all generated: guilloche waves, rosettes, a
// machine-band pattern and ink stamps. No official pattern is copied.

import { makeNoise, rng } from './noise.js';

// Families of interfering sine lines across a rectangle (mm units).
export function guillocheBand(ctx, { x0, y0, w, h, lines = 28, amp = 3, waves = 3.2, color = '#6f9fb6', alpha = 0.35, lw = 0.07, phase = 0, drift = 0.6, step = 0.6 }) {
  ctx.save();
  ctx.beginPath(); ctx.rect(x0, y0, w, h); ctx.clip();
  ctx.strokeStyle = color; ctx.globalAlpha = alpha; ctx.lineWidth = lw;
  for (let i = 0; i < lines; i++) {
    const t = i / (lines - 1);
    const yb = y0 + t * h;
    const ph = phase + t * Math.PI * drift * 2;
    ctx.beginPath();
    for (let x = x0 - 2; x <= x0 + w + 2; x += step) {
      const u = (x - x0) / w;
      const a = amp * (0.6 + 0.4 * Math.sin(u * Math.PI * 1.3 + t * 4));
      const y = yb + a * Math.sin(u * Math.PI * 2 * waves + ph) + 0.5 * a * Math.sin(u * Math.PI * 2 * waves * 2.03 - ph * 1.7);
      if (x === x0 - 2) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.restore();
}

// Rosette: closed polar curves r = R + a sin(n th + phi).
export function rosette(ctx, { cx, cy, R = 14, a = 2.2, n = 12, rings = 18, color = '#7a8fc4', alpha = 0.4, lw = 0.07, twist = 0.35 }) {
  ctx.save();
  ctx.strokeStyle = color; ctx.globalAlpha = alpha; ctx.lineWidth = lw;
  for (let k = 0; k < rings; k++) {
    const t = k / rings;
    const r0 = R * (0.35 + 0.65 * t);
    ctx.beginPath();
    for (let s = 0; s <= 720; s++) {
      const th = (s / 720) * Math.PI * 2;
      const r = r0 + a * Math.sin(n * th + t * Math.PI * 2 * twist) * (0.5 + t);
      const x = cx + r * Math.cos(th), y = cy + r * Math.sin(th);
      if (s === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.restore();
}

// Fine full-page background: two crossing wave families plus a faint tint.
export function securityBackground(ctx, W, H, { c1 = '#86b3c2', c2 = '#a79bd0', c3 = '#9cc7b0', seed = 1, density = 1, alpha = 0.32, lws = 1 } = {}) {
  const r = rng(seed);
  guillocheBand(ctx, { x0: 0, y0: -4, w: W, h: H + 8, lines: Math.round(64 * density), amp: 2.2, waves: 2.6 + r(), color: c1, alpha, lw: 0.1 * lws, phase: r() * 6, drift: 1.4 });
  guillocheBand(ctx, { x0: 0, y0: -4, w: W, h: H + 8, lines: Math.round(48 * density), amp: 3.4, waves: 1.7 + r(), color: c2, alpha: alpha * 0.85, lw: 0.1 * lws, phase: r() * 6, drift: -1.1 });
  guillocheBand(ctx, { x0: 0, y0: -4, w: W, h: H + 8, lines: Math.round(30 * density), amp: 5, waves: 0.9 + r() * 0.5, color: c3, alpha: alpha * 0.8, lw: 0.11 * lws, phase: r() * 6, drift: 0.7 });
}

// Neutral machine-readable-style band: two rows of a repeating, non-code
// glyph pattern. Not an MRZ: no chevrons, no country code, no check digits.
export function patternBand(ctx, x0, y0, w, h, { font = '"IBM Plex Mono", monospace', color = '#2a2d33' } = {}) {
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fillRect(x0, y0, w, h);
  ctx.fillStyle = color;
  const fs = h * 0.3;
  ctx.font = `500 ${fs}px ${font}`;
  const rowA = 'EMAD.GG · HI@EMAD.GG · X.COM/_EMADG · GITHUB.COM/EMAD-LOG · ';
  const glyphs = '∙∙∙ □ ∙∙∙ □ ';
  const cw = ctx.measureText('M').width;
  const nChars = Math.floor((w - 4) / (cw * 1.12));
  const fill = (txt) => { let s = ''; while (s.length < nChars) s += txt; return s.slice(0, nChars); };
  const draw = (txt, y) => { const s = fill(txt); for (let i = 0; i < s.length; i++) ctx.fillText(s[i], x0 + 2 + i * cw * 1.12, y); };
  // first row: whole entries only, so nothing is cut mid-word
  const toks = ['HI@EMAD.GG', 'X.COM/_EMADG', 'GITHUB.COM/EMAD-LOG', 'EMAD.GG'];
  let row = '';
  for (const t of toks) { const nxt = row ? row + ' \u00b7 ' + t : t; if (nxt.length <= nChars) row = nxt; }
  for (let i = 0; i < row.length; i++) ctx.fillText(row[i], x0 + 2 + i * cw * 1.12, y0 + h * 0.42);
  ctx.globalAlpha = 0.75;
  draw(glyphs, y0 + h * 0.84);
  ctx.restore();
}

// Ink texture mask for stamps: speckle + broken edges.
function inkify(ctx, x, y, w, h, seed) {
  const nz = makeNoise(seed), r = rng(seed + 3);
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 520; i++) {
    const px = x + r() * w, py = y + r() * h;
    const n = nz.fbm(px * 0.35, py * 0.35, 3);
    if (n > 0.08) { ctx.globalAlpha = Math.min(1, (n - 0.08) * 4); ctx.beginPath(); ctx.arc(px, py, 0.15 + r() * 0.5, 0, Math.PI * 2); ctx.fill(); }
  }
  for (let i = 0; i < 2600; i++) { ctx.globalAlpha = 0.65 * r(); const s = 0.08 + r() * 0.12; ctx.fillRect(x + r() * w, y + r() * h, s, s); }
  ctx.restore();
}

// Rubber stamp, drawn onto its own layer and composited with multiply.
//   kind: 'round' | 'rect'
export function inkStamp(ctx, { ink = 1, cx, cy, size = 22, rot = -0.12, color = '#2d4f8f', ring = 'EMAD.GG', title = 'ENTRY', sub = '', line = '', kind = 'round', seed = 1, pxmm = 12 }) {
  const S = Math.ceil(size * 1.3);
  const c = document.createElement('canvas');
  c.width = Math.ceil(S * pxmm); c.height = Math.ceil(S * pxmm);
  const g = c.getContext('2d');
  g.setTransform(pxmm, 0, 0, pxmm, 0, 0);
  g.translate(S / 2, S / 2);
  g.strokeStyle = color; g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (kind === 'round') {
    const R = size / 2;
    // rubber rings are never perfect circles: a slight wobble, struck twice
    const ring = (rr, wob, ph) => { g.beginPath(); for (let k = 0; k <= 96; k++) { const a = k / 96 * Math.PI * 2, q = rr * (1 + wob * Math.sin(3 * a + ph) + wob * 0.6 * Math.sin(5 * a - ph)); if (k) g.lineTo(Math.cos(a) * q, Math.sin(a) * q); else g.moveTo(Math.cos(a) * q, Math.sin(a) * q); } g.stroke(); };
    g.lineWidth = 0.55; ring(R, 0.008, seed); g.lineWidth = 0.3; g.globalAlpha = 0.45; ring(R + 0.12, 0.01, seed + 1); g.globalAlpha = 1;
    g.lineWidth = 0.25; g.beginPath(); g.arc(0, 0, R - 1.3, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.arc(0, 0, R * 0.56, 0, Math.PI * 2); g.stroke();
    // ring text
    g.font = `600 ${size * 0.085}px Inter, sans-serif`;
    const txt = ` ${ring} • ${ring} •`;
    const chars = [...txt];
    const rr = R * 0.78;
    // one equal slot round the ring per character, except a full stop, which
    // takes a narrow one so it is not left with a gap each side
    const slot = chars.map((ch) => (ch === '.' ? 0.4 : 1)), slots = slot.reduce((a, b) => a + b, 0);
    let used = 0;
    chars.forEach((ch, i) => {
      const a = -Math.PI / 2 + ((used + slot[i] / 2 - 0.5) / slots) * Math.PI * 2; // (centred in its slot)
      used += slot[i];
      g.save(); g.rotate(a + Math.PI / 2); g.fillText(ch, 0, -rr); g.restore();
    });
    g.font = `700 ${size * 0.13}px Inter, sans-serif`;
    g.fillText(title, 0, -size * 0.04);
    if (sub) { g.font = `500 ${size * 0.075}px "IBM Plex Mono", monospace`; g.fillText(sub, 0, size * 0.12); }
  } else {
    const w = size, h = size * 0.62;
    g.lineWidth = 0.55; g.strokeRect(-w / 2, -h / 2, w, h);
    g.lineWidth = 0.22; g.strokeRect(-w / 2 + 1.1, -h / 2 + 1.1, w - 2.2, h - 2.2);
    g.font = `700 ${size * 0.13}px Inter, sans-serif`; g.fillText(title, 0, -h * 0.18);
    g.font = `500 ${size * 0.07}px Inter, sans-serif`; g.fillText(ring, 0, h * 0.1);
    if (line) { g.font = `500 ${size * 0.075}px "IBM Plex Mono", monospace`; g.fillText(line, 0, h * 0.3); }
  }
  g.setTransform(pxmm, 0, 0, pxmm, 0, 0);
  // uneven pressure: one side heavier, plus over-inked blots and bleed
  const rr = rng(seed + 11), a0 = rr() * Math.PI * 2;
  const pg = g.createLinearGradient(S / 2 + Math.cos(a0) * S / 2, S / 2 + Math.sin(a0) * S / 2, S / 2 - Math.cos(a0) * S / 2, S / 2 - Math.sin(a0) * S / 2);
  // a partial strike: one side barely touched the paper
  pg.addColorStop(0, 'rgba(0,0,0,1)'); pg.addColorStop(0.6, 'rgba(0,0,0,0.9)'); pg.addColorStop(0.88, 'rgba(0,0,0,0.45)'); pg.addColorStop(1, 'rgba(0,0,0,0.12)');
  g.save(); g.globalCompositeOperation = 'destination-in'; g.fillStyle = pg; g.fillRect(0, 0, S, S); g.restore();
  // patchy pressure: blotchy noise mask, the rubber never inks evenly
  {
    const mk = document.createElement('canvas'); mk.width = Math.ceil(S * 4); mk.height = Math.ceil(S * 4);
    const mg = mk.getContext('2d'), md = mg.createImageData(mk.width, mk.height), pn = makeNoise(seed + 21);
    for (let yy = 0; yy < mk.height; yy++) for (let xx = 0; xx < mk.width; xx++) {
      // patchy pressure plus paper-grain dropouts where the ink misses fibres
      // rubber on paper: patchy pressure, streaky paper fibres the ink skips,
      // and fine speckled dropouts
      const a = 0.74 + 0.5 * pn.fbm(xx / 6, yy / 6, 3) - 0.32 * Math.max(0, pn.n2(xx / 0.7, yy / 3.2)) - (pn.n2(xx / 1.1, yy / 0.9) > 0.5 ? 0.45 : 0);
      const o = (yy * mk.width + xx) * 4; md.data[o + 3] = Math.max(0, Math.min(255, a * 255));
    }
    mg.putImageData(md, 0, 0);
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'destination-in'; g.drawImage(mk, 0, 0, c.width, c.height); g.restore();
    g.setTransform(pxmm, 0, 0, pxmm, 0, 0);
  }
  g.save(); g.globalCompositeOperation = 'source-atop'; g.fillStyle = color;
  for (let q = 0; q < 6; q++) { g.globalAlpha = 0.5; g.beginPath(); g.ellipse(S * (0.25 + rr() * 0.5), S * (0.25 + rr() * 0.5), 1 + rr() * 2.5, 0.6 + rr() * 1.5, rr() * 3, 0, Math.PI * 2); g.fill(); }
  g.restore();
  inkify(g, 0, 0, S, S, seed);
  // bleed: a soft copy underneath
  const bleed = document.createElement('canvas'); bleed.width = c.width; bleed.height = c.height;
  const bg = bleed.getContext('2d'); bg.filter = 'blur(' + Math.max(1, Math.round(pxmm * 0.22)) + 'px)'; bg.globalAlpha = 0.55; bg.drawImage(c, 0, 0);
  bg.filter = 'blur(' + Math.max(2, Math.round(pxmm * 0.7)) + 'px)'; bg.globalAlpha = 0.32; bg.drawImage(c, 0, 0); // ink wicking into the paper
  // faint double strike where the stamp rocked
  bg.filter = 'none'; bg.globalAlpha = 0.28; bg.drawImage(c, Math.round(pxmm * 0.22), Math.round(pxmm * 0.12));
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'destination-over'; g.drawImage(bleed, 0, 0); g.globalCompositeOperation = 'source-over';
  ctx.save();
  ctx.translate(cx, cy); ctx.rotate(rot);
  ctx.globalCompositeOperation = 'multiply';
  // the stamp dragged a little as it lifted: a faint smear trailing one way
  const sr = rng(seed + 31), sa = sr() * Math.PI * 2;
  for (let q = 3; q >= 1; q--) { ctx.globalAlpha = 0.1 * (4 - q) * ink; ctx.drawImage(c, -S / 2 + Math.cos(sa) * q * 0.16, -S / 2 + Math.sin(sa) * q * 0.16, S, S); }
  ctx.globalAlpha = ink; // ink sits in the printed page: never fully opaque
  ctx.drawImage(c, -S / 2, -S / 2, S, S);
  ctx.restore();
}
