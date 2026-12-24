// Paris around the tower: city, river, parks, seasons, 1889, sky, lights and camera. Units: 1 = 10 m, tower centre at the origin.
// +z = Champ de Mars, -z = Seine, Pont d'Iena and Trocadero. Everything is a pure function of t.
import { THREE, W, H, PI, TAU, clamp, lerp, prog, eio, esin, rng, season } from './core.js';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), rad = d => d * PI / 180;
const smooth = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
const h2 = (x, y) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const R0 = -14.5, R1 = -29.5, WATER = -0.62; // river banks (near, far) and water level
const M = { plain: 0, wall: 1, zinc: 2, ground: 3, water: 4, leaf: 5, bark: 6, stone: 7, gold: 8, glass: 9, quay: 10, flag: 11, cloth: 12, pool: 13, bloom: 14 };
const K = { cream: [0.60, 0.47, 0.31], zinc: [0.155, 0.20, 0.265], stone: [0.60, 0.50, 0.36], dark: [0.025, 0.028, 0.034], white: [0.78, 0.76, 0.72], bark: [0.075, 0.052, 0.036], leaf: [0.075, 0.17, 0.022], skin: [0.62, 0.36, 0.23], brick: [0.36, 0.15, 0.085] };

function noiseTex() { // RGB = tileable fbm (8 cells per tile), A = finer fbm
  const N = 256, d = new Uint8Array(N * N * 4), pn = (x, y, per, s) => { const i = Math.floor(x), j = Math.floor(y); let a = x - i, b = y - j; a = a * a * a * (a * (a * 6 - 15) + 10); b = b * b * b * (b * (b * 6 - 15) + 10); const g = (p, q) => h2((p % per) + s, (q % per) + s * 3); return lerp(lerp(g(i, j), g(i + 1, j), a), lerp(g(i, j + 1), g(i + 1, j + 1), a), b); };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) for (let c = 0; c < 4; c++) { let s = 0, a = 0.5, per = c === 3 ? 32 : 8; for (let o = 0; o < 4; o++) { s += a * pn(x / N * per, y / N * per, per, 1000 * c + 100 * o + 11); a *= 0.5; per *= 2; } d[(y * N + x) * 4 + c] = clamp((s / 0.9375 - 0.5) * 1.5 + 0.5) * 255; }
  const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}

// ---------- merged geometry builder ----------
class Build {
  constructor() { this.p = []; this.n = []; this.c = []; this.u = []; this.m = []; this.e = []; this.k = []; this.era = 0; this.M = new THREE.Matrix4(); this.st = []; this.cc = null; }
  at(x, y, z, ry, fn, s = 1) { this.st.push(this.M); this.M = this.M.clone().multiply(new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z)); if (s !== 1) this.M.scale(V3(s, s, s)); fn(this); this.M = this.st.pop(); return this; }
  vert(p, n, u, v, m, c) {
    const e = this.M.elements, [a, b, d] = p, [x, y, z] = n; this.p.push(e[0] * a + e[4] * b + e[8] * d + e[12], e[1] * a + e[5] * b + e[9] * d + e[13], e[2] * a + e[6] * b + e[10] * d + e[14]);
    const X = e[0] * x + e[4] * y + e[8] * z, Y = e[1] * x + e[5] * y + e[9] * z, Z = e[2] * x + e[6] * y + e[10] * z, l = Math.hypot(X, Y, Z) || 1; this.n.push(X / l, Y / l, Z / l);
    this.c.push(c[0], c[1], c[2]); this.u.push(u, v); this.m.push(m); this.e.push(this.era); const q = this.cc || p; this.k.push(q[0], q[1], q[2]);
  }
  quad(a, b, c, d, m, col, uv = null, nn = null) {
    const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = d[0] - b[0], vy = d[1] - b[1], vz = d[2] - b[2], n = nn || [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx], l = Math.hypot(...n) || 1, nm = [n[0] / l, n[1] / l, n[2] / l], P = [a, b, c, d];
    const f = uv || (Math.abs(nm[1]) > 0.8 ? P.map(q => [q[0], q[2]]) : P.map(q => { const k = Math.hypot(nm[0], nm[2]); return [(q[0] * nm[2] - q[2] * nm[0]) / k, q[1]]; }));
    for (const i of [0, 1, 2, 0, 2, 3]) this.vert(P[i], nm, f[i][0], f[i][1], m, col);
  }
  box(x, y, z, w, h, d, m, c, top = m, tc = c) {
    const a = x - w / 2, b = x + w / 2, e = y, f = y + h, g = z - d / 2, k = z + d / 2;
    this.quad([a, e, k], [b, e, k], [b, f, k], [a, f, k], m, c); this.quad([b, e, g], [a, e, g], [a, f, g], [b, f, g], m, c); this.quad([b, e, k], [b, e, g], [b, f, g], [b, f, k], m, c); this.quad([a, e, g], [a, e, k], [a, f, k], [a, f, g], m, c); this.quad([a, f, k], [b, f, k], [b, f, g], [a, f, g], top, tc);
  }
  lathe(x, y, z, prof, seg, m, c, { sx = 1, sz = 1, stripes = null } = {}) {
    const n = prof.length, N = prof.map((p, i) => { const a = prof[Math.max(0, i - 1)], b = prof[Math.min(n - 1, i + 1)], dr = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dr, dy) || 1; return [dy / l, -dr / l]; });
    for (let i = 0; i < n - 1; i++) for (let s = 0; s < seg; s++) for (const [j, k] of [[0, 0], [0, 1], [1, 1], [0, 0], [1, 1], [1, 0]]) { const a = (s + k) / seg * TAU, q = prof[i + j], w = N[i + j], S = Math.sin(a), C = Math.cos(a); this.vert([x + q[0] * S * sx, y + q[1], z + q[0] * C * sz], [w[0] * S / sx, w[1], w[0] * C / sz], a * q[0], y + q[1], m, stripes ? stripes[s % stripes.length] : c); }
  }
  ball(x, y, z, rx, ry, rz, m, c, seg = 10) { const p = [], n = Math.max(4, seg >> 1); for (let i = 0; i <= n; i++) { const a = i / n * PI - PI / 2; p.push([Math.max(1e-4, Math.cos(a)) * rx, Math.sin(a) * ry]); } this.lathe(x, y, z, p, seg, m, c, { sz: rz / rx }); }
  limb(a, b, r0, r1, m, c, seg = 5) { const d = V3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), l = d.length() || 1e-4, q = new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), d.divideScalar(l)); this.st.push(this.M); this.M = this.M.clone().multiply(new THREE.Matrix4().compose(V3(...a), q, V3(1, 1, 1))); this.lathe(0, 0, 0, [[r0, 0], [r1, l]], seg, m, c); this.M = this.st.pop(); }
  geometry() { const g = new THREE.BufferGeometry(), f = (k, a, n) => g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(a), n)); f('position', this.p, 3); f('normal', this.n, 3); f('color', this.c, 3); f('uv', this.u, 2); f('aM', this.m, 1); f('aE', this.e, 1); f('aC', this.k, 3); return g; }
}

// ---------- Haussmann block: walls, cornice, mansard ring round a courtyard, chimneys, dormers ----------
function block(b, w, d, h, r, detail) {
  const x = w / 2, z = d / 2, c = K.cream.map(v => v * (0.86 + 0.26 * r())), zc = K.zinc.map(v => v * (0.82 + 0.4 * r())), mh = 0.52, i1 = 0.24, i2 = Math.min(1.15, Math.min(x, z) * 0.62), u0 = Math.floor(r() * 400) * 1.8;
  const ring = (ins, y) => [[-x + ins, y, z - ins], [x - ins, y, z - ins], [x - ins, y, -z + ins], [-x + ins, y, -z + ins]];
  const band = (A, B, m, col, off = 0) => { let s = 0; for (let i = 0; i < 4; i++) { const j = (i + 1) % 4, L = i % 2 ? d : w; b.quad(A[i], A[j], B[j], B[i], m, col, [[u0 + s, A[i][1] - off], [u0 + s + L, A[i][1] - off], [u0 + s + L, B[i][1] - off], [u0 + s, B[i][1] - off]]); s += L; } };
  band(ring(0, 0), ring(0, h), M.wall, c); band(ring(0, h - 0.02), ring(-0.07, h), M.plain, c); band(ring(-0.07, h), ring(-0.07, h + 0.05), M.plain, c); band(ring(-0.07, h + 0.05), ring(0.02, h + 0.055), M.zinc, zc);
  band(ring(0.02, h + 0.05), ring(i1, h + mh), M.zinc, zc, h); band(ring(i1, h + mh), ring(i2, h + mh + 0.12), M.zinc, zc.map(v => v * 1.12), h);
  const I = ring(i2, h + mh + 0.12), J = ring(i2, 0.4); for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; b.quad(I[j], I[i], J[i], J[j], M.plain, c.map(v => v * 0.55)); } b.quad(...ring(i2, 0.4), M.plain, [0.05, 0.05, 0.045]);
  const n = detail ? 4 : 2; for (const s of [-1, 1]) { for (let i = 0; i < n; i++) { const q = -x + w * (i + 0.5 + 0.2 * r()) / n; b.box(q, h + mh * 0.7, s * (z - i2 * 0.62), 0.13, 0.62, 0.62, M.plain, c.map(v => v * 0.82), M.plain, K.brick); } for (let i = 0; i < n - 1; i++) { const q = -z + d * (i + 0.8) / n; b.box(s * (x - i2 * 0.62), h + mh * 0.7, q, 0.62, 0.62, 0.13, M.plain, c.map(v => v * 0.82), M.plain, K.brick); } }
  if (detail) for (const [L, D, ry] of [[w, z, 0], [w, z, PI], [d, x, PI / 2], [d, x, -PI / 2]]) b.at(0, h, 0, ry, q => { const k = Math.floor((L - 0.8) / 0.6); for (let i = 0; i < k; i++) { const a = (i - (k - 1) / 2) * 0.6; q.box(a, 0.09, D - 0.13, 0.2, 0.27, 0.2, M.plain, K.white.map(v => v * 0.85), M.zinc, zc); q.quad([a - 0.06, 0.12, D - 0.028], [a + 0.06, 0.12, D - 0.028], [a + 0.06, 0.31, D - 0.028], [a - 0.06, 0.31, D - 0.028], M.plain, K.dark); } });
}
const inPark = (x, z) => z > R0 - 2 && z < 101 && Math.abs(x) < 13.2, inTroc = (x, z) => z < R1 + 3 && z > -78 && Math.abs(x) < 33;
function city() {
  const parts = { near: new Build(), mid: new Build(), pos: new Build(), neg: new Build() }, r = rng(41); let n = 0;
  const grid = (x0, x1, z0, z1, ang, sw, sd, near) => {
    const c = Math.cos(ang), s = Math.sin(ang), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, W2 = (x1 - x0) / 2, D2 = (z1 - z0) / 2, RR = Math.hypot(W2, D2); if (!ang) { sw = (x1 - x0) / Math.round((x1 - x0) / sw); sd = (z1 - z0) / Math.round((z1 - z0) / sd); }
    const nu = ang ? Math.ceil(RR / sw) : Math.round(W2 / sw * 2) / 2, nv = ang ? Math.ceil(RR / sd) : Math.round(D2 / sd * 2) / 2;
    for (let i = -nu; i < nu; i++) for (let j = -nv; j < nv; j++) { const u = (i + 0.5) * sw, v = (j + 0.5) * sd, x = cx + u * c + v * s, z = cz - u * s + v * c, w = sw - 1.5 - (h2(Math.round(i * 2) + 90, 7) < 0.25 ? 0.9 : 0), d = sd - 1.45; r(); const ex = Math.abs(w / 2 * c) + Math.abs(d / 2 * s), ez = Math.abs(w / 2 * s) + Math.abs(d / 2 * c); if (Math.abs(x - cx) + ex > W2 + 0.8 || Math.abs(z - cz) + ez > D2 + 0.8) continue; const b = z > 108 ? parts.pos : z < -84 ? parts.neg : near ? parts.near : parts.mid; b.at(x, 0, z, ang, q => block(q, w, d, 1.95 + 0.5 * r(), r, near)); n++; }
  };
  for (const s of [-1, 1]) { const f = (a, c) => (s > 0 ? [a, c] : [-c, -a]);
    grid(...f(14.4, 41), -9.5, 34, 0, 8.6, 6.9, true); grid(...f(14.4, 41), 34, 102, 0, 8.6, 6.9, true); grid(...f(42, 104), -9, 118, s * 0.32, 10, 7.6, false);
    grid(...f(35, 100), -80, R1 - 4.5, s * -0.24, 9, 7, false); grid(...f(3, 90), -170, -84, s * 0.22, 9.4, 7.2, false); grid(...f(2, 118), -330, -172, s * -0.3, 11, 8.2, false);
    grid(...f(3, 92), 116, 205, s * 0.27, 9.6, 7.4, false); grid(...f(2, 118), 207, 350, s * -0.2, 11, 8.4, false); }
  return parts;
}

