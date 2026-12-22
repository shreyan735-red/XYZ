// The shark. Faces +x, up +y, right side +z, 4 units long, centred on the origin. Everything is a pure function of t.
// Body, fins and mouth are ONE implicit surface, meshed once at start-up, so fins melt into the body with no seams.
// Each frame the CPU bends that rest mesh (jaw -> fin flex -> spine wave) with exact normals; all paint lives in rest space.
import { THREE, NOISE, TAU, PI, clamp, lerp, prog } from './core.js';

const lin = hex => { const c = new THREE.Color(hex); return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`; }; // sRGB hex -> linear GLSL literal
const f4 = x => x.toFixed(4);

// ---------- profile curves: natural cubic splines baked to tables (value + slope), linear beyond the ends ----------
function spline(pts) {
  const n = pts.length, x = pts.map(p => p[0]), y = pts.map(p => p[1]), m = new Array(n).fill(0), u = new Array(n).fill(0);
  for (let i = 1; i < n - 1; i++) { const s = (x[i] - x[i - 1]) / (x[i + 1] - x[i - 1]), p = s * m[i - 1] + 2; m[i] = (s - 1) / p; u[i] = (6 * ((y[i + 1] - y[i]) / (x[i + 1] - x[i]) - (y[i] - y[i - 1]) / (x[i] - x[i - 1])) / (x[i + 1] - x[i - 1]) - s * u[i - 1]) / p; }
  m[n - 1] = 0; for (let k = n - 2; k >= 0; k--) m[k] = m[k] * m[k + 1] + u[k];
  const N = 1024, a = x[0], b = x[n - 1], st = (b - a) / N, V = new Float64Array(N + 2), D = new Float64Array(N + 2);
  for (let i = 0, k = 0; i <= N; i++) {
    const q = a + st * i; while (k < n - 2 && q > x[k + 1]) k++;
    const h = x[k + 1] - x[k], A = (x[k + 1] - q) / h, B = 1 - A;
    V[i] = A * y[k] + B * y[k + 1] + ((A * A * A - A) * m[k] + (B * B * B - B) * m[k + 1]) * h * h / 6;
    D[i] = (y[k + 1] - y[k]) / h + ((1 - 3 * A * A) * m[k] + (3 * B * B - 1) * m[k + 1]) * h / 6;
  }
  V[N + 1] = V[N]; D[N + 1] = D[N];
  return { v: q => { if (q <= a) return V[0] + D[0] * (q - a); if (q >= b) return V[N] + D[N] * (q - b); const f = (q - a) / st, i = f | 0, k = f - i; return V[i] + (V[i + 1] - V[i]) * k; },
    d: q => { if (q <= a) return D[0]; if (q >= b) return D[N]; const f = (q - a) / st, i = f | 0, k = f - i; return D[i] + (D[i + 1] - D[i]) * k; } };
}

// ---------- implicit surface ----------
// Every part is an elliptical tube: G = n^2 + rho * X^2 - B(s). This turns G into a well-behaved distance near and far.
const dist = (G, g2) => { const g = Math.sqrt(g2) * 0.5; return G / (g + (G < 0 ? Math.sqrt(g * g - G) : g) + 1e-9); };
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * h * k / 6; };
const smax = (a, b, k) => -smin(-a, -b, k);

const S = {
  A: spline([[-1.95, -0.045], [-1.7, -0.004], [-1.4, 0.022], [-1.0, 0.075], [-0.5, 0.215], [0, 0.375], [0.5, 0.455], [1.0, 0.395], [1.4, 0.25], [1.7, 0.115], [1.88, 0.042], [2.0, 0]]), // half-height squared
  c: spline([[-1.95, 0.07], [-1.4, 0.065], [-1.0, 0.055], [-0.5, 0.03], [0, 0.01], [0.5, 0], [1.0, 0.01], [1.4, 0.035], [1.7, 0.05], [2.0, 0.045]]), // centre line
  w: spline([[-1.95, 0.6], [-1.4, 0.72], [-1.0, 0.8], [-0.3, 0.88], [0.4, 0.92], [1.0, 0.98], [1.4, 1.06], [1.7, 1.12], [2.0, 1.12]]), // width / height
};
// fins: o = span origin, d = span direction in yz, m = chord centre, a2 = half-chord squared, r = thickness / chord, k = fillet
const FINS = [
  { o: [0.5, 0], d: [1, 0], m: [[-0.4, 0.2], [0, 0.12], [0.3, -0.02], [0.6, -0.2], [0.83, -0.4]], a2: [[-0.42, -0.04], [-0.15, 0.1], [0.06, 0.12], [0.34, 0.066], [0.64, 0.019], [0.84, 0]], r: 0.17, k: 0.24 }, // dorsal
  { o: [0.17, 0], d: [1, 0], m: [[-0.2, -0.86], [0, -0.92], [0.18, -1.0], [0.36, -1.14]], a2: [[-0.2, -0.01], [0, 0.026], [0.18, 0.011], [0.36, 0]], r: 0.2, k: 0.12 }, // second dorsal
  { o: [-0.09, 0], d: [-1, 0], m: [[-0.2, -0.9], [0, -0.97], [0.16, -1.05], [0.3, -1.16]], a2: [[-0.2, -0.01], [0, 0.021], [0.16, 0.008], [0.3, 0]], r: 0.2, k: 0.1 }, // anal
  { o: [0.05, 0], d: [1, 0], m: [[-0.2, -1.36], [0, -1.42], [0.3, -1.55], [0.65, -1.76], [0.98, -1.985]], a2: [[-0.22, -0.01], [0, 0.036], [0.3, 0.031], [0.65, 0.013], [0.99, 0]], r: 0.2, k: 0.12 }, // tail, upper lobe
  { o: [0.05, 0], d: [-1, 0], m: [[-0.2, -1.36], [0, -1.42], [0.3, -1.57], [0.55, -1.74], [0.7, -1.86]], a2: [[-0.22, -0.01], [0, 0.036], [0.28, 0.021], [0.52, 0.007], [0.7, 0]], r: 0.2, k: 0.12 }, // tail, lower lobe
  { o: [-0.2, 0.4], d: [-0.45, 0.893], m: [[-0.3, 0.6], [0, 0.52], [0.4, 0.34], [0.75, 0.08], [1.0, -0.16]], a2: [[-0.34, -0.04], [0, 0.075], [0.4, 0.05], [0.75, 0.018], [1.0, 0]], r: 0.15, k: 0.18, pair: 1 }, // pectorals
  { o: [-0.28, 0.13], d: [-0.8, 0.6], m: [[-0.2, -0.45], [0, -0.52], [0.18, -0.62], [0.36, -0.78]], a2: [[-0.2, -0.02], [0, 0.026], [0.18, 0.013], [0.36, 0]], r: 0.2, k: 0.12, pair: 1 }, // pelvics
].map(f => ({ ...f, s0: f.a2[0][0] * 0.6, s1: f.a2[f.a2.length - 1][0], m: spline(f.m), a2: spline(f.a2) }));
const INFL = 0.022; // rounds every fin edge

// Mouth: a curved sheet y = mouthY(x) cut in from the front, opening into a chamber; the lips nearly touch at rest.
const M = { x0: 1.74, y0: -0.2, bend: 0.52, back: 1.13, lip: 0.02, room: 0.05, hx: 1.02, hy: -0.06 };
const mouthY = x => { const q = Math.max(M.x0 - x, -0.2), e = Math.max(q - 0.62, 0); return M.y0 + M.bend * (q * q - e * e); };
const sst = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };

function bodyD(x, y, z) {
  const A = S.A.v(x), c = S.c.v(x), w = S.w.v(x), iw = 1 / (w * w), Y = y - c;
  const G = Y * Y + z * z * iw - A, gx = -S.A.d(x) - 2 * Y * S.c.d(x) - 2 * z * z * iw / w * S.w.d(x), gz = 2 * z * iw;
  return dist(G, gx * gx + 4 * Y * Y + gz * gz);
}
// distance to an ellipse outline (few fixed-point steps), so the rounded fin edges keep an even radius
function ellD(x, y, a, b) {
  x = Math.abs(x); y = Math.abs(y); let tx = 0.7071, ty = 0.7071; const c = (a * a - b * b);
  for (let i = 0; i < 4; i++) { const ex = c * tx * tx * tx / a, ey = -c * ty * ty * ty / b, R = Math.hypot(a * tx - ex, b * ty - ey), Q = Math.hypot(x - ex, y - ey) + 1e-9; tx = clamp(((x - ex) * R / Q + ex) / a); ty = clamp(((y - ey) * R / Q + ey) / b); const l = Math.hypot(tx, ty) + 1e-9; tx /= l; ty /= l; }
  const d = Math.hypot(x - a * tx, y - b * ty); return x * x / (a * a) + y * y / (b * b) < 1 ? -d : d;
}
function finD(f, x, y, z, lim) { // lim: skip fins that cannot matter at this distance
  if (f.pair) z = Math.abs(z);
  const Y = y - f.o[0], Z = z - f.o[1], s = Y * f.d[0] + Z * f.d[1], n = Z * f.d[0] - Y * f.d[1], q = clamp(s, f.s0, f.s1), over = s - q;
  if (Math.abs(n) - 0.09 > lim || Math.abs(over) - INFL > lim) return 9;
  const a = Math.sqrt(Math.max(f.a2.v(q), 1e-6)), sl = f.m.d(q), k = 1 / Math.sqrt(1 + sl * sl), e = ellD((x - f.m.v(q)) * k, n, a * k, Math.min(a * f.r, a * k * 0.98));
  return (over ? Math.hypot(Math.max(e, 0), over) : e) - INFL;
}
function slotD(x, y, z, b) { // b = body distance: the chamber widens away from the lips
  const room = M.lip + M.room * sst(0.03, 0.14, -b) * sst(M.back + 0.02, M.back + 0.2, x);
  return smax(Math.abs(y - mouthY(x)) - room, M.back - x, 0.05);
}
function shape(x, y, z) {
  const b = bodyD(x, y, z); let d = b;
  for (const f of FINS) d = smin(d, finD(f, x, y, z, d + f.k), f.k);
  if (x > 0.95 && y < 0.3) d = smax(d, -slotD(x, y, z, b), 0.09);
  return d;
}
const grad = (x, y, z, e = 0.0025) => { const a = shape(x + e, y - e, z - e), b = shape(x - e, y - e, z + e), c = shape(x - e, y + e, z - e), d = shape(x + e, y + e, z + e); return [(a - b - c + d) / (4 * e), (-a - b + c + d) / (4 * e), (-a + b - c + d) / (4 * e)]; };

// jaw weight: 0 = skull, 1 = lower jaw. The change happens inside the open slot, then fans out through the cheek.
function jawW(x, y) {
  const back = Math.max(M.back + 0.03 - x, 0), dl = 0.018 + back * 0.75;
  return sst(M.hx - 0.6, M.hx + 0.12, x) * sst(-dl, dl, mouthY(x) - y);
}

// ---------- mesher: surface nets on a grid that is finer at the head and near the fin planes, then pulled onto the surface ----------
const axis = (from, to, h) => { const a = [from]; while (a[a.length - 1] < to) a.push(a[a.length - 1] + h(a[a.length - 1])); while ((a.length - 1) % 6) a.push(a[a.length - 1] + h(to)); return a; };
let REST = null;
function restMesh() {
  if (REST) return REST;
  const X = axis(-2.08, 2.06, x => (x > 1.0 ? 0.0235 : 0.029)), Y = axis(-0.86, 1.42, y => (y > -0.75 && y < 0.1 ? 0.0255 : 0.044)), Zp = axis(0, 1.4, z => (z < 0.1 ? 0.023 : 0.04));
  const Z = [...Zp.slice(1).reverse().map(z => -z), ...Zp], nx = X.length, ny = Y.length, nz = Z.length, V = new Float32Array(nx * ny * nz), id = (i, j, k) => (i * ny + j) * nz + k, BL = 6;
  // skip blocks that are clearly inside or outside
  for (let i = 0; i < nx - 1; i += BL) for (let j = 0; j < ny; j += BL) for (let k = 0; k < nz; k += BL) {
    const i1 = Math.min(i + BL, nx - 1), j1 = Math.min(j + BL, ny - 1), k1 = Math.min(k + BL, nz - 1);
    const d = shape((X[i] + X[i1]) / 2, (Y[j] + Y[j1]) / 2, (Z[k] + Z[k1]) / 2), R = Math.hypot(X[i1] - X[i], Y[j1] - Y[j], Z[k1] - Z[k]) / 2, far = Math.abs(d) > R * 1.7 + 0.05;
    for (let a = i; a <= i1; a++) for (let b = j; b <= j1; b++) for (let c = k; c <= k1; c++) { const q = id(a, b, c); if (far) { if (!V[q]) V[q] = d; } else V[q] = shape(X[a], Y[b], Z[c]) || 1e-9; }
  }
  const cell = new Int32Array(nx * ny * nz).fill(-1), P = [], E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]], v = new Float64Array(8);
  for (let i = 0; i < nx - 1; i++) for (let j = 0; j < ny - 1; j++) for (let k = 0; k < nz - 1; k++) {
    let mask = 0; for (let c = 0; c < 8; c++) { v[c] = V[id(i + (c >> 2), j + ((c >> 1) & 1), k + (c & 1))]; if (v[c] < 0) mask |= 1 << c; }
    if (mask === 0 || mask === 255) continue;
    let x = 0, y = 0, z = 0, n = 0;
    for (const [a, b] of E) if ((v[a] < 0) !== (v[b] < 0)) { const q = v[a] / (v[a] - v[b]); x += lerp(a >> 2, b >> 2, q); y += lerp((a >> 1) & 1, (b >> 1) & 1, q); z += lerp(a & 1, b & 1, q); n++; }
    cell[id(i, j, k)] = P.length / 3; P.push(lerp(X[i], X[i + 1], x / n), lerp(Y[j], Y[j + 1], y / n), lerp(Z[k], Z[k + 1], z / n));
  }
  const F = [], quad = (a, b, c, d, flip) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) [b, d] = [d, b];
    const L = (p, q) => (P[p * 3] - P[q * 3]) ** 2 + (P[p * 3 + 1] - P[q * 3 + 1]) ** 2 + (P[p * 3 + 2] - P[q * 3 + 2]) ** 2;
    if (L(a, c) < L(b, d)) F.push(a, b, c, a, c, d); else F.push(b, c, d, b, d, a);
  };
  // tangential relaxation + projection keeps triangles even and puts every vertex exactly on the surface
  const nv = P.length / 3, project = it => { for (let q = 0; q < nv; q++) for (let r = 0; r < it; r++) { const p = q * 3, d = shape(P[p], P[p + 1], P[p + 2]), g = grad(P[p], P[p + 1], P[p + 2]), l = g[0] * g[0] + g[1] * g[1] + g[2] * g[2] + 1e-6, s = clamp(d / l, -0.02, 0.02); P[p] -= g[0] * s; P[p + 1] -= g[1] * s; P[p + 2] -= g[2] * s; if (Math.abs(s) < 1e-5) break; } };
  project(2);
  for (let i = 1; i < nx - 1; i++) for (let j = 1; j < ny - 1; j++) for (let k = 1; k < nz - 1; k++) {
    const s = V[id(i, j, k)] < 0;
    if (s !== V[id(i + 1, j, k)] < 0) quad(cell[id(i, j - 1, k - 1)], cell[id(i, j, k - 1)], cell[id(i, j, k)], cell[id(i, j - 1, k)], !s);
    if (s !== V[id(i, j + 1, k)] < 0) quad(cell[id(i - 1, j, k - 1)], cell[id(i - 1, j, k)], cell[id(i, j, k)], cell[id(i, j, k - 1)], !s);
    if (s !== V[id(i, j, k + 1)] < 0) quad(cell[id(i - 1, j - 1, k)], cell[id(i, j - 1, k)], cell[id(i, j, k)], cell[id(i - 1, j, k)], !s);
  }
  const S0 = new Float64Array(P.length), cnt = new Float64Array(nv);
  for (let it = 0; it < 5; it++) {
    S0.fill(0); cnt.fill(0);
    for (let i = 0; i < F.length; i += 3) for (let c = 0; c < 3; c++) { const a = F[i + c], b = F[i + (c + 1) % 3]; for (let k = 0; k < 3; k++) { S0[a * 3 + k] += P[b * 3 + k]; S0[b * 3 + k] += P[a * 3 + k]; } cnt[a]++; cnt[b]++; }
    for (let i = 0; i < nv; i++) for (let k = 0; k < 3; k++) P[i * 3 + k] = lerp(P[i * 3 + k], S0[i * 3 + k] / cnt[i], 0.6);
    project(it === 4 ? 3 : 1);
  }
  const N = new Float32Array(P.length), W = new Float32Array(nv), GW = new Float32Array(nv * 2), DP = new Float32Array(nv), e = 0.002;
  for (let q = 0; q < nv; q++) { const p = q * 3, g = grad(P[p], P[p + 1], P[p + 2]), l = Math.hypot(...g) || 1; N[p] = g[0] / l; N[p + 1] = g[1] / l; N[p + 2] = g[2] / l; W[q] = jawW(P[p], P[p + 1]); GW[q * 2] = (jawW(P[p] + e, P[p + 1]) - jawW(P[p] - e, P[p + 1])) / (2 * e); GW[q * 2 + 1] = (jawW(P[p], P[p + 1] + e) - jawW(P[p], P[p + 1] - e)) / (2 * e); DP[q] = P[p] > 1 && P[p + 1] < 0.3 ? bodyD(P[p], P[p + 1], P[p + 2]) : 0.05; }
  REST = { P: new Float32Array(P), N, W, GW, DP, I: nv > 65535 ? new Uint32Array(F) : new Uint16Array(F) };
  return REST;
}

// ---------- deformation ----------
const NS = 512, SX0 = -2.2, SX1 = 2.2, cx = new Float64Array(NS + 2), cz = new Float64Array(NS + 2);
const FREQ = 6.6, WAVE = 1.62;
const beat = t => FREQ * t;
function deform(pose, src, outP, outN) { // src: { P, N, W, GW } in rest space
  const { t, swim, turn, jawA } = pose, ph = beat(t), n = src.P.length / 3, st = (SX1 - SX0) / NS;
  // lateral wave: small at the head, growing toward the tail, travelling backwards; a turn adds one steady curve
  const amp = x => { const q = (2 - x) / 4; return swim * (0.05 - 0.2 * q + 0.5 * q * q); }, dam = x => { const q = (2 - x) / 4; return swim * (-0.2 + q) * -0.25; }, dda = swim * 0.0625;
  const slope = x => { const a = ph + WAVE * x; return dam(x) * Math.sin(a) + amp(x) * WAVE * Math.cos(a) + turn * 0.34 * (x - 0.1); };
  const slope2 = x => { const a = ph + WAVE * x; return dda * Math.sin(a) + 2 * dam(x) * WAVE * Math.cos(a) - amp(x) * WAVE * WAVE * Math.sin(a) + turn * 0.34; };
  cx[0] = 0; cz[0] = 0;
  for (let i = 0; i <= NS; i++) { const m = slope(SX0 + st * (i + 0.5)), l = st / Math.sqrt(1 + m * m); cx[i + 1] = cx[i] + l; cz[i + 1] = cz[i] + l * m; }
  const mid = NS / 2, ox = cx[mid], oz = cz[mid] - amp(0) * Math.sin(ph) * 0.8 + turn * 0.12, roll = turn * 0.34, cr = Math.cos(roll), sr = Math.sin(roll);
  const flap = (0.1 * Math.sin(ph * 0.5 + 0.6) + 0.05) * Math.min(1, 0.4 + 0.6 * swim), sway = -0.22 * swim * Math.cos(ph + 0.4);
  for (let q = 0; q < n; q++) {
    const p = q * 3; let x = src.P[p], y = src.P[p + 1], z = src.P[p + 2], a = src.N[p], b = src.N[p + 1], c = src.N[p + 2];
    const w = src.W ? src.W[q] : 0;
    if (w > 0) { // jaw hinge: rotate by angle * w, with the exact normal for a varying weight
      const dx = x - M.hx, dy = y - M.hy, th = -jawA * w, C = Math.cos(th), s = Math.sin(th), ax = jawA * dy, ay = -jawA * dx, gx = src.GW ? src.GW[q * 2] : 0, gy = src.GW ? src.GW[q * 2 + 1] : 0;
      const k = (ax * a + ay * b) / Math.max(1 + ax * gx + ay * gy, 0.15), a1 = a - gx * k, b1 = b - gy * k;
      x = M.hx + C * dx - s * dy; y = M.hy + s * dx + C * dy; a = C * a1 - s * b1; b = s * a1 + C * b1;
    }
    const s = Math.abs(z) - 0.58; if (s > 0) { y += flap * s * s * 1.6; c -= Math.sign(z) * flap * s * 3.2 * b; } // pectoral tips
    const h = y - 0.62; if (h > 0) { z += sway * h * h; b -= 2 * sway * h * c; } // dorsal and tail tips trail the beat
    const y1 = cr * y - sr * z, b1 = cr * b - sr * c; z = sr * y + cr * z; y = y1; c = sr * b + cr * c; b = b1; // bank
    const f = (x - SX0) / st, i = clamp(f | 0, 0, NS), k = f - i, m = slope(x), l = 1 / Math.sqrt(1 + m * m), T = l, U = m * l, curv = slope2(x) * l * l; // heading (T, U) in xz
    outP[p] = cx[i] + (cx[i + 1] - cx[i]) * k - ox - U * z; outP[p + 1] = y; outP[p + 2] = cz[i] + (cz[i + 1] - cz[i]) * k - oz + T * z;
    a /= Math.max(1 - curv * z, 0.2); const nx = T * a - U * c, nz = U * a + T * c, L = 1 / Math.sqrt(nx * nx + b * b + nz * nz + 1e-12);
    outN[p] = nx * L; outN[p + 1] = b * L; outN[p + 2] = nz * L;
  }
}

// ---------- extra parts, all modelled in rest space and bent by the same function ----------
function bent(src, mat, extra = {}) {
  const g = new THREE.BufferGeometry(), p = new THREE.BufferAttribute(new Float32Array(src.P.length), 3), n = new THREE.BufferAttribute(new Float32Array(src.P.length), 3);
  p.setUsage(THREE.DynamicDrawUsage); n.setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', p); g.setAttribute('normal', n); g.setAttribute('rest', new THREE.BufferAttribute(src.P.slice ? src.P.slice() : src.P, 3));
  for (const k in extra) g.setAttribute(k, extra[k]);
  g.setIndex(new THREE.BufferAttribute(src.I, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2.8);
  const mesh = new THREE.Mesh(g, mat); mesh.castShadow = mesh.receiveShadow = true;
  mesh.userData.bend = pose => { deform(pose, src, p.array, n.array); p.needsUpdate = n.needsUpdate = true; };
  return mesh;
}
function merge(parts, w) { // [[geometry, matrix], ...] -> one source with a fixed jaw weight per part
  const P = [], N = [], I = [], W = [], v = new THREE.Vector3(), nm = new THREE.Matrix3();
  parts.forEach(([g, m, jw]) => { const o = P.length / 3; nm.getNormalMatrix(m); const p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m); P.push(v.x, v.y, v.z); v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); N.push(v.x, v.y, v.z); W.push(jw ?? w); }
    for (let i = 0; i < g.index.count; i++) I.push(o + g.index.getX(i)); });
  return { P: new Float32Array(P), N: new Float32Array(N), W: new Float32Array(W), I: new Uint16Array(I) };
}
// where the lip line meets a given depth under the skin, for a given z
function lipX(z, depth) { let a = M.back, b = 1.95; for (let i = 0; i < 30; i++) { const m = (a + b) / 2; if (bodyD(m, mouthY(m), z) < -depth) a = m; else b = m; } return a; }

const EYE = { x: 1.42, y: 0.2, rx: 0.175, ry: 0.2, rz: 0.12 };
function eyeFrames() {
  return [1, -1].map(s => {
    let a = 0, b = 1; for (let i = 0; i < 30; i++) { const m = (a + b) / 2; if (bodyD(EYE.x, EYE.y, m) < 0) a = m; else b = m; }
    const e = 0.004, n = new THREE.Vector3(bodyD(EYE.x + e, EYE.y, a) - bodyD(EYE.x - e, EYE.y, a), bodyD(EYE.x, EYE.y + e, a) - bodyD(EYE.x, EYE.y - e, a), bodyD(EYE.x, EYE.y, a + e) - bodyD(EYE.x, EYE.y, a - e)).normalize();
    const at = (n, sink) => { n.normalize(); n.z *= s; const u = new THREE.Vector3(0, 1, 0).addScaledVector(n, -n.y).normalize(), r = new THREE.Vector3().crossVectors(u, n); return { c: new THREE.Vector3(EYE.x, EYE.y, a * s).addScaledVector(n, sink), n, u, r }; };
    return { s, joy: at(n.clone(), -0.022), open: at(n.clone().setX(n.x + 0.45), -0.022) }; // open eyes look a little forward
  });
}

// ---------- materials ----------
const PAINT = /* glsl */`
float mouthY(float x){ float q = max(${f4(M.x0)} - x, -.2), e = max(q - .62, 0.); return ${f4(M.y0)} + ${f4(M.bend)} * (q * q - e * e); }
// five gill slits: signed distance-like value, thin and slightly curved
float gills(vec3 p){
  float v = (p.y - .035) / .2, k = floor((.76 - p.x - .05 * v * v) / .098 + .5); k = clamp(k, 0., 4.);
  float x = p.x - (.76 - k * .098) + .05 * v * v, len = 1. - .07 * abs(k - 1.5);
  float w = .0125 * sqrt(max(1. - v * v / (len * len), 0.)); return abs(p.z) > .2 && p.x > .2 ? abs(x) - w + .05 * smoothstep(len * .9, len * 1.02, abs(v)) : .06; }
float gillH(vec3 p){ float g = gills(p); return -.014 * (1. - smoothstep(-.012, .02, g)); }
float caustic(vec2 p, float t){ // two drifting folds of light
  vec2 q = p; float s = 0.; for (int i = 0; i < 3; i++) { float f = float(i); q += vec2(sin(q.y * 1.7 + t * .9 + f * 2.1), cos(q.x * 1.6 - t * .75 + f * 1.3)) * .55; s += pow(1. - abs(sin(q.x * 1.25 + q.y * .9 + f)), 5.); q = q.yx * 1.18; }
  return s * .55; }
`;
const BUMP = /* glsl */`
vec3 bumpF(vec3 vp, vec3 n, float hx, float hy){ vec3 sx = dFdx(vp), sy = dFdy(vp), r1 = cross(sy, n), r2 = cross(n, sx); float det = dot(sx, r1); return normalize(abs(det) * n - sign(det) * (hx * r1 + hy * r2)); }
`;
const SLATE = '#37849C', DEEP = '#17506E', CREAM = '#FFF0DA';

function bodyMaterial(envMap, U) {
  const m = new THREE.MeshPhysicalMaterial({ roughness: 0.5, clearcoat: 0.45, clearcoatRoughness: 0.3, envMap, envMapIntensity: 0.45 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = 'attribute vec3 rest; attribute float depth; varying vec3 vR; varying vec3 vWS; varying float vUp, vDp;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vR = rest; vDp = depth; float sc = length(modelMatrix[0].xyz); vWS = (modelMatrix * vec4(position, 1.)).xyz / sc; vUp = normalize(mat3(modelMatrix) * normal).y;`);
    s.fragmentShader = `varying vec3 vR; varying vec3 vWS; varying float vUp, vDp; uniform float uT, uCaus;\n${NOISE}${PAINT}${BUMP}\n` + s.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 P = vR; float az = abs(P.z), px = length(fwidth(P)), aa = max(px, .002);
        float n1 = vnoise(P * vec3(2.6, 3.4, 3.4) + 4.), n2 = vnoise(P * vec3(9., 12., 12.) + 9.);
        // countershading: slate back over cream belly, with a soft wavy edge that runs under the eye and out along the fins
        float edge = -.06 + .05 * sin(P.x * 3.1 + .6) + .022 * sin(P.x * 8.3 + 1.) + (n1 - .5) * .07;
        edge += .1 * smoothstep(1.25, 1.8, P.x) - .16 * smoothstep(-.5, -1.15, P.x) - 1.2 * smoothstep(-1.1, -1.5, P.x);
        edge = mix(edge, -.232 - (az - .4) * .504, smoothstep(.5, .6, az));
        float back = smoothstep(-.05, .055, P.y - edge);
        vec3 sl = mix(${lin(SLATE)}, ${lin(DEEP)}, smoothstep(.12, .75, P.y + (n1 - .5) * .22));
        float tip = max(max(smoothstep(.95, 1.3, P.y + P.x * .12), smoothstep(1.02, 1.34, az)), smoothstep(-1.62, -2., P.x - abs(P.y) * .12) * smoothstep(.2, .6, abs(P.y - .05)));
        sl = mix(sl, ${lin('#0F3B57')}, tip * .7); sl *= .93 + .14 * n2; sl = mix(sl, ${lin('#63B9C6')}, smoothstep(.12, -.02, P.y - edge) * .35);
        vec3 cr = mix(${lin(CREAM)}, ${lin('#F3D9C3')}, smoothstep(-.3, -.62, P.y) * .4) * (.97 + .05 * n2);
        cr *= mix(1., .66, smoothstep(-.1, .75, vUp)); diffuseColor.rgb = mix(cr, sl, back);
        // blush, gill slits, mouth
        vec2 bq = (P.xy - vec2(1.13, .06)) / vec2(.1, .07); diffuseColor.rgb = mix(diffuseColor.rgb, ${lin('#FF9C94')}, .5 * exp(-dot(bq, bq) * 1.6) * step(.2, az));
        vec2 nq = (vec2(P.x * .9 + P.y * .45, P.y) - vec2(1.66, .005)) / vec2(.034, .017); diffuseColor.rgb *= 1. - .75 * (1. - smoothstep(.7, 1.25, length(nq))) * step(.03, az);
        float gl = gills(P); diffuseColor.rgb *= mix(1., .24, 1. - smoothstep(-.006, .012, gl));
        float my = P.y - mouthY(P.x), inM = (1. - smoothstep(${f4(M.lip + 0.013)}, ${f4(M.lip + 0.013)} + aa * 1.2, abs(my))) * smoothstep(${f4(M.back - 0.035)}, ${f4(M.back - 0.02)}, P.x);
        inM = max(inM, smoothstep(-.03, -.04, vDp)); diffuseColor.rgb = mix(diffuseColor.rgb, mix(${lin('#0C2636')}, mix(${lin('#5E1A30')}, ${lin('#3D0815')}, smoothstep(-.06, -.2, vDp)), smoothstep(${f4(M.back)}, ${f4(M.back + 0.16)}, P.x)), inM);
        // light ripples on everything that faces up
        float cs = caustic(vWS.xz * 2.1 + vec2(vWS.y * .5, 0.), uT); diffuseColor.rgb *= 1. + uCaus * cs * smoothstep(.1, .8, vUp) * .95 * (1. - inM);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor + .08 * (n2 - .5), .3, inM);')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= 1. - .85 * inM; material.specularColor *= 1. - .8 * inM; material.specularF90 *= 1. - .8 * inM;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        float sk = (1. - smoothstep(.003, .009, px)) * .0006; sk = sk > .00005 ? sk * vnoise(P * vec3(80., 110., 110.)) : 0.;
        vec2 dh = vec2(dFdx(sk), dFdy(sk)); vec3 Px = dFdx(P), Py = dFdy(P);
        if (abs(P.x - .56) < .32 && abs(P.y) < .32) { float h0 = gillH(P); dh += vec2(gillH(P + Px), gillH(P + Py)) - h0; }
        if (inM < .5) normal = bumpF(-vViewPosition, normal, dh.x, dh.y);`)
      .replace('#include <opaque_fragment>', `float fr = pow(1. - saturate(dot(normalize(vViewPosition), nonPerturbedNormal)), 3.); outgoingLight += diffuseColor.rgb * .2 * (1. - back) * (1. - inM); outgoingLight += ${lin('#7FE3F2')} * fr * .22 * (.35 + .65 * smoothstep(-.4, .7, vUp));
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'shark-body'; return m;
}

