// The data page's Kinegram, as a mask for the laminate shader (main.js).
//
// On a real 2023 Canadian passport the polycarbonate data page is satin, not
// glossy: the light catches it as a dull, wide sheen. What flashes is the
// Kinegram, a diffractive foil laid over the edge of the main photo: maple
// leaves and fine line work that are near-silver head on and break into
// spectral colour only at certain angles, each element at its own angle, so
// as the passport tilts the colour jumps from leaf to leaf and seems to move.
// Here that foil is drawn once into a small canvas, in the page's own
// millimetres (the same landscape layout as textures.js pageData):
//   R  the Kinegram foil (strip of leaves over the photo's right edge)
//   G  each foil element's angle: where in the glare's sweep it lights up
//   B  tiny diffractive leaves printed sparsely over the rest of the page
const PAGE_W = 87, PAGE_H = 123, K = 6; // mm, px per mm

function leaf(g, cx, cy, size) { // the same eleven-point leaf as the page art
  const R = [[0, -0.5], [0.07, -0.37], [0.15, -0.41], [0.12, -0.17], [0.26, -0.3], [0.29, -0.23], [0.43, -0.27], [0.37, -0.12], [0.45, -0.07],
    [0.24, 0.07], [0.28, 0.15], [0.06, 0.12], [0.035, 0.13], [0.03, 0.42]];
  const pts = R.concat(R.slice().reverse().map(([x, y]) => [-x, y]));
  g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(cx + x * size, cy + y * size) : g.moveTo(cx + x * size, cy + y * size))); g.closePath();
}

function layer(draw) {
  const c = document.createElement('canvas'); c.width = PAGE_W * K; c.height = PAGE_H * K;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
  g.setTransform(K, 0, 0, K, 0, 0);
  g.translate(0, PAGE_H); g.rotate(-Math.PI / 2); // content: 123 x 87 mm, landscape
  draw(g);
  return g.getImageData(0, 0, c.width, c.height).data;
}

export function makeHoloMask() {
  // the strip: x 31..45 mm, over the photo's right edge (photo: x 6.5..37.5, y 13.6..54.1)
  const X0 = 30.5, X1 = 40.3, Y0 = 12.5, Y1 = 56;
  const elems = [];
  for (let i = 0; i < 6; i++) elems.push({ x: 35.4, y: Y0 + 4 + i * 7.3, s: i % 2 ? 5.4 : 4.2, fill: i % 2 === 0, ph: (i * 0.37 + 0.1) % 1 });
  const strip = (g, valueOf) => {
    // fine diffractive line work filling the strip, faint
    g.save(); g.beginPath(); g.rect(X0, Y0, X1 - X0, Y1 - Y0); g.clip();
    g.lineWidth = 0.08;
    for (let y = Y0 - 20; y < Y1 + 20; y += 0.55) {
      g.strokeStyle = valueOf('line', (y - Y0) / (Y1 - Y0));
      g.beginPath(); for (let x = X0; x <= X1; x += 0.5) { const yy = y + 1.2 * Math.sin(x * 0.7 + y * 0.15); x === X0 ? g.moveTo(x, yy) : g.lineTo(x, yy); } g.stroke();
    }
    g.restore();
    for (const e of elems) {
      g.fillStyle = g.strokeStyle = valueOf('leaf', e);
      leaf(g, e.x, e.y, e.s); if (e.fill) g.fill(); else { g.lineWidth = 0.35; g.stroke(); leaf(g, e.x, e.y, e.s * 0.62); g.lineWidth = 0.2; g.stroke(); }
    }
    // a thin frame at the strip's edges, as hot-stamped foil has
    g.strokeStyle = valueOf('frame'); g.lineWidth = 0.25; g.strokeRect(X0 + 0.3, Y0 + 0.3, X1 - X0 - 0.6, Y1 - Y0 - 0.6);
  };
  const R = layer((g) => strip(g, (kind) => (kind === 'line' ? 'rgb(140,140,140)' : '#fff')));
  const G = layer((g) => strip(g, (kind, v) => {
    const p = kind === 'leaf' ? v.ph : kind === 'line' ? (v * 0.8 + 0.6) % 1 : 0.5;
    const q = Math.round(p * 255); return `rgb(${q},${q},${q})`;
  }));
  // sparse tiny leaves over the page, clear of the strip and the photo
  const B = layer((g) => {
    let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    g.fillStyle = '#fff';
    for (let y = 4; y < 86; y += 9) for (let x = 4 + ((y / 9) % 2) * 6; x < 122; x += 12) {
      if (x < 47 && y > 10 && y < 58) continue;
      leaf(g, x + rnd() * 2, y + rnd() * 2, 2.2 + rnd() * 0.8); g.globalAlpha = 0.6; g.fill(); g.globalAlpha = 1;
    }
  });
  const c = document.createElement('canvas'); c.width = PAGE_W * K; c.height = PAGE_H * K;
  const g = c.getContext('2d'), img = g.createImageData(c.width, c.height), d = img.data;
  for (let i = 0; i < d.length; i += 4) { d[i] = R[i]; d[i + 1] = G[i]; d[i + 2] = B[i]; d[i + 3] = 255; }
  g.putImageData(img, 0, 0);
  return c;
}
