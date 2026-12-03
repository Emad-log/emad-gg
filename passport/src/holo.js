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

// One channel of a mask, drawn in the page's millimetres. Landscape pages
// (the data page, the inside of the front cover) are drawn turned, as
// textures.js draws them; portrait pages (the back of the data page, the back
// cover) as they stand.
function layer(draw, { W = PAGE_W, H = PAGE_H, k = K, landscape = true } = {}) {
  const c = document.createElement('canvas'); c.width = Math.round(W * k); c.height = Math.round(H * k);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
  g.setTransform(k, 0, 0, k, 0, 0);
  if (landscape) { g.translate(0, H); g.rotate(-Math.PI / 2); } // content: H x W mm, landscape
  draw(g);
  return { data: g.getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height };
}
function pack(R, G, B) {
  const c = document.createElement('canvas'); c.width = R.w; c.height = R.h;
  const g = c.getContext('2d'), img = g.createImageData(c.width, c.height), d = img.data;
  for (let i = 0; i < d.length; i += 4) { d[i] = R.data[i]; d[i + 1] = G.data[i]; d[i + 2] = B.data[i]; d[i + 3] = 255; }
  g.putImageData(img, 0, 0);
  return c;
}

const grey = (v) => { const q = Math.round(Math.max(0, Math.min(1, v)) * 255); return `rgb(${q},${q},${q})`; };

// where the devices sit (content mm; the photo is x 6.5..37.5, y 13.6..54.1, the fields start at x 41)
const MED = { x: 35.6, y: 33.5, r: 4.5 }, LEAF2 = { x: 35.6, y: 44.2, s: 4.4 };
const SCROLL = { x0: 32.4, x1: 40.2, y0: 22.8, y1: 40 };
const PATCH = { x: 27.2, y: 49.6, r: 6.4 };
const TACTILE = [[45, 60.6, 2.6, -0.3], [50.5, 58.8, 2.2, 0.2], [55.6, 60.2, 2.8, -0.1], [61, 57.9, 2.3, 0.35], [66.2, 59.6, 2.6, -0.25], [71.4, 57.3, 2.1, 0.1], [76.2, 58.9, 2.5, 0.3]];
// the second set of devices (makeHoloMask2): the variable laser image in its
// lens, the heat-sensitive red leaf, the clear window round the second portrait
export const VLI = { x: 88.5, y: 58.2, s: 11.4 }; // leaf-shaped lens window, lower middle (photo and number trade places with the angle)
export const THERMO = { x: 114.2, y: 7.2, s: 6.2 }; // the red leaf beside the header, top right
const WIN = { x: 110, y: 25.6, s: 27 }; // the clear window: the leaf round the second portrait (textures.js pageData)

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
    for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(PATCH.x + 5.2, PATCH.y + 1.4, 2.4 + i * 0.5, Math.PI * 0.62, Math.PI * 1.35); g.stroke(); } // the rim lines
    g.restore();
    // CANADA in fine type running round the patch's upper right, as on the real foil
    g.fillStyle = grey(0.85); g.font = '600 1.15px sans-serif'; g.textAlign = 'center';
    const word = 'CANADA', ra = PATCH.r - 0.9;
    for (let i = 0; i < word.length; i++) {
      const a = -Math.PI * 0.42 + i * 0.2;
      g.save(); g.translate(PATCH.x + ra * Math.cos(a), PATCH.y + ra * Math.sin(a)); g.rotate(a + Math.PI / 2); g.fillText(word[i], 0, 0); g.restore();
    }
    // tactile relief: small maple leaves pressed into the polycarbonate in a
    // loose trail between the fields and the machine lines (seen only as the
    // light rakes their edges)
    g.fillStyle = grey(0.25);
    TACTILE.forEach(([x, y, s, r]) => { g.save(); g.translate(x, y); g.rotate(r); leaf(g, 0, 0, s); g.fill(); g.restore(); });
    leaf(g, PATCH.x - 0.4, PATCH.y - 0.8, 4.0); g.fillStyle = grey(1); g.fill();
  });
  return pack(R, G, B);
}

