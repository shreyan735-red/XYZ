// IT: the thing that stands still. A signed-distance body (spline limbs with elliptical sections, blended joins), meshed once per
// pose with surface nets, every vertex then projected onto the true surface. Feet at the origin, facing +z. No face, ever.
// makeIt({ envMap }) -> { group, pose(name), mesh, material, setLook({ dark, rim }), surface() }; makeItDots(pose, n, seed) -> { positions }
import { THREE, NOISE, rng, clamp, lerp } from './core.js';

// ---------- small vector helpers (plain arrays) ----------
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], sub = (a, b) => add(a, b, -1), mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]), norm = a => mul(a, 1 / (len(a) || 1)), mix3 = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
const ss = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
const spin = (v, ax, a) => { const c = Math.cos(a), s = Math.sin(a), x = cross(ax, v), d = dot(ax, v) * (1 - c); return [v[0] * c + x[0] * s + ax[0] * d, v[1] * c + x[1] * s + ax[1] * d, v[2] * c + x[2] * s + ax[2] * d]; };
const cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - 3 * c + d - a) * t * t * t);

// ---------- value noise for the folds that are real geometry ----------
const h3 = (x, y, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function vn(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z); let a = x - i, b = y - j, c = z - k; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); c = c * c * (3 - 2 * c);
  const l = (p, q, t) => p + (q - p) * t;
  return l(l(l(h3(i, j, k), h3(i + 1, j, k), a), l(h3(i, j + 1, k), h3(i + 1, j + 1, k), a), b), l(l(h3(i, j, k + 1), h3(i + 1, j, k + 1), a), l(h3(i, j + 1, k + 1), h3(i + 1, j + 1, k + 1), a), b), c);
}

// ---------- chains: a spline with an elliptical section. Node: { p, u: half-width along `side`, v: half-depth } ----------
// dir: which way the rest height runs, so that grain lines up where limbs meet the trunk (rest space is roughly the upright body in metres)
// segment layout: a(3) d(3) 1/|d|^2 | ua ub va vb | side a(3) side b(3) | tangent x side (3) | sa sb
const ST = 22;
function chain(nodes, side, { n = 6, s0 = 0, fold = 0, off = 0, offz = 0, dir = 1 } = {}) {
  const P = [], N = nodes.length, g = i => nodes[clamp(i, 0, N - 1)];
  for (let i = 0; i < N - 1; i++) for (let j = 0; j < n || (i === N - 2 && j === n); j++) {
    const t = j / n, a = g(i - 1), b = g(i), c = g(i + 1), d = g(i + 2), f = k => cr(a.p[k], b.p[k], c.p[k], d.p[k], t);
    P.push({ p: [f(0), f(1), f(2)], u: Math.max(0.002, cr(a.u, b.u, c.u, d.u, t)), v: Math.max(0.002, cr(a.v, b.v, c.v, d.v, t)), sd: mix3(b.side || side, c.side || side, t) });
  }
  const M = P.length - 1, D = new Float64Array(M * ST); let s = s0;
  P.forEach((q, i) => { const T = norm(sub(P[Math.min(M, i + 1)].p, P[Math.max(0, i - 1)].p)); q.sd = norm(add(q.sd, T, -dot(q.sd, T))); });
  for (let i = 0; i < M; i++) { const a = P[i], b = P[i + 1], d = sub(b.p, a.p), L = len(d), w = mul(cross(norm(add(a.sd, b.sd)), norm(d)), dir); D.set([...a.p, ...d, 1 / (L * L), a.u, b.u, a.v, b.v, ...a.sd, ...b.sd, ...w, s, s + L * dir], i * ST); s += L * dir; }
  return { D, M, fold, off, offz, s1: s, act: null };
}
// distance to a chain; leaves the unbent ("rest") coordinate of the point in R, so cloth grain and folds follow the limb round every bend
const R = [0, 0, 0];
function dChain(c, x, y, z) {
  const D = c.D, act = c.act, n = act ? act.length : c.M; let best = 1e9;
  for (let j = 0; j < n; j++) {
    const o = (act ? act[j] : j) * ST; let qx = x - D[o], qy = y - D[o + 1], qz = z - D[o + 2], t = (qx * D[o + 3] + qy * D[o + 4] + qz * D[o + 5]) * D[o + 6]; t = t < 0 ? 0 : t > 1 ? 1 : t;
    qx -= D[o + 3] * t; qy -= D[o + 4] * t; qz -= D[o + 5] * t;
    const ru = D[o + 7] + (D[o + 8] - D[o + 7]) * t, rv = D[o + 9] + (D[o + 10] - D[o + 9]) * t, i = 1 - t;
    const qu = qx * (D[o + 11] * i + D[o + 14] * t) + qy * (D[o + 12] * i + D[o + 15] * t) + qz * (D[o + 13] * i + D[o + 16] * t), uu = qu * qu, vv = Math.max(0, qx * qx + qy * qy + qz * qz - uu), a = 1 / (ru * ru), b = 1 / (rv * rv);
    const k0 = Math.sqrt(uu * a + vv * b), k1 = Math.sqrt(uu * a * a + vv * b * b), d = k1 < 1e-6 ? -Math.min(ru, rv) : k0 * (k0 - 1) / k1;
    if (d < best) { best = d; R[0] = c.off + qu; R[1] = D[o + 20] + (D[o + 21] - D[o + 20]) * t; R[2] = c.offz + qx * D[o + 17] + qy * D[o + 18] + qz * D[o + 19]; }
  }
  return best;
}
// hanging folds: broad soft pleats with narrow creases between them, running down the limb
function folds(amp) { const a = vn(R[0] * 26 + 9, R[1] * 1.3, R[2] * 26 + 4), b = vn(R[0] * 48 + 3, R[1] * 2.6 + 7, R[2] * 48), c = 1 - Math.abs(2 * a - 1); return amp * ((b - 0.5) * 0.9 + (a - 0.5) * 0.8 - c * c * c * c * 0.9); }

