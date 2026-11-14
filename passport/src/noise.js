// Small deterministic noise helpers for procedural textures.

export function rng(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

// Gradient noise (2D), seeded permutation.
export function makeNoise(seed = 1) {
  const r = rng(seed);
  const perm = new Uint8Array(512);
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [p[i], p[j]] = [p[j], p[i]];
  }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  const gx = new Float32Array(256), gy = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    const a = r() * Math.PI * 2;
    gx[i] = Math.cos(a); gy[i] = Math.sin(a);
  }
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  function n2(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const X = xi & 255, Y = yi & 255;
    const g = (ix, iy, dx, dy) => {
      const h = perm[ix + perm[iy]];
      return gx[h] * dx + gy[h] * dy;
    };
    const u = fade(xf), v = fade(yf);
    const a = g(X, Y, xf, yf), b = g(X + 1, Y, xf - 1, yf);
    const c = g(X, Y + 1, xf, yf - 1), d = g(X + 1, Y + 1, xf - 1, yf - 1);
    return (a + u * (b - a)) + v * ((c + u * (d - c)) - (a + u * (b - a)));
  }
  function fbm(x, y, oct = 4) {
    let s = 0, amp = 0.5, f = 1;
    for (let i = 0; i < oct; i++) { s += amp * n2(x * f, y * f); f *= 2; amp *= 0.5; }
    return s;
  }
  return { n2, fbm };
}

// Tileable Worley (cellular) field, returns { f1, f2 } arrays of size n*n.
export function worleyTile(n, cells, seed = 7) {
  const r = rng(seed);
  const pts = [];
  for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) {
    pts.push([(i + 0.15 + r() * 0.7) / cells, (j + 0.15 + r() * 0.7) / cells]);
  }
  const f1 = new Float32Array(n * n), f2 = new Float32Array(n * n);
  for (let y = 0; y < n; y++) {
    const fy = y / n, cy = Math.floor(fy * cells);
    for (let x = 0; x < n; x++) {
      const fx = x / n, cx = Math.floor(fx * cells);
      let d1 = 9, d2 = 9;
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
        const ix = (cx + ox + cells) % cells, iy = (cy + oy + cells) % cells;
        const p = pts[iy * cells + ix];
        let dx = p[0] + Math.floor((cx + ox) / cells) * 0 - fx;
        let dy = p[1] - fy;
        // wrap distance
        dx -= Math.round(dx); dy -= Math.round(dy);
        const d = Math.sqrt(dx * dx + dy * dy) * cells;
        if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
      }
      f1[y * n + x] = d1; f2[y * n + x] = d2;
    }
  }
  return { f1, f2 };
}