// ---------- monuments ----------
function monuments(b) {
  const S = K.stone, P = K.white;
  // banks, bridge
  for (const [z, s] of [[R0, -1], [R1, 1]]) { const A = [-400, WATER - 0.2, z], B = [400, WATER - 0.2, z], C = [400, 0, z], D = [-400, 0, z]; if (s > 0) b.quad(A, B, C, D, M.quay, S); else b.quad(B, A, D, C, M.quay, S); b.box(0, WATER - 0.2, z + s * 0.55, 800, 0.32, 1.1, M.quay, S.map(v => v * 0.8)); for (const q of [-1, 1]) b.box(q * 202, 0, z - s * 0.07, 400, 0.11, 0.12, M.plain, S); }
  const L = R0 - R1, bw = 2.1, arch = u => { const k = (u * 5) % 1, a = clamp((k - 0.07) / 0.86) * 2 - 1; return u >= 1 || k < 0.07 || k > 0.93 ? WATER - 0.2 : -0.36 + 0.29 * Math.sqrt(Math.max(0, 1 - a * a)) * 0.9 - 0.02; };
  b.box(0, -0.02, (R0 + R1) / 2, bw * 2, 0.06, L + 1.2, M.plain, S.map(v => v * 0.85)); for (let i = 0; i < 100; i++) { const u0 = i / 100, u1 = (i + 1) / 100, z0 = R1 + L * u0, z1 = R1 + L * u1, y0 = arch(u0 + 1e-5), y1 = arch(u1 - 1e-5); for (const s of [-1, 1]) { const A = [s * bw, y0, z0], B = [s * bw, y1, z1], C = [s * bw, 0, z1], D = [s * bw, 0, z0]; if (s < 0) b.quad(A, B, C, D, M.quay, S); else b.quad(B, A, D, C, M.quay, S); } b.quad([-bw, y0, z0], [bw, y0, z0], [bw, y1, z1], [-bw, y1, z1], M.plain, S.map(v => v * 0.4)); }
  for (const s of [-1, 1]) { b.box(s * bw, 0.04, (R0 + R1) / 2, 0.12, 0.13, L, M.plain, S); for (const z of [R0 + 0.8, R1 - 0.8]) { b.box(s * (bw + 0.45), 0, z, 0.62, 0.85, 0.8, M.plain, S); b.ball(s * (bw + 0.45), 1.12, z, 0.16, 0.2, 0.36, M.plain, S); b.limb([s * (bw + 0.45), 1.2, z + 0.2], [s * (bw + 0.45), 1.52, z + 0.38], 0.1, 0.07, M.plain, S); b.limb([s * (bw + 0.75), 0.85, z], [s * (bw + 0.75), 1.4, z], 0.08, 0.07, M.plain, S); b.ball(s * (bw + 0.75), 1.5, z, 0.07, 0.08, 0.07, M.plain, S); for (const q of [-0.2, 0.2]) b.limb([s * (bw + 0.45), 0.84, z + q], [s * (bw + 0.45), 1.05, z + q], 0.045, 0.06, M.plain, S); } }
  // Palais de Chaillot: two curved wings and pavilions round an open terrace
  for (const s of [-1, 1]) { const N = 26, pt = (k, o) => { const a = k * 1.12; return [s * (8.4 + (17 + o) * Math.sin(a) * 1.18), 0, -68 + (17 + o) * (1 - Math.cos(a)) - o * Math.cos(a) * 0]; }; const hgt = 2.35; b.at(0, 0, 0, 0, q => { for (let i = 0; i < N; i++) { const nrm = (k) => { const a = k * 1.12; return [-s * Math.sin(a), 0, Math.cos(a)]; }, k0 = i / N, k1 = (i + 1) / N, off = (k, o, y) => { const p = pt(k, 0), n = nrm(k); return [p[0] + n[0] * o, y, p[2] + n[2] * o]; }, u0 = k0 * 22.4, u1 = k1 * 22.4; const F = [off(k0, 0, 0), off(k1, 0, 0), off(k1, 0, hgt), off(k0, 0, hgt)], uv = [[u0, 0], [u1, 0], [u1, hgt], [u0, hgt]], G = [off(k0, 0.1, hgt), off(k1, 0.1, hgt), off(k1, 0.1, hgt + 0.22), off(k0, 0.1, hgt + 0.22)], Rf = [off(k0, 0.1, hgt + 0.22), off(k1, 0.1, hgt + 0.22), off(k1, -2.4, hgt + 0.22), off(k0, -2.4, hgt + 0.22)], Bk = [off(k1, -2.4, 0), off(k0, -2.4, 0), off(k0, -2.4, hgt + 0.22), off(k1, -2.4, hgt + 0.22)]; for (const [Q, m, U] of [[F, M.stone, uv], [G, M.plain, null], [Rf, M.plain, null], [Bk, M.stone, uv]]) { const O = s > 0 ? [0, 1, 2, 3] : [1, 0, 3, 2]; q.quad(Q[O[0]], Q[O[1]], Q[O[2]], Q[O[3]], m, S, U && O.map(o => U[o])); } } }); b.box(s * 7.2, 0, -68.6, 4.4, 3.3, 4.6, M.stone, S, M.plain, S); b.box(s * 7.2, 3.3, -68.6, 4.7, 0.22, 4.9, M.plain, S); b.box(s * 27.6, 0, -57.4, 3.4, 2.9, 3.4, M.stone, S, M.plain, S); }
  b.box(0, 0, -69, 11, 0.7, 5, M.quay, S); b.box(0, 0, -65.9, 9, 0.35, 1.6, M.quay, S);
  // fountain basins
  b.box(0, 0, -46, 5.4, 0.16, 21, M.quay, S, M.plain, S); b.quad([-2.4, 0.17, -35.8], [2.4, 0.17, -35.8], [2.4, 0.17, -56.2], [-2.4, 0.17, -56.2], M.pool, [0.02, 0.1, 0.13]); for (const s of [-1, 1]) b.lathe(s * 9.6, 0, -40, [[2, 0], [2, 0.16], [1.8, 0.16]], 32, M.plain, S);
  for (const s of [-1, 1]) b.lathe(s * 9.6, 0.13, -40, [[1.8, 0], [0.001, 0.001]], 32, M.pool, [0.02, 0.1, 0.13]);
  // tower forecourt and Champ de Mars furniture: hedges, round flower beds, lamps
  for (const s of [-1, 1]) for (let i = 0; i < 9; i++) { const z = 16 + i * 9; if (i % 3 !== 2) b.lathe(s * 2.5, 0, z, [[0.75, 0], [0.75, 0.05], [0.62, 0.07]], 20, M.plain, S); if (i % 3 !== 2) for (let j = 0; j < 100; j++) { const a = j * 2.4, q = 0.6 * Math.sqrt(j / 100); b.ball(s * 2.5 + q * Math.sin(a), 0.085, z + q * Math.cos(a), 0.04, 0.045, 0.04, M.bloom, [[0.65, 0.05, 0.06], [0.75, 0.42, 0.04], [0.62, 0.12, 0.3], [0.7, 0.62, 0.5]][Math.floor(q * 6.6) % 4], 4); } }
  const lamp = (x, z) => { b.lathe(x, 0, z, [[0.05, 0], [0.03, 0.1], [0.016, 0.16], [0.013, 0.85], [0.04, 0.88], [0.05, 1.02], [0.001, 1.08]], 7, M.plain, K.dark); };
  for (const s of [-1, 1]) { for (let z = 14; z < 98; z += 6) lamp(s * 5.15, z); for (let z = -33; z > -60; z -= 5) lamp(s * 4.4, z); for (let x = 5; x < 80; x += 6) { lamp(s * x, R0 + 0.45); lamp(s * x, R1 - 0.45); } for (let i = 0; i < 4; i++) lamp(s * (bw - 0.1), R0 - 2 - i * 3.6); }
  for (const s of [-1, 1]) for (let z = 15; z < 96; z += 3) if (z % 6) { b.box(s * 5.35, 0.09, z, 0.12, 0.02, 0.42, M.plain, [0.1, 0.2, 0.1]); b.box(s * 5.42, 0.11, z, 0.02, 0.1, 0.42, M.plain, [0.1, 0.2, 0.1]); }
  // Ecole Militaire closes the park
  b.box(0, 0, 105, 26, 2.1, 4, M.wall, K.cream, M.zinc, K.zinc); b.box(0, 0, 104, 6, 2.9, 4.4, M.stone, S, M.zinc, K.zinc); b.lathe(0, 2.9, 104, [[2.1, 0], [1.9, 0.9], [1.2, 1.7], [0.5, 2.0], [0.45, 2.7], [0.001, 3.1]], 4, M.zinc, K.zinc); for (const s of [-1, 1]) b.box(s * 13, 0, 104, 4, 2.6, 5, M.wall, K.cream, M.zinc, K.zinc);
  // Invalides: gilded dome
  b.at(27, 0, 88, 0, q => { q.box(0, 0, 0, 9, 3.4, 9, M.stone, S, M.zinc, K.zinc); q.lathe(0, 3.4, 0, [[2.5, 0], [2.5, 2.2], [2.75, 2.3], [2.3, 2.5], [2.2, 3.3], [2.35, 3.4]], 24, M.stone, S); q.lathe(0, 6.8, 0, [[2.3, 0], [2.2, 0.9], [1.75, 1.8], [1.0, 2.5], [0.55, 2.7]], 28, M.gold, [0.85, 0.5, 0.1]); q.lathe(0, 9.5, 0, [[0.5, 0], [0.48, 0.8], [0.3, 1.1], [0.001, 2.6]], 12, M.gold, [0.85, 0.5, 0.1]); });
  // Pantheon on its hill, Notre-Dame towers
  b.at(58, 0, 265, 0, q => { q.box(0, 0, 0, 12, 7, 12, M.stone, S); q.lathe(0, 7, 0, [[3.4, 0], [3.4, 3], [3.7, 3.1], [3.2, 3.5], [3, 5], [1.8, 6.8], [0.7, 7.4], [0.6, 8.6], [0.001, 9.4]], 24, M.stone, S.map(v => v * 0.9)); }); b.at(88, 0, 235, 0.2, q => { for (const s of [-1, 1]) q.box(s * 1.5, 0, 0, 1.7, 7, 1.7, M.stone, S); q.box(0, 0, 4, 4.4, 4.2, 11, M.stone, S, M.zinc, K.zinc); });
  // Arc de Triomphe
  b.at(33, 0, -108, 0.35, q => { for (const s of [-1, 1]) q.box(s * 1.75, 0, 0, 1.5, 3.4, 2.4, M.plain, S); q.box(0, 3.1, 0, 5.0, 1.9, 2.4, M.plain, S); q.box(0, 4.6, 0, 5.3, 0.14, 2.7, M.plain, S); for (let i = -5; i < 6; i++) { const a = i / 6 * 1.0, x0 = Math.sin(a) * 1.0; q.box(x0, 2.1 + Math.cos(a) * 0.95, 0, 0.24, 0.4, 2.36, M.plain, S.map(v => v * 0.8)); } });
  // Sacre-Coeur on Montmartre
  b.lathe(80, 0, -262, [[46, 0], [30, 3.5], [14, 8.5], [6, 10], [0.01, 10.2]], 40, M.plain, [0.09, 0.13, 0.05]); b.at(80, 9.6, -262, 0.2, q => { const T = [0.85, 0.83, 0.78]; q.box(0, 0, 0, 5, 3.6, 6, M.stone, T); const dome = (x, z, r, y, h) => q.lathe(x, y, z, [[r, 0], [r, h * 0.35], [r * 1.05, h * 0.42], [r * 0.98, h * 0.6], [r * 0.62, h * 0.84], [r * 0.25, h * 0.94], [r * 0.2, h * 1.08], [0.001, h * 1.2]], 18, M.plain, T); dome(0, 0, 1.5, 3.4, 5); for (const x of [-1, 1]) for (const z of [-1, 1]) dome(x * 1.9, z * 2, 0.75, 3.2, 2.6); q.box(0, 0, -4.5, 1.3, 8, 1.3, M.stone, T); });
  // modern skylines
  b.era = 2; b.box(-36, 0, 196, 5.2, 21, 3.4, M.glass, [0.035, 0.034, 0.04]); const r = rng(9); for (let i = 0; i < 17; i++) { const x = -34 - i * 3.3 + 4 * r(), z = -335 - 26 * r(), h = 9 + 13 * r() * (1 - Math.abs(i - 8) / 14); b.box(x, 0, z, 2.6 + 2 * r(), h, 3, M.glass, [0.06 + 0.05 * r(), 0.09 + 0.05 * r(), 0.13 + 0.05 * r()]); } b.box(-50, 0, -330, 1.7, 11, 6, M.glass, [0.5, 0.5, 0.5]); b.box(-58, 0, -330, 1.7, 11, 6, M.glass, [0.5, 0.5, 0.5]); b.box(-54, 9.4, -330, 9.7, 1.7, 6, M.glass, [0.5, 0.5, 0.5]);
  // 1889: machine hall, domed palace, pavilions, flags
  b.era = 1; const vault = (x, z, w, h, d, c) => { const n = 18; for (let i = 0; i < n; i++) { const a = i / n * PI, e = (i + 1) / n * PI, P2 = (q, zz) => [x + w / 2 * Math.cos(q), h * Math.pow(Math.sin(q), 0.8), zz], N1 = [Math.cos((a + e) / 2), Math.sin((a + e) / 2), 0]; b.quad(P2(a, z + d / 2), P2(a, z - d / 2), P2(e, z - d / 2), P2(e, z + d / 2), M.glass, c, null, N1); for (const s of [-1, 1]) b.quad(P2(a, z + s * d / 2), P2(e, z + s * d / 2), [x + w / 2 * Math.cos(e), 0, z + s * d / 2], [x + w / 2 * Math.cos(a), 0, z + s * d / 2], M.glass, c, null, [0, 0, s]); } };
  vault(0, 92, 25, 4.6, 7, [0.42, 0.40, 0.34]); b.box(0, 0, 86, 7, 3, 5, M.stone, S); b.lathe(0, 3, 86, [[2.9, 0], [2.9, 1], [3.1, 1.1], [2.8, 2.4], [1.9, 3.9], [0.8, 4.7], [0.6, 5.5], [0.001, 7]], 24, M.gold, [0.32, 0.36, 0.3]);
  for (const s of [-1, 1]) { for (const [x, z, w] of [[9.4, 23, 5], [9.4, 40, 6], [9.4, 58, 5], [15, -36, 4], [21, -43, 5]]) { b.box(s * x, 0, z, w, 1.5, 3.6, M.stone, [0.62, 0.4, 0.25], M.zinc, K.zinc); b.lathe(s * x, 1.5, z, [[1.3, 0], [1.4, 0.5], [1.2, 1.2], [0.6, 1.8], [0.12, 2.1], [0.001, 3]], 16, M.gold, s > 0 ? [0.12, 0.3, 0.4] : [0.45, 0.16, 0.1]); } }
  const flag = (x, z, h, s = 1, dir = 1) => { b.limb([x, 0, z], [x, h, z], 0.035 * s, 0.022 * s, M.plain, [0.5, 0.42, 0.3], 6); b.ball(x, h, z, 0.05 * s, 0.05 * s, 0.05 * s, M.gold, [0.8, 0.5, 0.12], 6); const n = 9, w = 1.15 * s, q = 0.72 * s; for (let i = 0; i < n; i++) { const c = [[0.03, 0.08, 0.36], [0.8, 0.77, 0.7], [0.62, 0.03, 0.045]][Math.floor(i / 3)], a = i / n, e = (i + 1) / n; b.quad([x + dir * a * w, h - 0.06 - q, z], [x + dir * e * w, h - 0.06 - q, z], [x + dir * e * w, h - 0.06, z], [x + dir * a * w, h - 0.06, z], M.flag, c, [[a, 0], [e, 0], [e, 1], [a, 1]], [0, 0.25, -1]); } };
  for (const s of [-1, 1]) { for (let i = 0; i < 5; i++) flag(s * 3.7, -34 - i * 6.2, 2.7, 1.25, -1); for (let i = 0; i < 4; i++) flag(s * (bw + 0.12), R0 - 2 - i * 3.6, 1.7, 0.9, -1); for (let i = 0; i < 6; i++) flag(s * (6 + i * 4.4), R0 + 0.9, 1.8, 1, -1); }
}
// balloon and boats
function balloon() { const b = new Build(); b.era = 1; const p = []; for (let i = 0; i <= 22; i++) { const a = i / 22 * PI; p.push([Math.max(1e-3, Math.sin(a) * (1.9 - 0.45 * Math.pow(1 - i / 22, 2.2) * 2)), -Math.cos(a) * 2.15]); } b.lathe(0, 0, 0, p, 48, M.cloth, null, { stripes: [[0.62, 0.07, 0.05], [0.62, 0.07, 0.05], [0.62, 0.07, 0.05], [0.82, 0.68, 0.42], [0.82, 0.68, 0.42], [0.82, 0.68, 0.42]] }); b.lathe(0, 0, 0, [[1.93, -0.16], [1.95, 0], [1.93, 0.16]], 48, M.gold, [0.7, 0.45, 0.12]); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; b.limb([1.05 * Math.sin(a), -1.72, 1.05 * Math.cos(a)], [0.26 * Math.sin(a), -3.1, 0.26 * Math.cos(a)], 0.014, 0.014, M.plain, K.dark, 4); } b.lathe(0, -3.5, 0, [[0.001, 0], [0.26, 0.02], [0.31, 0.42], [0.27, 0.42], [0.24, 0.1]], 14, M.plain, [0.22, 0.12, 0.05]); for (const s of [-1, 1]) { b.limb([s * 0.1, -3.4, 0], [s * 0.1, -2.95, 0], 0.075, 0.06, M.cloth, [0.05, 0.05, 0.08], 8); b.ball(s * 0.1, -2.88, 0, 0.055, 0.065, 0.055, M.cloth, K.skin, 8); } return b; }
function boat(old) {
  const b = new Build(); b.era = old ? 1 : 2; const c = old ? [0.10, 0.06, 0.035] : [0.72, 0.72, 0.70], n = 14, half = u => 0.52 * Math.pow(1 - Math.pow(Math.abs(u), 3.2), 0.6);
  for (let i = 0; i < n; i++) { const u0 = i / n * 2 - 1, u1 = (i + 1) / n * 2 - 1, L = 3.1; for (const s of [-1, 1]) { const A = [u0 * L, 0, s * half(u0) * 0.8], B = [u1 * L, 0, s * half(u1) * 0.8], C = [u1 * L, 0.34, s * half(u1)], D = [u0 * L, 0.34, s * half(u0)]; if (s > 0) b.quad(A, B, C, D, M.plain, c); else b.quad(B, A, D, C, M.plain, c); } b.quad([u0 * L, 0.32, half(u0)], [u1 * L, 0.32, half(u1)], [u1 * L, 0.32, -half(u1)], [u0 * L, 0.32, -half(u0)], M.plain, [0.3, 0.2, 0.12]); }
  if (old) { b.box(0.2, 0.32, 0, 3, 0.36, 0.62, M.plain, [0.6, 0.5, 0.34]); b.limb([-0.5, 0.6, 0], [-0.5, 1.5, 0], 0.12, 0.11, M.plain, K.dark, 12); b.box(0.2, 0.68, 0, 3.5, 0.03, 0.85, M.plain, [0.6, 0.55, 0.45]); } else { b.box(-0.2, 0.32, 0, 4.2, 0.3, 0.76, M.glass, [0.05, 0.1, 0.14], M.plain, [0.6, 0.65, 0.68]); b.box(-0.2, 0.62, 0, 4.3, 0.03, 0.82, M.plain, [0.7, 0.7, 0.7]); for (let i = 0; i < 9; i++) for (const s of [-1, 1]) b.box(-1.9 + i * 0.4, 0.65, s * 0.2, 0.14, 0.13, 0.2, M.cloth, i % 2 ? [0.6, 0.1, 0.06] : [0.1, 0.2, 0.4]); b.box(2.2, 0.32, 0, 0.5, 0.42, 0.5, M.glass, [0.05, 0.1, 0.14], M.plain, [0.7, 0.7, 0.7]); }
  return b;
}

