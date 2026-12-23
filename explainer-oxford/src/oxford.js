// Oxford twice: today's limestone city (hook + finale) and the small muddy town of 1096.
// World units: about 5 m each, y up, the camera looks towards -z. Everything is a pure function of t.
import { THREE, W, H, PI, TAU, clamp, lerp, prog, eio, esin, eout, rng } from './core.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z), rad = d => d * PI / 180;
const smooth = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
const h2 = (x, y) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function n2(x, y) { const i = Math.floor(x), j = Math.floor(y); let a = x - i, b = y - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); return lerp(lerp(h2(i, j), h2(i + 1, j), a), lerp(h2(i, j + 1), h2(i + 1, j + 1), a), b); }
const fb2 = (x, y) => 0.55 * n2(x, y) + 0.28 * n2(x * 2.1 + 7, y * 2.1 + 3) + 0.17 * n2(x * 4.3 + 1, y * 4.3 + 9);

// surface ids, read by the shared shader
const M = { cloth: 0, ashlar: 1, rustic: 2, lead: 3, slate: 4, glass: 5, grass: 6, thatch: 7, wood: 8, leaf: 9, rubble: 10, square: 11, mud: 12, water: 13, glow: 14, gold: 15, daub: 16 };
const K = { // linear colours
  stone: [0.56, 0.375, 0.18], pale: [0.66, 0.475, 0.255], warm: [0.50, 0.315, 0.14], lead: [0.115, 0.175, 0.225], slate: [0.105, 0.098, 0.105], tile: [0.20, 0.105, 0.065],
  grass: [0.075, 0.165, 0.028], iron: [0.018, 0.02, 0.024], wood: [0.115, 0.068, 0.036], oak: [0.17, 0.105, 0.056], thatch: [0.27, 0.185, 0.085], daub: [0.44, 0.35, 0.235], rubble: [0.30, 0.255, 0.19], skin: [0.62, 0.35, 0.22], gold: [0.9, 0.55, 0.14],
};

// ---------- geometry builder: everything static ends up in one merged mesh per era ----------
class Build {
  constructor() { this.p = []; this.n = []; this.c = []; this.u = []; this.m = []; this.M = new THREE.Matrix4(); this.st = []; this.ao = []; this.aoOn = true; this.v = V3(); }
  at(x, y, z, ry, fn, s = 1) { this.st.push(this.M); this.M = this.M.clone().multiply(new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z)); if (s !== 1) this.M.scale(V3(s, s, s)); fn(this); this.M = this.st.pop(); }
  vert(p, n, u, v, m, c) {
    const e = this.M.elements, a = p[0], b = p[1], d = p[2], x = n[0], y = n[1], z = n[2];
    this.p.push(e[0] * a + e[4] * b + e[8] * d + e[12], e[1] * a + e[5] * b + e[9] * d + e[13], e[2] * a + e[6] * b + e[10] * d + e[14]);
    const X = e[0] * x + e[4] * y + e[8] * z, Y = e[1] * x + e[5] * y + e[9] * z, Z = e[2] * x + e[6] * y + e[10] * z, l = Math.hypot(X, Y, Z) || 1;
    this.n.push(X / l, Y / l, Z / l); this.c.push(c[0], c[1], c[2]); this.u.push(u, v); this.m.push(m); this.ao.push(this.aoOn ? 1 : 0);
  }
  tri(a, b, c, m, col, uv = null) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]; const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx], l = Math.hypot(...n) || 1; n[0] /= l; n[1] /= l; n[2] /= l;
    let f; if (uv) f = (q, i) => uv[i]; else if (Math.abs(n[1]) > 0.9) f = q => [q[0], q[2]]; else { const k = Math.hypot(n[0], n[2]); f = q => [(q[0] * n[2] - q[2] * n[0]) / k, q[1] / Math.max(k, 0.3)]; }
    [a, b, c].forEach((q, i) => { const w = f(q, i); this.vert(q, n, w[0], w[1], m, col); });
  }
  quad(a, b, c, d, m, col, uv = null) { this.tri(a, b, c, m, col, uv && [uv[0], uv[1], uv[2]]); this.tri(a, c, d, m, col, uv && [uv[0], uv[2], uv[3]]); }
  box(x, y, z, w, h, d, m, c) { // y is the underside
    const a = x - w / 2, b = x + w / 2, e = y, f = y + h, g = z - d / 2, k = z + d / 2;
    this.quad([a, e, k], [b, e, k], [b, f, k], [a, f, k], m, c); this.quad([b, e, g], [a, e, g], [a, f, g], [b, f, g], m, c);
    this.quad([b, e, k], [b, e, g], [b, f, g], [b, f, k], m, c); this.quad([a, e, g], [a, e, k], [a, f, k], [a, f, g], m, c);
    this.quad([a, f, k], [b, f, k], [b, f, g], [a, f, g], m, c); this.quad([a, e, g], [b, e, g], [b, e, k], [a, e, k], m, c);
  }
  lathe(x, y, z, prof, seg, m, c, { flat = false, a0 = 0, sx = 1, sz = 1, crease = 0.75 } = {}) {
    const N = prof.length - 1, sn = []; let len = 0; const L = [0];
    for (let i = 0; i < N; i++) { const dr = prof[i + 1][0] - prof[i][0], dy = prof[i + 1][1] - prof[i][1], l = Math.hypot(dr, dy) || 1; sn.push([dy / l, -dr / l]); L.push(len += l); }
    const nr = (i, j) => { const a = sn[i], b = sn[clamp(j, 0, N - 1)]; if (a[0] * b[0] + a[1] * b[1] < crease) return a; const s = [a[0] + b[0], a[1] + b[1]], l = Math.hypot(...s) || 1; return [s[0] / l, s[1] / l]; };
    for (let i = 0; i < N; i++) {
      const [r0, y0] = prof[i], [r1, y1] = prof[i + 1], n0 = nr(i, i - 1), n1 = nr(i, i + 1), R = Math.max(r0, r1);
      for (let s = 0; s < seg; s++) {
        const A = a0 + s / seg * TAU, B = a0 + (s + 1) / seg * TAU, mid = (A + B) / 2, P = (r, yy, q) => [x + r * Math.sin(q) * sx, y + yy, z + r * Math.cos(q) * sz], Q = (n, q) => { const k = flat ? mid : q; return [n[0] * Math.sin(k) / sx, n[1], n[0] * Math.cos(k) / sz]; };
        const v = [[r0, y0, A, n0, L[i]], [r0, y0, B, n0, L[i]], [r1, y1, B, n1, L[i + 1]], [r1, y1, A, n1, L[i + 1]]];
        for (const j of r1 < 1e-5 ? [0, 1, 2] : r0 < 1e-5 ? [0, 2, 3] : [0, 1, 2, 0, 2, 3]) { const [r, yy, q, n, l] = v[j]; this.vert(P(r, yy, q), Q(n, q), q * R, Math.abs(sn[i][0]) > 0.95 ? y + yy : l, m, c); }
      }
    }
  }
  blob(x, y, z, rx, ry, rz, m, c, pw = 1, seg = 18, wob = 0) { // sphere, or a rounded box when pw < 1
    const f = v => Math.sign(v) * Math.pow(Math.abs(v), pw), rows = Math.max(6, seg >> 1), P = [];
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= seg; i++) { const b = j / rows * PI - PI / 2, a = i / seg * TAU, cb = Math.cos(b), w = wob ? 1 + wob * (n2(Math.sin(a) * cb * 2 + x * 9 + 40, Math.sin(b) * 2 + Math.cos(a) * cb * 1.7 + z * 7 + 40) - 0.5) : 1; const d = [f(Math.sin(a) * cb), f(Math.sin(b)), f(Math.cos(a) * cb)]; if (pw < 1) { const e = Math.max(Math.abs(d[0]), Math.abs(d[1]), Math.abs(d[2])); if (e > 1) d.forEach((q, k) => { d[k] = q / e; }); } const q = 2 / pw - 1; P.push([[x + d[0] * rx * w, y + d[1] * ry * w, z + d[2] * rz * w], [Math.sign(d[0]) * Math.pow(Math.abs(d[0]), q) / rx, Math.sign(d[1]) * Math.pow(Math.abs(d[1]), q) / ry, Math.sign(d[2]) * Math.pow(Math.abs(d[2]), q) / rz], a * rx, b * ry]); }
    const e = (j, i) => { const q = P[j * (seg + 1) + i]; this.vert(q[0], q[1], q[2], q[3], m, c); };
    for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) { e(j, i); e(j, i + 1); e(j + 1, i + 1); e(j, i); e(j + 1, i + 1); e(j + 1, i); }
  }
  limb(a, b, r0, r1, m, c, seg = 10, caps = true) {
    const d = V3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), l = d.length() || 1e-4; d.divideScalar(l); const q = new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), d);
    this.st.push(this.M); this.M = this.M.clone().multiply(new THREE.Matrix4().compose(V3(...a), q, V3(1, 1, 1)));
    const pr = []; if (caps) for (let i = 0; i <= 3; i++) { const k = i / 3 * PI / 2; pr.push([Math.max(r0 * Math.sin(k), 1e-6), -r0 * Math.cos(k)]); } else pr.push([r0, 0]);
    if (caps) for (let i = 0; i <= 3; i++) { const k = i / 3 * PI / 2; pr.push([Math.max(r1 * Math.cos(k), 1e-6), l + r1 * Math.sin(k)]); } else pr.push([r1, l]);
    this.lathe(0, 0, 0, pr, seg, m, c, { crease: 0.3 }); this.M = this.st.pop();
  }
  ring(x, y, z, R, r, m, c, seg = 28, rs = 6) { // torus in the yz plane (a wheel facing sideways)
    const P = (i, j) => { const a = i / seg * TAU, b = j / rs * TAU, q = R + r * Math.cos(b); return [[x + r * Math.sin(b), y + q * Math.cos(a), z + q * Math.sin(a)], [Math.sin(b), Math.cos(b) * Math.cos(a), Math.cos(b) * Math.sin(a)]]; };
    for (let i = 0; i < seg; i++) for (let j = 0; j < rs; j++) for (const [s, k] of [[0, 0], [0, 1], [1, 1], [0, 0], [1, 1], [1, 0]]) { const q = P(i + s, j + k); this.vert(q[0], q[1], 0, 0, m, c); }
  }
  // gabled roof, ridge along x; eaves at y; slabs with thickness th, gable walls below in wm
  roof(x, y, z, w, d, h, { over = 0.08, th = 0.05, m = M.slate, c = K.slate, wm = M.ashlar, wc = K.stone, hip = 0 } = {}) {
    const a = x - w / 2 - over, b = x + w / 2 + over, k = h / (d / 2), e = d / 2 + over, ye = y - over * k, yt = y + h, sl = Math.hypot(e, yt - ye), U0 = [a, 0], U1 = [b, 0];
    for (const s of [1, -1]) {
      const A = [a, ye, z + s * e], B = [b, ye, z + s * e], C = [b - hip, yt, z], D = [a + hip, yt, z], up = p => [p[0], p[1] + th, p[2]], uv = [U0, U1, [b - hip, sl], [a + hip, sl]];
      if (s > 0) { this.quad(up(A), up(B), up(C), up(D), m, c, uv); this.quad(B, A, D, C, m, c, [U1, U0, uv[3], uv[2]]); this.quad(A, B, up(B), up(A), m, c); } else { this.quad(up(B), up(A), up(D), up(C), m, c, [U1, U0, uv[3], uv[2]]); this.quad(A, B, C, D, m, c, uv); this.quad(B, A, up(A), up(B), m, c); }
      for (const [p, q, t] of [[A, D, -1], [B, C, 1]]) if (s * t > 0) this.quad(p, q, up(q), up(p), m, c); else this.quad(q, p, up(p), up(q), m, c);
    }
    if (hip) for (const s of [1, -1]) { const q = s > 0 ? b : a, r = s > 0 ? b - hip : a + hip, sh = Math.hypot(hip, yt - ye); const T = [[q, ye + th, z + s * e], [q, ye + th, z - s * e], [r, yt + th, z]]; this.tri(T[0], T[1], T[2], m, c, [[0, 0], [2 * e, 0], [e, sh]]); this.quad([q, ye, z + s * e], [q, ye, z - s * e], T[1], T[0], m, c); }
    else for (const s of [1, -1]) { const q = x + s * w / 2; this.tri([q, y, z + s * d / 2], [q, y, z - s * d / 2], [q, y + h, z], wm, wc); }
  }
  geometry() {
    const g = new THREE.BufferGeometry(), f = (k, a, n) => g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(a), n)); f('position', this.p, 3); f('normal', this.n, 3); f('color', this.c, 3); f('uv', this.u, 2); f('aM', this.m, 1); return g;
  }
}

// windows and doors: a raised stone surround with glass set back inside it. Local frame: wall plane z = 0, facing +z, base at y = 0.
function outline(w, h, kind) {
  const a = w / 2, p = [[a, 0]];
  if (kind === 'rect') p.push([a, h], [-a, h]);
  else if (kind === 'round') for (let i = 0; i <= 10; i++) p.push([a * Math.cos(i / 10 * PI), h - a + a * Math.sin(i / 10 * PI)]);
  else { const R = w * 1.02, th = Math.acos((R - a) / R), y0 = h - R * Math.sin(th); for (let i = 0; i <= 6; i++) p.push([a - R + R * Math.cos(i / 6 * th), y0 + R * Math.sin(i / 6 * th)]); for (let i = 5; i >= 0; i--) p.push([-(a - R + R * Math.cos(i / 6 * th)), y0 + R * Math.sin(i / 6 * th)]); }
  p.push([-a, 0]); return p;
}
let winSeed = rng(77);
function win(b, x, y, z, w, h, kind = 'gothic', { fr = 0.045, dep = 0.05, c = K.pale, m = M.ashlar, lit = winSeed(), door = false } = {}) {
  const I = outline(w, h, kind), O = I.map(([px, py]) => [px * (1 + 2 * fr / w), py === 0 ? 0 : (py - h * 0.5) * (1 + 2 * fr / h) + h * 0.5]), n = I.length, P = (q, d) => [x + q[0], y + q[1], z + d], gc = door ? K.wood : [lit, w, h], gm = door ? M.wood : M.glass;
  for (let i = 1; i < n - 1; i++) b.tri(P(I[0], 0.006), P(I[i], 0.006), P(I[i + 1], 0.006), gm, gc, [I[0], I[i], I[i + 1]]);
  for (let i = 0; i < n - 1; i++) { b.quad(P(O[i], dep), P(O[i + 1], dep), P(I[i + 1], dep), P(I[i], dep), m, c); b.quad(P(O[i], 0), P(O[i + 1], 0), P(O[i + 1], dep), P(O[i], dep), m, c); b.quad(P(I[i + 1], 0), P(I[i], 0), P(I[i], dep), P(I[i + 1], dep), m, c); }
  if (!door) b.box(x, y - 0.045, z + dep * 0.6, w + 2 * fr + 0.05, 0.045, dep * 1.5, m, c);
}
const pinn = (b, x, y, z, s, c = K.pale) => { b.box(x, y, z, 0.16 * s, 0.4 * s, 0.16 * s, M.ashlar, c); b.box(x, y + 0.4 * s, z, 0.22 * s, 0.05 * s, 0.22 * s, M.ashlar, c); b.lathe(x, y + 0.45 * s, z, [[0.125 * s, 0], [0.016 * s, 0.72 * s]], 4, M.cloth, c, { flat: true, a0: PI / 4 }); b.blob(x, y + 1.19 * s, z, 0.036 * s, 0.045 * s, 0.036 * s, M.cloth, c, 1, 8); };
const cren = (b, x0, x1, y, z, { h = 0.13, w = 0.17, gap = 0.12, d = 0.09, c = K.pale } = {}) => { const n = Math.max(1, Math.round((x1 - x0 + gap) / (w + gap))), s = (x1 - x0 - w) / Math.max(1, n - 1); for (let i = 0; i < n; i++) { b.box(x0 + w / 2 + i * s, y, z, w, h, d, M.ashlar, c); b.box(x0 + w / 2 + i * s, y + h, z, w + 0.03, 0.025, d + 0.03, M.ashlar, c); } };

