// The underwater world: hook (deep blue), Late Ordovician sea (teal), five mass extinctions (surges of colour and light).
// World: y up, seabed near y = -4.2, surface at y = 14, camera on the +z side. Everything is a function of t only.
import { THREE, TL, W, H, PI, TAU, clamp, lerp, prog, esin, rng } from './core.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const FLOOR = -4.2, SURF = 14;
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const SUN = V3(-0.34, 1, 0.26).normalize();          // key light (cheated to the front so the visible side is lit)
const RAY_SRC = V3(-9, 36, -20);                     // where the light shafts converge, above and behind
const HIT = V3(5, SURF, -44);                        // asteroid entry point on the surface
const smooth = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };

// ---------- value noise on the CPU ----------
const h2 = (x, y) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function n2(x, y) { const i = Math.floor(x), j = Math.floor(y); let a = x - i, b = y - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); return lerp(lerp(h2(i, j), h2(i + 1, j), a), lerp(h2(i, j + 1), h2(i + 1, j + 1), a), b); }
function fb2(x, y, o = 4) { let s = 0, a = 0.5; for (let i = 0; i < o; i++) { s += a * n2(x, y); x = x * 2.03 + 11.3; y = y * 2.03 + 5.7; a *= 0.5; } return s; }
function groundY(x, z) {
  const r = Math.hypot(x, z), far = smooth(17, 46, r), side = smooth(5, 14, Math.abs(x));
  return FLOOR + (fb2(x * 0.16 + 3, z * 0.16 + 8, 3) - 0.44) * (0.55 + 1.5 * side) + (fb2(x * 0.7, z * 0.7, 3) - 0.44) * 0.16 + far * 11 * Math.pow(fb2(x * 0.075 + 1.7, z * 0.055 + 4.1, 4), 2.1);
}

// ---------- baked and animated textures ----------
function noiseTexture() { // R, G = tileable fbm (8 cells per tile); B, A = gradient of R
  const N = 256, d = new Float32Array(N * N * 4), h = new Uint16Array(N * N * 4), wrap = (i, p) => ((i % p) + p) % p;
  const pn = (x, y, per, s) => { const i = Math.floor(x), j = Math.floor(y); let a = x - i, b = y - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); const i0 = wrap(i, per) + s, i1 = wrap(i + 1, per) + s, j0 = wrap(j, per), j1 = wrap(j + 1, per); return lerp(lerp(h2(i0, j0), h2(i1, j0), a), lerp(h2(i0, j1), h2(i1, j1), a), b); };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) for (let c = 0; c < 2; c++) { let s = 0, a = 0.5, per = 8; for (let o = 0; o < 5; o++) { s += a * pn(x / N * per, y / N * per, per, 1000 * (c * 7 + o + 1)); a *= 0.5; per *= 2; } d[(y * N + x) * 4 + c] = s; }
  const at = (x, y) => d[(((y + N) % N) * N + ((x + N) % N)) * 4], k = N / 16;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const o = (y * N + x) * 4; d[o + 2] = (at(x + 1, y) - at(x - 1, y)) * k; d[o + 3] = (at(x, y + 1) - at(x, y - 1)) * k; }
  for (let i = 0; i < d.length; i++) h[i] = THREE.DataUtils.toHalfFloat(d[i]);
  const t = new THREE.DataTexture(h, N, N, THREE.RGBAFormat, THREE.HalfFloatType); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
// real caustics: a grid of light rays refracted by a tileable wave field and splatted on the floor, retraced every frame
function causticTexture() {
  const N = 256, R = 512, r = rng(41), acc = new Float32Array(N * N), px = new Uint8Array(N * N), waves = [];
  for (let i = 0; i < 11; i++) { const a = r() * TAU, k = 1.6 + 6.2 * Math.pow(i / 10, 1.15), kx = Math.round(k * Math.cos(a)), ky = Math.round(k * Math.sin(a)), l = Math.hypot(kx, ky) || 1; waves.push({ kx, ky, a: 0.0135 / Math.pow(l, 1.12), w: 1.25 * Math.sqrt(l), p: r() * TAU, cx: new Float32Array(R), sx: new Float32Array(R), cy: new Float32Array(R), sy: new Float32Array(R) }); }
  for (const q of waves) for (let j = 0; j < R; j++) { q.cy[j] = Math.cos(TAU * q.ky * j / R); q.sy[j] = Math.sin(TAU * q.ky * j / R); }
  const tex = new THREE.DataTexture(px, N, N, THREE.RedFormat, THREE.UnsignedByteType); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.unpackAlignment = 1;
  const gx = new Float32Array(R), gy = new Float32Array(R), M = N - 1;
  return { tex, update(t) {
    acc.fill(0);
    for (const q of waves) for (let i = 0; i < R; i++) { const a = TAU * q.kx * i / R + q.p - q.w * t; q.cx[i] = Math.cos(a); q.sx[i] = Math.sin(a); }
    for (let j = 0; j < R; j++) {
      gx.fill(0); gy.fill(0);
      for (const q of waves) { const c = q.cy[j], s = q.sy[j], ax = q.a * q.kx, ay = q.a * q.ky, X = q.cx, S = q.sx; for (let i = 0; i < R; i++) { const v = S[i] * c + X[i] * s; gx[i] += ax * v; gy[i] += ay * v; } }
      for (let i = 0; i < R; i++) {
        const x = (i / R + gx[i]) * N + N * 4, y = (j / R + gy[i]) * N + N * 4, x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, a = (y0 & M) * N, b = ((y0 + 1) & M) * N, c = x0 & M, d = (x0 + 1) & M;
        acc[a + c] += (1 - fx) * (1 - fy); acc[a + d] += fx * (1 - fy); acc[b + c] += (1 - fx) * fy; acc[b + d] += fx * fy;
      }
    }
    for (let i = 0; i < px.length; i++) px[i] = Math.min(255, 255 * Math.sqrt(acc[i] / 36)); // mean energy 1 = 4 rays; stored as sqrt(e / 9)
    tex.needsUpdate = true;
  } };
}

// ---------- moods: every colour is linear HDR ----------
const M = (deep, mid, up, sun, fog, key, keyI, hemi, hemiG, hemiI, rim, rimI, ray, caus, surf) => ({ deep, mid, up, sun, fog, key, keyI, hemi, hemiG, hemiI, rim, rimI, ray, caus, surf });
const MOOD = {
  hook: M([.0015, .012, .034], [.004, .040, .098], [.014, .15, .30], [.05, .27, .42], .029, [.45, .80, 1], 2.0, [.12, .45, .85], [.01, .05, .10], .62, [.25, .75, 1], 1.6, [.10, .42, .62], .75, [.20, .85, 1.25]),
  teal: M([.010, .088, .104], [.022, .200, .225], [.060, .43, .44], [.20, .50, .42], .0215, [1, .97, .80], 4.3, [.35, .85, .90], [.16, .22, .17], 1.05, [.45, 1, .95], 1.5, [.24, .50, .42], .92, [.75, 1.55, 1.40]),
  calm: M([.005, .050, .112], [.012, .135, .255], [.040, .34, .54], [.12, .42, .52], .0205, [.92, .97, 1], 3.9, [.30, .68, 1], [.09, .15, .20], 1.0, [.40, .85, 1], 1.6, [.17, .44, .56], .9, [.55, 1.35, 1.65]),
  ice: M([.055, .150, .215], [.150, .330, .440], [.34, .60, .74], [.35, .52, .60], .034, [.80, .93, 1], 4.0, [.75, .95, 1.1], [.25, .36, .42], 1.7, [.85, 1, 1.1], 2.6, [.30, .42, .48], .35, [1.5, 2.0, 2.3]),
  anoxia: M([.0035, .012, .003], [.016, .044, .008], [.045, .098, .014], [.05, .085, .010], .046, [.55, .80, .22], 1.7, [.28, .46, .10], [.03, .06, .01], .75, [.45, .85, .15], 1.3, [.050, .085, .014], .3, [.16, .30, .05]),
  lava1: M([.300, .058, .008], [.120, .021, .007], [.030, .009, .010], [.02, .008, .008], .027, [1, .42, .18], .9, [.30, .08, .06], [1.5, .34, .06], 1.9, [1, .36, .10], 2.6, [.045, .016, .010], .2, [.22, .07, .05]),
  lava2: M([.330, .034, .020], [.150, .016, .026], [.050, .010, .026], [.03, .008, .016], .030, [1, .30, .24], 1.1, [.32, .07, .16], [1.6, .22, .10], 2.0, [1, .22, .16], 3.0, [.055, .014, .022], .2, [.26, .06, .10]),
  dusk: M([.006, .034, .060], [.014, .080, .130], [.040, .20, .28], [.08, .22, .26], .025, [.90, .90, .90], 2.6, [.28, .50, .70], [.10, .10, .12], .85, [.45, .7, .9], 1.5, [.10, .22, .27], .7, [.40, .80, .95]),
  blast: M([.075, .030, .018], [.230, .082, .024], [.62, .245, .060], [.30, .13, .03], .021, [1, .64, .30], 7.0, [1, .52, .20], [.22, .08, .04], 1.7, [1, .55, .20], 4.4, [.70, .32, .09], .8, [2.4, 1.05, .30]),
  ember: M([.040, .015, .010], [.115, .040, .016], [.30, .110, .032], [.16, .06, .015], .029, [1, .55, .26], 3.2, [.80, .36, .15], [.14, .05, .03], 1.05, [1, .46, .16], 2.4, [.26, .105, .030], .6, [.80, .32, .10]),
};
const E = TL.extinctions, HITT = E[4].t, ST = 0.09;
// [from, to, mood, sweep direction of the front across the view]
const TRACK = [[-9, -8, 'hook', [0, 0, 0]], [3.28, 3.66, 'teal', [0, -1, 0]], [11, 12, 'calm', [0, 0, 0]],
  ...E.slice(0, 4).map((e, i) => [e.t - ST, e.t + ST, ['ice', 'anoxia', 'lava1', 'lava2'][i], [[0, -1, 0], [-1, -.3, 0], [.3, 1, 0], [-.5, 1, 0]][i]]),
  [E[3].t + .40, E[3].t + .78, 'dusk', [0, -1, 0]], [HITT - .06, HITT + .13, 'blast', [.25, -1, 0]], [HITT + .28, HITT + .85, 'ember', [0, 0, 0]], [HITT + .95, HITT + 1.66, 'calm', [0, -1, 0]]];
