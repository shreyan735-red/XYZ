// Chapter 7's places: the narrator's flat (hallway and four rooms), his street at night, and the lonely road.
// The flat is lit by a small radiosity bake made at load: eight light channels per texel and per prop vertex, mixed by uniforms, plus one real shadow light.
import { THREE, W, H, PI, TAU, clamp, lerp, esin, rng } from './core.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
const V = (x, y, z) => new THREE.Vector3(x, y, z), col = c => new THREE.Color(c);

// ---------- shared: one tileable noise texture (R broad, G medium, B grain, A streaky) ----------
let NT = null;
function noiseTex() {
  if (NT) return NT;
  const N = 512, d = new Uint8Array(N * N * 4), r = rng(77);
  const layer = (fx, fy, oct, gain = 0.55) => {
    const out = new Float32Array(N * N); let a = 1, sum = 0;
    for (let o = 0; o < oct; o++) {
      const gx = Math.min(N, fx << o), gy = Math.min(N, fy << o), g = new Float32Array(gx * gy).map(() => r());
      const ix = new Int32Array(N), wx = new Float32Array(N);
      for (let x = 0; x < N; x++) { const q = x * gx / N; ix[x] = q | 0; const f = q - ix[x]; wx[x] = f * f * (3 - 2 * f); }
      for (let y = 0; y < N; y++) { const q = y * gy / N, j = q | 0, f = q - j, wy = f * f * (3 - 2 * f), a0 = j * gx, a1 = ((j + 1) % gy) * gx;
        for (let x = 0; x < N; x++) { const i = ix[x], k = (i + 1) % gx, w = wx[x]; out[y * N + x] += a * ((g[a0 + i] * (1 - w) + g[a0 + k] * w) * (1 - wy) + (g[a1 + i] * (1 - w) + g[a1 + k] * w) * wy); } }
      sum += a; a *= gain;
    }
    return out.map(v => v / sum);
  };
  [layer(5, 5, 6), layer(32, 32, 4), layer(256, 256, 2, 0.8), layer(4, 48, 4, 0.7)].forEach((l, c) => { for (let i = 0; i < N * N; i++) d[i * 4 + c] = clamp((l[i] - 0.5) * (c === 2 ? 1 : 1.6) + 0.5) * 255; });
  NT = new THREE.DataTexture(d, N, N); NT.wrapS = NT.wrapT = THREE.RepeatWrapping; NT.magFilter = THREE.LinearFilter; NT.minFilter = THREE.LinearMipmapLinearFilter; NT.generateMipmaps = true; NT.anisotropy = 1; NT.needsUpdate = true;
  return NT;
}
const NG = 'uniform sampler2D tN;\n#define N4(p) texture2D(tN, p)\n';

// ====================================================================================================================
// THE FLAT.  x across (hall is 1.25 wide), z: camera end 0.6, front door -5.9. Left is -x.
// ====================================================================================================================
const HX = 0.625, CH = 2.35, ZB = 0.6, ZF = -5.9, WT = 0.1, DW = 0.76, DH = 1.98, FW = 0.86, FH = 2.03;
const ROOM = [ // b: x0 x1 y0 y1 z0 z1; res: lightmap texel; fk: floor kind
  { n: 'hall', b: [-HX, HX, 0, CH, ZF, ZB], wall: '#cbc1a9', res: 0.055, fk: 0 },
  { n: 'living', b: [-3.9, -HX - WT, 0, CH, -2.85, ZB], wall: '#b3ac93', res: 0.12, fk: 0 },
  { n: 'bedroom', b: [HX + WT, 3.9, 0, CH, -3.35, ZB], wall: '#a9aeb0', res: 0.12, fk: 0 },
  { n: 'kitchen', b: [-3.6, -HX - WT, 0, CH, ZF, -2.95], wall: '#c4c1b2', res: 0.12, fk: 1 },
  { n: 'bath', b: [HX + WT, 2.7, 0, CH, ZF, -3.45], wall: '#b9c2c0', res: 0.12, fk: 2 },
  { n: 'landing', b: [-1.4, 1.4, 0, CH + 0.2, -8.4, ZF - 0.12], wall: '#8f9a94', res: 0.13, fk: 3 },
];
const PORTAL = [ // s: side, z: centre, r: room; the leaf hangs on the far jamb and opens into the room
  { s: -1, z: -1.55, r: 1, open: 1.2 }, { s: 1, z: -2.5, r: 2, open: 1.05 }, { s: -1, z: -3.7, r: 3, open: 1.32 }, { s: 1, z: -4.25, r: 4, open: 0.95 },
];
const NCH = 8; // 0 pendant, 1 living lamp, 2 bedroom lamp, 3 kitchen + bathroom, 4 small lamp on the hall floor, 5 windows, 6 standard lamp by the chair, 7 landing
const PEND = V(0, 2.02, -3.0), LAMPA = V(0.475, 1.27, -1.2), LAMPB = V(0.43, 0.36, -3.3), LIVL = V(-1.8, 1.12, -2.5), BEDL = V(1.5, 0.95, -3.05);
const WINS = [[-3.88, 1.5, -1.3, 1.5, 1.15, 1], [3.88, 1.5, -1.6, 1.3, 1.15, -1], [-3.58, 1.55, -4.6, 1.1, 0.95, 1]]; // x y z w h, facing
const SRC = [
  { c: 0, r: 0, p: PEND.toArray(), s: 0.13, I: 1 }, { c: 1, r: 1, p: LIVL.toArray(), s: 0.12, I: 1 }, { c: 2, r: 2, p: BEDL.toArray(), s: 0.12, I: 1 },
  { c: 3, r: 3, p: [-2.1, 2.25, -4.4], s: 0.25, I: 1 }, { c: 3, r: 4, p: [1.6, 2.25, -4.7], s: 0.15, I: 0.45 }, { c: 4, r: 0, p: LAMPB.toArray(), s: 0.08, I: 1 },
  { c: 5, r: 1, win: WINS[0], I: 1 }, { c: 5, r: 2, win: WINS[1], I: 1 }, { c: 5, r: 3, win: WINS[2], I: 0.8 },
  { c: 6, r: 0, p: LAMPA.toArray(), s: 0.13, I: 1 }, { c: 7, r: 5, p: [0.5, 2.35, -7.1], s: 0.12, I: 1 },
];
const inP = (p, z, y) => Math.abs(z - p.z) < DW / 2 && y < DH;

