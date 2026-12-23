// The octopus. Faces +z, up +y, about 4 units tall, centred near the origin. Everything is a pure function of t.
// Arms are curvature-driven curves with twist-free frames, so any blend of poses bends smoothly. One continuous skirt grows
// out of the head and drapes over all eight arm bases (the web). Paint lives in rest space, so it never slides over the skin.
import { THREE, NOISE, TAU, PI, clamp, lerp, prog, rng, beat, mainHeart, TL } from './core.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const lin = hex => { const c = new THREE.Color(hex); return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`; }; // sRGB hex -> linear GLSL literal
const sst = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
const RAD = PI / 180;

// ---------- head and mantle: implicit surface in rest space ----------
const ell = (x, y, z, c, r) => { const a = (x - c[0]) / r[0], b = (y - c[1]) / r[1], d = (z - c[2]) / r[2], k0 = Math.sqrt(a * a + b * b + d * d), k1 = Math.hypot(a / r[0], b / r[1], d / r[2]) + 1e-9; return k0 * (k0 - 1) / k1; };
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * h * k / 6; };
const BULGE = [0.39, 0.31, 0.33];
function bodyD(x, y, z) {
  let d = smin(ell(x, y, z, [0, 1.12, -0.24], [0.84, 0.86, 0.8]), ell(x, y, z, [0, 0.12, 0.05], [0.66, 0.47, 0.57]), 0.62);
  return smin(d, ell(Math.abs(x), y, z, BULGE, [0.285, 0.285, 0.285]), 0.22);
}
const bodyN = (x, y, z, e = 0.003) => { const v = new THREE.Vector3(bodyD(x + e, y, z) - bodyD(x - e, y, z), bodyD(x, y + e, z) - bodyD(x, y - e, z), bodyD(x, y, z + e) - bodyD(x, y, z - e)); return v.normalize(); };
function ray(o, d) { let r = 2.2; for (let i = 0; i < 60; i++) { const s = bodyD(o.x + d.x * r, o.y + d.y * r, o.z + d.z * r); r -= s * 0.8; if (Math.abs(s) < 1e-5) break; } return new THREE.Vector3(o.x + d.x * r, o.y + d.y * r, o.z + d.z * r); }

// the mantle breathes, leans and streamlines; the organs inside go through the same function
function warp(p, w) { // p: [x, y, z] in place, w: { br, lx, lz, jet }
  const m = sst(0.4, 1.15, p[1]), h = Math.max(p[1] - 0.45, 0), s = 1 + m * (w.br - 0.13 * w.jet);
  p[0] = p[0] * s + w.lx * h * h; p[2] = (p[2] + 0.2 * m) * s - 0.2 * m + w.lz * h * h + 0.2 * m * w.jet; p[1] += h * (0.16 * w.jet - w.br * 0.35);
  return p;
}

// ---------- arms ----------
const NR = 100, LEN = 2.8, NA = 8, SEG = 20, WEB = 0.42; // rings, length, arms, tube sides, web reach along the arm
const armR = s => lerp(0.225, 0.03, Math.pow(s, 0.78)); // full thickness
const tubeR = s => armR(s) * (s > 0.96 ? Math.sqrt(Math.max(1 - ((s - 0.96) / 0.04) ** 2, 0)) : 1) * (0.94 + 0.06 * sst(WEB * 0.8, WEB, s)) * (0.45 + 0.55 * sst(0, 0.16, s));
// bend angle along the arm at six even stations: 0 = straight down, 90 = straight out, more = curling up. Pairs run front to rear.
const POSES = {
  float: { th: [[34, 48, 30, 40, 118, 266], [36, 52, 30, 28, 96, 246], [38, 58, 44, 46, 88, 196], [34, 50, 40, 40, 84, 210]], az: [24, 68, 108, 152], psi: [[0, 0, 4, 14, 20, 20], [0, 0, 0, -6, -14, -20], [0, 4, 10, 16, 20, 20], [0, 0, 0, 0, 0, 0]], amp: 0.34, sp: 1.7 },
  reach: { th: [[44, 72, 82, 88, 112, 200], [46, 84, 104, 110, 92, 44], [48, 92, 126, 142, 160, 266], [40, 58, 48, 50, 92, 208]], az: [24, 52, 84, 128], psi: [[0, 0, -8, -14, -6, 10], [0, 6, 14, 24, 34, 40], [0, 4, 8, 10, 8, 0], [0, 0, 0, 0, 0, 0]], amp: 0.42, sp: 2.1 },
  jet: { th: [[20, 3, -5, -4, -2, 2], [20, 3, -5, -4, -2, 2], [20, 3, -5, -4, -2, 2], [20, 3, -5, -4, -2, 2]], az: [22.5, 67.5, 112.5, 157.5], psi: [[0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0]], amp: 0.075, sp: 5.2 },
};
const key = (a, s) => { const f = clamp(s, 0, 0.99999) * (a.length - 1), i = f | 0, u = f - i, g = j => a[clamp(j, 0, a.length - 1)], p0 = i ? g(i - 1) : 2 * g(0) - g(1), p1 = g(i), p2 = g(i + 1), p3 = i + 2 < a.length ? g(i + 2) : 2 * p2 - p1; return 0.5 * (2 * p1 + (p2 - p0) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (3 * p1 - p0 - 3 * p2 + p3) * u * u * u); };
const ARMS = Array.from({ length: NA }, (_, i) => { const j = i < 4 ? i : 7 - i, sg = i < 4 ? 1 : -1; return { j, sg, az: sg * (22.5 + 45 * j) * RAD, ph: [0, 1.9, 4.0, 5.6, 2.6, 0.8, 5.0, 3.1][i], v: [0, 14, -10, 8, -16, -8, 12, -6][i] }; }); // ordered round the ring
const arm = Array.from({ length: NA }, () => ({ P: new Float64Array((NR + 1) * 3), T: new Float64Array((NR + 1) * 3), D: new Float64Array((NR + 1) * 3), B: new Float64Array((NR + 1) * 3) }));