function moodAt(t) { let i = 1; while (i < TRACK.length - 1 && t >= TRACK[i + 1][0]) i++; const [a, b, name, sw] = TRACK[i]; return { a: MOOD[TRACK[i - 1][2]], b: MOOD[name], k: clamp(prog(t, a, b)), sw }; }
const surge = i => { const t0 = E[i].t; return i < 3 ? t => smooth(t0 - ST, t0 + ST, t) * (1 - smooth(t0 + .44 - ST, t0 + .44 + ST, t)) : t => smooth(t0 - ST, t0 + ST, t) * (1 - smooth(t0 + .40, t0 + .78, t)); };
const wIce = surge(0), wAnox = surge(1), wL1 = surge(2), wL2 = surge(3);

// ---------- shared water shader ----------
const v3u = () => ({ value: new THREE.Vector3() });
const U = { uN: { value: null }, uC: { value: null }, uT: { value: 0 }, uDa: v3u(), uMa: v3u(), uUa: v3u(), uSa: v3u(), uDb: v3u(), uMb: v3u(), uUb: v3u(), uSb: v3u(), uK: { value: 0 }, uSw: v3u(), uFog: { value: .02 }, uCa: { value: 1 }, uRay: v3u(), uSurf: v3u(),
  uL: { value: SUN }, uBl: v3u(), uHit: { value: HIT }, uRing: { value: new THREE.Vector2(0, 0) }, uLava: { value: new THREE.Vector2() }, uIce: { value: 0 }, uPx: { value: 1 } };
const WATER = /* glsl */`
uniform sampler2D uN, uC; uniform vec3 uDa, uMa, uUa, uSa, uDb, uMb, uUb, uSb, uSw, uRay, uSurf, uL, uBl, uHit; uniform float uT, uK, uFog, uCa, uIce; uniform vec2 uRing, uLava;
float tf(vec2 p){ return texture2D(uN, p * .125).r; } float tg(vec2 p){ return texture2D(uN, p * .125).g; }
vec3 waterCol(vec3 d){
  float k = smoothstep(0., 1., uK * 1.7 - .7 * clamp(.5 - dot(d, uSw) * 1.7, 0., 1.));                 // a front that sweeps across the view
  vec3 deep = mix(uDa, uDb, k), mid = mix(uMa, uMb, k), up = mix(uUa, uUb, k), sn = mix(uSa, uSb, k);
  float e = d.y; vec3 c = mix(mid, deep, smoothstep(.02, -.30, e)); c = mix(c, up, smoothstep(.06, .62, e));
  float a = max(dot(d, normalize(vec3(-.20, .42, -.88))), 0.); a *= a; a *= a; a *= a; c += sn * a * a * .62 * smoothstep(-.05, .32, e);
  if (uBl.x > .001) { float b = max(dot(d, normalize(uHit - cameraPosition)), 0.); c += uBl * (pow(b, 260.) * 1.5 + pow(b, 46.) * .34 + pow(b, 9.) * .075); }
  return c;
}
vec3 addHaze(vec3 col, vec3 wp, float k){ vec3 v = wp - cameraPosition; float l = length(v), f = 1. - exp(-pow(l * k * uFog, 1.45)); return mix(col, waterCol(v / l), f); }
float caustic(vec3 p){ vec2 q = p.xz - uL.xz / uL.y * p.y; float s = texture2D(uC, q * .118).r; return 9. * s * s; }
`;
const BUMP = /* glsl */`
vec3 bumpN(vec3 N, vec3 vp, float h){ vec3 a = dFdx(-vp), b = dFdy(-vp), r1 = cross(b, N), r2 = cross(N, a); float det = dot(a, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2); return normalize(abs(det) * N - g); }
`;
// Gives any lit material caustics and water haze. Keeps an existing onBeforeCompile. Exported for the creature builders.
export function underwater(mat, { key = 'uw', head = '', vert = '', color = '', normal = '', rough = '', glow = '', haze = 1, caustics = 1 } = {}) {
  const prev = mat.onBeforeCompile, prevKey = Object.prototype.hasOwnProperty.call(mat, 'customProgramCacheKey') ? mat.customProgramCacheKey() : prev.toString();
  mat.fog = false; mat.customProgramCacheKey = () => ['ocean', key, prevKey, head, vert, color, normal, rough, glow, haze, caustics].join('|');
  mat.onBeforeCompile = (s, r) => {
    prev.call(mat, s, r); Object.assign(s.uniforms, U);
    s.vertexShader = 'varying vec3 vOW; uniform float uT;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + vert).replace('#include <project_vertex>', `#include <project_vertex>
      { vec4 owp = vec4(transformed, 1.);
      #ifdef USE_INSTANCING
        owp = instanceMatrix * owp;
      #endif
      vOW = (modelMatrix * owp).xyz; }`);
    s.fragmentShader = 'varying vec3 vOW;\n' + WATER + head + '\n' + s.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + color)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + rough)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + normal)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n reflectedLight.directDiffuse *= mix(1., .30 + .74 * caustic(vOW), uCa * ${caustics.toFixed(2)});`)
      .replace('#include <opaque_fragment>', `${glow}\n#include <opaque_fragment>\n gl_FragColor.rgb = addHaze(gl_FragColor.rgb, vOW, ${haze.toFixed(3)});`);
  };
  return mat;
}
function depthMat(vert, key) { const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }); m.customProgramCacheKey = () => 'ocean-depth|' + key; m.onBeforeCompile = s => { s.uniforms.uT = U.uT; s.vertexShader = 'uniform float uT;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + vert); }; return m; }
const fx = o => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, ...o, uniforms: { ...U, ...(o.uniforms || {}) } });

// ---------- geometry helpers: indexed, vertex colours, `mv` = motion weight ----------
const col3 = c => { const k = new THREE.Color(c); return [k.r, k.g, k.b]; };
function geom(pos, nor, col, mv, idx) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor || new Float32Array(pos.length), 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('mv', new THREE.Float32BufferAttribute(mv, 1)); g.setIndex(idx); if (!nor) g.computeVertexNormals(); return g; }
function tube(pts, rad, seg, col, mv = () => 0) { // pts: Vector3[], rad(u), col(u, a) -> [r,g,b], mv(u)
  const n = pts.length - 1, P = [], N = [], K = [], Q = [], I = [], T = V3(), S = V3(0, 0, 1), B = V3(), v = V3();
  for (let i = 0; i <= n; i++) {
    T.subVectors(pts[Math.min(n, i + 1)], pts[Math.max(0, i - 1)]).normalize(); if (i === 0 && Math.abs(T.z) > 0.9) S.set(1, 0, 0);
    S.addScaledVector(T, -S.dot(T)).normalize(); B.crossVectors(T, S); const u = i / n, r = rad(u), dr = (rad(Math.min(1, u + 1 / n)) - rad(Math.max(0, u - 1 / n))) / Math.max(1e-4, pts[Math.min(n, i + 1)].distanceTo(pts[Math.max(0, i - 1)]));
    for (let j = 0; j <= seg; j++) { const a = j / seg * TAU; v.copy(S).multiplyScalar(Math.cos(a)).addScaledVector(B, Math.sin(a)); P.push(pts[i].x + v.x * r, pts[i].y + v.y * r, pts[i].z + v.z * r); v.addScaledVector(T, -dr).normalize(); N.push(v.x, v.y, v.z); K.push(...col(u, a)); Q.push(mv(u)); }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + seg + 1; I.push(a, a + 1, b, b, a + 1, b + 1); }
  return geom(P, N, K, Q, I);
}
function sheet(nu, nv, f, col, mv = () => 0) { const P = [], K = [], Q = [], I = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = i / nu, v = j / nv; P.push(...f(u, v)); K.push(...col(u, v)); Q.push(mv(u, v)); } for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + nu + 1; I.push(a, b, a + 1, b, b + 1, a + 1); } return geom(P, null, K, Q, I); }
function ball(x, y, z, r, c, sx = 1, sy = 1, sz = 1, mv = 0, seg = 14) { const g = new THREE.SphereGeometry(r, seg, Math.round(seg * .7)); g.deleteAttribute('uv'); g.scale(sx, sy, sz); g.translate(x, y, z); const n = g.attributes.position.count, k = col3(c), a = [], q = []; for (let i = 0; i < n; i++) { a.push(...k); q.push(mv); } g.setAttribute('color', new THREE.Float32BufferAttribute(a, 3)); g.setAttribute('mv', new THREE.Float32BufferAttribute(q, 1)); return g; }
const curve = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n));
const mix3 = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];