function pedestalColumn(b, x, y, z, h, r) {
  b.lathe(x, y, z, [[r * 1.45, 0], [r * 1.45, r * 0.4], [r * 1.25, r * 0.55], [r * 1.3, r * 0.8], [r, r * 1.1], [r, h * 0.35], [r * 0.86, h - r * 2.5], [r * 0.98, h - r * 2.35], [r * 0.9, h - r * 2.1], [r * 1.05, h - r * 1.5], [r * 1.5, h - r * 0.45]], 14, M.cloth, K.pale);
  b.box(x, y + h - r * 0.45, z, r * 3, r * 0.45, r * 3, M.cloth, K.pale);
}
function rotunda(b) {
  const P = K.pale, S = K.stone, N = 16, C = M.cloth, bay = (i, r, y, fn) => { const a = i / N * TAU; b.at(r * Math.sin(a), y, r * Math.cos(a), a, fn); };
  b.lathe(0, 0, 0, [[3.72, 0], [3.72, 0.07], [3.58, 0.07], [3.58, 0.14], [3.44, 0.14], [3.44, 0.21], [3.2, 0.21]], 96, M.ashlar, P);
  b.lathe(0, 0, 0, [[3.28, 0.2], [3.28, 0.4], [3.2, 0.44], [3.2, 1.98]], 96, M.rustic, S);
  b.lathe(0, 0, 0, [[3.2, 1.96], [3.3, 2.0], [3.3, 2.05], [3.42, 2.12], [3.42, 2.2], [2.7, 2.24]], 96, C, P);
  for (let i = 0; i < N; i++) bay(i, 3.215, 0, q => {
    if (i % 2 === 0) { // pedimented porch
      q.box(0, 0.2, 0.06, 1.02, 1.42, 0.3, M.rustic, S); q.box(0, 1.6, 0.08, 1.16, 0.08, 0.4, C, P); q.at(0, 1.68, 0.08, 0, r => { r.tri([-0.6, 0, 0.18], [0.6, 0, 0.18], [0, 0.3, 0.18], M.ashlar, P); r.quad([0.62, 0, 0.23], [0.62, 0, -0.1], [0, 0.35, -0.1], [0, 0.35, 0.23], C, P); r.quad([-0.62, 0, -0.1], [-0.62, 0, 0.23], [0, 0.35, 0.23], [0, 0.35, -0.1], C, P); r.quad([0.62, -0.02, 0.23], [0, 0.35, 0.23], [0, 0.29, 0.23], [0.5, 0, 0.23], C, P); r.quad([-0.5, 0, 0.23], [0, 0.29, 0.23], [0, 0.35, 0.23], [-0.62, -0.02, 0.23], C, P); });
      win(q, 0, 0.24, 0.21, 0.5, 1.16, 'round', { fr: 0.07, dep: 0.07, door: i % 4 === 0, m: C });
    } else win(q, 0, 0.72, 0.0, 0.42, 0.86, 'round', { fr: 0.07, dep: 0.08, m: C });
  });
  b.lathe(0, 0, 0, [[2.72, 2.2], [2.72, 4.9]], 96, M.ashlar, S);
  for (let i = 0; i < N; i++) {
    bay(i, 2.735, 0, q => { win(q, 0, 2.52, 0.0, 0.44, 1.12, 'round', { fr: 0.055, dep: 0.09, m: C }); win(q, 0, 4.02, 0.0, 0.36, 0.42, 'rect', { fr: 0.05, dep: 0.08, m: C }); });
    bay(i + 0.5, 2.98, 0, q => { q.box(0, 2.22, 0, 0.62, 0.2, 0.32, C, P); for (const s of [-1, 1]) pedestalColumn(q, s * 0.165, 2.42, 0, 2.28, 0.098); q.box(0, 4.7, -0.05, 0.62, 0.2, 0.4, C, P); });
  }
  b.lathe(0, 0, 0, [[2.72, 4.7], [3.02, 4.7], [3.02, 4.9], [3.06, 4.92], [3.06, 5.08], [3.2, 5.14], [3.34, 5.2], [3.34, 5.28], [2.3, 5.32]], 96, C, P);
  for (let i = 0; i < 112; i++) { const a = i / 112 * TAU; b.at(3.14 * Math.sin(a), 5.07, 3.14 * Math.cos(a), a, q => q.box(0, 0, 0, 0.075, 0.07, 0.12, C, P)); }
  b.lathe(0, 5.3, 0, [[3.2, 0], [3.2, 0.07], [3.04, 0.07], [3.04, 0]], 96, C, P); b.lathe(0, 5.62, 0, [[3.02, 0], [3.2, 0], [3.22, 0.07], [3.0, 0.07], [3.0, 0]], 96, C, P);
  for (let i = 0; i < 144; i++) { const a = i / 144 * TAU; b.lathe(3.11 * Math.sin(a), 5.36, 3.11 * Math.cos(a), [[0.03, 0], [0.042, 0.08], [0.02, 0.17], [0.03, 0.27]], 6, C, P); }
  for (let i = 0; i < N; i++) bay(i + 0.5, 3.11, 5.3, q => { q.box(0, 0, 0, 0.24, 0.42, 0.24, C, P); q.lathe(0, 0.42, 0, [[0.06, 0], [0.04, 0.05], [0.11, 0.15], [0.12, 0.23], [0.06, 0.27], [0.07, 0.3], [0.02, 0.36], [0.001, 0.42]], 12, C, P); });
  // attic drum, buttresses, dome
  b.lathe(0, 0, 0, [[2.3, 5.3], [2.3, 6.3]], 96, M.ashlar, S); b.lathe(0, 0, 0, [[2.3, 6.24], [2.42, 6.3], [2.5, 6.38], [2.5, 6.45], [2.32, 6.5], [2.32, 6.58], [2.2, 6.6]], 96, C, P);
  for (let i = 0; i < 8; i++) { bay(i * 2 + 1, 2.28, 0, q => { q.box(0, 5.3, 0.12, 0.26, 0.98, 0.3, C, P); q.box(0, 5.3, 0.36, 0.2, 0.42, 0.26, C, P); q.blob(0, 5.74, 0.34, 0.1, 0.15, 0.15, C, P, 1, 12); }); bay(i * 2, 2.315, 0, q => win(q, 0, 5.52, 0, 0.42, 0.56, 'round', { fr: 0.05, dep: 0.07, m: C })); }
  const D = []; for (let i = 0; i <= 22; i++) { const k = i / 22 * 1.34; D.push([2.24 * Math.cos(k), 6.58 + 2.0 * Math.sin(k)]); } b.lathe(0, 0, 0, D, 96, M.lead, K.lead);
  for (let i = 0; i < 24; i++) { const a = i / 24 * TAU; for (let j = 0; j < 14; j++) { const f = k => { const r = 2.255 * Math.cos(k); return [r * Math.sin(a), 6.58 + 2.015 * Math.sin(k), r * Math.cos(a)]; }; b.limb(f(j / 14 * 1.33), f((j + 1) / 14 * 1.33), 0.03, 0.03, M.lead, [0.15, 0.215, 0.265], 6, false); } }
  // lantern
  b.lathe(0, 8.46, 0, [[0.66, 0], [0.7, 0.05], [0.7, 0.12], [0.56, 0.16], [0.56, 0.24], [0.36, 0.25]], 40, C, P); b.lathe(0, 8.7, 0, [[0.36, 0], [0.36, 0.74]], 32, M.glow, [1.0, 0.56, 0.2]);
  for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * TAU; b.at(0.42 * Math.sin(a), 8.7, 0.42 * Math.cos(a), a, q => { q.box(0, 0, 0, 0.17, 0.74, 0.12, C, P); q.limb([0, 0, 0.09], [0, 0.7, 0.09], 0.035, 0.03, C, P, 8, false); }); }
  b.lathe(0, 9.42, 0, [[0.36, 0], [0.56, 0.03], [0.6, 0.1], [0.44, 0.13]], 40, C, P); b.lathe(0, 9.54, 0, [[0.46, 0], [0.44, 0.13], [0.34, 0.28], [0.18, 0.4], [0.08, 0.46], [0.05, 0.62], [0.001, 0.7]], 32, M.lead, K.lead); b.blob(0, 10.27, 0, 0.075, 0.075, 0.075, M.gold, K.gold, 1, 14); b.limb([0, 10.3, 0], [0, 10.58, 0], 0.016, 0.008, M.gold, K.gold, 6);
}
// college range: front face at z = 0 looking +z, body behind it, centred on x
function range(b, len, dep, h, { c = K.stone, roofC = K.slate, bays = Math.round(len / 0.78), seed = 1, door = true, back = true } = {}) {
  const r = rng(seed * 7919), P = K.pale; b.box(0, 0, -dep / 2, len, h, dep, M.ashlar, c); b.box(0, 0, -dep / 2, len + 0.12, 0.16, dep + 0.12, M.ashlar, c);
  const face = (z, ry) => b.at(0, 0, z, ry, q => {
    for (const y of [h * 0.5, h - 0.04]) q.box(0, y, 0.02, len + 0.06, 0.05, 0.07, M.cloth, P); cren(q, -len / 2, len / 2, h + 0.1, -0.02); q.box(0, h, -0.02, len, 0.1, 0.09, M.ashlar, c);
    for (let i = 0; i < bays; i++) { const x = (i + 0.5 - bays / 2) * len / bays, mid = door && i === bays >> 1; if (mid) win(q, x, 0.16, 0.03, 0.36, h * 0.36, 'gothic', { door: true, fr: 0.07, dep: 0.08 }); else for (const s of [-1, 1]) win(q, x + s * 0.12, h * 0.17, 0, 0.17, h * 0.25, 'gothic', { fr: 0.03 }); for (const s of [-1, 1]) win(q, x + s * 0.12, h * 0.6, 0, 0.17, h * 0.27, 'gothic', { fr: 0.03 }); if (i) { const bx = (i - bays / 2) * len / bays; q.box(bx, 0, 0.07, 0.13, h * 0.5, 0.18, M.ashlar, c); q.box(bx, h * 0.5, 0.05, 0.11, h * 0.34, 0.12, M.ashlar, P); } }
  });
  face(0, 0); if (back) face(-dep, PI);
  b.roof(0, h, -dep / 2, len - 0.12, dep - 0.34, dep * 0.42, { over: 0.02, c: roofC, wc: c });
  for (let i = 0; i < Math.round(len / 2.3); i++) { const x = (i + 0.3 + 0.4 * r()) * 2.3 - len / 2; if (x > len / 2 - 0.3) break; b.box(x, h + dep * 0.2, -dep / 2 - 0.2, 0.3, dep * 0.42, 0.2, M.ashlar, P); for (const s of [-0.07, 0.07]) b.lathe(x + s, h + dep * 0.62, -dep / 2 - 0.2, [[0.04, 0], [0.05, 0.14]], 8, M.cloth, K.tile); }
  for (const x of [-len / 2, len / 2]) for (const z of [0, -dep]) { b.lathe(x, 0, z, [[0.24, 0], [0.22, h * 0.5], [0.2, h + 0.32], [0.25, h + 0.36], [0.25, h + 0.44]], 8, M.ashlar, P, { flat: true, a0: PI / 8 }); b.lathe(x, h + 0.44, z, [[0.2, 0], [0.015, 0.55]], 8, M.lead, K.lead, { flat: true, a0: PI / 8 }); }
}
function gothicSpire(b) { // square tower, clustered pinnacles, tall octagonal spire
  const S = K.stone, P = K.pale; b.box(0, 0, 0, 2.1, 6.1, 2.1, M.ashlar, S);
  for (let k = 0; k < 4; k++) b.at(0, 0, 0, k * PI / 2, q => { q.at(0, 0, 1.05, 0, f => { for (const y of [2.2, 3.9, 5.9]) f.box(0, y, 0.02, 2.2, 0.08, 0.1, M.cloth, P); for (const x of [-0.36, 0.36]) win(f, x, 4.2, 0, 0.42, 1.45, 'gothic', { fr: 0.07, dep: 0.08 }); win(f, 0, 2.5, 0, 0.5, 1.1, 'gothic', { fr: 0.07 }); cren(f, -0.8, 0.8, 6.1, -0.05, { h: 0.2 }); }); q.box(1.05, 0, 1.05, 0.44, 4.1, 0.44, M.ashlar, S); q.box(1.02, 4.1, 1.02, 0.34, 2.1, 0.34, M.ashlar, P); pinn(q, 1.02, 6.2, 1.02, 1.75); pinn(q, 0.62, 6.2, 0.98, 1.05); pinn(q, 0.98, 6.2, 0.62, 1.05); q.at(0, 6.2, 0.78, 0, f => { f.box(0, 0, -0.1, 0.5, 0.9, 0.4, M.ashlar, P); win(f, 0, 0.12, 0.1, 0.26, 0.7, 'gothic', { fr: 0.04 }); f.lathe(0, 0.9, -0.1, [[0.34, 0], [0.01, 0.75]], 4, M.cloth, P, { flat: true, a0: PI / 4 }); }); });
  b.lathe(0, 6.1, 0, [[0.98, 0], [0.03, 7.2]], 8, M.ashlar, P, { flat: true, a0: PI / 8 });
  for (let i = 0; i < 8; i++) for (let j = 1; j < 24; j++) { const y = j / 24, a = (i + 0.5) / 8 * TAU, r = lerp(0.98, 0.03, y) + 0.015; b.blob(r * Math.sin(a), 6.1 + 7.2 * y, r * Math.cos(a), 0.045, 0.055, 0.045, M.cloth, P, 1, 6); }
  b.blob(0, 13.38, 0, 0.07, 0.07, 0.07, M.gold, K.gold, 1, 10); b.limb([0, 13.4, 0], [0, 13.8, 0], 0.018, 0.01, M.gold, K.gold, 6);
}
function gatehouse(b) { // broad gate, two turrets, an octagonal bell stage and an ogee cap
  const S = K.warm, P = K.pale, oct = { flat: true, a0: PI / 8 }; b.box(0, 0, 0, 2.5, 4.2, 1.9, M.ashlar, S);
  for (const s of [1, -1]) b.at(0, 0, s * 0.95, s > 0 ? 0 : PI, f => { win(f, 0, 0.05, 0, 0.95, 1.6, 'gothic', { fr: 0.13, dep: 0.12, door: true }); win(f, 0, 2.25, 0, 0.7, 1.45, 'gothic', { fr: 0.09, dep: 0.08 }); f.box(0, 1.95, 0.02, 2.5, 0.08, 0.1, M.cloth, P); f.box(0, 4.1, 0.02, 2.6, 0.1, 0.12, M.cloth, P); cren(f, -0.8, 0.8, 4.2, -0.03, { h: 0.18 }); });
  for (const x of [-1.25, 1.25]) for (const z of [-0.95, 0.95]) { b.lathe(x, 0, z, [[0.42, 0], [0.4, 2], [0.38, 4.7], [0.46, 4.78], [0.46, 4.9]], 8, M.ashlar, P, oct); b.lathe(x, 4.9, z, [[0.38, 0], [0.4, 0.16], [0.3, 0.36], [0.14, 0.52], [0.07, 0.72], [0.01, 1.0]], 16, M.lead, K.lead); b.blob(x, 5.92, z, 0.05, 0.05, 0.05, M.gold, K.gold, 1, 8); }
  b.lathe(0, 4.2, 0, [[1.02, 0], [1.02, 0.5], [0.92, 0.55], [0.92, 2.3], [1.04, 2.38], [1.04, 2.5]], 8, M.ashlar, S, oct);
  for (let i = 0; i < 8; i++) { const a = i / 8 * TAU, e = a + PI / 8; b.at(0.85 * Math.sin(a), 4.85, 0.85 * Math.cos(a), a, f => win(f, 0, 0, 0, 0.36, 1.45, 'gothic', { fr: 0.05, dep: 0.06 })); pinn(b, 1.02 * Math.sin(e), 6.2, 1.02 * Math.cos(e), 0.95); }
  b.lathe(0, 6.7, 0, [[1.0, 0], [1.03, 0.25], [0.95, 0.6], [0.74, 0.95], [0.48, 1.2], [0.32, 1.42], [0.26, 1.6]], 40, M.lead, K.lead); b.lathe(0, 8.3, 0, [[0.3, 0], [0.3, 0.06], [0.2, 0.08], [0.2, 0.5], [0.3, 0.55], [0.22, 0.72], [0.08, 0.9], [0.01, 1.3]], 16, M.lead, K.lead); b.blob(0, 9.66, 0, 0.07, 0.07, 0.07, M.gold, K.gold, 1, 10);
}
function tree(b, x, z, s, seed, { c = [0.075, 0.15, 0.022], n = 1100, tall = 1, y = 0 } = {}) {
  const r = rng(seed), H0 = 0.95 * s * tall, lobes = []; b.limb([x, y - 0.05, z], [x + 0.05 * s, y + H0, z], 0.1 * s, 0.06 * s, M.wood, K.wood, 9, false);
  for (let i = 0; i < 9; i++) { const a = i * 2.4 + r(), q = i ? 0.42 * s * (0.6 + 0.5 * r()) : 0; lobes.push([x + q * Math.sin(a), y + H0 + s * (0.25 + (i ? 0.75 * r() : 0.75)) * tall, z + q * Math.cos(a), s * (0.36 + 0.16 * r())]); }
  const cy = y + H0 + 0.55 * s * tall; for (const l of lobes) { b.limb([x + 0.04 * s, y + H0 * 0.8, z], [l[0], l[1], l[2]], 0.04 * s, 0.015 * s, M.wood, K.wood, 5, false); b.blob(l[0], l[1], l[2], l[3] * 0.82, l[3] * 0.8, l[3] * 0.82, M.leaf, c.map(v => v * 0.45), 1, n < 200 ? 7 : 12, 0.3); }
  for (let i = 0; i < n; i++) {
    const l = lobes[Math.floor(r() * lobes.length)], u = r() * 2 - 1, a = r() * TAU, k = Math.sqrt(1 - u * u), d = [k * Math.sin(a), u, k * Math.cos(a)], q = l[3] * (0.82 + 0.26 * r()), p = [l[0] + d[0] * q, l[1] + d[1] * q, l[2] + d[2] * q], g = [p[0] - x, (p[1] - cy) * 0.8, p[2] - z], gl = Math.hypot(...g) || 1, nn = d.map((v, j) => v * 0.55 + g[j] / gl * 0.6);
    const ax = V3(r() - 0.5, r() - 0.6, r() - 0.5).normalize(), bx = V3(...d).cross(ax).normalize(), z0 = 0.075 * Math.pow(s, 0.6) * (0.7 + 0.7 * r()), sh = 0.7 + 0.6 * r(), cc = [c[0] * sh * (0.9 + 0.5 * r()), c[1] * sh, c[2] * sh];
    const A = [p[0] - ax.x * z0, p[1] - ax.y * z0, p[2] - ax.z * z0], B = [p[0] + bx.x * z0 * 0.6, p[1] + bx.y * z0 * 0.6, p[2] + bx.z * z0 * 0.6], C = [p[0] + ax.x * z0, p[1] + ax.y * z0, p[2] + ax.z * z0], D = [p[0] - bx.x * z0 * 0.6, p[1] - bx.y * z0 * 0.6, p[2] - bx.z * z0 * 0.6];
    for (const q3 of [[A, B, C], [A, C, D], [A, C, B], [A, D, C]]) for (const v of q3) b.vert(v, nn, i, 0, M.leaf, cc);
  }
}
function bikeFrame(b, c) { // side view in the yz plane, front towards +z, wheel radius 0.17, wheels at z = -0.25 and 0.25
  const L = (a, d, r = 0.011, col = c) => b.limb([0, ...a], [0, ...d], r, r, M.cloth, col, 6, false); const hub = [0.17, -0.25], hf = [0.17, 0.25], bb = [0.16, -0.03], seat = [0.38, -0.1], head = [0.4, 0.17];
  L(hub, bb); L(hub, seat); L(bb, seat); L(bb, head); L(seat, head); L(head, hf); L(seat, [0.43, -0.115]); L(head, [0.47, 0.155]); b.blob(0, 0.445, -0.12, 0.032, 0.018, 0.065, M.cloth, K.iron, 1, 10); b.limb([-0.1, 0.475, 0.13], [0.1, 0.475, 0.13], 0.01, 0.01, M.cloth, K.iron, 6);
  b.box(0, 0.4, 0.27, 0.15, 0.1, 0.12, M.wood, K.oak);
}
const bikeWheel = (b, z) => { b.ring(0, 0.17, z, 0.165, 0.012, M.cloth, K.iron, 26, 6); for (let i = 0; i < 6; i++) { const a = i / 6 * PI; b.limb([0, 0.17 + 0.16 * Math.cos(a), z + 0.16 * Math.sin(a)], [0, 0.17 - 0.16 * Math.cos(a), z - 0.16 * Math.sin(a)], 0.003, 0.003, M.cloth, [0.4, 0.4, 0.42], 4, false); } };
const lamp = (b, x, z) => { b.lathe(x, 0, z, [[0.07, 0], [0.05, 0.12], [0.025, 0.18], [0.02, 1.15], [0.04, 1.18]], 10, M.cloth, K.iron); b.lathe(x, 1.18, z, [[0.045, 0], [0.085, 0.2]], 6, M.glow, [1.0, 0.6, 0.24], { flat: true }); b.lathe(x, 1.38, z, [[0.11, 0], [0.05, 0.09], [0.001, 0.15]], 6, M.cloth, K.iron, { flat: true }); };