// Data page, second mask:
//   R  the variable laser image: its lens window .4, the number in it 1
//   G  the thermochromic leaf (a bold red outline)
//   B  the clear window: inside .6, its inner shadow line .82, its lit rim 1
export function makeHoloMask2() {
  const R = layer((g) => {
    leaf(g, VLI.x, VLI.y, VLI.s); g.fillStyle = grey(0.4); g.fill();
    g.save(); leaf(g, VLI.x, VLI.y, VLI.s); g.clip();
    g.fillStyle = grey(1); g.font = '700 2.1px monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.save(); g.translate(VLI.x, VLI.y - 0.2); g.scale(1, 1.35); g.fillText('2026', 0, 0); g.restore();
    g.restore();
    g.strokeStyle = grey(0.62); g.lineWidth = 0.22; g.lineJoin = 'round'; leaf(g, VLI.x, VLI.y, VLI.s); g.stroke(); // the lens's raised rim
  });
  const G = layer((g) => {
    g.strokeStyle = grey(1); g.lineJoin = 'round'; g.lineWidth = 0.62;
    leaf(g, THERMO.x, THERMO.y, THERMO.s); g.stroke();
    g.lineWidth = 0.5; g.beginPath(); g.moveTo(THERMO.x, THERMO.y + THERMO.s * 0.12); g.lineTo(THERMO.x, THERMO.y + THERMO.s * 0.62); g.stroke(); // the stem
  });
  const B = layer((g) => {
    leaf(g, WIN.x, WIN.y, WIN.s); g.fillStyle = grey(0.6); g.fill();
    g.lineJoin = 'round';
    g.strokeStyle = grey(0.82); g.lineWidth = 0.32; leaf(g, WIN.x, WIN.y + 0.12, WIN.s * 0.975); g.stroke();
    g.strokeStyle = grey(1); g.lineWidth = 0.34; leaf(g, WIN.x, WIN.y, WIN.s); g.stroke();
  });
  return pack(R, G, B);
}

// A deer, faceted like the 2023 inside-cover deer: planes of the body at
// different levels, so the ink can shade them apart. Units: 0..100 x 0..120.
const DEER = [
  [0.86, [[30, 62], [38, 56], [52, 55], [66, 56], [76, 58], [82, 62], [70, 66], [50, 64], [36, 68]]],
  [1.0, [[36, 68], [50, 64], [70, 66], [82, 62], [84, 70], [82, 78], [78, 82], [68, 84], [56, 84], [46, 84], [40, 86], [31, 88], [28, 78]]],
  [0.72, [[30, 62], [36, 68], [28, 78]]],
  [0.92, [[30, 62], [26, 50], [24, 42], [30, 42], [36, 48], [40, 56], [38, 56]]],
  [0.8, [[22, 27], [34, 27], [35, 32], [31, 38], [29, 44], [25, 44], [23, 38], [21, 32]]],
  [0.64, [[22, 29], [10, 22], [14, 28], [21, 32]]], [0.64, [[34, 29], [46, 22], [42, 28], [35, 32]]],
  [0.7, [[82, 62], [88, 57], [86, 65]]],
  [0.78, [[76, 82], [76, 90], [78, 104], [80, 116], [76, 116], [73, 104], [70, 90], [68, 84]]],
  [0.66, [[72, 86], [66, 100], [66, 116], [63, 116], [62, 100], [64, 86]]],
  [0.78, [[40, 86], [38, 98], [40, 116], [36, 116], [33, 100], [31, 88]]],
  [0.66, [[42, 86], [46, 100], [47, 116], [44, 116], [42, 100], [38, 88]]],
];
const ANTLERS = [[[24, 26], [20, 16], [14, 10], [10, 2]], [[20, 16], [12, 14]], [[17, 12], [17, 4]], [[32, 26], [36, 16], [42, 10], [46, 2]], [[36, 16], [44, 14]], [[39, 12], [39, 4]]];
export const DEER_AT = { x: 5, y: 60, h: 24 }; // inside front cover, lower left (content mm, landscape)
export const FLAKE = { x: 112.5, y: 11.6, r: 7.6 }; // upper right, in the sky over the waterfront

function deer(g, value) {
  const k = DEER_AT.h / 120;
  g.save(); g.translate(DEER_AT.x, DEER_AT.y); g.scale(k, k);
  for (const [v, pts] of DEER) { g.fillStyle = value(v); g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); }
  g.strokeStyle = value(0.7); g.lineWidth = 1.7; g.lineCap = 'round'; g.lineJoin = 'round';
  for (const a of ANTLERS) { g.beginPath(); a.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); }
  g.restore();
}
function snowflake(g, style) {
  // six arms, each a spine with feathered side branches and a leaf-like tip
  const { x, y, r } = FLAKE;
  g.save(); g.translate(x, y); g.lineCap = 'round'; g.lineJoin = 'round';
  for (let i = 0; i < 6; i++) {
    g.save(); g.rotate(i * Math.PI / 3);
    style(g, 0.0, 0.62); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -r); g.stroke();
    for (const [t, len, w] of [[0.3, 0.26, 0.45], [0.5, 0.34, 0.5], [0.7, 0.24, 0.42], [0.86, 0.14, 0.36]]) {
      for (const sd of [-1, 1]) { style(g, t, w); g.beginPath(); g.moveTo(0, -r * t); g.lineTo(sd * r * len * 0.8, -r * (t + len * 0.75)); g.stroke(); }
    }
    style(g, 1, 0.3, true); g.beginPath(); g.ellipse(0, -r * 0.93, r * 0.09, r * 0.16, 0, 0, Math.PI * 2); g.fill();
    g.restore();
  }
  style(g, 0, 0, true); g.beginPath(); g.arc(0, 0, r * 0.16, 0, Math.PI * 2); g.fill();
  g.restore();
}
// Inside front cover (landscape like its page, 125 x 88 mm):
//   R  the deer in colour-shifting ink, by facet
//   G  the snowflake in magnetic colour-shifting ink
//   B  how far along its arm each point of the snowflake is (0 centre, 1 tip)
export function makeInsideFrontMask() {
  const o = { W: 88, H: 125, k: 7 };
  const R = layer((g) => deer(g, grey), o);
  const G = layer((g) => snowflake(g, (gg, t, w, fill) => { gg.strokeStyle = gg.fillStyle = grey(1); gg.lineWidth = w; }), o);
  const B = layer((g) => snowflake(g, (gg, t, w, fill) => {
    // a gradient along the arm: drawn per stroke as its mean distance
    gg.strokeStyle = gg.fillStyle = grey(fill ? t : Math.min(1, t + 0.12)); gg.lineWidth = w;
  }), o);
  // (the spine carries its own gradient: redraw it as a run of short pieces)
  return pack(R, G, B);
}

