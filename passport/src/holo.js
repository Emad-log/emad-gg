// The data page's optically variable devices, as a mask for the laminate shader (main.js).
//
// Reference: the 2023 Canadian passport (Keesing and OVD Kinegram specimen
// photos). The polycarbonate page is pale, cool and satin. Its Kinegram is not
// a strip of leaves but two small medallions on the right of the main photo (a
// scalloped silver disc with a maple leaf and fine ring lines, a ribbed scroll
// behind it, and a smaller silver leaf below), plus a round diffractive patch
// over the photo's lower right corner, the one place with any green and gold.
// All of it is grey-silver; it brightens and darkens with the angle, and the
// fine lines only catch the light within a narrow range of angles.
// Drawn once into a small canvas, in the page's own millimetres (the same
// landscape layout as textures.js pageData):
//   R  foil class by level: scroll .30, disc .50, ring lines .75, leaf 1.0
//   G  each element's angle: where in the glare's sweep it lights up
//   B  the round diffractive patch: fill .55, its lines .85, its leaf 1.0
const PAGE_W = 87, PAGE_H = 123, K = 6; // mm, px per mm

function leaf(g, cx, cy, size) { // the same eleven-point leaf as the page art
  const R = [[0, -0.5], [0.07, -0.37], [0.15, -0.41], [0.12, -0.17], [0.26, -0.3], [0.29, -0.23], [0.43, -0.27], [0.37, -0.12], [0.45, -0.07],
    [0.24, 0.07], [0.28, 0.15], [0.06, 0.12], [0.035, 0.13], [0.03, 0.42]];
  const pts = R.concat(R.slice().reverse().map(([x, y]) => [-x, y]));
  g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(cx + x * size, cy + y * size) : g.moveTo(cx + x * size, cy + y * size))); g.closePath();
}

function scallop(g, cx, cy, r) { // a cloud-edged medallion outline
  g.beginPath();
  for (let i = 0; i <= 120; i++) {
    const a = (i / 120) * Math.PI * 2, rr = r * (1 + 0.045 * Math.sin(a * 16));
    const x = cx + rr * Math.cos(a), y = cy + rr * Math.sin(a);
    i ? g.lineTo(x, y) : g.moveTo(x, y);
  }
  g.closePath();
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

const grey = (v) => { const q = Math.round(Math.max(0, Math.min(1, v)) * 255); return `rgb(${q},${q},${q})`; };

// where the devices sit (content mm; the photo is x 6.5..37.5, y 13.6..54.1, the fields start at x 41)
const MED = { x: 35.6, y: 33.5, r: 4.5 }, LEAF2 = { x: 35.6, y: 44.2, s: 4.4 };
const SCROLL = { x0: 32.4, x1: 40.2, y0: 22.8, y1: 40 };
const PATCH = { x: 27.2, y: 49.6, r: 6.4 };

export function makeHoloMask() {
  // value(kind, a): the level to paint for this kind of element; a is 0..1 across it (radius or height)
  const foil = (g, value) => {
    // the ribbed scroll behind the medallion: fine curved lines, like a rolled sheet
    g.save(); g.beginPath(); g.rect(SCROLL.x0, SCROLL.y0, SCROLL.x1 - SCROLL.x0, SCROLL.y1 - SCROLL.y0); g.clip();
    g.lineWidth = 0.17;
    for (let i = 0; i < 20; i++) {
      const a = i / 19, y = SCROLL.y0 + a * (SCROLL.y1 - SCROLL.y0);
      g.strokeStyle = value('scroll', a);
      g.beginPath();
      for (let x = SCROLL.x0; x <= SCROLL.x1 + 0.01; x += 0.4) {
        const t = (x - SCROLL.x0) / (SCROLL.x1 - SCROLL.x0), yy = y + 1.1 * Math.sin(t * Math.PI) * (1 - a * 0.5);
        x === SCROLL.x0 ? g.moveTo(x, yy) : g.lineTo(x, yy);
      }
      g.stroke();
    }
    g.restore();
    // the medallion: scalloped disc, ring lines, the leaf
    for (let i = 0; i < 12; i++) { // the disc as stacked rings, so every ring can carry its own angle
      const a = 1 - i / 12;
      scallop(g, MED.x, MED.y, MED.r * a); g.fillStyle = value('disc', a); g.fill();
    }
    g.lineWidth = 0.16;
    scallop(g, MED.x, MED.y, MED.r * 0.97); g.strokeStyle = value('ring', 0.98); g.lineWidth = 0.3; g.stroke(); g.lineWidth = 0.16; // a bright rim
    for (let i = 0; i < 9; i++) {
      const a = 0.9 - i * 0.045;
      g.strokeStyle = value('ring', a); g.beginPath(); g.arc(MED.x, MED.y, MED.r * a, 0, Math.PI * 2); g.stroke();
    }
    leaf(g, MED.x, MED.y + 0.1, MED.r * 1.0); g.fillStyle = value('leaf', 0.5); g.fill();
    // the second, small silver leaf with a scalloped rim
    scallop(g, LEAF2.x, LEAF2.y, LEAF2.s * 0.62); g.fillStyle = value('disc', 0.9); g.fill();
    leaf(g, LEAF2.x, LEAF2.y, LEAF2.s * 0.92); g.fillStyle = value('leaf', 0.9); g.fill();
  };
  const R = layer((g) => foil(g, (kind) => grey({ scroll: 0.3, disc: 0.5, ring: 0.75, leaf: 1 }[kind])));
  const G = layer((g) => foil(g, (kind, a) => {
    // the angle at which each part lights: rings sweep outward, the scroll top to bottom, the leaves apart
    if (kind === 'leaf') return grey(a > 0.7 ? 0.62 : 0.28);
    if (kind === 'scroll') return grey(0.15 + 0.7 * a);
    return grey(0.12 + 0.76 * (1 - a));
  }));
  // the diffractive patch over the photo's lower right: a round window with fine arcs and a leaf
  const B = layer((g) => {
    g.beginPath(); g.arc(PATCH.x, PATCH.y, PATCH.r, 0, Math.PI * 2); g.fillStyle = grey(0.55); g.fill();
    g.save(); g.beginPath(); g.arc(PATCH.x, PATCH.y, PATCH.r, 0, Math.PI * 2); g.clip();
    g.strokeStyle = grey(0.85); g.lineWidth = 0.17;
    for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(PATCH.x + 5.2, PATCH.y + 1.4, 2.4 + i * 0.5, Math.PI * 0.62, Math.PI * 1.35); g.stroke(); } // the rim lines
    g.restore();
    leaf(g, PATCH.x - 0.4, PATCH.y - 0.8, 4.0); g.fillStyle = grey(1); g.fill();
  });
  const c = document.createElement('canvas'); c.width = PAGE_W * K; c.height = PAGE_H * K;
  const g = c.getContext('2d'), img = g.createImageData(c.width, c.height), d = img.data;
  for (let i = 0; i < d.length; i += 4) { d[i] = R[i]; d[i + 1] = G[i]; d[i + 2] = B[i]; d[i + 3] = 255; }
  g.putImageData(img, 0, 0);
  return c;
}