function buildToday() {
  const b = new Build(), r = rng(9); winSeed = rng(77);
  { const g = 150, q = 40; b.aoOn = false; for (let i = 0; i < q; i++) for (let j = 0; j < q; j++) { const X = k => (k / q - 0.5) * g, Z = k => 40 - k / q * g; b.quad([X(i), 0, Z(j)], [X(i + 1), 0, Z(j)], [X(i + 1), 0, Z(j + 1)], [X(i), 0, Z(j + 1)], M.square, [1, 1, 1]); } b.aoOn = true; }
  rotunda(b);
  // railing round the lawn
  for (let i = 0; i < 180; i++) { const a = i / 180 * TAU; if (Math.abs(((a / (PI / 2) + 0.5) % 1) - 0.5) < 0.09) continue; b.limb([5.0 * Math.sin(a), 0, 5.0 * Math.cos(a)], [5.0 * Math.sin(a), 0.3, 5.0 * Math.cos(a)], 0.009, 0.006, M.cloth, K.iron, 4, false); const e = (i + 1) / 180 * TAU; if (Math.abs(((e / (PI / 2) + 0.5) % 1) - 0.5) >= 0.09) b.limb([5.0 * Math.sin(a), 0.25, 5.0 * Math.cos(a)], [5.0 * Math.sin(e), 0.25, 5.0 * Math.cos(e)], 0.009, 0.009, M.cloth, K.iron, 4, false); }
  // the square: ranges either side and behind
  b.at(-8.9, 0, 0.4, PI / 2, q => range(q, 13, 2.2, 2.5, { seed: 2 })); b.at(8.9, 0, 0.4, -PI / 2, q => range(q, 13, 2.2, 2.6, { seed: 3, c: K.warm }));
  for (const z of [-1.4, 1.4]) b.at(10.0, 0, z, -PI / 2, q => { q.box(0, 0, 0, 1.1, 5.2, 1.1, M.ashlar, K.stone); for (let k = 0; k < 4; k++) q.at(0, 0, 0, k * PI / 2, f => { win(f, 0, 3.4, 0.55, 0.4, 1.3, 'gothic', { fr: 0.05 }); pinn(f, 0.5, 5.2, 0.5, 1.3); f.box(0, 5.1, 0.55, 1.2, 0.1, 0.1, M.cloth, K.pale); }); });
  b.at(0, 0, -9.2, 0, q => range(q, 12.5, 2.3, 2.7, { seed: 4 })); b.at(-5.2, 0, -10.8, 0.05, gothicSpire, 0.86); b.at(5.4, 0, -11.2, -0.1, gatehouse);
  b.at(-9.5, 0, -13.5, 0, q => range(q, 6, 2.4, 2.4, { seed: 5, c: K.warm })); b.at(10.5, 0, -14, 0, q => range(q, 7, 2.4, 2.5, { seed: 6 }));
  // front quad: a range each side, two lawns, a central path
  b.at(-6.3, 0, 17.0, PI / 2, q => range(q, 11, 2.2, 2.2, { seed: 7, c: K.warm })); b.at(6.3, 0, 17.0, -PI / 2, q => range(q, 11, 2.2, 2.2, { seed: 8 }));
  // town behind, dissolving into haze
  const roofs = [K.slate, K.tile, [0.15, 0.1, 0.08]];
  for (let i = 0; i < 150; i++) { const z = -15.5 - 46 * Math.pow(r(), 1.3), x = (r() - 0.5) * (22 - z * 0.75), w = 1.4 + 2.2 * r(), d = 1.3 + 0.8 * r(), h = 1.1 + 1.5 * r(), c = r() < 0.7 ? K.stone : K.warm; b.at(x, 0, z, (r() < 0.5 ? 0 : PI / 2) + (r() - 0.5) * 0.3, q => { q.box(0, 0, 0, w, h, d, M.ashlar, c); q.roof(0, h, 0, w, d, d * 0.55, { c: roofs[Math.floor(r() * 3)], wc: c }); const n = Math.max(2, Math.round(w / 0.5)); for (const s of [1, -1]) for (let k = 0; k < n; k++) for (const y of [0.3, 0.62]) { const X = (k + 0.5 - n / 2) * w / n, zz = s * (d / 2 + 0.01), o = [[X - 0.07 * s, y * h, zz], [X + 0.07 * s, y * h, zz], [X + 0.07 * s, y * h + 0.24, zz], [X - 0.07 * s, y * h + 0.24, zz]]; q.quad(...o, M.glass, [r(), 0.14, 0.24], [[-0.07, 0], [0.07, 0], [0.07, 0.24], [-0.07, 0.24]]); } q.box(w * 0.3, h + d * 0.2, 0.1, 0.22, d * 0.5, 0.2, M.ashlar, c); }); }
  for (const [x, z, w, h, sp] of [[-1.6, -21, 1.3, 5.2, 4.5], [10, -24, 1.5, 5.6, 0], [-12, -25, 1.4, 5, 5.2], [3.2, -33, 1.6, 6.5, 6], [-7.5, -38, 1.7, 7.5, 0], [16, -40, 1.6, 6, 6]]) b.at(x, 0, z, 0.1, q => { q.box(0, 0, 0, w, h, w, M.ashlar, K.stone); for (let k = 0; k < 4; k++) q.at(0, 0, 0, k * PI / 2, f => { win(f, 0, h * 0.68, w / 2, w * 0.3, h * 0.24, 'gothic', { fr: 0.05 }); pinn(f, w / 2, h, w / 2, 1.4); cren(f, -w / 2, w / 2, h, w / 2 - 0.05); }); if (sp) q.lathe(0, h, 0, [[w * 0.46, 0], [0.02, sp]], 8, M.ashlar, K.pale, { flat: true, a0: PI / 8 }); });
  for (let i = 0; i < 90; i++) { const z = -16 - 60 * r(); tree(b, (r() - 0.5) * (20 - z * 0.9), z, 1 + 1.3 * r(), 100 + i, { n: 130, c: [0.075 + 0.05 * r(), 0.13, 0.024] }); }
  // trees, lamps, benches and bicycles near the camera
  for (const [x, z, s, k] of [[-4.6, 13.0, 1.15, 1], [4.7, 13.4, 1.05, 2], [-7.2, 9.0, 1.7, 3], [7.4, 9.2, 1.55, 4], [-4.9, 20.6, 1.1, 5], [4.9, 21.2, 1.2, 6], [-6.6, -6.7, 1.7, 7], [6.7, -6.4, 1.6, 8]]) tree(b, x, z, s, k, { n: 2600, c: k % 3 === 1 ? [0.16, 0.15, 0.02] : [0.08, 0.155, 0.022] });
  for (const [x, z] of [[-1.55, 11.6], [1.55, 11.6], [-1.55, 16.5], [1.55, 16.5], [-6.0, 5.2], [6.0, 5.2], [-6.4, -2.5], [6.4, -2.5]]) lamp(b, x, z);
  for (const [x, z, a] of [[-2.0, 13.6, PI / 2], [2.0, 14.4, -PI / 2], [-6.9, 3.2, PI / 2]]) b.at(x, 0, z, a, q => { for (let i = 0; i < 3; i++) { q.box(0, 0.2, -0.09 + i * 0.07, 0.8, 0.02, 0.055, M.wood, K.oak); q.box(0, 0.28 + i * 0.075, -0.13, 0.8, 0.055, 0.02, M.wood, K.oak); } for (const s of [-0.34, 0.34]) { q.box(s, 0, 0.04, 0.03, 0.2, 0.03, M.wood, K.wood); q.box(s, 0, -0.13, 0.03, 0.48, 0.03, M.wood, K.wood); } });
  const bc = [[0.5, 0.05, 0.04], [0.03, 0.18, 0.3], [0.05, 0.22, 0.12], [0.6, 0.35, 0.05], [0.3, 0.3, 0.32]];
  for (let i = 0; i < 9; i++) { const a = -0.62 + i * 0.075 + (i > 4 ? 0.62 : 0); b.at(5.22 * Math.sin(a), 0, 5.22 * Math.cos(a), a + PI / 2 - 0.35, q => { bikeFrame(q, bc[i % 5]); bikeWheel(q, -0.25); bikeWheel(q, 0.25); }); }
  return b;
}

