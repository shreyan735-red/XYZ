// The wombat. Faces +z, up +y, feet on y = 0, about 3 units long, centred on the origin. A pure function of t and opts.
// One smooth skin is polygonised from an implicit surface and skinned on the CPU; about 17k instanced tufts of real hair
// blades ride on that skin, are lit per vertex (so they are cheap to fill) and follow every bend of the body.
import { THREE, TAU, PI, clamp, lerp, prog, rng } from './core.js';

const V3 = THREE.Vector3, M4 = THREE.Matrix4, Q4 = THREE.Quaternion, RAD = PI / 180, v3 = (x, y, z) => new V3(x, y, z);
const sst = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
const mixv = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const rgb = hex => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };

// ---------- implicit surface, rest pose ----------
const ell = (x, y, z, c, r) => { const a = (x - c[0]) / r[0], b = (y - c[1]) / r[1], d = (z - c[2]) / r[2], k0 = Math.sqrt(a * a + b * b + d * d), k1 = Math.hypot(a / r[0], b / r[1], d / r[2]) + 1e-9; return k0 * (k0 - 1) / k1; };
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * h * k / 6; };
const cap = (x, y, z, a, b, ra, rb) => { const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2], k = clamp((px * ux + py * uy + pz * uz) / (ux * ux + uy * uy + uz * uz)); return Math.hypot(px - ux * k, py - uy * k, pz - uz * k) - lerp(ra, rb, k); };
const LEG = { // hip, knee, ankle, radii, foot centre, foot radii
  f: { H: [0.4, 0.64, 0.4], K: [0.475, 0.35, 0.32], A: [0.475, 0.14, 0.42], r: [0.26, 0.2, 0.17], F: [0.48, 0.1, 0.53], fr: [0.19, 0.11, 0.235] },
  h: { H: [0.42, 0.64, -0.7], K: [0.52, 0.36, -0.58], A: [0.51, 0.13, -0.76], r: [0.32, 0.23, 0.17], F: [0.515, 0.095, -0.63], fr: [0.175, 0.105, 0.255] },
};
const torsoD = (x, y, z) => { const d = smin(ell(x, y, z, [0, 0.815, -0.58], [0.76, 0.655, 0.84]), ell(x, y, z, [0, 0.77, 0.22], [0.69, 0.6, 0.74]), 0.4); return smin(d, ell(x, y, z, [0, 0.7, -1.385], [0.09, 0.08, 0.09]), 0.12); };
const headD = (x, y, z) => { const a = Math.abs(x); let d = ell(x, y, z, [0, 0.875, 0.95], [0.6, 0.385, 0.45]); d = smin(d, ell(a, y, z, [0.29, 0.74, 1.04], [0.31, 0.27, 0.32]), 0.16); return smin(d, ell(a, y, z, [0.09, 0.735, 1.31], [0.27, 0.225, 0.235]), 0.17); };
const EAR = [0.435, 1.245, 0.84];
const earD = (x, y, z) => { const a = Math.abs(x) - EAR[0], b = y - EAR[1], c = z - EAR[2], u = a * 0.86 - b * 0.51, v = a * 0.51 + b * 0.86; return ell(u, v, c, [0, 0, 0], [0.12, 0.145, 0.066]) + 0.05 * Math.exp(-(u * u / 0.006 + (v - 0.01) ** 2 / 0.009 + (c - 0.066) ** 2 / 0.0035)); };
const legD = (x, y, z, L) => smin(smin(cap(x, y, z, L.H, L.K, L.r[0], L.r[1]), cap(x, y, z, L.K, L.A, L.r[1], L.r[2]), 0.12), ell(x, y, z, L.F, L.fr), 0.1);
function bodyD(x, y, z) {
  const a = Math.abs(x); let d = smin(torsoD(x, y, z), headD(x, y, z), 0.34); if (y > 0.95 && z > 0.5) d = smin(d, earD(x, y, z), 0.09);
  if (y < 1.1) { d = smin(d, legD(a, y, z, LEG.f), 0.17); d = smin(d, legD(a, y, z, LEG.h), 0.2); }
  return -smin(-d, y - 0.004, 0.05); // flat soles
}
const gradN = (D, x, y, z, e = 0.004) => { const n = [D(x + e, y, z) - D(x - e, y, z), D(x, y + e, z) - D(x, y - e, z), D(x, y, z + e) - D(x, y, z - e)], l = 1 / (Math.hypot(...n) + 1e-9); return [n[0] * l, n[1] * l, n[2] * l]; };
const project = (D, p, it = 4) => { let q = p; for (let i = 0; i < it; i++) { const n = gradN(D, ...q), d = D(...q); q = [q[0] - n[0] * d, q[1] - n[1] * d, q[2] - n[2] * d]; } return q; };
const march = (D, o, d, r0 = 2) => { let r = r0; for (let i = 0; i < 60; i++) { const s = D(o[0] + d[0] * r, o[1] + d[1] * r, o[2] + d[2] * r); r -= s * 0.8; if (Math.abs(s) < 1e-5) break; } return [o[0] + d[0] * r, o[1] + d[1] * r, o[2] + d[2] * r]; };

// naive surface nets with a final projection onto the surface: smooth, even quads
function nets(D, lo, hi, h) {
  const n = [0, 1, 2].map(i => Math.ceil((hi[i] - lo[i]) / h) + 1), [nx, ny, nz] = n, F = new Float32Array(nx * ny * nz), id = (i, j, k) => i + nx * (j + ny * k), at = new Int32Array(nx * ny * nz).fill(-1), P = [], I = [];
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) F[id(i, j, k)] = D(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h);
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]], co = c => [c & 1, (c >> 1) & 1, c >> 2];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const f = []; let m = 0; for (let c = 0; c < 8; c++) { const [a, b, d] = co(c); f.push(F[id(i + a, j + b, k + d)]); if (f[c] < 0) m |= 1 << c; } if (m === 0 || m === 255) continue;
    const s = [0, 0, 0]; let q = 0; for (const [a, b] of E) if ((f[a] < 0) !== (f[b] < 0)) { const u = f[a] / (f[a] - f[b]), A = co(a), B = co(b); for (let x = 0; x < 3; x++) s[x] += A[x] + (B[x] - A[x]) * u; q++; }
    at[id(i, j, k)] = P.length / 3; P.push(...project(D, [lo[0] + (i + s[0] / q) * h, lo[1] + (j + s[1] / q) * h, lo[2] + (k + s[2] / q) * h], 2));
  }
  const quad = (a, b, c, d, fl) => fl ? I.push(a, c, b, a, d, c) : I.push(a, b, c, a, c, d);
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const f = F[id(i, j, k)] < 0;
    if (f !== F[id(i + 1, j, k)] < 0) quad(at[id(i, j - 1, k - 1)], at[id(i, j, k - 1)], at[id(i, j, k)], at[id(i, j - 1, k)], !f);
    if (f !== F[id(i, j + 1, k)] < 0) quad(at[id(i - 1, j, k - 1)], at[id(i - 1, j, k)], at[id(i, j, k)], at[id(i, j, k - 1)], !f);
    if (f !== F[id(i, j, k + 1)] < 0) quad(at[id(i - 1, j - 1, k)], at[id(i, j - 1, k)], at[id(i, j, k)], at[id(i - 1, j, k)], !f); }
  const N = new Float32Array(P.length); for (let i = 0; i < P.length; i += 3) N.set(gradN(D, P[i], P[i + 1], P[i + 2]), i);
  return { P: new Float32Array(P), N, I };
}