function solveArms(t, name, k, still) {
  const A = POSES.float, Q = POSES[name] || A, ds = LEN / NR, jet = name === 'jet' ? k : 0;
  ARMS.forEach((a, i) => {
    const { P, T, D, B } = arm[i], azd = a.sg * lerp(A.az[a.j], Q.az[a.j], k) * RAD, rx = Math.sin(azd), rz = Math.cos(azd), w = still ? 0 : 1;
    const wave = (p, s, q) => w * p.amp * (Math.pow(s, 1.15) * Math.sin(p.sp * t - 5.2 * s + a.ph + q) + 0.35 * s * Math.sin(p.sp * 0.53 * t - 2.2 * s + a.ph * 2.3 + q));
    const th = s => lerp(key(A.th[a.j], s) * RAD + wave(A, s, 0), key(Q.th[a.j], s) * RAD + wave(Q, s, 0), k) + (1 - jet) * a.v * RAD * s * s * 1.6;
    const ps = s => a.sg * (lerp(key(A.psi[a.j], s), key(Q.psi[a.j], s), k) * RAD) + 0.7 * lerp(wave(A, s, 1.7), wave(Q, s, 1.7), k);
    const r0 = lerp(0.3, 0.27, jet); let px = Math.sin(a.az) * r0, py = -0.2 - 0.02 * a.j, pz = 0.04 + Math.cos(a.az) * r0;
    let h = th(0), q = ps(0), c = Math.cos(h), s = Math.sin(h), Tx = rx * s, Ty = -c, Tz = rz * s, Dx = rx * c, Dy = s, Dz = rz * c;
    let Bx = Ty * Dz - Tz * Dy, By = Tz * Dx - Tx * Dz, Bz = Tx * Dy - Ty * Dx;
    for (let n = 0; n <= NR; n++) {
      const o = n * 3; P[o] = px; P[o + 1] = py; P[o + 2] = pz; T[o] = Tx; T[o + 1] = Ty; T[o + 2] = Tz; D[o] = Dx; D[o + 1] = Dy; D[o + 2] = Dz; B[o] = Bx; B[o + 1] = By; B[o + 2] = Bz;
      const u = (n + 1) / NR, h1 = th(u), q1 = ps(u), lim = 0.7 * ds / armR(u); let dh = h1 - h, dq = q1 - q; h = h1; q = q1; // curvature stays below 1 / thickness, so nothing can pinch
      const l = Math.hypot(dh, dq); if (l > lim) { const f = (lim * (2 - lim / l)) / l; dh *= Math.min(f, 1); dq *= Math.min(f, 1); }
      px += Tx * ds / 2; py += Ty * ds / 2; pz += Tz * ds / 2;
      c = Math.cos(dh); s = Math.sin(dh); let x = Tx, y = Ty, z = Tz; Tx = x * c + Dx * s; Ty = y * c + Dy * s; Tz = z * c + Dz * s; Dx = Dx * c - x * s; Dy = Dy * c - y * s; Dz = Dz * c - z * s;
      c = Math.cos(dq); s = Math.sin(dq); x = Tx; y = Ty; z = Tz; Tx = x * c + Bx * s; Ty = y * c + By * s; Tz = z * c + Bz * s; Bx = Bx * c - x * s; By = By * c - y * s; Bz = Bz * c - z * s;
      px += Tx * ds / 2; py += Ty * ds / 2; pz += Tz * ds / 2;
    }
  });
}
const at = (A, s, o) => { const f = clamp(s, 0, 1) * NR, i = Math.min(f | 0, NR - 1), k = f - i, a = i * 3; return A[a + o] + (A[a + 3 + o] - A[a + o]) * k; };

// ---------- geometry helpers ----------
function dyn(nv, index, aux) {
  const g = new THREE.BufferGeometry(); for (const n of ['position', 'normal']) { const a = new THREE.BufferAttribute(new Float32Array(nv * 3), 3); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); }
  g.setAttribute('rest', new THREE.BufferAttribute(new Float32Array(nv * 3), 3)); g.setAttribute('aux', new THREE.BufferAttribute(aux || new Float32Array(nv * 3), 3)); // aux: paler underside, dark inside, has a face
  g.setIndex(index); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 4.5); return g;
}
const gridIndex = (rows, cols, wrap, flip, o = 0, out = []) => { for (let i = 0; i < rows - 1; i++) for (let j = 0; j < (wrap ? cols : cols - 1); j++) { const a = o + i * cols + j, b = o + i * cols + (j + 1) % cols, c = a + cols, d = b + cols; flip ? out.push(a, b, c, b, d, c) : out.push(a, c, b, b, c, d); } return out; };