// ---------- creatures ----------
function crinoidGeo(open, seed) { // 1 unit tall sea lily: ringed stalk, cup, feathery arms
  const r = rng(seed), parts = [], stalk = col3('#d9c79a'), dark = col3('#8d6a3c'), arm = col3('#ffffff'), tip = col3('#ffd9b0');
  const top = V3(0.03, 0.66, 0), bend = u => V3(0.05 * Math.sin(u * 2.6) - 0.02 * u, 0.66 * u, 0.03 * Math.sin(u * 3.4 + 1));
  const s1 = bend(1); top.copy(s1);
  parts.push(tube(curve(66, bend), u => (0.0125 - 0.004 * u) * (1 + 0.24 * Math.pow(Math.abs(Math.sin(u * 33 * PI)), 3)), 7, u => mix3(dark, stalk, 0.35 + 0.65 * Math.abs(Math.sin(u * 33 * PI)))));
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; parts.push(tube(curve(5, u => V3(Math.cos(a) * 0.085 * u, 0.018 * (1 - u) - 0.012 * u, Math.sin(a) * 0.085 * u)), u => 0.011 * (1 - 0.7 * u), 5, () => dark)); }
  parts.push(tube([[0, .008], [.012, .013], [.03, .029], [.052, .038], [.066, .036]].map(([y]) => V3(top.x, top.y + y, top.z)), u => [.008, .015, .03, .038, .034][Math.round(u * 4)], 12, (u, a) => mix3(dark, stalk, 0.5 + 0.5 * Math.abs(Math.cos(a * 2.5)))));
  const n = 15, P = [], N = [], K = [], Q = [], I = [];
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU + r() * 0.2, R = (0.20 + 0.05 * r()) * open, L = 0.27 + 0.05 * r(), ca = Math.cos(a), sa = Math.sin(a), curl = 0.45 + 0.4 * r();
    const f = u => { const o = R * Math.pow(u, 0.72) * (1 - 0.22 * curl * u * u); return V3(top.x + ca * (0.03 + o), top.y + 0.055 + L * (u - 0.30 * open * curl * u * u * u), top.z + sa * (0.03 + o)); };
    const pts = curve(11, f); parts.push(tube(pts, u => 0.0068 * (1 - 0.65 * u), 4, u => mix3(arm, tip, u), u => 0.3 + u));
    for (let j = 1; j < 30; j++) { // pinnules: thin leaf-shaped quads on both sides
      const u = j / 30, p = f(u), q = f(Math.min(1, u + 0.02)).sub(p).normalize(), side = V3(-sa, 0, ca), l = 0.068 * Math.pow(Math.sin(PI * Math.min(1, u * 0.93 + 0.07)), 0.6);
      for (const s of [-1, 1]) { const d = side.clone().multiplyScalar(s).addScaledVector(q, 0.62).normalize(), e = p.clone().addScaledVector(d, l), w = q.clone().multiplyScalar(0.0036), nn = V3().crossVectors(d, q).multiplyScalar(-s).normalize(), b = P.length / 3; if (nn.y < 0) nn.negate();
        for (const v of [p.clone().sub(w), p.clone().add(w), e.clone().addScaledVector(w, .25), e.clone().addScaledVector(w, -.25)]) { P.push(v.x, v.y, v.z); N.push(nn.x, nn.y, nn.z); Q.push(0.3 + u); } K.push(...arm, ...arm, ...tip, ...tip); I.push(b, b + 1, b + 2, b, b + 2, b + 3); }
    }
  }
  parts.push(geom(P, N, K, Q, I)); return mergeGeometries(parts);
}
const SWAY = /* glsl */`{ float ph = instanceMatrix[3].x * .9 + instanceMatrix[3].z * .7, h = position.y; float b = h * h;
  transformed.x += b * (.085 * sin(uT * 1.15 + ph) + .05 + .02 * sin(uT * 2.3 + ph * 2.)); transformed.z += b * .06 * sin(uT * .9 + ph * 1.7);
  float c = max(mv, 0.) * .05 * sin(uT * 1.6 + ph * 3. - mv * 2.); transformed.xz += (position.xz - vec2(.03, 0.)) * c * 4.; transformed.y -= c * .35; }`;

function trilobiteGeo() { // length 1 along +x (head), low over the sand
  const NS = 12, base = col3('#6b3f22'), lite = col3('#c98d4e'), dark = col3('#23140d');
  const outline = v => v < 0.3 ? 0.345 * Math.pow(Math.max(0, 1 - Math.pow(1 - v / 0.3, 2.1)), 0.56) : v < 0.8 ? 0.315 - 0.115 * Math.pow((v - 0.3) / 0.5, 1.5) : 0.2 * Math.pow(Math.max(0, 1 - Math.pow((v - 0.8) / 0.2, 2.2)), 0.55);
  const segm = v => (v > 0.3 && v < 0.8 ? ((v - 0.3) / 0.5 * NS) % 1 : -1);
  const body = sheet(44, 124, (u, v) => {
    const s = (u - 0.5) * 2, w = outline(v), ax = 0.33 - 0.05 * v, sg = segm(v), a = Math.abs(s); let y = 0.115 * Math.pow(Math.max(0, 1 - Math.pow(a, 2.6)), 0.75) * (0.55 + 0.45 * Math.sin(PI * clamp(v * 0.9 + 0.09)));
    if (a < ax) y += 0.062 * Math.sqrt(1 - Math.pow(a / ax, 2)) * smooth(0, 0.07, v) * (1 - smooth(0.88, 0.99, v)) * (v < 0.3 ? 1.35 : 1);
    if (sg >= 0) y += 0.022 * (sg - 0.5) * (1 - a * 0.3); else if (v < 0.3) y -= 0.02 * smooth(0.25, 0.3, v); else y += 0.008 * Math.sin((v - 0.8) * 160) * (1 - smooth(0.9, 1, v));
    const back = sg >= 0 ? -0.035 * a * a : v < 0.3 ? -0.05 * a * a * smooth(.1, .3, v) : 0; return [0.5 - v + back, y + 0.015, s * w];
  }, (u, v) => { const a = Math.abs(u - 0.5) * 2, sg = segm(v); let k = 0.35 + 0.35 * n2(u * 14, v * 22) + (a > 0.9 ? 0.3 : 0); if (sg >= 0) k *= 0.25 + 0.95 * smooth(0, 0.35, sg); if (Math.abs(a - 0.31) < 0.05) k *= 0.45; return mix3(dark, k > 0.6 ? lite : base, clamp(k * 1.35)); });
  const parts = [body];
  for (const s of [-1, 1]) {
    parts.push(ball(0.33, 0.125, s * 0.165, 0.047, '#15100c', 1.15, 0.95, 0.75), ball(0.325, 0.105, s * 0.165, 0.06, '#a8703a', 1.15, 0.7, 0.9));
    parts.push(tube(curve(10, u => V3(0.22 - 0.42 * u, 0.045 - 0.02 * u, s * (0.33 + 0.045 * Math.sin(u * 2.6)))), u => 0.019 * (1 - 0.85 * u), 6, () => base));
    parts.push(tube(curve(12, u => V3(0.47 + 0.34 * u, 0.05 + 0.13 * Math.sin(u * 1.9), s * (0.06 + 0.2 * u * u + 0.05 * u))), u => 0.0085 * (1 - 0.6 * u), 5, () => lite, u => 3 + u));
    for (let i = 0; i < 10; i++) { const x = 0.2 - i * 0.058, l = 0.30 - 0.011 * i; parts.push(tube(curve(4, u => V3(x, 0.05 + 0.025 * Math.sin(u * PI) - 0.055 * u, s * (0.12 + l * u))), u => 0.012 * (1 - 0.6 * u), 5, () => lite, u => 1 + u * 0.98)); }
  }
  return mergeGeometries(parts);
}
const CRAWL = /* glsl */`if (mv > 2.5) { float q = mv - 3.; transformed.z += q * .07 * sin(uT * 3.1 + instanceMatrix[3].x); transformed.y += q * .05 * sin(uT * 4.3); }
  else if (mv > .5) { float q = mv - 1., a = uT * 9. + position.x * 34.; transformed.x += q * .035 * sin(a); transformed.y += q * .02 * max(cos(a), 0.); }`;

function orthoconeGeo() { // length 1: shell apex at x = -0.78, aperture at 0, arms towards +x
  const cream = col3('#f3e3c0'), rust = col3('#a8431d'), dk = col3('#4a1d12'), flesh = col3('#e08a66'), pale = col3('#ffd2ae');
  const R = u => 0.004 + 0.094 * Math.pow(u, 0.93), parts = [];
  parts.push(tube(curve(150, u => V3(-0.78 + 0.78 * u, 0, 0)), u => R(u) * (1 + 0.016 * Math.sin(u * 190) + (u > 0.985 ? 0.05 : 0)), 34, (u, a) => {
    const top = 0.5 + 0.5 * Math.sin(a + PI), z = Math.abs(((a / TAU * 7) % 1) - 0.5) * 2, w = (u * 15 + z * 0.62) % 1, band = smooth(0.40, 0.50, w) * (1 - smooth(0.90, 1.0, w)); // chevron bands, stronger on the back
    return mix3(mix3(cream, [.95, .90, .80], n2(u * 30, a * 3)), mix3(rust, dk, u * 0.4), band * (0.35 + 0.65 * smooth(0.15, 0.6, top)) * smooth(0.0, 0.08, u)); }));
  parts.push(ball(0.028, 0, 0, 0.083, '#d97b58', 1.0, 0.94, 0.94, 0, 22), ball(0.012, 0.045, 0, 0.066, '#a34b2e', 1.35, 0.7, 0.95, 0, 18)); // head and hood
  for (const s of [-1, 1]) parts.push(ball(0.045, 0.012, s * 0.071, 0.027, '#ffe6b0', 1, 1, 0.6), ball(0.046, 0.012, s * 0.079, 0.02, '#0c0a10', 1, 1, 0.62), ball(0.052, 0.02, s * 0.0905, 0.0052, '#ffffff', 1, 1, 0.5));
  parts.push(tube(curve(6, u => V3(0.02 + 0.075 * u, -0.066 - 0.018 * u, 0)), u => 0.024 - 0.006 * u, 9, () => flesh));
  for (let i = 0; i < 12; i++) { const a = i / 12 * TAU + 0.2, l = 0.24 + 0.07 * h2(i, 4), sp = 0.5 + 0.5 * h2(i, 9); parts.push(tube(curve(14, u => V3(0.085 + l * u, Math.sin(a) * (0.042 + 0.10 * sp * Math.sin(u * 2.4)) - 0.045 * u * u, Math.cos(a) * (0.042 + 0.10 * sp * Math.sin(u * 2.4)))), u => 0.0135 * (1 - 0.82 * u) + 0.0012, 6, u => mix3(flesh, pale, u), u => u)); }
  return mergeGeometries(parts);
}
const TENT = 'if (mv > 0.) { float a = uT * 2.1 - mv * 4.2 + atan(position.y, position.z) * 2. + instanceMatrix[3].x; transformed.y += mv * mv * .034 * sin(a); transformed.z += mv * mv * .034 * cos(a * .83); }';