// ---------- skeleton ----------
const node = (p, u, v = u, side) => ({ p, u, v, side });
function ik(a, b, l1, l2, pole) { const d = sub(b, a), L = Math.min(len(d), (l1 + l2) * 0.999), t = norm(d), k = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - k * k)), p = norm(add(pole, t, -dot(pole, t))); return add(add(a, t, k), p, h); }
const LIMB = 0.545, SHIN = 0.572, X = [1, 0, 0];
function arm(S, W, pole, side, slack = 0) { // shoulder, wrist, elbow direction; side: across the wrist, pointing roughly +x
  const l = slack || LIMB, k = Math.max(l, len(sub(W, S)) * 0.5012), E = ik(S, W, slack ? len(sub(W, S)) * 0.5008 : k, slack ? len(sub(W, S)) * 0.5008 : k, pole); // hardly any elbow: a narrow sleeve of skin
  const a = chain([node(S, 0.045, 0.047, X), node(mix3(S, E, 0.25), 0.037, 0.041, X), node(mix3(S, E, 0.65), 0.029, 0.033, X), node(mix3(S, E, 0.94), 0.0265, 0.0295, mix3(X, side, 0.4)), node(mix3(E, W, 0.08), 0.0265, 0.029, mix3(X, side, 0.5)), node(mix3(E, W, 0.35), 0.0255, 0.026, side), node(mix3(E, W, 0.78), 0.0205, 0.0175, side), node(W, 0.0205, 0.0145, side)], side, { n: 5, fold: 0.0042, s0: S[1], off: S[0], offz: S[2], dir: -1 });
  a.back = norm(sub(E, W)); a.side = side; return a;
}
// a hand on the end of arm `a`: direction along it, direction towards the thumb, bend (radians) of the three finger joints, spread. sign flips the way the fingers bend
function hand(a, W, d, thumb, { curl = [0.1, 0.15, 0.12], splay = 0.1, sign = 1, vary = 1, seed = 1, thumbCurl = 0.15, fl = 1 } = {}) {
  d = norm(d); thumb = norm(add(thumb, d, -dot(thumb, d))); const nrm = mul(cross(d, thumb), sign), r = rng(seed * 77), bk = a.back, sg = dot(thumb, a.side) < 0 ? -1 : 1, sd = mul(thumb, sg), base = { off: a.off, offz: a.offz, dir: -1 };
  const palm = chain([node(add(W, bk, 0.075), 0.012, 0.009, a.side), node(add(W, bk, 0.03), 0.0192, 0.0148, a.side), node(add(W, mix3(d, bk, 0.5), 0.004), 0.0214, 0.0152, mix3(a.side, sd, 0.5)), node(add(W, d, 0.035), 0.0265, 0.0143), node(add(W, d, 0.07), 0.0325, 0.0128), node(add(W, d, 0.1), 0.0325, 0.0102)], sd, { n: 4, s0: a.s1 + 0.075, ...base });
  const fingers = [];
  for (let i = 0; i < 4; i++) {
    const o = 0.0275 - i * 0.0183, L = [0.97, 1.08, 1.04, 0.85][i] * fl, an = splay * (1.5 - i) * 0.62 + vary * (r() - 0.5) * 0.09; let dir = norm(add(d, thumb, Math.tan(an))), p = add(add(W, d, [0.094, 0.101, 0.098, 0.09][i]), thumb, o);
    const ax = norm(cross(dir, nrm)), pts = [node(add(p, dir, -0.012), 0.0088), node(add(p, dir, 0.004), 0.0096)];
    [0.108, 0.084, 0.07].forEach((l, j) => { const c = curl[j] * (1 + vary * (r() - 0.5) * 0.5); dir = spin(dir, ax, c); const q = add(p, dir, l * L), w = [0.0079, 0.0067, 0.003][j]; pts.push(node(mix3(p, q, 0.5), [0.0071, 0.006, 0.0052][j]), node(q, w)); p = q; });
    fingers.push(chain(pts, sd, { n: 3, s0: palm.s1, ...base, off: a.off + o * sg }));
  }
  { let dir = norm(add(mul(d, 0.86), thumb, 0.5)), p = add(add(W, d, 0.022), thumb, 0.016); const ax = norm(cross(dir, nrm)), pts = [node(p, 0.0105)];
    [0.055, 0.062, 0.054].forEach((l, j) => { dir = norm(add(spin(dir, ax, thumbCurl * (1 + 0.3 * j)), d, 0.1)); const q = add(p, dir, l * fl); pts.push(node(mix3(p, q, 0.5), [0.009, 0.007, 0.0058][j]), node(q, [0.0084, 0.0072, 0.0034][j])); p = q; });
    fingers.push(chain(pts, sd, { n: 3, s0: a.s1 - 0.022, ...base, off: a.off + 0.016 * sg })); }
  return { palm, fingers };
}
function leg(H, A, pole, yaw, toeUp = 0, still = 0) { // hip, ankle, knee direction, foot turn
  const D = len(sub(A, H)), l = still ? D * 0.5018 : Math.max(SHIN, D * 0.5004), K = ik(H, A, l, l, pole), f = [Math.sin(yaw), 0, Math.cos(yaw)], sd = [Math.cos(yaw), 0, -Math.sin(yaw)], y = A[1] - 0.075, c = Math.cos(toeUp), s = Math.sin(toeUp), at = (z, h) => [A[0] + f[0] * z, y + h * c + Math.max(0, z + 0.05) * s, A[2] + f[2] * z * c];
  const L = chain([node(H, 0.044, 0.052), node(mix3(H, K, 0.4), 0.047, 0.055), node(mix3(H, K, 0.9), 0.042, 0.046), node(mix3(K, A, 0.1), 0.04, 0.0445), node(mix3(K, A, 0.45), 0.034, 0.038), node(mix3(K, A, 0.85), 0.025, 0.029), node(A, 0.023, 0.029)], X, { n: 5, s0: H[1], fold: 0.0075, off: H[0], offz: H[2], dir: -1 });
  const F = chain([node(at(-0.045, 0.026), 0.02, 0.026), node(at(0.0, 0.034), 0.0225, 0.034), node(at(0.075, 0.023), 0.026, 0.023), node(at(0.15, 0.013), 0.029, 0.014), node(at(0.215, 0.007), 0.019, 0.008)], sd, { n: 5, s0: 2.2, fold: 0.001, off: H[0] });
  return { L, F, floor: toeUp ? -1e9 : y };
}
// the trunk in one line from the hips to the end of the head: no waist, no chest to speak of, the head only a thickening at the end of the neck
function core({ pelvis, waist, ribs, chest, neck, bend, crown, brow, end, roll = 0, thick = 0 }) {
  const hs = [Math.cos(roll), -Math.sin(roll), 0];
  return chain([node(add(pelvis, [0, -0.17, 0]), 0.07, 0.048), node(pelvis, 0.097, 0.064), node(waist, 0.096, 0.063), node(ribs, 0.1, 0.067), node(chest, 0.1, 0.066), node(add(mix3(chest, neck, 0.6), [0, 0.004, -0.002]), 0.08, 0.058), node(neck, 0.048, 0.047), node(mix3(neck, bend, 0.55), 0.04 + thick, 0.042 + thick),
    node(bend, 0.042 + thick, 0.044 + thick, mix3(X, hs, 0.6)), node(crown, 0.054 + thick * 0.4, 0.056 + thick * 0.4, hs), node(mix3(crown, brow, 0.75), 0.063, 0.068, hs), node(mix3(brow, end, 0.45), 0.0615, 0.067, hs), node(end, 0.036, 0.04, hs)], X, { n: 7, fold: 0.0105, s0: pelvis[1] - 0.17 });
}
const bowed = (o = {}) => core({ pelvis: [0, 1.17, -0.012], waist: [0.004, 1.37, -0.01], ribs: [0.004, 1.58, -0.022], chest: [0, 1.75, -0.04], neck: [-0.002, 1.925, -0.032], bend: [0.006, 2.075, 0.004], crown: [0.026, 2.153, 0.068], brow: [0.062, 2.045, 0.146], end: [0.104, 1.835, 0.158], roll: 0.4, ...o });
const legsStill = (h = 1.21) => [leg([0.046, h, -0.01], [0.04, 0.078, -0.016], [0.02, 0, 1], 0.06, 0, 1), leg([-0.046, h, -0.01], [-0.038, 0.078, 0.006], [-0.02, 0, 1], -0.03, 0, 1)];
const hang = (s, o = {}) => { const S = o.S || [0.098 * s, 1.745, -0.04], W = o.W || [0.187 * s, 0.655 + (s > 0 ? 0 : 0.022), 0.02], th = norm([-0.8 * s, 0, 0.5]), a = arm(S, W, [0.4 * s, 0, -1], mul(th, -s), 1); return { a, h: hand(a, W, [0.015 * s, -1, 0.02], th, { sign: s, curl: [0.07, 0.1, 0.09], splay: 0.15, seed: 3 + s }) }; };
const reach = (S, W, pole, side, d, th, o) => { const a = arm(S, W, pole, side); return { a, h: hand(a, W, d, th, o) }; };

