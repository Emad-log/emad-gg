// Passport geometry: a saddle-stitched booklet.
//
// Book-local frame (centimetres): X across the page (spine at x = 0, fore-edge
// at +X when closed), Y along the spine (page height), Z out of the page.
// Every sheet (both covers and every leaf) is a thin solid whose cross-section
// is a curve that starts at the stitch line and is described by its tangent
// angle along the arc length:
//
//   phi(s) = base + delta * ramp(s) + bend * g(s / W) + twist * row * g(s / W)
//
// - ramp() makes the gutter: leaves leave the stitch line and rise to their
//   level in the stack, so an open spread has a soft gutter dip and a closed
//   book has a rounded spine (the covers use a circular ramp).
// - bend bows a page while it turns. It is spread along the whole sheet, so
//   paper bows; it never folds or creases.
// - twist lets the grabbed corner lead the turn.
//
// The two covers are one continuous strip: their curves meet at the stitch
// line with matching tangents, so the binding reads as one object.

import * as THREE from 'three';

export const DIM = {
  leafW: 8.62, leafH: 12.2, leafR: 0.34,
  coverH: 12.5, coverR: 0.4,   // ~1.2 mm overhang all round, rounded corners
  tCover: 0.08, tPoly: 0.078, tPaper: 0.0195, gap: 0.0036,
  gutter: 3.1,           // gutter ramp length for leaves (3.6 let left-stack ramps cross: a strip of the page below showed through)
  nPaper: 23,
  openAngle: Math.PI - 0.04, // lying open on a desk: covers nearly flat, pages arch at the gutter
};

const PI = Math.PI;

// Test switches (tools/flip-frames.mjs): false restores the old flat-plane
// limit on a leaf's bow and the old release curl, to reproduce the
// page-beneath flash they fixed.
export const TUNE = { restBounds: true, landCurl: true };

// F for a quadratic ramp (1 - u)^2: lateral rise per unit ramp length.
const FQ_N = 512, FQ_MAX = 1.9;
const FQ = new Float32Array(FQ_N + 1);
for (let k = 0; k <= FQ_N; k++) {
  const d = (k / FQ_N) * FQ_MAX;
  let s = 0; const m = 64;
  for (let j = 0; j < m; j++) { const w = (j + 0.5) / m; s += Math.sin(d * w * w); }
  FQ[k] = s / m;
}
function invFQ(target) {
  const sgn = Math.sign(target), t = Math.abs(target);
  if (t <= 0) return 0;
  if (t >= FQ[FQ_N]) return sgn * FQ_MAX;
  let lo = 0, hi = FQ_N;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (FQ[mid] < t) lo = mid; else hi = mid; }
  const f = (t - FQ[lo]) / (FQ[hi] - FQ[lo]);
  return sgn * ((lo + f) / FQ_N) * FQ_MAX;
}
const F_LIN_HALF_PI = (1 - Math.cos(PI / 2)) / (PI / 2);

// ---------------------------------------------------------------------------

class Sheet {
  constructor({ W, H, r, t, kind, materials, edgeShade = 1 }) {
    this.W = W; this.H = H; this.r = r; this.t = t; this.kind = kind;
    this.params = { base: 0, delta: 0, bend: 0, twist: 0, ax: 0, az: 0, rampLen: 1, rampLin: false, ao: 0, aoW: 1, dent: null, lo: -1e9, hi: 1e9, loL: 0, hiL: 0, loD: 0, hiD: 0 };
    this._g = new Float64Array(16).fill(NaN); this._a = new Float64Array(2).fill(NaN); // last applied shape / shading parameters
    const NU = kind === 'cover' ? 40 : 36;
    this.NU = NU;
    // columns: denser near the stitch line
    this.sig = Array.from({ length: NU + 1 }, (_, i) => Math.pow(i / NU, 1.45));
    // rows: dense around the rounded corners
    const ys = [];
    const hc = H / 2 - r, CR = 7, MID = 16;
    for (let k = CR; k >= 1; k--) ys.push(-hc - r * Math.sin((k / CR) * PI / 2));
    for (let k = 0; k <= MID; k++) ys.push(-hc + (2 * hc * k) / MID);
    for (let k = 1; k <= CR; k++) ys.push(hc + r * Math.sin((k / CR) * PI / 2));
    this.ys = ys;
    this.NR = ys.length;
    this.rowLen = ys.map((y) => {
      const dy = Math.abs(y) - hc;
      return dy > 0 ? W - r + Math.sqrt(Math.max(0, r * r - dy * dy)) : W;
    });
    this._build(materials, edgeShade);
  }