function eyeMaterial(envMap, U) {
  const m = new THREE.MeshPhysicalMaterial({ roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.05, envMap, envMapIntensity: 0.7 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = 'attribute vec3 loc; varying vec3 vL;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvL = loc;');
    s.fragmentShader = 'varying vec3 vL; uniform float uLid, uWow;\nfloat eyeSkin, eyeGlint;\n' + s.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 q = vL.xy; float a = max(length(fwidth(q)), .004), r = length(q - vec2(.07, .0)), pr = mix(.7, .52, uWow);
        vec3 iris = mix(${lin('#0B3550')}, ${lin('#2FC3D6')}, smoothstep(.25, -.75, q.y));
        vec3 col = mix(${lin('#EFE6D6')}, iris, 1. - smoothstep(.86 - a, .86 + a, r)); col = mix(col, ${lin('#041019')}, max(1. - smoothstep(pr - .05, pr + .05, r), smoothstep(.79, .85, r) * (1. - smoothstep(.86, .9, r))));
        eyeGlint = max(1. - smoothstep(.2 - a, .2 + a, length((q - vec2(.27, .36)) * vec2(1.08, 1.))), .75 * (1. - smoothstep(.085 - a, .085 + a, length(q - vec2(-.24, -.34)))));
        // lids: skin slides over the ball from above and below and meets on a curve
        float c = .42 * q.x * q.x - .3, up = mix(c, 1.35, uLid), lo = mix(c, -1.35, uLid);
        eyeSkin = max(smoothstep(-a, a, q.y - up), smoothstep(-a, a, lo - q.y));
        float ln = min(abs(q.y - up), abs(q.y - lo)) / sqrt(1. + pow(.84 * q.x, 2.)), th = mix(.05, .085, 1. - uLid) * sqrt(max(1. - pow(q.x / .8, 4.), 0.));
        float ink = (1. - smoothstep(th - a, th + a, ln)) * step(vL.z, 2.) * smoothstep(1.02, .9, length(q));
        vec3 sk = mix(${lin(SLATE)}, ${lin(DEEP)}, .12 + .1 * q.y); col = mix(col, sk, eyeSkin); col = mix(col, ${lin('#06141F')}, ink); eyeGlint *= (1. - eyeSkin) * (1. - ink); eyeSkin *= 1. - ink;
        diffuseColor.rgb = col;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(.18, .42, eyeSkin);')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= 1. - .75 * eyeSkin;')
      .replace('#include <opaque_fragment>', 'outgoingLight = mix(outgoingLight, vec3(1.7, 1.72, 1.65), eyeGlint);\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'shark-eye'; return m;
}

// ---------- the character ----------
export function makeShark({ envMap }) {
  const group = new THREE.Group(), U = { uT: { value: 0 }, uCaus: { value: 1 }, uLid: { value: 1 }, uWow: { value: 0 } };
  const rest = restMesh(), body = bent(rest, bodyMaterial(envMap, U), { depth: new THREE.BufferAttribute(rest.DP, 1) }); group.add(body);

  // teeth: small rounded pegs just inside the lips; tongue on the floor of the mouth
  const peg = new THREE.SphereGeometry(1, 14, 10), teeth = [], mat4 = (x, y, z, sx, sy, sz) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(sx, sy, sz));
  for (let i = 0; i < 8; i++) { const z = (i - 3.5) * 0.098, x = lipX(z, 0.07); teeth.push([peg, mat4(x, mouthY(x) + 0.03, z, 0.03, 0.066, 0.036), 0]); }
  for (let i = 0; i < 7; i++) { const z = (i - 3) * 0.095, x = lipX(z, 0.075); teeth.push([peg, mat4(x, mouthY(x) - 0.032, z, 0.027, 0.05, 0.032), 1]); }
  const tooth = merge(teeth), tooth0 = tooth.P.slice(), pv = peg.attributes.position.count; tooth.P = tooth.P.slice();
  const growTeeth = k => { for (let i = 0; i < tooth.P.length; i++) { const o = teeth[(i / 3 / pv) | 0][1].elements[12 + i % 3], up = i % 3 === 1 ? (teeth[(i / 3 / pv) | 0][2] ? -0.03 : 0.04) * (1 - k) : 0; tooth.P[i] = o + (tooth0[i] - o) * lerp(0.35, 1, k) + up; } };
  group.add(bent(tooth, new THREE.MeshPhysicalMaterial({ color: '#FFFBF0', roughness: 0.25, clearcoat: 0.8, clearcoatRoughness: 0.15, envMap, envMapIntensity: 0.7 })));
  const tongue = merge([[new THREE.SphereGeometry(1, 32, 20), mat4(1.37, mouthY(1.4) - 0.052, 0, 0.2, 0.05, 0.17), 1]]), tongue0 = tongue.P.slice(); tongue.P = tongue.P.slice();
  const sinkTongue = k => { for (let i = 1; i < tongue.P.length; i += 3) tongue.P[i] = tongue0[i] - 0.09 * (1 - k); };
  group.add(bent(tongue, new THREE.MeshPhysicalMaterial({ color: '#FF7078', roughness: 0.4, clearcoat: 0.6, envMap, envMapIntensity: 0.4 })));

  // eyes: glossy domes, rebuilt each frame so they can widen
  const dome = new THREE.SphereGeometry(1, 36, 24), dp = dome.attributes.position, ne = dp.count, frames = eyeFrames();
  const eye = { P: new Float32Array(ne * 6), N: new Float32Array(ne * 6), W: null, I: new Uint16Array(dome.index.count * 2) }, loc = new Float32Array(ne * 6);
  frames.forEach((f, e) => { for (let i = 0; i < ne; i++) loc.set([dp.getX(i) * f.s, dp.getY(i), dp.getZ(i)], (e * ne + i) * 3); for (let i = 0; i < dome.index.count; i++) eye.I[e * dome.index.count + i] = dome.index.getX(i) + e * ne; });
  const eyes = bent(eye, eyeMaterial(envMap, U), { loc: new THREE.BufferAttribute(loc, 3) }); group.add(eyes);
  const v = new THREE.Vector3(), w = new THREE.Vector3(), I4 = new THREE.Matrix4();
  // happy eyes: a raised glossy arc that hugs the cheek
  const arcs = frames.flatMap(({ joy: f }) => {
    const pts = []; for (let i = 0; i <= 20; i++) { const a = PI * lerp(0.06, 0.94, i / 20), p = f.c.clone().addScaledVector(f.r, 0.145 * Math.cos(a)).addScaledVector(f.u, 0.17 * Math.sin(a) - 0.075); for (let k = 0; k < 8; k++) p.addScaledVector(f.n, -bodyD(p.x, p.y, p.z) + 0.006); pts.push(p); }
    const cap = new THREE.SphereGeometry(0.027, 14, 10), at = p => new THREE.Matrix4().makeTranslation(p.x, p.y, p.z);
    return [[new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.027, 12), I4], [cap, at(pts[0])], [cap, at(pts[20])]];
  });
  const joy = bent(merge(arcs, 0), new THREE.MeshPhysicalMaterial({ color: '#06141F', roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.08, envMap, envMapIntensity: 0.7 })); group.add(joy);
  function shapeEyes(k) {
    const sx = EYE.rx * k, sy = EYE.ry * k, sz = EYE.rz;
    frames.forEach((fr, e) => { const f = fr.open; for (let i = 0; i < ne; i++) { const x = dp.getX(i), y = dp.getY(i), z = dp.getZ(i), o = (e * ne + i) * 3;
      v.copy(f.c).addScaledVector(f.r, x * sx).addScaledVector(f.u, y * sy).addScaledVector(f.n, z * sz); w.set(0, 0, 0).addScaledVector(f.r, x / sx).addScaledVector(f.u, y / sy).addScaledVector(f.n, z / sz).normalize();
      eye.P[o] = v.x; eye.P[o + 1] = v.y; eye.P[o + 2] = v.z; eye.N[o] = w.x; eye.N[o + 1] = w.y; eye.N[o + 2] = w.z; } });
  }

  const st = { t: 0, swim: 1, turn: 0, jaw: 0, caustics: 1, mood: 'awake', from: null, to: null };
  function apply() {
    const { t, mood, from, to } = st, IN = 0.12, OUT = 0.12;
    const k = Math.min(from == null ? 1 : prog(t, from, from + 0.28), to == null ? 1 : 1 - prog(t, to - 0.28, to)), e = k * k * (3 - 2 * k); // how much of the mood's expression is on
    let lid = 1; if (mood !== 'happy') { const b = (t + 1.9) % 2.9; if (b < 0.2) lid = Math.abs(b / 0.1 - 1); if (from != null) lid = Math.min(lid, clamp((t - from) / IN)); if (to != null) lid = Math.min(lid, clamp((to - t) / OUT)); } else lid = 0;
    U.uT.value = t; U.uCaus.value = st.caustics; U.uLid.value = lid * lid * (3 - 2 * lid); eyes.visible = mood !== 'happy'; joy.visible = !eyes.visible; U.uWow.value = mood === 'wow' ? e : 0;
    const jaw = Math.max(clamp(st.jaw), mood === 'happy' ? e * (0.62 + 0.05 * Math.sin(t * 7)) : mood === 'wow' ? e * 0.5 : 0);
    shapeEyes(mood === 'wow' ? 1 + 0.17 * e : 1);
    sinkTongue(sst(0, 0.3, jaw)); growTeeth(sst(0, 0.16, jaw) * (mood === 'wow' ? 1 - 0.45 * e : 1));
    const pose = { t, swim: st.swim, turn: clamp(st.turn, -1, 1), jawA: lerp(-0.085, 0.5, jaw) };
    group.children.forEach(c => { if (c.visible) c.userData.bend(pose); });
  }
  function update(t, { swim = 1, turn = 0, jaw = 0, caustics = 1 } = {}) { Object.assign(st, { t, swim, turn, jaw, caustics }); apply(); }
  function setMood(mood, t = st.t, { from = null, to = null } = {}) { Object.assign(st, { mood, t, from, to }); apply(); }
  apply();
  return { group, update, setMood };
}