const POSES = {
  stand: () => ({ core: bowed(), legs: legsStill(), arms: [hang(1), hang(-1)], top: 2.2 }),
  tall: () => ({ core: core({ pelvis: [0, 1.2, -0.01], waist: [0.003, 1.42, -0.004], ribs: [0.003, 1.72, -0.014], chest: [0, 1.95, -0.024], neck: [0, 2.13, -0.022], bend: [0.004, 2.26, -0.004], crown: [0.012, 2.36, 0.012], brow: [0.026, 2.49, 0.03], end: [0.04, 2.6, 0.034], roll: 0.13, thick: 0.009 }),
    legs: legsStill(1.24), arms: [1, -1].map(s => hang(s, { S: [0.098 * s, 1.945, -0.026], W: [0.183 * s, 0.76 + (s > 0 ? 0 : 0.022), 0.02] })), top: 2.65, upright: true }),
  stairs: () => ({ // treads 0.2 x 0.2, coming down; the wall is at x = -0.5
    core: bowed({ pelvis: [-0.01, 1.13, 0.05], waist: [-0.004, 1.34, 0.05], ribs: [0, 1.55, 0.036], chest: [0, 1.725, 0.016], neck: [0.002, 1.905, 0.022], bend: [0.012, 2.062, 0.056], crown: [0.034, 2.146, 0.122], brow: [0.07, 2.04, 0.2], end: [0.112, 1.832, 0.214] }),
    legs: [leg([0.044, 1.175, 0.045], [0.044, 0.078, 0.012], [0.05, 0, 1], 0.08), leg([-0.048, 1.15, 0.055], [-0.044, -0.122, 0.215], [-0.05, 0, 1], -0.05)],
    arms: [hang(1, { S: [0.098, 1.725, 0.016], W: [0.19, 0.63, 0.08] }), reach([-0.098, 1.72, 0.014], [-0.466, 0.83, -0.13], [-0.25, -0.5, -1], [0.1, 0.35, 0.9], [-0.015, -0.86, -0.42], [0, 0.4, -0.86], { sign: 1, curl: [0.02, 0.03, 0.04], splay: 0.42, vary: 0.4, seed: 5, thumbCurl: 0.0 })], top: 2.2 }),
  doorway: () => ({ // opening 0.9 x 2.0; the wall stands between z = 0.06 and z = 0.18; the hand comes round the edge at x = 0.45
    core: bowed({ pelvis: [0, 1.1, 0], waist: [-0.008, 1.28, -0.006], ribs: [-0.014, 1.45, -0.024], chest: [-0.018, 1.59, -0.036], neck: [-0.022, 1.745, -0.022], bend: [-0.03, 1.878, 0.024], crown: [-0.052, 1.953, 0.092], brow: [-0.094, 1.845, 0.17], end: [-0.142, 1.64, 0.182], roll: -0.46 }),
    legs: legsStill(1.14), arms: [reach([0.08, 1.59, -0.034], [0.424, 1.33, 0.008], [0.35, -1, -0.12], [0.55, 0.8, 0], [0, 0.1, 1], [0, 1, 0], { sign: -1, curl: [0.04, 1.36, 0.2], splay: 0.42, vary: 0.45, seed: 6, thumbCurl: 0.0 }), hang(-1, { S: [-0.118, 1.59, -0.034], W: [-0.215, 0.57, 0.02] })], top: 2.0 }),
  chair: () => ({ // the top rail of the chair is at y = 0.92, z = 0.26
    core: bowed({ ribs: [0.002, 1.58, -0.016], chest: [-0.004, 1.75, -0.022], neck: [-0.008, 1.92, -0.004], bend: [-0.002, 2.07, 0.034], crown: [0.014, 2.152, 0.102], brow: [0.044, 2.043, 0.18], end: [0.08, 1.832, 0.192] }), legs: legsStill(),
    arms: [hang(1, { S: [0.098, 1.745, -0.02], W: [0.188, 0.655, 0.035] }), reach([-0.102, 1.745, -0.02], [-0.07, 0.972, 0.155], [-0.75, -0.2, -0.6], [1, 0, 0.1], [0.06, -0.12, 0.99], [1, 0, 0], { sign: -1, curl: [0.62, 0.62, 0.1], splay: 0.34, vary: 0.4, seed: 9, thumbCurl: 0.2 })], top: 2.2 }),
  walk: () => ({ core: bowed({ pelvis: [0, 1.13, 0.02], waist: [0.004, 1.34, 0.03], ribs: [0.004, 1.55, 0.03], chest: [0, 1.725, 0.022], neck: [0, 1.9, 0.036], bend: [0.006, 2.06, 0.076], crown: [0.026, 2.146, 0.144], brow: [0.062, 2.04, 0.224], end: [0.104, 1.832, 0.238] }),
    legs: [leg([0.042, 1.17, 0.02], [0.034, 0.078, 0.2], [0, 0, 1], 0.02), leg([-0.042, 1.17, 0.015], [-0.034, 0.1, -0.23], [0, 0, 1], 0, -0.13)],
    arms: [hang(1, { S: [0.098, 1.72, 0.022], W: [0.178, 0.64, -0.01] }), hang(-1, { S: [-0.098, 1.72, 0.022], W: [-0.178, 0.65, 0.07] })], top: 2.2 }),
};