  _build(materials, edgeShade) {
    const { NU, NR, W, H, ys, rowLen, sig } = this;
    const gridN = (NU + 1) * NR;
    // outline: bottom row (spine -> corner), fore-edge column, top row (corner -> spine)
    const outline = [];
    for (let i = 0; i <= NU; i++) outline.push([i, 0]);
    for (let j = 1; j < NR - 1; j++) outline.push([NU, j]);
    for (let i = NU; i >= 0; i--) outline.push([i, NR - 1]);
    this.outline = outline;
    const M = outline.length;
    const total = gridN * 2 + M * 2;
    const pos = new Float32Array(total * 3), uv = new Float32Array(total * 2), col = new Float32Array(total * 3);
    this.sArr = new Float32Array(total); // arc length per vertex (for AO)
    let v = 0;
    for (let face = 0; face < 2; face++) {
      for (let j = 0; j < NR; j++) for (let i = 0; i <= NU; i++) {
        const s = sig[i] * rowLen[j];
        uv[v * 2] = face === 0 ? s / W : 1 - s / W;
        uv[v * 2 + 1] = (ys[j] + H / 2) / H;
        this.sArr[v] = s;
        v++;
      }
    }
    for (let k = 0; k < M; k++) {
      const [i, j] = outline[k];
      // head and tail edges sample the tab-free end of the edge texture along
      // their length, so their grime and tone vary instead of one flat colour
      const along = j === 0 || j === NR - 1 ? 0.66 + 0.33 * sig[i] : (H / 2 - ys[j]) / H;
      for (let f = 0; f < 2; f++) {
        uv[v * 2] = along; uv[v * 2 + 1] = f;
        this.sArr[v] = sig[i] * rowLen[j];
        v++;
      }
    }
    // indices
    const idx = [];
    const g0 = 0;
    for (let j = 0; j < NR - 1; j++) for (let i = 0; i < NU; i++) {
      const a = j * (NU + 1) + i, b = a + 1, c = a + NU + 1, d = c + 1;
      idx.push(a, b, d, a, d, c);
    }
    const frontCount = idx.length;
    for (let j = 0; j < NR - 1; j++) for (let i = 0; i < NU; i++) {
      const a = gridN + j * (NU + 1) + i, b = a + 1, c = a + NU + 1, d = c + 1;
      idx.push(a, d, b, a, c, d);
    }
    const backCount = idx.length - frontCount;
    const e0 = gridN * 2;
    for (let k = 0; k < M - 1; k++) {
      const a = e0 + k * 2, b = a + 1, c = a + 2, d = a + 3; // a,c front ; b,d back
      idx.push(a, b, d, a, d, c);
    }
    const edgeCount = idx.length - frontCount - backCount;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(total * 3), 3).setUsage(THREE.DynamicDrawUsage));
    geo.setIndex(idx);
    geo.addGroup(g0, frontCount, 0);
    geo.addGroup(frontCount, backCount, 1);
    geo.addGroup(frontCount + backCount, edgeCount, 2);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 30);
    geo.boundingBox = new THREE.Box3(new THREE.Vector3(-20, -20, -20), new THREE.Vector3(20, 20, 20));
    this.geo = geo;
    this.mesh = new THREE.Mesh(geo, materials);
    this.mesh.castShadow = true; this.mesh.receiveShadow = true;
    this.edgeShade = edgeShade;
    this.gridN = gridN; this.M = M;
    // scratch for path integration
    this.K = 110;
    this.px = new Float32Array(this.K + 1); this.pz = new Float32Array(this.K + 1);
    // What never changes, worked out once per grid vertex: its arc length,
    // where that falls on the integrated path, the paper's cockle and the
    // sheet's half thickness there.
    const W1 = NU + 1, ds = W / this.K, half = this.t / 2;
    this.sG = new Float64Array(gridN); this.k0G = new Int32Array(gridN); this.frG = new Float64Array(gridN);
    this.ckG = new Float64Array(gridN); this.hhG = new Float64Array(gridN);
    for (let j = 0; j < NR; j++) for (let i = 0; i <= NU; i++) {
      const g = j * W1 + i, sv = sig[i] * rowLen[j], y = ys[j];
      const kf = sv / ds, k0 = Math.min(this.K - 1, Math.floor(kf));
      this.sG[g] = sv; this.k0G[g] = k0; this.frG[g] = kf - k0;
      // paper is never dead flat: a slight cockle, identical for every leaf
      // (and only ever lifting) so neighbouring sheets can't cross
      this.ckG[g] = this.kind !== 'cover' ? 0.042 * Math.min(1, sv / 3) * (0.5 + 0.5 * Math.sin(sv * 0.9 + 0.6) * Math.sin(y * 0.42 + 1.1)) : 0;
      // the polycarbonate leaf is sewn in on a thin flexible hinge
      if (this.kind === 'poly') { const u = Math.min(1, Math.max(0, (sv - 0.12) / 0.7)); this.hhG[g] = 0.004 + (half - 0.004) * u * u * (3 - 2 * u); } else this.hhG[g] = half;
    }
    // Rows of the same length have the same cross-section unless the sheet is
    // twisted: the straight middle rows all share one, and the corner rows
    // pair up top and bottom. Each distinct length is worked out once.
    this.rowClass = new Int32Array(NR); this.classRow = [];
    for (let j = 0; j < NR; j++) {
      let c = this.classRow.findIndex((r) => rowLen[r] === rowLen[j]);
      if (c < 0) { c = this.classRow.length; this.classRow.push(j); }
      this.rowClass[j] = c;
    }
    const CN = this.classRow.length * W1;
    this.cX = new Float64Array(CN); this.cZ = new Float64Array(CN); this.cNx = new Float64Array(CN); this.cNz = new Float64Array(CN); this.cAo = new Float64Array(CN);
  }

  // Applies new parameters and rebuilds only what changed: the shape (and its
  // normals), or just the gutter shading, or nothing. Compared as numbers: a
  // string signature per sheet per frame was a steady stream of garbage.
  setParams(p) {
    Object.assign(this.params, p);
    const q = this.params, dn = q.dent, g = this._g, a = this._a;
    const gv = [q.base, q.delta, q.bend, q.twist, q.ax, q.az, q.rampLen, dn ? dn.s : 0, dn ? dn.y : 0, dn ? dn.d : 0, q.lo, q.hi, q.loL, q.hiL, q.loD, q.hiD];
    let shape = false;
    for (let i = 0; i < gv.length; i++) if (!(Math.abs(gv[i] - g[i]) <= 5e-6)) { shape = true; break; } // (written so the first call, against NaN, counts as changed)
    const shade = !(Math.abs(q.ao - a[0]) <= 5e-6) || !(Math.abs(q.aoW - a[1]) <= 5e-6);
    if (!shape && !shade) return false;
    if (shape) { for (let i = 0; i < gv.length; i++) g[i] = gv[i]; this._update(); }
    a[0] = q.ao; a[1] = q.aoW;
    this._shade();
    return true;
  }

  phi(s, rowW) {
    const q = this.params, u = s / this.W;
    let r;
    if (s >= q.rampLen) r = 0;
    else { const x = 1 - s / q.rampLen; r = q.rampLin ? x : x * x; }
    // Leaves bow and twist only outside the gutter ramp. Inside it the ramp
    // alone sets how high the leaf sits in its stack; letting the bend reach
    // in there lowered a lifting leaf under the sheets above it (they then
    // showed through it as a band).
    let ub = u;
    if (this.kind !== 'cover') ub = Math.max(0, (s - q.rampLen) / Math.max(1e-3, this.W - q.rampLen));
    const g = this.kind === 'poly' ? ub : 0.5 * ub + 0.5 * ub * ub;
    // A leaf may bow and twist, but it never passes through either stack: its
    // tangent stays between the shape it has at rest on the right (its gutter
    // ramp loD and the slight lift loL of its outer edge) and the shape it has
    // at rest on the left (hiD, hiL).
    //  - The limits used to be the flat planes 0 and the open angle. Resting
    //    pages are not flat, so a page that landed with any bend left in it
    //    dipped under the lifted edge of the page beneath, which then showed
    //    through it for a few frames (pass 44).
    //  - And with the book closed the open angle is 0, so every leaf was
    //    pressed onto one plane: the closed page block was hollow, and filled
    //    out as the cover opened (pass 45).
    return Math.min(q.hi + q.hiD * r - q.hiL * g, Math.max(q.lo + q.loD * r + q.loL * g, q.base + q.delta * r + (q.bend + q.twist * rowW) * g));
  }

  // end point (centre row) of the mid-surface
  endPoint() {
    const j = Math.floor(this.NR / 2);
    const NU = this.NU, gi = j * (NU + 1) + NU;
    const pos = this.geo.attributes.position.array;
    // mid-surface = average of front and back vertices
    const a = gi * 3, b = (gi + this.gridN) * 3;
    return { x: (pos[a] + pos[b]) / 2, z: (pos[a + 2] + pos[b + 2]) / 2 };
  }

  // Positions and normals. Normals come straight from the grid (the cross
  // product of each vertex's two neighbours' differences), not from a pass
  // over every triangle: that pass was most of the cost of a page turn.
  _update() {
    const { NU, NR, ys, H, K, px, pz, gridN, outline, sG, k0G, frG, ckG, hhG } = this;
    const q = this.params;
    const pos = this.geo.attributes.position.array, nor = this.geo.attributes.normal.array;
    const Smax = this.W;
    const ds = Smax / K;
    const twisting = Math.abs(q.twist) > 1e-5, dent = q.dent && q.dent.d > 0 ? q.dent : null;
    const W1 = NU + 1;
    if (!twisting && !dent) {
      // one path for the whole sheet, one cross-section per distinct row length
      const rowW0 = ys[0] / (H / 2);
      px[0] = q.ax; pz[0] = q.az;
      for (let k = 0; k < K; k++) {
        const f = this.phi((k + 0.5) * ds, rowW0);
        px[k + 1] = px[k] + Math.cos(f) * ds;
        pz[k + 1] = pz[k] + Math.sin(f) * ds;
      }
      const { rowClass, classRow, cX, cZ, cNx, cNz } = this;
      for (let c = 0; c < classRow.length; c++) {
        const g0 = classRow[c] * W1, o = c * W1;
        for (let i = 0; i <= NU; i++) {
          const g = g0 + i, k0 = k0G[g], fr = frG[g];
          cX[o + i] = px[k0] + (px[k0 + 1] - px[k0]) * fr;
          cZ[o + i] = pz[k0] + (pz[k0 + 1] - pz[k0]) * fr;
          const f = this.phi(sG[g], 0);
          cNx[o + i] = -Math.sin(f); cNz[o + i] = Math.cos(f);
        }
      }
      for (let j = 0; j < NR; j++) {
        const o = rowClass[j] * W1, y = ys[j];
        for (let i = 0; i <= NU; i++) {
          const g = j * W1 + i, x = cX[o + i], z = cZ[o + i], nx = cNx[o + i], nz = cNz[o + i], hh = hhG[g], dz = ckG[g];
          const vf = g * 3, vb = (g + gridN) * 3;
          pos[vf] = x + nx * (hh + dz); pos[vf + 1] = y; pos[vf + 2] = z + nz * (hh + dz);
          pos[vb] = x - nx * (hh - dz); pos[vb + 1] = y; pos[vb + 2] = z - nz * (hh - dz);
        }
      }
    } else {
      // twisted (a held page) or dented: every row has its own cross-section
      for (let j = 0; j < NR; j++) {
        const rowW = (ys[j] / (H / 2));
        if (j === 0 || twisting) {
          px[0] = q.ax; pz[0] = q.az;
          for (let k = 0; k < K; k++) {
            const f = this.phi((k + 0.5) * ds, rowW);
            px[k + 1] = px[k] + Math.cos(f) * ds;
            pz[k + 1] = pz[k] + Math.sin(f) * ds;
          }
        }
        const y = ys[j];
        for (let i = 0; i <= NU; i++) {
          const g = j * W1 + i, sv = sG[g], k0 = k0G[g], fr = frG[g];
          const x = px[k0] + (px[k0 + 1] - px[k0]) * fr;
          const z = pz[k0] + (pz[k0 + 1] - pz[k0]) * fr;
          const f = this.phi(sv, rowW);
          const nx = -Math.sin(f), nz = Math.cos(f);
          const vf = g, vb = vf + gridN;
          const hh = hhG[g];
          let dz = 0;
          if (dent) {
            const ds2 = sv - dent.s, dy = y - dent.y;
            const r2 = (ds2 * ds2) / 0.7 + (dy * dy) / 1.1;
            dz = -dent.d * Math.exp(-r2) + dent.d * 0.18 * Math.exp(-r2 / 4);
          }
          dz += ckG[g];
          pos[vf * 3] = x + nx * (hh + dz); pos[vf * 3 + 1] = y; pos[vf * 3 + 2] = z + nz * (hh + dz);
          pos[vb * 3] = x - nx * (hh - dz); pos[vb * 3 + 1] = y; pos[vb * 3 + 2] = z - nz * (hh - dz);
        }
      }
    }
    // face normals from the grid: front faces along (d/ds x d/dy), back faces opposite
    for (let face = 0; face < 2; face++) {
      const off = face * gridN, sgn = face ? -1 : 1;
      for (let j = 0; j < NR; j++) {
        const j0 = j > 0 ? j - 1 : j, j1 = j < NR - 1 ? j + 1 : j;
        for (let i = 0; i <= NU; i++) {
          const i0 = i > 0 ? i - 1 : i, i1 = i < NU ? i + 1 : i;
          const a = (off + j * W1 + i0) * 3, b = (off + j * W1 + i1) * 3, c = (off + j0 * W1 + i) * 3, d = (off + j1 * W1 + i) * 3;
          const sx = pos[b] - pos[a], sy = pos[b + 1] - pos[a + 1], sz = pos[b + 2] - pos[a + 2];
          const tx = pos[d] - pos[c], ty = pos[d + 1] - pos[c + 1], tz = pos[d + 2] - pos[c + 2];
          let nx = sy * tz - sz * ty, ny = sz * tx - sx * tz, nz = sx * ty - sy * tx;
          const l = sgn / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
          const o = (off + j * W1 + i) * 3;
          nor[o] = nx * l; nor[o + 1] = ny * l; nor[o + 2] = nz * l;
        }
      }
    }
    // edge strip copies the outline vertices; its normal points out of the sheet, in the sheet's own plane
    const e0 = gridN * 2, M = outline.length;
    for (let k = 0; k < M; k++) {
      const [i, j] = outline[k];
      const vf = j * W1 + i, vb = vf + gridN;
      const a = (e0 + k * 2) * 3, b = a + 3;
      // leaf edge strips reach a little past their own faces, so neighbouring
      // strips overlap and close the air gaps; otherwise the dark gaps between
      // sub-pixel sheets alias into a braid pattern along the page block
      let ex = pos[vf * 3] - pos[vb * 3], ez = pos[vf * 3 + 2] - pos[vb * 3 + 2];
      const el = Math.hypot(ex, ez) || 1, grow = this.kind === 'cover' ? 0 : 0.0016; // a hairline of shadow shows between sheets
      ex = ex / el * grow; ez = ez / el * grow;
      pos[a] = pos[vf * 3] + ex; pos[a + 1] = pos[vf * 3 + 1]; pos[a + 2] = pos[vf * 3 + 2] + ez;
      pos[b] = pos[vb * 3] - ex; pos[b + 1] = pos[vb * 3 + 1]; pos[b + 2] = pos[vb * 3 + 2] - ez;
      // outward = (tangent along the outline) x (the face normal there)
      const [ip, jp] = outline[k > 0 ? k - 1 : k], [in_, jn] = outline[k < M - 1 ? k + 1 : k];
      const p0 = (jp * W1 + ip) * 3, p1 = (jn * W1 + in_) * 3, fn = vf * 3;
      const ux = pos[p1] - pos[p0], uy = pos[p1 + 1] - pos[p0 + 1], uz = pos[p1 + 2] - pos[p0 + 2];
      let ox = uy * nor[fn + 2] - uz * nor[fn + 1], oy = uz * nor[fn] - ux * nor[fn + 2], oz = ux * nor[fn + 1] - uy * nor[fn];
      const ol = 1 / (Math.sqrt(ox * ox + oy * oy + oz * oz) || 1);
      ox *= ol; oy *= ol; oz *= ol;
      nor[a] = nor[b] = ox; nor[a + 1] = nor[b + 1] = oy; nor[a + 2] = nor[b + 2] = oz;
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.normal.needsUpdate = true;
    this.version = (this.version || 0) + 1;
  }

  // Gutter occlusion and edge tone, baked as vertex colour. It changes on the
  // pages either side of a turning leaf every frame, while their shape does
  // not: kept apart from _update so those pages only recolour.
  _shade() {
    const { NU, NR, ys, sig, H, gridN, outline, sG, rowClass, classRow, cAo } = this;
    const q = this.params, col = this.geo.attributes.color.array, W1 = NU + 1;
    const k1 = 1 / (0.42 * q.aoW), k2 = 1 / (2.1 * q.aoW);
    // (the shading only depends on how far a point is from the gutter: once per distinct row length)
    for (let c = 0; c < classRow.length; c++) {
      const g0 = classRow[c] * W1, o = c * W1;
      for (let i = 0; i <= NU; i++) { const s = sG[g0 + i]; cAo[o + i] = Math.max(0.2, 1 - q.ao * Math.exp(-s * k1) - q.ao * 0.36 * Math.exp(-s * k2)); } // a deep crease, a short soft skirt: type near the gutter stays readable
    }
    for (let j = 0; j < NR; j++) {
      const o = rowClass[j] * W1;
      for (let i = 0; i <= NU; i++) {
        const ao = cAo[o + i];
        const vf = (j * W1 + i) * 3, vb = vf + gridN * 3;
        col[vf] = col[vf + 1] = col[vf + 2] = ao;
        col[vb] = col[vb + 1] = col[vb + 2] = ao;
      }
    }
    if (!this._edgeShaded) {
      // edge shading never changes: handled corners and the gutter end of each edge go darker
      const e0 = gridN * 2;
      for (let k = 0; k < outline.length; k++) {
        const [i, j] = outline[k];
        const a = (e0 + k * 2) * 3, b = a + 3;
        const yN = Math.abs(ys[j]) / (H / 2), sN = sig[i];
        const sh = this.edgeShade * (1 - 0.2 * Math.pow(yN, 6) - (this.kind !== 'cover' ? 0.22 * Math.pow(1 - sN, 3) : 0));
        col[a] = col[a + 1] = col[a + 2] = sh;
        col[b] = col[b + 1] = col[b + 2] = sh;
      }
      this._edgeShaded = true;
    }
    this.geo.attributes.color.needsUpdate = true;
  }
}