// Back of the data page (portrait, 87 x 123 mm), the window with the chip:
//   R  the window: inside .6, its lit rim 1
//   G  the chip module .5, its contact plate and die 1
//   B  the antenna wire
export const CHIP = { x: 20.5, y: 104.5, r: 7.2 };
function hexPath(g, x, y, r) { g.beginPath(); for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + i * Math.PI / 3; const px = x + r * Math.cos(a), py = y + r * Math.sin(a); i ? g.lineTo(px, py) : g.moveTo(px, py); } g.closePath(); }
export function makeChipMask() {
  const o = { W: 87, H: 123, k: 8, landscape: false };
  const { x, y, r } = CHIP;
  const R = layer((g) => { hexPath(g, x, y, r); g.fillStyle = grey(0.6); g.fill(); g.strokeStyle = grey(1); g.lineWidth = 0.32; g.lineJoin = 'round'; g.stroke(); }, o);
  const G = layer((g) => {
    g.fillStyle = grey(0.5); g.fillRect(x - 3.4, y - 2.6, 6.8, 5.2); // the module's carrier
    g.fillStyle = grey(1); g.fillRect(x - 0.9, y - 0.9, 1.8, 1.8); // the die
    g.strokeStyle = grey(1); g.lineWidth = 0.08; // bond wires to the coil pads
    for (const [ax, ay] of [[-3, -2.1], [3, -2.1], [-3, 2.1], [3, 2.1]]) { g.beginPath(); g.moveTo(x + ax * 0.33, y + ay * 0.4); g.lineTo(x + ax, y + ay); g.stroke(); }
  }, o);
  const B = layer((g) => {
    g.save(); hexPath(g, x, y, r - 0.4); g.clip();
    g.strokeStyle = grey(1); g.lineWidth = 0.09;
    for (let i = 0; i < 4; i++) { const m = 4.1 + i * 0.55; g.strokeRect(x - m, y - m * 0.78, m * 2, m * 1.56); } // the coil's turns, crossing the window
    g.restore();
  }, o);
  return pack(R, G, B);
}

// Back cover (portrait, 88 x 125 mm, the spine on the right as you look at it):
//   R  the red metallic-foil maple leaves rising up the outer edge
//   G  the debossed maple leaf: its groove, soft-edged, as a height
//   B  unused
export function makeBackMask() {
  const o = { W: 88, H: 125, k: 6, landscape: false };
  const R = layer((g) => {
    // a column of red foil leaves on one stem, some solid, some outline, overlapping (Keesing 2023 cover)
    g.strokeStyle = g.fillStyle = grey(1); g.lineWidth = 0.4; g.beginPath(); g.moveTo(21.5, 119); g.bezierCurveTo(22.5, 104, 20, 84, 21.5, 58); g.stroke();
    [[21, 57, 9.5, 0], [25, 65, 7.5, 0], [15.5, 69, 5.2, 1], [21.5, 75, 6, 1], [25.5, 82, 8, 0], [16, 87, 7, 0], [23.5, 92, 6.2, 1], [18, 98, 6.6, 0], [22, 104, 5, 0]].forEach(([lx, ly, ls, solid], i) => {
      g.save(); g.translate(lx, ly); g.rotate((i % 2 ? 1 : -1) * 0.18);
      leaf(g, 0, 0, ls); if (solid) g.fill(); else { g.lineWidth = 0.3; g.stroke(); }
      g.restore();
    });
  }, o);
  const G = layer((g) => {
    // the big single-line leaf pressed into the cover: open on its lower left, where the red leaves climb
    g.lineJoin = 'round'; g.lineCap = 'round';
    g.beginPath(); g.rect(0, 0, 88, 44); g.rect(37, 44, 51, 81); g.clip();
    for (const [w, v] of [[1.7, 0.35], [1.05, 0.7], [0.55, 1]]) { g.strokeStyle = grey(v); g.lineWidth = w; leaf(g, 30, 64, 90); g.stroke(); }
  }, o);
  const B = layer(() => {}, o);
  return pack(R, G, B);
}