// ---------- the two distance fields: trunk with limbs, and one hand ----------
// O receives [rest x, rest y, rest z, smoothness (1 on the head)]
const O = [0, 0, 0, 0];
function bodyField(S) {
  const [A, B] = S.legs, chains = [S.core, A.L, A.F, B.L, B.F, S.arms[0].a, S.arms[1].a], head0 = S.core.s1 - 0.4;
  const foot = (g, x, y, z, k) => { let a = dChain(g.L, x, y, z); const r0 = R[0], r1 = R[1], r2 = R[2], f0 = a < 0.05 ? folds(g.L.fold) : 0; a -= f0; let b = dChain(g.F, x, y, z); if (g.floor > -9) b = Math.max(b, g.floor - y); // flat sole
    if (a < b) { R[0] = r0; R[1] = r1; R[2] = r2; } const h = Math.max(0, 0.035 - Math.abs(a - b)) / 0.035; return Math.min(a, b) - h * h * 0.035 * 0.25; };
  const f = (x, y, z) => {
    let a = foot(A, x, y, z); const a0 = R[0], a1 = R[1], a2 = R[2]; let b = foot(B, x, y, z); let r0, r1, r2; if (a < b) { r0 = a0; r1 = a1; r2 = a2; } else { r0 = R[0]; r1 = R[1]; r2 = R[2]; }
    let k = 0.014 + 0.075 * ss(0.3, 0.8, y), h = Math.max(0, k - Math.abs(a - b)) / k, d = Math.min(a, b) - h * h * k * 0.25; // the legs hang together down to the knee
    let c = dChain(S.core, x, y, z); const sm = ss(head0 - 0.06, head0 + 0.06, R[1]); if (c < 0.06) c -= folds(S.core.fold * (1 - 0.93 * sm) * (1 - 0.5 * ss(head0 - 0.3, head0 - 0.12, R[1])));
    k = 0.05; h = Math.max(0, k - Math.abs(c - d)) / k; let w = clamp(0.5 + (d - c) / (2 * k)); if (c > 1e8) w = 0; if (d > 1e8) w = 1; r0 = lerp(r0, R[0], w); r1 = lerp(r1, R[1], w); r2 = lerp(r2, R[2], w); let sm2 = sm * w; d = Math.min(c, d) - h * h * k * 0.25;
    for (let i = 0; i < 2; i++) { const g = S.arms[i].a; let e = dChain(g, x, y, z); if (e > 1e8) continue; if (e < 0.05) e -= folds(g.fold); k = lerp(0.085, 0.006, ss(0.04, 0.42, g.D[19 + 1] - R[1])); h = Math.max(0, k - Math.abs(e - d)) / k; w = clamp(0.5 + (d - e) / (2 * k)); r0 = lerp(r0, R[0], w); r1 = lerp(r1, R[1], w); r2 = lerp(r2, R[2], w); sm2 *= 1 - w; d = Math.min(e, d) - h * h * k * 0.25; }
    O[0] = r0; O[1] = r1; O[2] = r2; O[3] = sm2;
    const t = y - S.top, q = Math.max(0, 0.012 - Math.abs(d - t)) / 0.012; return Math.max(d, t) + q * q * 0.003; // pressed flat where it meets the ceiling
  };
  return { f, chains, k: 0.09 };
}
function handField(h) {
  const f = (x, y, z) => { let a = 1e9, r0 = 0, r1 = 0, r2 = 0; for (const g of h.fingers) { const e = dChain(g, x, y, z); if (e < a) { a = e; r0 = R[0]; r1 = R[1]; r2 = R[2]; } } const b = dChain(h.palm, x, y, z), w = clamp(0.5 + (a - b) / 0.024), q = Math.max(0, 0.014 - Math.abs(a - b)) / 0.014; O[0] = lerp(r0, R[0], w); O[1] = lerp(r1, R[1], w); O[2] = lerp(r2, R[2], w); O[3] = 0; return Math.min(a, b) - q * q * 0.0035; };
  return { f, chains: [h.palm, ...h.fingers], k: 0.02 };
}
// keep only the segments that can matter near a point
function cull(F, x, y, z, rad) {
  const all = [], own = []; let best = 1e9;
  for (const c of F.chains) { const D = c.D, L = []; let mine = 1e9; for (let i = 0; i < c.M; i++) { const o = i * ST; let qx = x - D[o], qy = y - D[o + 1], qz = z - D[o + 2], t = clamp((qx * D[o + 3] + qy * D[o + 4] + qz * D[o + 5]) * D[o + 6]); qx -= t * D[o + 3]; qy -= t * D[o + 4]; qz -= t * D[o + 5]; const l = Math.sqrt(qx * qx + qy * qy + qz * qz), hi = l - Math.min(D[o + 7], D[o + 8], D[o + 9], D[o + 10]), lo = l - Math.max(D[o + 7], D[o + 8], D[o + 9], D[o + 10]); L.push(lo); if (hi < mine) mine = hi; } all.push(L); own.push(mine); if (mine < best) best = mine; }
  F.chains.forEach((c, j) => { c.act = []; all[j].forEach((lo, i) => { if (lo < best + 2 * rad + F.k && lo < own[j] + 2 * rad + 0.004) c.act.push(i); }); });
}