// ---------- 1096 ----------
const street = z => 1.9 + 1.1 * Math.sin(z * 0.17 + 0.4) - 2.3 * smooth(-8, -22, z), riverZ = x => -15.2 + 0.24 * x + 0.9 * Math.sin(x * 0.33 + 1);
const brookZ = x => 6.0 + 0.16 * x + 0.45 * Math.sin(x * 0.7 + 0.6);
const oldY = (x, z) => { const rv = Math.abs(z - riverZ(x)), m = Math.hypot(x + 3.4, z + 27); let y = 0.16 * (fb2(x * 0.35 + 30, z * 0.35 + 50) - 0.5) * smooth(1.6, 4, Math.hypot(x, z * 0.8)); y -= 0.55 * (1 - smooth(1.3, 2.8, rv)) + 0.42 * (1 - smooth(0.55, 1.5, Math.abs(z - brookZ(x)))); y += 4.1 * (1 - smooth(2.1, 6.4, m)); y += 7 * smooth(45, 95, -z) * fb2(x * 0.045 + 9, z * 0.05 + 70); return y; };
function house(b, w, d, h, seed) { // timber frame, daub panels, deep thatch
  const r = rng(seed), rh = d * (0.72 + 0.12 * r()), T = K.wood; b.box(0, -0.2, 0, w + 0.06, 0.28, d + 0.06, M.rubble, K.rubble); b.box(0, 0.05, 0, w, h, d, M.daub, K.daub.map(v => v * (0.85 + 0.25 * r())));
  for (const s of [1, -1]) { for (let i = 0; i <= 4; i++) b.box((i / 4 - 0.5) * w, 0.05, s * d / 2, 0.07, h, 0.05, M.wood, T); for (const y of [0.08, h * 0.52, h - 0.04]) b.box(0, y, s * d / 2, w, 0.06, 0.05, M.wood, T); for (const k of [-1, 1]) b.limb([k * w * 0.49, 0.1, s * (d / 2 + 0.012)], [k * w * 0.27, h * 0.53, s * (d / 2 + 0.012)], 0.026, 0.026, M.wood, T, 5, false); }
  for (const s of [1, -1]) { for (const k of [-0.5, 0, 0.5]) b.box(s * w / 2, 0.05, k * d, 0.05, k ? h : h + rh * 0.85, 0.07, M.wood, T); b.box(s * w / 2, h - 0.02, 0, 0.05, 0.07, d, M.wood, T); }
  b.at(0, 0, d / 2, 0, q => { q.box(w * 0.13, 0.06, 0.015, 0.36, h * 0.8, 0.05, M.wood, K.oak); q.box(-w * 0.25, h * 0.55, 0.012, 0.24, h * 0.26, 0.03, M.glow, [0.85, 0.36, 0.09]); q.box(-w * 0.25, h * 0.55, 0.03, 0.025, h * 0.26, 0.03, M.wood, T); });
  b.roof(0, h, 0, w, d, rh, { over: 0.24, th: 0.17, m: M.thatch, c: K.thatch.map(v => v * (0.75 + 0.4 * r())), wm: M.daub, wc: K.daub.map(v => v * 0.8), hip: seed % 2 ? 0 : 0.35 });
  b.limb([-w / 2 - 0.1, h + rh + 0.17, 0], [w / 2 + 0.1, h + rh + 0.17, 0], 0.075, 0.075, M.thatch, K.thatch.map(v => v * 0.7), 10);
}
const paling = (b, x, y, z, h, r) => { b.lathe(x, y - 0.25, z, [[r, 0], [r * 0.95, h + 0.12], [0.002, h + 0.34]], 7, M.wood, K.oak.map(v => v * (0.65 + 0.6 * h2(Math.round(x * 91), Math.round(z * 77)))), {}); };
function buildOld() {
  const b = new Build(), r = rng(5);
  { b.aoOn = false; const g = (u, v) => { const x = Math.sign(u) * Math.pow(Math.abs(u), 1.7) * 60, z = 20 - 125 * Math.pow(v, 1.5); return [x, oldY(x, z), z]; }, N = 150, nrm = p => { const e = 0.12; return [(oldY(p[0] - e, p[2]) - oldY(p[0] + e, p[2])) / (2 * e), 1, (oldY(p[0], p[2] - e) - oldY(p[0], p[2] + e)) / (2 * e)]; }, P = []; for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const p = g(i / N * 2 - 1, j / N); P.push([p, nrm(p)]); } const V = (j, i) => { const [p, n] = P[j * (N + 1) + i]; b.vert(p, n, p[0], p[2], M.mud, [1, 1, 1]); }; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { V(j, i); V(j, i + 1); V(j + 1, i + 1); V(j, i); V(j + 1, i + 1); V(j + 1, i); }
    for (let i = 0; i < 60; i++) { const X = k => -30 + k, q = (k, s) => [X(k), -0.27, riverZ(X(k)) + s * 2.7]; b.quad(q(i, 1), q(i + 1, 1), q(i + 1, -1), q(i, -1), M.water, [0.05, 0.08, 0.08]); const h = (k, s) => [X(k), -0.2, brookZ(X(k)) + s * 1.6]; b.quad(h(i, 1), h(i + 1, 1), h(i + 1, -1), h(i, -1), M.water, [0.05, 0.08, 0.08]); } b.aoOn = true; }
  // open-sided teaching hall at the origin
  const T = K.oak; for (const x of [-1.42, 0, 1.42]) for (const z of [-1.25, 1.25]) { if (x === 0) continue; b.box(x, -0.1, z, 0.12, 1.86, 0.12, M.wood, T); if (x) b.limb([x, 1.3, z], [x * 0.7, 1.72, z], 0.035, 0.035, M.wood, T, 6, false); }
  for (const z of [-1.25, 1.25]) b.box(0, 1.70, z, 3.1, 0.13, 0.13, M.wood, T); b.aoOn = false;
  for (const x of [-1.42, 0, 1.42]) { b.box(x, 1.72, 0, 0.1, 0.11, 2.6, M.wood, T); for (const s of [1, -1]) b.limb([x, 1.80, s * 1.25], [x, 2.50, 0], 0.045, 0.04, M.wood, T, 6, false); }
  b.roof(0, 1.80, 0, 3.0, 2.6, 0.76, { over: 0.2, th: 0.17, m: M.thatch, c: K.thatch.map(v => v * 1.08), wm: M.daub, wc: K.daub.map(v => v * 0.6), hip: 0.55 }); b.limb([-1.12, 2.74, 0], [1.12, 2.74, 0], 0.085, 0.085, M.thatch, K.thatch.map(v => v * 0.7), 12); b.aoOn = true;
  for (let i = 0; i < 26; i++) { const x = -1.36 + i / 25 * 2.72; b.limb([x, -0.05, -1.25 + 0.02 * (i % 2 ? 1 : -1)], [x, 0.62, -1.25 + 0.02 * (i % 2 ? -1 : 1)], 0.014, 0.012, M.wood, T, 5, false); } for (let j = 0; j < 12; j++) b.limb([-1.4, 0.04 + j * 0.05, -1.25 + (j % 2 ? 0.02 : -0.02)], [1.4, 0.05 + j * 0.05, -1.25 + (j % 2 ? 0.02 : -0.02)], 0.021, 0.021, M.wood, j % 3 ? T : K.wood, 5, false);
  b.box(0, 0, -0.72, 0.9, 0.1, 0.62, M.wood, T); for (let i = 1; i < 6; i++) b.box(-0.45 + i * 0.15, 0.099, -0.72, 0.008, 0.004, 0.62, M.wood, K.iron);
  for (const s of [-1, 1]) { b.at(s * 0.88, 0, 0.12, s * 0.12, q => { q.box(0, 0.2, 0, 0.24, 0.045, 1.55, M.wood, T); for (const z of [-0.6, 0.6]) q.box(0, 0, z, 0.2, 0.2, 0.05, M.wood, K.wood); }); }
  for (let i = 0; i < 260; i++) { const x = (r() - 0.5) * 2.9, z = (r() - 0.5) * 2.7, a = r() * PI, l = 0.05 + 0.07 * r(); b.limb([x - l * Math.cos(a), 0.012, z - l * Math.sin(a)], [x + l * Math.cos(a), 0.02 + 0.015 * r(), z + l * Math.sin(a)], 0.004, 0.003, M.cloth, [0.42, 0.29, 0.11], 3, false); }
  // hearth: a ring of stones, embers, logs
  for (let i = 0; i < 11; i++) { const a = i / 11 * TAU; b.blob(0.21 * Math.sin(a), 0.03, 0.32 + 0.21 * Math.cos(a), 0.062, 0.05, 0.055, M.rubble, K.rubble, 1, 10, 0.3); } for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + 0.3; b.limb([0.15 * Math.sin(a), 0.03, 0.32 + 0.15 * Math.cos(a)], [-0.02 * Math.sin(a), 0.15, 0.32 - 0.02 * Math.cos(a)], 0.022, 0.018, M.wood, K.wood, 6); } b.blob(0, 0.02, 0.32, 0.13, 0.04, 0.13, M.glow, [1.6, 0.42, 0.06], 1, 12);
  for (const x of [-0.95, 0.95]) { b.limb([x, 1.72, 0.75], [x, 1.42, 0.75], 0.006, 0.006, M.cloth, K.iron, 4, false); b.lathe(x, 1.26, 0.75, [[0.05, 0], [0.055, 0.14]], 8, M.glow, [1.3, 0.62, 0.2]); b.lathe(x, 1.4, 0.75, [[0.075, 0], [0.01, 0.06]], 8, M.cloth, K.iron); b.lathe(x, 1.23, 0.75, [[0.07, 0], [0.07, 0.03], [0.001, 0.032]], 8, M.cloth, K.iron); }
  // houses along the street, turned to face it
  let k = 3; for (const [x, z, w, d, h, a] of [[-3.5, 3.6, 2.2, 1.5, 1.05, 0.95], [5.1, 2.7, 2.2, 1.6, 1.1, -0.9], [-3.6, -2.5, 2.3, 1.5, 1.15, 0.5], [5.2, -2.0, 2.4, 1.6, 1.1, -0.7], [-0.7, -4.9, 2.1, 1.5, 1.1, 0.25], [-4.5, -7.0, 2.3, 1.6, 1.1, 0.45], [4.9, -6.4, 2.0, 1.5, 1.0, -0.6], [-1.6, -9.1, 2.2, 1.5, 1.05, 0.35], [-6.8, -10.8, 2.2, 1.5, 1.05, 0.2], [2.9, -11.2, 1.9, 1.4, 1.0, -0.35], [7.9, -5.5, 2.2, 1.6, 1.1, -0.3], [8.8, -11.5, 2.2, 1.6, 1.1, -0.3], [-8.2, -5.0, 2.2, 1.6, 1.1, 0.4], [5.4, -20.5, 2.1, 1.5, 1.05, -0.2], [8.6, -23, 2.2, 1.5, 1.05, 0.1], [2.9, -31, 2.2, 1.5, 1.05, 0.1], [-9.5, -21, 2.2, 1.5, 1.05, 0.3]]) b.at(x, oldY(x, z), z, a, q => house(q, w, d, h, ++k));
  // St Michael's: rubble tower, small twin round-headed openings, low cap
  b.at(5.6, oldY(5.6, -10.6), -10.6, -0.32, q => { const S = K.rubble; q.box(0, -0.2, 0, 2.05, 5.6, 2.05, M.rubble, S); for (let f = 0; f < 4; f++) q.at(0, 0, 0, f * PI / 2, g => { for (const y of [3.0, 4.35]) for (const s of [-0.15, 0.15]) win(g, s, y, 1.025, 0.19, 0.52, 'round', { fr: 0.05, dep: 0.03, c: K.rubble.map(v => v * 1.25), m: M.cloth, lit: 9 }); for (const y of [3.0, 4.35]) g.lathe(0, y, 1.07, [[0.035, 0], [0.05, 0.16], [0.035, 0.36]], 8, M.cloth, K.rubble.map(v => v * 1.4)); for (let i = 0; i < 14; i++) g.box(1.0, i * 0.38, 1.0, i % 2 ? 0.2 : 0.32, 0.2, i % 2 ? 0.32 : 0.2, M.cloth, S.map(v => v * (1.05 + 0.2 * r()))); }); q.lathe(0, 5.4, 0, [[1.62, 0], [0.02, 0.85]], 4, M.wood, K.wood, { flat: true, a0: PI / 4 }); });
  // the castle: mound with palisade and timber tower; St George's Tower, square, tapering, almost blind
  const cx = -3.4, cz = -27, top = oldY(cx, cz); for (let i = 0; i < 74; i++) { const a = i / 74 * TAU, x = cx + 2.15 * Math.sin(a), z = cz + 2.15 * Math.cos(a); paling(b, x, oldY(x, z), z, 0.85 + 0.06 * r(), 0.1); }
  b.at(cx, top, cz, 0.35, q => { q.box(0, -0.1, 0, 1.5, 1.9, 1.5, M.wood, K.oak); q.box(0, 1.8, 0, 1.85, 0.62, 1.85, M.wood, K.wood); for (let f = 0; f < 4; f++) q.at(0, 0, 0, f * PI / 2, g => { for (const x of [-0.72, 0, 0.72]) g.box(x, -0.1, 0.76, 0.1, 1.9, 0.06, M.wood, K.wood); g.box(0, 2.0, 0.93, 0.5, 0.14, 0.02, M.cloth, K.iron); }); q.lathe(0, 2.42, 0, [[1.5, 0], [0.02, 1.05]], 4, M.thatch, K.thatch.map(v => v * 0.75), { flat: true, a0: PI / 4 }); });
  for (let i = 0; i < 96; i++) { const a = -1.9 + i / 95 * 3.9, x = 0.2 + 7.6 * Math.sin(a), z = -26 + 6.6 * Math.cos(a); if (Math.abs(x - street(z)) < 0.55 || Math.hypot(x - 2.1, z + 21.3) < 1.3) continue; paling(b, x, oldY(x, z), z, 1.0 + 0.07 * r(), 0.115); }
  b.at(2.3, oldY(2.3, -21.6), -21.6, 0.2, q => { q.M.scale(V3(0.92, 0.86, 0.92)); q.lathe(0, -0.3, 0, [[1.86, 0], [1.72, 2.4], [1.7, 2.45], [1.5, 6.6]], 4, M.rubble, K.rubble.map(v => v * 1.08), { flat: true, a0: PI / 4 }); for (let f = 0; f < 4; f++) q.at(0, 0, 0, f * PI / 2, g => { g.box(0, 6.2, 1.04, 2.1, 0.34, 0.12, M.rubble, K.rubble); g.box(0, 4.6, 1.115, 0.09, 0.5, 0.03, M.cloth, K.iron); g.box(0, 2.9, 1.2, 0.08, 0.42, 0.03, M.cloth, K.iron); }); });
  // bridge, fences, barrels, wood stacks, a cart
  { const z = -15.0, x = street(z); b.at(x, 0, z, -0.12, q => { for (let i = 0; i < 26; i++) q.box(0, 0.1 + 0.14 * Math.sin(i / 25 * PI), -2.0 + i * 0.16, 1.15, 0.05, 0.14, M.wood, K.oak); for (const s of [-0.55, 0.55]) { for (let i = 0; i < 5; i++) q.box(s, -0.7, -1.8 + i * 0.9, 0.07, 1.25, 0.07, M.wood, K.wood); q.box(s, 0.48, 0, 0.05, 0.05, 3.9, M.wood, K.wood); } }); }
  const barrel = (x, z, s = 1) => b.at(x, oldY(x, z), z, 0, q => { q.lathe(0, 0, 0, [[0.11, 0], [0.145, 0.16], [0.11, 0.34], [0.1, 0.34], [0.1, 0.31], [0.001, 0.31]], 16, M.wood, K.oak); for (const y of [0.07, 0.26]) q.lathe(0, y, 0, [[0.134, 0], [0.138, 0.025]], 16, M.cloth, K.iron); }, s); barrel(1.78, 0.95); barrel(2.02, 0.68, 0.9); barrel(-2.2, 1.9);
  for (const [x0, z0, x1, z1] of [[-2.2, 2.3, -2.3, 4.0], [3.7, 3.4, 3.6, 5.2], [-2.0, -1.7, -2.4, -4.0], [3.7, -3.6, 3.2, -5.4]]) { const n = Math.round(Math.hypot(x1 - x0, z1 - z0) / 0.12); for (let i = 0; i <= n; i++) { const k2 = i / n, x = lerp(x0, x1, k2), z = lerp(z0, z1, k2), y = oldY(x, z); b.limb([x, y - 0.1, z], [x + 0.03 * (r() - 0.5), y + 0.42 + 0.1 * r(), z], 0.017, 0.012, M.wood, T, 5, false); } for (const y of [0.14, 0.28, 0.38]) b.limb([x0, oldY(x0, z0) + y, z0], [x1, oldY(x1, z1) + y, z1], 0.016, 0.016, M.wood, K.wood, 5, false); }
  for (let i = 0; i < 15; i++) { const row = i < 6 ? 0 : i < 11 ? 1 : 2, q = i - [0, 6, 11][row]; b.limb([-1.95, 0.07 + row * 0.115, -0.5 + q * 0.13 + row * 0.065], [-1.62, 0.07 + row * 0.115, -0.5 + q * 0.13 + row * 0.065], 0.06, 0.06, M.wood, K.oak, 8); }
  for (const [x, z, s, q] of [[-6.2, 0.6, 1.5, 21], [7.6, -0.2, 1.6, 22], [-3.0, -12.2, 1.4, 23], [8.2, -15, 1.7, 24], [-8.4, -14, 1.8, 25], [-6.2, 9.4, 1.5, 26], [0.6, -12.6, 1.1, 27]]) tree(b, x, z, s, q, { n: 1900, c: [0.10, 0.125, 0.03], y: oldY(x, z) });
  for (let i = 0; i < 80; i++) { const z = -34 - 60 * r(), x = (r() - 0.5) * (14 - z * 0.8); tree(b, x, z, 1.3 + 1.3 * r(), 300 + i, { n: 110, c: [0.07, 0.10, 0.03], y: oldY(x, z) }); }
  // reeds and stones by the brook, stepping stones where the street crosses it
  for (let i = 0; i < 420; i++) { const x = (r() - 0.5) * 13, s = r() < 0.5 ? 1 : -1, z = brookZ(x) + s * (0.62 + 0.5 * r()), y = oldY(x, z), h = 0.25 + 0.3 * r(), l = (r() - 0.5) * 0.16; if (Math.abs(x) < 1.3 || Math.abs(x - street(z)) < 0.8) continue; b.limb([x, y - 0.05, z], [x + l, y + h, z + 0.05 * s], 0.009, 0.004, M.leaf, [0.09, 0.125, 0.035], 4, false); if (r() < 0.25) b.limb([x + l, y + h, z + 0.05 * s], [x + l * 1.2, y + h + 0.08, z + 0.05 * s], 0.017, 0.015, M.cloth, K.wood, 6); }
  for (let i = 0; i < 6; i++) { const z = 5.0 + i * 0.42; b.blob(0.55 + 0.1 * (i % 2), -0.17, z + 0.1, 0.24, 0.1, 0.17, M.rubble, K.rubble, 0.8, 14, 0.3); } for (let i = 0; i < 40; i++) { const x = (r() - 0.5) * 12, z = brookZ(x) + (r() < 0.5 ? 1 : -1) * (0.75 + 0.4 * r()), q = 0.06 + 0.1 * r(); b.blob(x, oldY(x, z), z, q, q * 0.6, q * 0.8, M.rubble, K.rubble, 1, 10, 0.4); }
  // grass tufts off the street
  b.aoOn = false; for (let i = 0; i < 5200; i++) { const z = 13 - 27 * Math.pow(r(), 0.9), x = (r() - 0.5) * 17, off = Math.abs(x - street(z)); if (off < 1.0 + 0.4 * r() || Math.abs(z - riverZ(x)) < 1.7 || Math.abs(z - brookZ(x)) < 0.75 || (Math.abs(x) < 1.9 && z > -1.9 && z < 7.6)) continue; const y = oldY(x, z), h = 0.09 + 0.13 * r(), g = 0.7 + 0.7 * r(); for (let j = 0; j < 4; j++) { const a = r() * TAU, w = 0.014, q = 0.05 * r(), dx = Math.cos(a), dz = Math.sin(a), A = [x - dz * w + dx * q, y - 0.02, z + dx * w + dz * q], B = [x + dz * w + dx * q, y - 0.02, z - dx * w + dz * q], C = [x + dx * (q + h * 0.4), y + h, z + dz * (q + h * 0.4)], c = [0.10 * g, 0.135 * g, 0.03 * g]; for (const f of [[A, B, C], [A, C, B]]) for (const v of f) b.vert(v, [0, 1, 0.2], 0, 0, M.leaf, c); } }
  return b;
}