function makeBody() {
  const ico = new THREE.IcosahedronGeometry(1, 30); ico.deleteAttribute('uv'); ico.deleteAttribute('normal'); const s = mergeVertices(ico, 1e-5), n = s.attributes.position.count, R = new Float32Array(n * 3), aux = new Float32Array(n * 3), o = new THREE.Vector3(0, 0.55, -0.03), d = new THREE.Vector3();
  for (let i = 0; i < n; i++) { d.fromBufferAttribute(s.attributes.position, i).normalize(); const p = ray(o, d); R.set([p.x, p.y, p.z], i * 3); aux[i * 3] = sst(-0.1, -0.3, p.y); aux[i * 3 + 2] = 1; }
  const g = dyn(n, [...s.index.array], aux), P = g.attributes.position.array, v = [0, 0, 0];
  return { g, update(w) { for (let i = 0; i < n * 3; i += 3) { v[0] = R[i]; v[1] = R[i + 1]; v[2] = R[i + 2]; warp(v, w); P[i] = v[0]; P[i + 1] = v[1]; P[i + 2] = v[2]; } g.computeVertexNormals(); } };
}
function makeTubes() {
  const row = SEG, nv = NA * (NR + 1) * row, idx = [], aux = new Float32Array(nv * 3), cs = [], sn = [], Rr = [], dR = [];
  for (let j = 0; j < SEG; j++) { cs.push(Math.cos(j / SEG * TAU)); sn.push(Math.sin(j / SEG * TAU)); }
  for (let n = 0; n <= NR; n++) { Rr.push(tubeR(n / NR)); dR.push((tubeR(Math.min(n / NR + 0.004, 1)) - tubeR(Math.max(n / NR - 0.004, 0))) / (0.008 * LEN)); }
  for (let i = 0; i < NA; i++) { gridIndex(NR + 1, row, true, true, i * (NR + 1) * row, idx); for (let n = 0; n <= NR; n++) for (let j = 0; j < row; j++) aux[(i * (NR + 1) * row + n * row + j) * 3] = sst(0.15, -0.5, cs[j] + 0.75 * (1 - sst(WEB * 0.8, WEB * 1.7, n / NR))); }
  const g = dyn(nv, idx, aux), P = g.attributes.position.array, N = g.attributes.normal.array;
  return { g, update() { let o = 0; for (let i = 0; i < NA; i++) { const a = arm[i]; for (let n = 0; n <= NR; n++) { const q = n * 3, r = Rr[n], m = clamp(dR[n], -1.5, 1.5), l = 1 / Math.sqrt(1 + m * m);
    for (let j = 0; j < SEG; j++, o += 3) for (let x = 0; x < 3; x++) { const e = a.D[q + x] * cs[j] + a.B[q + x] * sn[j] * 1.04; P[o + x] = a.P[q + x] + e * r; N[o + x] = (e - a.T[q + x] * m) * l; } } } } };
}
// skirt: leaves the head tangentially, then drapes over the arms with smooth valleys between them; a second layer closes it underneath
const SU = 16, SV = 30;
function makeSkirt() {
  const cols = NA * SU, nv = cols * SV * 2, idx = gridIndex(SV, cols, true, false), aux = new Float32Array(nv * 3), head = new Float32Array(cols * SV * 3), headN = new Float32Array(cols * 3), o = new THREE.Vector3(0, 0.05, 0.05), d = new THREE.Vector3();
  gridIndex(SV, cols, true, true, cols * SV, idx); for (let i = cols * SV; i < nv; i++) aux[i * 3] = sst(1, 0.6, ((i / cols | 0) - SV) / (SV - 1));
  for (let i = 0; i < SV; i++) for (let j = 0; j < cols; j++) { const f = j / SU, a0 = ARMS[(f | 0) % NA].az, az = a0 + (f % 1) * 45 * RAD * 1, el = -(0.21 + 0.13 * Math.pow(Math.max(Math.cos(az), 0), 3) + 1.0 * i / (SV - 1)); d.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)); const p = ray(o, d); head.set([p.x, p.y, p.z], (i * cols + j) * 3); if (!i) { const n = bodyN(p.x, p.y, p.z); headN.set([n.x, n.y, n.z], j * 3); } }
  const g = dyn(nv, idx, aux), P = g.attributes.position.array, N = g.attributes.normal.array, AN = new Float32Array(cols * SV * 4);
  return { g, update() {
    for (let L = 0; L < 2; L++) for (let i = 0; i < SV; i++) { const v = i / (SV - 1), bl = sst(0.0, 0.5, v), edge = Math.sqrt(Math.max(1 - Math.pow(v, 10), 0));
      for (let j = 0; j < cols; j++) {
        const f = j / SU, a = arm[(f | 0) % NA], b = arm[((f | 0) + 1) % NA], u = f % 1, q = (L * cols * SV + i * cols + j) * 3, H = (i * cols + j) * 3;
        const s = WEB * (0.03 + 0.97 * v) * (1 - 0.5 * Math.pow(Math.sin(PI * u), 0.8) * v), r = armR(s); let gap = 0, dl = 0; const c = [0, 0, 0], e = [0, 0, 0];
        for (let x = 0; x < 3; x++) { const pa = at(a.P, s, x), pb = at(b.P, s, x); gap += (pa - pb) ** 2; c[x] = lerp(pa, pb, u); e[x] = lerp(at(a.D, s, x), at(b.D, s, x), u); dl += e[x] * e[x]; }
        gap = Math.sqrt(gap); dl = Math.sqrt(dl) + 1e-6; const x1 = Math.min(u, 1 - u) * gap / r, two = Math.exp(-x1 * x1 / 2) + Math.exp(-((gap / r - x1) ** 2) / 2);
        const top = 0.014 * edge + r * Math.min(two, 1.05) * lerp(1.015, 0.86, sst(0.72, 1, v)) * lerp(1, lerp(0.4, 1, Math.exp(-x1 * x1)), sst(0.5, 1, v)), off = L ? lerp(top, -(0.014 + 0.6 * r * Math.exp(-x1 * x1 / 0.9)), edge) : top; // the layers meet in a closed rim
        for (let x = 0; x < 3; x++) { const w = c[x] + e[x] / dl * off; P[q + x] = L ? lerp(head[H + x] * 0.86, w, sst(0, 0.3, v)) : lerp(head[H + x], w, bl); }
        if (!L) { const A = u < 0.5 ? a : b, h = (i * cols + j) * 4; let l = 0, tn = 0; for (let x = 0; x < 3; x++) { AN[h + x] = P[q + x] - at(A.P, s, x); tn += AN[h + x] * at(A.T, s, x); } for (let x = 0; x < 3; x++) { AN[h + x] -= tn * at(A.T, s, x); l += AN[h + x] ** 2; } l = 1 / Math.sqrt(l + 1e-9); for (let x = 0; x < 3; x++) AN[h + x] *= l; AN[h + 3] = sst(0.45, 0.8, v) * sst(1.25, 0.75, x1); }
      } }
    g.computeVertexNormals();
    for (let i = 0; i < cols * SV; i++) { const k = AN[i * 4 + 3]; if (k > 0) { let l = 0; for (let x = 0; x < 3; x++) { N[i * 3 + x] = lerp(N[i * 3 + x], AN[i * 4 + x], k); l += N[i * 3 + x] ** 2; } l = 1 / Math.sqrt(l); for (let x = 0; x < 3; x++) N[i * 3 + x] *= l; } }
    for (let j = 0; j < cols; j++) for (let i = 0; i < 4; i++) { const q = (i * cols + j) * 3, k = 1 - i / 4; let l = 0; for (let x = 0; x < 3; x++) { N[q + x] = lerp(N[q + x], headN[j * 3 + x], k); l += N[q + x] ** 2; } l = 1 / Math.sqrt(l); for (let x = 0; x < 3; x++) N[q + x] *= l; }
  } };
}
// funnel: a short soft spout on the animal's left, below the eye; it swings back when jetting
const FN = 22, FS = 24, funnel = { o: new THREE.Vector3(), d: new THREE.Vector3() };
function makeFunnel() {
  const nv = FN * FS, aux = new Float32Array(nv * 3), g = dyn(nv, gridIndex(FN, FS, true, true), aux), P = g.attributes.position.array, prof = [];
  for (let i = 0; i < FN; i++) { const k = i / 13; prof.push(i <= 13 ? [k * 0.4, 0.125 + 0.17 * Math.pow(1 - k, 2.4) + 0.018 * sst(0.7, 1, k)] : i <= 17 ? [0.4 + 0.02 * Math.sin((i - 13) / 4 * PI), 0.143 - 0.038 * (0.5 - 0.5 * Math.cos((i - 13) / 4 * PI))] : [0.4 - (i - 17) * 0.055, 0.105 - 0.006 * (i - 17)]); for (let j = 0; j < FS; j++) { aux[(i * FS + j) * 3] = sst(8, 14, i) * 0.65; aux[(i * FS + j) * 3 + 1] = sst(15.5, 19, i); } }
  const o = new THREE.Vector3(0.45, -0.045, 0.255), a = new THREE.Vector3(0.82, -0.1, 0.55).normalize(), b = new THREE.Vector3(0.72, -0.68, 0.3).normalize(), T = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), p = new THREE.Vector3();
  return { g, update(t, jet, sq) {
    T.lerpVectors(a, b, jet).normalize(); const w = 0.09 * Math.sin(t * 1.9);
    for (let i = 0; i < FN; i++) { const [l, r] = prof[i], k = l / 0.42; Z.copy(T); Z.y -= 0.35 * (k - 0.4) * (1 - jet) + w * k; Z.normalize(); X.set(0, 1, 0).addScaledVector(Z, -Z.y).normalize(); Y.crossVectors(Z, X); p.copy(o).addScaledVector(T, l); p.y -= 0.1 * k * k * (1 - jet) + w * k * k * 0.3; const rr = r * (1 + sq * k);
      for (let j = 0; j < FS; j++) { const c = Math.cos(j / FS * TAU) * rr, s = Math.sin(j / FS * TAU) * rr, q = (i * FS + j) * 3; P[q] = p.x + X.x * c + Y.x * s; P[q + 1] = p.y + X.y * c + Y.y * s; P[q + 2] = p.z + X.z * c + Y.z * s; }
      if (i === 15) { funnel.o.copy(p); funnel.d.copy(Z); } }
    g.computeVertexNormals(); const N = g.attributes.normal.array;
    for (let q = 0; q < 10 * FS * 3; q += 3) { const k = sst(0.11, 0.005, bodyD(P[q], P[q + 1], P[q + 2])); if (k > 0) { p.set(N[q], N[q + 1], N[q + 2]).lerp(bodyN(P[q], P[q + 1], P[q + 2]), k).normalize(); N[q] = p.x; N[q + 1] = p.y; N[q + 2] = p.z; } }
  } };
}