// ---------- surface nets ----------
function meshField(F, h) {
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const c of F.chains) for (let i = 0; i < c.M; i++) for (const e of [0, 1]) { const o = i * ST, r = Math.max(c.D[o + 7], c.D[o + 8], c.D[o + 9], c.D[o + 10]); for (let k = 0; k < 3; k++) { const p = c.D[o + k] + e * c.D[o + 3 + k]; lo[k] = Math.min(lo[k], p - r); hi[k] = Math.max(hi[k], p + r); } }
  const B = 4, n = [0, 1, 2].map(k => { lo[k] -= 3.37 * h; return Math.ceil((hi[k] - lo[k] + 3 * h) / h / B) * B; }), [nx, ny, nz] = n, V = new Float32Array(nx * ny * nz), id = (i, j, k) => i + nx * (j + ny * k), rad = B * h * 0.87, act = [], vid = new Int32Array(nx * ny * nz).fill(-1);
  for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
    const cx = lo[0] + (i + B / 2) * h, cy = lo[1] + (j + B / 2) * h, cz = lo[2] + (k + B / 2) * h; for (const c of F.chains) c.act = null; const d = F.f(cx, cy, cz), on = Math.abs(d) < rad * 1.25 + 0.015; if (on) { cull(F, cx, cy, cz, rad + 1.5 * h); act.push([i, j, k, F.chains.map(c => c.act)]); }
    for (let c = 0; c < B; c++) for (let b = 0; b < B; b++) for (let a = 0; a < B; a++) V[id(i + a, j + b, k + c)] = on ? F.f(lo[0] + (i + a) * h, lo[1] + (j + b) * h, lo[2] + (k + c) * h) : d;
  }
  const pos = [], nor = [], rest = [], fx = [], idx = [], E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]], v = new Float64Array(8), e = h * 0.3;
  const grad = (x, y, z) => { const a = F.f(x + e, y - e, z - e), b = F.f(x - e, y - e, z + e), c = F.f(x - e, y + e, z - e), d = F.f(x + e, y + e, z + e); return [(a - b - c + d) / (4 * e), (-a - b + c + d) / (4 * e), (-a + b - c + d) / (4 * e)]; };
  for (const [bi, bj, bk, lists] of act) {
    F.chains.forEach((c, q) => { c.act = lists[q]; });
    for (let k = bk; k < Math.min(bk + B, nz - 1); k++) for (let j = bj; j < Math.min(bj + B, ny - 1); j++) for (let i = bi; i < Math.min(bi + B, nx - 1); i++) {
      let m = 0; for (let q = 0; q < 8; q++) { v[q] = V[id(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))]; if (v[q] < 0) m |= 1 << q; } if (!m || m === 255) continue;
      let x = 0, y = 0, z = 0, c = 0; for (const [a, b] of E) if (((m >> a) ^ (m >> b)) & 1) { const t = v[a] / (v[a] - v[b]); x += (a & 1) + t * ((b & 1) - (a & 1)); y += ((a >> 1) & 1) + t * (((b >> 1) & 1) - ((a >> 1) & 1)); z += (a >> 2) + t * ((b >> 2) - (a >> 2)); c++; }
      x = lo[0] + (i + x / c) * h; y = lo[1] + (j + y / c) * h; z = lo[2] + (k + z / c) * h; let g;
      for (let q = 0; q < 2; q++) { if (!q) g = [(v[1] + v[3] + v[5] + v[7] - v[0] - v[2] - v[4] - v[6]) / (4 * h), (v[2] + v[3] + v[6] + v[7] - v[0] - v[1] - v[4] - v[5]) / (4 * h), (v[4] + v[5] + v[6] + v[7] - v[0] - v[1] - v[2] - v[3]) / (4 * h)]; const l2 = dot(g, g) || 1, s = clamp(F.f(x, y, z) / Math.max(l2, 0.3), -0.6 * h, 0.6 * h); x -= g[0] * s; y -= g[1] * s; z -= g[2] * s; }
      F.f(x, y, z); rest.push(O[0], O[1], O[2]); const sm = O[3]; g = norm(grad(x, y, z)); vid[id(i, j, k)] = pos.length / 3; pos.push(x, y, z); nor.push(...g);
      fx.push(clamp(0.5 * (F.f(x + g[0] * 0.02, y + g[1] * 0.02, z + g[2] * 0.02) / 0.02) + 0.5 * (F.f(x + g[0] * 0.055, y + g[1] * 0.055, z + g[2] * 0.055) / 0.055)), sm); // occlusion from the field itself, smoothness
    }
  }
  const X1 = 1, Y1 = nx, Z1 = nx * ny, quad = (a, b, c, d, flip) => { a = vid[a]; b = vid[b]; c = vid[c]; d = vid[d]; if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c); };
  for (const [bi, bj, bk] of act) for (let k = Math.max(1, bk); k < Math.min(bk + B, nz - 1); k++) for (let j = Math.max(1, bj); j < Math.min(bj + B, ny - 1); j++) for (let i = Math.max(1, bi); i < Math.min(bi + B, nx - 1); i++) {
    const o = id(i, j, k), s = V[o] < 0; if (s !== V[o + X1] < 0) quad(o - Y1 - Z1, o - Z1, o - Y1, o, !s); if (s !== V[o + Y1] < 0) quad(o - Z1 - X1, o - X1, o - Z1, o, !s); if (s !== V[o + Z1] < 0) quad(o - X1 - Y1, o - Y1, o - X1, o, !s);
  }
  for (const c of F.chains) c.act = null;
  return { pos, nor, rest, fx, idx };
}