// ---------- shared surface shader ----------
function noiseTex() {
  const N = 256, d = new Uint8Array(N * N * 4), pn = (x, y, per, s) => { const i = Math.floor(x), j = Math.floor(y); let a = x - i, b = y - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); const g = (p, q) => h2(((p % per) + per) % per + s, ((q % per) + per) % per + s * 3); return lerp(lerp(g(i, j), g(i + 1, j), a), lerp(g(i, j + 1), g(i + 1, j + 1), a), b); };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) for (let c = 0; c < 4; c++) { let s = 0, a = 0.5, per = c === 3 ? 32 : 8; for (let o = 0; o < 4; o++) { s += a * pn(x / N * per, y / N * per, per, 1000 * c + 100 * o + 11); a *= 0.5; per *= 2; } d[(y * N + x) * 4 + c] = clamp((s / 0.9375 - 0.5) * 1.5 + 0.5) * 255; }
  const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
function aoTexture(b, cx, cz, S, N = 640) { // highest surface over each spot, seen from above; the shader turns it into soft contact shade
  const g = new Float32Array(N * N), P = b.p; for (let i = 0; i < b.m.length; i += 3) {
    if (!b.ao[i]) continue; const o = i * 3, X = k => (P[o + k * 3] - cx + S) / (2 * S) * N - 0.5, Z = k => (P[o + k * 3 + 2] - cz + S) / (2 * S) * N - 0.5, y = Math.max(P[o + 1], P[o + 4], P[o + 7]), x0 = X(0), x1 = X(1), x2 = X(2), z0 = Z(0), z1 = Z(1), z2 = Z(2), a = Math.max(0, Math.ceil(Math.min(x0, x1, x2) - 0.3)), e = Math.min(N - 1, Math.floor(Math.max(x0, x1, x2) + 0.3)), c = Math.max(0, Math.ceil(Math.min(z0, z1, z2) - 0.3)), f = Math.min(N - 1, Math.floor(Math.max(z0, z1, z2) + 0.3)); const D = (x1 - x0) * (z2 - z0) - (x2 - x0) * (z1 - z0); if (Math.abs(D) < 1e-6) continue;
    for (let q = c; q <= f; q++) for (let p = a; p <= e; p++) { const u = ((p - x0) * (z2 - z0) - (x2 - x0) * (q - z0)) / D, v = ((x1 - x0) * (q - z0) - (p - x0) * (z1 - z0)) / D; if (u < -0.02 || v < -0.02 || u + v > 1.02) continue; const yy = Math.min(y, P[o + 1] * (1 - u - v) + P[o + 4] * u + P[o + 7] * v); if (yy > g[q * N + p]) g[q * N + p] = yy; }
  }
  const h = new Uint16Array(N * N); for (let i = 0; i < h.length; i++) h[i] = THREE.DataUtils.toHalfFloat(g[i]); const t = new THREE.DataTexture(h, N, N, THREE.RedFormat, THREE.HalfFloatType); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
const SKY = /* glsl */`
uniform sampler2D uN; uniform vec3 uSun, uZen, uMid, uHor, uGlow; uniform float uT, uCloud, uSk;
vec3 skyBase(vec3 d){ float e = max(d.y, 0.) * uSk, a = max(dot(normalize(d * vec3(1., .6, 1.)), normalize(uSun * vec3(1., .6, 1.))), 0.);
  vec3 c = mix(uHor, uMid, smoothstep(.0, .13, e)); c = mix(c, uZen, smoothstep(.07, .32, e));
  return c + uGlow * (pow(a, 5.) * .35 + pow(a, 40.) * .5) * smoothstep(.55, .0, e); }
vec3 skyFull(vec3 d){ vec3 c = skyBase(d); float e = max(d.y, 0.); vec2 p = vec2(atan(d.x, -d.z) * .55, e * 1.9 + .02 * sin(d.x * 9.)); p.x += uT * .0016;
  float n = texture2D(uN, p * vec2(.9, 1.6)).r * .62 + texture2D(uN, p * vec2(2.3, 4.6) + .37).g * .38, m = smoothstep(.50, .78, n) * smoothstep(.0, .07, e) * uCloud;
  float s = texture2D(uN, p * vec2(.9, 1.6) + vec2(.02, -.03) * sign(uSun.x)).r; vec3 cc = mix(uMid * 1.25 + uHor * .16, uGlow * .75 + uHor * .5, clamp((n - s) * 2.2 + .42, 0., 1.) * smoothstep(.55, .05, e));
  return mix(c, cc, m * .75); }`;
const SOFT = /* glsl */`
  { vec3 sc = shadowCoord.xyz / shadowCoord.w; sc.z += shadowBias; if (sc.x < 0. || sc.x > 1. || sc.y < 0. || sc.y > 1. || sc.z > 1.) return 1.;
    vec2 q = sc.xy * shadowMapSize, b = floor(q), f = q - b, px = 1. / shadowMapSize; vec3 wx = vec3(.5 * (1. - f.x) * (1. - f.x), .5 + f.x - f.x * f.x, .5 * f.x * f.x), wy = vec3(.5 * (1. - f.y) * (1. - f.y), .5 + f.y - f.y * f.y, .5 * f.y * f.y); float s = 0.;
    for (int j = 0; j < 3; j++) for (int i = 0; i < 3; i++) s += wx[i] * wy[j] * step(sc.z, unpackRGBAToDepth(texture2D(shadowMap, (b + (vec2(i, j) - 1.) * shadowRadius + .5) * px)));
    return s; }
`;
const SHADOW = THREE.ShaderChunk.shadowmap_pars_fragment.replace(/(float getShadow\([^)]*\)\s*\{)/, '$1' + SOFT);
const HEAD = /* glsl */`
varying vec3 vWP, vWN; varying vec2 vUv2; varying float vM; uniform sampler2D uAO; uniform vec4 uAOr; uniform vec3 uFog; uniform float uLit, uGlowK;
vec3 gEmit; float gSpec, gGloss;
float hs(vec2 p){ p = fract(p * vec2(.1031, .1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
vec2 bricks(vec2 uv, float bl, float bh, float w, float px){ float r = floor(uv.y / bh), u = uv.x / bl + .5 * mod(r, 2.) + .2 * hs(vec2(r, 3.)); vec2 f = vec2(fract(u), fract(uv.y / bh)); float e = min(min(f.x, 1. - f.x) * bl, min(f.y, 1. - f.y) * bh), k = smoothstep(bh * .55, bh * .12, px); return vec2(mix(.5, hs(vec2(floor(u), r)), k), (1. - smoothstep(w, w + px + .004, e)) * mix(.25, 1., k)); }
vec3 cells(vec2 p){ vec2 i = floor(p), f = p - i; float a = 9., b = 9., id = 0.; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y), c = i + g; float h = hs(c + 7.); vec2 r = g + .18 + .64 * vec2(h, hs(c.yx + 19.)) - f; float d = dot(r, r); if (d < a) { b = a; a = d; id = h; } else b = min(b, d); } return vec3(sqrt(a), sqrt(b) - sqrt(a), id); }
float occ(vec3 p, vec3 n){ vec2 q = p.xz + n.xz * .10; float s = 0., w = 0.; for (int i = 0; i < 8; i++) { float a = float(i) * .7854 + .3, r = mod(float(i), 2.) < .5 ? .28 : .95; vec2 d = vec2(cos(a), sin(a)); float k = clamp(.35 + dot(d, n.xz) * 1.2, 0., 1.); vec2 u = (q + d * r - uAOr.xy) / uAOr.z * .5 + .5; float h = texture2D(uAO, u).r; s += k * clamp((h - p.y - .03) / r * .9, 0., 1.); w += k; } vec2 e = abs(p.xz - uAOr.xy) / uAOr.z; return 1. - .82 * s / max(w, .01) * smoothstep(1., .9, max(e.x, e.y)); }
`;
const ALBEDO = /* glsl */`
  { float m = floor(vM + .5); vec3 c = vColor; vec2 uv = vUv2; float px = max(length(dFdx(uv)), length(dFdy(uv))) ; gEmit = vec3(0.); gSpec = 0.; gGloss = 20.;
    vec4 a = texture2D(uN, uv * .11), f = texture2D(uN, uv * .83 + .3); float yy = vWP.y;
    if (m == 1. || m == 2.) { bool ru = m == 2.; vec2 k = ru ? bricks(uv, .62, .26, .014, px) : bricks(uv, .36, .15, .003, px); float st = texture2D(uN, vec2(uv.x * .55, uv.y * .07)).g;
      c *= mix(.86, 1.14, k.x) * mix(.80, 1.18, a.r) * mix(.86, 1.12, f.g); c = mix(c, c * vec3(1.12, .92, .72), smoothstep(.45, .8, a.g) * .6); c *= mix(1., .62, smoothstep(.52, .85, st) * .75); c *= 1. - (ru ? .46 : .34) * k.y; }
    else if (m == 3.) { float s = texture2D(uN, vec2(uv.x * .9, uv.y * .09)).r; c *= .72 + .75 * s; c = mix(c, vec3(.20,.30,.30), smoothstep(.55, .9, a.g) * .5); c *= mix(.8, 1., smoothstep(.0, .03, abs(fract(uv.y / .52) - .5) * .52 - px)); gSpec = .55; gGloss = 26.; }
    else if (m == 4.) { vec2 k = bricks(uv, .13, .095, .004, px); c *= mix(.6, 1.45, k.x) * mix(.8, 1.25, a.r) * (1. - .45 * k.y); c = mix(c, vec3(.13,.13,.05), smoothstep(.6, .9, a.g) * .4); gSpec = .10; }
    else if (m == 5.) { float w = vColor.g, h = vColor.b, on = smoothstep(vColor.r - .06, vColor.r + .06, uLit) * step(vColor.r, 1.5); vec2 q = vec2(abs(uv.x), uv.y); float g = max(px * .7, .004), L = 1. - smoothstep(g, g * 2., min(abs(fract(uv.x / .062) - .5) * .062, abs(fract(uv.y / .085) - .5) * .085)); L *= smoothstep(.05, .012, px) * .8; if (w > .3) L = max(L, 1. - smoothstep(.014, .014 + px, min(q.x, abs(uv.y - h * .58))));
      float hv = .6 + .55 * smoothstep(h, 0., uv.y) + .3 * (hs(floor(uv * 14.) + vColor.r * 91.) - .5); vec3 v = normalize(vWP - cameraPosition), r = reflect(v, normalize(vWN)); r.y = abs(r.y); c = vec3(.012,.014,.018); gEmit = (skyBase(r) * .30 * (1. - on) + vec3(1.35, .60, .17) * hv * on * uGlowK) * (1. - .85 * L); }
    else if (m == 6.) { c *= .7 + .7 * f.r; }
    else if (m == 7.) { float s = texture2D(uN, vec2(uv.x * 2.7, uv.y * .22)).a, s2 = texture2D(uN, vec2(uv.x * 6.1, uv.y * .35) + .4).a; float ly = fract(uv.y / .34 + .18 * (a.r - .5)); c *= (.45 + .75 * s + .45 * s2) * mix(.68, 1.08, smoothstep(0., .35, ly)) * mix(.75, 1.2, a.g); c = mix(c, vec3(.10,.115,.035), smoothstep(.58, .9, a.r) * .55); }
    else if (m == 8.) { float s = texture2D(uN, vec2(uv.x * 2.2, uv.y * .28)).a; c *= .5 + .95 * s; c *= .85 + .3 * f.r; }
    else if (m == 9.) { c *= .85 + .3 * f.g; }
    else if (m == 10.) { vec3 k = cells(uv * vec2(4.6, 6.6) + .5 * (f.rg - .5)); float ln = smoothstep(.02, .13, k.y); c *= mix(.62, 1.35, k.z) * mix(.55, 1., ln) * mix(.8, 1.2, f.r) * mix(.8, 1.15, a.r); c = mix(c, vec3(.11,.12,.05), smoothstep(.62, .9, a.g) * .5); }
    else if (m == 11.) { vec2 p = vWP.xz; float R = length(p), ang = atan(p.x, p.y); vec4 g = texture2D(uN, p * .06), g2 = texture2D(uN, p * .9), g3 = texture2D(uN, p * 3.1);
      float pw = px, fr = 0.; vec3 ck = pw < .09 ? cells(p * 6.2) : vec3(.4, .3, .5); vec3 cob = vec3(.215,.165,.115) * mix(.65, 1.35, ck.z) * mix(.42, 1.08, smoothstep(.0, .22, ck.y)) * mix(.75, 1.2, g.r);
      vec2 fl = bricks(p, .62, .42, .010, pw); vec3 flag = vec3(.34,.255,.165) * mix(.8, 1.2, fl.x) * (1. - .45 * fl.y) * mix(.8, 1.15, g2.r);
      float ring = smoothstep(5.62, 5.58, R), lawnR = smoothstep(4.95, 4.92, R) * smoothstep(3.75, 3.78, R) * smoothstep(.40, .44, abs(mod(ang + .7854, 1.5708) - .7854) * R);
      float quad = step(10.4, p.y) * step(abs(p.x), 6.3), path = smoothstep(1.22, 1.2, abs(p.x)), cross = smoothstep(.62, .6, abs(p.y - 17.2)), edge = smoothstep(5.42, 5.38, abs(p.x)) * smoothstep(10.95, 11., p.y); float lawnQ = quad * edge * (1. - path) * (1. - cross);
      c = mix(cob, flag, max(ring, quad)); c = mix(c, flag, smoothstep(1.02, 1., abs(p.x)) * step(5., p.y));
      float str = smoothstep(-.06, .06, sin(p.x * 5.2)) ; vec3 gr = mix(vec3(.060,.135,.020), vec3(.092,.185,.030), str * lawnQ + .5 * lawnR) * (.62 + .8 * g2.g) * (.75 + .5 * g3.a); c = mix(c, gr, max(lawnR, lawnQ));
      float far = smoothstep(12.5, 16., -p.y) + smoothstep(24., 30., p.y); c = mix(c, vec3(.10,.12,.045) * (.6 + g.r), clamp(far, 0., 1.)); }
    else if (m == 12.) { vec2 p = vWP.xz; vec4 g = texture2D(uN, p * .085), g2 = texture2D(uN, p * .55), g3 = texture2D(uN, p * 2.3); float sx = 1.9 + 1.1 * sin(p.y * .17 + .4) - 2.3 * (1. - smoothstep(-22., -8., p.y)), off = abs(p.x - sx) + .7 * (g2.r - .5); float hall = max(abs(p.x) / 1.75, abs(p.y - 1.4) / 4.6) + .35 * (g2.g - .5);
      float road = max(smoothstep(1.35, .75, off), smoothstep(1.25, .85, hall)); vec3 mud = mix(vec3(.105,.068,.040), vec3(.215,.150,.092), g2.r) * (.65 + .7 * g3.a); float rut = smoothstep(.10, .02, abs(abs(p.x - sx + .12 * (g2.g - .5)) - .33)) * step(1.6, abs(p.y) + step(p.x, 1.4) * 9. - 8.); mud *= 1. - .35 * rut;
      vec3 gr = mix(vec3(.070,.120,.024), vec3(.125,.180,.042), g.g) * (.55 + .5 * g2.g + .5 * g3.a); c = mix(gr, mud, road); float pud = smoothstep(.60, .70, g2.b * .6 + g.b * .4 + .14 * rut) * smoothstep(1.2, .8, off) * step(1.0, off + abs(p.x)); pud *= step(1.75, abs(p.x) + step(2.4, abs(p.y))*9.); c = mix(c, vec3(.035,.030,.026), pud);
      if (hall < 1. && abs(p.x) < 1.55 && abs(p.y) < 1.5) c = mix(c, vec3(.26,.18,.085) * (.5 + g3.a), .45); gSpec = pud * .8; gGloss = 90.; float hill = smoothstep(-40., -60., p.y); c = mix(c, vec3(.075,.10,.04) * (.6 + g.r), hill); }
    else if (m == 13.) { c = vec3(.020,.032,.034); gSpec = 1.; gGloss = 120.; }
    else if (m == 14.) { gEmit = vColor * 1.9 * uGlowK * (.85 + .3 * f.r) * mix(1., .55 + .45 * sin(uT * 7. + vWP.x * 5.) * .4 + .2, step(uGlowK, -1.)); c = vec3(.05); }
    else if (m == 15.) { gSpec = 1.4; gGloss = 30.; }
    else if (m == 16.) { c *= mix(.62, 1.15, a.r) * mix(.85, 1.1, f.g); c *= mix(.55, 1., smoothstep(.0, .5, uv.y + .25 * a.g)); }
    else c *= mix(.82, 1.12, f.r) * mix(.86, 1.1, a.r);
    diffuseColor.rgb = c; }
`;
const FOGF = /* glsl */`
  { vec3 v = vWP - cameraPosition; float d = length(v); v /= d; float n = texture2D(uN, vWP.xz * .018 + uT * .002).r; float low = exp(-max(vWP.y, 0.) * uFog.z);
    float k = 1. - exp(-pow(max(d - uFog.y, 0.) * uFog.x * (.45 + 1.1 * low * (.55 + .9 * n)), 1.25)); outgoingLight = mix(outgoingLight, skyBase(normalize(vec3(v.x, max(v.y, 0.) * .5 + .02, v.z))) * .92, clamp(k, 0., .97)); }
`;
function surface(U, key) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true }); m.customProgramCacheKey = () => 'oxford-surface-' + key;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = 'attribute float aM; varying vec3 vWP, vWN; varying vec2 vUv2; varying float vM;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vWP = (modelMatrix * vec4(transformed, 1.)).xyz; vWN = mat3(modelMatrix) * objectNormal; vUv2 = uv; vM = aM;');
    s.fragmentShader = SKY + HEAD + s.fragmentShader.replace('#include <shadowmap_pars_fragment>', SHADOW).replace('#include <color_fragment>', ALBEDO)
      .replace('#include <aomap_fragment>', /* glsl */`{ vec3 wn = normalize(vWN); float o = occ(vWP, wn); reflectedLight.indirectDiffuse *= o; reflectedLight.directDiffuse *= mix(1., o, .30);
        if (gSpec > 0.) { vec3 v = normalize(vWP - cameraPosition), wnn = wn; if (vM > 11.5 && vM < 13.5) { vec2 q = texture2D(uN, vWP.xz * vec2(.7, 1.6) + uT * vec2(.02, .035)).rg - .5; wnn = normalize(vec3(q.x * .10, 1., q.y * .10)); } vec3 r = reflect(v, wnn); float lit = clamp(reflectedLight.directDiffuse.g / max(diffuseColor.g, .002) * .6, 0., 1.5), fr = .12 + .88 * pow(1. - clamp(dot(-v, wnn), 0., 1.), 4.); r.y = abs(r.y); vec3 tint = vM > 14.5 ? vColor : vec3(1.); gEmit += gSpec * tint * (skyBase(normalize(r)) * fr * mix(.6, 1., o) + uGlow * lit * pow(max(dot(r, uSun), 0.), gGloss) * 1.3); }
        if (vM > 8.5 && vM < 9.5) { vec3 v = normalize(vWP - cameraPosition); reflectedLight.directDiffuse += diffuseColor.rgb * uGlow * pow(max(dot(v, uSun), 0.), 3.) * .5; } }`)
      .replace('#include <opaque_fragment>', 'outgoingLight += gEmit;\n' + FOGF + '#include <opaque_fragment>');
  };
  return m;
}