// ---------- materials ----------
const BUMP = /* glsl */`
float dots(vec3 p){ // soft round freckles: one jittered ball per cell, sliced by the skin
  vec3 b = floor(p - .5); float s = 0.; for (int i = 0; i < 8; i++) { vec3 c = b + vec3(i & 1, (i >> 1) & 1, i >> 2); float h = h31(c + 7.3); if (h < .42) continue; vec3 d = p - c - .5 - (vec3(h31(c), h31(c + 31.7), h31(c + 63.1)) - .5) * .6; float r = .08 + .42 * (h - .42); s = max(s, 1. - smoothstep(r * .35, r * 1.2, length(d))); } return s; }
vec3 bumpF(vec3 vp, vec3 n, float hx, float hy){ vec3 sx = dFdx(vp), sy = dFdy(vp), r1 = cross(sy, n), r2 = cross(n, sx); float det = dot(sx, r1); return normalize(abs(det) * n - sign(det) * (hx * r1 + hy * r2)); }
`;
function skin(envMap, U, glass, sucker) {
  const m = new THREE.MeshPhysicalMaterial({ roughness: 0.46, clearcoat: 0.4, clearcoatRoughness: 0.32, envMap, envMapIntensity: 0.45, transparent: glass, side: THREE.FrontSide });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = `${sucker ? '#define SUCKER' : 'attribute vec3 rest;'}\nattribute vec3 aux; varying vec3 vR, vA; varying float vUp;\n` + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vA = aux; vUp = normalize(mat3(modelMatrix) * normal).y;
      #ifdef SUCKER
        vR = position; vUp = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal).y;
      #else
        vR = rest;
      #endif`);
    s.fragmentShader = `${sucker ? '#define SUCKER' : ''}\nvarying vec3 vR, vA; varying float vUp; uniform float uT, uX, uNe, uSm, uJaw, uOh;\n${NOISE}${BUMP}\n` + s.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 P = vR; float px = length(fwidth(P)), pale = vA.x, inM = 0., cheek = 0.;
        #ifdef SUCKER
          vec3 sk = mix(${lin('#FFD9BE')}, ${lin('#C8504A')}, vA.y); float hB = 0.;
        #else
          mat3 R1 = mat3(.36, .48, -.8, -.8, .6, 0., .48, .64, .6); vec3 Q = R1 * P; Q += .05 * vec3(vnoise(Q * 5. + 2.), vnoise(Q * 5. + 31.), vnoise(Q * 5. + 57.)); vec3 Q2 = Q * R1;
          float n1 = fbm(Q * 2.3 + 3.), n2 = .5 * (vnoise(Q * 7. + 11.) + vnoise(Q2 * 8.3 + 3.)), n3 = max(dots(Q * 6.2 + 3.), .8 * dots(Q2 * 10.5 + 8.));
          vec3 sk = mix(${lin('#E5402C')}, ${lin('#FA6843')}, smoothstep(.3, .62, n1));
          sk = mix(sk, ${lin('#C22A22')}, .6 * smoothstep(.5, .7, n2 * .7 + n1 * .4) * (1. - pale));
          sk = mix(sk, ${lin('#FFA878')}, .55 * n3 * smoothstep(-.5, .9, P.y + .4) * (1. - pale));
          sk = mix(sk, ${lin('#D93A2B')}, .35 * smoothstep(1.2, 1.95, P.y));
          sk = mix(sk, ${lin('#FFD6B4')} * (.94 + .1 * n2), pale * .92);
          sk = mix(sk, ${lin('#4A0F1C')}, vA.y);
          float hB = (n2 * .9) * .012;
          if (vA.z > .5 && P.z > .3) { // face: blush and a small smile
            float a = max(px * .6, .002); vec2 b = (vec2(abs(P.x), P.y) - vec2(.4, -.015)) / vec2(.1, .06); cheek = exp(-dot(b, b)); sk = mix(sk, ${lin('#FF5E6E')}, .5 * cheek);
            vec2 q = vec2(P.x, P.y - .045); float w = mix(.105, .15, uJaw) * mix(1., .62, uOh), x = q.x / w, c = -.06 * (1. - x * x) * (1. - uOh * .8), open = max(uJaw * .105, uOh * .11) * sqrt(max(1. - x * x, 0.));
            float up = c + uOh * open * .8, lo = c - open, th = .0125 * sqrt(max(1. - pow(min(abs(x), 1.), 3.), 0.));
            float line = 1. - smoothstep(th - a, th + a, max(max(q.y - up, lo - q.y), 0.)); line *= step(abs(x), 1.); inM = line;
            float inside = smoothstep(-a, a, min(up - q.y, q.y - lo) - th * .4) * step(abs(x), 1.); float tg = (1. - uOh) * (1. - smoothstep(.75, .95, length((q - vec2(0., lo + .012)) / vec2(w * .55, .045))));
            sk = mix(sk, mix(${lin('#3A0A18')}, mix(${lin('#5E1022')}, ${lin('#FF7E86')}, tg), inside), line); }
        #endif
        sk *= 1. - .5 * uNe; sk = mix(sk, sk * vec3(.75, .7, 1.15), uNe * .5); diffuseColor.rgb = sk;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .3, inM);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        float fade = (1. - smoothstep(.012, .04, px)) * (1. - pale * .7) * (1. - inM); normal = bumpF(-vViewPosition, normal, dFdx(hB) * fade, dFdy(hB) * fade);`)
      .replace('#include <opaque_fragment>', `float nv = saturate(dot(normalize(vViewPosition), nonPerturbedNormal)), fr = pow(1. - nv, 2.6);
        outgoingLight += diffuseColor.rgb * (.1 + .1 * pale) * (1. - .6 * uNe); // light scattered inside the skin
        outgoingLight += ${lin('#FF9A70')} * fr * .17 * (.45 + .55 * smoothstep(-.5, .7, vUp)) * (1. - inM);
        float rim = pow(1. - nv, 2.2), keep = max(inM * .75, vA.y * .5);
        #ifdef SUCKER
          rim *= .45;
        #endif
        vec3 shell = ${lin('#FF7A55')} * .1 + diffuseColor.rgb * .12 + mix(${lin('#FF8A66')}, ${lin('#BFEFFF')}, smoothstep(.35, .95, rim)) * rim * 1.15 + reflectedLight.directSpecular * .8;
        outgoingLight = mix(outgoingLight, mix(shell, outgoingLight, keep), uX);
        ${glass ? 'diffuseColor.a = mix(1., clamp(.16 + rim * .85 + keep * .7, 0., 1.), uX);' : ''}
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => `octo-skin-${glass ? 1 : 0}${sucker ? 1 : 0}`; return m;
}
function eyeMaterial(envMap, U) {
  const m = new THREE.MeshPhysicalMaterial({ roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.05, envMap, envMapIntensity: 0.7 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = 'varying vec3 vL; attribute float sd; varying float vS;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvL = normal; vS = sd;');
    s.fragmentShader = `varying vec3 vL; varying float vS; uniform float uLid, uWow, uJoy, uNe, uX; uniform vec2 uLook;\nfloat eyeSkin, eyeGlint;\n${NOISE}` + s.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 q = vL.xy; float a = max(length(fwidth(q)), .004); vec2 e = q - vec2(vS * -.17, -.02) - uLook * vec2(.24, .2); float r = length(e), an = atan(e.y, e.x);
        float fib = vnoise(vec3(cos(an) * 9., sin(an) * 9., r * 3.)); vec3 iris = mix(${lin('#FFC23A')}, ${lin('#E8641C')}, smoothstep(.25, .72, r + .14 * fib)); iris *= .8 + .4 * smoothstep(.4, -.5, e.y);
        vec3 col = mix(${lin('#FFF3E2')}, iris, 1. - smoothstep(.78 - a, .78 + a, r)); col = mix(col, ${lin('#5A1A10')}, smoothstep(.66, .76, r) * (1. - smoothstep(.78, .82, r)));
        vec2 pq = e / mix(vec2(.57, .33), vec2(.55, .47), uWow); pq.y += .22 * (pq.x * pq.x - .35); float pu = pow(pow(abs(pq.x), 3.) + pow(abs(pq.y), 3.), .3333), pa = fwidth(pu) + .02; // wide, rounded, gently curved pupil
        col = mix(col, ${lin('#0A0710')}, 1. - smoothstep(1. - pa, 1. + pa, pu)); vec2 g = e * .5 + (q) * .5;
        eyeGlint = max(1. - smoothstep(.125 - a, .125 + a, length((g - vec2(-.2, .17)) * vec2(1., 1.1))), .7 * (1. - smoothstep(.06 - a, .06 + a, length(g - vec2(.2, -.12)))));
        float c = mix(.34 * q.x * q.x - .28, .28 - .85 * q.x * q.x, uJoy), top = mix(.93, 1.4, uWow) - .1 * q.x * vS, up = mix(c, top, uLid), lo = mix(c, -1.4, uLid);
        eyeSkin = max(smoothstep(-a, a, q.y - up), smoothstep(-a, a, lo - q.y));
        float sl = mix(.68, -1.7, uJoy) * q.x * (1. - uLid), ln = min(abs(q.y - up), abs(q.y - lo)) / sqrt(1. + sl * sl), th = mix(.032, .075, 1. - uLid) * sqrt(max(1. - pow(min(abs(q.x) / .74, 1.), 4.), 0.));
        float ink = (1. - smoothstep(th - a, th + a, ln)) * smoothstep(1.02, .9, length(q));
        vec3 sk = mix(${lin('#FF7B45')}, ${lin('#E8482C')}, smoothstep(-.2, .9, q.y)); sk *= 1. - .5 * uNe; col = mix(col, sk, eyeSkin); col = mix(col, ${lin('#3A0D16')}, ink); eyeGlint *= (1. - eyeSkin) * (1. - ink); eyeSkin *= 1. - ink;
        float hid = uX * (1. - smoothstep(.3, .5, vL.z)); diffuseColor.rgb = mix(col, vec3(.03, .07, .12), hid);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(.18, .46, eyeSkin);')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= 1. - .6 * eyeSkin;')
      .replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * .14; outgoingLight = mix(outgoingLight, vec3(1.7, 1.72, 1.65), eyeGlint);\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'octo-eye'; return m;
}