function hornCoralGeo(seed) { // cluster of solitary horn corals with open polyps
  const r = rng(seed), parts = [], skin = col3('#8c6a4c'), lite = col3('#d8bd8e'), n = 7;
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU + r(), d = i ? 0.2 + 0.18 * r() : 0, L = 0.5 + 0.45 * r(), R = 0.12 + 0.06 * r(), ox = Math.cos(a) * d, oz = Math.sin(a) * d, lx = Math.cos(a) * (0.25 + 0.3 * r()), lz = Math.sin(a) * (0.25 + 0.3 * r());
    const f = u => V3(ox + lx * u * u, L * u - 0.04, oz + lz * u * u); parts.push(tube(curve(20, f), u => R * (0.22 + 0.78 * Math.pow(u, 0.8)) * (1 + 0.045 * Math.sin(u * 40)), 22, (u, b) => mix3(skin, lite, 0.25 + 0.6 * Math.pow(Math.abs(Math.cos(b * 11)), 0.6) * (0.4 + 0.6 * u))));
    const c = f(1), t = f(1).sub(f(0.9)).normalize(), sx = V3(0, 0, 1).cross(t).normalize(), sz = V3().crossVectors(t, sx), mouth = col3('#6a2f3a'), pol = [col3('#ff9a6a'), col3('#ffc27a'), col3('#e97f8c')][i % 3];
    parts.push(sheet(18, 4, (u, v) => { const b = u * TAU, q = R * 0.96 * v; return c.clone().addScaledVector(sx, Math.cos(b) * q).addScaledVector(sz, Math.sin(b) * q).addScaledVector(t, -0.09 * (1 - v * v)).toArray(); }, (u, v) => mix3(mouth, pol, v)));
    for (let k = 0; k < 16; k++) { const b = k / 16 * TAU, o = sx.clone().multiplyScalar(Math.cos(b)).addScaledVector(sz, Math.sin(b)), l = R * (0.75 + 0.35 * r()); parts.push(tube(curve(4, u => c.clone().addScaledVector(o, R * 0.8 + l * 0.75 * u).addScaledVector(t, l * (u - 0.55 * u * u))), u => 0.017 * (1 - 0.55 * u), 5, u => mix3(pol, [1, .93, .82], u * u), u => u)); }
  }
  return mergeGeometries(parts);
}
function bryozoanGeo(seed) { // twiggy branching colony
  const r = rng(seed), parts = [], a0 = col3('#8a7aa8'), a1 = col3('#efe2ff');
  const grow = (p, d, l, w, k) => { const e = p.clone().addScaledVector(d, l), m = p.clone().lerp(e, 0.5).add(V3((r() - .5) * l * .2, 0, (r() - .5) * l * .2)), h = u => clamp((p.y + (e.y - p.y) * u) * 1.1); parts.push(tube([p, m, e], u => w * (1 - 0.22 * u), 6, u => mix3(a0, a1, h(u)), u => h(u) * 0.4)); if (k <= 0) { parts.push(ball(e.x, e.y, e.z, w * 0.8, '#fff2ff', 1, 1, 1, 0.4, 6)); return; } const n = r() < 0.35 ? 3 : 2, tw = r() * TAU; for (let i = 0; i < n; i++) { const b = tw + i / n * TAU, q = d.clone().add(V3(Math.cos(b) * 0.55, 0.12, Math.sin(b) * 0.55)).normalize(); grow(e, q, l * (0.72 + 0.15 * r()), w * 0.78, k - 1); } };
  for (let i = 0; i < 5; i++) { const b = i / 5 * TAU; grow(V3(Math.cos(b) * 0.06, -0.03, Math.sin(b) * 0.06), V3(Math.cos(b) * 0.42, 1, Math.sin(b) * 0.42).normalize(), 0.25, 0.042, 3); }
  return mergeGeometries(parts);
}
const SOFT = 'if (mv > 0.) { float a = uT * 1.7 + position.x * 3. + position.z * 4. + instanceMatrix[3].z; transformed.x += mv * .022 * sin(a); transformed.z += mv * .018 * cos(a * .8); }';
function brachiopodGeo() { // ribbed two-valved lamp shell, hinge at -x
  const a = col3('#7c5a48'), b = col3('#f0dcc0'), one = s => sheet(26, 12, (u, v) => { const th = (u - 0.5) * PI * 1.06, rr = 0.5 * v * (1 - 0.12 * Math.cos(th * 2)), rib = 1 + 0.05 * v * Math.cos(th * 22); return [-0.3 + rr * Math.cos(th) * 1.25 * rib, s * (0.26 * Math.pow(Math.sin(PI * clamp(0.10 + 0.9 * v)), 0.8) * (1 - 0.25 * Math.abs(Math.sin(th))) + 0.012 * v * Math.cos(th * 22)) + 0.14, rr * Math.sin(th) * 1.25 * rib]; }, (u, v) => mix3(a, b, clamp(0.35 + 0.35 * Math.cos((u - 0.5) * PI * 1.06 * 22) + 0.4 * (Math.sin(v * 16) > 0.2 ? 0.3 : -0.4) + 0.2 * v)));
  return mergeGeometries([one(1), one(-0.7)]);
}
function rockGeo(seed, dome) {
  const g0 = new THREE.IcosahedronGeometry(1, 12); g0.deleteAttribute('uv'); g0.deleteAttribute('normal'); const g = mergeVertices(g0, 1e-4), p = g.attributes.position, q = V3(), K = [], Q = [], s = seed * 7.3, a = col3('#3d3a34'), b = col3('#9b8c70'), r = rng(seed), cuts = Array.from({ length: 8 }, () => { const t = r() * TAU, z = r() * 2 - 1, w = Math.sqrt(1 - z * z); return [V3(w * Math.cos(t), z, w * Math.sin(t)), 0.6 + r() * 0.25]; });
  for (let i = 0; i < p.count; i++) { q.fromBufferAttribute(p, i); const n = fb2(q.x * 2.1 + s + q.y, q.z * 2.1 + q.y * 1.6 + s, 5) - 0.45;
    if (dome) q.multiplyScalar(1 + 0.06 * n + 0.028 * Math.sin(q.y * 34 + n * 8)); else { for (const [c, d] of cuts) { const k = q.dot(c) - d; if (k > 0) q.addScaledVector(c, -k * 0.8); } q.multiplyScalar(1 + 0.5 * n); }
    p.setXYZ(i, q.x, q.y * (dome ? 0.62 : 0.72), q.z); K.push(...mix3(a, b, clamp(0.4 + n * 1.6 + q.y * 0.25))); Q.push(0); }
  g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3)); g.setAttribute('mv', new THREE.Float32BufferAttribute(Q, 1)); g.computeVertexNormals(); return g;
}