// ---------- figurines: feet at y = 0, facing +z, about 0.8 tall ----------
const part = (mat, fn) => { const b = new Build(); fn(b); const m = new THREE.Mesh(b.geometry(), mat); m.castShadow = m.receiveShadow = true; return m; };
const LEG = 0.175, HIP = 0.355;
function aim(up, low, hy, hz, ty, tz, l, bend) { // two-bone leg or arm in the yz plane
  const dy = ty - hy, dz = tz - hz, d = Math.min(Math.hypot(dy, dz), 2 * l * 0.999), base = Math.atan2(-dz, -dy), k = Math.acos(clamp(d / (2 * l), -1, 1)); up.rotation.x = base - bend * k; low.rotation.x = 2 * bend * k;
}
function person(mat, { coat, legs, hair, skin = K.skin, pack = null, scarf = null, long = false }) {
  const g = new THREE.Group(), body = new THREE.Group(), C = M.cloth; g.add(body); const j = {};
  body.add(part(mat, b => {
    b.lathe(0, 0, 0, [[0.001, 0.32], [0.082, 0.325], [0.094, 0.37], [0.086, 0.44], [0.105, 0.54], [0.098, 0.595], [0.05, 0.635], [0.036, 0.645]], 20, C, coat, { sz: 0.74, crease: 0.2 }); b.lathe(0, 0, 0, [[0.034, 0.62], [0.032, 0.71]], 12, C, skin);
    if (scarf) b.lathe(0, 0, 0, [[0.04, 0.625], [0.062, 0.64], [0.06, 0.665], [0.036, 0.68]], 14, C, scarf); if (pack) { b.blob(0, 0.5, -0.125, 0.078, 0.108, 0.052, C, pack, 0.5, 18); b.blob(0, 0.455, -0.178, 0.054, 0.045, 0.02, C, pack.map(v => v * 0.7), 0.5, 14); for (const s of [-1, 1]) { const q = [[0.058, 0.60, -0.066], [0.062, 0.622, 0.0], [0.064, 0.585, 0.058], [0.064, 0.52, 0.066], [0.07, 0.45, 0.05]]; for (let i = 0; i < 4; i++) b.limb([s * q[i][0], q[i][1], q[i][2]], [s * q[i + 1][0], q[i + 1][1], q[i + 1][2]], 0.012, 0.012, C, pack.map(v => v * 0.6), 6); } }
    if (long) b.lathe(0, 0, 0, [[0.115, 0.27], [0.098, 0.36], [0.09, 0.44]], 20, C, coat, { sz: 0.8 });
  }));
  j.head = new THREE.Group(); j.head.position.y = 0.70; j.head.add(part(mat, b => { b.blob(0, 0.055, 0, 0.078, 0.086, 0.08, C, skin, 1, 22); b.blob(0, 0.084, -0.022, 0.086, 0.080, 0.081, C, hair, 1, 22); b.blob(0, 0.03, -0.045, 0.074, 0.075, 0.05, C, hair, 1, 16); b.blob(0, 0.040, 0.08, 0.012, 0.014, 0.012, C, skin, 1, 8); for (const e of [-1, 1]) b.blob(e * 0.027, 0.056, 0.073, 0.0075, 0.011, 0.006, C, K.iron, 1, 8); })); body.add(j.head);
  for (const s of [-1, 1]) { const k = s < 0 ? 'L' : 'R', mk = (x, y, l, r0, r1, c, end) => { const u = new THREE.Group(), w = new THREE.Group(); u.position.set(x, y, 0); w.position.y = -l; u.add(part(mat, b => b.limb([0, 0, 0], [0, -l, 0], r0, r1, C, c, 12))); w.add(part(mat, b => { b.limb([0, 0, 0], [0, -l, 0], r1, r1 * 0.86, C, c, 12); end(b, l); })); u.add(w); body.add(u); return [u, w]; };
    j['leg' + k] = mk(s * 0.045, HIP, LEG, 0.046, 0.037, legs, (b, l) => b.blob(0, -l + 0.012, 0.022, 0.034, 0.026, 0.062, C, [0.05, 0.04, 0.035], 0.8, 14)); j['arm' + k] = mk(s * 0.112, 0.585, 0.125, 0.032, 0.026, coat, (b, l) => b.blob(0, -l - 0.012, 0, 0.022, 0.028, 0.024, C, skin, 1, 10)); j['arm' + k][0].rotation.z = s * 0.1; }
  return { g, body, j };
}
function walkPose(p, ph) { // ph in cycles
  p.body.position.y = -0.016 + 0.012 * Math.cos(ph * 2 * TAU + 0.6); // before the legs, which reach for the ground from here
  for (const [k, o] of [['L', 0], ['R', 0.5]]) { const q = (((ph + o) % 1) + 1) % 1, st = q < 0.6, u = st ? q / 0.6 : (q - 0.6) / 0.4, z = st ? lerp(0.15, -0.15, u) : lerp(-0.15, 0.15, esin(u)), y = st ? 0 : 0.07 * Math.sin(PI * u); aim(p.j['leg' + k][0], p.j['leg' + k][1], HIP + p.body.position.y, 0, y + 0.012, z, LEG, 1); p.j['leg' + k][1].children[0].rotation.x = 0; const sw = Math.sin((q + 0.02) * TAU) * 0.42; p.j['arm' + k][0].rotation.x = sw - 0.05; p.j['arm' + k][1].rotation.x = -0.35 - 0.15 * Math.max(0, -sw); }
   p.body.rotation.z = 0.02 * Math.sin(ph * TAU); p.body.rotation.x = 0.05;
}
const PAL = [[0.42, 0.05, 0.045], [0.03, 0.09, 0.22], [0.50, 0.30, 0.05], [0.04, 0.17, 0.13], [0.33, 0.30, 0.26], [0.20, 0.07, 0.16], [0.09, 0.19, 0.32], [0.45, 0.17, 0.05]], HAIR = [[0.05, 0.028, 0.016], [0.16, 0.08, 0.03], [0.018, 0.014, 0.014], [0.36, 0.22, 0.08], [0.22, 0.07, 0.025]], SKIN = [[0.62, 0.35, 0.22], [0.36, 0.18, 0.10], [0.70, 0.43, 0.29], [0.20, 0.10, 0.06], [0.50, 0.28, 0.16]], TR = [[0.045, 0.06, 0.10], [0.10, 0.085, 0.07], [0.03, 0.03, 0.035], [0.14, 0.11, 0.08]];