// ---------- one cached geometry per pose ----------
const cache = new Map();
export function itGeometry(name) {
  if (!POSES[name]) throw new Error(`it.js: no pose "${name}"`); if (cache.has(name)) return cache.get(name);
  const S = POSES[name](), body = bodyField(S), hands = S.arms.map(a => handField(a.h));
  if (S.upright) { S.top = 9; let y = 2.5; while (body.f(0.03, y, 0.034) < 0) y += 0.001; S.top = 2.65; const k = (2.65 - 2.3) / (y - 2.3); const D = S.core.D; for (let i = 0; i < S.core.M; i++) { const o = i * ST, a = D[o + 1], b = a + D[o + 4], q = v => (v > 2.3 ? 2.3 + (v - 2.3) * k : v); D[o + 1] = q(a); D[o + 4] = q(b) - q(a); D[o + 6] = 1 / (D[o + 3] ** 2 + D[o + 4] ** 2 + D[o + 5] ** 2); } }
  const parts = [[body, 0.0105, hands], ...hands.map(h => [h, 0.0042, [body]])].map(([F, h, others]) => { const m = meshField(F, h), n = m.pos.length / 3, inside = new Uint8Array(n); for (let i = 0; i < n; i++) for (const q of others) { if (inside[i]) break; const p0 = q.chains[0].D; if (others.length > 1 && Math.hypot(m.pos[3 * i] - p0[0], m.pos[3 * i + 1] - p0[1], m.pos[3 * i + 2] - p0[2]) > 0.2) continue; if (q.f(m.pos[3 * i], m.pos[3 * i + 1], m.pos[3 * i + 2]) < -0.0035) inside[i] = 1; } // buried skin is dropped
    const idx = []; for (let i = 0; i < m.idx.length; i += 3) if (!(inside[m.idx[i]] && inside[m.idx[i + 1]] && inside[m.idx[i + 2]])) idx.push(m.idx[i], m.idx[i + 1], m.idx[i + 2]); m.idx = idx; return m; });
  const nV = parts.reduce((a, m) => a + m.pos.length / 3, 0), nI = parts.reduce((a, m) => a + m.idx.length, 0), g = new THREE.BufferGeometry(), P = new Float32Array(nV * 3), N = new Float32Array(nV * 3), Q = new Float32Array(nV * 3), X = new Float32Array(nV * 2), I = new Uint32Array(nI); let v = 0, t = 0;
  for (const m of parts) { P.set(m.pos, v * 3); N.set(m.nor, v * 3); Q.set(m.rest, v * 3); X.set(m.fx, v * 2); for (const i of m.idx) I[t++] = i + v; v += m.pos.length / 3; }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('aRest', new THREE.BufferAttribute(Q, 3)); g.setAttribute('aFx', new THREE.BufferAttribute(X, 2)); g.setIndex(new THREE.BufferAttribute(I, 1));
  g.computeBoundingBox(); g.computeBoundingSphere(); g.name = `it-${name}`; cache.set(name, g); return g;
}