function makeBake() {
  const r = rng(5), AW = 512; let ax = 0, ay = 0, shelf = 0;
  const faces = ROOM.map(R => { const [x0, x1, y0, y1, z0, z1] = R.b; return [0, 1, 2, 3, 4, 5].map(f => {
    const [u0, u1] = f < 2 ? [z0, z1] : [x0, x1], [v0, v1] = (f === 2 || f === 3) ? [z0, z1] : [y0, y1];
    const nu = Math.ceil((u1 - u0) / R.res) + 1, nv = Math.ceil((v1 - v0) / R.res) + 1;
    if (ax + nu > AW) { ax = 0; ay += shelf; shelf = 0; }
    const F = { u0, v0, lu: u1 - u0, lv: v1 - v0, nu, nv, ax, ay }; ax += nu; shelf = Math.max(shelf, nv); return F; }); });
  const AH = ay + shelf, NTX = AW * AH, E = new Float32Array(NTX * NCH), D = new Float32Array(NTX * NCH), alb = new Float32Array(NTX);
  const NOR = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  const texel = (ri, f, x, y, z) => { const F = faces[ri][f], u = f < 2 ? z : x, v = (f === 2 || f === 3) ? z : y;
    const i = clamp(Math.round((u - F.u0) / F.lu * (F.nu - 1)), 0, F.nu - 1), j = clamp(Math.round((v - F.v0) / F.lv * (F.nv - 1)), 0, F.nv - 1); return (F.ay + j) * AW + F.ax + i; };
  function trace(ri, x, y, z, dx, dy, dz) { // -> index of the texel hit
    for (let hop = 0; hop < 4; hop++) {
      const b = ROOM[ri].b, tx = dx > 0 ? (b[1] - x) / dx : (b[0] - x) / dx, ty = dy > 0 ? (b[3] - y) / dy : (b[2] - y) / dy, tz = dz > 0 ? (b[5] - z) / dz : (b[4] - z) / dz;
      const t = Math.min(tx, ty, tz), hx = x + dx * t, hy = y + dy * t, hz = z + dz * t;
      if (t === tx && ri < 5) {
        let p = null; if (ri === 0) { for (const q of PORTAL) if ((q.s > 0) === (dx > 0) && inP(q, hz, hy)) p = q; } else if ((PORTAL[ri - 1].s > 0) !== (dx > 0) && inP(PORTAL[ri - 1], hz, hy)) p = PORTAL[ri - 1];
        if (p) { const k = WT / Math.abs(dx), nz = hz + dz * k, ny = hy + dy * k; if (inP(p, nz, ny) && ny > 0) { x = hx + Math.sign(dx) * (WT + 1e-4); y = ny; z = nz; ri = ri === 0 ? p.r : 0; continue; } }
      }
      return texel(ri, t === tx ? (dx > 0 ? 1 : 0) : t === ty ? (dy > 0 ? 3 : 2) : (dz > 0 ? 5 : 4), hx, hy, hz);
    }
    return texel(ri, 2, x, y, z);
  }
  function through(p, x, y, z, lx, ly, lz) { const d = lx - x; for (let i = 0; i < 2; i++) { const k = (p.s * (HX + i * WT) - x) / d; if (!(k > 0 && k < 1) || !inP(p, z + (lz - z) * k, y + (ly - y) * k)) return false; } return true; }
  function vis(ri, x, y, z, S, lx, ly, lz) {
    if (ri === S.r) return true;
    if (ri === 5 || S.r === 5) { if (ri !== 0 && S.r !== 0) return false; const k = (ZF - z) / (lz - z); return k > 0 && k < 1 && Math.abs(x + (lx - x) * k) < FW / 2 && y + (ly - y) * k < FH; }
    if (ri && !through(PORTAL[ri - 1], x, y, z, lx, ly, lz)) return false;
    return !S.r || through(PORTAL[S.r - 1], x, y, z, lx, ly, lz);
  }
  const SP = []; for (let i = 0; i < 64; i++) { const u = 1 - 2 * (i + 0.5) / 64, a = i * 2.39996, q = Math.sqrt(1 - u * u); SP.push([q * Math.cos(a), u, q * Math.sin(a)]); }
  function direct(out, o, ri, x, y, z, nx, ny, nz, n) {
    for (const S of SRC) {
      if (S.r !== ri && S.r && ri && (S.r === 5 || ri === 5 || PORTAL[ri - 1].s === PORTAL[S.r - 1].s)) continue;
      let e = 0; const k0 = 5;
      for (let i = 0; i < n; i++) {
        let lx, ly, lz, w = 1;
        if (S.win) { const [wx, wy, wz, ww, wh] = S.win; lx = wx; ly = wy + (((i * 0.618 + k0 * 0.13) % 1) - 0.5) * wh; lz = wz + ((i + 0.5) / n - 0.5) * ww; } else { const s = SP[(k0 + i * 23) & 63]; lx = S.p[0] + s[0] * S.s; ly = S.p[1] + s[1] * S.s; lz = S.p[2] + s[2] * S.s; }
        const dx = lx - x, dy = ly - y, dz = lz - z, d2 = dx * dx + dy * dy + dz * dz, id = 1 / Math.sqrt(d2), c = (dx * nx + dy * ny + dz * nz) * id;
        if (c <= 0) continue;
        if (S.win) w = Math.max(0, -dx * S.win[5]) * id * S.win[3] * S.win[4];
        if (w > 0 && vis(ri, x, y, z, S, lx, ly, lz)) e += w * c / Math.max(d2, 0.03);
      }
      out[o + S.c] += S.I * e / n;
    }
  }
  const NR = 48, idx = [], hits = [];
  ROOM.forEach((R, ri) => faces[ri].forEach((F, f) => { const n = NOR[f], b = R.b;
    for (let j = 0; j < F.nv; j++) for (let i = 0; i < F.nu; i++) {
      const u = F.u0 + F.lu * clamp(i / (F.nu - 1), 0.01, 0.99), v = F.v0 + F.lv * clamp(j / (F.nv - 1), 0.01, 0.99), e = 0.002;
      const x = f === 0 ? b[0] + e : f === 1 ? b[1] - e : u, y = f === 2 ? b[2] + e : f === 3 ? b[3] - e : v, z = f === 4 ? b[4] + e : f === 5 ? b[5] - e : f < 2 ? u : v;
      const id = (F.ay + j) * AW + F.ax + i; idx.push(id); alb[id] = f === 2 ? 0.4 : f === 3 ? 0.8 : 0.66;
      direct(D, id * NCH, ri, x, y, z, n[0], n[1], n[2], ri ? 6 : 14);
      const ph = r() * TAU, rj = r();
      for (let k = 0; k < NR; k++) { const s = Math.sqrt((k + rj) / NR), a = k * 2.39996 + ph, c = Math.sqrt(1 - s * s), p = s * Math.cos(a), q = s * Math.sin(a);
        const dx = f < 2 ? n[0] * c : p, dy = f === 2 || f === 3 ? n[1] * c : f < 2 ? p : q, dz = f > 3 ? n[2] * c : q; hits.push(trace(ri, x, y, z, dx || 1e-9, dy || 1e-9, dz || 1e-9)); }
    } }));
  E.set(D);
  const G = new Float32Array(NTX * NCH);
  for (let it = 0; it < 4; it++) {
    for (let t = 0, h = 0; t < idx.length; t++) { const o = idx[t] * NCH; for (let c = 0; c < NCH; c++) G[o + c] = 0; for (let k = 0; k < NR; k++) { const q = hits[h++], a = alb[q] / NR; for (let c = 0; c < NCH; c++) G[o + c] += a * E[q * NCH + c]; } }
    for (const id of idx) { const o = id * NCH; for (let c = 0; c < NCH; c++) E[o + c] = D[o + c] + G[o + c]; }
  }
  // smooth the bounced light a little, face by face
  faces.flat().forEach(F => { for (let c = 0; c < NCH; c++) for (let pass = 0; pass < 2; pass++) { const src = new Float32Array(F.nu * F.nv); for (let j = 0; j < F.nv; j++) for (let i = 0; i < F.nu; i++) src[j * F.nu + i] = G[((F.ay + j) * AW + F.ax + i) * NCH + c];
    for (let j = 0; j < F.nv; j++) for (let i = 0; i < F.nu; i++) { let s = 0, n = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const y = j + b, x = i + a; if (y >= 0 && x >= 0 && y < F.nv && x < F.nu) { s += src[y * F.nu + x]; n++; } } G[((F.ay + j) * AW + F.ax + i) * NCH + c] = s / n; } } });
  const ta = new Uint16Array(NTX * 4), tb = new Uint16Array(NTX * 4), hf = THREE.DataUtils.toHalfFloat;
  for (const id of idx) for (let c = 0; c < 4; c++) { ta[id * 4 + c] = hf(D[id * NCH + c] + G[id * NCH + c]); tb[id * 4 + c] = hf(D[id * NCH + c + 4] + G[id * NCH + c + 4]); }
  const tex = a => { const t = new THREE.DataTexture(a, AW, AH, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
  const luv = (ri, f, x, y, z) => { const F = faces[ri][f], u = f < 2 ? z : x, v = (f === 2 || f === 3) ? z : y; return [(F.ax + 0.5 + (u - F.u0) / F.lu * (F.nu - 1)) / AW, (F.ay + 0.5 + (v - F.v0) / F.lv * (F.nv - 1)) / AH]; };
  const roomOf = (x, z) => { let best = 0, bd = 1e9; ROOM.forEach((R, i) => { const b = R.b, d = Math.max(b[0] - x, x - b[1], 0) + Math.max(b[4] - z, z - b[5], 0); if (d < bd - 1e-6) { bd = d; best = i; } }); return best; };
  function irr(out, x, y, z, nx, ny, nz) { // eight channels at any point
    const ri = roomOf(x + nx * 0.06, z + nz * 0.06), b = ROOM[ri].b; x = clamp(x + nx * 0.004, b[0] + 0.003, b[1] - 0.003); y = clamp(y + ny * 0.004, 0.003, b[3] - 0.003); z = clamp(z + nz * 0.004, b[4] + 0.003, b[5] - 0.003);
    out.fill(0); direct(out, 0, ri, x, y, z, nx, ny, nz, 3);
    const n = 28, tx = Math.abs(ny) < 0.9 ? 0 : 1, ty = 1 - tx; let ux = ty * nz, uy = -tx * nz, uz = tx * ny - ty * nx; const l = 1 / Math.hypot(ux, uy, uz); ux *= l; uy *= l; uz *= l;
    const bx = ny * uz - nz * uy, by = nz * ux - nx * uz, bz = nx * uy - ny * ux;
    for (let k = 0; k < n; k++) { const s = Math.sqrt((k + 0.5) / n), a = k * 2.39996, c = Math.sqrt(1 - s * s), p = s * Math.cos(a), q = s * Math.sin(a), h = trace(ri, x, y, z, ux * p + bx * q + nx * c || 1e-9, uy * p + by * q + ny * c || 1e-9, uz * p + bz * q + nz * c || 1e-9), w = alb[h] / n; for (let i = 0; i < NCH; i++) out[i] += w * E[h * NCH + i]; }
  }
  return { tA: tex(ta), tB: tex(tb), luv, irr };
}

// ---------- geometry helpers ----------
const M4 = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), V(sx, sy, sz));
const box = (w, h, d, q = 0.16) => new THREE.BoxGeometry(w, h, d, Math.ceil(w / q), Math.ceil(h / q), Math.ceil(d / q));
const rbox = (w, h, d, r = 0.01, s = 2) => new RoundedBoxGeometry(w, h, d, s, r);
const cyl = (a, b, h, n = 28, hs = 1, open = false) => new THREE.CylinderGeometry(a, b, h, n, hs, open);
const tube = (pts, r, n = 40, m = 10) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => V(...p))), n, r, m);
const lathe = (pts, n = 32) => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), n);
function grid(nu, nv, f, closed = false) { // outward normal is dP/du x dP/dv
  const p = [], ix = [], uv = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { p.push(...f(i / nu, j / nv)); uv.push(i / nu, j / nv); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + nu + 1; ix.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals();
  if (closed) { const n = g.attributes.normal; for (let j = 0; j <= nv; j++) { const a = j * (nu + 1), b = a + nu, v = V(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize(); n.setXYZ(a, v.x, v.y, v.z); n.setXYZ(b, v.x, v.y, v.z); } }
  return g;
}
// a bag of coloured parts merged into one geometry; s: roughness, k: 0 paint 1 cloth 2 wood 3 metal
class Bag {
  constructor() { this.g = []; }
  add(g, m, c, s = 0.6, k = 0) {
    g = g.index ? g.toNonIndexed() : g.clone(); if (m) g.applyMatrix4(m); const n = g.attributes.position.count, q = col(c), a = new Float32Array(n * 3), b = new Float32Array(n * 2); for (let i = 0; i < n; i++) { a.set([q.r, q.g, q.b], i * 3); b.set([s, k], i * 2); }
    const o = new THREE.BufferGeometry(); o.setAttribute('position', g.attributes.position); o.setAttribute('normal', g.attributes.normal); o.setAttribute('color', new THREE.BufferAttribute(a, 3)); o.setAttribute('aS', new THREE.BufferAttribute(b, 2)); this.g.push(o); return this;
  }
  merge() { return mergeGeometries(this.g); }
}
function coat(w, len, dep, seed, folds = 7) { // hangs from (0,0,0), wall behind at -z
  const r = rng(seed), a = r() * 6, b = r() * 6;
  return grid(64, 26, (u, v) => { const th = u * TAU, sh = Math.pow(clamp(v / 0.13), 0.6), wide = w * (0.12 + 0.88 * sh) * (1 + 0.16 * v) / 2, f = (0.35 + v) * 0.018 * (Math.sin(th * folds + a + v * 2) + 0.6 * Math.sin(th * (folds + 4) + b));
    const c = Math.cos(th), s = Math.sin(th); return [c * wide + f * c, -len * v - (v > 0.98 ? 0.02 * Math.sin(th * 3 + a) : 0) + 0.02 * (1 - sh), Math.max(-0.01, (0.5 + 0.5 * s) * dep * (0.35 + 0.65 * sh) + f * (s > 0 ? 1 : 0))]; }, true);
}
const sleeve = (x, y0, len, r0, bend) => tube([[x, y0, 0.05], [x * 1.12, y0 - len * 0.35, 0.075], [x * 1.15, y0 - len * 0.7, 0.09 + bend], [x * 1.1, y0 - len, 0.08 + bend]], r0, 24, 14);

export function makeFlat({ envMap = null } = {}) {
  const scene = new THREE.Scene(); scene.background = col('#020203');
  const camera = new THREE.PerspectiveCamera(40, W / H, 0.04, 60); camera.position.set(-0.05, 1.42, 0.5); camera.lookAt(0.02, 1.16, -5);
  const bake = makeBake(), tN = { value: noiseTex() };
  const uL = { value: Array.from({ length: NCH }, () => V(0, 0, 0)) }, uMess = { value: 0 }, uBlind = { value: V(0, 0, 0) }, uFill = { value: V(0, 0, 0) };
  const SUM = '(uL[0]*A.x+uL[1]*A.y+uL[2]*A.z+uL[3]*A.w+uL[4]*B.x+uL[5]*B.y+uL[6]*B.z+uL[7]*B.w)';
  function baked(mat, key, mode, frag) { // mode 'tex' (atlas) or 'vert'
    const T = mode === 'tex', S = mat.isMeshStandardMaterial;
    mat.onBeforeCompile = s => { Object.assign(s.uniforms, { uL, tN, uMess, uBlind, uFill, tA: { value: bake.tA }, tB: { value: bake.tB } });
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vP, vG; ${T ? 'attribute vec2 luv, aS; varying vec2 vL, vS;' : 'attribute vec4 la, lb; attribute vec2 aS; varying vec4 vA, vB; varying vec2 vS;'}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\nvP = position; vG = normal; vS = aS; ${T ? 'vL = luv;' : 'vA = la; vB = lb;'}`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${NG} uniform vec3 uL[8], uBlind, uFill; uniform float uMess; varying vec3 vP, vG; varying vec2 vS; ${T ? 'uniform sampler2D tA, tB; varying vec2 vL;' : 'varying vec4 vA, vB;'} float gShade = 1., gOcc = 1.; vec3 gAdd = vec3(0.);`)
        .replace('#include <color_fragment>', `#include <color_fragment>\n{ ${frag} }`)
        .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>\n{ vec4 A = ${T ? 'texture2D(tA, vL)' : 'vA'}, B = ${T ? 'texture2D(tB, vL)' : 'vB'}; vec3 E = (${SUM} + gAdd + uFill) * gShade * gOcc; irradiance = E;${S ? '\n#ifdef USE_ENVMAP\niblIrradiance = vec3(0.); radiance *= dot(E, vec3(.33)) * .55;\n#endif\n' : ''} }`);
      if (S) s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = vS.x;').replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = vS.y > 2.5 ? .85 : 0.;'); };
    mat.customProgramCacheKey = () => 'flat-' + key; return mat;
  }
  // ---- room shells
  const wallM = baked(new THREE.MeshLambertMaterial({ vertexColors: true }), 'wall', 'tex', /* glsl */`
    vec2 q = abs(vG.x) > .5 ? vP.zy : vP.xy; float hall = step(abs(vP.x), .64) * step(-5.95, vP.z);
    vec4 a = N4(q * .23), b = N4(q * 1.7 + a.rg * .02), c = N4(q * 7.3);
    float h = c.g * .7 + b.b * .3; gShade = 1. + (h - .5) * .16;
    diffuseColor.rgb *= .95 + .1 * a.r; float low = smoothstep(1.15, .1, vP.y);
    float sc = smoothstep(.62, .8, N4(q * vec2(.9, 2.6) + 3.1).a) * low * (.35 + .65 * uMess); diffuseColor.rgb *= 1. - .16 * sc;
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.86, .82, .74), smoothstep(.45, .85, a.a) * .35 + low * .12);
    diffuseColor.rgb *= 1. - .1 * smoothstep(2.2, 2.35, vP.y) * a.g;
    gOcc = mix(1., .82 + .18 * smoothstep(0., .13, 2.35 - vP.y), hall) * mix(1., .8 + .2 * smoothstep(0., .12, .625 - abs(vP.x) + step(.5, abs(vG.x))), hall);
    if (vP.x < -.7 && vP.z > -2.9 && vG.z > .5) { // streetlight through the blind, on the living room wall
      vec2 w = vec2(vP.x + 1.45, vP.y - 1.62) - vec2((vP.y - 1.6) * -.16, 0.); float m = smoothstep(.8, .7, abs(w.x)) * smoothstep(.55, .49, abs(w.y)); float sl = smoothstep(.18, .5, abs(fract(w.y * 15. + w.x * .8) - .5) * 2.); m *= sl * (1. - .8 * smoothstep(.035, .02, abs(w.x))); gAdd = uBlind * m; }
    if (vP.z < -3.5 && vP.x > .7 && vP.y < 2. && vP.z > -5.95) { vec2 g = fract(q / vec2(.15)); float gr = smoothstep(.0, .025, min(min(g.x, 1. - g.x), min(g.y, 1. - g.y)) - .008); diffuseColor.rgb = mix(vec3(.38), diffuseColor.rgb * (1. + .06 * (N4(floor(q / .15) * .137).r - .5)), gr); }`);
  const floorM = baked(new THREE.MeshLambertMaterial({ vertexColors: true }), 'floor', 'tex', /* glsl */`
    vec2 q = vP.xz; vec4 a = N4(q * .31), b = N4(q * 3.1), c = N4(q * 13.), d = N4(q.yx * 27. + .3);
    if (vS.x < .5) { // cut-pile carpet: tufts, vacuum strokes laid back and forth, wear down the middle
      float px = length(fwidth(q)), pile = (c.g - .5) * .9 * smoothstep(.02, .004, px) + (d.b - .5) * 1.1 * smoothstep(.006, .0015, px) + (b.g - .5) * .35;
      float x = q.x + (a.r - .5) * .12, run = (x + .16 * abs(fract(q.y / 1.7 + floor(x / .3) * .37) - .5)) / .3, s = fract(run) - .5, dir = mod(floor(run), 2.) * 2. - 1.;
      float v = dir * smoothstep(.0, .16, .5 - abs(s)) * (.35 + .9 * b.r) * smoothstep(-.1, .5, a.g);
      float walk = smoothstep(.34, .1, abs(q.x + .05 * sin(q.y * 1.3))) * uMess, foot = smoothstep(.5, .7, N4(q * vec2(1.6, .8) + .37).g) * walk;
      diffuseColor.rgb *= 1. + pile * .6 + v * .075 * (1. - .75 * uMess) - foot * .13 - walk * .07 + (a.g - .5) * .12;
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.7, .6, .5), smoothstep(.66, .8, a.r) * .4 * uMess);
      gShade = 1. + pile * .25;
      if (abs(q.x) < .64) gOcc = .6 + .4 * smoothstep(.0, .11, .625 - abs(q.x));
    } else if (vS.x < 1.5) { vec2 g = q / vec2(.18, 1.1); g.y += .37 * floor(g.x); vec4 n = N4(q * vec2(4., .4) + floor(g.x) * .17); diffuseColor.rgb = mix(vec3(.17, .115, .07), vec3(.27, .19, .12), n.a) * (.85 + .3 * N4(floor(g) * .173).r) * (.6 + .4 * smoothstep(0., .03, min(fract(g.x), 1. - fract(g.x)))); }
    else if (vS.x < 2.5) { vec2 g = fract(q / .3); float gr = smoothstep(0., .02, min(min(g.x, 1. - g.x), min(g.y, 1. - g.y)) - .01); diffuseColor.rgb = mix(vec3(.2), vec3(.42, .45, .46) * (.85 + .3 * a.r), gr); }
    else { diffuseColor.rgb = vec3(.23, .225, .215) * (.7 + .4 * a.r + .35 * (b.g - .5)) * (.92 + .16 * step(.6, c.b)); }`);
  const ceilM = baked(new THREE.MeshLambertMaterial({ vertexColors: true }), 'ceil', 'tex', /* glsl */`
    vec2 q = vP.xz; vec4 a = N4(q * .4), b = N4(q * 2.7 + a.rg * .1), c = N4(q * 9.); gShade = 1. + (b.g - .5) * .1 + (c.g - .5) * .08; diffuseColor.rgb *= .93 + .1 * a.r;
    if (abs(q.x) < .64 && q.y > -5.95) gOcc = .78 + .22 * smoothstep(0., .14, .625 - abs(q.x));`);
  for (const m of [wallM, ceilM]) m.shadowSide = THREE.FrontSide; const shell = { wall: [], floor: [], ceil: [] };
  const quad = (ri, f, u0, u1, v0, v1) => { if (u1 - u0 < 1e-4 || v1 - v0 < 1e-4) return; const b = ROOM[ri].b, P = (u, v) => f === 0 ? [b[0], v, u] : f === 1 ? [b[1], v, u] : f === 2 ? [u, 0, v] : f === 3 ? [u, b[3], v] : f === 4 ? [u, v, b[4]] : [u, v, b[5]];
    const n = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]][f], q = [P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1)], e1 = V(...q[1]).sub(V(...q[0])), e2 = V(...q[2]).sub(V(...q[0])), ccw = e1.cross(e2).dot(V(...n)) > 0, o = ccw ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
    const c = col(f === 2 ? '#a08f72' : f === 3 ? '#d8d5cb' : ROOM[ri].wall), g = new THREE.BufferGeometry(), A = { position: [], normal: [], color: [], luv: [], aS: [] };
    o.forEach(i => { A.position.push(...q[i]); A.normal.push(...n); A.color.push(c.r, c.g, c.b); A.luv.push(...bake.luv(ri, f, ...q[i])); A.aS.push(f === 2 ? ROOM[ri].fk : 0, 0); });
    for (const k in A) g.setAttribute(k, new THREE.Float32BufferAttribute(A[k], k === 'luv' || k === 'aS' ? 2 : 3)); shell[f === 2 ? 'floor' : f === 3 ? 'ceil' : 'wall'].push(g); };
  const holed = (ri, f, holes) => { const B = ROOM[ri].b, [u0, u1] = f < 2 ? [B[4], B[5]] : [B[0], B[1]], top = B[3]; let u = u0; for (const [a, b, h] of holes.sort((p, q) => p[0] - q[0])) { quad(ri, f, u, a, 0, top); quad(ri, f, a, b, h, top); u = b; } quad(ri, f, u, u1, 0, top); };
  const hole = p => [p.z - DW / 2, p.z + DW / 2, DH];
  ROOM.forEach((R, ri) => { const b = R.b; quad(ri, 2, b[0], b[1], b[4], b[5]); quad(ri, 3, b[0], b[1], b[4], b[5]);
    for (const f of [0, 1, 4, 5]) { let hs = []; if (ri === 0 && f < 2) hs = PORTAL.filter(p => (p.s < 0) === (f === 0)).map(hole); else if (ri && ri < 5 && f < 2 && (PORTAL[ri - 1].s < 0) === (f === 1)) hs = [hole(PORTAL[ri - 1])]; else if ((ri === 0 && f === 4) || (ri === 5 && f === 5)) hs = [[-FW / 2, FW / 2, FH]]; holed(ri, f, hs); } });
  const add = (o, name, cast = true, recv = true, parent = scene) => { o.name = name; o.castShadow = cast; o.receiveShadow = recv; parent.add(o); return o; };
  add(new THREE.Mesh(mergeGeometries(shell.wall), wallM), 'walls'); add(new THREE.Mesh(mergeGeometries(shell.floor), floorM), 'carpet', false); add(new THREE.Mesh(mergeGeometries(shell.ceil), ceilM), 'ceilings', false);

  // ---- props
  const propM = baked(new THREE.MeshStandardMaterial({ vertexColors: true, envMap, envMapIntensity: 1, side: THREE.DoubleSide }), 'prop', 'vert', /* glsl */`
    float k = vS.y; vec2 q = abs(vG.x) > .6 ? vP.zy : abs(vG.y) > .6 ? vP.xz : vP.xy; vec4 a = N4(q * 1.3), b = N4(q * 9.);
    if (k > 1.5 && k < 2.5) { vec4 g = N4(vec2(q.y * .55, q.x * .35 + a.r * .03)); diffuseColor.rgb *= .62 + .7 * g.a + (b.a - .5) * .12; }
    else if (k > .5 && k < 1.5) { vec4 f = N4(q * 24.); diffuseColor.rgb *= .8 + .35 * f.b + .3 * (b.g - .5); }
    else diffuseColor.rgb *= .94 + .12 * a.r;`);
  const lit = (g, xf) => { // bake light into the vertices (xf: where the part stands while baking)
    const p = g.attributes.position, n = g.attributes.normal, A = new Float32Array(p.count * 4), B = new Float32Array(p.count * 4), o = new Float32Array(NCH), v = V(0, 0, 0), m = V(0, 0, 0), nm = xf ? new THREE.Matrix3().getNormalMatrix(xf) : null, seen = new Map();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); m.fromBufferAttribute(n, i); const key = `${v.x.toFixed(3)},${v.y.toFixed(3)},${v.z.toFixed(3)},${m.x.toFixed(1)},${m.y.toFixed(1)},${m.z.toFixed(1)}`; let e = seen.get(key);
      if (!e) { if (xf) { v.applyMatrix4(xf); m.applyMatrix3(nm).normalize(); } bake.irr(o, v.x, v.y, v.z, m.x, m.y, m.z); e = Float32Array.from(o); seen.set(key, e); } A.set(e.subarray(0, 4), i * 4); B.set(e.subarray(4, 8), i * 4); }
    g.setAttribute('la', new THREE.BufferAttribute(A, 4)); g.setAttribute('lb', new THREE.BufferAttribute(B, 4)); return g; };
  const prop = (bag, name, xf = null, cast = true) => { const m = add(new THREE.Mesh(lit(bag.merge(), xf), propM), name, cast, true); if (xf) m.applyMatrix4(xf); return m; };
  const WHITE = '#d3cdbd', st = new Bag();
  // door linings, stops, architraves, skirting
  for (const p of PORTAL) { const xm = p.s * (HX + WT / 2), L = WT + 0.012;
    for (const e of [-1, 1]) { st.add(box(L, DH, 0.024), M4(xm, DH / 2, p.z + e * (DW / 2 - 0.011)), WHITE, 0.38); st.add(box(0.03, DH, 0.036), M4(xm - p.s * 0.012, DH / 2, p.z + e * (DW / 2 - 0.02)), WHITE, 0.38);
      for (const w of [0, 1]) for (let j = 0; j < 8; j++) st.add(box(0.018, (DH + 0.06) / 8, 0.066), M4(p.s * (HX + (w ? WT + 0.007 : -0.007)), (DH + 0.06) * (j + 0.5) / 8, p.z + e * (DW / 2 + 0.028)), WHITE, 0.38); }
    st.add(box(L, 0.024, DW), M4(xm, DH - 0.011, p.z), WHITE, 0.38); for (const w of [0, 1]) st.add(box(0.0185, 0.066, DW + 0.122), M4(p.s * (HX + (w ? WT + 0.007 : -0.007)), DH + 0.028, p.z), WHITE, 0.38);
    st.add(box(L, 0.006, DW), M4(xm, 0.004, p.z), '#6f6856', 0.6); }
  const skirt = (s, a, b) => { if (b - a > 0.02) { st.add(box(0.016, 0.1, b - a), M4(s * (HX - 0.008), 0.05, (a + b) / 2), WHITE, 0.38); st.add(cyl(0.008, 0.008, b - a, 8, Math.ceil((b - a) / 0.16)), M4(s * (HX - 0.008), 0.1, (a + b) / 2, PI / 2), WHITE, 0.38); } };
  for (const s of [-1, 1]) { let a = ZF; for (const p of PORTAL.filter(q => q.s === s).sort((u, v) => u.z - v.z)) { skirt(s, a, p.z - DW / 2 - 0.06); a = p.z + DW / 2 + 0.06; } skirt(s, a, ZB); }
  st.add(box(HX * 2, 0.1, 0.016), M4(0, 0.05, ZB - 0.008), WHITE, 0.38);
  // front door frame, mat, entryphone, consumer unit, switches
  for (const e of [-1, 1]) { st.add(box(0.07, FH + 0.06, 0.03), M4(e * (FW / 2 + 0.033), (FH + 0.06) / 2, ZF + 0.012), WHITE, 0.38); st.add(box(0.02, FH, 0.13), M4(e * (FW / 2 + 0.008), FH / 2, ZF - 0.06), WHITE, 0.4); }
  st.add(box(FW + 0.14, 0.07, 0.031), M4(0, FH + 0.034, ZF + 0.012), WHITE, 0.38); st.add(box(FW, 0.02, 0.13), M4(0, FH, ZF - 0.06), WHITE, 0.4); st.add(box(FW, 0.012, 0.12), M4(0, 0.007, ZF - 0.05), '#77705f', 0.4, 3);
  st.add(rbox(0.62, 0.014, 0.38, 0.006), M4(0, 0.008, ZF + 0.27), '#3a3128', 0.95, 1);
  st.add(rbox(0.03, 0.21, 0.09, 0.008), M4(HX - 0.016, 1.42, -5.35), '#c9c5b8', 0.5); st.add(rbox(0.035, 0.2, 0.045, 0.014), M4(HX - 0.045, 1.42, -5.37), '#d5d1c4', 0.45); st.add(tube([[HX - 0.045, 1.33, -5.37], [HX - 0.05, 1.18, -5.36], [HX - 0.04, 1.14, -5.32], [HX - 0.02, 1.32, -5.33]], 0.004), null, '#c9c5b8', 0.5);
  st.add(rbox(0.09, 0.22, 0.34, 0.01), M4(HX - 0.045, 2.08, -5.35), '#cfccc2', 0.5); st.add(rbox(0.012, 0.09, 0.09, 0.004), M4(HX - 0.006, 1.2, -1.98), '#dedbd0', 0.4); st.add(rbox(0.012, 0.09, 0.09, 0.004), M4(HX - 0.006, 1.2, -5.1), '#dedbd0', 0.4); st.add(rbox(0.012, 0.09, 0.15, 0.004), M4(HX - 0.006, 0.4, -0.1), '#dedbd0', 0.4);
  // radiator, left wall
  { const zc = -2.62, w = 0.92, h = 0.56, y0 = 0.17, x = -HX + 0.055; st.add(grid(150, 6, (u, v) => { const r = 0.5 + 0.5 * Math.cos(u * TAU * 23), e = Math.min(clamp(v / 0.1), clamp((1 - v) / 0.1)); return [x + 0.022 + 0.013 * esin(clamp(r * 1.6 - 0.3)) * e, y0 + h * v, zc + w * (0.5 - u)]; }), null, '#d2cfc4', 0.35);
    st.add(box(0.045, h, w), M4(x - 0.004, y0 + h / 2, zc), '#cbc8bd', 0.4); st.add(box(0.062, 0.014, w + 0.012), M4(x + 0.006, y0 + h + 0.005, zc), '#d2cfc4', 0.35);
    for (const e of [-1, 1]) { st.add(cyl(0.0075, 0.0075, 0.17, 12), M4(x, 0.085, zc + e * (w / 2 + 0.035)), '#cfcabb', 0.4); st.add(cyl(0.012, 0.012, 0.045, 14), M4(x, y0 + 0.025, zc + e * (w / 2 + 0.02), PI / 2), '#a8a494', 0.3, 3); } st.add(cyl(0.019, 0.021, 0.055, 20), M4(x, y0 + 0.075, zc + w / 2 + 0.035), '#dad7cd', 0.4); }
  // coats on a rail and shoe rack, left wall by the front door
  { const x = -HX, z = -5.02; st.add(rbox(0.02, 0.09, 0.86, 0.006), M4(x + 0.01, 1.72, z), '#6d4c2f', 0.5, 2);
    const C = [[-0.31, '#2d3438', 0.36, 0.98, 0.17, 11], [-0.1, '#4a3b2a', 0.32, 0.86, 0.15, 12], [0.13, '#252a35', 0.4, 1.02, 0.18, 13], [0.33, '#6a2f27', 0.24, 0.6, 0.12, 14]];
    C.forEach(([dz, c, w, len, dp, sd]) => { const m = M4(x + 0.03, 1.7, z + dz, 0, PI / 2); st.add(coat(w, len, dp, sd), m, c, 0.92, 1); if (len > 0.7) for (const e of [-1, 1]) st.add(sleeve(e * w * 0.5, -0.12, len * 0.68, 0.043, e * 0.01), m, c, 0.92, 1); st.add(tube([[0, 0.035, 0], [0, 0.03, 0.05], [0, -0.01, 0.06], [0, 0.0, 0.085]], 0.006, 16, 8), m, '#8b8573', 0.3, 3); });
    st.add(coat(0.13, 0.95, 0.05, 21, 4), M4(x + 0.05, 1.74, z + 0.46, 0, PI / 2), '#7c7258', 0.95, 1);
    for (const y of [0.1, 0.3]) for (const d of [0.05, 0.12, 0.19, 0.25]) st.add(cyl(0.007, 0.007, 0.74, 10, 5), M4(x + d, y, z, PI / 2), '#90826a', 0.4, 3); for (const e of [-1, 1]) for (const d of [0.05, 0.25]) st.add(box(0.016, 0.36, 0.016), M4(x + d, 0.18, z + e * 0.37), '#6d4c2f', 0.5, 2);
    const shoe = (px, py, pz, c, yaw = 0, boot = 0) => { const m = M4(px, py, pz, 0, PI / 2 + yaw), g = new THREE.SphereGeometry(1, 24, 14), q = g.attributes.position; for (let i = 0; i < q.count; i++) { const a = q.getX(i), b = q.getY(i), d = q.getZ(i), toe = 0.5 + 0.5 * d; q.setXYZ(i, a * (0.034 + 0.012 * esin(toe)), 0.012 + Math.max(b, -0.35) * lerp(0.062 + boot, 0.028, esin(clamp(toe * 1.25))), d * 0.138); } g.computeVertexNormals(); st.add(g, m, c, 0.5); st.add(rbox(0.09, 0.016, 0.275, 0.006, 1), M4(px, py - 0.006, pz, 0, PI / 2 + yaw - PI / 2), '#1c1a18', 0.7); };
    const sole = shoe; [[0.32, -0.28, '#2a211b'], [0.32, -0.17, '#2a211b'], [0.32, 0.04, '#5d5a55'], [0.32, 0.15, '#5d5a55'], [0.12, -0.24, '#7d6a4e'], [0.12, -0.13, '#7d6a4e'], [0.12, 0.12, '#30363f'], [0.12, 0.24, '#30363f']].forEach(([y, dz, c]) => sole(x + 0.155, y, z + dz, c, 0)); shoe(x + 0.17, 0.02, -4.46, '#26221f', 0.2, 0.04); shoe(x + 0.18, 0.02, -4.34, '#26221f', -0.1, 0.04); }
  // smoke alarm, pendant rose and flex, pictures
  st.add(lathe([[0, -0.032], [0.028, -0.032], [0.036, -0.027], [0.05, -0.025], [0.056, -0.014], [0.057, 0]]), M4(0.12, CH, -1.75), '#dcd8cc', 0.5); st.add(cyl(0.004, 0.004, 0.003, 10), M4(0.15, CH - 0.029, -1.75), '#30302c', 0.5);
  st.add(lathe([[0, -0.03], [0.03, -0.03], [0.045, -0.012], [0.047, 0]]), M4(0, CH, PEND.z), '#dcd8cc', 0.45); st.add(cyl(0.0032, 0.0032, 0.2, 8), M4(0, CH - 0.12, PEND.z), '#dcd8cc', 0.5);
  const pic = (x, y, z, w, h, c1, ry) => { st.add(rbox(w, h, 0.018, 0.004), M4(x, y, z, 0, ry), '#3b2f25', 0.45, 2); const f = V(Math.sin(ry), 0, Math.cos(ry)); st.add(box(w - 0.035, h - 0.035, 0.002, 1), M4(x + f.x * 0.01, y, z + f.z * 0.01, 0, ry), '#c9c2b0', 0.8); st.add(box(w * 0.55, h * 0.55, 0.002, 1), M4(x + f.x * 0.011, y, z + f.z * 0.011, 0, ry), c1, 0.7, 1); };
  pic(HX - 0.01, 1.5, -0.35, 0.3, 0.4, '#5c6a66', -PI / 2); pic(HX - 0.01, 1.42, -3.4, 0.2, 0.26, '#8a6f52', -PI / 2); pic(0, 1.5, ZB - 0.012, 0.42, 0.32, '#55606a', PI);
  // living room: sofa, side table, shelf, window frames
  for (const [x, y, z, w, h, s] of WINS) { for (const e of [-1, 1]) { st.add(box(0.05, h + 0.1, 0.05), M4(x, y, z + e * (w / 2 + 0.02)), WHITE, 0.4); st.add(box(0.05, 0.05, w + 0.09), M4(x, y + e * (h / 2 + 0.02), z), WHITE, 0.4); } st.add(box(0.14, 0.025, w + 0.16), M4(x + s * 0.06, y - h / 2 - 0.05, z), WHITE, 0.4); }
  { const X = -2.95, S = '#5b6257'; st.add(rbox(1.7, 0.3, 0.86, 0.06, 3), M4(X, 0.24, -2.36), S, 0.95, 1); st.add(rbox(1.7, 0.5, 0.24, 0.08, 3), M4(X, 0.62, -2.68), S, 0.95, 1); for (const e of [-1, 1]) { st.add(rbox(0.22, 0.56, 0.86, 0.07, 3), M4(X + e * 0.8, 0.32, -2.36), S, 0.95, 1); st.add(rbox(0.68, 0.15, 0.62, 0.05, 3), M4(X + e * 0.345, 0.45, -2.26), '#646b5f', 0.95, 1); } st.add(rbox(0.42, 0.4, 0.14, 0.06, 3), M4(-2.4, 0.68, -2.46, -0.3, 0.2, 0.1), '#9a6b3c', 0.95, 1); }
  { const { x, z } = LIVL; st.add(cyl(0.2, 0.2, 0.025, 40), M4(x, 0.56, z), '#6d4c2f', 0.45, 2); for (let i = 0; i < 3; i++) st.add(cyl(0.013, 0.01, 0.57, 12, 3), M4(x + 0.12 * Math.cos(i * 2.1), 0.28, z + 0.12 * Math.sin(i * 2.1)), '#6d4c2f', 0.45, 2); st.add(lathe([[0.0, 0], [0.07, 0], [0.085, 0.05], [0.06, 0.16], [0.02, 0.22], [0.012, 0.44]]), M4(x, 0.575, z), '#7f8f8c', 0.3); }
  { const r = rng(9), cs = ['#6e3b2f', '#33485a', '#8c7a4f', '#3d4a38', '#a39a86', '#2d2a2c']; for (let s = 0; s < 3; s++) for (let x = -1.28; x < -0.85;) { const w = 0.018 + r() * 0.03, h = 0.18 + r() * 0.08; st.add(box(w * 0.92, h, 0.16), M4(x + w / 2, 0.1 + s * 0.33 + h / 2, -2.72), cs[(r() * 6) | 0], 0.8); x += w; } for (let s = 0; s < 4; s++) st.add(box(0.5, 0.018, 0.25), M4(-1.05, 0.08 + s * 0.33, -2.72), '#5b4229', 0.5, 2); for (const e of [-1, 1]) st.add(box(0.018, 1.08, 0.25), M4(-1.05 + e * 0.241, 0.54, -2.72), '#5b4229', 0.5, 2); }
  // bedroom: bed, bedside table and lamp
  st.add(rbox(1.45, 0.3, 1.95, 0.05, 3), M4(2.7, 0.3, -2.25), '#6c5640', 0.7, 2); st.add(grid(60, 40, (u, v) => { const x = (u - 0.5) * 1.62, z = (v - 0.5) * 1.95, e = Math.min(1, Math.min(u, 1 - u) * 9), f = 0.02 * Math.sin(x * 9 + z * 4) * Math.sin(z * 7 - x * 3); return [2.7 + x, 0.62 * Math.pow(e, 0.45) + f + 0.02, -2.2 - z]; }), null, '#8f99a4', 0.95, 1); st.add(box(1.5, 0.95, 0.06), M4(2.7, 0.55, -3.28), '#5c4430', 0.5, 2); for (const e of [-1, 1]) st.add(rbox(0.62, 0.16, 0.4, 0.07, 3), M4(2.7 + e * 0.35, 0.72, -3.0, 0.25), '#c9c6bc', 0.95, 1);
  st.add(box(0.42, 0.5, 0.36), M4(1.5, 0.25, -3.12), '#6b4d33', 0.5, 2); st.add(lathe([[0, 0], [0.06, 0], [0.065, 0.02], [0.02, 0.05], [0.015, 0.38]]), M4(BEDL.x, 0.5, BEDL.z), '#b9a77f', 0.35, 3);
  // kitchen units on the far wall; bath, basin
  st.add(box(2.7, 0.86, 0.58), M4(-2.2, 0.45, ZF + 0.3), '#a9aa9a', 0.5); st.add(box(2.72, 0.035, 0.62), M4(-2.2, 0.9, ZF + 0.31), '#54483a', 0.4, 2); st.add(box(1.7, 0.62, 0.32), M4(-2.6, 1.72, ZF + 0.16), '#a9aa9a', 0.5); st.add(box(0.6, 1.75, 0.6), M4(-1.05, 0.88, ZF + 0.32), '#cfcfc8', 0.35); for (let i = 0; i < 4; i++) st.add(box(0.006, 0.7, 0.005), M4(-1.6 - i * 0.6, 0.46, ZF + 0.592), '#6b6b60', 0.6); st.add(lathe([[0, 0], [0.075, 0], [0.085, 0.03], [0.07, 0.17], [0.03, 0.2], [0, 0.205]]), M4(-1.62, 0.92, ZF + 0.3), '#8f9290', 0.2, 3);
  st.add(rbox(0.72, 0.56, 1.6, 0.03, 3), M4(2.3, 0.28, -4.7), '#d6d8d4', 0.25); st.add(rbox(0.5, 0.16, 0.4, 0.05, 3), M4(1.35, 0.82, ZF + 0.22), '#d9dbd7', 0.2); st.add(cyl(0.07, 0.09, 0.74, 24), M4(1.35, 0.37, ZF + 0.18), '#d9dbd7', 0.2);
  // landing outside: opposite door, handrail
  st.add(box(0.84, 2.0, 0.04), M4(-0.5, 1.0, -8.38), '#3e5a52', 0.45); st.add(box(0.05, 0.05, 2.0), M4(1.2, 0.98, -7.3), '#2c302e', 0.4); for (let i = 0; i < 12; i++) st.add(cyl(0.009, 0.009, 0.95, 8), M4(1.2, 0.49, -6.4 - i * 0.16), '#2c302e', 0.4);
  prop(st, 'fittings');

  // ---- interior doors
  const leaf = () => { const b = new Bag(), w = DW - 0.05; b.add(box(0.036, DH - 0.03, w), M4(0, DH / 2, w / 2), '#cfc9b9', 0.36); // six-panel moulded door
    for (const s of [-1, 1]) for (const [y, h] of [[0.42, 0.56], [1.13, 0.6], [1.68, 0.3]]) for (const e of [0.29, 0.71]) { b.add(box(0.004, h, w * 0.33), M4(s * 0.018, y, w * e), '#a59f8f', 0.45); b.add(box(0.01, h - 0.03, w * 0.33 - 0.03), M4(s * 0.0185, y, w * e), '#cfc9b9', 0.36); }
    for (const s of [-1, 1]) { b.add(rbox(0.006, 0.17, 0.042, 0.003), M4(s * 0.021, 1.0, w - 0.06), '#a9a48f', 0.3, 3); b.add(tube([[s * 0.02, 1.03, w - 0.06], [s * 0.05, 1.03, w - 0.06], [s * 0.058, 1.03, w - 0.08], [s * 0.056, 1.028, w - 0.16]], 0.008, 20, 10), null, '#b7b29c', 0.28, 3); } return b; };
  const doors = PORTAL.map((p, i) => { const x = p.s * (HX + WT - 0.01), z = p.z - DW / 2 + 0.025, yaw = p.s * p.open, m = prop(leaf(), `door${i}`, M4(x, 0, z, 0, yaw)); m.userData = { p, x, z, yaw }; return m; });
  const marks = PORTAL.map((p, i) => { const b = new Bag(), x = p.s * (HX + WT - 0.022), z = p.z - DW / 2 + 0.0025; for (const y of [0.24, 1.0, 1.74]) { b.add(box(0.036, 0.09, 0.004), M4(x, y, z), '#8c6a45', 0.85, 2); for (const e of [-1, 0, 1]) b.add(cyl(0.0035, 0.0035, 0.003, 8), M4(x + 0.007 * (e ? 1 : -1), y + e * 0.028, z + 0.002, PI / 2), '#1c1510', 0.9); b.add(box(0.05, 0.1, 0.002), M4(x, y, z - 0.0008), '#a99f88', 0.8); }
    b.add(box(0.03, 0.07, 0.003), M4(x, 1.0, p.z + DW / 2 - 0.0025), '#8c6a45', 0.85, 2); return prop(b, `hingeMarks${i}`, null, false); });
  const stack = PORTAL.map((p, i) => prop(leaf(), `stackedDoor${i}`, M4(-0.8 - i * 0.035, 0, -2.36 + i * 0.045, 0, -PI / 2, 0.08))); // the doors he took off lean on the living room shelf

  // ---- front door: hinged on the right (+x), opens into the hall; the leaf runs towards -x
  const fb = new Bag(), fw = FW - 0.012; fb.add(box(fw, FH - 0.012, 0.044), M4(-fw / 2, FH / 2, 0), '#5d4630', 0.42, 2);
  for (const [y, h] of [[0.5, 0.72], [1.45, 0.86]]) for (const e of [0.28, 0.72]) for (const s of [-1, 1]) { fb.add(rbox(fw * 0.35, h, 0.006, 0.003, 1), M4(-fw * e, y, s * 0.022), '#3f2e1e', 0.5, 2); fb.add(box(fw * 0.35 - 0.05, h - 0.05, 0.014), M4(-fw * e, y, s * 0.022), '#62492f', 0.42, 2); }
  fb.add(rbox(0.25, 0.055, 0.008, 0.003), M4(-fw / 2, 0.96, 0.026), '#b09a62', 0.3, 3); fb.add(cyl(0.011, 0.011, 0.01, 18), M4(-fw / 2, 1.56, 0.024, PI / 2), '#b09a62', 0.3, 3); fb.add(rbox(0.09, 0.07, 0.03, 0.006), M4(-fw + 0.06, 1.2, 0.034), '#a8925c', 0.32, 3); fb.add(cyl(0.013, 0.013, 0.03, 16), M4(-fw + 0.075, 1.2, 0.055, PI / 2), '#b9a469', 0.28, 3); fb.add(tube([[-fw + 0.06, 1.0, 0.02], [-fw + 0.06, 1.0, 0.055], [-fw + 0.085, 1.0, 0.064], [-fw + 0.17, 0.998, 0.06]], 0.009, 20, 10), null, '#b09a62', 0.3, 3);
  const front = prop(fb, 'frontDoor', M4(FW / 2 - 0.006, 0.004, ZF - 0.02));

  // ---- kitchen chair (back towards the camera end, facing the front door)
  const cb = new Bag(), CZ = -1.6, OAK = '#6f4c2c'; cb.add(rbox(0.41, 0.032, 0.4, 0.012, 3), M4(0, 0.45, CZ), OAK, 0.42, 2);
  for (const e of [-1, 1]) { cb.add(cyl(0.017, 0.013, 0.44, 16, 4), M4(e * 0.172, 0.22, CZ - 0.165, 0.04, 0, e * 0.03), OAK, 0.45, 2); cb.add(tube([[e * 0.178, 0, CZ + 0.2], [e * 0.172, 0.44, CZ + 0.175], [e * 0.17, 0.7, CZ + 0.195], [e * 0.166, 0.93, CZ + 0.235]], 0.0165, 30, 14), null, OAK, 0.45, 2); cb.add(new THREE.SphereGeometry(0.0168, 14, 10), M4(e * 0.166, 0.93, CZ + 0.235), OAK, 0.45, 2); cb.add(cyl(0.009, 0.009, 0.34, 12, 3), M4(e * 0.173, 0.2, CZ + 0.012, PI / 2), OAK, 0.5, 2); cb.add(rbox(0.32, 0.05, 0.018, 0.006), M4(0, 0.41, CZ + e * 0.16), OAK, 0.5, 2); }
  cb.add(cyl(0.009, 0.009, 0.34, 12, 3), M4(0, 0.2, CZ + 0.02, 0, 0, PI / 2), OAK, 0.5, 2);
  for (const [y, h, d] of [[0.66, 0.05, 0.188], [0.78, 0.05, 0.206], [0.895, 0.075, 0.228]]) { const sl = (s) => grid(20, 4, (u, v) => { const a = s * (u - 0.5) * 2; return [a * 0.165, y + (v - 0.5) * h * (1 - 0.15 * a * a), CZ + d + 0.022 * (1 - a * a) + s * 0.009]; }); cb.add(sl(1), null, OAK, 0.42, 2); cb.add(sl(-1), null, OAK, 0.42, 2); for (const e of [-1, 1]) cb.add(grid(20, 1, (u, v) => { const a = (u - 0.5) * 2; return [a * 0.165, y + e * 0.5 * h * (1 - 0.15 * a * a), CZ + d + 0.022 * (1 - a * a) + e * (0.5 - v) * 0.018]; }), null, OAK, 0.42, 2); }
  const chair = prop(cb, 'chair');

  // ---- soft contact shadows
  const occM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, vertexShader: 'attribute vec3 q; varying vec3 v; void main(){ v = q; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec3 v; void main(){ vec2 d = smoothstep(vec2(1.), vec2(.25), abs(v.xy)); float a = d.x * d.y; gl_FragColor = vec4(0., 0., 0., a * a * v.z); }' });
  const occ = (list, name) => { const g = list.map(([m, w, h, k]) => { const p = new THREE.PlaneGeometry(w, h).toNonIndexed(), u = p.attributes.uv, a = []; for (let i = 0; i < u.count; i++) a.push(u.getX(i) * 2 - 1, u.getY(i) * 2 - 1, k); p.setAttribute('q', new THREE.Float32BufferAttribute(a, 3)); p.applyMatrix4(m); return p; }); const o = add(new THREE.Mesh(mergeGeometries(g), occM), name, false, false); o.renderOrder = 1; return o; };
  const FL = (x, z, w, d, k, y = 0.003) => [M4(x, y, z, -PI / 2), w, d, k], WL = (s, y, z, w, h, k) => [M4(s * (HX - 0.002), y, z, 0, -s * PI / 2), w, h, k];
  occ([FL(-0.5, -5.02, 0.46, 1.0, 0.75), WL(-1, 1.2, -5.0, 1.25, 1.5, 0.6), FL(-0.54, -2.62, 0.3, 1.1, 0.55), WL(-1, 0.42, -2.62, 1.12, 0.78, 0.55), FL(0, ZF + 0.03, 1.0, 0.18, 0.6), [M4(0, CH - 0.002, PEND.z, PI / 2), 0.3, 0.3, 0.3], WL(1, 1.4, -5.36, 0.2, 0.34, 0.4), WL(1, 1.48, -0.35, 0.4, 0.5, 0.35), WL(1, 1.4, -3.4, 0.28, 0.35, 0.35)], 'contact');
  const chairOcc = occ([FL(0, CZ + 0.01, 0.56, 0.56, 0.5), ...[-1, 1].flatMap(e => [FL(e * 0.175, CZ - 0.17, 0.09, 0.09, 0.7, 0.004), FL(e * 0.178, CZ + 0.2, 0.09, 0.09, 0.7, 0.004)])], 'chairContact');

  // ---- glowing things: shades, windows with blinds, landing light
  const shadeMat = () => new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { c: { value: V(0, 0, 0) }, off: { value: V(0, 0, 0) }, tN }, vertexShader: 'varying vec2 u; varying vec3 n, w; void main(){ u = uv; n = normalize(normalMatrix * normal); w = -(modelViewMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `${NG} uniform vec3 c, off; varying vec2 u; varying vec3 n, w; void main(){ float f = abs(dot(normalize(n), normalize(w))), b = exp(-pow((u.y - .45) * 2.4, 2.)); vec4 t = N4(u * vec2(9., 5.)); float rim = 1. - .55 * smoothstep(.05, .0, min(u.y, 1. - u.y)); vec3 k = c * (.35 + .75 * b) * (.55 + .45 * f) * (.92 + .16 * t.a) * rim * (gl_FrontFacing ? 1. : 1.7); gl_FragColor = vec4(k + off * (.6 + .4 * f), 1.); }` });
  const shade = (p, r0, r1, h, name) => { const o = add(new THREE.Mesh(cyl(r0, r1, h, 48, 1, true), shadeMat()), name, false, false); o.position.copy(p); return o; };
  const sh = [shade(PEND, 0.12, 0.15, 0.19, 'pendantShade'), shade(LIVL, 0.12, 0.19, 0.24, 'livingLamp'), shade(BEDL, 0.09, 0.15, 0.19, 'bedroomLamp')];
  const winM = new THREE.ShaderMaterial({ uniforms: { c: { value: V(0, 0, 0) } }, vertexShader: 'attribute vec3 q; varying vec3 v; void main(){ v = q; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'uniform vec3 c; varying vec3 v; void main(){ float s = fract(v.y), gap = smoothstep(.62, .74, s) * smoothstep(1., .9, s), g = .75 + .25 * sin(v.x * 2. + 1.); vec3 slat = c * (.1 + .16 * smoothstep(0., .6, s)); float cord = smoothstep(.012, .006, abs(abs(v.x) - .62)); gl_FragColor = vec4(mix(slat, c * 1.5 * g * (.6 + .4 * exp(-pow((v.y - 8.) * .12, 2.))), gap * (1. - cord)), 1.); }' });
  add(new THREE.Mesh(mergeGeometries(WINS.map(([x, y, z, w, h, s]) => { const p = new THREE.PlaneGeometry(w, h).toNonIndexed(), u = p.attributes.uv, a = []; for (let i = 0; i < u.count; i++) a.push(u.getX(i) * 2 - 1, u.getY(i) * h / 0.05, 0); p.setAttribute('q', new THREE.Float32BufferAttribute(a, 3)); p.applyMatrix4(M4(x + s * 0.01, y, z, 0, s * PI / 2)); return p; })), winM), 'windows', false, false);
  const bulbM = shadeMat(), bulk = add(new THREE.Mesh(new THREE.SphereGeometry(0.13, 32, 16, 0, TAU, PI / 2, PI / 2), bulbM), 'landingLight', false, false); bulk.position.set(0.5, 2.54, -7.1); bulk.scale.y = 0.5;

  // ---- nine days: lamps, mugs, tape, a blanket. Each item appears at its threshold of mess
  const items = [], item = (bag, th, name, extra = []) => { const m = prop(bag, name); items.push([th, m, ...extra]); return m; };
  { const b = new Bag(); b.add(lathe([[0, 0], [0.13, 0], [0.135, 0.012], [0.05, 0.028], [0.012, 0.04], [0.011, 0.5], [0.011, 0.95], [0.011, 1.2]], 36), M4(LAMPA.x, 0, LAMPA.z), '#8c7a55', 0.35, 3); b.add(tube([[LAMPA.x + 0.1, 0.012, LAMPA.z], [0.55, 0.008, -0.9], [0.56, 0.008, -0.4], [0.6, 0.1, -0.12], [0.62, 0.38, -0.1]], 0.004, 50, 8), null, '#2a2622', 0.6); const s = shade(LAMPA, 0.08, 0.135, 0.19, 'standardLampShade'); sh.push(s); item(b, 0.2, 'standardLamp', [s, occ([FL(LAMPA.x, LAMPA.z, 0.4, 0.4, 0.55)], 'lampContact')]); }
  { const b = new Bag(), x = LAMPB.x, z = LAMPB.z; b.add(lathe([[0, 0], [0.055, 0], [0.075, 0.05], [0.066, 0.13], [0.022, 0.19], [0.01, 0.3]], 32), M4(x, 0, z), '#486068', 0.25); b.add(tube([[x, 0.01, z - 0.05], [0.5, 0.007, -3.6], [0.56, 0.007, -3.85], [0.75, 0.007, -4.0]], 0.0035, 40, 8), null, '#d0cabb', 0.6); const s = shade(LAMPB, 0.075, 0.13, 0.17, 'smallLampShade'); sh.push(s); item(b, 0.45, 'smallLamp', [s, occ([FL(x, z, 0.3, 0.3, 0.6)], 'smallLampContact')]); }
  const mug = (b, x, z, c, yaw) => { b.add(lathe([[0, 0.006], [0.034, 0.006], [0.036, 0], [0.04, 0.005], [0.041, 0.092], [0.0385, 0.092], [0.037, 0.07], [0, 0.068]], 32), M4(x, 0, z), c, 0.25); b.add(new THREE.TorusGeometry(0.026, 0.0055, 10, 24, PI * 1.1), M4(x + 0.041 * Math.cos(yaw), 0.047, z - 0.041 * Math.sin(yaw), 0, yaw, -PI * 0.55), c, 0.25); b.add(cyl(0.0365, 0.0365, 0.002, 24), M4(x, 0.069, z), '#2b1a10', 0.2); };
  { const b = new Bag(); mug(b, 0.3, -1.5, '#b9b4a6', 0.4); item(b, 0.15, 'mug1', [occ([FL(0.3, -1.5, 0.14, 0.14, 0.6)], 'mc1')]); }
  { const b = new Bag(); mug(b, 0.36, -1.72, '#5c7480', 2.0); mug(b, -0.33, -1.35, '#8a4a38', 2.8); mug(b, 0.27, -1.85, '#c4bfae', 4.0); item(b, 0.55, 'mugs2', [occ([FL(0.36, -1.72, 0.14, 0.14, 0.6), FL(-0.33, -1.35, 0.14, 0.14, 0.6), FL(0.27, -1.85, 0.14, 0.14, 0.6)], 'mc2')]); }
  { const b = new Bag(); b.add(grid(90, 60, (u, v) => { const a = u * TAU, r = 0.24 * v * (1 + 0.16 * Math.sin(a * 3 + 1) + 0.1 * Math.sin(a * 5)), h = 0.09 * Math.pow(1 - v * v, 0.6) * (0.75 + 0.25 * Math.sin(a * 4 + v * 9)) + 0.018 * Math.sin(v * 22 + a * 3) * (1 - v); return [-0.36 + r * 0.95 * Math.cos(a), Math.max(0.004, h + 0.006), -1.9 + r * 1.5 * Math.sin(a)]; }), null, '#6f6a86', 0.95, 1); b.add(rbox(0.16, 0.02, 0.22, 0.004), M4(-0.42, 0.012, -0.95, 0, 0.3), '#3f4c57', 0.8); b.add(rbox(0.15, 0.016, 0.2, 0.004), M4(-0.41, 0.03, -0.96, 0, 0.05), '#a08d6b', 0.8); b.add(rbox(0.075, 0.009, 0.15, 0.004), M4(-0.2, 0.006, -1.3, 0, 0.7), '#101114', 0.2); item(b, 0.7, 'blanket', [occ([FL(-0.36, -1.9, 0.62, 0.86, 0.55)], 'mc3')]); }
  { const b = new Bag(), r = rng(31), T = '#a88f5c'; for (let i = 0; i < 9; i++) b.add(box(0.05, 0.0012, 0.12 + r() * 0.1), M4(i % 2 ? 0.52 : 0.55, 0.006, -0.9 - i * 0.42, 0, r() * 0.8 - 0.4), T, 0.4); // tape over the flexes and the door frames, a reel, a screwdriver
    for (const p of PORTAL) for (const y of [0.24, 1.74]) b.add(box(0.0015, 0.05, 0.16), M4(p.s * (HX - 0.018), y + r() * 0.05, p.z - DW / 2 - 0.02, (r() - 0.5) * 0.5), T, 0.4); b.add(lathe([[0.038, 0], [0.055, 0], [0.055, 0.048], [0.038, 0.048], [0.038, 0]], 32), M4(-0.12, 0, -1.12), T, 0.45); b.add(cyl(0.011, 0.014, 0.1, 16), M4(-0.02, 0.014, -1.18, PI / 2, 0.8), '#a03d24', 0.4); b.add(cyl(0.003, 0.003, 0.12, 8), M4(-0.1, 0.014, -1.256, PI / 2, 0.8), '#9a9a94', 0.3, 3); item(b, 0.35, 'tape'); }

  // ---- mirrors: off-axis reflection, one small render each
  const MIR = [
    { p: [0.55, 1.5, -1.94], s: [0.3, 0.42], k: 'dressing', to: [-2.2, 1.0, -0.6] }, { p: [-0.55, 1.52, -2.12], s: [0.24, 0.24], k: 'shaving', to: [2.4, 0.9, -2.6] },
    { p: [0.54, 1.56, -3.22], s: [0.26, 0.36], k: 'oval', to: [-2.4, 1.0, -4.3] }, { p: [-0.54, 1.5, -4.22], s: [0.28, 0.36], k: 'plain', to: [1.9, 1.0, -4.7] },
    { p: [0.36, 2.17, -5.72], s: [0.38, 0.2], k: 'dressing', to: [0, 1.0, 0.6] }, { p: [-0.98, 1.5, -2.2], s: [0.34, 0.46], k: 'oval', to: [-3.5, 1.2, -1.3], from: [0, 1.4, 0.4] }, { p: [-0.55, 1.95, 0.44], s: [0.22, 0.28], k: 'plain', to: [0.1, 1.3, -5.5] },
  ];
  let inMirror = false; const mirrors = MIR.map((q, i) => {
    const g = new THREE.Group(), p = V(...q.p), n = V(...(q.from || [0, 1.15, -1.62])).sub(p).normalize().add(V(...q.to).sub(p).normalize()).normalize(); g.position.copy(p); g.lookAt(p.clone().add(n)); g.updateMatrixWorld(); scene.add(g); g.name = `mirror${i}`;
    const [w, h] = q.s, round = q.k === 'oval' || q.k === 'shaving', xf = g.matrixWorld.clone(), b = new Bag();
    if (round) { const t = new THREE.TorusGeometry(1, q.k === 'oval' ? 0.11 : 0.06, 14, 64); t.scale(w / 2, h / 2, w / 2); b.add(t, null, q.k === 'oval' ? '#9a7a3c' : '#b5b7b6', q.k === 'oval' ? 0.42 : 0.18, 3); const d = cyl(1, 1, 0.008, 48); d.rotateX(PI / 2); d.scale(w / 2, h / 2, 1); b.add(d, M4(0, 0, -0.012), '#4a4238', 0.8); }
    else { const D = q.k === 'dressing', f = D ? 0.026 : 0.007, c = D ? (i ? '#d0cabb' : '#6a4a2c') : '#9a9d9c'; for (const e of [-1, 1]) { b.add(rbox(f, h + f, 0.02, 0.003), M4(e * (w / 2 + f * 0.4), 0, 0), c, 0.42, D ? 2 : 3); b.add(rbox(w + f, f, 0.0205, 0.003), M4(0, e * (h / 2 + f * 0.4), 0), c, 0.42, D ? 2 : 3); } b.add(box(w, h, 0.006), M4(0, 0, -0.01), '#5a4a38', 0.8); }
    if (i !== 5) { const e = (i === 4 ? V(p.x, p.y, ZF) : V(Math.sign(p.x) * HX, p.y, p.z)).applyMatrix4(xf.clone().invert()); b.add(tube([[0, 0, -0.012], [e.x * 0.4, e.y * 0.4 - 0.01, e.z * 0.5 - 0.01], e.toArray()], 0.007, 16, 8), null, '#8f8f88', 0.35, 3); b.add(rbox(0.05, 0.08, 0.05, 0.004), M4(e.x, e.y, e.z), '#8f8f88', 0.4, 3); }
    else b.add(tube([[0, h / 2 - 0.02, -0.01], [0.02, h / 2 + 0.2, -0.03], [0, CH - p.y, -0.02]], 0.003, 10, 6), null, '#6b5a3a', 0.9);
    add(new THREE.Mesh(lit(b.merge(), xf), propM), `mirrorFrame${i}`, true, true, g);
    const gg = round ? new THREE.CircleGeometry(0.5, 64) : new THREE.PlaneGeometry(1, 1); gg.scale(w, h, 1); const pa = gg.attributes.position, uv = gg.attributes.uv; for (let k = 0; k < pa.count; k++) uv.setXY(k, 0.5 - pa.getX(k) / w, 0.5 + pa.getY(k) / h);
    const RT = 384, rt = new THREE.WebGLRenderTarget(RT, RT, { type: THREE.HalfFloatType, samples: 2 }), vc = new THREE.PerspectiveCamera(), un = { t: { value: rt.texture }, sc: { value: new THREE.Vector2(1, 1) }, tN, ok: { value: 0 }, amb: { value: V(0.02, 0.018, 0.015) } };
    const gm = new THREE.ShaderMaterial({ uniforms: un, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: `${NG} uniform sampler2D t; uniform vec2 sc; uniform vec3 amb; uniform float ok; varying vec2 u; void main(){ vec4 a = N4(u * .7), b = N4(u * 2.3 + .4); vec2 e = min(u, 1. - u); float sp = smoothstep(.62, .8, b.g) * smoothstep(.16, .0, min(e.x, e.y)); vec3 c = ok > .5 ? texture2D(t, clamp(u + (a.rg - .5) * .006, .004, .996) * sc).rgb * vec3(.84, .88, .86) : amb; gl_FragColor = vec4(mix(c, amb * .5, sp * .8) + amb * .1 * a.r, 1.); }` });
    const glass = add(new THREE.Mesh(gg, gm), `mirrorGlass${i}`, false, false, g); glass.position.z = 0.0065;
    const right = V(-1, 0, 0).applyQuaternion(g.quaternion), up = V(0, 1, 0).applyQuaternion(g.quaternion), basis = new THREE.Matrix4().makeBasis(right, up, n.clone().negate()), eye = V(0, 0, 0), c0 = p.clone().addScaledVector(n, 0.0065);
    glass.onBeforeRender = (renderer, sc, cam) => { // the virtual eye behind the glass looks out through the frame
      if (inMirror) { un.ok.value = 0; gm.uniformsNeedUpdate = true; return; } eye.setFromMatrixPosition(cam.matrixWorld); const d = eye.clone().sub(c0).dot(n); if (d < 0.01) { un.ok.value = 0; return; }
      const e = eye.clone().addScaledVector(n, -2 * d), o = c0.clone().sub(e), cx = o.dot(right), cy = o.dot(up), old = renderer.getRenderTarget(), size = old ? old.height : H, m = Math.max(w, h), px = clamp(size * 1.15 / (2 * Math.tan(cam.fov * PI / 360) * eye.distanceTo(c0)) * m, 24, RT) / m, rw = Math.max(8, Math.round(px * w)), rh = Math.max(8, Math.round(px * h));
      vc.position.copy(e); vc.quaternion.setFromRotationMatrix(basis); vc.near = d; vc.far = d + 14; vc.projectionMatrix.makePerspective(cx - w / 2, cx + w / 2, cy + h / 2, cy - h / 2, d, d + 14); vc.projectionMatrixInverse.copy(vc.projectionMatrix).invert(); vc.updateMatrixWorld();
      rt.viewport.set(0, 0, rw, rh); rt.scissor.set(0, 0, rw, rh); rt.scissorTest = true; un.sc.value.set(rw / RT, rh / RT);
      const au = renderer.shadowMap.autoUpdate; inMirror = true; renderer.shadowMap.autoUpdate = false; renderer.setRenderTarget(rt); renderer.state.buffers.depth.setMask(true); renderer.clear(); renderer.render(sc, vc); inMirror = false; renderer.shadowMap.autoUpdate = au; renderer.setRenderTarget(old); un.ok.value = 1;
    };
    return g;
  });

  // ---- one real light: the pendant in the evening, the standard lamp afterwards. The scene's environment only reaches guests (IT): baked materials ignore it.
  const key = new THREE.SpotLight('#ffffff', 0, 0, 1.2, 0.6, 2); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0015; key.shadow.normalBias = 0.025; key.shadow.camera.near = 0.24; key.shadow.camera.far = 9; key.shadow.radius = 5; scene.add(key, key.target); key.name = 'key';
  scene.environment = envMap;
  const WARM = [1, 0.69, 0.41], SOD = [1, 0.5, 0.16], DAY = [0.5, 0.68, 0.95], z3 = [0, 0, 0], k3 = (c, k) => c.map(v => v * k);
  const LS = { // L: channel colours in the order of NCH above; sh: shade glow (pendant, living, bedroom, standard lamp, small lamp); win: blind glow; g: ambient on guests
    evening: { L: [k3(WARM, 0.9), k3(WARM, 1.5), k3([1, 0.56, 0.27], 0.8), k3([1, 0.8, 0.55], 0.9), k3(WARM, 0.12), k3(SOD, 0.12), k3(WARM, 0.35), k3([0.8, 0.9, 0.85], 1)], key: { p: PEND, to: V(0, 0, -3), a: 1.32, I: 7, c: WARM }, blind: 0.25, win: k3(SOD, 0.15), sh: [2.2, 1.9, 1.2, 1.4, 0.5], amb: 0.02, fill: [0, 0, 0], g: 0.25 },
    night: { L: [z3, k3(WARM, 0.5), z3, k3([0.6, 0.75, 0.8], 0.09), k3(WARM, 0.05), k3(SOD, 0.12), k3(WARM, 0.42), k3([0.8, 0.9, 0.85], 0.9)], key: { p: LAMPA, to: V(-0.1, 0.2, -4), a: 1.15, I: 2.2, c: WARM }, blind: 0.8, win: k3(SOD, 0.15), sh: [0, 0.9, 0, 1.8, 0.35], amb: 0.01, fill: [0.045, 0.042, 0.042], g: 0.03 },
    late: { L: [z3, z3, z3, k3([0.55, 0.75, 0.85], 0.1), k3(WARM, 0.05), k3(SOD, 0.4), k3(WARM, 0.2), k3([0.8, 0.9, 0.85], 0.8)], key: { p: LAMPA, to: V(-0.1, 0.2, -4), a: 1.15, I: 0.7, c: WARM }, blind: 1.6, win: k3(SOD, 0.4), sh: [0, 0, 0, 0.7, 0.25], amb: 0.008, fill: [0.058, 0.066, 0.080], g: 0.02 },
    dawn: { L: [z3, z3, z3, k3([0.6, 0.75, 0.9], 0.5), z3, k3(DAY, 2.4), k3(WARM, 0.12), k3([0.75, 0.88, 0.9], 1.6)], key: { p: LAMPA, to: V(-0.1, 0.2, -4), a: 1.15, I: 0.5, c: WARM }, blind: 0, win: k3(DAY, 1.2), sh: [0, 0, 0, 0.6, 0], amb: 0.02, fill: [0.07, 0.095, 0.13], g: 0.06 },
  };
  const state = { doorsOff: 0, mirrors: 0, chair: false, frontDoor: 0, light: 'evening', light2: null, lightK: 0, mess: 0 };
  function set(o = {}) { // light2 + lightK (0..1) crossfade from light to a second light state
    const s = Object.assign(state, o), a = LS[s.light] || LS.evening, b = LS[s.light2] || a, k = clamp(s.lightK || 0), mx = (x, y) => lerp(x, y, k), fo = clamp(s.frontDoor), m = clamp(s.mess), lampA = m >= 0.2, lampB = m >= 0.45, mv = (v, p, q, f = 1) => v.set(mx(p[0], q[0]) * f, mx(p[1], q[1]) * f, mx(p[2], q[2]) * f);
    const on = [1, 1, 1, 1, +lampB, 1, +lampA, esin(clamp(fo * 1.2))]; uL.value.forEach((v, i) => mv(v, a.L[i], b.L[i], on[i] * PI));
    const A = a.key, B = b.key; key.position.lerpVectors(A.p, B.p, k); key.target.position.lerpVectors(A.to, B.to, k); key.angle = mx(A.a, B.a); key.color.setRGB(...A.c); key.intensity = mx(A.I, B.I) * (lampA || (A.p === PEND && B.p === PEND) ? 1 : 1 - k * (A.p === PEND ? 1 : 0) - (A.p === PEND ? 0 : 1)); scene.environmentIntensity = mx(a.g, b.g);
    mv(winM.uniforms.c.value, a.win, b.win); mv(uFill.value, a.fill, b.fill); mv(uBlind.value, SOD, SOD, mx(a.blind, b.blind)); const am = mx(a.amb, b.amb);
    sh.forEach((o, i) => { const q = mx(a.sh[i], b.sh[i]); o.material.uniforms.c.value.set(q, q * 0.58, q * 0.27); o.material.uniforms.off.value.set(am, am * 0.9, am * 0.75); }); bulbM.uniforms.c.value.set(1.8, 2.1, 1.9);
    doors.forEach((d, i) => { const f = clamp(s.doorsOff - i), u = d.userData, e = esin(f), l = esin(clamp(f * 3)); d.visible = f < 1; marks[i].visible = f > 0; stack[i].visible = f >= 1; d.position.set(u.x + u.p.s * e * 1.6, 0.06 * l, u.z + e * 0.1); d.rotation.set(0, u.yaw, u.p.s * -0.05 * l, 'YXZ'); });
    mirrors.forEach((g, i) => { g.visible = s.mirrors > i + 0.001; }); chair.visible = chairOcc.visible = !!s.chair; items.forEach(([th, ...q]) => q.forEach(x => { x.visible = m >= th; })); uMess.value = m; front.rotation.set(0, 1.52 * esin(fo), 0);
  }
  set();
  return { scene, camera, hall: { length: ZB - ZF, width: HX * 2, ceiling: CH, farEnd: V(0.03, 0, -5.5), seatEye: V(0, 1.15, -1.66), seatTarget: V(0.02, 1.3, -5.6), camEnd: V(-0.05, 1.42, 0.5), doorways: PORTAL.map(p => V(p.s * HX, 1, p.z)) }, mirrorCount: MIR.length, state, set, update() {} };
}

// ====================================================================================================================
// THE TOWN.  A street running away along -z; pavements at |x| 3.9 to 5.8. The narrator's block of flats is on the right.
// ====================================================================================================================
const TOWN = /* glsl */`${NG}
uniform vec4 uCar; uniform float uT;
vec3 lampPos(float k){ return vec3(mod(k, 2.) < .5 ? -4.35 : 4.35, 5.9, 3. - k * 16.); }
vec3 lampCol(float k){ return mod(k, 3.) > 1.5 ? vec3(.84, .93, 1.) * 46. : vec3(1., .62, .29) * 50.; }
vec3 street(vec3 P, vec3 N){ // every light in the street, at a point
  vec3 E = vec3(.060, .062, .076) * (.7 + .3 * N.y); float kc = floor((3. - P.z) / 16. + .5);
  for (int i = -2; i <= 2; i++) { float k = kc + float(i); if (k < -1.) continue; vec3 L = lampPos(k) - P; float d2 = dot(L, L), id = inversesqrt(d2); float down = mix(.13, 1., smoothstep(-.2, .35, L.y * id)); E += lampCol(k) * (max(dot(N, L) * id, 0.) * .85 + .10) * down / (d2 + 5.); }
  vec3 S = vec3(4.95, 2.15, -9.2) - P; float s2 = dot(S, S); E += vec3(.8, .9, 1.) * 5. * (max(dot(N, S) / sqrt(s2), 0.) + .08) / (s2 + .7) * smoothstep(-.6, .3, S.y);
  vec3 C = P - vec3(uCar.x, .66, uCar.z + 2.); float cd = length(C), a = C.z / cd; E += vec3(1., .9, .72) * uCar.w * smoothstep(.78, .985, a) * (.35 + .65 * max(dot(N, -C / cd), 0.)) * 60. / (cd * cd + 14.);
  return E; }