// soft camera-facing puffs: smoke in 1096
function puffs(U, src) {
  const n = 13, g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const a = []; src.forEach(([x, y, z, s, o], k) => { for (let i = 0; i < n; i++) a.push(x, y, z, i / n + k * 0.137, s, o, k * 1.7 + i, 0); });
  const ib = new THREE.InstancedInterleavedBuffer(new Float32Array(a), 8); g.setAttribute('iA', new THREE.InterleavedBufferAttribute(ib, 4, 0)); g.setAttribute('iB', new THREE.InterleavedBufferAttribute(ib, 4, 4)); g.instanceCount = src.length * n;
  const m = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, vertexShader: /* glsl */`attribute vec4 iA, iB; uniform float uT; varying vec2 vU; varying float vA, vS; void main(){ float k = fract(iA.w + uT * .085), s = iB.x * (.16 + .95 * k); vec3 p = iA.xyz + vec3(iB.x * (1.5 * k * k + .12 * sin(k * 9. + iB.z)), iB.x * 3.1 * k, .2 * sin(iB.z)); vec4 v = viewMatrix * vec4(p, 1.); v.xy += position.xy * s; vU = position.xy; vS = iB.z; vA = iB.y * smoothstep(0., .10, k) * pow(1. - k, 1.4); gl_Position = projectionMatrix * v; }`,
    fragmentShader: SKY + /* glsl */`varying vec2 vU; varying float vA, vS; void main(){ float r = dot(vU, vU); if (r > 1.) discard; float n = texture2D(uN, vU * .11 + vS * .17).r; float a = vA * smoothstep(1., .1, r + .9 * (n - .5)); gl_FragColor = vec4(mix(uMid * 1.2, uHor + uGlow * .15, .5 + .4 * vU.y), a); }` });
  const q = new THREE.Mesh(g, m); q.frustumCulled = false; q.renderOrder = 5; return q;
}
function flames(U) { // hearth fire: three crossed soft tongues
  const g = new THREE.BufferGeometry(), p = [], u = []; for (let i = 0; i < 3; i++) for (const [a, b] of [[-1, 0], [1, 0], [1, 1], [-1, 0], [1, 1], [-1, 1]]) { p.push(a, b, i); u.push(a, b); } g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2));
  const m = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'varying vec2 vU; varying float vI; void main(){ vU = uv; vI = position.z; vec4 v = viewMatrix * vec4((vI - 1.) * .055, .04 + position.y * (.34 - .05 * abs(vI - 1.)), .32 + .03 * vI, 1.); v.x += position.x * .13; gl_Position = projectionMatrix * v; }',
    fragmentShader: 'uniform sampler2D uN; uniform float uT; varying vec2 vU; varying float vI; void main(){ float n = texture2D(uN, vec2(vU.x * .10 + vI * .31, vU.y * .12 - uT * .16)).r - .5; float x = abs(vU.x + n * 1.1 * vU.y) / (.85 * (1. - vU.y) * smoothstep(-.12, .2, vU.y) + .02), a = smoothstep(1., .2, x) * smoothstep(1., .6, vU.y + n * .5) * smoothstep(0., .1, vU.y); gl_FragColor = vec4(mix(vec3(1.6,.34,.04), vec3(2.2,1.15,.35), smoothstep(.7, .0, x) * (1. - vU.y)) * a * .9, 1.); }' });
  const q = new THREE.Mesh(g, m); q.frustumCulled = false; q.renderOrder = 6; return q;
}
function flock(n, seed) {
  const g = new THREE.BufferGeometry(), pos = new Float32Array(n * 12 * 3); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); const mat = new THREE.MeshBasicMaterial({ color: 0x0b0a10, side: THREE.DoubleSide }), mesh = new THREE.Mesh(g, mat), r = rng(seed), B = Array.from({ length: n }, () => [(r() - 0.5) * 5, (r() - 0.5) * 1.6, (r() - 0.5) * 4, r() * 9, 0.8 + 0.4 * r()]); mesh.frustumCulled = false;
  return { mesh, mat, set(t, x, y, z, vx, vz, s) { const l = Math.hypot(vx, vz), fx = vx / l, fz = vz / l; let o = 0; const put = (c, a, b, h) => { pos[o++] = c[0] + fx * a - fz * b; pos[o++] = c[1] + h; pos[o++] = c[2] + fz * a + fx * b; };
    for (const [bx, by, bz, ph, q] of B) { const c = [x + bx + vx * t + 0.3 * Math.sin(t * 0.7 + ph), y + by + 0.18 * Math.sin(t * 0.9 + ph), z + bz + vz * t], k = s * q, w = Math.sin(t * 9 + ph) * (0.6 + 0.4 * Math.sin(t * 0.8 + ph)), a = 0.16 * w * k, e = 0.34 * w * k; for (const d of [1, -1]) { put(c, 0.07 * k, 0, 0); put(c, -0.05 * k, 0, 0); put(c, 0.055 * k, d * 0.2 * k, a); put(c, 0.055 * k, d * 0.2 * k, a); put(c, -0.02 * k, d * 0.15 * k, a * 0.7); put(c, 0.0, d * 0.46 * k, e); } }
    g.attributes.position.needsUpdate = true; } };
}

const col = (...a) => new THREE.Color(...a);
const LOOK = {
  hook: { sun: V3(-0.80, 0.42, 0.52), sunC: [1.0, 0.60, 0.27], sunI: 8.6, sky: [0.42, 0.50, 0.72], gnd: [0.42, 0.27, 0.14], amb: 1.6, zen: [0.012, 0.050, 0.125], mid: [0.075, 0.120, 0.200], hor: [0.56, 0.290, 0.150], glow: [1.0, 0.48, 0.17], cloud: 0.7, sk: 1.85, fog: [0.0085, 36, 0.22], lit: 0.40, gk: 1.5 },
  dawn: { sun: V3(0.86, 0.36, 0.42), sunC: [1.0, 0.62, 0.40], sunI: 6.2, sky: [0.46, 0.50, 0.78], gnd: [0.36, 0.25, 0.20], amb: 1.75, zen: [0.030, 0.060, 0.150], mid: [0.225, 0.170, 0.270], hor: [0.95, 0.50, 0.36], glow: [1.0, 0.46, 0.27], cloud: 0.55, sk: 1.1, fog: [0.0105, 30, 0.22], lit: 0, gk: 1.7 },
  old: { sun: V3(-0.62, 0.40, -0.42), sunC: [1.0, 0.72, 0.46], sunI: 6.6, sky: [0.46, 0.56, 0.66], gnd: [0.30, 0.23, 0.14], amb: 1.9, zen: [0.030, 0.062, 0.095], mid: [0.085, 0.125, 0.155], hor: [0.330, 0.290, 0.245], glow: [0.95, 0.55, 0.25], cloud: 0.7, sk: 1.9, fog: [0.0150, 13, 0.42], lit: 0.4, gk: 1.0 },
};