// ---------- skeleton ----------
// 0 pelvis 1 mid 2 chest 3 neck 4 head 5 tail 6/7 ears (+x, -x), then 3 per leg: front +x, front -x, hind +x, hind -x
const PIV = { pel: v3(0, 0.75, -0.62), mid: v3(0, 0.77, -0.2), che: v3(0, 0.77, 0.2), nec: v3(0, 0.81, 0.62), hea: v3(0, 0.84, 0.82), tail: v3(0, 0.72, -1.28) };
const NB = 20, legs = [['f', 1], ['f', -1], ['h', 1], ['h', -1]].map(([k, s], i) => { const L = LEG[k], m = p => v3(p[0] * s, p[1], p[2]), o = { k, s, b: 8 + i * 3, H: m(L.H), K: m(L.K), A: m(L.A), L }; o.d1 = o.K.clone().sub(o.H); o.d2 = o.A.clone().sub(o.K); o.l1 = o.d1.length(); o.l2 = o.d2.length(); o.d1.normalize(); o.d2.normalize(); return o; });
function weights(x, y, z) {
  const w = new Array(NB).fill(0), s = x >= 0 ? 0 : 1, a = Math.abs(x), dB = smin(torsoD(x, y, z), headD(x, y, z), 0.34);
  const zz = z + 0.22 * (y - 0.78), k1 = sst(-0.5, 0.1, zz), k2 = sst(-0.05, 0.45, zz), k3 = sst(0.46, 0.76, zz), k4 = sst(0.66, 0.98, zz); let rest = 1;
  const lf = sst(-0.12, 0.2, dB - legD(a, y, z, LEG.f)) * (y < 0.95 ? 1 : 0), lh = sst(-0.14, 0.2, dB - legD(a, y, z, LEG.h)) * (y < 0.95 ? 1 : 0), leg = (q, i, L) => { const b = 8 + i * 3, kn = sst(L.K[1] + 0.13, L.K[1] - 0.12, y), an = sst(L.A[1] + 0.11, L.A[1] - 0.05, y); w[b] = q * (1 - kn); w[b + 1] = q * kn * (1 - an); w[b + 2] = q * kn * an; rest -= q; };
  if (z > -0.15) leg(lf, s, LEG.f); else leg(lh, 2 + s, LEG.h);
  const ear = y > 1 && z > 0.5 ? sst(0.05, -0.02, earD(x, y, z)) * sst(1.13, 1.24, y + 0.4 * (a - 0.43)) : 0, tl = sst(0.06, -0.02, ell(x, y, z, [0, 0.7, -1.385], [0.09, 0.08, 0.09]));
  w[0] = rest * (1 - k1) * (1 - tl); w[5] = rest * (1 - k1) * tl; w[1] = rest * k1 * (1 - k2); w[2] = rest * k2 * (1 - k3); w[3] = rest * k3 * (1 - k4); w[4] = rest * k4 * (1 - ear); w[6 + s] = rest * k4 * ear;
  const o = w.map((q, i) => [q, i]).sort((p, q) => q[0] - p[0]).slice(0, 4), t = o.reduce((q, p) => q + p[0], 0); return o.map(([q, i]) => [q / t, i]);
}

// ---------- coat: length, colour and lie of the hair, all in rest space ----------
const NOSE = [0, 0.815, 1.515], EYEDIR = (() => { const l = Math.hypot(0.64, 0.2, 0.68); return [0.64 / l, 0.2 / l, 0.68 / l]; })(), HC = [0, 0.86, 0.98];
const EYE = march(headD, HC, EYEDIR, 1), EYEN = gradN(headD, ...EYE), ER = 0.083;
const hsh = (i, j, k) => { let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 2147483647 - 1e6 | 0); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const noise = (x, y, z) => { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), s = q => q * q * (3 - 2 * q), u = s(x - i), v = s(y - j), w = s(z - k); let r = 0; for (let c = 0; c < 8; c++) r += hsh(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2)) * (c & 1 ? u : 1 - u) * (c & 2 ? v : 1 - v) * (c & 4 ? w : 1 - w); return r; };
const COL = { back: rgb('#5E4B3E'), side: rgb('#8B7462'), light: rgb('#D2C0A8'), dark: rgb('#443229'), sole: rgb('#7A5248'), ear: rgb('#A9786A'), skin: rgb('#3A2A24') };
function coat(x, y, z, n) {
  const a = Math.abs(x), dh = headD(x, y, z), dt = torsoD(x, y, z), head = sst(0.1, -0.02, dh - dt) * sst(0.45, 0.8, z), dEye = Math.hypot(a - EYE[0], y - EYE[1], z - EYE[2]), dN = Math.hypot(x / 0.27, (y - NOSE[1]) / 0.165, (z - NOSE[2]) / 0.2);
  const inLeg = Math.max(sst(-0.05, 0.16, dt - legD(a, y, z, LEG.f)) * (1 - head), sst(-0.05, 0.16, dt - legD(a, y, z, LEG.h))) * sst(0.75, 0.5, y), ear = y > 1 && z > 0.5 ? sst(0.04, -0.01, earD(x, y, z)) * sst(1.09, 1.2, y + 0.4 * (a - 0.43)) : 0, foot = sst(0.24, 0.12, y);
  const muz = sst(0.42, 0.2, Math.hypot(x * 0.8, y - 0.7, z - 1.42)), sole = sst(-0.55, -0.85, n[1]) * sst(0.06, 0.02, y), earIn = ear * sst(0.15, 0.6, n[2]) * sst(0.1, 0.05, Math.hypot(a - EAR[0], (y - EAR[1]) * 0.85)), under = sst(0.1, -0.65, n[1]);
  let len = 0.165 + 0.035 * sst(-0.7, -1.3, z); len = lerp(len, 0.115, under * (1 - inLeg)); len = lerp(len, 0.1, head); len = lerp(len, 0.09, inLeg); len = lerp(len, 0.055, foot * inLeg); len = lerp(len, 0.052, muz); len = lerp(len, 0.05, ear);
  len *= lerp(0.32, 1, sst(0.09, 0.21, dEye)) * lerp(0.55, 1, sst(1, 1.7, dN)); len *= (1 - earIn * 0.6) * (1 - sole);
  const f = noise(x * 5 + 9, y * 5, z * 5) - 0.5, up = sst(0.2, 0.95, n[1]);
  let c = mixv(COL.side, COL.back, clamp(up * 0.85 + f * 0.5)); c = mixv(c, COL.light, clamp(sst(0.15, -0.5, n[1]) * 0.95 * sst(0.72, 0.5, y) * sst(-1.2, -0.7, z) + f * 0.15) * (1 - inLeg * 0.8)); c = mixv(c, COL.light, muz * 0.8); c = mixv(c, COL.light, 0.35 * head * sst(1.02, 0.8, y)); c = mixv(c, COL.dark, 0.75 * inLeg * sst(0.42, 0.12, y));
  c = mixv(c, COL.light, 0.3 * head * sst(0.17, 0.08, Math.hypot(a - EYE[0] + 0.02, y - EYE[1] - 0.16, (z - EYE[2]) * 0.6))); c = mixv(c, COL.dark, sst(0.145, 0.1, dEye) * sst(0.066, 0.084, dEye) * 0.85); c = mixv(c, COL.dark, ear * 0.45); c = mixv(c, COL.ear, earIn);
  // lie of the hair: away from the nose on the face, back and down over the body, down the legs, forward on the feet
  let g = [0, -0.5 * sst(0.1, 0.8, Math.abs(n[0])) - 0.9 * sst(-0.2, -0.75, n[2]), -1]; const q = [x, y - NOSE[1] - 0.02, z - NOSE[2] - 0.12]; const ql = Math.hypot(...q); g = mixv(g, [x * 0.8, -1, -0.15], sst(-1.18, -1.32, z)); g = mixv(g, [q[0] / ql, q[1] / ql, q[2] / ql], head); g = mixv(g, [0, -1, -0.12], inLeg); g = mixv(g, [0, -0.25, 1], foot * inLeg); g = mixv(g, [x > 0 ? 0.42 : -0.42, 0.9, -0.1], ear);
  const e = sst(0.26, 0.1, dEye); g = mixv(g, [(x - Math.sign(x) * EYE[0]) / (dEye + 0.01), (y - EYE[1]) / (dEye + 0.01), (z - EYE[2]) / (dEye + 0.01)], e * 0.9);
  const d = g[0] * n[0] + g[1] * n[1] + g[2] * n[2]; g = [g[0] - n[0] * d, g[1] - n[1] * d, g[2] - n[2] * d]; const l = Math.hypot(...g) + 1e-6;
  const ao = lerp(1, 0.5, sst(0.75, 0.25, y) * sst(0.55, -0.4, n[1]) * (1 - head)) * lerp(1, 0.7, sst(0.5, 0.2, y) * sst(0.4, 0.2, a)), dens = lerp(1, 2.3, Math.max(head, ear)) * lerp(1, 1.5, inLeg) * lerp(1, 2, muz) * lerp(1, 1.5, ear) * lerp(1, 0.75, under * (1 - head)) * (1 - sole) * lerp(1, 2.2, sst(0.2, 0.1, dEye)) * lerp(1, 1.7, muz * sst(1.9, 1.2, dN)) * (1 - sst(1, 0.8, dN));
  return { len, c, g: [g[0] / l, g[1] / l, g[2] / l], ao, dens, sole, earIn, nz: sst(1, 0.9, dN), fine: Math.max(head, ear, inLeg * 0.6, muz), lift: lerp(0.5, 0.36, head) * lerp(1, 0.8, inLeg), bare: Math.max(sole, sst(0.105, 0.09, dEye) * sst(0.066, 0.08, dEye)), short: Math.max(muz, sst(0.2, 0.1, dEye)) };
}