// ---------------------------------------------------------------------------

export class Book {
  // mats: { cover: [outer, inner, edge], back: [inner, outer, edge], leaves: [[front, back, edge], ...] }
  constructor(mats) {
    const D = DIM;
    this.group = new THREE.Group();
    this.leaves = [];
    const nLeaves = mats.leaves.length;
    const th = [];
    for (let i = 0; i < nLeaves; i++) {
      const kind = i === 0 ? 'poly' : 'paper';
      const t = kind === 'poly' ? D.tPoly : D.tPaper;
      th.push(t);
      // a real block is uneven: sheets differ a little in tone and trim
      const hsh = ((i * 7919) % 13) / 13, hsh2 = ((i * 104729) % 11) / 11;
      // each sheet a slightly different off-white; kept narrow, because sheets
      // thinner than a pixel alternating in tone alias into a braid pattern
      const shade = kind === 'poly' ? 0.95 : 0.76 + 0.2 * hsh * hsh2 + 0.04 * hsh;
      const s = new Sheet({ W: D.leafW - (kind === 'poly' ? 0 : 0.14 * hsh2), H: D.leafH - 0.08 * hsh, r: D.leafR, t, kind, materials: mats.leaves[i], edgeShade: shade });
      s.index = i;
      this.leaves.push(s);
      this.group.add(s.mesh);
    }
    this.th = th;
    this.S = D.gap + th.reduce((a, t) => a + t + D.gap, 0);
    this.Lc = (this.S / 2 + D.tCover / 2) / F_LIN_HALF_PI;
    this.c = D.tCover / 2 + D.gap;
    const coverW = D.leafW + 0.22 + this.c + this.Lc * (1 - F_LIN_HALF_PI); // ~2 mm cover overhang
    this.coverW = coverW;
    this.front = new Sheet({ W: coverW, H: D.coverH, r: D.coverR, t: D.tCover, kind: 'cover', materials: mats.cover, edgeShade: 1 });
    this.back = new Sheet({ W: coverW, H: D.coverH, r: D.coverR, t: D.tCover, kind: 'cover', materials: mats.back, edgeShade: 1 });
    this.group.add(this.front.mesh, this.back.mesh);
    this.front.mesh.userData.sheet = 'front';
    this.back.mesh.userData.sheet = 'back';
    this.leaves.forEach((l, i) => { l.mesh.userData.sheet = i; });

    // state
    this.cover = { p: 0, bend: 0, twist: 0 };
    this.turn = this.leaves.map(() => ({ p: 0, bend: 0, twist: 0 }));
    this.offset = new THREE.Vector3();
    this.update();
  }