export function makeOxford({ envMap } = {}) {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, W / H, 0.5, 400), uN = { value: noiseTex() };
  const mkU = ao => ({ uN, uT: { value: 0 }, uSun: { value: V3() }, uZen: { value: col() }, uMid: { value: col() }, uHor: { value: col() }, uGlow: { value: col() }, uCloud: { value: 1 }, uSk: { value: 1 }, uFog: { value: V3() }, uLit: { value: 0 }, uGlowK: { value: 1 }, uAO: { value: ao[0] }, uAOr: { value: new THREE.Vector4(ao[1], ao[2], ao[3], 0) } });
  const bT = buildToday(), bO = buildOld(), aT = [0, 3, 24], aO = [0, -8, 22], UT = mkU([aoTexture(bT, ...aT), ...aT]), UO = mkU([aoTexture(bO, ...aO), ...aO]), mT = surface(UT, 'today'), mO = surface(UO, 'old');
  const today = new THREE.Group(), old = new THREE.Group(); scene.add(today, old);
  const solid = (b, m) => { const q = new THREE.Mesh(b.geometry(), m); q.castShadow = q.receiveShadow = true; q.frustumCulled = false; return q; }; today.add(solid(bT, mT)); old.add(solid(bO, mO));
  const sky = U => { const q = new THREE.Mesh(new THREE.SphereGeometry(300, 48, 32), new THREE.ShaderMaterial({ uniforms: U, side: THREE.BackSide, depthWrite: false, vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position = p.xyww; }', fragmentShader: SKY + 'varying vec3 vD; void main(){ gl_FragColor = vec4(skyFull(normalize(vD)), 1.); }' })); q.frustumCulled = false; q.renderOrder = -10; return q; }; today.add(sky(UT)); old.add(sky(UO));
  const key = new THREE.DirectionalLight(0xffffff, 1), hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1), fire = new THREE.PointLight(0xffffff, 0, 7, 1.6); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 1.5; key.shadow.bias = -0.0006; key.shadow.normalBias = 0.035; scene.add(key, key.target, hemi); old.add(fire); fire.position.set(0, 0.85, 0.35); const fill = new THREE.PointLight(0xffffff, 0, 5, 1.6); fill.position.set(0, 1.35, 1.1); old.add(fill);

  // students: [kind, path, speed, phase]; line = x, z, heading; arc = radius, start angle, direction
  const walkers = [], mkS = i => person(mT, { coat: PAL[i % 8], legs: TR[(i * 3 + 1) % 4], hair: HAIR[(i * 2 + 1) % 5], skin: SKIN[(i * 3) % 5], pack: PAL[(i * 5 + 3) % 8], scarf: i % 3 === 0 ? PAL[(i + 2) % 8] : null });
  [['line', -0.45, 12.4, PI, 0.52], ['line', -0.08, 12.7, PI, 0.52], ['line', 0.82, 8.6, 0.04, 0.5], ['arc', 6.3, -0.75, 1, 0.5], ['arc', 6.7, -0.68, 1, 0.5], ['arc', 6.4, 0.75, -1, 0.55], ['arc', 7.05, 0.25, 1, 0.48], ['line', -3.0, 9.3, 1.75, 0.5], ['line', 0.72, 14.4, PI, 0.5], ['line', -1.0, 16.2, 0, 0.45], ['arc', 6.0, -2.1, 1, 0.5], ['line', 3.0, 9.6, -1.9, 0.5], ['line', -0.55, 20.6, PI - 0.02, 0.5], ['line', -0.2, 20.9, PI - 0.02, 0.5], ['line', 0.72, 17.6, 0.03, 0.46], ['line', -1.0, 18.8, 0, 0.42], ['line', 2.6, 17.2, -PI / 2, 0.44]].forEach((q, i) => { const p = mkS(i); p.path = q; p.ph = i * 0.37; walkers.push(p); today.add(p.g); });
  const riders = [['arc', 8.0, -0.42, 1, 1.05], ['arc', 7.6, 0.62, -1, 0.95], ['line', 0.36, 10.8, PI, 0.8]].map((q, i) => { const p = mkS(i + 13), w = [-0.25, 0.25].map(z => { const h = new THREE.Group(); h.position.set(0, 0.17, z); const m = part(mT, b => bikeWheel(b, 0)); m.position.y = -0.17; h.add(m); return h; }), fr = part(mT, b => bikeFrame(b, PAL[(i * 3 + 7) % 8])); const root = new THREE.Group(); root.add(fr, ...w, p.g); p.body.position.set(0, 0.115, -0.1); p.body.rotation.x = 0; today.add(root); return { ...p, root, w, path: q }; });
  const place = (g, [kind, a, b, d, v], s) => { if (kind === 'line') { g.position.set(a + Math.sin(d) * v * s, 0, b + Math.cos(d) * v * s); g.rotation.y = d; } else { const q = b + d * v * s / a; g.position.set(a * Math.sin(q), 0, a * Math.cos(q)); g.rotation.y = q + d * PI / 2; } };

  // the class of 1096
  const teacher = new THREE.Group(), TC = [0.21, 0.065, 0.035], tb = part(mO, b => { b.lathe(0, 0, 0, [[0.155, 0.05], [0.15, 0.12], [0.115, 0.36], [0.105, 0.5], [0.122, 0.62], [0.105, 0.69], [0.05, 0.74], [0.036, 0.79]], 26, M.cloth, TC, { sz: 0.8, crease: 0.2 }); b.lathe(0, 0, 0, [[0.112, 0.475], [0.114, 0.5], [0.111, 0.525]], 24, M.cloth, K.wood, { sz: 0.82 }); b.lathe(0, 0, 0, [[0.158, 0.555], [0.15, 0.62], [0.115, 0.70], [0.062, 0.755], [0.044, 0.77]], 26, M.cloth, [0.085, 0.075, 0.065], { sz: 0.86, crease: 0.2 }); b.blob(0, 0.745, -0.06, 0.07, 0.05, 0.05, M.cloth, [0.085, 0.075, 0.065], 1, 14); for (const s of [-1, 1]) b.blob(s * 0.055, 0.025, 0.05, 0.035, 0.028, 0.065, M.cloth, K.wood, 0.8, 12); }), th = new THREE.Group(); th.position.y = 0.8;
  th.add(part(mO, b => { b.blob(0, 0.06, 0, 0.08, 0.09, 0.083, M.cloth, K.skin, 1, 22); b.blob(0, 0.088, -0.028, 0.088, 0.082, 0.080, M.cloth, [0.20, 0.17, 0.14], 1, 22); b.blob(0, 0.000, 0.042, 0.050, 0.056, 0.042, M.cloth, [0.24, 0.20, 0.165], 1, 16); b.blob(0, 0.050, 0.085, 0.013, 0.016, 0.013, M.cloth, K.skin, 1, 8); for (const e of [-1, 1]) b.blob(e * 0.029, 0.068, 0.076, 0.008, 0.012, 0.006, M.cloth, K.iron, 1, 8); }));
  const arm = (s, c) => { const u = new THREE.Group(), w = new THREE.Group(); u.position.set(s * 0.125, 0.665, 0.01); w.position.y = -0.145; u.add(part(mO, b => b.limb([0, 0, 0], [0, -0.145, 0], 0.044, 0.042, M.cloth, c, 12))); w.add(part(mO, b => { b.lathe(0, 0, 0, [[0.03, 0.03], [0.042, 0], [0.056, -0.13], [0.03, -0.125]].reverse(), 14, M.cloth, c); b.lathe(0, -0.128, 0, [[0.001, 0], [0.05, 0.004]], 14, M.cloth, c.map(v => v * 0.4)); b.limb([0, -0.1, 0], [0, -0.15, 0], 0.024, 0.022, M.cloth, K.skin, 10); b.blob(0, -0.175, 0, 0.033, 0.033, 0.016, M.cloth, K.skin, 0.9, 12); for (let i = 0; i < 4; i++) b.limb([(i - 1.5) * 0.015, -0.19, 0], [(i - 1.5) * 0.024, -0.238 + 0.008 * Math.abs(i - 1.5), 0.012], 0.0085, 0.007, M.cloth, K.skin, 6); b.limb([-s * 0.022, -0.165, 0], [-s * 0.052, -0.195, 0.012], 0.009, 0.007, M.cloth, K.skin, 6); })); u.add(w); teacher.add(u); return [u, w]; }, tR = arm(-1, TC), tL = arm(1, TC); teacher.add(tb, th); teacher.position.set(0, 0.1, -0.68); teacher.scale.setScalar(1.12); old.add(teacher);
  tL[1].add(part(mO, b => b.at(0, -0.262, 0.06, 0, q => { const PC = [0.60, 0.47, 0.28]; q.box(0, 0, 0.03, 0.2, 0.008, 0.2, M.cloth, PC); for (const z of [-0.075, 0.135]) q.limb([-0.115, 0.005, z], [0.115, 0.005, z], 0.017, 0.017, M.cloth, PC.map(v => v * 0.85), 10); })));
  const OC = [[0.10, 0.16, 0.20], [0.30, 0.19, 0.07], [0.12, 0.16, 0.07], [0.27, 0.09, 0.05], [0.22, 0.18, 0.13], [0.09, 0.12, 0.18], [0.32, 0.22, 0.10]];
  const pupils = [[-0.88, -0.35], [-0.90, 0.10], [-0.88, 0.56], [0.88, -0.30], [0.90, 0.16], [0.88, 0.60], [-0.33, 1.02], [0.36, 1.06]].map(([x, z], i) => { const p = person(mO, { coat: OC[i % 7], legs: OC[(i + 3) % 7].map(v => v * 0.6), hair: HAIR[(i * 3 + 1) % 5], skin: SKIN[i % 2 ? 2 : 0], long: false }), floor = i > 5, y = floor ? 0.05 - HIP + 0.05 : 0.245 + 0.04 - HIP; p.g.position.set(x, 0, z); p.g.rotation.y = Math.atan2(-x * (floor ? 0.8 : 1), -0.62 - z); p.body.position.y = y; p.g.scale.setScalar(floor ? 0.98 : 0.94 + 0.05 * (i % 3)); for (const [k, s] of [['L', -1], ['R', 1]]) { if (floor) { aim(...p.j['leg' + k], HIP, 0, HIP - 0.02, 0.2, LEG, 1); p.j['leg' + k][0].rotation.z = s * 0.35; } else aim(...p.j['leg' + k], HIP, 0, HIP - 0.25, 0.165, LEG, 1); aim(...p.j['arm' + k], 0.585, 0, 0.40, 0.14, 0.13, -1); p.j['arm' + k][0].rotation.z = -s * 0.1; } old.add(p.g); return { ...p, y, i }; });
  const hens = [[-0.62, 2.35, 0.9], [0.42, 2.62, -0.8], [0.72, 2.3, 2.4]].map(([x, z, a], i) => { const g = new THREE.Group(), hd = new THREE.Group(), c = [[0.30, 0.12, 0.045], [0.42, 0.34, 0.24], [0.13, 0.075, 0.045]][i]; g.add(part(mO, b => { b.blob(0, 0.105, 0, 0.052, 0.055, 0.082, M.cloth, c, 1, 18); b.blob(0, 0.155, -0.075, 0.018, 0.055, 0.04, M.cloth, c.map(v => v * 0.6), 1, 12); for (const s of [-1, 1]) { b.blob(s * 0.045, 0.11, -0.008, 0.014, 0.036, 0.055, M.cloth, c.map(v => v * 0.75), 1, 12); b.limb([s * 0.02, 0.06, 0], [s * 0.022, 0, 0.006], 0.005, 0.005, M.cloth, [0.5, 0.28, 0.06], 5); } })); hd.position.set(0, 0.125, 0.055); hd.add(part(mO, b => { b.limb([0, 0, 0], [0, 0.07, 0.025], 0.028, 0.02, M.cloth, c, 10); b.blob(0, 0.085, 0.03, 0.022, 0.022, 0.024, M.cloth, c, 1, 12); b.limb([0, 0.082, 0.05], [0, 0.077, 0.07], 0.007, 0.002, M.cloth, [0.6, 0.33, 0.07], 6); b.blob(0, 0.11, 0.03, 0.005, 0.013, 0.018, M.cloth, [0.5, 0.03, 0.02], 1, 8); })); g.add(hd); g.position.set(x, 0, z); g.rotation.y = a; old.add(g); return { hd, i }; });
  old.add(puffs(UO, [[-3.6, 2.4, -2.5, 0.75, 0.34], [5.0, 2.3, -6.4, 0.7, 0.32], [-1.6, 2.3, -9.1, 0.75, 0.34], [-6.6, 2.4, -10.8, 0.9, 0.3], [5.2, 2.4, -2.0, 0.75, 0.3], [5.4, 2.2, -20.5, 1.0, 0.3], [0.25, 2.95, 0, 0.42, 0.26]]), flames(UO));
  const birds = flock(13, 4), birdsO = flock(7, 8); today.add(birds.mesh); old.add(birdsO.mesh);

  const look = V3(), CAMS = {
    hook(t) { const k = esin(prog(t, -1.4, 4.6)), D = lerp(51, 37, k), az = rad(lerp(8.5, 3.5, k)), el = rad(lerp(8.2, 7, k)); look.set(0, lerp(4.9, 4.95, k), 0); camera.fov = 32; camera.position.set(look.x + D * Math.sin(az) * Math.cos(el), look.y + D * Math.sin(el), D * Math.cos(az) * Math.cos(el)); look.y += 0.35; },
    dawn(t) { const k = eout(prog(t, 23.6, 29.3)) * 0.55 + 0.45 * esin(prog(t, 23.6, 29.4)), D = lerp(37.5, 34.5, k), az = rad(lerp(-8, 3.5, k)); look.set(0, 4.85, 0); camera.fov = 38; camera.position.set(D * Math.sin(az), lerp(6.4, 5.1, k), D * Math.cos(az)); },
    old(t) { const k = eio(prog(t, 3.3, 6.55)), e = prog(t, 3.5, 8), a = [2.4, 9.3, 23.5], z = [0.16, 1.50, 8.1 - 0.5 * esin(e)]; camera.fov = lerp(36, 31, k); camera.position.set(lerp(a[0], z[0], k), lerp(a[1], z[1], Math.pow(k, 0.9)), lerp(a[2], z[2], k)); look.set(lerp(0.4, 0.02, k), lerp(2.3, 0.86, k), lerp(-10, 0, Math.pow(k, 0.8))); },
  };
  function update(t, { era = null } = {}) {
    const isOld = era ? era === 'old' : t >= 3.7 && t < 15, name = isOld ? 'old' : t < 12 ? 'hook' : 'dawn', L = LOOK[name], U = isOld ? UO : UT; today.visible = !isOld; old.visible = isOld;
    U.uT.value = t; U.uSun.value.copy(L.sun).normalize(); U.uZen.value.setRGB(...L.zen); U.uMid.value.setRGB(...L.mid); U.uHor.value.setRGB(...L.hor); U.uGlow.value.setRGB(...L.glow); U.uCloud.value = L.cloud; U.uSk.value = L.sk; U.uFog.value.set(...L.fog); U.uGlowK.value = L.gk;
    U.uLit.value = name === 'dawn' ? 0.12 + 0.68 * esin(prog(t, 24.2, 27.6)) : L.lit; key.color.setRGB(...L.sunC); key.intensity = L.sunI; hemi.color.setRGB(...L.sky); hemi.groundColor.setRGB(...L.gnd); hemi.intensity = L.amb;
    const S = isOld ? 17 : 20, sc = key.shadow.camera; key.target.position.set(0, 0, isOld ? -8 : 3.5); key.target.updateMatrixWorld(); key.position.copy(U.uSun.value).multiplyScalar(60).add(key.target.position); sc.left = -S; sc.right = S; sc.top = S; sc.bottom = -S; sc.near = 15; sc.far = 110; sc.updateProjectionMatrix();
    CAMS[name](t); camera.lookAt(look); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    if (isOld) {
      const fl = 1 + 0.10 * Math.sin(t * 11) + 0.07 * Math.sin(t * 17.3 + 1); fire.color.setRGB(1, 0.46, 0.14); fire.intensity = 4.2 * fl; fill.color.setRGB(1, 0.62, 0.30); fill.intensity = 3.0;
      const g = Math.sin(t * 2.1), g2 = Math.sin(t * 3.4 + 0.7); teacher.rotation.y = 0.22 * Math.sin(t * 0.9 + 0.4); th.rotation.set(0.05 + 0.05 * Math.sin(t * 2.7), 0.25 * Math.sin(t * 0.9), 0.03 * g); tR[0].rotation.set(-1.15 - 0.28 * g, 0, -0.42 - 0.08 * g2); tR[1].rotation.set(-0.85 + 0.25 * g2, 0, -0.1); tL[0].rotation.set(-0.45, 0, 0.12); tL[1].rotation.set(-1.12 + 0.03 * g2, -0.25, 0);
      for (const p of pupils) { p.body.rotation.x = 0.06 + 0.025 * Math.sin(t * 1.3 + p.i * 1.9); p.body.position.y = p.y + 0.003 * Math.sin(t * 2.2 + p.i); p.j.head.rotation.set(-0.12 + 0.06 * Math.sin(t * 1.7 + p.i * 2.3), 0.14 * Math.sin(t * 0.8 + p.i * 1.3), 0.05 * Math.sin(t * 1.1 + p.i)); }
      { const q = pupils[3], k = esin(prog(t, 6.3, 6.9)); aim(...q.j.armL, 0.585, 0, lerp(0.40, 0.82, k), lerp(0.14, 0.05, k), 0.13, -1); }
      for (const { hd, i } of hens) { const q = Math.sin(t * 1.5 + i * 2.2); hd.rotation.x = 1.75 * smooth(0.0, 0.7, q) * (0.88 + 0.12 * Math.sin(t * 9 + i)); hd.rotation.y = 0.3 * Math.sin(t * 0.9 + i) * (1 - smooth(0, 0.5, q)); }
      birdsO.set(t - 5, 2.5, 8.2, -16, 0.8, -0.2, 0.6);
    } else {
      const s = name === 'dawn' ? t - 26.5 : t - 1.5; for (const p of walkers) { place(p.g, p.path, s); walkPose(p, p.ph + s * p.path[4] / 0.52); p.j.head.rotation.y = 0.25 * Math.sin(s * 0.7 + p.ph * 9); }
      for (const p of riders) { place(p.root, p.path, s); const v = p.path[4]; p.w.forEach(w => { w.rotation.x = v * s / 0.177; }); const a = v * s / 0.177 * 0.42; [['L', 0], ['R', PI]].forEach(([k, o]) => { aim(...p.j['leg' + k], HIP, 0, 0.045 + 0.055 * Math.cos(a + o), 0.09 + 0.055 * Math.sin(a + o), LEG, 1); aim(...p.j['arm' + k], 0.585, 0, 0.375, 0.225, 0.14, -1); }); p.j.head.rotation.x = -0.05; }
      if (name === 'dawn') birds.set(t - 27, 4.6, 9.0, -9, -0.5, 0.1, 0.62); else birds.set(t - 1.8, 4.2, 9.0, -8, 0.5, 0.1, 0.66);
    }
  }
  update(0); return { scene, camera, update };
}