// ---------- seabed ----------
function seabed() {
  const NX = 170, NZ = 210, P = [], I = [], wx = u => { const s = u * 2 - 1; return Math.sign(s) * (9 * Math.abs(s) + 52 * Math.pow(Math.abs(s), 3)); }, wz = v => { const s = v * 1.3 - 0.3; return s < 0 ? -s * 60 : -(16 * s + 78 * s * s * s); };
  for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) { const x = wx(i / NX), z = wz(j / NZ); P.push(x, groundY(x, z), z); }
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + NX + 1; I.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals();
  const mat = underwater(new THREE.MeshLambertMaterial({ color: 0xffffff }), { key: 'floor', head: 'vec2 gG; float gLv;',
    color: /* glsl */`
      vec3 wp = vOW; float gd = length(wp - cameraPosition), nr = smoothstep(34., 12., gd);
      vec4 n1 = texture2D(uN, wp.xz * .055), n2 = texture2D(uN, wp.zx * .43), n3 = texture2D(uN, wp.xz * 1.9);
      float w = dot(wp.xz, vec2(.42, .91)) * 6.2 + (n1.r - .47) * 22. + (n2.g - .47) * 2.6, rip = sin(w), patchy = smoothstep(.36, .60, n1.g + .25 * (n2.r - .47));
      float crest = rip * .5 + .5, calm = smoothstep(.30, .55, tf(wp.xz * .35 + 9.));
      vec3 sand = mix(vec3(.44,.35,.235), vec3(.70,.60,.43), .25 + .55 * n2.r + .3 * crest * calm * nr);
      sand = mix(sand, vec3(.20,.185,.125), patchy * .62) * (.76 + .5 * n3.g);
      sand = mix(sand, vec3(.88,.80,.66), smoothstep(.665, .70, n3.r) * .75 * nr);                          // shell hash
      sand *= mix(1., .50, smoothstep(.70, .75, n3.g) * nr); diffuseColor.rgb = sand;
      float slope = cos(w) * calm * .30 * nr; gG = vec2(.42, .91) * slope + n2.ab * .030 + n3.ba * .020 * nr;
      gLv = 0.; if (uLava.x + uLava.y > .001) { vec2 q = wp.xz * .24 + (n2.rg - .47) * .35 + uLava.y * 0.; float a = abs(tf(q * 1.9 + 3.) - .47) * 9., b = abs(tg(q * 2.3 + vec2(7., 1.)) - .47) * 9.;
        gLv = uLava.x * (exp(-a * a * 22.) * 1.6 + exp(-a * 3.2) * .32) + uLava.y * (exp(-b * b * 14.) * 1.9 + exp(-b * 2.6) * .36); gLv *= smoothstep(.32, .56, tf(wp.xz * .22 + 5.)) * (.65 + .5 * tg(wp.xz * 1.7 - uT * .6)); }`,
    normal: 'normal = normalize(normal - (viewMatrix * vec4(gG.x, 0., gG.y, 0.)).xyz);',
    glow: `outgoingLight += mix(vec3(2.6,.48,.05), vec3(2.8,.30,.10), uLava.y) * gLv;
      if (uRing.y > .001) { float r = length(vOW.xz - uHit.xz) - uRing.x; outgoingLight += vec3(1.,.50,.17) * uRing.y * .55 * (exp(-r * r * .06) + .35 * exp(-max(-r, 0.) * .10) * step(r, 0.)) * diffuseColor.rgb; }` });
  const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.frustumCulled = false; return m;
}