  get thetaF() { return this.cover.p * DIM.openAngle; }

  update() {
    const D = DIM;
    const tf = this.thetaF;
    const out = tf / 2 + PI;
    const ax = this.c * Math.cos(out), az = this.c * Math.sin(out);
    const cb = this.cover.bend;
    const openness = Math.min(1, this.cover.p * 1.4);
    // covers (one strip: front starts at base+delta = pi/2 + tf/2, back at tf/2 - pi/2)
    // a soft cover never lies dead flat: the closed front springs up a little
    const warp = 0.034 * (1 - Math.min(1, this.cover.p * 4)); // a soft cover cups up a little: under a millimetre of gape over the page block at the fore-edge
    this.front.setParams({ base: tf, delta: PI / 2 - tf / 2, bend: cb + warp, twist: this.cover.twist, ax, az, rampLen: this.Lc, rampLin: true, ao: 0.28 * openness });
    this.back.setParams({ base: 0, delta: tf / 2 - PI / 2, bend: 0, twist: 0, ax, az, rampLen: this.Lc, rampLin: true, ao: 0.28 * openness });
    const fe = this.front.endPoint(), be = this.back.endPoint();
    const latB = be.z + D.tCover / 2;
    const pnx = Math.sin(tf), pnz = -Math.cos(tf);
    const latF = fe.x * pnx + fe.z * pnz + D.tCover / 2;
    // leaves
    const n = this.leaves.length;
    for (let i = 0; i < n; i++) {
      const T = this.turn[i];
      let right = latB + D.gap + this.th[i] / 2;
      for (let j = i + 1; j < n; j++) right += (this.th[j] + D.gap) * (1 - this.turn[j].p);
      let left = latF + D.gap + this.th[i] / 2;
      for (let j = 0; j < i; j++) left += (this.th[j] + D.gap) * this.turn[j].p;
      const dR = invFQ(right / D.gutter), dL = -invFQ(left / D.gutter);
      const p = T.p;
      const mid = p * tf;
      // paper lying under the stiff data card can't lift, so the right stack only
      // lifts once the card has been turned off it (faded in as it turns)
      const cardOff = Math.min(1, Math.max(0, (this.turn[0].p - 0.3) / 0.4));
      const fan = 1 + 0.7 * (p < 0.5 ? (n - 1 - i) / n : i / n); // higher sheets in a stack curl a touch more
      const lift = this.th[i] < 0.05 ? 0.045 * fan * openness * (1 - 2 * p) * (p < 0.5 ? cardOff : 1) : 0;
      // the same lift at rest on either side: the floor and ceiling of this leaf's bow
      const restR = this.th[i] < 0.05 ? 0.045 * (1 + 0.7 * (n - 1 - i) / n) * openness * cardOff : 0;
      const restL = this.th[i] < 0.05 ? 0.045 * (1 + 0.7 * i / n) * openness : 0;
      // the root stays at its stack height early and late in a turn, so a
      // lifting (hovered) page never drops below where it rests
      const ps = p <= 0.12 ? 0 : p >= 0.88 ? 1 : ((p - 0.12) / 0.76) * ((p - 0.12) / 0.76) * (3 - 2 * ((p - 0.12) / 0.76));
      const delta = dR + (dL - dR) * ps;
      // Gutter shadow, continuous with the turn: it is strongest on a page
      // lying flat and exposed in either stack, fades and narrows as that page
      // lifts (a hover peek, a drag, a turn), and fades in on the page beneath
      // as the one covering it lifts away -- no on/off switch at rest.
      const sm = (a, b, x) => { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * (3 - 2 * u); };
      let expR = 1, expL = 1;
      for (let j = 0; j < i; j++) expR *= sm(0, 0.5, this.turn[j].p);
      for (let j = i + 1; j < n; j++) expL *= sm(0, 0.5, 1 - this.turn[j].p);
      const flatR = 1 - sm(0, 0.28, p), flatL = 1 - sm(0, 0.28, 1 - p);
      const vis = expR * flatR + expL * flatL, flat = Math.max(flatR, flatL);
      // Limits on the bow (see Sheet.phi). A leaf lying at rest is already its
      // rest shape and needs none; giving it limits that move with its
      // neighbours' turns rebuilt every sheet of the book every frame.
      const atRest = (p === 0 || p === 1) && T.bend === 0 && T.twist === 0;
      const lim = !TUNE.restBounds ? { lo: 0, hi: tf, loL: 0, hiL: 0, loD: 0, hiD: 0 }
        : atRest ? { lo: -1e9, hi: 1e9, loL: 0, hiL: 0, loD: 0, hiD: 0 }
          : { lo: 0, hi: tf, loL: restR, hiL: restL, loD: dR, hiD: dL };
      this.leaves[i].setParams({
        // the bend is centred on the turn, but the root can't rotate into either stack
        // resting paper lifts a little at its outer edge on an open book (+ on the right
        // stack, - on the left, fading to nothing mid-turn); every leaf in a stack
        // shares it, so they stay nested
        base: Math.min(tf, Math.max(0, mid - (T.bend + lift) * 0.5)), delta, bend: T.bend + lift, twist: T.twist, ax: 0, az: 0,
        rampLen: D.gutter, rampLin: false, ...lim,
        ao: (0.2 + 0.54 * Math.min(1, vis)) * openness, aoW: 0.55 + 0.45 * flat,
      });
    }
    // keep the back cover where it is: its flat part sits on z = 0
    this.offset.set(0, 0, -be.z);
    this.group.position.copy(this.offset);
    // extents for framing
    this.extent = { fe, be, z: -be.z };
  }

  _isTop(i) {
    // top of the right stack or top of the left stack
    const n = this.leaves.length;
    let turned = 0; for (let j = 0; j < n; j++) if (this.turn[j].p > 0.5) turned = j + 1;
    return i === turned || i === turned - 1;
  }

  meshes() { return [this.front.mesh, this.back.mesh, ...this.leaves.map((l) => l.mesh)]; }

  sheet(key) { return key === 'front' ? this.front : key === 'back' ? this.back : this.leaves[key]; }

  // press a soft dent into one sheet (thumb pad); other sheets are released
  setDent(key, s, y, d) {
    const target = this.sheet(key);
    for (const sh of [this.front, this.back, ...this.leaves]) {
      const want = sh === target && d > 0.0005 ? { s, y, d } : null;
      const cur = sh.params.dent;
      if (!want && !cur) continue;
      sh.setParams({ dent: want });
    }
  }
}