// ---------- trees ----------
function branches(seed, lv = 2) { const b = new Build(), r = rng(seed); b.limb([0, -0.05, 0], [0, 0.62, 0], 0.075, 0.055, M.bark, K.bark, 6); const grow = (p, d, l, w, k) => { const q = [p[0] + d.x * l, p[1] + d.y * l, p[2] + d.z * l]; b.limb(p, q, w, w * 0.62, M.bark, K.bark, k > 1 ? 4 : 3); if (!k) return; const n = k > 1 ? 3 : 3; for (let i = 0; i < n; i++) { const a = r() * TAU, e = d.clone().add(V3(Math.cos(a) * 0.75, 0.12 + 0.25 * r(), Math.sin(a) * 0.75)).normalize(); grow(q, e, l * (0.62 + 0.2 * r()), w * 0.6, k - 1); } }; for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + r(); grow([0, 0.58, 0], V3(Math.cos(a) * 0.55, 0.9, Math.sin(a) * 0.55).normalize(), 0.42, 0.042, lv); } return b; }
function leaves(n, size, seed) {
  const b = new Build(), r = rng(seed), lump = Array.from({ length: 9 }, (_, i) => { const a = i * 2.4, y = 1 - (i + 0.5) / 9 * 1.7; return V3(Math.cos(a) * Math.sqrt(1 - Math.min(1, y * y)), y, Math.sin(a) * Math.sqrt(1 - Math.min(1, y * y))); });
  for (let i = 0; i < n; i++) { const L = lump[i % 9], q = V3(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1).normalize(), c = L.clone().multiply(V3(0.42, 0.42, 0.42)).addScaledVector(q, 0.32 + 0.07 * r()).add(V3(0, 1.22, 0)), out = c.clone().sub(V3(0, 1.1, 0)), k = clamp(out.length() / 0.72), nn = out.clone().normalize().multiplyScalar(0.65).addScaledVector(q, 0.6).normalize(), face = nn.clone().add(V3(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(1.1)).normalize(), u = V3(r() - 0.5, r() - 0.5, r() - 0.5).cross(face).normalize(), v = face.clone().cross(u), s = size * (0.7 + 0.6 * r()), P = (x, y) => [c.x + (u.x * x + v.x * y) * s, c.y + (u.y * x + v.y * y) * s, c.z + (u.z * x + v.z * y) * s], g = (0.42 + 0.68 * k * k) * (0.8 + 0.4 * r()) * (0.72 + 0.35 * clamp(c.y - 0.6)), y = r(); b.cc = [c.x, c.y, c.z]; b.quad(P(-0.5, -0.5), P(0.5, -0.5), P(0.5, 0.5), P(-0.5, 0.5), M.leaf, [K.leaf[0] * g * (0.8 + 0.7 * y), K.leaf[1] * g * (0.9 + 0.25 * y), K.leaf[2] * g], [[i, 0], [i + 1, 0], [i + 1, 1], [i, 1]], [nn.x, nn.y, nn.z]); }
  b.cc = null; return b;
}
function treeSpots() {
  const near = [], far = [], r = rng(5), add = (x, z, s) => { const o = [x + (r() - 0.5) * 0.3, z + (r() - 0.5) * 0.3, s * (0.88 + 0.26 * r()), r() * TAU]; (Math.min(Math.hypot(x, z - 84), Math.hypot(x, z + 86)) < 46 ? near : far).push(o); };
  for (const s of [-1, 1]) {
    for (let z = 13; z < 98; z += 2.05) for (const x of [6.7, 8.7, 10.7]) add(s * x, z, 1.18); for (let z = -11; z < 11; z += 2.4) for (const x of [9.2, 11.5]) if (r() < 0.85) add(s * x, z, 1.1);
    for (let x = 4.6; x < 100; x += 2.1) { if (x > 13) add(s * x, R0 + 1.9, 0.95); if (x > 11) add(s * x, R1 - 1.6, 1.0); if (x > 13) add(s * x, R0 + 4, 0.9); }
    for (let i = 0; i < 90; i++) { const x = 5.6 + r() * 19, z = -34 - r() * 27; if (Math.hypot(x - 9.6, z + 40) < 3 || z < -46 - (26 - x) * 0.9) continue; add(s * x, z, 1.1 + 0.35 * r()); }
    for (let z = -60; z < -33; z += 2.3) add(s * 5.4, z, 0.95);
    for (let i = 0; i < 330; i++) { const z = -330 + r() * 660, x = 16 + r() * 85; if (inTroc(x, z) || (z < R0 + 3 && z > R1 - 3)) continue; add(s * x, z, 1.3); }
  }
  return [near, far];
}

// ---------- people and cars ----------
function person(kind) { const b = new Build(); b.era = kind ? 1 : 2; const w = [1, 1, 1];
  if (kind === 1) { b.lathe(0, 0, 0, [[0.085, 0], [0.075, 0.03], [0.04, 0.09], [0.022, 0.105], [0.034, 0.135], [0.012, 0.15]], 12, M.cloth, w); b.ball(0, 0.17, 0, 0.019, 0.022, 0.019, M.cloth, K.skin, 6); b.lathe(0, 0.18, 0, [[0.04, 0], [0.02, 0.006], [0.017, 0.022], [0.001, 0.025]], 10, M.cloth, [0.6, 0.5, 0.35]); b.limb([0.03, 0.12, 0.02], [0.03, 0.25, 0.02], 0.003, 0.003, M.plain, K.dark, 4); b.lathe(0.03, 0.225, 0.02, [[0.1, 0], [0.075, 0.03], [0.035, 0.045], [0.001, 0.05]], 12, M.cloth, null, { stripes: [[0.85, 0.75, 0.6], [0.85, 0.75, 0.6], w, w] }); }
  else { for (const s of [-1, 1]) b.limb([s * 0.014, 0, 0], [s * 0.013, 0.08, 0], 0.011, 0.014, M.cloth, kind ? K.dark : [0.06, 0.08, 0.14], 4); b.lathe(0, 0.07, 0, [[0.032, 0], [0.028, 0.03], [0.034, 0.07], [0.012, 0.088]], 7, M.cloth, w, { sz: 0.75 }); for (const s of [-1, 1]) b.limb([s * 0.038, 0.142, 0], [s * 0.045, 0.082, 0.008], 0.011, 0.008, M.cloth, w, 4); b.ball(0, 0.175, 0, 0.018, 0.021, 0.019, M.cloth, K.skin, 6); if (kind) b.lathe(0, 0.188, 0, [[0.03, 0], [0.018, 0.003], [0.018, 0.035], [0.001, 0.036]], 9, M.cloth, K.dark); else b.ball(0, 0.183, -0.004, 0.02, 0.018, 0.02, M.cloth, [0.09, 0.05, 0.03], 6); } return b; }
function crowd(seed, dense) { const r = rng(seed), o = [], add = (x, z, dx, dz) => { const v = (r() < 0.25 ? 0 : 0.09 + 0.09 * r()) * (r() < 0.5 ? -1 : 1); o.push([x, z, dx * v, dz * v, 1.45 + 0.35 * r(), r(), r()]); };
  for (let i = 0; i < 150 * dense; i++) add((r() < 0.5 ? -1 : 1) * (4.3 + 0.75 * r()), 12 + 84 * r(), 0, 1); for (let i = 0; i < 40 * dense; i++) add((r() - 0.5) * 11, 9.2 + 1.8 * r(), 1, 0); for (let i = 0; i < 50 * dense; i++) { const x = (r() - 0.5) * 2.6, z = 12 + 76 * r(); add(x, z, 0.02, 0.25); }
  for (let i = 0; i < 130 * dense; i++) add((r() < 0.5 ? -1 : 1) * (3.0 + 1.25 * r()), -33 - 31 * r(), 0, 1); for (let i = 0; i < 36 * dense; i++) add((r() < 0.5 ? -1 : 1) * (1.55 + 0.35 * r()), lerp(R0, R1, r()), 0, 1); for (let i = 0; i < 70 * dense; i++) add((r() - 0.5) * 13, -9 + 18 * r(), 0.7, 0.7); for (let i = 0; i < 40 * dense; i++) add((r() - 0.5) * 8, -58.5 - 6 * r(), 1, 0.2); return o; }
function car() { const b = new Build(); b.era = 2; b.box(0, 0.05, 0, 0.44, 0.09, 0.2, M.cloth, [1, 1, 1]); b.box(-0.02, 0.14, 0, 0.25, 0.075, 0.17, M.plain, K.dark, M.cloth, [1, 1, 1]); for (const x of [-0.14, 0.14]) b.box(x, 0, 0, 0.08, 0.08, 0.205, M.plain, K.dark); return b; }

// ---------- shaders ----------
const COMMON = /* glsl */`
uniform sampler2D uN; uniform vec3 uSun, uDisc, uZen, uMid, uHor, uGlow, uFog; uniform vec4 uCl; uniform float uT, uS, uSk, uSw, uDk; uniform vec2 uRes;
float eraAt(){ float y = gl_FragCoord.y / uRes.y, x = gl_FragCoord.x / uRes.x; return smoothstep(-.035, .035, x - uSw + .05 * sin(y * 7. + 1.) + .02 * sin(y * 23.)); }
vec3 sepia(vec3 c){ float e = eraAt(); return mix(c, dot(c, vec3(.3, .55, .15)) * vec3(1.20, .84, .50), .80 * e); }
vec3 skyBase(vec3 d){ float e = max(d.y, 0.) * uSk; vec3 c = mix(uHor, uMid, smoothstep(-.02, .125, e)); c = mix(c, uZen, smoothstep(.08, .34, e));
  float a = max(dot(normalize(d * vec3(1., .7, 1.)), normalize(uDisc * vec3(1., .7, 1.))), 0.); return c + uGlow * (pow(a, 6.) * .26 + pow(a, 48.) * .42) * smoothstep(.62, .0, e); }
`;
const SOFT = /* glsl */`
  { vec3 sc = shadowCoord.xyz / shadowCoord.w; sc.z += shadowBias; if (sc.x < 0. || sc.x > 1. || sc.y < 0. || sc.y > 1. || sc.z > 1.) return 1.;
    vec2 q = sc.xy * shadowMapSize, b = floor(q), f = q - b, px = 1. / shadowMapSize; vec3 wx = vec3(.5 * (1. - f.x) * (1. - f.x), .5 + f.x - f.x * f.x, .5 * f.x * f.x), wy = vec3(.5 * (1. - f.y) * (1. - f.y), .5 + f.y - f.y * f.y, .5 * f.y * f.y); float s = 0.;
    for (int j = 0; j < 3; j++) for (int i = 0; i < 3; i++) s += wx[i] * wy[j] * step(sc.z, unpackRGBAToDepth(texture2D(shadowMap, (b + (vec2(i, j) - 1.) + .5) * px)));
    vec2 ed = abs(sc.xy - .5); return mix(s, 1., smoothstep(.42, .5, max(ed.x, ed.y))); }
`;
const SHADOW = THREE.ShaderChunk.shadowmap_pars_fragment.replace(/(float getShadow\([^)]*\)\s*\{)/, '$1' + SOFT);
const VHEAD = /* glsl */`attribute float aM, aE; attribute vec3 aC; uniform float uT, uS, uWk;`;
const VBODY = /* glsl */`
  #ifdef USE_INSTANCING
    float hI = fract(sin(dot(instanceMatrix[3].xz, vec2(12.99, 78.23))) * 43758.5);
    if (aM == 5.) { float lf = smoothstep(hI * .35 + .12, hI * .35 + .62, uS); transformed = aC + (transformed - aC) * lf * (1. + .04 * sin(uT * 2.1 + aC.x * 9. + hI * 6.)); transformed.x += .012 * sin(uT * 1.7 + aC.y * 4. + hI * 6.) * aC.y; }
    if (aM == 12. && transformed.y < .075) transformed.z += sin(uT * 8. + hI * 6.28) * sign(transformed.x) * (.075 - transformed.y) * .55 * uWk;
  #endif
  if (aM == 11.) { transformed.z += sin(uv.x * 7. - uT * 6.5 + position.z) * uv.x * .17; transformed.y += sin(uv.x * 5. - uT * 5. + position.z * 2.) * uv.x * .05; }
`;
const FHEAD = /* glsl */`
varying vec3 vWP, vWN; varying vec2 vUv2; varying float vM, vE; uniform float uFr; vec3 gEmit; float gPk;
float hs(vec2 p){ p = fract(p * vec2(.1031, .1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float bx(float x, float a, float b, float w){ return smoothstep(a - w, a + w, x) * (1. - smoothstep(b - w, b + w, x)); }
`;
const ALBEDO = /* glsl */`
  { float er = eraAt(); if ((vE > .5 && vE < 1.5 && er < .5) || (vE > 1.5 && er >= .5)) discard;
    float m = floor(vM + .5); vec3 c = vColor, wn = normalize(vWN), V = normalize(vWP - cameraPosition); vec2 uv = vUv2; gEmit = vec3(0.); gPk = 0.; float px = max(length(dFdx(uv)), length(dFdy(uv))), w = 1. - uS, keep = 1.;
    vec4 a = texture2D(uN, vWP.xz * .045 + vWP.y * .03), f = texture2D(uN, vWP.xz * .37 + vWP.y * .21);
    if (m == 1.) { float id = hs(vec2(floor(uv.x / 1.8), 3.)); c *= mix(.80, 1.18, id) * mix(.86, 1.1, f.r); c = mix(c, c * vec3(1.05, .93, .80), a.g); float bu = fract(uv.x / 1.8) * 1.8; c *= 1. - .35 * smoothstep(.03, .0, min(bu, 1.8 - bu) - px * .5);
      float fl = uv.y / .36, fi = floor(fl), fy = fract(fl) * .36, wx = fract(uv.x / .3) * .3, k = smoothstep(.20, .07, px), o = max(.004, px * .6), g = step(.5, fi);
      float win = bx(wx, .092, .208, o) * bx(fy, .05, .29, o), fr = bx(wx, .072, .228, o) * bx(fy, .03, .315, o); float shop = (1. - g) * bx(fract(uv.x / .9) * .9, .08, .82, o) * bx(fy, .02, .27, o);
      float bal = max(step(1.5, fi) * step(fi, 2.5), step(4.5, fi) * step(fi, 5.5)) * bx(fy, .015, .11, o); float hw = hs(vec2(floor(uv.x / .3), fi));
      vec3 r = reflect(V, wn); r.y = abs(r.y); vec3 gl = vec3(.02, .025, .035); float W0 = mix(win * g, shop, 1. - g); vec3 cw = mix(c * 1.12, gl, W0); cw = mix(c, cw, max(fr, shop)); cw = mix(cw, vec3(.03, .03, .035), bal * .72 * (.5 + .5 * step(.5, fract(uv.x / .045)) * smoothstep(.03, .01, px) + .25)); cw *= 1. - .22 * smoothstep(.02, .0, fy); vec3 aw = hw > .6 ? vec3(.30, .035, .03) : hw > .3 ? vec3(.03, .12, .10) : vec3(.035, .06, .16); cw = mix(cw, aw, (1. - g) * bx(fy, .24, .33, o) * .9);
      vec3 av = c * mix(.66, .55, 1. - g); c = mix(av, cw, k); gEmit += skyBase(r) * .28 * W0 * k; c *= mix(.45, 1., smoothstep(-.2, 1.3, vWP.y)); }
    else if (m == 2.) { float s = smoothstep(.012 + px, .0, abs(fract(uv.x / .22) - .5) * .22) * smoothstep(.09, .03, px); c *= mix(.78, 1.22, a.r) * mix(.85, 1.15, f.g) * (1. - .3 * s); c = mix(c, vec3(.16, .17, .18), a.b * .35); vec3 r = reflect(V, wn); r.y = abs(r.y); gEmit += skyBase(r) * .10; }
    else if (m == 3.) { vec2 p = vWP.xz; float ax = abs(p.x), pw = max(length(dFdx(p)), length(dFdy(p))) , o = pw * .6 + .012; vec4 g2 = texture2D(uN, p * 1.3), g3 = texture2D(uN, p * .012 + .3);
      vec3 sand = vec3(.44, .335, .205) * mix(.82, 1.12, f.r) * mix(.9, 1.1, g2.a), road = vec3(.085, .085, .09) * mix(.8, 1.2, f.g), pave = vec3(.34, .29, .225) * mix(.85, 1.12, f.b);
      float stripe = smoothstep(-.15, .15, sin(p.y * 2.6)); vec3 gr = mix(vec3(.055, .145, .018), vec3(.095, .200, .028), stripe * .55 + .5 * (a.r - .3)) * mix(.72, 1.25, g2.a) * mix(1., .62 + .8 * texture2D(uN, p * vec2(7.3, 3.1)).a, smoothstep(.05, .01, pw)) * mix(.8, 1.2, f.g);
      float lawnA = bx(p.y, 12.4, 97., o) * (1. - smoothstep(3.95 - o, 3.95 + o, ax)) * (1. - bx(mod(p.y - 12.4, 27.), 25.4, 27.6, o)); float side = bx(p.y, 12.4, 97., o) * bx(ax, 5.9, 11.4, o); vec3 park = mix(sand, gr, max(lawnA, side * (.55 + .35 * smoothstep(.35, .6, a.g))));
      float bord = bx(ax, 3.72, 3.95, o) * lawnA; park = mix(park, gr * .72, bord);
      float gd = bx(p.y, -11.5, 11.5, o) * bx(ax, 7.8, 12.6, o) * smoothstep(.0, .3, sin(p.y * .55) + 1.15); vec3 fore = mix(pave, gr, gd); fore *= 1. - .18 * max(1. - smoothstep(.0, .03 + pw, abs(fract(p.x / .8) - .5) * .8), 1. - smoothstep(.0, .03 + pw, abs(fract(p.y / .8) - .5) * .8)) * smoothstep(.2, .05, pw);
      vec3 cty = mix(road, pave, .22 + .3 * a.r); float quai = bx(p.y, -14.5, -11.6, o) + bx(p.y, -33., -29.5, o); float lane = bx(abs(p.y + 12.9), .0, 1.1, o) + bx(abs(p.y + 31.4), .0, 1.1, o); vec3 q0 = mix(pave, road, lane); q0 += .4 * lane * smoothstep(.03 + o, .0, min(abs(p.y + 12.9), abs(p.y + 31.4))) * step(.5, fract(p.x / 1.2));
      c = cty; c = mix(c, park, step(ax, 11.6) * step(11.5, p.y) * step(p.y, 98.)); c = mix(c, fore, step(ax, 13.2) * step(abs(p.y), 11.6)); c = mix(c, q0, clamp(quai, 0., 1.));
      float tz = step(p.y, -33.) * step(-66.5, p.y) * step(ax, 31.); float wk = bx(ax, 2.6, 4.7, o) + bx(abs(length(vec2(ax - 9.6, p.y + 40.)) - 2.4), -1., .45, o) + smoothstep(-57.5 + o, -57.5 - o, p.y) + bx(ax + p.y * .3 , -8., -7., o); c = mix(c, mix(gr, sand * vec3(1., .97, .93), clamp(wk, 0., 1.)), tz);
      c *= mix(.86, 1.1, g3.r); keep = 1. - .55 * clamp(tz * wk + step(11.5, p.y) * step(ax, 11.6) * (1. - max(lawnA, side)), 0., 1.) * smoothstep(.3, .6, f.g) - .7 * clamp(lane, 0., 1.) * step(abs(p.y + 22.), 11.6); }
    else if (m == 4. || m == 13.) { vec2 p = vWP.xz; float D = length(vWP - cameraPosition), far = 1. / (1. + D * .018); vec2 n1 = texture2D(uN, p * vec2(.10, .22) + uT * vec2(.010, .013)).rg + texture2D(uN, p * vec2(.31, .6) - uT * vec2(.016, .021)).gb - 1.; vec3 nn = normalize(vec3(n1.x * .16 * far, 1., n1.y * .26 * far)), r = reflect(V, nn); r.y = abs(r.y) + .02; float fre = .06 + .94 * pow(1. - max(dot(-V, nn), 0.), 4.);
      vec3 deep = mix(vec3(.030, .062, .085), vec3(.012, .085, .095), uS) * (m == 13. ? 1.5 : 1.); gEmit = mix(deep, skyBase(normalize(r)) * .85, clamp(fre, 0., .8)); float sp = pow(max(dot(normalize(r), uSun), 0.), 220.); gEmit += uGlow * sp * 2.; vec3 r2 = normalize(vec3(r.x, r.y * .55, r.z)); gEmit += uGlow * .22 * pow(max(dot(r2, normalize(uDisc * vec3(1., .55, 1.))), 0.), 24.) * smoothstep(.45, .7, texture2D(uN, p * vec2(.5, 1.7) + uT * .02).r);
      float ed = m == 13. ? .0 : min(-14.5 - p.y, p.y + 29.5); vec2 q = p * .55; vec4 pl = texture2D(uN, q * .22), pf = texture2D(uN, q * .9); float ice = smoothstep(.0, .10, w * (m == 13. ? 1.4 : .98 - .125 * ed) - .16 - .62 * pl.r + .12 * pf.g); float crack = smoothstep(.0, .05, abs(texture2D(uN, q * .5 + 3.).g - .5)); vec3 ic = mix(vec3(.30, .44, .55), vec3(.66, .74, .82), smoothstep(.3, .7, pf.r)) * mix(.62, 1., crack); c = ic * ice; gEmit *= 1. - ice * .85; keep = 0.; }
    else if (m == 5.) {
      if (px < .22 && uv.y + uv.x != 0.) { vec2 g = vec2(fract(uv.x), uv.y) * 4., id = floor(g); float hit = 0.; for (int yy = -1; yy <= 1; yy++) for (int xx = -1; xx <= 1; xx++) { vec2 cc = id + vec2(xx, yy); if (cc.x < 0. || cc.y < 0. || cc.x > 3. || cc.y > 3. || length(cc - 1.5) > 2.05) continue; float h = hs(cc + floor(uv.x) * 5.7), an = h * 6.28; vec2 d = g - cc - .5 - .3 * (vec2(h, fract(h * 13.7)) - .5); d = mat2(cos(an), sin(an), -sin(an), cos(an)) * d; float q = length(d * vec2(1.15, 2.) ) ; if (q < .86 && h + .01 > hit) hit = h + .01; } if (hit == 0.) discard; c *= .72 + .6 * hit; }
      c *= mix(vec3(1.5, 1.35, 1.1), vec3(1.), smoothstep(.3, .9, uS)) * mix(.85, 1.2, a.r); gEmit += c * uGlow * pow(max(dot(V, uSun), 0.), 3.) * .7; keep = .8; }
    else if (m == 7.) { float o = max(.006, px * .6), k = smoothstep(.3, .08, px), cl = bx(fract(uv.x / .62) * .62, .17, .45, o) * bx(vWP.y, .3, 1.98, .02 + o); c = mix(c * .82, mix(c, c * .22, cl), k); c *= mix(.85, 1.1, f.r); }
    else if (m == 8.) { vec3 r = reflect(V, wn); r.y = abs(r.y); gEmit += vColor * (skyBase(r) * .7 + uGlow * pow(max(dot(r, uSun), 0.), 10.) * 1.8); }
    else if (m == 9.) { vec3 r = reflect(V, wn); r.y = abs(r.y); float g = max(smoothstep(.06, .03, abs(fract(uv.x / .5) - .5) * .5), smoothstep(.05, .02, abs(fract(uv.y / .45) - .5) * .45)) * smoothstep(.4, .1, px); gEmit += skyBase(r) * .30 * (1. - .5 * g); c *= 1. + .6 * g; }
    else if (m == 10.) { float ry = floor(uv.y / .14), ux = fract(uv.x / .42 + .5 * mod(ry, 2.)) * .42; float j = min(min(ux, .42 - ux), min(fract(uv.y / .14), 1. - fract(uv.y / .14)) * .14); c *= mix(.8, 1.12, f.r) * mix(.85, 1.15, hs(vec2(floor(uv.x / .42 + .5 * mod(ry, 2.)), ry))) * (1. - .35 * (1. - smoothstep(.0, .012 + px, j)) * smoothstep(.1, .02, px)); }
    else if (m == 11.) { gEmit += c * .16; keep = 0.; }
    else if (m == 12.) { keep = 0.; }
    else if (m == 14.) { c = mix(vec3(.16, .11, .07), c, smoothstep(.3, .8, uS)); keep = 1.; }
    else c *= mix(.88, 1.1, f.r);
    float sn = smoothstep(.0, .22, w * 1.32 - .22 - .62 * (.6 * a.r + .4 * f.g)) * smoothstep(.25, .72, wn.y + .18 * (f.r - .5)); if (m == 6.) sn = w * smoothstep(.1, .7, wn.y) * .9; if (m == 1.) sn = 0.; sn *= keep;
    vec3 sc = vec3(.70, .755, .84) * mix(.86, 1.06, texture2D(uN, vWP.xz * .16).r); c = mix(c, sc, sn); gEmit *= 1. - sn; if (sn > .01) gEmit += vec3(.5, .7, 1.) * .5 * step(.987, hs(floor(vWP.xz * 34.))) * sn * smoothstep(.02, .008, max(length(dFdx(vWP.xz)), length(dFdy(vWP.xz)))); diffuseColor.rgb = c; }
`;
const FOGF = /* glsl */`
  { vec3 v = vWP - cameraPosition; float d = length(v); v /= d; float low = exp(-max(vWP.y, 0.) * uFog.z), n = texture2D(uN, vWP.xz * .011 + uT * .002).r; float k = 1. - exp(-pow(max(d - uFog.y, 0.) * uFog.x * (.6 + .7 * low * (.6 + .8 * n)), 1.15));
    outgoingLight = mix(outgoingLight, skyBase(normalize(vec3(v.x, .012, v.z))) * .94, clamp(k, 0., .985)); outgoingLight = sepia(outgoingLight); }
`;
function surface(U, key) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: key === 'leaf' ? THREE.DoubleSide : THREE.FrontSide }); if (key === 'solid') m.side = THREE.DoubleSide; m.customProgramCacheKey = () => 'paris-' + key;
  m.onBeforeCompile = s => { Object.assign(s.uniforms, U);
    s.vertexShader = VHEAD + 'varying vec3 vWP, vWN; varying vec2 vUv2; varying float vM, vE;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VBODY).replace('#include <project_vertex>', `#include <project_vertex>
      vec4 wp4 = vec4(transformed, 1.); vec3 wn3 = objectNormal;
      #ifdef USE_INSTANCING
        wp4 = instanceMatrix * wp4; wn3 = mat3(instanceMatrix) * wn3;
      #endif
      vWP = (modelMatrix * wp4).xyz; vWN = mat3(modelMatrix) * wn3; vUv2 = uv; vM = aM; vE = aE;`);
    s.fragmentShader = COMMON + FHEAD + s.fragmentShader.replace('#include <shadowmap_pars_fragment>', SHADOW).replace('#include <color_fragment>', '#include <color_fragment>\n' + ALBEDO.replace(/vColor/g, 'diffuseColor.rgb'))
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n' + (key === 'leaf' ? 'normal = normalize(vNormal);' : '')).replace('#include <opaque_fragment>', 'outgoingLight += gEmit;\n' + FOGF + '#include <opaque_fragment>'); };
  return m;
}
function depthMat(U) { const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); m.side = THREE.DoubleSide; m.customProgramCacheKey = () => 'paris-depth'; m.onBeforeCompile = s => { Object.assign(s.uniforms, U); s.vertexShader = VHEAD.replace(';', ';') + '\n' + s.vertexShader.replace('#include <uv_vertex>', '').replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VBODY); }; return m; }
const SKYF = COMMON + /* glsl */`varying vec3 vD;
void main(){ vec3 d = normalize(vD), c = skyBase(d); float e = max(d.y, 0.), az = atan(d.x, -d.z); if (d.z > 0.) az = atan(-d.x, d.z) + 5.;
  float a = acos(clamp(dot(d, uDisc), -1., 1.)); c += vec3(1., .62, .24) * uDk * (.42 * exp(-a * 11.) + .5 * exp(-a * 28.));
  // cumulus: billows on two scales, lit from the Sun's side, thin high veil above
  vec2 p = vec2(az * 1.35 + uT * .0022, e * 2.5); vec2 q = p + .035 * (texture2D(uN, p * 1.7).rg - .5); float b1 = texture2D(uN, q * .62 + uCl.zw).r, b2 = texture2D(uN, q * 1.7 + .2).g, b3 = texture2D(uN, q * 4.6 + .6).b; float n = b1 * .62 + b2 * .26 + b3 * .12; float band = smoothstep(.015, .05, e) * (1. - smoothstep(.09, .24, e * uSk)); float dn = n - mix(1.0, .475, band); float m = smoothstep(.0, .075, dn);
  vec2 sd = vec2(sign(dot(cross(vec3(0., 1., 0.), d), uDisc)) * -.03, .045); vec2 qq = q + sd; float n2 = texture2D(uN, qq * .62 + uCl.zw).r * .62 + texture2D(uN, qq * 1.7 + .2).g * .26 + b3 * .12; float li = clamp(.5 + (n - n2) * 5.5, 0., 1.);
  vec3 lit = mix(uMid * .75 + uHor * .30, uHor * .62 + uGlow * .52 + .16, li); c = mix(c, lit, m * uCl.x * (1. - .25 * smoothstep(.12, .0, e)));
  float ci = texture2D(uN, vec2(az * .5 + uT * .001, e * 3.4 + az * .3)).r; c = mix(c, uMid * 1.2 + uHor * .1, smoothstep(.45, .95, ci) * uCl.y * .8 * smoothstep(.1, .25, e));
  c = mix(c, vec3(9., 5.6, 2.3), uDk * smoothstep(.0285, .0255, a)); gl_FragColor = vec4(sepia(c), 1.); }`;

const L3 = a => new THREE.Color(...a);
const LOOK = {
  summer: { sunC: [1.0, 0.79, 0.54], sunI: 7.2, up: [0.42, 0.55, 0.80], dn: [0.34, 0.26, 0.15], amb: 2.0, zen: [0.012, 0.062, 0.200], mid: [0.085, 0.250, 0.500], hor: [1.02, 0.83, 0.60], glow: [1.0, 0.56, 0.22], fog: [0.0027, 55, 0.30], cl: 0.92, ci: 0.35 },
  winter: { sunC: [1.0, 0.80, 0.64], sunI: 4.3, up: [0.46, 0.58, 0.82], dn: [0.38, 0.42, 0.52], amb: 1.55, zen: [0.070, 0.128, 0.210], mid: [0.215, 0.300, 0.405], hor: [0.68, 0.62, 0.61], glow: [0.62, 0.45, 0.40], fog: [0.0046, 45, 0.20], cl: 0.55, ci: 0.6 },
  sun: { sunC: [1.0, 0.62, 0.30], sunI: 7.0, up: [0.52, 0.52, 0.70], dn: [0.40, 0.28, 0.16], amb: 2.3, zen: [0.014, 0.052, 0.170], mid: [0.130, 0.190, 0.340], hor: [1.0, 0.60, 0.30], glow: [1.15, 0.58, 0.20], fog: [0.0042, 40, 0.30], cl: 0.55, ci: 0.3 },
};

export function makeParis({ envMap } = {}) {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, W / H, 0.5, 900), sunDir = V3(0, 1, 0), S = (typeof window !== 'undefined' && window.SCALE) || 1, v = (x = 0) => ({ value: x });
  const U = { uN: v(noiseTex()), uSun: v(sunDir), uDisc: v(V3(0, 1, 0)), uZen: v(L3([0, 0, 0])), uMid: v(L3([0, 0, 0])), uHor: v(L3([0, 0, 0])), uGlow: v(L3([0, 0, 0])), uFog: v(V3()), uCl: v(new THREE.Vector4()), uT: v(), uS: v(1), uSk: v(1), uSw: v(2), uDk: v(), uWk: v(1), uFr: v(), uRes: v(new THREE.Vector2(Math.round(W * S), Math.round(H * S))) };
  const mS = surface(U, 'solid'), mL = surface(U, 'leaf'), dM = depthMat(U);
  const solid = (b, { mat = mS, cast = true } = {}) => { const m = new THREE.Mesh(b.geometry(), mat); m.castShadow = cast; m.receiveShadow = true; m.frustumCulled = false; if (cast) m.customDepthMaterial = dM; scene.add(m); return m; };
  const inst = (b, list, fn, { mat = mS, cast = true } = {}) => { const m = new THREE.InstancedMesh(b.geometry(), mat, list.length); m.castShadow = cast; m.receiveShadow = true; m.frustumCulled = false; if (cast) m.customDepthMaterial = dM; list.forEach((q, i) => fn(m, q, i)); scene.add(m); return m; };
  const cp = city(); solid(cp.near); solid(cp.mid, { cast: false }); const backs = [[solid(cp.pos, { cast: false }), -1], [solid(cp.neg, { cast: false }), 1]]; const mb = new Build(); monuments(mb); solid(mb);
  const gb = new Build(), Y = 0; gb.quad([-500, Y, 500], [500, Y, 500], [500, Y, R0], [-500, Y, R0], M.ground, K.stone); gb.quad([-500, Y, R1], [500, Y, R1], [500, Y, -500], [-500, Y, -500], M.ground, K.stone); gb.quad([-500, WATER, R0], [500, WATER, R0], [500, WATER, R1], [-500, WATER, R1], M.water, [0, 0, 0]); solid(gb, { cast: false });
  // trees
  const [near, far] = treeSpots(), O = new THREE.Object3D(), put = (m, [x, z, s, a], i) => { O.position.set(x, 0, z); O.rotation.set(0, a, 0); O.scale.setScalar(s); O.updateMatrix(); m.setMatrixAt(i, O.matrix); };
  const mids = far.filter(([x, z]) => Math.abs(x) < 46 && Math.abs(z) < 74), rest = far.filter(q => !mids.includes(q)), leafy = [], bare = [], trunks = [];
  const wood = (list, cast, full) => [8, 21].forEach((seed, h) => { const l = list.filter((_, i) => i % 2 === h); if (l.length) bare.push(inst(branches(seed, full ? 2 : 1), l, put, { cast })); });
  for (const [sd, l] of [[1, near.filter(q => q[1] > 0)], [-1, near.filter(q => q[1] <= 0)]]) { const n = bare.length, m = inst(leaves(320, 0.33, 3), l, put, { mat: mL }), k = inst(branches(8, 0), l, put); leafy.push(m); wood(l, true, true); trunks.push(k); [m, k, ...bare.slice(n)].forEach(o => { o.userData.side = sd; });
    const n2 = bare.length, m2 = inst(leaves(110, 0.46, 4), l, put, { mat: mL }), k2 = inst(branches(8, 0), l, put); leafy.push(m2); wood(l, true, false); trunks.push(k2); [m2, k2, ...bare.slice(n2)].forEach(o => { o.userData.side = -sd; }); } // lighter copies for the opposite view
  leafy.push(inst(leaves(110, 0.46, 4), mids, put, { mat: mL })); wood(mids, true, false); trunks.push(inst(branches(8, 0), mids, put));
  for (const [sd, l] of [[-1, rest.filter(q => q[1] > 0)], [1, rest.filter(q => q[1] <= 0)]]) { const m = inst(leaves(70, 0.56, 4), l, put, { mat: mL, cast: false }), n = bare.length; leafy.push(m); wood(l, false, false); m.userData.side = sd; bare.slice(n).forEach(o => { o.userData.side = sd; }); }
  // people, cars, boats, balloon
  const PAL = [[0.5, 0.05, 0.045], [0.04, 0.12, 0.32], [0.6, 0.36, 0.06], [0.05, 0.24, 0.18], [0.62, 0.58, 0.5], [0.24, 0.07, 0.18], [0.12, 0.26, 0.45], [0.62, 0.2, 0.08], [0.08, 0.08, 0.1]], DRESS = [[0.62, 0.5, 0.36], [0.42, 0.14, 0.12], [0.2, 0.27, 0.36], [0.6, 0.36, 0.3], [0.7, 0.64, 0.52], [0.22, 0.3, 0.2]], COAT = [[0.06, 0.055, 0.06], [0.14, 0.09, 0.06], [0.1, 0.11, 0.14]], col = new THREE.Color();
  const folk = (b, list, pal) => { const m = inst(b, list, (q, p, i) => q.setColorAt(i, col.setRGB(...pal[Math.floor(p[5] * pal.length)]))); return { m, set(t) { list.forEach(([x, z, dx, dz, s, , r2], i) => { const go = dx || dz; O.position.set(x + dx * (t - 14), go ? 0.006 * Math.abs(Math.sin(t * 8 + i)) : 0, z + dz * (t - 14)); O.rotation.set(0, go ? Math.atan2(dx, dz) : r2 * TAU, 0); O.scale.setScalar(s); O.updateMatrix(); m.setMatrixAt(i, O.matrix); }); m.instanceMatrix.needsUpdate = true; } }; };
  const now = folk(person(0), crowd(12, 1), PAL), past = crowd(33, 2.3), ladies = folk(person(1), past.filter((_, i) => i % 2), DRESS), gents = folk(person(2), past.filter((_, i) => !(i % 2)), COAT);
  const cr = rng(77), cars = Array.from({ length: 64 }, (_, i) => ({ x: (cr() - 0.5) * 150, z: i % 2 ? -12.9 : -31.4, s: i % 4 < 2 ? 1 : -1, v: 0.9 + 0.2 * (i % 4) })), cm = inst(car(), cars, (m, q, i) => m.setColorAt(i, col.setRGB(...[[0.6, 0.6, 0.6], [0.05, 0.05, 0.06], [0.45, 0.04, 0.03], [0.05, 0.12, 0.3], [0.7, 0.68, 0.62]][Math.floor(cr() * 5)])));
  const bN = [[-11, -19.6, 0.42, 1], [13, -24.4, -0.36, 1], [34, -19.8, 0.4, 1.1]].map(q => ({ q, m: solid(boat(false)) })), bO = [[8, -19.4, 0.3, 1], [-13, -24.6, -0.28, 1.05]].map(q => ({ q, m: solid(boat(true)) })), bal = solid(balloon()), bal2 = solid(balloon());
  // sky
  const sky = new THREE.Mesh(new THREE.SphereGeometry(300, 48, 32), new THREE.ShaderMaterial({ uniforms: U, side: THREE.BackSide, depthWrite: false, vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position = p.xyww; }', fragmentShader: SKYF })); sky.frustumCulled = false; sky.renderOrder = 3; scene.add(sky);
  const key = new THREE.DirectionalLight(0xffffff, 1), hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1), fill = new THREE.DirectionalLight(0xffffff, 0); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0005; key.shadow.normalBias = 0.05; scene.add(key, key.target, hemi, fill, fill.target);
  // soft sprites: falling snow and fountain jets
  const pr = rng(3), sprite = (n, vs, extra = {}) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(Array.from({ length: n * 3 }, () => pr())), 3)); g.setAttribute('aR', new THREE.BufferAttribute(new Float32Array(Array.from({ length: n }, () => pr())), 1)); const m = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { ...U, ...extra }, transparent: true, depthWrite: false, vertexShader: `attribute float aR; uniform float uT, uS; uniform vec2 uRes; varying float vA; ${vs}`, fragmentShader: COMMON + 'varying float vA; void main(){ vec2 p = gl_PointCoord - .5; float a = smoothstep(.5, .08, length(p)) * vA; if (a < .003) discard; gl_FragColor = vec4(sepia(uHor * .55 + .42), a); }' })); m.frustumCulled = false; m.renderOrder = 5; scene.add(m); return m; };
  const flakes = sprite(7000, `uniform vec3 uB; void main(){ vec3 B = vec3(34., 40., 46.), p = position * B; p.y -= uT * (1.5 + 1.1 * aR); p.x += .5 * sin(uT * .8 + aR * 40.) + uT * .45; p.z += .4 * cos(uT * .7 + aR * 60.); vec3 q = mod(p - cameraPosition + B * .5, B) - B * .5; vec4 mv = viewMatrix * vec4(cameraPosition + q, 1.); gl_Position = projectionMatrix * mv; float d = -mv.z; gl_PointSize = clamp((.05 + .06 * aR * aR) * projectionMatrix[1][1] * uRes.y * .5 / max(d, .1), .8 * uRes.y / 1080., uRes.y * .011); vec3 e = abs(q) / (B * .5); vA = (1. - smoothstep(.8, 1., max(e.x, max(e.y, e.z)))) * smoothstep(1.5, 4., d) * smoothstep(aR * .5, aR * .5 + .4, 1. - uS) * .8; }`, { uB: v(V3()) });
  const jets = sprite(2600, `uniform float uJ; void main(){ float j = floor(position.x * 20.), k = fract(uT * .72 + aR), s = mod(j, 2.) * 2. - 1., v0 = 3.1; float ph = position.z * 6.283; vec3 o; vec3 d; if (j < 16.) { o = vec3(s * 2.05, .2, -37.5 - floor(j * .5) * 2.4); d = vec3(-s * 1.15, 3.2, 0.); } else { o = vec3(s * 9.6, .2, -40.); d = vec3(cos(ph) * .5, 4.6, sin(ph) * .5); } float T = 2. * d.y / 4.6 * k * .95; vec3 p = o + d * T + vec3(0., -2.3 * T * T, 0.) + (position.yzx - .5) * .16 * (.3 + k); vec4 mv = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = max(1., (.07 + .12 * k) * projectionMatrix[1][1] * uRes.y * .5 / max(-mv.z, .1)); vA = .30 * smoothstep(.55, .95, uS) * smoothstep(0., .08, k) * (1. - smoothstep(.8, 1., k)); }`);
  // tint for the tower in 1889 and the bright edge of the sweep
  const quad = (blend, fs) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthTest: false, depthWrite: false, ...blend, vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: COMMON + fs })); m.frustumCulled = false; scene.add(m); return m; };
  const tint = quad({ blending: THREE.MultiplyBlending }, 'void main(){ gl_FragColor = vec4(mix(vec3(1.), vec3(1., .93, .80), eraAt()), 1.); }'), edge = quad({ blending: THREE.AdditiveBlending }, `float h(vec2 p){ return fract(sin(dot(p, vec2(12.9, 78.2))) * 43758.5); }
    void main(){ float y = gl_FragCoord.y / uRes.y, x = gl_FragCoord.x / uRes.x, d = x - uSw + .05 * sin(y * 7. + 1.) + .02 * sin(y * 23.), n = texture2D(uN, vec2(x * .5 - uT * .1, y * .7)).r; vec3 c = vec3(1., .68, .30) * (exp(-d * d * 1600.) * .42 + exp(-abs(d) * 11.) * .20 * n); vec2 g = vec2(x * .5625, y) * 46. + vec2(-uT * 5., uT * 2.), i = floor(g), f = fract(g) - .5; float r = h(i); c += vec3(1.6, 1.1, .5) * step(.72, r) * smoothstep(.13, .0, length(f - (vec2(r, h(i + 7.)) - .5) * .6)) * exp(-d * d * 90.); gl_FragColor = vec4(c, 1.); }`); tint.renderOrder = 50; edge.renderOrder = 51;

  // ---------- cameras: side +1 looks over the Champ de Mars at the tower, side -1 from the Trocadero ----------
  const TOP = 34.4, elev = (D, y0, y) => Math.atan2(y - y0, D), off = (py, T) => Math.atan((960 - py) / 960 * T);
  function pose(side, az, y0, fov, D, hP, py) { const T = Math.tan(rad(fov) / 2), a = rad(az), pitch = elev(D, y0, hP) - off(py, T); camera.fov = fov; camera.position.set(D * Math.sin(a) * side, y0, D * Math.cos(a) * side); const f = V3(-Math.sin(a) * side * Math.cos(pitch), Math.sin(pitch), -Math.cos(a) * side * Math.cos(pitch)); camera.lookAt(camera.position.clone().add(f)); camera.updateProjectionMatrix(); camera.updateMatrixWorld(); }
  function fit(y0, fov, pTop, pBase) { const T = Math.tan(rad(fov) / 2), want = off(pTop, T) - off(pBase, T); let a = 12, b = 260; for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (elev(m, y0, TOP) - elev(m, y0, 0) > want) a = m; else b = m; } return (a + b) / 2; }
  const wide = (side, az, y0, fov, pT, pB) => pose(side, az, y0, fov, fit(y0, fov, pT, pB), TOP, pT);
  const LEAN = [1, 0, 6.5, 50, 578, 1392]; wide(...LEAN); const discLean = V3((200 - 540) / 540, (960 - 700) / 960, 0.5).unproject(camera).sub(camera.position).normalize();
  const SUN = { hook: V3(-0.70, 0.40, 0.58), grow: V3(0.72, 0.42, -0.50), lean: V3(-0.86, 0.40, -0.30), winter: V3(-0.74, 0.38, 0.46), outro: V3(0.74, 0.42, -0.46) }; for (const k in SUN) SUN[k].normalize();

  function update(t) {
    const shot = t < 5 ? 'hook' : t < 13.2 ? 'grow' : t < 18.7 ? 'lean' : t < 23.4 ? 'winter' : 'outro', s = shot === 'lean' || shot === 'hook' || shot === 'outro' ? 1 : season(t);
    U.uT.value = t; U.uS.value = s; U.uSk.value = 1; U.uDk.value = 0; sunDir.copy(SUN[shot]); U.uDisc.value.copy(sunDir);
    let cz = 30;
    if (shot === 'hook') { const k = esin(prog(t, -1.2, 4.4)); wide(1, lerp(2.3, 0.7, k), lerp(3.1, 2.5, k), 50, lerp(612, 556, k), lerp(1378, 1402, k)); U.uSk.value = 0.95; cz = 34; }
    else if (shot === 'grow') { const k = eio(prog(t, 7.6, 11.5)), k2 = esin(prog(t, 7.9, 11.5)), kk = lerp(k, k2, 0.6), d0 = fit(9, 50, 575, 1390), dr = esin(prog(t, 10.8, 14.4)); pose(-1, lerp(-13, 9, kk) + 2 * dr, lerp(9, 29.2, kk), 50, d0 * Math.pow(28.5 / d0, kk), 34.32, lerp(575, 720, kk)); U.uSk.value = lerp(1.1, 1.15, kk); cz = lerp(-34, 12, kk); }
    else if (shot === 'lean') { wide(...LEAN); U.uDisc.value.copy(discLean); U.uDk.value = 1; U.uSk.value = 1.0; cz = 30; }
    else if (shot === 'winter') { const k = esin(prog(t, 18.2, 24)); wide(1, lerp(-17, -9, k), lerp(17, 13, k), 50, lerp(590, 566, k), lerp(1360, 1392, k)); U.uSk.value = 1.25; cz = 30; }
    else { const k = esin(prog(t, 22.8, 28.9)), d = esin(prog(t, 23, 33)); wide(-1, lerp(5.5, -3, k) - 0.6 * d, lerp(10, 15, k), 50, lerp(566, 584, k), lerp(1396, 1372, k)); U.uSk.value = 1.1; cz = -32; }
    U.uSw.value = t < 23.4 ? 3 : lerp(-0.25, 1.25, esin(prog(t, 25.2, 26.4))); const e89 = t >= 23.4 && t < 26.4, today = t < 23.4 || t > 25.2;
    // light
    const A = LOOK.winter, B = shot === 'lean' ? LOOK.sun : LOOK.summer, mx = k => (Array.isArray(A[k]) ? A[k].map((x, i) => lerp(x, B[k][i], s)) : lerp(A[k], B[k], s));
    U.uZen.value.setRGB(...mx('zen')); U.uMid.value.setRGB(...mx('mid')); U.uHor.value.setRGB(...mx('hor')); U.uGlow.value.setRGB(...mx('glow')); U.uFog.value.set(...mx('fog')); const so = { hook: [0.12, 0.36], grow: [0.52, 0.64], lean: [0.55, 0.7], winter: [0.12, 0.36], outro: [0.71, 0.42] }[shot]; U.uCl.value.set(mx('cl'), mx('ci'), ...so);
    key.color.setRGB(...mx('sunC')); key.intensity = mx('sunI') * (shot === 'hook' ? 0.88 : 1); hemi.color.setRGB(...mx('up')); hemi.groundColor.setRGB(...mx('dn')); hemi.intensity = mx('amb') * 1.35;
    fill.intensity = shot === 'lean' ? 1.5 : 0.5; fill.color.setRGB(0.7, 0.75, 0.95); fill.position.copy(camera.position).normalize().multiplyScalar(50).add(V3(0, 20, 0));
    key.target.position.set(0, 0, cz); key.position.copy(key.target.position).addScaledVector(sunDir, 160); const c = key.shadow.camera, w = 52; c.left = -w; c.right = w; c.top = w; c.bottom = -w; c.near = 40; c.far = 290; c.updateProjectionMatrix();
    const face = camera.position.z > 0 ? 1 : -1, on = m => !m.userData.side || m.userData.side === face; backs.forEach(([m, f]) => { m.visible = f === face; }); leafy.forEach(m => { m.visible = s > 0.12 && on(m); }); bare.forEach(m => { m.visible = s < 1 && on(m); }); trunks.forEach(m => { m.visible = s >= 1 && on(m); });
    // life
    now.m.visible = cm.visible = today; ladies.m.visible = gents.m.visible = bal.visible = bal2.visible = e89; if (today) { now.set(t); cars.forEach((q, i) => { O.position.set(q.x + q.s * q.v * (t - 14), 0.02, q.z + (q.z > -20 ? 1 : -1) * 0.45 * q.s); O.rotation.set(0, q.s > 0 ? 0 : PI, 0); O.scale.setScalar(1); O.updateMatrix(); cm.setMatrixAt(i, O.matrix); }); cm.instanceMatrix.needsUpdate = true; } if (e89) { ladies.set(t); gents.set(t); }
    const float = ({ q: [x, z, vx, sc], m }, t0) => { m.position.set(x + vx * (t - t0), WATER + 0.02 * Math.sin(t * 1.3 + x), z); m.rotation.set(0.012 * Math.sin(t * 1.1 + x), vx > 0 ? 0 : PI, 0); m.scale.setScalar(sc * 1.15); }; const t0 = shot === 'grow' ? 10 : shot === 'outro' ? 26 : 16; bN.forEach(b => { b.m.visible = today; float(b, t0); }); bO.forEach(b => { b.m.visible = e89; float(b, 24.5); });
    const u = t - 24.4; bal.position.set(11.5 - 0.35 * u, 23.2 + 0.42 * u, -13 + 0.1 * u); bal.rotation.y = 0.12 * u; bal.scale.setScalar(1.05); bal2.position.set(-13.5 - 0.2 * u, 14 + 0.3 * u, 34); bal2.rotation.y = 1 + 0.1 * u; bal2.scale.setScalar(0.8);
    flakes.visible = s < 0.99; jets.visible = s > 0.5 && camera.position.z < 0; tint.visible = e89; edge.visible = t > 25.15 && t < 26.45;
  }
  update(0); return { scene, camera, sunDir, update };
}