// ---------- glowing lines: camera-facing ribbons whose centre lines are rebuilt every frame ----------
// strands: [{ n, pt(i, k, out) -> centre point, w(k), a: k => [travel distance, colour mix, phase, strength] }]
function ribbons(strands, U, nerve) {
  let nv = 0; const idx = []; strands.forEach(s => { s.o = nv; for (let i = 0; i < s.n - 1; i++) { const a = nv + i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } nv += s.n * 2; });
  const g = new THREE.BufferGeometry(), P = new Float32Array(nv * 3), T = new Float32Array(nv * 3), S = new Float32Array(nv * 3), D = new Float32Array(nv * 4);
  strands.forEach(s => { for (let i = 0; i < s.n; i++) for (let e = 0; e < 2; e++) { const q = s.o + i * 2 + e, k = i / (s.n - 1); S.set([e * 2 - 1, s.w(k), s.z || 0.27], q * 3); D.set(s.a(k), q * 4); } });
  g.setAttribute('position', new THREE.BufferAttribute(P, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('tan', new THREE.BufferAttribute(T, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('sw', new THREE.BufferAttribute(S, 3)); g.setAttribute('dat', new THREE.BufferAttribute(D, 4)); g.setIndex(idx);
  const m = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: !nerve, side: THREE.DoubleSide, blending: nerve ? THREE.AdditiveBlending : THREE.NormalBlending,
    vertexShader: `attribute vec3 tan; attribute vec3 sw; attribute vec4 dat; varying float vS; varying vec4 vD; void main(){ vS = sw.x; vD = dat; float sc = length(modelMatrix[0].xyz);
      vec4 mv = modelViewMatrix * vec4(position, 1.); vec3 t = mat3(modelViewMatrix) * tan, sd = cross(t, mv.xyz); sd /= max(length(sd), 1e-5); mv.xyz += sd * sw.x * sw.y * sc; gl_Position = projectionMatrix * mv;
      ${nerve ? 'vec4 c = projectionMatrix * (mv + vec4(0., 0., sw.z * sc, 0.)); gl_Position.z = c.z / c.w * gl_Position.w;' /* drawn as if just in front of its own skin, yet still hidden by nearer arms */ : ''} }`,
    fragmentShader: nerve ? `uniform float uT, uNe; varying float vS; varying vec4 vD; void main(){
      float x = abs(vS), core = exp(-x * x * 26.), halo = exp(-x * x * 5.) * (1. - x), f = fract(vD.x * 1.1 - uT * .85 + vD.z), sp = exp(-pow((f - .5) * 11., 2.)), g = fract(vD.x * 2.7 - uT * 1.5 + vD.z * 3.1), s2 = exp(-pow((g - .5) * 9., 2.));
      float lit = smoothstep(0., .25, uNe * 1.25 - vD.y); vec3 c = mix(${lin('#FFB02E')}, ${lin('#FFF1C9')}, clamp(sp + s2 * .4, 0., 1.)) * (core * (.75 + 3.4 * sp + 1.2 * s2) + halo * (.16 + .8 * sp)) * vD.w; gl_FragColor = vec4(c * lit, 1.); }`
      : `uniform float uX, uBeat, uMain, uBps, uT; varying float vS; varying vec4 vD; void main(){
      float z = sqrt(max(1. - vS * vS, 0.)), f = fract(uT * uBps - vD.x * .55 + vD.z), pu = exp(-f * 5.) * smoothstep(0., .06, f); float live = mix(1., uMain, vD.w);
      vec3 clear = vec3(.62, .8, .92), blue = vec3(.015, .2, 1.); vec3 c = mix(clear * (.3 + .35 * (1. - z)), blue * (.35 + .75 * z), vD.y); c += pow(z, 14.) * vec3(.25, .45, .6) * .5;
      c += mix(vec3(.12, .2, .25), vec3(.1, .75, 2.4), vD.y) * pu * live * (.4 + .6 * z); c *= mix(.45, 1., mix(1., live, vD.y));
      gl_FragColor = vec4(c, uX * mix(.35 + .5 * (1. - z), .96, vD.y) * smoothstep(1., .82, abs(vS))); }` });
  const mesh = new THREE.Mesh(g, m), v = [0, 0, 0]; mesh.frustumCulled = false;
  mesh.userData.update = () => { strands.forEach(s => { for (let i = 0; i < s.n; i++) { s.pt(i / (s.n - 1), v); const q = (s.o + i * 2) * 3; for (let x = 0; x < 3; x++) P[q + x] = P[q + 3 + x] = v[x]; }
    for (let i = 0; i < s.n; i++) { const a = (s.o + Math.max(i - 1, 0) * 2) * 3, b = (s.o + Math.min(i + 1, s.n - 1) * 2) * 3, q = (s.o + i * 2) * 3; for (let x = 0; x < 3; x++) T[q + x] = T[q + 3 + x] = P[b + x] - P[a + x]; } });
    g.attributes.position.needsUpdate = g.attributes.tan.needsUpdate = true; };
  return mesh;
}
const curve = pts => { const c = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)), false, 'centripetal'), v = new THREE.Vector3(); return { L: c.getLength(), at: (k, o) => { c.getPoint(k, v); o[0] = v.x; o[1] = v.y; o[2] = v.z; } }; };