// ---------- skin: dry bark, old cloth, shed skin ----------
function skin() {
  const U = { uDark: { value: 0 }, uRim: { value: 1 } }, m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94, metalness: 0, side: THREE.DoubleSide, shadowSide: THREE.BackSide }); // double: a few triangles fold over in the tightest creases and must not open pinholes
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aRest; attribute vec2 aFx; varying vec3 vRest; varying vec2 vFx;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = aRest; vFx = aFx;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vRest; varying vec2 vFx; uniform float uDark, uRim; vec2 itF;\n${NOISE}
      // height in metres; x: total, y: cracks, z: pale flakes. f = pixel footprint: detail finer than a pixel fades out instead of sparkling
      vec3 itSkin(vec3 p, float f, float sm){
        vec3 q = p + vec3(.014, 0., .014) * (vnoise(p * vec3(11., 6., 11.)) - .5);
        float a = vnoise(q * vec3(88., 5., 88.)), b = vnoise(q * vec3(230., 13., 230.) + 5.), c = vnoise(p * vec3(42., 130., 42.) + 11.), k = vnoise(p * vec3(6., 4., 6.) + 31.), m = vnoise(q * vec3(34., 9., 34.) + 21.);
        float ka = 1. - smoothstep(.003, .012, f), kb = 1. - smoothstep(.0011, .0045, f), crack = pow(clamp(1. - abs(2. * a - 1.), 0., 1.), 5.) * smoothstep(.42, .7, m), flake = smoothstep(.56, .74, k) * smoothstep(.35, .7, b);
        float h = (.0026 * (a - .5) - .0016 * crack) * ka * (1. - .6 * sm) + (.0009 * (b - .5) + .0008 * (c - .5) * mix(.35, 1., smoothstep(.35, .7, k)) + .0003 * flake) * kb * (1. - .4 * sm);
        return vec3(h, crack * mix(.35, 1., ka) * (1. - .75 * sm), flake); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        itF = clamp(vFx, 0., 1.); /* slivers at a silhouette extrapolate */ vec3 iX = dFdx(vRest), iY = dFdy(vRest); float iF = max(length(iX), length(iY)); vec3 iS = itSkin(vRest, iF, itF.y); float iL = vnoise(vRest * vec3(3.2, 1.4, 3.2) + 3.), iM = vnoise(vRest * vec3(24., 2.2, 24.) + 8.);
        float iA = mix(.027, .05, iL) * mix(.72, 1.25, iM); iA = mix(iA, iA * .3, iS.y * .9); iA += .02 * iS.z; iA *= mix(.45, 1., itF.x) * (1. - .4 * itF.y);
        diffuseColor.rgb = iA * mix(vec3(1.06, 1., .93), vec3(.95, 1., 1.05), iL) * (1. - uDark);`)
      .replace('#include <normal_fragment_maps>', `normal = normalize(vNormal); vec3 iN = normal; { vec3 sX = dFdx(-vViewPosition), sY = dFdy(-vViewPosition), r1 = cross(sY, iN), r2 = cross(iN, sX); float det = dot(sX, r1) * faceDirection; float nv = (gl_FrontFacing ? 1. : 0.) * smoothstep(.04, .3, dot(iN, normalize(vViewPosition))); vec2 dH = nv * vec2(itSkin(vRest + iX, iF, itF.y).x, itSkin(vRest + iY, iF, itF.y).x) - iS.x * nv; dH = clamp(dH, -iF * 1.1, iF * 1.1); if (nv > 0. && abs(det) > 1e-14) normal = normalize(abs(det) * iN - sign(det) * (dH.x * r1 + dH.y * r2)); }`)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= .4 * (1. - uDark) * itF.x;')
      .replace('#include <opaque_fragment>', 'float iB = dot(outgoingLight, vec3(1.)); if (isnan(iB) || isinf(iB) || iB > 12.) outgoingLight = vec3(0.);\n#include <opaque_fragment>') // no stray hot pixel may ever reach the bloom
      .replace('#include <aomap_fragment>', `{ float e = pow(1. - saturate(dot(iN, geometryViewDir)), 3.) * (1. - uDark); reflectedLight.directDiffuse *= 1. + 7. * uRim * e; reflectedLight.indirectDiffuse *= mix(.35, 1., itF.x) * (1. + 5. * uRim * e); reflectedLight.indirectSpecular *= itF.x; }`); // the edge is a fuzz of pale fibres: it only shows where light really falls
  };
  m.customProgramCacheKey = () => 'it-skin-6'; return { m, U };
}

// envMap is accepted for symmetry with the other modules but not bound: the scene's own environment (and its low intensity) lights IT
export function makeIt({ envMap } = {}) {
  const { m, U } = skin(), group = new THREE.Group(), mesh = new THREE.Mesh(new THREE.BufferGeometry(), m); group.name = 'IT'; mesh.name = 'IT.skin'; mesh.castShadow = mesh.receiveShadow = true; group.add(mesh); void envMap;
  let cur = 'stand', built = false, sKey = '', sGeo = null; const it = {
    group, mesh, material: m,
    pose(name = 'stand') { if (built && name === cur) return it; mesh.geometry = itGeometry(name); cur = name; built = true; return it; },
    setLook({ dark = U.uDark.value, rim = U.uRim.value } = {}) { U.uDark.value = clamp(dark); U.uRim.value = Math.max(0, rim); return it; }, // dark: 0 its own dark grey .. 1 pure silhouette; rim: 0 none, 1 faint, 2 clear
    surface() { group.updateWorldMatrix(true, true); const k = cur + mesh.matrixWorld.elements.join(); if (k !== sKey) { sKey = k; sGeo = new THREE.BufferGeometry(); sGeo.setAttribute('position', mesh.geometry.attributes.position.clone()); sGeo.setAttribute('normal', mesh.geometry.attributes.normal.clone()); sGeo.setIndex(mesh.geometry.index.clone()); sGeo.applyMatrix4(mesh.matrixWorld); } return sGeo; },
  };
  return it.pose('stand');
}

// n points spread evenly over the skin (equal area per point, jittered), in the pose's own space
export function makeItDots(pose = 'stand', n = 20000, seed = 1) {
  const g = itGeometry(pose), P = g.attributes.position.array, I = g.index.array, T = I.length / 3, cum = new Float64Array(T), r = rng(seed), out = new Float32Array(n * 3); let s = 0;
  for (let i = 0; i < T; i++) { const a = I[3 * i] * 3, b = I[3 * i + 1] * 3, c = I[3 * i + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2]; s += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx); cum[i] = s; }
  for (let i = 0, j = 0; i < n; i++) { const q = ((i + r()) / n) * s; while (j < T - 1 && cum[j] < q) j++; let u = r(), v = r(); if (u + v > 1) { u = 1 - u; v = 1 - v; } const a = I[3 * j] * 3, b = I[3 * j + 1] * 3, c = I[3 * j + 2] * 3; for (let k = 0; k < 3; k++) out[3 * i + k] = P[a + k] * (1 - u - v) + P[b + k] * u + P[c + k] * v; }
  return { positions: out };
}
export const IT_POSES = Object.keys(POSES);