vec3 glint(vec3 P, vec3 N, vec3 I, float sh){ vec3 R = reflect(I, N), s = vec3(0.); float kc = floor((3. - P.z) / 16. + .5); for (int i = -2; i <= 2; i++) { float k = kc + float(i); if (k < -1.) continue; vec3 L = lampPos(k) - P; float d = length(L); s += lampCol(k) * .4 * pow(max(dot(R, L / d), 0.), sh) / (d + 6.); } return s; }
vec3 hazy(vec3 c, float d){ return mix(vec3(.044, .037, .034), c, exp(-d * .0075)); }
`;
const SKYF = /* glsl */`${NG} uniform vec3 uGlow, uTop; uniform float uT, uMoon; varying vec3 vD;
void main(){ vec3 d = normalize(vD); float h = max(d.y, 0.); vec2 q = d.xz / (h + .22); vec4 a = N4(q * .06 + uT * .0006), b = N4(q * .19 - uT * .0009 + a.rg * .1); float cl = smoothstep(.36, .72, a.r * .65 + b.r * .35);
  vec3 c = mix(uGlow, uTop, pow(clamp(h * 1.7, 0., 1.), .55)); c = mix(c * .55, c * 1.35 + uGlow * .35 * (1. - h), cl); vec2 sp = floor(q * 60.), f = fract(q * 60.) - .5; float st = step(.985, N4((sp + .5) / 512.).b * .4 + N4((sp + .5) / 197.).b * .75) * smoothstep(.22, .05, length(f)); c += vec3(.7, .8, 1.) * st * .10 * (1. - cl) * smoothstep(.1, .3, h);
  c += vec3(.55, .65, .8) * uMoon * exp(-pow(distance(d, normalize(vec3(-.5, .55, -.62))) * 2.6, 2.)) * (.35 + .8 * cl); gl_FragColor = vec4(c, 1.); }`;
function skyMesh(glow, top, moon, uT) { const m = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { tN: { value: noiseTex() }, uGlow: { value: V(...glow) }, uTop: { value: V(...top) }, uMoon: { value: moon }, uT }, vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.)).xyww; }', fragmentShader: SKYF })); m.frustumCulled = false; m.renderOrder = 3; m.name = 'sky'; return m; }
// camera-facing glows. list: [x, y, z, radius, r, g, b]; off: a uniform offset so a moving car can carry its own
function halos(list, off = { value: V(0, 0, 0) }) {
  const p = [], c = [], q = []; for (const [x, y, z, r, cr, cg, cb] of list) for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { p.push(x, y, z); c.push(cr, cg, cb); q.push(a, b, r); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('c', new THREE.Float32BufferAttribute(c, 3)); g.setAttribute('q', new THREE.Float32BufferAttribute(q, 3));
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { off }, vertexShader: 'attribute vec3 c, q; uniform vec3 off; varying vec3 vC; varying vec2 vQ; void main(){ vC = c; vQ = q.xy; vec4 p = viewMatrix * vec4(position + off, 1.); p.xyz += normalize(-p.xyz) * .25; p.xy += q.xy * q.z; gl_Position = projectionMatrix * p; }', fragmentShader: 'varying vec3 vC; varying vec2 vQ; void main(){ float r = length(vQ); if (r > 1.) discard; float k = pow(1. - r, 3.) * .5 + .8 * exp(-r * r * 90.); gl_FragColor = vec4(vC * k, 1.); }' })); m.frustumCulled = false; m.renderOrder = 5; m.name = 'glows'; return m;
}
const CARLEN = 4.05;
function carGeometry() { // a small hatchback of no make at all: one smooth hull, details painted by the shader. Front towards +z, centre at the origin
  const tp = [[0, 0.6], [0.03, 0.74], [0.12, 0.84], [0.27, 0.94], [0.31, 0.99], [0.45, 1.41], [0.55, 1.47], [0.76, 1.44], [0.86, 1.34], [0.965, 0.97], [0.99, 0.84], [1, 0.62]], top = s => { let i = 1; while (tp[i][0] < s && i < tp.length - 1) i++; const [a, b] = [tp[i - 1], tp[i]], k = clamp((s - a[0]) / (b[0] - a[0])); return lerp(a[1], b[1], k * 0.6 + 0.4 * esin(k)); };
  const g = grid(56, 90, (u, v) => { const a = PI * (1 - u), c = Math.cos(a), sn = Math.sin(a), T = (top(v) + top(clamp(v - 0.012)) + top(clamp(v + 0.012))) / 3, yb = 0.2 + 0.1 * Math.pow(Math.abs(2 * v - 1), 6), y = yb + (T - yb) * Math.pow(sn, 0.42), e = Math.pow(Math.abs(2 * v - 1), 7), w = 0.85 * (1 - 0.2 * e) * (1 - 0.3 * esin(clamp((y - 0.88) / 0.62))); return [Math.sign(c) * w * Math.pow(Math.abs(c), 0.32), y, CARLEN * (0.5 - v)]; });
  const wheels = []; for (const x of [-1, 1]) for (const z of [1.27, -1.23]) { const w = cyl(0.31, 0.31, 0.2, 28); w.rotateZ(PI / 2); w.translate(x * 0.755, 0.31, z); wheels.push(w.toNonIndexed()); }
  const a = g.toNonIndexed(), b = mergeGeometries(wheels), tag = (h, k) => { h.setAttribute('k', new THREE.Float32BufferAttribute(new Float32Array(h.attributes.position.count).fill(k), 1)); h.deleteAttribute('uv'); return h; }; return mergeGeometries([tag(a, 0), tag(b, 1)]);
}

export function makeTown({ envMap = null } = {}) { // envMap is accepted for symmetry; the street carries its own lights
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(36, W / H, 0.1, 600), tN = { value: noiseTex() }, uT = { value: 0 }, uCar = { value: new THREE.Vector4(0.95, 0, -200, 1) }, U = { tN, uT, uCar }, r = rng(404); void envMap;
  scene.add(skyMesh([0.075, 0.054, 0.041], [0.015, 0.019, 0.030], 0, uT));
  // ---- quads: walls (brick, render, slate, trim) and panes share one vertex layout
  const mk = () => ({ p: [], n: [], q: [], c: [], k: [] }), walls = mk(), panes = mk();
  const quad4 = (B, P, n, uv, c, k) => { for (const i of [0, 1, 2, 0, 2, 3]) { B.p.push(...P[i]); B.n.push(...n); B.q.push(...uv[i]); B.c.push(...c); B.k.push(...k); } };
  const geo = B => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(B.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(B.n, 3)); g.setAttribute('q', new THREE.Float32BufferAttribute(B.q, 2)); g.setAttribute('c', new THREE.Float32BufferAttribute(B.c, 3)); g.setAttribute('k', new THREE.Float32BufferAttribute(B.k, 2)); return g; };
  const rgb = h => { const q = col(h); return [q.r, q.g, q.b]; };
  const bx = (x0, x1, y0, y1, z0, z1, c, k = 3) => { const C = rgb(c), f = (P, n, w, h) => quad4(walls, P, n, [[0, 0], [w, 0], [w, h], [0, h]], C, [k, 0]), X = Math.abs(x1 - x0), Y = Math.abs(y1 - y0), Z = Math.abs(z1 - z0);
    f([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], Z, Y); f([[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], [1, 0, 0], Z, Y); f([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], X, Y); f([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], [0, 0, -1], X, Y); f([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [0, 1, 0], X, Z); f([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0], X, Z); };
  // a wall: o origin, u direction along it, n outward normal; holes [u0, u1, v0, v1, {type, lit, style, frame}]
  function facade(o, u, n, len, h, c, kind, holes, seed = 0) {
    const C = rgb(c), P = (a, b, d = 0) => [o[0] + u[0] * a + n[0] * d, b, o[2] + u[2] * a + n[2] * d], Q = (B, a0, a1, b0, b1, d, cc, k, uv) => quad4(B, [P(a0, b0, d), P(a1, b0, d), P(a1, b1, d), P(a0, b1, d)], n, uv || [[a0, b0], [a1, b0], [a1, b1], [a0, b1]], cc, k);
    const us = [...new Set([0, len, ...holes.flatMap(q => [q[0], q[1]])])].sort((a, b) => a - b), vs = [...new Set([0, h, ...holes.flatMap(q => [q[2], q[3]])])].sort((a, b) => a - b);
    for (let i = 0; i < us.length - 1; i++) for (let j = 0; j < vs.length - 1; j++) { const a = (us[i] + us[i + 1]) / 2, b = (vs[j] + vs[j + 1]) / 2; if (!holes.some(q => a > q[0] && a < q[1] && b > q[2] && b < q[3])) Q(walls, us[i], us[i + 1], vs[j], vs[j + 1], 0, C, [kind, seed]); }
    const W0 = rgb('#b9b5a8'), nu = u.map(v => -v);
    for (const [a0, a1, b0, b1, o2] of holes) { const D = -0.13, RV = o2.reveal ? rgb(o2.reveal) : C.map(v => v * 0.8);
      quad4(walls, [P(a0, b0), P(a0, b0, D), P(a0, b1, D), P(a0, b1)], u, [[0, b0], [0.1, b0], [0.1, b1], [0, b1]], RV, [3, 0]); quad4(walls, [P(a1, b0), P(a1, b0, D), P(a1, b1, D), P(a1, b1)], nu, [[0, b0], [0.1, b0], [0.1, b1], [0, b1]], RV, [3, 0]); quad4(walls, [P(a0, b1), P(a1, b1), P(a1, b1, D), P(a0, b1, D)], [0, -1, 0], [[0, 0], [1, 0], [1, 0.1], [0, 0.1]], RV, [3, 0]); quad4(walls, [P(a0, b0), P(a1, b0), P(a1, b0, D), P(a0, b0, D)], [0, 1, 0], [[0, 0], [1, 0], [1, 0.1], [0, 0.1]], RV, [3, 0]);
      if (o2.type === 'door') { Q(walls, a0, a1, b0, b1 - 0.36, D, rgb(o2.door), [4, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]); Q(panes, a0 + 0.06, a1 - 0.06, b1 - 0.3, b1 - 0.05, D + 0.004, o2.lit || [0, 0, 0], [r(), 3], [[0, 0], [1, 0], [1, 1], [0, 1]]); Q(walls, a0, a1, b1 - 0.36, b1, D + 0.002, W0, [3, 0]); }
      else { Q(panes, a0, a1, b0, b1, D, o2.lit || [0, 0, 0], [o2.seed ?? r(), o2.style ?? 0], [[0, 0], [1, 0], [1, 1], [0, 1]]); const f = 0.055, F = (x0, x1, y0, y1) => Q(walls, x0, x1, y0, y1, D + 0.03, W0, [3, 0]); F(a0, a1, b0, b0 + f); F(a0, a1, b1 - f, b1); F(a0, a0 + f, b0, b1); F(a1 - f, a1, b0, b1); if (o2.bars !== 0) { const m = (a0 + a1) / 2; if (a1 - a0 > 1.2) { const t = a0 + (a1 - a0) * 0.33, s = a0 + (a1 - a0) * 0.67; F(t - 0.03, t + 0.03, b0, b1); F(s - 0.03, s + 0.03, b0, b1); } else F(m - 0.025, m + 0.025, b0, b1); F(a0, a1, b0 + (b1 - b0) * 0.68 - 0.025, b0 + (b1 - b0) * 0.68 + 0.025); }
        const s0 = P(a0 - 0.06, b0 - 0.07, -0.02), s1 = P(a1 + 0.06, b0, 0.06); bx(Math.min(s0[0], s1[0]), Math.max(s0[0], s1[0]), b0 - 0.07, b0, Math.min(s0[2], s1[2]), Math.max(s0[2], s1[2]), '#8f8a7d'); Q(walls, a0 - 0.1, a1 + 0.1, b1, b1 + 0.17, 0.012, rgb(kind === 0 ? '#8c8373' : c), [3, 0]); }
    }
  }
  const WARMS = [[1.0, 0.6, 0.27], [1.0, 0.68, 0.38], [0.95, 0.5, 0.2], [1.0, 0.78, 0.52], [0.45, 0.62, 1.0]];
  const litOr = p => { if (r() > p) return null; const w = WARMS[(r() * 4.6) | 0], k = 0.35 + 0.65 * r(); return w.map(v => v * k); };
  const BR = ['#7c4632', '#84503a', '#6e4433', '#9a7f5a', '#b5ab95', '#8f979b', '#a99b7e'], DR = ['#23413a', '#5b2323', '#24334c', '#3a3a3a', '#6b5a2c', '#2f4a30'];
  function terrace(o, u, n, count) { // plain two-up two-down houses with shared chimneys
    for (let i = 0; i < count; i++) { const w = 4.7, oo = [o[0] + u[0] * w * i, 0, o[2] + u[2] * w * i], b = (r() * BR.length) | 0, kind = b < 4 ? 0 : 1, H0 = 5.35, fl = r() < 0.5, m = a => fl ? w - a : a, span = (a, c) => [Math.min(m(a), m(c)), Math.max(m(a), m(c))], hall = litOr(0.4);
      facade(oo, u, n, w, H0, BR[b], kind, [[...span(0.55, 1.45), 0.18, 2.55, { type: 'door', door: DR[(r() * DR.length) | 0], lit: hall }], [...span(2.1, 3.9), 0.85, 2.3, { lit: litOr(0.62) }], [...span(0.55, 1.5), 3.3, 4.65, { lit: litOr(0.3) }], [...span(2.55, 3.6), 3.3, 4.65, { lit: litOr(0.38) }]], r());
      const P = (a, y, d) => [oo[0] + u[0] * a + n[0] * d, y, oo[2] + u[2] * a + n[2] * d], sl = V(n[0] * 2.3, 4.2, n[2] * 2.3).normalize().toArray(), sc = rgb(['#3b3d42', '#45413e', '#4d3a33'][(r() * 3) | 0]); quad4(walls, [P(0, H0 - 0.05, 0.28), P(w, H0 - 0.05, 0.28), P(w, H0 + 2.3, -4.1), P(0, H0 + 2.3, -4.1)], sl, [[0, 0], [w, 0], [w, 4.9], [0, 4.9]], sc, [2, r()]); quad4(walls, [P(0, H0 + 2.3, -4.1), P(w, H0 + 2.3, -4.1), P(w, H0, -8), P(0, H0, -8)], [-sl[0], sl[1], -sl[2]], [[0, 0], [w, 0], [w, 4.9], [0, 4.9]], sc, [2, r()]);
      const b2 = (a0, a1, y0, y1, d0, d1, c, k) => { const p = P(a0, y0, d0), q = P(a1, y1, d1); bx(Math.min(p[0], q[0]), Math.max(p[0], q[0]), y0, y1, Math.min(p[2], q[2]), Math.max(p[2], q[2]), c, k); };
      b2(0, w, H0 - 0.1, H0 + 0.02, 0.2, 0.32, '#23211f'); b2(-0.04, 0.04, 0.1, H0 - 0.05, 0.02, 0.1, '#23211f'); b2(-0.42, 0.42, H0 + 1.7, H0 + 3.35, -4.45, -3.75, '#6e4433', 0); for (const e of [-0.24, 0, 0.24]) b2(e - 0.08, e + 0.08, H0 + 3.35, H0 + 3.72, -4.18, -4.02, '#8a5a40'); const [d0, d1] = span(0.45, 1.55); b2(d0, d1, 0, 0.18, 0, 0.34, '#8f8a7d'); b2(d0 - 0.05, d1 + 0.05, 2.62, 2.7, 0, 0.42, '#a9a597'); if (r() < 0.5) { b2(w * 0.5, w * 0.5 + 0.03, H0 + 3.3, H0 + 4.7, -4.12, -4.09, '#3a3a3a'); for (let j = 0; j < 5; j++) b2(w * 0.5 - 0.3 + j * 0.02, w * 0.5 + 0.33 - j * 0.02, H0 + 4.2 + j * 0.1, H0 + 4.215 + j * 0.1, -4.12, -4.1, '#3a3a3a'); } }
  }
  const DN = [0, 0, -1], E1 = [1, 0, 0], W1 = [-1, 0, 0];
  terrace([-5.8, 0, 12], DN, E1, 19); terrace([5.8, 0, 12], DN, W1, 5); terrace([5.8, 0, -47], DN, W1, 7); terrace([-16.5, 0, -86], E1, [0, 0, 1], 7);
  // the low flats: three storeys, brick with pale panels, one lit stair
  const FX = 7.6, FZ = -15.5, FL0 = 29.4, FW0 = { u: 8.35, v: 6.35 };
  { const hs = [], SH = 2.8, bay = 4.9; for (let b = 0; b < 6; b++) for (let s = 0; s < 3; s++) { const u0 = b * bay, y = s * SH + 0.35; if (b === 2 || b === 4) { hs.push([u0 + 1.6, u0 + 3.2, y + (s ? 0.35 : 0), y + 2.05, { type: s ? 'win' : 'door', door: '#2c3a40', lit: [0.62, 0.72, 0.62], style: 4, seed: 0.5 }]); continue; }
      const mine = b === 1 && s === 2; hs.push([u0 + 0.6, u0 + 2.5, y + 0.75, y + 2.05, mine ? { lit: [1.55, 0.86, 0.4], style: 5, seed: 0.5 } : { lit: litOr(0.5) }]); hs.push([u0 + 3.2, u0 + 4.2, y + 0.75, y + 2.05, mine ? { lit: [0.5, 0.27, 0.12], style: 2, seed: 0.3 } : { lit: litOr(0.3) }]); }
    facade([FX, 0, FZ], DN, W1, FL0, 9.1, '#8a6a4a', 0, hs, 0.4); facade([FX + 9, 0, FZ], W1, [0, 0, 1], 9, 9.1, '#8a6a4a', 0, [], 0.4); facade([FX, 0, FZ - FL0], E1, [0, 0, -1], 9, 9.1, '#8a6a4a', 0, [], 0.4); bx(FX - 0.35, FX + 9.2, 9.1, 9.36, FZ - FL0 - 0.2, FZ + 0.2, '#a39d8d');
    for (let b = 0; b < 6; b++) for (let s = 0; s < 3; s++) if (b !== 2 && b !== 4) bx(FX - 0.03, FX, s * SH + 0.4, s * SH + 1.02, FZ - b * bay - 2.5, FZ - b * bay - 0.6, s % 2 ? '#8fa0a0' : '#b0a88f', 1); for (const b of [2, 4]) { bx(FX - 1.1, FX, 2.62, 2.76, FZ - b * bay - 3.6, FZ - b * bay - 1.2, '#a39d8d'); } for (let i = 0; i < 3; i++) bx(FX - 0.1, FX - 0.02, 0, 9.1, FZ - i * 14.6 - 0.08, FZ - i * 14.6, '#2a2826');
    bx(5.85, 5.98, 0, 0.7, FZ - 11, FZ + 0.4, '#7c4632', 0); bx(5.85, 5.98, 0, 0.7, FZ - FL0, FZ - 14.5, '#7c4632', 0); bx(5.82, 6.01, 0.7, 0.77, FZ - 11, FZ + 0.4, '#8f8a7d'); bx(5.82, 6.01, 0.7, 0.77, FZ - FL0, FZ - 14.5, '#8f8a7d'); }
  // bus shelter: lit roof, bench, a glowing panel with nothing on it to read
  { const x0 = 4.55, x1 = 5.7, z0 = -11.2, z1 = -7.6; for (const x of [x0 + 0.03, x1]) for (const z of [z0, (z0 + z1) / 2, z1]) if (x > 5 || z !== (z0 + z1) / 2) bx(x - 0.03, x + 0.03, 0.12, 2.3, z - 0.03, z + 0.03, '#30373a'); bx(x0 - 0.15, x1 + 0.08, 2.3, 2.42, z0 - 0.1, z1 + 0.1, '#30373a'); bx(x1 - 0.42, x1 - 0.08, 0.56, 0.61, z0 + 0.4, z1 - 1.2, '#7a3226'); for (const z of [z0 + 0.6, z1 - 1.4]) bx(x1 - 0.28, x1 - 0.22, 0.12, 0.56, z, z + 0.05, '#30373a'); bx(x0 + 0.15, x1 - 0.05, 0.4, 2.15, z0 - 0.06, z0 - 0.005, '#30373a');
    quad4(panes, [[x0 + 0.22, 0.48, z0 + 0.0], [x1 - 0.12, 0.48, z0 + 0.0], [x1 - 0.12, 2.08, z0 + 0.0], [x0 + 0.22, 2.08, z0 + 0.0]], [0, 0, 1], [[0, 0], [1, 0], [1, 1], [0, 1]], [0.75, 0.85, 0.95], [0.5, 6]); quad4(panes, [[x0 + 0.1, 2.29, z0 + 0.2], [x1 - 0.1, 2.29, z0 + 0.2], [x1 - 0.1, 2.29, z1 - 0.2], [x0 + 0.1, 2.29, z1 - 0.2]], [0, -1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], [1.3, 1.5, 1.7], [0.5, 7]); }
  // lamp columns, a telegraph pole with its wires, a pillar box red bin, wheelie bins
  const lamps = []; for (let k = -1; k < 7; k++) { const s = ((k % 2) + 2) % 2 < 0.5 ? -1 : 1, z = 3 - k * 16; if (s > 0 && k === 1) { /* same place in the shader */ } bx(s * 5.55 - 0.05, s * 5.55 + 0.05, 0.12, 6.05, z - 0.05, z + 0.05, '#565a5a'); bx(Math.min(s * 5.55, s * 4.4), Math.max(s * 5.55, s * 4.4), 6.0, 6.06, z - 0.03, z + 0.03, '#565a5a'); bx(s * 4.35 - 0.3, s * 4.35 + 0.3, 5.96, 6.08, z - 0.1, z + 0.1, '#565a5a'); const wh = ((k % 3) + 3) % 3 > 1.5; quad4(panes, [[s * 4.35 - 0.26, 5.955, z - 0.08], [s * 4.35 + 0.26, 5.955, z - 0.08], [s * 4.35 + 0.26, 5.955, z + 0.08], [s * 4.35 - 0.26, 5.955, z + 0.08]], [0, -1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], wh ? [7, 8.2, 9] : [9, 5, 1.8], [0.5, 7]); lamps.push([s * 4.35, 5.9, z, 2.1, ...(wh ? [0.30, 0.35, 0.4] : [0.46, 0.24, 0.08])]); }
  bx(-5.35, -5.17, 0.12, 8.2, -22.1, -21.92, '#4a3b2c', 1); for (let i = 0; i < 7; i++) bx(5.1 * (i % 2 ? -1 : 1) - 0.27 - (i % 2 ? 0.25 : 0), 5.1 * (i % 2 ? -1 : 1) + 0.27 - (i % 2 ? 0.25 : 0), 0.12, 1.12, -3.2 - i * 9.4, -2.6 - i * 9.4, i % 3 ? '#26302b' : '#2b2b2e');
  const FOG = 'float dist = length(vP - cameraPosition);', VS = 'attribute vec2 q, k; attribute vec3 c; varying vec3 vP, vN, vC; varying vec2 vQ, vK; void main(){ vP = position; vN = normal; vC = c; vQ = q; vK = k; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }';
  const wallM = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: U, vertexShader: VS, fragmentShader: `${TOWN} varying vec3 vP, vN, vC; varying vec2 vQ, vK; void main(){ vec3 N = normalize(vN), c = vC; ${FOG} vec4 a = N4(vQ * .11 + vK.y * 3.), b = N4(vQ * .9 + vK.y); float ao = 1.;
    if (vK.x < .5) { vec2 g = vQ / vec2(.225, .075); g.x += .5 * mod(floor(g.y), 2.); vec2 id = floor(g), f = fract(g); float px = fwidth(g.y), m = smoothstep(.0, .05 + px, min(f.x, 1. - f.x)) * smoothstep(.0, .13 + px, min(f.y, 1. - f.y)); float h = N4(id * vec2(.137, .071) + vK.y).g; m = mix(m, .72, smoothstep(.35, 1.1, px)); c = mix(vec3(.30, .28, .25), c * (.72 + .6 * mix(h, .5, smoothstep(.3, 1.2, px))), m); }
    else if (vK.x < 1.5) c *= .86 + .28 * b.r;
    else if (vK.x < 2.5) { vec2 g = vQ / vec2(.26, .2); g.x += .5 * mod(floor(g.y), 2.); vec2 f = fract(g); float px = fwidth(g.y); float m = smoothstep(0., .1 + px, f.y) * smoothstep(0., .06 + px, min(f.x, 1. - f.x)); c *= (.75 + .5 * N4(floor(g) * .113).g) * mix(m, .85, smoothstep(.4, 1.2, px)); }
    else if (vK.x > 3.5) { vec2 p = abs(fract(vQ * vec2(2., 2.)) - .5); float pn = smoothstep(.30, .34, max(p.x, p.y * .9)); c *= .75 + .35 * pn; c = mix(c, vec3(.5, .42, .25), step(length((vQ - vec2(.5, .5)) * vec2(1., 6.)), .1)); }
    float stain = smoothstep(.45, .85, N4(vec2(vQ.x * .9, vQ.y * .08) + vK.y).g) * .3; c *= (.82 + .34 * a.r) * (1. - stain * step(vK.x, 1.5)); if (vK.x < 1.5) ao = .55 + .45 * smoothstep(0., .7, vQ.y);
    vec3 E = street(vP, N); vec3 o = c * E * ao; if (vK.x > 1.5 && vK.x < 2.5) o += glint(vP, normalize(N + (b.rgb - .5) * .3), normalize(vP - cameraPosition), 18.) * .035; gl_FragColor = vec4(hazy(o, dist), 1.); }` });
  const paneM = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: U, vertexShader: VS, fragmentShader: `${TOWN} varying vec3 vP, vN, vC; varying vec2 vQ, vK; void main(){ vec3 N = normalize(vN), I = normalize(vP - cameraPosition), o; ${FOG} vec2 u = vQ; float s = vK.x, st = vK.y, h = fract(s * 17.3), on = step(.02, vC.r);
    if (st > 6.5) o = vC; else if (st > 5.5) { vec4 n = N4(u * vec2(.1, .16) + .2); o = vC * mix(vec3(.75, .9, 1.), vec3(1., .82, .7), smoothstep(.35, .65, n.r + (u.y - .5) * .5)) * (.75 + .3 * n.a); }
    else { float cw = st > 4.5 ? .17 : st > 1.5 && st < 2.5 ? .52 : h < .45 ? .52 : .12 + .2 * h; float e = min(u.x, 1. - u.x), cur = smoothstep(cw + .008, cw - .008, e), fold = .62 + .3 * sin(u.x * (60. + 20. * h) + 2. * sin(u.y * 3. + s * 9.)) + .25 * N4(vec2(u.x * 1.5, u.y * .1) + s).g;
      vec2 lp = st > 4.5 ? vec2(.60, .74) : vec2(.35 + .3 * h, .8); vec2 d = (u - lp) * vec2(1.4, 1.); vec3 room = vC * (.42 + 1.1 * exp(-dot(d, d) * 9.)) * (.8 + .2 * u.y);
      float shade = smoothstep(.012, .0, max(abs(d.x) - (.085 - (d.y) * .35), abs(d.y) - .062)); if (st > 4.5) { room = mix(room, vC * 3.2, shade); float shelf = step(u.x, .47) * step(.17, u.x) * (step(abs(u.y - .52), .012) + step(abs(u.y - .3), .012) + step(u.y, .52) * step(.3, u.y) * step(.35, N4(vec2(floor(u.x * 60.) / 60., .3)).g) * .7); room *= 1. - .55 * clamp(shelf, 0., 1.); }
      vec3 curt = vC * (st > 4.5 ? .62 : .5) * fold * (.75 + .5 * exp(-dot(d, d) * 3.)); o = mix(room, curt, cur); if (st > 3.5 && st < 4.5) o = vC * (.55 + .3 * u.y); if (vC.b > vC.r) o *= .6 + .7 * N4(vec2(floor(uT * 1.4) * .071 + smoothstep(.6, 1., fract(uT * 1.4)) * .071, s)).g;
      o *= 1.15; float F = .04 + .5 * pow(1. - abs(dot(N, I)), 4.); o = mix(vec3(.004, .005, .007) + street(vP, N) * .012 * (.5 + fold * .5), o, on) + glint(vP, N, I, 220.) * F * .5 + vec3(.02, .016, .014) * F; }
    gl_FragColor = vec4(hazy(o, dist), 1.); }` });
  const add = (m, n) => { m.name = n; m.frustumCulled = false; scene.add(m); return m; }; add(new THREE.Mesh(geo(walls), wallM), 'buildings'); add(new THREE.Mesh(geo(panes), paneM), 'windows'); add(halos(lamps), 'lampGlow');
  { const pts = []; for (let i = 0; i < 8; i++) { const a = V(-5.26, 8.1, -22), b = V(i % 2 ? -5.7 : 5.7, 5.2, -22 + (i - 3.5) * 4.7); for (let j = 0; j < 14; j++) for (const k of [j, j + 1]) { const q = k / 14, p = a.clone().lerp(b, q); p.y -= 0.35 * Math.sin(PI * q); pts.push(p); } } const l = add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: '#100d0b', transparent: true, opacity: 0.6 })), 'wires'); l.renderOrder = 2; }
  // ---- cars
  const cg = carGeometry(), carM = (paint, off, moving) => new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...U, off, paint: { value: V(...rgb(paint)) }, on: { value: moving ? 1 : 0 } }, vertexShader: 'attribute float k; uniform vec3 off; varying vec3 vP, vN, vL; varying float vK; void main(){ vL = position; vP = position + off; vN = normal; vK = k; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }',
    fragmentShader: `${TOWN} uniform vec3 paint; uniform float on; varying vec3 vP, vN, vL; varying float vK; void main(){ vec3 N = normalize(vN), I = normalize(vP - cameraPosition); if (dot(N, I) > 0.) N = -N; ${FOG} float s = .5 - vL.z / ${CARLEN.toFixed(2)}, y = vL.y, ax = abs(vL.x), side = step(.62, abs(N.x)); vec3 c = paint, em = vec3(0.); float gl = 1.;
      if (vK > .5) { float r = length(vec2(vL.z - (vL.z > 0. ? 1.27 : -1.23), y - .31)); c = r < .19 && abs(N.x) > .5 ? vec3(.22) * (.6 + .4 * step(.0, sin(atan(y - .31, vL.z - (vL.z > 0. ? 1.27 : -1.23)) * 5.))) : vec3(.012); gl = .15; }
      else { float arch = min(length(vec2(vL.z - 1.27, y - .3)), length(vec2(vL.z + 1.23, y - .3))); float glass = 0.; if (side > .5) { float a = smoothstep(.325, .47, s), topY = mix(.99, 1.36, a); glass = step(.965, y) * step(y, min(topY, 1.37 - .5 * max(s - .8, 0.))) * step(.36, s) * step(s, .87) * (1. - step(abs(s - .575), .011)) * (1. - step(abs(s - .76), .012)); c *= 1. - .55 * (step(abs(s - .345), .0016) + step(abs(s - .575), .0016) + step(abs(s - .77), .0016)) * step(.3, y); if (arch < .37) { c = vec3(.006); gl = 0.; } if (y < .3) c = vec3(.012); }
        else { glass = step(1.0, y) * step(y, 1.385) * step(ax, .56) * step(.3, abs(N.z)); if (N.z > 0. && s < .12) { float hl = step(abs(y - .665), .055) * step(.42, ax) * step(ax, .76); em += hl * mix(vec3(.02), vec3(14., 12.5, 10.), on); c = mix(c, vec3(.3), hl); if (abs(y - .5) < .06 && ax < .42) c = vec3(.015); if (y < .34) c = vec3(.02); }
          if (N.z < 0. && s > .9) { float tl = step(abs(y - .8), .07) * step(.5, ax) * step(ax, .76); c = mix(c, vec3(.18, .01, .008), tl); em += tl * on * vec3(2.4, .12, .06); if (abs(y - .62) < .055 && ax < .26) c = vec3(.45, .36, .06); if (y < .4) c = vec3(.02); } }
        if (glass > .5) { c = vec3(.006, .007, .008); gl = 1.7; } }
      vec3 E = street(vP, N); float F = .05 + .6 * pow(1. - max(dot(N, -I), 0.), 5.); vec3 R = reflect(I, N); vec4 drops = N4(vL.zy * 3. + vL.x * 2.); vec3 o = c * E + (glint(vP, N, I, 90.) * 1.1 + glint(vP, normalize(N + (drops.rgb - .5) * .25), I, 30.) * .25 + mix(vec3(.03, .023, .018), vec3(.008, .009, .013), clamp(R.y, 0., 1.))) * gl * (F * 2.2 + .06) + em; gl_FragColor = vec4(hazy(o, dist), 1.); }` });
  [['#5a6a74', -3.0, -4.6], ['#6d1f1c', -3.02, -12.2], ['#7d807e', -2.98, -26.6], ['#1f2d45', -3.03, -33.5], ['#6f716d', -3.0, -39.6], ['#3a4a3c', 3.0, -19.5], ['#85817a', 3.02, -25.4], ['#30323a', 3.0, -41.5]].forEach(([c, x, z], i) => add(new THREE.Mesh(cg, carM(c, { value: V(x, 0, z) }, false)), `parkedCar${i}`));
  const offM = { value: V(0.95, 0, -90) }; add(new THREE.Mesh(cg, carM('#4a5660', offM, true)), 'passingCar'); add(halos([[-0.6, 0.67, 2.05, 0.9, 1.1, 0.95, 0.75], [0.6, 0.67, 2.05, 0.9, 1.1, 0.95, 0.75]], offM), 'headlightGlow');
  // ---- wet ground: one planar reflection pass at a third of the size, broken up and smeared by the tarmac
  const rt = new THREE.WebGLRenderTarget(640, 360, { type: THREE.HalfFloatType }), cam2 = new THREE.PerspectiveCamera(), SY = new THREE.Matrix4().makeScale(1, -1, 1), uR = { tR: { value: rt.texture }, uPx: { value: new THREE.Vector2(1 / W, 1 / H) } }; cam2.matrixAutoUpdate = false; cam2.matrixWorldAutoUpdate = false;
  const gb = mk(), GQ = (x0, x1, y, k) => quad4(gb, [[x0, y, 20], [x1, y, 20], [x1, y, -84], [x0, y, -84]], [0, 1, 0], [[0, 0], [0, 0], [0, 0], [0, 0]], [0, 0, 0], [k, 0]); GQ(-3.9, 3.9, 0, 0); GQ(-5.8, -4.05, 0.12, 1); GQ(4.05, 5.85, 0.12, 1); GQ(5.85, 20, 0.1, 2); for (const s of [-1, 1]) { GQ(Math.min(s * 3.9, s * 4.05), Math.max(s * 3.9, s * 4.05), 0.12, 3); quad4(gb, [[s * 3.9, 0, 20], [s * 3.9, 0, -84], [s * 3.9, 0.12, -84], [s * 3.9, 0.12, 20]], [-s, 0, 0], [[0, 0], [0, 0], [0, 0], [0, 0]], [0, 0, 0], [3, 0]); } quad4(gb, [[-30, 0, -70], [30, 0, -70], [30, 0, -86], [-30, 0, -86]], [0, 1, 0], [[0, 0], [0, 0], [0, 0], [0, 0]], [0, 0, 0], [0, 0]);
  const ground = add(new THREE.Mesh(geo(gb), new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...U, ...uR }, vertexShader: VS, fragmentShader: `${TOWN} uniform sampler2D tR; uniform vec2 uPx; varying vec3 vP, vN, vC; varying vec2 vQ, vK; void main(){ vec3 N = normalize(vN), I = normalize(vP - cameraPosition), c; ${FOG} vec2 q = vP.xz; vec4 a = N4(q * .053), b = N4(q * .37), d = N4(q * 2.9), e = N4(q * 11.); float px = length(fwidth(q)), wet, rough;
    if (vK.x < .5) { float ag = mix(e.b, .5, smoothstep(.002, .02, px)); c = vec3(.050, .050, .053) * (.7 + .5 * a.r + .9 * (ag - .5) + .5 * (d.g - .5)); float patch_ = step(.0, sin(q.y * .21 + 1.)) * step(abs(q.x + 1.6), .55) * step(.6, sin(q.y * .043 + 2.)); c *= 1. - .3 * patch_; float rut = exp(-pow((abs(abs(q.x) - 1.05) - .7) * 3., 2.));
      wet = smoothstep(.30, .62, a.r * .7 + b.r * .4 + rut * .10); rough = mix(1., .22, smoothstep(.52, .66, a.r * .6 + b.g * .5)); float wr = smoothstep(.25, .5, d.g + .15 * b.r); if (abs(q.x) < .06 && fract(q.y / 6.) < .36) c = mix(c, vec3(.42), .8 * wr); float yl = min(abs(abs(q.x) - 3.62), abs(abs(q.x) - 3.76)); if (yl < .035 && q.y > -14.) c = mix(c, vec3(.42, .29, .05), .85 * wr); c *= mix(1., .6, wet); }
    else if (vK.x < 1.5) { vec2 g = vec2(abs(q.x) - 4.05, q.y) / vec2(.6, .75); g.y += .5 * mod(floor(g.x), 2.); vec2 f = min(fract(g), 1. - fract(g)); float j = smoothstep(.0, .025 + px, min(f.x, f.y)); c = vec3(.15, .145, .135) * (.7 + .4 * N4(floor(g) * .19).g + .3 * (d.r - .5)) * mix(.4, 1., j); wet = .55 * smoothstep(.35, .6, b.r + .3 * a.r); rough = .8; c *= 1. - .25 * wet; }
    else if (vK.x < 2.5) { c = vec3(.030, .042, .018) * (.4 + 1.3 * mix(e.g, .5, smoothstep(.01, .05, px)) + .5 * b.g); wet = 0.; rough = 1.; if (abs(q.y + 27.) < 1. || abs(q.y + 36.8) < 1.) { c = vec3(.13); wet = .4; } }
    else { c = vec3(.17, .165, .155) * (.75 + .5 * d.r) * smoothstep(.0, .012, abs(fract(q.y / .9) - .5) * .9 - .001 + .004); wet = .5; rough = .9; }
    vec3 E = street(vP, N), o = c * E; float ct = max(dot(N, -I), 0.), F = .025 + .975 * pow(1. - ct, 5.); vec2 uv = gl_FragCoord.xy * uPx, w = (vec2(d.r, e.g) - .5) * rough; float sp = rough * (.012 + .05 / (1. + dist * .06)); vec3 R = vec3(0.); float tw = 0.;
    for (int i = -4; i <= 4; i++) { float k = float(i) / 4. + (e.b - .5) * .2, g = exp(-k * k * 1.8); R += g * min(texture2D(tR, clamp(uv + vec2(w.x * .010 * (1. + abs(k)), k * sp + w.y * .03), .002, .998)).rgb, vec3(6.)); tw += g; } R /= tw; o = mix(o, R, clamp(wet * (F * 1.1 + .10) * smoothstep(.5, .9, N.y), 0., 1.));
    gl_FragColor = vec4(hazy(o, dist), 1.); }` })), 'ground'); ground.renderOrder = 1;
  let inside = false; ground.onBeforeRender = (renderer, sc, cam) => { if (inside) return; const old = renderer.getRenderTarget(), w = old ? old.width : W, h = old ? old.height : H, a = Math.round(w / 2.5), b = Math.round(h / 2.5); if (rt.width !== a || rt.height !== b) rt.setSize(a, b); uR.uPx.value.set(1 / w, 1 / h);
    cam2.matrixWorld.multiplyMatrices(SY, cam.matrixWorld); cam2.matrixWorldInverse.copy(cam2.matrixWorld).invert(); cam2.projectionMatrix.copy(cam.projectionMatrix); cam2.projectionMatrixInverse.copy(cam.projectionMatrixInverse); cam2.near = cam.near; cam2.far = cam.far; inside = true; ground.visible = false; renderer.setRenderTarget(rt); renderer.state.buffers.depth.setMask(true); renderer.clear(); renderer.render(sc, cam2); renderer.setRenderTarget(old); ground.visible = true; inside = false; };

  const flatWindow = V(FX, 6.35 + 0.3, FZ - 4.9 - 1.55);
  const cams = { // {pos, look, fov}
    high: { pos: V(-4.2, 6.5, 0.6), look: V(1.9, 4.35, -26), fov: 38 }, street: { pos: V(-4.75, 1.62, -15.6), look: V(5.4, 4.5, -23.6), fov: 46 }, window: { pos: V(-4.6, 5.9, -15.0), look: flatWindow.clone().add(V(0, -0.35, 0)), fov: 27 }, shelter: { pos: V(-1.2, 1.5, 1.5), look: V(3.6, 2.2, -14), fov: 40 },
  };
  const view = (n, n2 = null, k = 0) => { const a = cams[n], b = cams[n2] || a; camera.position.lerpVectors(a.pos, b.pos, k); camera.fov = lerp(a.fov, b.fov, k); camera.lookAt(V(0, 0, 0).lerpVectors(a.look, b.look, k)); camera.updateProjectionMatrix(); return camera; }; view('high');
  const update = (t = 0) => { uT.value = t; const z = -82 + (((t * 6.2 + 34) % 130) + 130) % 130; offM.value.set(0.95, 0, z); uCar.value.set(0.95, 0, z, smoothBand(z)); }, smoothBand = z => clamp((z + 82) / 4) * clamp((40 - z) / 6); update(0); // one car every 21 s
  return { scene, camera, update, cams, view, flatWindow };
}

// ====================================================================================================================
// THE ROAD.  "It had walked."  Dead straight along -z, weak moon, one streetlamp.
// ====================================================================================================================
export function makeRoad({ envMap = null } = {}) {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(27, W / H, 0.1, 900), uT = { value: 0 }, tN = { value: noiseTex() }, r = rng(88), LP = V(3.5, 6.1, -42), spot = V(-0.75, 0, -33.2);
  scene.add(skyMesh([0.034, 0.039, 0.047], [0.012, 0.0155, 0.022], 0.06, uT)); scene.fog = new THREE.FogExp2(0x2a333f, 0.0058); scene.environment = envMap; scene.environmentIntensity = 0.012;
  const moon = new THREE.DirectionalLight('#a2b2c6', 1.75); moon.position.set(-50, 55, -62); scene.add(moon); const back = new THREE.HemisphereLight('#8d9cb0', '#2c2b26', 0.9); scene.add(back);
  const lamp = new THREE.SpotLight('#ffae62', 520, 60, 1.02, 0.75, 2); lamp.position.copy(LP); lamp.target.position.set(1.4, 0, -42.4); lamp.castShadow = true; lamp.shadow.mapSize.set(1024, 1024); lamp.shadow.bias = -0.001; lamp.shadow.normalBias = 0.03; lamp.shadow.camera.near = 1; lamp.shadow.camera.far = 24; scene.add(lamp, lamp.target);
  const patch = (m, key, frag, vert = '', pre = '') => { m.onBeforeCompile = s => { Object.assign(s.uniforms, { tN, uT }); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 wP; uniform float uT; ${pre}`).replace('#include <project_vertex>', `${vert}\n vec4 wq = vec4(transformed, 1.);\n#ifdef USE_INSTANCING\n wq = instanceMatrix * wq;\n#endif\n wP = wq.xyz;\n#include <project_vertex>`); s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${NG} varying vec3 wP; uniform float uT; float gR = .9;`).replace('#include <color_fragment>', `#include <color_fragment>\n{ ${frag} }`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = gR;'); }; m.customProgramCacheKey = () => 'road-' + key; return m; };
  const add = (o, n, c = false, v = true) => { o.name = n; o.castShadow = c; o.receiveShadow = v; scene.add(o); return o; };
  // land: road, verges and fields in one shaped sheet
  const land = (x, z) => { const a = Math.abs(x), v = clamp((a - 2.7) / 1.2), f = clamp((a - 5) / 3); return -0.05 * clamp((a - 2.3) / 0.6) + 0.17 * esin(v) + 0.05 * Math.sin(x * 2.1 + z * 0.7) * v - 0.35 * esin(clamp((a - 4.2) / 1)) + 0.55 * esin(f) + 0.12 * Math.sin(z * 0.13 + x * 0.21) * f + (a > 30 ? 5.5 * Math.pow((a - 30) / 270, 1.3) * (1 + 0.5 * Math.sin(z * 0.011 + x * 0.01)) : 0); };
  const XS = [...Array(75)].map((_, i) => { const k = (i - 37) / 37; return Math.sign(k) * (Math.abs(k) * 7.5 + 292 * Math.pow(Math.abs(k), 7)); });
  const lg = grid(74, 170, (u, v) => { const x = XS[Math.round(u * 74)], z = 16 - 60 * v - 540 * Math.pow(v, 4); return [x, land(x, z), z]; });
  add(new THREE.Mesh(lg, patch(new THREE.MeshStandardMaterial({ envMap, envMapIntensity: 0.02 }), 'land', /* glsl */`
    vec2 q = wP.xz; vec4 a = N4(q * .043), b = N4(q * .31), d = N4(q * 2.3), e = N4(q * 9.); float px = length(fwidth(q)), fine = smoothstep(.05, .006, px), ax = abs(q.x), edge = 2.42 + (d.r - .5) * .5 + (b.r - .5) * .5, rd = smoothstep(edge + .07, edge - .04, ax);
    vec3 tar = vec3(.082, .082, .085) * (.72 + .5 * a.r + (e.b - .5) * .9 * fine + (d.g - .5) * .5); float cr = smoothstep(.035, .0, abs(b.g - .5)) * step(.52, a.g); tar *= 1. - .5 * cr * fine; float wt = smoothstep(.40, .70, a.r * .6 + b.r * .5 + .12 * exp(-pow((ax - 1.15) * 2.4, 2.))); tar *= 1. - .35 * wt;
    if (ax < .055 && fract(q.y / 9.) < .24) tar = mix(tar, vec3(.33), .62 * smoothstep(.4, .6, d.g + .25 * (e.g - .5)));
    vec3 gr = mix(vec3(.070, .078, .036), vec3(.115, .10, .055), b.r) * (.5 + .9 * d.g + .5 * (e.g - .5)); float fld = smoothstep(6.5, 8.5, ax); gr = mix(gr, vec3(.07, .066, .042) * (.6 + .5 * a.r + .35 * sin(q.x * 3.3 + a.g * 4.) * smoothstep(.6, .1, px)), fld); gr = mix(vec3(.075, .06, .043), gr, smoothstep(edge, edge + .35, ax));
    diffuseColor.rgb = mix(gr, tar, rd); gR = mix(1., mix(.88, .34, wt), rd);`)), 'land');
  // grass along both verges
  { const tuft = [], q = rng(3); for (let i = 0; i < 7; i++) { const a = q() * TAU, l = 0.16 + q() * 0.22, b = 0.05 + q() * 0.13, w = 0.006, c = Math.cos(a), s = Math.sin(a), ox = (q() - 0.5) * 0.12, oz = (q() - 0.5) * 0.12, P = (k, e) => [ox + c * b * k * k - s * w * (1 - k * 0.85) * e, l * k, oz + s * b * k * k + c * w * (1 - k * 0.85) * e]; tuft.push(...P(0, -1), ...P(0, 1), ...P(0.55, 1), ...P(0, -1), ...P(0.55, 1), ...P(0.55, -1), ...P(0.55, -1), ...P(0.55, 1), ...P(1, 0)); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(tuft, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(tuft.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); const N = 3400, m = new THREE.InstancedMesh(g, patch(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), 'grass', 'diffuseColor.rgb = mix(vec3(.075, .085, .035), vec3(.19, .165, .085), N4(wP.xz * .37).g) * (.55 + .8 * smoothstep(0., .35, wP.y));', 'transformed.x += .025 * position.y * position.y * 9. * sin(uT * 1.1 + instanceMatrix[3].z * .6 + instanceMatrix[3].x);'), N);
    for (let i = 0; i < N; i++) { const s = r() < 0.5 ? -1 : 1, x = s * (2.42 + Math.pow(r(), 0.8) * 3), z = 4 - 66 * Math.pow(r(), 1.25), k = 0.7 + r() * 0.9 * clamp((Math.abs(x) - 2.3) / 0.8); m.setMatrixAt(i, M4(x, land(x, z) - 0.02, z, 0, r() * TAU, 0, k * 1.15, k, k * 1.15)); } m.frustumCulled = false; add(m, 'grass', false, false); }
  // hedges, thin and broken; bare trees; telegraph poles
  { const hs = []; for (const s of [-1, 1]) hs.push(grid(700, 12, (u, v) => { const z = 14 - 190 * u * u - 40 * u, a = v * PI, n = Math.sin(z * 1.7 + s) * 0.18 + Math.sin(z * 4.3) * 0.12 + Math.sin(z * 9.1 + v * 5) * 0.08 + Math.sin(z * 23 + v * 11) * 0.05, gap = clamp(Math.abs(z + (s < 0 ? 22 : 58)) / 2.2 - 0.8), h = (1.25 + n + 0.4 * Math.sin(z * 0.21 + s * 2)) * (0.12 + 0.88 * esin(gap)); return [s * 6.5 + s * -Math.cos(a) * (0.55 + n) , land(6.5, z) - 0.2 + Math.pow(Math.sin(a), 0.6) * h, z]; }));
    add(new THREE.Mesh(mergeGeometries(hs), patch(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, alphaTest: 0.5 }), 'hedge', 'vec4 a = N4(vec2(wP.z, wP.y) * .8), b = N4(vec2(wP.z + wP.x, wP.y) * 3.1); diffuseColor.rgb = vec3(.040, .043, .026) * (.35 + 1.5 * a.g * b.g * 1.6); diffuseColor.a = step(.30 + .22 * smoothstep(.9, 1.7, wP.y), b.g * .6 + a.g * .4);')), 'hedges');
    const br = [], q = rng(17), limb = (p, d, l, w, n) => { const e = p.clone().addScaledVector(d, l), g = cyl(w * 0.62, w, l, n > 3 ? 8 : 4, 1, true); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d)); g.translate(...p.clone().add(e).multiplyScalar(0.5).toArray()); br.push(g.toNonIndexed()); if (n > 0) for (let i = 0; i < (n > 3 ? 4 : 3); i++) limb(p.clone().lerp(e, 0.55 + 0.45 * q()), d.clone().multiplyScalar(0.9).add(V(q() - 0.5, q() * 0.55 - 0.08, q() - 0.5).multiplyScalar(1.25)).normalize(), l * (0.62 + q() * 0.2), w * 0.55, n - 1); };
    for (const [x, z, h] of [[-9.5, -38, 2.4], [12, -74, 2.7], [-15, -95, 3]]) limb(V(x, land(x, z) - 0.2, z), V(0.04, 1, 0.02).normalize(), h, 0.17, 5);
    for (let i = 0; i < 6; i++) { const z = 2 - i * 33; br.push(cyl(0.09, 0.12, 7.2, 10).translate(-5.4, 3.6, z).toNonIndexed(), new THREE.BoxGeometry(1.3, 0.09, 0.09).translate(-5.4, 6.7, z).toNonIndexed()); } add(new THREE.Mesh(mergeGeometries(br), new THREE.MeshLambertMaterial({ color: '#1b1916' })), 'treesAndPoles');
    const w = []; for (let i = 0; i < 5; i++) for (const o of [-0.55, 0.55]) for (let j = 0; j < 16; j++) for (const k of [j, j + 1]) w.push(V(-5.4 + o, 6.78 - 0.55 * Math.sin(PI * k / 16), 2 - (i + k / 16) * 33)); add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(w), new THREE.LineBasicMaterial({ color: '#0b0d10', transparent: true, opacity: 0.7 })), 'wires'); }
  // the lamp: column, arm, lit head, soft cone in the damp air
  { const m = new THREE.MeshStandardMaterial({ color: '#4c5152', roughness: 0.6, metalness: 0.3 }); add(new THREE.Mesh(mergeGeometries([cyl(0.055, 0.085, 6.2, 16).translate(4.7, 3.1, LP.z).toNonIndexed(), cyl(0.03, 0.03, 1.3, 10).rotateZ(PI / 2).translate(4.1, 6.2, LP.z).toNonIndexed(), rbox(0.62, 0.12, 0.24, 0.04).translate(LP.x, 6.22, LP.z)].map(g => { g.deleteAttribute('uv'); return g; })), m), 'lampColumn', false);
    const b = add(new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.16).rotateX(PI / 2).translate(LP.x, 6.155, LP.z), new THREE.MeshBasicMaterial({ color: new THREE.Color(16, 8.5, 3), side: THREE.DoubleSide, fog: false })), 'lampBulb', false, false); void b; add(halos([[LP.x, 6.1, LP.z, 4.6, 0.34, 0.18, 0.066], [LP.x, 6.1, LP.z, 1.1, 1.3, 0.72, 0.27]]), 'lampGlow', false, false);
    const c = add(new THREE.Mesh(cyl(0.2, 9.4, 6.0, 64, 1, true).translate(LP.x - 1, 3.1, LP.z), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { tN, uT }, vertexShader: 'varying vec3 p, n; void main(){ p = position; n = normal; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }', fragmentShader: `${NG} uniform float uT; varying vec3 p, n; void main(){ vec3 v = normalize(cameraPosition - p); float f = pow(abs(dot(normalize(vec3(n.x, 0., n.z)), v)), 2.2), h = clamp(p.y / 6.1, 0., 1.); float m = N4(vec2(p.x * .05 + uT * .004, p.y * .09)).r; gl_FragColor = vec4(vec3(1., .56, .22) * f * (.0035 + .040 * pow(h, 3.)) * (.55 + .9 * m) * smoothstep(0., .12, h), 1.); }` })), 'lampCone', false, false); c.renderOrder = 4; }
  camera.position.set(-0.35, 1.42, 0); camera.lookAt(0.75, 2.5, -40);
  const update = (t = 0) => { uT.value = t; }; update(0);
  return { scene, camera, update, spot, lampAt: LP };
}