// ---------- shading: every scene light, evaluated per vertex ----------
const LIGHT = /* glsl */`
#include <common>
#include <packing>
#include <lights_pars_begin>
#include <fog_pars_vertex>
#ifdef USE_SHADOWMAP
#if NUM_DIR_LIGHT_SHADOWS > 0
uniform sampler2D directionalShadowMap[NUM_DIR_LIGHT_SHADOWS]; uniform mat4 directionalShadowMatrix[NUM_DIR_LIGHT_SHADOWS];
struct DirectionalLightShadow { float shadowIntensity; float shadowBias; float shadowNormalBias; float shadowRadius; vec2 shadowMapSize; };
uniform DirectionalLightShadow directionalLightShadows[NUM_DIR_LIGHT_SHADOWS];
#endif
#if NUM_SPOT_LIGHT_SHADOWS > 0
uniform sampler2D spotShadowMap[NUM_SPOT_LIGHT_SHADOWS]; uniform mat4 spotLightMatrix[NUM_SPOT_LIGHT_COORDS];
struct SpotLightShadow { float shadowIntensity; float shadowBias; float shadowNormalBias; float shadowRadius; vec2 shadowMapSize; };
uniform SpotLightShadow spotLightShadows[NUM_SPOT_LIGHT_SHADOWS];
#endif
float shTap(sampler2D m, vec2 u, float z){ return step(z, unpackRGBAToDepth(textureLod(m, u, 0.))); }
float shSoft(sampler2D m, vec2 sz, float k, float bias, vec4 c){ c.xyz /= c.w; c.z += bias; if (c.x < 0. || c.x > 1. || c.y < 0. || c.y > 1. || c.z > 1.) return 1.; vec2 p = 2.2 / sz; float s = shTap(m, c.xy, c.z) * 2.; s += shTap(m, c.xy + vec2(p.x, .4 * p.y), c.z) + shTap(m, c.xy - vec2(p.x, .4 * p.y), c.z) + shTap(m, c.xy + vec2(-.4 * p.x, p.y), c.z) + shTap(m, c.xy + vec2(.4 * p.x, -p.y), c.z); return mix(1., s / 6., k); }
#endif
uniform float uFill, uRim, uAO; uniform vec3 uRimC;
vec3 gLit, gSpec;
void addL(vec3 L, vec3 col, float sh, vec3 N, vec3 T, vec3 V, float s){
  float nl = dot(N, L), w = clamp((nl + .32) / 1.32, 0., 1.); w *= w; float tl = dot(T, L), k = sqrt(max(1. - tl * tl, 0.)); vec3 H = normalize(L + V); float th = dot(T, H), sp = sqrt(max(1. - th * th, 0.));
  float back = pow(clamp(dot(-V, L) * .5 + .62, 0., 1.), 5.) * clamp(nl + .75, 0., 1.);
  gLit += col * sh * (w * mix(1., k, .45) + back * s * .55 * uRim); gSpec += col * sh * (pow(sp, 26.) * .085 * s * clamp(nl + .3, 0., 1.) + back * s * s * .05 * uRim); }
vec3 shade(vec3 P, vec3 W, vec3 N, vec3 T, vec3 alb, float s, float ao){ // view-space position, world position, normal, hair direction
  ao = mix(ao, 1., uAO); vec3 V = normalize(-P); gLit = vec3(0.); gSpec = vec3(0.); IncidentLight li; float sh; vec4 sc;
  #if NUM_DIR_LIGHTS > 0
  #pragma unroll_loop_start
  for (int i = 0; i < NUM_DIR_LIGHTS; i++) { sh = 1.;
    #if defined(USE_SHADOWMAP) && (UNROLLED_LOOP_INDEX < NUM_DIR_LIGHT_SHADOWS)
    if (receiveShadow) { sc = directionalShadowMatrix[i] * vec4(W, 1.); sh = shSoft(directionalShadowMap[i], directionalLightShadows[i].shadowMapSize, directionalLightShadows[i].shadowIntensity, directionalLightShadows[i].shadowBias - .0012, sc); }
    #endif
    addL(directionalLights[i].direction, directionalLights[i].color, sh, N, T, V, s); }
  #pragma unroll_loop_end
  #endif
  #if NUM_SPOT_LIGHTS > 0
  #pragma unroll_loop_start
  for (int i = 0; i < NUM_SPOT_LIGHTS; i++) { sh = 1.; getSpotLightInfo(spotLights[i], P, li);
    #if defined(USE_SHADOWMAP) && (UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS)
    if (receiveShadow) { sc = spotLightMatrix[i] * vec4(W, 1.); sh = shSoft(spotShadowMap[i], spotLightShadows[i].shadowMapSize, spotLightShadows[i].shadowIntensity, spotLightShadows[i].shadowBias - .0006, sc); }
    #endif
    addL(li.direction, li.color, sh, N, T, V, s); }
  #pragma unroll_loop_end
  #endif
  #if NUM_POINT_LIGHTS > 0
  #pragma unroll_loop_start
  for (int i = 0; i < NUM_POINT_LIGHTS; i++) { getPointLightInfo(pointLights[i], P, li); addL(li.direction, li.color, 1., N, T, V, s); }
  #pragma unroll_loop_end
  #endif
  vec3 amb = ambientLightColor; vec3 up = normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz); float nu = dot(N, up) * .5 + .5;
  #if NUM_HEMI_LIGHTS > 0
  #pragma unroll_loop_start
  for (int i = 0; i < NUM_HEMI_LIGHTS; i++) { amb += getHemisphereLightIrradiance(hemisphereLights[i], N); }
  #pragma unroll_loop_end
  #endif
  amb += uFill * mix(vec3(.55, .5, .48), vec3(1.), nu); float fr = pow(1. - clamp(dot(N, V), 0., 1.), 3.);
  vec3 c = alb * RECIPROCAL_PI * (gLit * mix(1., ao, .55) + amb * ao) + gSpec * mix(.4, 1., ao);
  c += (alb + .05) * uRimC * fr * s * nu * uRim * RECIPROCAL_PI * (amb + gLit * .35); return c; }
`;
const FRAG = /* glsl */`
#include <common>
#include <fog_pars_fragment>
centroid varying vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.); 
#include <fog_fragment>
}`;
const TUFT = /* glsl */`
attribute vec3 iP, iN, iG, iC; attribute vec4 iS; attribute float iA, iO; centroid varying vec3 vC;
float hq(float n){ return fract(sin(n) * 43758.5453); }
void main(){
  float s = position.y, b = position.z, sd = iS.x * 61.7 + b * 7.31; vec3 N = normalize(iN), G = normalize(iG - N * dot(iG, N) + vec3(1e-5, -2e-5, 1e-5)), B = cross(N, G);
  float a = hq(sd) * 6.2832, r = sqrt(hq(sd + 1.7)) * iS.z, L = iS.y * (.72 + .5 * hq(sd + 3.1)), j = (hq(sd + 4.3) - .5) * .8, lift = iS.w * (.75 + .5 * hq(sd + 5.9)); vec2 o = vec2(cos(a), sin(a)) * r;
  vec3 g = normalize(G + B * j), d0 = normalize(N * lift + g * (1. - lift)), d1 = g * .5 - N * .34 * lift - B * (j * .5 + o.x / max(L, .02) * .5) - G * (o.y / max(L, .02) * .3);
  vec3 p = iP + B * o.x + G * o.y - N * .012 + L * (d0 * s + d1 * s * s), T = normalize(d0 + 2. * s * d1);
  vec4 W = modelMatrix * vec4(p, 1.), mv = viewMatrix * W; mat3 nm = mat3(modelViewMatrix); vec3 Nv = normalize(nm * N), Tv = normalize(nm * T), V = normalize(-mv.xyz);
  float f = dot(Nv, normalize(-(modelViewMatrix * vec4(iP, 1.)).xyz));
  if (f < -.42) { gl_Position = vec4(2., 2., 2., 1.); vC = vec3(0.); return; } // hair on the far side costs nothing
  vec3 S = normalize(cross(Tv, V)); float w = iA * (1. - .25 * s) * step(s, .99); mv.xyz += S * position.x * w * length(nm[0]);
  p = (inverse(modelViewMatrix) * mv).xyz; if (p.y < .004) { p.y = .004; mv = modelViewMatrix * vec4(p, 1.); }
  float br = .82 + .36 * hq(sd + 8.8); vec3 alb = iC * mix(.42, 1.28, s) * br; alb = mix(alb, alb * vec3(1.12, 1.06, .98) + .03, step(.86, hq(sd + 9.7)) * s);
  vec3 N2 = normalize(Nv + Tv * .12 + S * position.x * .22);
  vC = shade(mv.xyz, (modelMatrix * vec4(iP + N * (iS.y * .55 + .02), 1.)).xyz, N2, Tv, alb, s, mix(.5, 1., s) * iO);
  vec4 mvPosition = mv; gl_Position = projectionMatrix * mv;
  #include <fog_vertex>
}`;
const SKIN = /* glsl */`
attribute vec4 col; centroid varying vec3 vC;
void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.); vec3 N = normalize(mat3(modelViewMatrix) * normal); vC = shade(mv.xyz, (modelMatrix * vec4(position + normal * .03, 1.)).xyz, N, normalize(cross(N, vec3(.3, .8, .5))), col.rgb, .3, col.a); vec4 mvPosition = mv; gl_Position = projectionMatrix * mv;
  #include <fog_vertex>
}`;
function furMaterial(vs, U, key) {
  const m = new THREE.ShaderMaterial({ vertexShader: LIGHT + vs, fragmentShader: FRAG, lights: true, fog: true, side: THREE.DoubleSide, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...U } });
  m.customProgramCacheKey = () => 'wombat-' + key; return m;
}