// ---------- the character ----------
const HEARTS = { main: [0, 1.0, 0.12], gill: [0.31, 0.74, 0.12] };
export function makeOctopus({ envMap }) {
  const group = new THREE.Group(), u = v => ({ value: v }), W = { br: 0, lx: 0, lz: 0, jet: 0 };
  const U = { uT: u(0), uX: u(0), uNe: u(0), uSm: u(0), uJaw: u(0), uOh: u(0), uLid: u(1), uWow: u(0), uJoy: u(0), uLook: u(new THREE.Vector2()), uBeat: u(0), uMain: u(1), uBps: u(TL.bps) };
  const parts = { body: makeBody(), tubes: makeTubes(), skirt: makeSkirt(), funnel: makeFunnel() }, solid = skin(envMap, U, false), glass = skin(envMap, U, true);
  const pre = new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true }), meshes = [], pres = [];
  const setGeo = (t, jet, sq) => { parts.body.update(W); parts.tubes.update(); parts.skirt.update(); parts.funnel.update(t, jet, sq); };
  solveArms(0, 'float', 0, true); setGeo(0, 0, 0);
  for (const k in parts) { const g = parts[k].g; g.attributes.rest.array.set(g.attributes.position.array); const m = new THREE.Mesh(g, solid); m.castShadow = m.receiveShadow = true; m.renderOrder = 2; meshes.push(m); const p = new THREE.Mesh(g, pre); p.renderOrder = 1; pres.push(p); group.add(m, p); }

  // suckers: soft cups in two rows on the underside
  const NS = 25, cup = new THREE.LatheGeometry([[0.5, -0.25], [0.86, 0.06], [1, 0.3], [0.9, 0.47], [0.66, 0.44], [0.4, 0.2], [0, 0.1]].map(p => new THREE.Vector2(...p)), 10), ca = new Float32Array(cup.attributes.position.count * 3);
  for (let i = 0; i < ca.length / 3; i++) { const r = Math.hypot(cup.attributes.position.getX(i), cup.attributes.position.getZ(i)); ca[i * 3 + 1] = cup.attributes.position.getY(i) > 0.05 ? sst(0.72, 0.3, r) * 0.85 : 0; } cup.setAttribute('aux', new THREE.BufferAttribute(ca, 3)); cup.computeVertexNormals();
  const cupS = skin(envMap, U, false, true), cupG = skin(envMap, U, true, true), suck = new THREE.InstancedMesh(cup, cupS, NA * NS * 2); suck.receiveShadow = true; suck.frustumCulled = false; suck.renderOrder = 2; suck.instanceMatrix.setUsage(THREE.DynamicDrawUsage); group.add(suck);
  const suckS = []; { let s = 0.1; for (let i = 0; i < NS; i++) { suckS.push(s); s += armR(s) * 0.82 / LEN + 0.0065; } }
  function setSuckers() { const M = suck.instanceMatrix.array; let o = 0;
    for (let i = 0; i < NA; i++) { const a = arm[i]; for (let n = 0; n < NS; n++) for (const e of [1, -1]) { const s = Math.min(suckS[n] + (e > 0 ? 0 : 0.008), 0.97), r = tubeR(s), z = armR(s) * 0.36, ca = Math.cos(0.5), sa = Math.sin(0.5) * e;
      for (let x = 0; x < 3; x++) { const D = at(a.D, s, x), B = at(a.B, s, x), T = at(a.T, s, x), nn = -D * ca + B * sa, X = (B * ca + D * sa); M[o + x] = X * z; M[o + 4 + x] = nn * z; M[o + 8 + x] = T * z * -1; M[o + 12 + x] = at(a.P, s, x) + nn * r * 0.985; } M[o + 3] = M[o + 7] = M[o + 11] = 0; M[o + 15] = 1; o += 16; } }
    suck.instanceMatrix.needsUpdate = true; }

  // eyes
  const ball = new THREE.SphereGeometry(1, 40, 28), eyeM = eyeMaterial(envMap, U), eyes = [1, -1].map(s => { const g = ball.clone(); g.setAttribute('sd', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(s), 1)); const m = new THREE.Mesh(g, eyeM), n = new THREE.Vector3(s * 0.4, 0.06, 0.9).normalize(); m.position.set(BULGE[0] * s, BULGE[1], BULGE[2]).addScaledVector(n, 0.085); m.lookAt(m.position.clone().add(n)); m.castShadow = false; m.receiveShadow = true; group.add(m); return m; });

  // hearts: rounded, blue, squeezing with the shared clock
  const hg = new THREE.SphereGeometry(1, 40, 30), hp = hg.attributes.position; for (let i = 0; i < hp.count; i++) { const x = hp.getX(i), y = hp.getY(i), z = hp.getZ(i); hp.setXYZ(i, x * 1.02, y * 1.02 + 0.5 * Math.sqrt(x * x + 0.03) - 0.24, z * 0.74); } hg.computeVertexNormals();
  const organs = new THREE.Group(); group.add(organs);
  const hearts = [[HEARTS.main, 0.2, '#1E6BFF'], [HEARTS.gill, 0.112, '#38A6FF'], [[-HEARTS.gill[0], HEARTS.gill[1], HEARTS.gill[2]], 0.112, '#38A6FF']].map(([p, r, c], i) => { const m = new THREE.Mesh(hg, new THREE.MeshPhysicalMaterial({ color: c, emissive: i ? '#1C8CFF' : '#0F4DFF', roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.15, envMap, envMapIntensity: 0.6 })); m.userData = { p, r }; organs.add(m); return m; });

  // vessels
  const V = [], add = (pts, w, ox, o = {}) => { const c = curve(pts), d0 = o.d || 0; V.push({ n: o.n || 28, w: typeof w === 'function' ? w : () => w, a: k => [d0 + c.L * k, typeof ox === 'function' ? ox(k) : ox, o.ph || 0, o.main ?? 0], pt: (k, out) => { c.at(k, out); warp(out, W); } }); return c.L; };
  add([[0, -0.12, 0.1], [0.02, 0.2, 0.0], [0, 0.42, 0.02]], 0.034, 0.05); // vein from the head
  for (const s of [1, -1]) {
    add([[0, 0.42, 0.02], [s * 0.1, 0.56, 0.05], [s * 0.24, 0.62, 0.1], [s * 0.31, 0.7, 0.12]], 0.03, 0.05, { d: 0.5 }); // pale blood reaches the gill heart
    add([[s * 0.31, 0.76, 0.12], [s * 0.4, 0.72, 0.1], [s * 0.5, 0.78, 0.06], [s * 0.565, 1.0, 0.02], [s * 0.55, 1.24, -0.02], [s * 0.47, 1.45, -0.04]], k => 0.03 * (1 - 0.6 * k), k => 0.05 + 0.2 * k, { d: 0.1 }); // along the gill
    add([[s * 0.45, 1.42, 0.02], [s * 0.505, 1.22, 0.07], [s * 0.5, 1.02, 0.1], [s * 0.38, 0.95, 0.13], [s * 0.2, 1.0, 0.13], [s * 0.1, 1.04, 0.12]], k => 0.018 + 0.016 * k, 1, { d: 0.3 }); // bright blood returns to the main heart
    for (let i = 0; i < 15; i++) for (const e of [1, -1]) { const k = i / 14, y = lerp(0.8, 1.44, k), x = lerp(0.55, 0.48, k) + 0.03 * Math.sin(k * PI), l = 0.17 * Math.sin(PI * (0.18 + 0.74 * k)) + 0.025; // gill plumes
      add([[s * x, y, 0.03], [s * (x + e * l * 0.5), y + l * 0.12, 0.05 + 0.02 * e], [s * (x + e * l), y + l * 0.62, 0.05]], q => 0.0145 * (1 - 0.6 * q), q => (e > 0 ? 0.25 + 0.4 * q : 0.95 - 0.35 * q), { n: 7, d: 0.2 + k * 0.7 }); }
  }
  add([[0, 0.94, 0.12], [0.03, 0.72, 0.13], [0.03, 0.45, 0.14], [0, 0.15, 0.12], [0, -0.1, 0.06]], 0.036, 1, { main: 1 }); add([[0, 1.08, 0.1], [-0.04, 1.35, 0.0], [0.03, 1.6, -0.12]], k => 0.03 * (1 - 0.7 * k), 1, { main: 1 });
  for (const s of [1, -1]) add([[s * 0.02, 1.32, 0.02], [s * 0.2, 1.52, 0.0], [s * 0.36, 1.62, -0.12]], k => 0.018 * (1 - 0.7 * k), 1, { main: 1, d: 0.3 });
  ARMS.forEach((a, i) => { const A = arm[i], o = k => Math.pow(sst(0, 0.09, k), 1); // arteries: one along the core, two finer ones winding round it
    const lane = (w, rho, f, ph, n) => V.push({ n, w: s => w * (1 - 0.72 * s), a: k => [1 + k * LEN, 1, 0, 1], pt: (k, out) => { const s = k * 0.97, r = armR(s) * rho, q = f * s * TAU + ph, m = o(s); for (let x = 0; x < 3; x++) out[x] = lerp([0, -0.1, 0.06][x], at(A.P, s, x) + (at(A.D, s, x) * Math.cos(q) + at(A.B, s, x) * Math.sin(q)) * r, m); } });
    lane(0.036, 0, 0, 0, 70); lane(0.013, 0.6, 5, a.ph, 90); lane(0.013, 0.6, 5, a.ph + PI, 90); });
  const vessels = ribbons(V, U, false); vessels.renderOrder = 0.4; organs.add(vessels);

  // nerves: a small brain and a dense network down every arm
  const Nn = [], R = rng(41), bn = Array.from({ length: 26 }, () => { const z = R() * 2 - 1, a = R() * TAU, r = 0.6 + 0.4 * R(), q = Math.sqrt(1 - z * z); return [0.17 * r * q * Math.cos(a), 0.3 + 0.115 * r * z, 0.22 + 0.1 * r * q * Math.sin(a)]; });
  bn.forEach((p, i) => bn.map((q, j) => [Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]), j]).sort((a, b) => a[0] - b[0]).slice(1, 4).forEach(([, j]) => { if (j > i) { const c = curve([p, p.map((v, x) => (v + bn[j][x]) / 2 + (R() - 0.5) * 0.03), bn[j]]), ph = R(); Nn.push({ n: 8, z: 0.7, w: () => 0.026, a: k => [k * 0.4, 0, ph, 0.8], pt: (k, o) => c.at(k, o) }); } }));
  ARMS.forEach((a, i) => { const A = arm[i], put = (s, rho, q, out) => { const r = armR(s) * rho, m = sst(0, 0.12, s); for (let x = 0; x < 3; x++) out[x] = lerp([0, 0.2, 0.2][x], at(A.P, s, x) + (at(A.D, s, x) * Math.cos(q) + at(A.B, s, x) * Math.sin(q)) * r, m); };
    Nn.push({ n: 90, w: s => 0.05 * (1 - 0.6 * s), a: k => [k * 2.2, k, a.ph, sst(0.05, 0.2, k)], pt: (k, o) => put(k * 0.985, 0, 0, o) });
    for (let f = 0; f < 6; f++) { const e = f % 2 ? 1 : -1, ph = f * TAU / 6 + a.ph, tw = e * (3.5 + 0.7 * f); Nn.push({ n: 100, w: s => 0.026 * (1 - 0.55 * s), a: k => [k * 2.2, k, (f * 0.37 + a.ph) % 1, 0.62 * sst(0.02, 0.16, k)], pt: (k, o) => put(0.05 + k * 0.92, 0.86, ph + tw * k * TAU * 0.5 + 0.5 * Math.sin(k * 40 + f), o) }); }
    for (let n = 0; n < 24; n++) { const s = 0.12 + 0.84 * n / 24, q = R() * TAU, ph = R(); Nn.push({ n: 5, w: k => 0.02 * (1 - 0.4 * s) * Math.sin(PI * (0.15 + 0.8 * k)), a: k => [s * 2.2 + k * 0.1, s, ph, 0.8], pt: (k, o) => put(s + 0.012 * k, 0.92 * k, q + k, o) }); }
  });
  const nerves = ribbons(Nn, U, true); nerves.renderOrder = 5; group.add(nerves);

  const tip = new THREE.Vector3(), st = { t: 0, pose: 'float', k: 0, xray: 0, neural: 0, look: null, mood: 'awake', from: null, to: null };
  function apply() {
    const { t, mood, from, to } = st, k = Math.min(from == null ? 1 : prog(t, from, from + 0.28), to == null ? 1 : 1 - prog(t, to - 0.28, to)), e = k * k * (3 - 2 * k), K = clamp(st.k), X = clamp(st.xray), Ne = clamp(st.neural), jet = st.pose === 'jet' ? K : 0;
    const joy = mood === 'happy' ? e : 0, wow = mood === 'wow' ? e : 0;
    let lid = 1; const b = (t + 1.1) % 3.3; if (b < 0.2) lid = Math.abs(b / 0.1 - 1); lid = Math.max(lid, wow); lid *= 1 - joy; // blinks give way to the mood
    U.uT.value = t; U.uX.value = X; U.uNe.value = Ne; U.uLid.value = lid * lid * (3 - 2 * lid); U.uJoy.value = sst(0, 0.6, joy); U.uWow.value = wow; U.uJaw.value = joy; U.uOh.value = wow;
    const L = st.look || { x: 0.12 * Math.sin(t * 0.7), y: 0.08 * Math.sin(t * 0.9 + 1) }; U.uLook.value.set(clamp(L.x, -1, 1), clamp(L.y, -1, 1));
    const mh = mainHeart(t), bm = beat(t) * mh, bg = beat(t, -0.14); U.uMain.value = mh; U.uBeat.value = bm;
    const breathe = Math.sin(t * 2.0), puff = Math.pow(0.5 + 0.5 * Math.sin(t * 5.2), 2);
    Object.assign(W, { br: lerp(0.022 * breathe, -0.09 * puff + 0.02, jet), lx: 0.045 * Math.sin(t * 1.1) * (1 - jet), lz: 0.03 * Math.sin(t * 0.9 + 1) - 0.03, jet });
    solveArms(t, st.pose, K, false); setGeo(t, jet, lerp(0.05 * -breathe, 0.12 * puff, jet)); setSuckers();
    for (const n in parts) { const g = parts[n].g; g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true; }
    const see = X > 0.002; meshes.forEach(m => { m.material = see ? glass : solid; }); pres.forEach(p => { p.visible = see; }); suck.material = see ? cupG : cupS; organs.visible = see; nerves.visible = Ne > 0.002;
    eyes.forEach(m => m.scale.setScalar(0.252 * (1 + 0.1 * wow)));
    if (see) { const v = [0, 0, 0]; hearts.forEach((m, i) => { const { p, r } = m.userData; v[0] = p[0]; v[1] = p[1]; v[2] = p[2]; warp(v, W); m.position.set(...v); const q = i ? bg : bm; m.scale.set(r * (1.06 - 0.24 * q), r * (1.04 - 0.14 * q), r * (1.06 - 0.24 * q)); m.material.emissiveIntensity = i ? 0.35 + 1.3 * q : lerp(0.06, 0.4, mh) + 1.5 * q; m.material.color.set(i ? '#38A6FF' : '#1E6BFF').multiplyScalar(i ? 1 : lerp(0.4, 1, mh)); }); vessels.userData.update(); }
    if (nerves.visible) nerves.userData.update();
  }
  function update(t, { pose = 'float', k = 1, xray = 0, neural = 0, look = null } = {}) { Object.assign(st, { t, pose, k, xray, neural, look }); apply(); }
  function setMood(mood, t = st.t, { from = null, to = null } = {}) { Object.assign(st, { mood, t, from, to }); } // takes effect at the next update
  // extras for effects, in the group's own space after update(): a point on arm i (0-7 round the ring, s 0 root - 1 tip), and the spout
  const armPoint = (i, s, out = tip.clone()) => out.set(at(arm[i].P, s, 0), at(arm[i].P, s, 1), at(arm[i].P, s, 2));
  apply();
  return { group, update, setMood, armPoint, siphon: funnel };
}