// ---------- surface seen from below, dome ----------
function surface() {
  const g = new THREE.PlaneGeometry(260, 260, 1, 1); g.rotateX(PI / 2);
  const m = new THREE.Mesh(g, fx({ transparent: false, depthWrite: true, side: THREE.DoubleSide, vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: WATER + /* glsl */`varying vec3 vW; void main(){ vec3 v = vW - cameraPosition; float l = length(v); v /= l;
      vec2 p = vW.xz; vec4 a = texture2D(uN, p * .021 + vec2(uT * .012, uT * .018)), b = texture2D(uN, p.yx * .058 - vec2(uT * .030, uT * .016)), c = texture2D(uN, p * .17 + vec2(-uT * .05, uT * .06));
      vec2 g = a.ba * .30 + b.ab * .26 + c.ba * .10; float r = length(p - uHit.xz), dr = r - uRing.x; vec2 od = (p - uHit.xz) / max(r, .1); g += od * uRing.y * 1.6 * exp(-dr * dr * .09) * sin(dr * 1.3);
      vec3 n = normalize(vec3(g.x, 1., g.y)); float c0 = dot(v, n);                                       // how close to straight up we see through this facet
      float win = smoothstep(.12, .72, c0 + .10 * (c.r - .47)), sp = smoothstep(.42, .86, c0);
      vec3 base = waterCol(v); vec3 col = base * .55 + uSurf * (win * .50 + sp * .9);
      vec2 sd = p - vec2(-12., -34.); col += uSurf * exp(-dot(sd, sd) * .0032) * (.18 + 1.5 * win);
      if (uBl.x > .001) { float n1 = tf(p * .30 + uT * .7), q = r * (1. - .34 * (n1 - .47)); col += uBl * (1.5 * exp(-q * q * .0055) + .55 * exp(-q * .060)) * (.55 + .8 * win); col += uBl * uRing.y * .55 * exp(-dr * dr * .05); }
      float f = 1. - exp(-pow(l * uFog * .62, 1.6)); gl_FragColor = vec4(mix(col, base, f), 1.); }` }));
  m.position.y = SURF; m.frustumCulled = false; return m;
}
function dome() { const m = new THREE.Mesh(new THREE.SphereGeometry(150, 24, 16), fx({ transparent: false, side: THREE.BackSide, vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position = p; }', fragmentShader: WATER + 'varying vec3 vD; void main(){ gl_FragColor = vec4(waterCol(normalize(vD)), 1.); }' })); m.frustumCulled = false; m.renderOrder = 5; return m; }

// ---------- light shafts ----------
function shafts() {
  const r = rng(12), n = 34, A = [], S = [], g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(2, 1, 1, 10); g.index = q.index; g.setAttribute('position', q.attributes.position);
  for (let i = 0; i < n; i++) { const z = 3 - 30 * Math.pow((i + r()) / n, 1.1), sp = 7 + -z * 0.42; A.push((r() * 2 - 1) * sp + 1.5, FLOOR - 1, z); S.push(0.45 + 1.7 * Math.pow(r(), 1.6), r(), 0.45 + 0.75 * r()); }
  g.setAttribute('aP', new THREE.InstancedBufferAttribute(new Float32Array(A), 3)); g.setAttribute('aS', new THREE.InstancedBufferAttribute(new Float32Array(S), 3)); g.instanceCount = n;
  const m = new THREE.Mesh(g, fx({ blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uSrc: { value: RAY_SRC } },
    vertexShader: /* glsl */`attribute vec3 aP, aS; uniform vec3 uSrc; uniform float uT; varying vec2 vU; varying vec3 vS, vW;
      void main(){ float v = position.y + .5; vec3 b = aP; b.x += .7 * sin(uT * .21 + aS.y * 40.); vec3 ax = uSrc - b, top = b + ax * ((15. - b.y) / ax.y), p = mix(b, top, v);
        vec3 sd = normalize(cross(ax, p - cameraPosition)); p += sd * position.x * aS.x * mix(1.25, .42, v); vU = vec2(position.x, v); vS = aS; vW = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
    fragmentShader: WATER + /* glsl */`varying vec2 vU; varying vec3 vS, vW; void main(){ float l = length(vW - cameraPosition), e = 1. - vU.x * vU.x;
      float a = texture2D(uC, vec2(vU.x * vS.x * .045 + vS.y * 7., vS.y * 3.1 + uT * .004), 2.6).r, b = texture2D(uC, vec2(vU.x * vS.x * .15 + vS.y * 5., vS.y * 9.7 - uT * .006), 1.5).r;
      float s = smoothstep(.20, .52, a) * (.45 + 1.5 * b * b * 4.), v = vU.y, fall = smoothstep(.02, .42, v) * (.30 + .70 * v * v);
      gl_FragColor = vec4(uRay * e * e * s * fall * vS.z * .50 * smoothstep(3., 9., l) * exp(-pow(l * uFog * .62, 1.5)), 1.); }` }));
  m.frustumCulled = false; m.renderOrder = 20; return m;
}

// ---------- particles in a box around the focus ----------
function motes({ n, box, vel, size, col, seed, additive = true, wob = .3, tw = 0 }, focus) {
  const r = rng(seed), g = new THREE.BufferGeometry(), P = new Float32Array(n * 3), S = new Float32Array(n * 2); for (let i = 0; i < n; i++) { P.set([r(), r(), r()], i * 3); S.set([0.35 + Math.pow(r(), 3) * 1.5, r()], i * 2); }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('s', new THREE.BufferAttribute(S, 2)); const w = { value: 1 }, c = { value: new THREE.Vector3(...col) };
  const m = new THREE.Points(g, fx({ blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: { uW: w, uCol: c, uF: { value: focus }, uBox: { value: V3(...box) }, uVel: { value: V3(...vel) } },
    vertexShader: /* glsl */`attribute vec2 s; uniform vec3 uF, uBox, uVel; uniform float uT, uPx, uFog; varying float vA, vB; void main(){ vec3 q = fract(position + uVel * uT / uBox * (.6 + .8 * s.y)) - .5; vec3 p = q * uBox + vec3(uF.x, 3., uF.z - 3.);
        p += ${wob.toFixed(2)} * vec3(sin(uT * .8 + s.y * 50.), .6 * sin(uT * 1.1 + s.y * 90.), cos(uT * .7 + s.y * 70.)); vec4 m = viewMatrix * vec4(p, 1.); float l = -m.z, z = ${size.toFixed(1)} * s.x * uPx / l, zc = clamp(z, 1.6 * uPx, 46. * uPx);
        vec3 e = smoothstep(.5, .40, abs(q)); vB = smoothstep(12., 40., zc / uPx); vA = e.x * e.y * e.z * min(1., z / zc * z / zc) * exp(-pow(l * uFog * .8, 1.5)) * smoothstep(1.5, 4., l) * mix(1., .16, vB) * (1. + ${tw.toFixed(1)} * sin(uT * 9. + s.y * 80.)); gl_PointSize = zc; gl_Position = projectionMatrix * m; }`,
    fragmentShader: `uniform vec3 uCol; uniform float uW; varying float vA, vB; void main(){ float r = length(gl_PointCoord - .5) * 2., a = mix(smoothstep(1., .1, r), smoothstep(1., .82, r) * (.7 + .3 * r), vB) * vA * uW; gl_FragColor = ${additive ? 'vec4(uCol * a, 1.)' : 'vec4(uCol, clamp(a, 0., 1.))'}; }` }));
  m.frustumCulled = false; m.renderOrder = 22; return { mesh: m, set(k, cc) { w.value = k; m.visible = k > 0.002; if (cc) c.value.set(...cc); } };
}

export function makeOcean({ envMap }) {
  const scene = new THREE.Scene(), focus = V3(0, 0, 0), camera = new THREE.PerspectiveCamera(32, W / H, 0.1, 400);
  camera.position.set(0, 1.0, 17); camera.lookAt(0, 0, 0); scene.fog = new THREE.FogExp2(0x000000, 0.02);
  const caus = causticTexture(); U.uN.value = U.uN.value || noiseTexture(); U.uC.value = caus.tex; U.uPx.value = window.SCALE || 1;
  const setA = new THREE.Group(), setB = new THREE.Group(); scene.add(setA, setB, seabed(), surface(), dome(), shafts()); // A: Ordovician, B: extinctions

  // ---------- materials ----------
  const env = [], std = (key, o, vert, extra = {}) => { const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, envMap, envMapIntensity: 0.1, ...o }); env.push([m, o.env || 0.12]); delete m.env; const u = underwater(m, { key, vert: vert ? vert : '', ...extra }); if (vert) u.userData.depth = depthMat('' + vert, key); return u; };
  const MV = 'attribute float mv;\n', withMv = m => { const f = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { f(s, r); s.vertexShader = MV + s.vertexShader; }; if (m.userData.depth) { const d = m.userData.depth, q = d.onBeforeCompile; d.onBeforeCompile = s => { q(s); s.vertexShader = MV + s.vertexShader; }; } return m; };
  const wrapGlow = 'outgoingLight += diffuseColor.rgb * reflectedLight.indirectDiffuse * .35;';
  const mk = (key, o, vert, extra) => { const e = o.env; const q = { ...o }; delete q.env; const m = std(key, q, vert, extra); env[env.length - 1][1] = e || 0.12; return withMv(m); };
  const mCrin = mk('crinoid', { side: THREE.DoubleSide, roughness: 0.62 }, SWAY, { glow: wrapGlow });
  const mTri = mk('trilobite', { roughness: 0.34, env: 0.4 }, CRAWL), mOrt = mk('orthocone', { roughness: 0.32, env: 0.4 }, TENT);
  const mCor = mk('coral', { side: THREE.DoubleSide, roughness: 0.6 }, SOFT, { glow: wrapGlow }), mShell = mk('shell', { side: THREE.DoubleSide, roughness: 0.42, env: 0.3 }, '');
  const mRock = mk('rock', { roughness: 0.92, env: 0.03 }, '', { head: BUMP + 'float gR;', color: `gR = .5 * (tf(vOW.xy * 5.) + tg(vOW.zy * 5.)); float gA = tg(vOW.xz * 1.6 + vOW.y); diffuseColor.rgb *= .45 + 1.2 * gR; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.34,.16,.19) * (.5 + gR), smoothstep(.50,.62,gA) * .75); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.42,.40,.20) * (.4 + gR), smoothstep(.40,.30,gA) * .7);`, normal: 'normal = bumpN(normal, vViewPosition, gR * .11);' });

  const o3 = new THREE.Object3D(), tint = new THREE.Color();
  function inst(parent, geo, mat, list, shadow = true) { const m = new THREE.InstancedMesh(geo, mat, list.length); list.forEach((q, i) => { place(m, i, q); m.setColorAt(i, tint.set(q.c || '#ffffff')); }); m.castShadow = shadow; m.receiveShadow = true; m.frustumCulled = false; if (mat.userData.depth) m.customDepthMaterial = mat.userData.depth; parent.add(m); return m; }
  function place(m, i, q) { o3.position.set(q.x, q.y ?? groundY(q.x, q.z) + (q.dy || 0), q.z); o3.rotation.set(q.rx || 0, q.ry || 0, q.rz || 0, 'YXZ'); const s = q.s || 1; o3.scale.set(s * (q.sx || 1), s * (q.sy || 1), s * (q.sz || 1)); o3.updateMatrix(); m.setMatrixAt(i, o3.matrix); }

  // ---------- planting: polar spots behind and beside the origin; `az` is measured from straight back ----------
  const at = (az, r) => ({ x: Math.sin(az * PI / 180) * r, z: -Math.cos(az * PI / 180) * r });
  const cg = [crinoidGeo(1.0, 5), crinoidGeo(0.62, 8)], cc = ['#ff9a6b', '#ffcf73', '#f5788a', '#ffb08a', '#e8a0d0', '#fff0c8'];
  const hg = [hornCoralGeo(3), hornCoralGeo(14)], bg = bryozoanGeo(6), sg = brachiopodGeo(), rg = [rockGeo(3, false), rockGeo(9, false), rockGeo(5, true)];
  { // Ordovician
    const r = rng(101), cr = [[], []], rk = [[], [], []], co = [[], []], br = [], sh = [];
    // hand-placed groves that frame the default view, then a scatter all round
    for (const [x, z, s, v, c] of [[-3.3, -5.2, 3.7, 0, 0], [-4.3, -6.6, 4.5, 0, 1], [-2.7, -7.6, 2.9, 1, 2], [-5.4, -4.9, 3.2, 0, 3], [3.7, -7.4, 4.1, 0, 2], [4.9, -8.6, 4.9, 0, 0], [3.1, -9.6, 3.0, 1, 5], [5.7, -6.4, 3.6, 0, 4], [-6.4, -11.5, 5.2, 0, 5], [6.6, -13, 5.4, 0, 1], [-4.6, -14.5, 4.2, 0, 0], [2.6, 5.2, 1.7, 1, 1], [-2.9, 4.6, 1.8, 1, 0]]) cr[v].push({ x, z, s, sx: .92, sz: .92, ry: r() * TAU, c: cc[c] });
    for (let i = 0; i < 24; i++) { const p = at((r() * 2 - 1) * 58, 10 + 20 * r()); if (Math.abs(p.x) < 2.6 && p.z > -19) p.x += p.x < 0 ? -3.5 : 3.5; cr[r() < .7 ? 0 : 1].push({ ...p, s: 2.6 + 2.6 * r(), ry: r() * TAU, c: cc[(r() * 6) | 0] }); }
    for (const [x, z, s, k] of [[-3.9, -5.9, 1.25, 0], [4.4, -7.7, 1.5, 1], [-5.2, -7.8, 1.7, 2], [5.6, -9.4, 1.9, 2], [-2.3, -13.6, 1.0, 1], [3.6, -15.5, 1.5, 0], [2.6, 2.6, .5, 1], [-3.1, 1.6, .62, 0]]) rk[k].push({ x, z, s, sy: .8, ry: r() * TAU, dy: -s * .12 });
    for (let i = 0; i < 40; i++) { const p = at((r() * 2 - 1) * 75, 9 + 28 * Math.sqrt(r())); if (Math.abs(p.x) < 2.4) p.x *= 2.6; rk[(r() * 3) | 0].push({ ...p, s: .4 + 1.9 * Math.pow(r(), 2), ry: r() * TAU, dy: -.1 }); }
    for (const [x, z, s] of [[-3.0, -4.6, .95], [3.4, -6.3, 1.0], [-4.7, -5.6, 1.2], [2.1, 1.0, .62], [-1.9, 2.5, .6], [5.0, -7.4, 1.25], [-2.2, -9.9, .8], [1.5, 3.9, .5]]) co[(r() * 2) | 0].push({ x, z, s, ry: r() * TAU });
    for (let i = 0; i < 22; i++) { const p = at((r() * 2 - 1) * 70, 8 + 16 * r()); if (Math.abs(p.x) < 2.2) p.x *= 2.8; co[(r() * 2) | 0].push({ ...p, s: .6 + .8 * r(), ry: r() * TAU }); }
    for (const [x, z, s] of [[-2.5, -4.2, .9], [2.8, -5.0, 1.0], [-3.5, 0.4, .75], [3.1, -.2, .8], [-1.3, 3.8, .55], [4.1, -5.9, 1.2], [-5.6, -6.2, 1.4]]) br.push({ x, z, s, ry: r() * TAU, c: ['#ffd9f0', '#ffe9c4', '#cfe0ff'][(r() * 3) | 0] });
    for (let i = 0; i < 20; i++) { const p = at((r() * 2 - 1) * 70, 7 + 15 * r()); if (Math.abs(p.x) < 2) p.x *= 2.6; br.push({ ...p, s: .7 + .9 * r(), ry: r() * TAU, c: ['#ffd9f0', '#ffe9c4', '#cfe0ff'][(r() * 3) | 0] }); }
    for (let k = 0; k < 16; k++) { const p = k < 8 ? { x: [-1.7, 1.9, -2.6, 2.4, .6, -.7, 3.2, -3.4][k], z: [.2, -1.6, -2.4, 2.0, 2.9, -3.1, -3.7, 3.2][k] } : at((r() * 2 - 1) * 60, 6 + 12 * r()); for (let i = 0; i < 7; i++) sh.push({ x: p.x + (r() - .5) * 1.1, z: p.z + (r() - .5) * 1.0, s: .16 + .17 * r(), ry: r() * TAU, rx: (r() - .5) * .9, rz: (r() - .3) * .8, c: ['#ffffff', '#ffc9a8', '#ffe2b0', '#d8b8a8'][(r() * 4) | 0] }); }
    cr.forEach((l, i) => inst(setA, cg[i], mCrin, l)); rk.forEach((l, i) => inst(setA, rg[i], mRock, l)); co.forEach((l, i) => inst(setA, hg[i], mCor, l)); inst(setA, bg, mCor, br); inst(setA, sg, mShell, sh);
  }
  { // later seas: a few sea lilies, corals and shells between bare rocks
    const r = rng(202), cr = [], rk = [[], [], []], co = [], sh = [];
    for (const [x, z, s, c] of [[-4.0, -7.0, 3.4, 5], [-4.9, -8.2, 4.2, 3], [5.2, -10.2, 4.4, 5], [4.2, -11.6, 3.3, 1], [-8, -17, 4.6, 3], [9, -18, 5, 5]]) cr.push({ x, z, s, ry: r() * TAU, c: cc[c] });
    for (const [x, z, s, k] of [[-4.6, -7.4, 1.6, 0], [4.9, -9.3, 2.0, 1], [3.2, -5.6, .7, 2], [-3.0, -4.0, .55, 1], [-6.8, -13, 2.6, 1], [8, -16, 3.0, 0], [2.7, 3.0, .5, 0]]) rk[k].push({ x, z, s, sy: .85, ry: r() * TAU, dy: -s * .12 });
    for (let i = 0; i < 34; i++) { const p = at((r() * 2 - 1) * 75, 10 + 28 * Math.sqrt(r())); if (Math.abs(p.x) < 2.6) p.x *= 2.6; rk[(r() * 3) | 0].push({ ...p, s: .5 + 2.3 * Math.pow(r(), 2), ry: r() * TAU, dy: -.1 }); }
    for (const [x, z, s] of [[-3.4, -5.6, .9], [3.9, -7.0, 1.0], [-2.3, 1.8, .55]]) co.push({ x, z, s, ry: r() * TAU });
    for (let k = 0; k < 9; k++) { const p = at((r() * 2 - 1) * 170, 1.5 + 7 * r()); for (let i = 0; i < 5; i++) sh.push({ x: p.x + (r() - .5), z: p.z + (r() - .5), s: .15 + .16 * r(), ry: r() * TAU, rx: (r() - .5) * .9, rz: (r() - .3) * .8 }); }
    inst(setB, cg[0], mCrin, cr); rk.forEach((l, i) => inst(setB, rg[i], mRock, l)); inst(setB, hg[0], mCor, co); inst(setB, sg, mShell, sh);
  }
  // trilobites: [x, z at t = 6, heading, speed, size]
  const TRI = [[-1.2, 2.6, .35, .20, .95], [1.5, 1.2, 2.75, .16, .78], [.2, -1.6, -.3, .22, .70], [2.6, -3.4, 3.5, .15, .82], [-2.7, -2.2, .1, .17, .86], [-.4, 4.4, 1.0, .14, .62], [-3.6, -10.4, -.2, .2, .9], [1.9, -12, 2.9, .18, .9]];
  const tri = inst(setA, trilobiteGeo(), mTri, TRI.map(([x, z, h, v, s], i) => ({ x, z, s, ry: h, c: ['#ffffff', '#ffd9b0', '#d8e0c0', '#ffc090'][i % 4] })));
  // orthocones: [x, y, z at t = 6, heading, speed, length]
  const ORT = [[-3.6, 1.55, -9.5, .16, .22, 4.6], [3.7, -1.0, -8.2, 2.86, .17, 3.1], [6.2, 2.2, -19, 3.35, .25, 6.6], [-6.5, -.4, -17, -.12, .2, 4.2], [-1.4, .7, -27, .3, .22, 5.2], [11, 1.2, -13, 2.7, .2, 4.5], [-11, 2.0, -12, .35, .2, 4.8]];
  const ort = inst(setA, orthoconeGeo(), mOrt, ORT.map(([x, y, z, h, v, s], i) => ({ x, y, z, s, c: ['#ffffff', '#fff0d8', '#e8f0ff'][i % 3] })));

  // ---------- extinction set pieces ----------
  const slab = v => { const g = new THREE.CylinderGeometry(1, .93, 1, 9, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), k = .72 + .5 * n2(a * 1.6 + 9 + v * 5, v * 3); if (Math.hypot(p.getX(i), p.getZ(i)) > .1) { p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } } const f = g.toNonIndexed(); f.computeVertexNormals(); return f; };
  const mIce = underwater(new THREE.MeshLambertMaterial({ color: '#d8f0ff' }), { key: 'ice', haze: .62, caustics: .3, color: 'float ic = tf(vOW.xz * .9 + vOW.y) * .6 + tg(vOW.zx * 2.7 + vOW.y * 2.) * .5; diffuseColor.rgb *= .5 + ic;', glow: 'outgoingLight += vec3(.16,.30,.38) * (.4 + 1.2 * ic);' });
  const ir = rng(31), ICE = [], NI = 46; for (let i = 0; i < NI; i++) { const keel = i % 6 === 5, z = -6 - 46 * Math.pow(ir(), .85), x = (ir() * 2 - 1) * (4 + -z * .5); ICE.push(i < 36 ? { x, z, y: SURF - .3, s: 1.5 + 3.6 * ir(), h: keel ? 3 + 3 * ir() : .5 + .5 * ir(), ry: ir() * TAU, d: ir() } : { x: (ir() < .5 ? -1 : 1) * (2.6 + 3.5 * ir()), z: -4 - 9 * ir(), y: 1.5 + 5 * ir(), s: .10 + .22 * ir(), h: .25 + .3 * ir(), ry: ir() * TAU, d: ir(), free: true }); }
  const ice = new THREE.InstancedMesh(slab(1), mIce, NI); ice.frustumCulled = false; scene.add(ice);

  // smoke plumes with a fiery root, two different sets for the two eruptions
  const pr = rng(77), PL = Array.from({ length: 11 }, (_, i) => [[-5.4, -15], [6.6, -21], [-9, -27], [2.2, -34], [11, -30], [4.6, -13.5], [-6.4, -19], [-2.4, -30], [8.6, -25], [-12, -24], [14, -21]][i].concat(i < 5 ? 0 : 1, 1.4 + 1.3 * pr(), pr()));
  const pg = new THREE.InstancedBufferGeometry(), pq = new THREE.PlaneGeometry(2, 1); pg.index = pq.index; pg.setAttribute('position', pq.attributes.position); pg.instanceCount = PL.length;
  pg.setAttribute('aP', new THREE.InstancedBufferAttribute(new Float32Array(PL.flatMap(([x, z]) => [x, groundY(x, z) - .3, z])), 3)); pg.setAttribute('aS', new THREE.InstancedBufferAttribute(new Float32Array(PL.flatMap(([, , k, w, s]) => [k, w, s])), 3));
  const plume = new THREE.Mesh(pg, fx({ side: THREE.DoubleSide, vertexShader: `attribute vec3 aP, aS; uniform float uT; varying vec2 vU; varying vec3 vS, vW; void main(){ float v = position.y + .5; vec3 p = aP; p.y += v * 13.; vec3 sd = normalize(cross(vec3(0., 1., 0.), aP - cameraPosition)); p += sd * (position.x * aS.y * (.55 + 1.9 * v) + .8 * v * v * sin(aS.z * 30.)); vU = vec2(position.x, v); vS = aS; vW = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
    fragmentShader: WATER + `varying vec2 vU; varying vec3 vS, vW; void main(){ float w = mix(uLava.x, uLava.y, vS.x); if (w < .004) discard; vec2 q = vec2(vU.x * 1.5 + vS.z * 9., vU.y * 5.5 - uT * 1.5); float n = tf(q + .7 * tg(q * .6)), m = tg(q * 2.1 + 3.); float e = 1. - abs(vU.x), d = smoothstep(.10, .55, e * 1.15 + (n - .5) * 1.1) * smoothstep(1., .45, vU.y) * smoothstep(0., .03, vU.y);
      float hot = exp(-vU.y * 8.5) * smoothstep(.25, .9, e + (m - .5) * .8); vec3 c = mix(vec3(.030,.010,.010), vec3(.34,.060,.014), exp(-vU.y * 4.) * n * 1.7) + mix(vec3(2.6,.62,.08), vec3(2.8,.40,.16), vS.x) * hot; gl_FragColor = vec4(addHaze(c, vW, .75), d * w * .88); }` })); plume.frustumCulled = false; plume.renderOrder = 12; scene.add(plume);

  // pressure wave: a glassy shell racing out from the impact
  const shell = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 40), fx({ blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uA: { value: 0 } }, vertexShader: 'varying vec3 vN, vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vN = normalize(position); gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: 'uniform float uA; varying vec3 vN, vW; void main(){ float f = 1. - abs(dot(normalize(vN), normalize(cameraPosition - vW))); f *= f; f *= f; gl_FragColor = vec4(vec3(1.,.62,.30) * (f * f * .8 + f * .16) * uA, 1.); }' })); shell.position.copy(HIT); shell.frustumCulled = false; shell.renderOrder = 21; scene.add(shell);
  // falling debris with fiery wakes
  const dr = rng(55), ND = 22, DEB = Array.from({ length: ND }, (_, i) => { const z = -6.5 - 26 * Math.pow(dr(), 1.2), x = (dr() * 2 - 1) * (3.5 + -z * .34); return { x: z > -9 && Math.abs(x) < 3 ? x + Math.sign(x) * 3 : x, z, d: .10 + .62 * dr(), v: 13 + 9 * dr(), s: .13 + .34 * Math.pow(dr(), 2), sl: (dr() - .5) * .5, r: dr() * 9 }; });
  const uHot = { value: 1 }, mDeb = underwater(new THREE.MeshLambertMaterial({ color: '#4a3a32' }), { key: 'debris', haze: .8, caustics: 0, head: 'uniform float uHot;', glow: 'outgoingLight += vec3(3.2,1.0,.18) * smoothstep(.40, .62, tf(vOW.xy * 3. + vOW.z)) * uHot;' }), df = mDeb.onBeforeCompile; mDeb.onBeforeCompile = (s, r) => { df(s, r); s.uniforms.uHot = uHot; };
  const deb = new THREE.InstancedMesh(rockGeo(21, false), mDeb, ND); deb.frustumCulled = false; scene.add(deb);
  const wg = new THREE.InstancedBufferGeometry(), wA = new THREE.InstancedBufferAttribute(new Float32Array(ND * 4), 4), wB = new THREE.InstancedBufferAttribute(new Float32Array(ND * 2), 2); wg.index = pq.index; wg.setAttribute('position', pq.attributes.position); wg.setAttribute('aA', wA); wg.setAttribute('aB', wB); wg.instanceCount = ND;
  const wake = new THREE.Mesh(wg, fx({ blending: THREE.AdditiveBlending, side: THREE.DoubleSide, vertexShader: 'attribute vec4 aA; attribute vec2 aB; varying vec2 vU; varying float vA; varying vec3 vW; void main(){ float v = position.y + .5; vec3 p = aA.xyz, ax = normalize(vec3(-aB.x, 1., 0.)); p += ax * v * aA.w * 11.; p += normalize(cross(ax, p - cameraPosition)) * position.x * aA.w * mix(1.05, .25, v); vU = vec2(position.x, v); vA = aB.y; vW = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }',
    fragmentShader: WATER + 'varying vec2 vU; varying float vA; varying vec3 vW; void main(){ float e = 1. - vU.x * vU.x, n = tf(vec2(vU.x * 2., vU.y * 6. + uT * 5.) + vW.xz); gl_FragColor = vec4(mix(vec3(1.7,.62,.14), vec3(.50,.13,.03), vU.y) * e * e * pow(1. - vU.y, 1.6) * (.4 + 1.2 * n) * vA * exp(-length(vW - cameraPosition) * uFog * .6), 1.); }' })); wake.frustumCulled = false; wake.renderOrder = 21; scene.add(wake);

  // ---------- particles ----------
  const plankton = motes({ n: 620, box: [26, 17, 34], vel: [.16, .05, .05], size: 44, col: [.4, .7, .7], seed: 3 }, focus);
  const snow = motes({ n: 620, box: [22, 17, 28], vel: [-.8, -2.6, .2], size: 74, col: [.8, 1, 1.1], seed: 4, wob: .2 }, focus);
  const ash = motes({ n: 520, box: [22, 17, 28], vel: [.5, -1.5, .2], size: 120, col: [.018, .010, .012], seed: 6, additive: false, wob: .4 }, focus);
  const embers = motes({ n: 330, box: [22, 17, 28], vel: [.5, 3.2, .1], size: 62, col: [2.6, .62, .09], seed: 7, wob: .5, tw: .35 }, focus);
  for (const p of [plankton, snow, ash, embers]) scene.add(p.mesh);

  // ---------- lights ----------
  const key = new THREE.DirectionalLight(0xffffff, 3); key.castShadow = true; key.shadow.mapSize.set(896, 896); key.shadow.bias = -0.0008; key.shadow.normalBias = 0.05; Object.assign(key.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 2, far: 44 });
  const rim = new THREE.DirectionalLight(0xffffff, 1), hemi = new THREE.HemisphereLight(0xffffff, 0x000000, 1); scene.add(key, key.target, rim, rim.target, hemi);

  const cA = new THREE.Color();
  function update(t) {
    const m = moodAt(t), k = esin(m.k), n = (p) => lerp(m.a[p], m.b[p], k), c = p => [0, 1, 2].map(i => lerp(m.a[p][i], m.b[p][i], k));
    const ic = wIce(t), an = wAnox(t), l1 = wL1(t), l2 = wL2(t), tb = t - HITT;
    U.uT.value = t; U.uDa.value.set(...m.a.deep); U.uMa.value.set(...m.a.mid); U.uUa.value.set(...m.a.up); U.uSa.value.set(...m.a.sun); U.uDb.value.set(...m.b.deep); U.uMb.value.set(...m.b.mid); U.uUb.value.set(...m.b.up); U.uSb.value.set(...m.b.sun);
    U.uK.value = m.k; U.uSw.value.set(...m.sw); U.uFog.value = n('fog'); U.uCa.value = n('caus'); U.uRay.value.set(...c('ray')); U.uSurf.value.set(...c('surf')); U.uIce.value = ic; U.uLava.value.set(l1, l2); caus.update(t);
    // fireball: the light grows behind the surface, bursts over about five frames, then burns down
    const pre = smooth(-.42, -.05, tb) * .10, burst = smooth(-.07, .13, tb) * (tb < .13 ? 1 : Math.exp(-(tb - .13) * 2.7)) * (1 - smooth(.95, 1.5, tb)), b = (pre * (1 - smooth(-.05, .1, tb)) + burst) * 2.5; U.uBl.value.set(b, b * .47, b * .13);
    const rk = clamp(tb / 1.1), rr = 4 + 92 * (1 - Math.pow(1 - rk, 1.7)); U.uRing.value.set(rr, smooth(.0, .14, tb) * (1 - smooth(.55, 1.1, tb)));
    shell.visible = tb > 0 && tb < .95; shell.scale.setScalar(rr * .92); shell.material.uniforms.uA.value = smooth(0, .16, tb) * (1 - smooth(.35, .95, tb));

    key.position.copy(focus).addScaledVector(SUN, 24); key.target.position.copy(focus); key.color.setRGB(...m.b.key.map((v, i) => lerp(m.a.key[i], v, k))); key.intensity = n('keyI') * (1 + .035 * Math.sin(t * 2.3));
    rim.position.copy(focus).add(V3(4, 5.5, -9)); rim.target.position.copy(focus); rim.color.setRGB(...c('rim')); rim.intensity = n('rimI'); hemi.color.setRGB(...c('hemi')); hemi.groundColor.setRGB(...c('hemiG')); hemi.intensity = n('hemiI');
    const mid = c('mid'), lum = (mid[0] + mid[1] + mid[2]) * 1.6; for (const [q, e] of env) q.envMapIntensity = e * (.25 + lum); scene.fog.color.copy(cA.setRGB(...mid)); scene.fog.density = n('fog') * .8;

    setA.visible = t < 12; setB.visible = !setA.visible;
    if (setA.visible) {
      const s = t - 6; TRI.forEach(([x, z, h, v, sz], i) => { const a = h + .28 * Math.sin(s * .35 + i * 2), px = x + Math.cos(h) * v * s, pz = z - Math.sin(h) * v * s + .12 * Math.sin(s * .5 + i); place(tri, i, { x: px, z: pz, dy: -.012 + .008 * Math.sin(s * 7 + i), s: sz, ry: a, rz: (groundY(px + Math.cos(a) * .3, pz - Math.sin(a) * .3) - groundY(px - Math.cos(a) * .3, pz + Math.sin(a) * .3)) / .6 }); }); tri.instanceMatrix.needsUpdate = true;
      ORT.forEach(([x, y, z, h, v, sz], i) => { const p = s * (.9 + .1 * i % .3) + i * 1.7; place(ort, i, { x: x + Math.cos(h) * (v * s + .10 * Math.sin(p * 1.4)), y: y + .16 * Math.sin(p * .8), z: z - Math.sin(h) * v * s, s: sz, ry: h + .05 * Math.sin(p * .5), rz: .07 * Math.sin(p * .6 + 1) - .05, rx: .08 * Math.sin(p * .7) }); }); ort.instanceMatrix.needsUpdate = true;
    }
    ice.visible = ic > .002; if (ice.visible) { ICE.forEach((q, i) => { const g = smooth(q.d * .45, .55 + q.d * .45, ic); o3.position.set(q.x + .3 * Math.sin(t + i), q.free ? q.y - .5 * (t - E[0].t) : q.y - q.h * .5 + (1 - g) * (q.h + 1.5), q.z); o3.rotation.set(q.free ? t * .8 + i : .05 * Math.sin(i * 7), q.ry + (q.free ? t : 0), q.free ? i : .05 * Math.cos(i * 5)); o3.scale.set(q.s, q.h, q.s); if (q.free) o3.scale.multiplyScalar(Math.max(.001, g)); o3.updateMatrix(); ice.setMatrixAt(i, o3.matrix); }); ice.instanceMatrix.needsUpdate = true; }
    plume.visible = l1 + l2 > .004;
    deb.visible = wake.visible = tb > .05 && tb < 1.75; if (deb.visible) {
      const fade = 1 - smooth(1.0, 1.5, tb); uHot.value = 1.1 * (1 - smooth(.55, 1.25, tb)) + .02;
      DEB.forEach((q, i) => { const s = Math.max(0, tb - q.d), fall = q.v * (1 - Math.exp(-s * 1.15)) / 1.15 * 1.6, y = SURF + 1 - fall, x = q.x + q.sl * fall, on = s > 0 && y > FLOOR - 1 ? 1 : 0; o3.position.set(x, y, q.z); o3.rotation.set(q.r + s * 4, q.r * 2 + s * 3, 0); o3.scale.setScalar(on ? q.s * Math.max(.01, fade) : .0001); o3.updateMatrix(); deb.setMatrixAt(i, o3.matrix); wA.setXYZW(i, x, y, q.z, q.s); wB.setXY(i, q.sl, on * smooth(0, .12, s) * fade * smooth(FLOOR - .5, FLOOR + 3, y) * Math.exp(-s * .9)); });
      deb.instanceMatrix.needsUpdate = true; wA.needsUpdate = wB.needsUpdate = true; }
    const pc = c('up'); plankton.set((1 - .8 * an) * (1 - .9 * (l1 + l2)), [pc[0] * .8 + .10, pc[1] * .8 + .16, pc[2] * .8 + .17]); snow.set(ic * .9); ash.set(clamp(l1 * .95 + l2 + .5 * smooth(.2, .6, tb) * (1 - smooth(.9, 1.5, tb)))); embers.set(l1 * .8 + l2 + .7 * smooth(.1, .4, tb) * (1 - smooth(.7, 1.3, tb)));
  }
  update(5);
  return { scene, camera, update, focus };
}