export function makeWombat({ envMap = null, tufts = 17000, fill = 0.55, rim = 1, rimColor = '#FFE2B8' } = {}) {
  const group = new THREE.Group(), rig = new THREE.Group(); group.add(rig);
  const U = { uAO: { value: 0 }, uFill: { value: fill }, uRim: { value: rim }, uRimC: { value: new THREE.Color(rimColor).multiplyScalar(1.6) } }, R = rng(77);

  // skin
  const S = nets(bodyD, [-0.9, -0.05, -1.62], [0.9, 1.7, 1.72], 0.041), nv = S.P.length / 3, WI = new Uint8Array(nv * 4), WW = new Float32Array(nv * 4), col = new Float32Array(nv * 4), G0 = new Float32Array(nv * 3), info = [];
  for (let i = 0; i < nv; i++) { const p = [S.P[i * 3], S.P[i * 3 + 1], S.P[i * 3 + 2]], n = [S.N[i * 3], S.N[i * 3 + 1], S.N[i * 3 + 2]]; weights(...p).forEach(([q, b], j) => { WW[i * 4 + j] = q; WI[i * 4 + j] = b; }); const c = coat(...p, n); info.push(c); G0.set(c.g, i * 3); let k = c.c.map(q => q * lerp(0.55, 0.8, c.short)); k = mixv(k, COL.skin, Math.max(c.bare, c.nz)); k = mixv(k, COL.sole, c.sole); k = mixv(k, COL.ear.map(q => q * 0.8), c.earIn); col.set([...k, c.ao], i * 4); }
  const geo = new THREE.BufferGeometry(), dynA = n => { const a = new THREE.BufferAttribute(new Float32Array(nv * n), n); a.setUsage(THREE.DynamicDrawUsage); return a; }; geo.setAttribute('position', dynA(3)); geo.setAttribute('normal', dynA(3)); geo.setAttribute('col', new THREE.BufferAttribute(col, 4)); geo.setIndex(S.I); geo.boundingSphere = new THREE.Sphere(v3(0, 1, 0), 3.2);
  const skin = new THREE.Mesh(geo, furMaterial(SKIN, U, 'skin')); skin.castShadow = skin.receiveShadow = true; skin.frustumCulled = false; rig.add(skin);
  const P = geo.attributes.position.array, N = geo.attributes.normal.array, G = new Float32Array(nv * 3);

  // hair: roots scattered over the skin by area and local density
  const nt = S.I.length / 3, cum = new Float64Array(nt); let tot = 0; for (let i = 0; i < nt; i++) { const [a, b, c] = [S.I[i * 3], S.I[i * 3 + 1], S.I[i * 3 + 2]], d = k => S.P[b * 3 + k] - S.P[a * 3 + k], e = k => S.P[c * 3 + k] - S.P[a * 3 + k]; tot += Math.hypot(d(1) * e(2) - d(2) * e(1), d(2) * e(0) - d(0) * e(2), d(0) * e(1) - d(1) * e(0)) * (info[a].dens + info[b].dens + info[c].dens); cum[i] = tot; }
  const TI = new Int32Array(tufts * 3), TB = new Float32Array(tufts * 3), iS = new Float32Array(tufts * 4), iC = new Float32Array(tufts * 3), iA = new Float32Array(tufts), iO = new Float32Array(tufts);
  for (let i = 0; i < tufts; i++) { const x = (i + R()) / tufts * tot; let lo = 0, hi = nt - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < x) lo = m + 1; else hi = m; } let u = R(), v = R(); if (u + v > 1) { u = 1 - u; v = 1 - v; } const w = [1 - u - v, u, v], ix = [0, 1, 2].map(k => S.I[lo * 3 + k]); TI.set(ix, i * 3); TB.set(w, i * 3);
    const f = k => ix.reduce((s, q, j) => s + info[q][k] * w[j], 0), c = [0, 1, 2].map(k => ix.reduce((s, q, j) => s + info[q].c[k] * w[j], 0)), len = f('len'), fine = f('fine'), t = 0.86 + 0.28 * R(), warm = (R() - 0.5) * 0.12; iC.set([c[0] * t * (1 + warm), c[1] * t, c[2] * t * (1 - warm)], i * 3); iS.set([R(), len * (0.8 + 0.45 * R()), lerp(0.062, 0.034, fine), f('lift')], i * 4); iA[i] = lerp(0.0108, 0.007, fine) * (0.8 + 0.4 * R()); iO[i] = f('ao'); }
  const tg = new THREE.InstancedBufferGeometry(), tp = [], ti = []; for (let b = 0; b < 4; b++) { const o = b * 5; tp.push(-1, 0, b, 1, 0, b, -1, 0.5, b, 1, 0.5, b, 0, 1, b); ti.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, o + 2, o + 3, o + 4); }
  tg.setAttribute('position', new THREE.Float32BufferAttribute(tp, 3)); tg.setIndex(ti); tg.instanceCount = tufts; tg.boundingSphere = new THREE.Sphere(v3(0, 1, 0), 3.2);
  const D = new Float32Array(tufts * 9), ib = new THREE.InstancedInterleavedBuffer(D, 9); ib.setUsage(THREE.DynamicDrawUsage); ['iP', 'iN', 'iG'].forEach((n, i) => tg.setAttribute(n, new THREE.InterleavedBufferAttribute(ib, 3, i * 3)));
  tg.setAttribute('iC', new THREE.InstancedBufferAttribute(iC, 3)); tg.setAttribute('iS', new THREE.InstancedBufferAttribute(iS, 4)); tg.setAttribute('iA', new THREE.InstancedBufferAttribute(iA, 1)); tg.setAttribute('iO', new THREE.InstancedBufferAttribute(iO, 1));
  const hair = new THREE.Mesh(tg, furMaterial(TUFT, U, 'hair')); hair.receiveShadow = true; hair.frustumCulled = false; rig.add(hair);

  // things fixed to bones: nose, eyes, mouth, claws, pads
  const fix = b => { const g = new THREE.Group(); g.matrixAutoUpdate = false; g.userData.b = b; rig.add(g); return g; }, head = fix(4);
  const noseD = (x, y, z) => { const a = Math.abs(x); let d = smin(ell(x, y, z, [0, 0.03, -0.03], [0.265, 0.145, 0.15]), ell(x, y, z, [0, -0.075, 0], [0.15, 0.085, 0.12]), 0.12); const u = (a - 0.118) * 0.88 + (y + 0.02) * 0.47, w = -(a - 0.118) * 0.47 + (y + 0.02) * 0.88; d = -smin(-d, ell(u, w, z, [0, 0, 0.112], [0.06, 0.033, 0.066]), 0.045); return d + 0.02 * Math.exp(-(x * x) / 0.00022) * sst(0.02, -0.06, y); };
  const ns = nets(noseD, [-0.3, -0.2, -0.21], [0.3, 0.21, 0.16], 0.0135), ng = new THREE.BufferGeometry(), nc = new Float32Array(ns.P.length); ng.setAttribute('position', new THREE.BufferAttribute(ns.P, 3)); ng.setAttribute('normal', new THREE.BufferAttribute(ns.N, 3)); ng.setIndex(ns.I);
  for (let i = 0; i < nc.length; i += 3) { const a = Math.abs(ns.P[i]) - 0.118, b = ns.P[i + 1] + 0.02, k = lerp(0.12, 1, sst(0.6, 1.5, Math.hypot((a * 0.88 + b * 0.47) / 0.06, (-a * 0.47 + b * 0.88) / 0.033))); nc.fill(k, i, i + 3); } ng.setAttribute('color', new THREE.BufferAttribute(nc, 3));
  const nm = new THREE.MeshPhysicalMaterial({ color: '#2B2226', vertexColors: true, roughness: 0.5, clearcoat: 0.4, clearcoatRoughness: 0.32, envMap, envMapIntensity: 0.55 });
  nm.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest; varying mat3 vNM;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position; vNM = normalMatrix;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vRest; varying mat3 vNM; float nh(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
    float cell(vec3 p){ vec3 i = floor(p), f = fract(p); float d = 1e-4; for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) { vec3 o = vec3(x, y, z), q = o + .5 + .38 * (vec3(nh(i + o), nh(i + o + 7.), nh(i + o + 13.)) * 2. - 1.) - f; d += exp(-14. * dot(q, q)); } return -log(d) / 14.; }`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n{ vec3 q = vRest * 58.; float e = .12, h = cell(q); vec3 g = vec3(cell(q + vec3(e, 0., 0.)), cell(q + vec3(0., e, 0.)), cell(q + vec3(0., 0., e))) - h; g = vNM * g / e; normal = normalize(normal - .3 * (g - normal * dot(g, normal))); }`); }; nm.customProgramCacheKey = () => 'wombat-nose';
  const nose = new THREE.Mesh(ng, nm); nose.position.set(NOSE[0], NOSE[1], NOSE[2] + 0.005); nose.rotation.x = -0.16; nose.receiveShadow = true; head.add(nose); const hole = new THREE.MeshBasicMaterial({ color: '#070405' }); for (const e of [1, -1]) { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), hole); m.position.set(e * 0.118, -0.024, 0.052); m.rotation.set(0, e * 0.35, e * 0.49, 'ZYX'); m.scale.set(0.05, 0.024, 0.022); nose.add(m); }

  const eg = new THREE.SphereGeometry(1, 36, 26), e0 = eg.attributes.position.array.slice(), en0 = eg.attributes.normal.array.slice(), eyeM = new THREE.MeshPhysicalMaterial({ color: '#120806', roughness: 0.22, clearcoat: 0.6, clearcoatRoughness: 0.08, envMap, envMapIntensity: 0.28 }), glint = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.5, 1.45) });
  const eyes = [1, -1].map(s => { const g = new THREE.Group(); g.position.set(EYE[0] * s, EYE[1], EYE[2]).addScaledVector(v3(EYEN[0] * s, EYEN[1], EYEN[2]), -0.018); g.lookAt(g.position.clone().add(v3(EYEN[0] * s * 0.85, EYEN[1] * 0.6, EYEN[2]))); const m = new THREE.Mesh(eg, eyeM); m.scale.setScalar(ER); g.add(m); const c = [[-0.3, 0.36, 0.2], [0.34, -0.32, 0.1]].map(([x, y, r]) => { const q = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), glint); q.userData = { x, y, r }; g.add(q); return q; }); head.add(g); g.userData = { c, m }; return g; });

  const MN = 14, MS = 7, mg = new THREE.BufferGeometry(), mi = []; mg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * MN * MS * 3), 3)); mg.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(3 * MN * MS * 3), 3)); for (let c = 0; c < 3; c++) for (let i = 0; i < MN - 1; i++) for (let j = 0; j < MS; j++) { const o = c * MN * MS, a = o + i * MS + j, b = o + i * MS + (j + 1) % MS; mi.push(a, b, a + MS, b, b + MS, a + MS); } mg.setIndex(mi); mg.boundingSphere = new THREE.Sphere(v3(0, 0.7, 1.4), 1);
  const mouthM = new THREE.MeshStandardMaterial({ color: '#2A1614', roughness: 0.6, side: THREE.DoubleSide, envMap, envMapIntensity: 0.4 }), mouth = new THREE.Mesh(mg, mouthM), oh = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.MeshStandardMaterial({ color: '#4A1B1E', roughness: 0.5, envMap, envMapIntensity: 0.4 })); head.add(mouth, oh);
  function setMouth(smile, open) {
    const p = mg.attributes.position.array, n = mg.attributes.normal.array, y0 = 0.6 - 0.012 * open; let o = 0;
    for (let c = 0; c < 3; c++) { const pts = []; for (let i = 0; i < MN; i++) { const k = i / (MN - 1); let q; if (!c) q = [0, lerp(0.71, y0, k), 1.55]; else { const e = c === 1 ? 1 : -1; q = [e * 0.2 * k, y0 - 0.028 * Math.sin(PI * Math.min(k * 1.25, 1)) + (0.012 + 0.06 * smile) * k * k, 1.55 - 0.12 * k * k]; } pts.push(project(headD, q, 5)); }
      for (let i = 0; i < MN; i++) { const a = pts[Math.max(i - 1, 0)], b = pts[Math.min(i + 1, MN - 1)], T = v3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), nn = v3(...gradN(headD, ...pts[i])), B = new V3().crossVectors(T, nn), k = i / (MN - 1), r = 0.0095 * (c ? 1 - 0.75 * k ** 3 : 1);
        for (let j = 0; j < MS; j++, o += 3) { const A = j / MS * TAU, x = Math.cos(A), y = Math.sin(A); for (const [q, w] of [[0, 'x'], [1, 'y'], [2, 'z']]) { n[o + q] = nn[w] * x + B[w] * y; p[o + q] = pts[i][q] + n[o + q] * r + nn[w] * 0.012; } } } }
    mg.attributes.position.needsUpdate = mg.attributes.normal.needsUpdate = true; const q = project(headD, [0, y0 - 0.072, 1.5], 5), nn = gradN(headD, ...q); oh.visible = open > 0.01; oh.position.set(...q); oh.lookAt(q[0] + nn[0], q[1] + nn[1], q[2] + nn[2]); oh.scale.set(0.07 * open, 0.066 * open, 0.036 * open);
  }

  const cg = new THREE.SphereGeometry(1, 14, 12); { const p = cg.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = (z + 1) / 2; p.setXYZ(i, x * (1 - 0.4 * k * k), y * (0.85 - 0.35 * k) - 0.7 * k * k, z); } cg.computeVertexNormals(); }
  const feet = legs.map((L, i) => { const g = fix(L.b + 2), F = L.L.F, fr = L.L.fr, n = L.k === 'f' ? 5 : 4, cl = new THREE.InstancedMesh(cg, clawM(), n), m = new M4(), q = new Q4(); for (let j = 0; j < n; j++) { const a = (j - (n - 1) / 2) * (L.k === 'f' ? 0.3 : 0.3) + 0.05 * L.s, x = F[0] * L.s + Math.sin(a) * fr[0] * 1.0, z = F[2] + Math.cos(a) * fr[2] * 0.95; q.setFromEuler(new THREE.Euler(0.05, a * 0.5, 0, 'YXZ')); m.compose(v3(x, 0.052, z), q, L.k === 'f' ? v3(0.031, 0.021, 0.08) : v3(0.027, 0.019, 0.062)); cl.setMatrixAt(j, m); } cl.castShadow = cl.receiveShadow = true; cl.frustumCulled = false; g.add(cl);
    const pd = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 18, 10), padM(), 5); [[0, -0.045, 0.6, 0.38], [-0.62, 0.42, 0.24, 0.17], [-0.22, 0.6, 0.24, 0.18], [0.22, 0.6, 0.24, 0.18], [0.62, 0.42, 0.24, 0.17]].forEach(([x, z, a, b], j) => { m.compose(v3(F[0] * L.s + x * fr[0], 0.012, F[2] + z * fr[2] - (j ? 0 : 0.03)), q.identity(), v3(a * fr[0], 0.011, b * fr[2])); pd.setMatrixAt(j, m); }); pd.frustumCulled = false; g.add(pd); g.userData.pd = pd; return g; });
  function clawM() { return clawM.m || (clawM.m = new THREE.MeshPhysicalMaterial({ color: '#5A4A40', roughness: 0.5, clearcoat: 0.25, clearcoatRoughness: 0.4, envMap, envMapIntensity: 0.45 })); }
  function padM() { return padM.m || (padM.m = new THREE.MeshStandardMaterial({ color: '#9A6458', roughness: 0.65, envMap, envMapIntensity: 0.5 })); }

  // ---------- posing ----------
  const st = { t: 0, o: {}, mood: 'awake', from: null, to: null }, B = Array.from({ length: NB }, () => new M4()), BE = new Float32Array(NB * 12), rot = (x, y, z) => new Q4().setFromEuler(new THREE.Euler(x, y, z, 'YXZ')), one = v3(1, 1, 1), UP = v3(0, 1, 0);
  const place = (b, piv, pos, q) => B[b].compose(pos, q, one).multiply(new M4().makeTranslation(-piv.x, -piv.y, -piv.z)); // rest pivot goes to pos, turned by q
  const pulse = (t, per, off, len) => { const u = ((t + off) % per + per) % per / len; return u < 1 ? Math.sin(PI * u) ** 2 : 0; };
  function pose() {
    const { t, o, mood, from, to } = st, walk = clamp(o.walk || 0), ph = o.phase || 0, sniff = clamp(o.sniff || 0) * (1 - 0.0), wig = clamp(o.wiggle || 0), sit = clamp(o.sit || 0), sq = clamp(o.squash || 0, -1, 1), look = o.look || { x: 0.16 * Math.sin(t * 0.63), y: 0.1 * Math.sin(t * 0.83 + 1) }, lx = clamp(look.x || 0, -1, 1), ly = clamp(look.y || 0, -1, 1);
    const k0 = Math.min(from == null ? 1 : prog(t, from, from + 0.28), to == null ? 1 : 1 - prog(t, to - 0.28, to)), e = k0 * k0 * (3 - 2 * k0), joy = mood === 'happy' ? e : 0, wow = mood === 'wow' ? e : 0, proud = mood === 'proud' ? e : 0;
    const S0 = 0.62, cyc = ph / S0, c = cyc * TAU, w = walk * (1 - sit), br = Math.sin(t * TAU * 0.42), wg = wig * Math.sin(t * TAU * 2.3), wg2 = wig * Math.sin(t * TAU * 4.6);
    U.uAO.value = 0.55 * sit; rig.scale.set(1 + 0.12 * sq, 1 - 0.2 * sq, 1 + 0.1 * sq);
    // spine
    const bob = 0.018 * w * Math.cos(c * 2 + 0.6), pP = v3(0.05 * w * Math.sin(c) + 0.075 * wg, lerp(0.75 + bob - 0.025 * w - 0.04 * wig, 0.8, sit) - 0.02 * sniff * (1 - sit) - 0.05 * Math.sin(PI * sit), lerp(-0.62, -0.3, sit)), qP = rot(-1.12 * sit + 0.04 * sniff * (1 - sit) + 0.03 * wg2, 0.11 * w * Math.sin(c + 0.5) + 0.2 * wg, -0.075 * w * Math.sin(c + 0.3) - 0.1 * wg);
    const qC = rot(-1.04 * sit + (0.1 * sniff) * (1 - sit) - 0.05 * proud, -0.09 * w * Math.sin(c + 0.5) - 0.07 * wg, 0.05 * w * Math.sin(c + 1.4)), qM = qP.clone().slerp(qC, 0.5), step = (p, q, a, b) => p.clone().add(b.clone().sub(a).applyQuaternion(q));
    const pM = step(pP, qP, PIV.pel, PIV.mid), pC = step(pM, qM, PIV.mid, PIV.che); pC.y -= 0.05 * sniff * (1 - sit) + 0.015 * w * Math.cos(c * 2 + 2);
    const tw = sniff * 0.03 * Math.sin(t * TAU * 5.2) * sst(0.6, 1, sniff), nod = 0.035 * w * Math.sin(c * 2 + 1.2);
    const qH = rot(lerp(0, -0.06, sit) - ly * 0.36 * (1 - 0.7 * sniff) + 0.49 * sniff + tw + nod - 0.14 * proud + 0.012 * br - 0.05 * wow, lx * 0.6 * (1 - 0.35 * sniff) + 0.13 * sniff * Math.sin(t * 1.9) * (1 - Math.abs(lx)), -0.06 * lx + 0.05 * joy * Math.sin(t * 3.1) + 0.02 * w * Math.sin(c)), qN = qC.clone().slerp(qH, 0.5);
    const pN = step(pC, qC, PIV.che, PIV.nec); pN.y -= 0.06 * sniff * (1 - sit); const pH = step(pN, qN, PIV.nec, PIV.hea); pH.y -= 0.04 * sniff * (1 - sit); pH.z += 0.03 * sniff;
    place(0, PIV.pel, pP, qP); place(1, PIV.mid, pM, qM); place(2, PIV.che, pC, qC); place(3, PIV.nec, pN, qN); place(4, PIV.hea, pH, qH);
    place(5, PIV.tail, step(pP, qP, PIV.pel, PIV.tail), qP.clone().multiply(rot(0.15 * wg2, -0.5 * wg, 0)));
    for (const [i, s] of [[0, 1], [1, -1]]) { const f = pulse(t, i ? 3.7 : 2.9, i ? 1.3 : 0.4, 0.2) + 0.7 * pulse(t, i ? 3.7 : 2.9, i ? 1.07 : 0.17, 0.2), pv = v3(s * 0.4, 1.13, 0.84); place(6 + i, pv, step(pH, qH, PIV.hea, pv), qH.clone().multiply(rot(-0.1 * wow + 0.16 * proud + 0.12 * sniff + 0.1 * joy, s * (0.34 * f - 0.12 * wow), s * (0.12 * wow - 0.24 * joy - 0.14 * sniff - 0.16 * f)))); }
    // legs: ankles are aimed, knees solved
    legs.forEach((L, i) => {
      const fr = L.k === 'f', pq = fr ? qC : qP, H = fr ? step(pC, qC, PIV.che, L.H) : step(pP, qP, PIV.pel, L.H), A = L.A.clone(), off = [0.0, 0.5, 0.75, 0.25][i]; let u = cyc + off; u -= Math.floor(u); const du = 0.7; let z, y = 0, pit = 0;
      if (u < du) z = S0 * (du / 2 - u); else { const v = (u - du) / (1 - du), m = -S0 * (1 - du), a = -S0 * du / 2, b = -a, v2 = v * v, v3_ = v2 * v; z = (2 * v3_ - 3 * v2 + 1) * a + (v3_ - 2 * v2 + v) * m + (3 * v2 - 2 * v3_) * b + (v3_ - v2) * m; const h = Math.sin(PI * v) ** 2; y = 0.1 * h; pit = 0.22 * h * (1 - 1.2 * v); }
      A.z += z * w; A.y += y * w; const qF = rot(pit * w, 0, 0);
      if (sit > 0) { const g = v3(), sw = Math.sin(t * 1.3 + i) * 0.012;
        if (fr) { g.copy(pC).add(v3(L.s * 0.29, -0.3 + sw - 0.02 * br, 0.66)); qF.slerp(rot(1.0, -0.2 * L.s, 0.12 * L.s), sit); A.lerp(g, sit); A.z += 0.12 * Math.sin(PI * sit); A.y += 0.05 * Math.sin(PI * sit); }
        else { g.set(L.s * 0.6, 0.225, 0.2); qF.slerp(rot(-1.28 + sw, 0.3 * L.s, 0), sit); A.lerp(g, sit); A.y += 0.01 * Math.sin(PI * sit); } }
      const d = A.clone().sub(H), D0 = d.length(); d.divideScalar(D0); let { l1, l2 } = L; const mx = (l1 + l2) * 0.995; if (D0 > mx) { l1 *= D0 / mx; l2 *= D0 / mx; } const D1 = Math.max(D0, Math.abs(l1 - l2) + 0.02), a = (l1 * l1 - l2 * l2 + D1 * D1) / (2 * D1), h = Math.sqrt(Math.max(l1 * l1 - a * a, 0));
      const pole = (fr ? v3(0.25 * L.s, 0, -1) : v3(0.45 * L.s, 0, 1)).applyQuaternion(pq); pole.addScaledVector(d, -pole.dot(d)).normalize(); const K = H.clone().addScaledVector(d, a).addScaledVector(pole, h);
      const q1 = new Q4().setFromUnitVectors(L.d1.clone().applyQuaternion(pq), K.clone().sub(H).normalize()).multiply(pq), q2 = new Q4().setFromUnitVectors(L.d2.clone().applyQuaternion(q1), A.clone().sub(K).normalize()).multiply(q1);
      place(L.b, L.H, H, q1); place(L.b + 1, L.K, K, q2); place(L.b + 2, L.A, A, qF);
    });
    B.forEach((m, i) => { const s = m.elements; BE.set([s[0], s[1], s[2], s[4], s[5], s[6], s[8], s[9], s[10], s[12], s[13], s[14]], i * 12); }); [head, ...feet].forEach(g => { g.matrix.copy(B[g.userData.b]); g.matrixWorldNeedsUpdate = true; if (g.userData.pd) { g.userData.pd.visible = sit > 0.05; } });

    // skin and hair follow the bones
    const M = new Float64Array(12), pf = 0.016 * br + 0.02 * proud;
    for (let i = 0; i < nv; i++) { M.fill(0); for (let j = 0; j < 4; j++) { const q = WW[i * 4 + j]; if (!q) continue; const b = WI[i * 4 + j] * 12; for (let x = 0; x < 12; x++) M[x] += BE[b + x] * q; }
      const o3 = i * 3, nx = S.N[o3], ny = S.N[o3 + 1], nz = S.N[o3 + 2], ds = pf * BM[i], x = S.P[o3] + nx * ds, y = S.P[o3 + 1] + ny * ds, z = S.P[o3 + 2] + nz * ds, gx = G0[o3], gy = G0[o3 + 1], gz = G0[o3 + 2];
      for (let a = 0; a < 3; a++) { P[o3 + a] = M[a] * x + M[3 + a] * y + M[6 + a] * z + M[9 + a]; N[o3 + a] = M[a] * nx + M[3 + a] * ny + M[6 + a] * nz; G[o3 + a] = M[a] * gx + M[3 + a] * gy + M[6 + a] * gz; } if (P[o3 + 1] < 0.003) P[o3 + 1] = 0.003; }
    for (let i = 0; i < tufts; i++) { const a = TI[i * 3] * 3, b = TI[i * 3 + 1] * 3, q = TI[i * 3 + 2] * 3, u = TB[i * 3], v = TB[i * 3 + 1], r = TB[i * 3 + 2], o9 = i * 9; for (let x = 0; x < 3; x++) { D[o9 + x] = P[a + x] * u + P[b + x] * v + P[q + x] * r; D[o9 + 3 + x] = N[a + x] * u + N[b + x] * v + N[q + x] * r; D[o9 + 6 + x] = G[a + x] * u + G[b + x] * v + G[q + x] * r; } }
    geo.attributes.position.needsUpdate = geo.attributes.normal.needsUpdate = ib.needsUpdate = true;

    // face
    const b = ((t + 0.9) % 3.4 + 3.4) % 3.4; let lid = b < 0.2 ? 1 - Math.abs(b / 0.1 - 1) : 0; lid = lid * lid * (3 - 2 * lid) * (1 - wow) * (1 - joy); const shut = Math.max(lid, joy, proud * 0.32), arc = joy * 0.62 - lid * 0.22 * (1 - joy) + proud * 0.1, p = eg.attributes.position.array, n = eg.attributes.normal.array, th = lerp(1, 0.2, shut), r = 1 + 0.26 * wow;
    for (let i = 0; i < p.length; i += 3) { const x = e0[i], y = e0[i + 1], z = e0[i + 2], q = arc * (0.62 - x * x * 1.05); p[i] = x * r * (1 + 0.12 * shut); p[i + 1] = y * th * r + q; p[i + 2] = lerp(z * r, z * 0.24 + 0.86 * Math.sqrt(Math.max(1 - x * x * 0.55, 0)), shut); const ny = en0[i + 1] / th + 2.1 * arc * x * 0.3, l = Math.hypot(en0[i], ny, en0[i + 2]); n[i] = en0[i] / l; n[i + 1] = ny / l; n[i + 2] = en0[i + 2] / l; }
    eg.attributes.position.needsUpdate = eg.attributes.normal.needsUpdate = true;
    eyes.forEach(g => g.userData.c.forEach(m => { const { x, y, r: s } = m.userData, X = x + lx * 0.12, Y = y + ly * 0.1, z = Math.sqrt(1 - X * X - Y * Y), k = clamp(1 - shut * 1.5) * ER * s * (1 + 0.25 * wow); m.visible = k > 1e-4; m.position.set(X, Y * (1 - 0.5 * shut), z).multiplyScalar(ER * r * 0.985); m.scale.set(k, k, k * 0.3); }));
    const snf = Math.sin(t * TAU * 5.2) * sniff, idle = pulse(t, 2.3, 0.8, 0.3) * Math.sin(t * TAU * 7); nose.scale.set(1 + 0.035 * snf + 0.02 * idle, 1 - 0.05 * snf - 0.03 * idle, 1); nose.position.y = NOSE[1] + 0.008 * snf + 0.005 * idle; nose.rotation.x = -0.16 - 0.06 * snf;
    setMouth(0.35 + 0.65 * joy + 0.45 * proud - 0.35 * wow, wow);
  }
  const BM = new Float32Array(nv); for (let i = 0; i < nv; i++) { const y = S.P[i * 3 + 1], z = S.P[i * 3 + 2]; BM[i] = sst(-1.2, -0.5, z) * sst(0.75, 0.2, z) * sst(0.2, 0.5, y); }
  function update(t, opts = {}) { st.t = t; st.o = opts; pose(); }
  function setMood(mood, t = st.t, { from = null, to = null } = {}) { Object.assign(st, { mood, from, to }); } // takes effect at the next update
  // both in the group's own space, valid after update()
  const nosePoint = (out = v3()) => out.set(NOSE[0], NOSE[1], NOSE[2] + 0.12).applyMatrix4(B[4]).multiply(rig.scale);
  const rumpPoint = (out = v3()) => out.set(0, 0.56, -1.38).applyMatrix4(B[0]).multiply(rig.scale);
  pose();
  return { group, update, setMood, nosePoint, rumpPoint };
}
