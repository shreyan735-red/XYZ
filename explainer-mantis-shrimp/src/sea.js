// Bright turquoise sea: open water and a sunlit reef (adapted from the octopus short). Everything is a function of t only.
import { THREE, PI, TAU, clamp, lerp, rng } from './core.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const FLOOR = -3.6, SURF = 15;
export const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const SUN = V3(-0.42, 1, 0.40).normalize(), RAY_SRC = V3(-7, 38, -22), JET = V3(0.2, 1, 0).normalize();
export const smooth = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };

// ---------- value noise on the CPU ----------
const h2 = (x, y) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const h3 = (x, y, z) => h2(x + Math.imul(z, 7919), y + Math.imul(z, 104729));
const q3 = a => a * a * (3 - 2 * a);
function n2(x, y) { const i = Math.floor(x), j = Math.floor(y), a = q3(x - i), b = q3(y - j); return lerp(lerp(h2(i, j), h2(i + 1, j), a), lerp(h2(i, j + 1), h2(i + 1, j + 1), a), b); }
function n3(x, y, z) { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), a = q3(x - i), b = q3(y - j), c = q3(z - k), f = w => lerp(lerp(h3(i, j, w), h3(i + 1, j, w), a), lerp(h3(i, j + 1, w), h3(i + 1, j + 1, w), a), b); return lerp(f(k), f(k + 1), c); }
const fb = (n, o, ...p) => { let s = 0, a = 0.5; for (let i = 0; i < o; i++) { s += a * n(...p); p = p.map((v, k) => v * 2.03 + 11.3 - k * 3.1); a *= 0.5; } return s; };
function groundY(x, z) {
  const r = Math.hypot(x, z), out = smooth(4, 12, r), far = smooth(16, 44, r);
  return FLOOR + (fb(n2, 3, x * 0.21 + 3, z * 0.21 + 8) - 0.44) * (0.35 + 1.5 * out) + (fb(n2, 2, x * 0.9, z * 0.9) - 0.37) * 0.10 + far * 9 * smooth(6, 20, Math.abs(x)) * Math.pow(fb(n2, 4, x * 0.08 + 6.7, z * 0.06 + 2.1), 2) - 7 * smooth(-19, -40, z); // the bottom drops away behind the arch
}

// ---------- textures ----------
function noiseTexture() { // R, G = tileable fbm (8 cells per tile); B, A = gradient of R
  const N = 256, d = new Float32Array(N * N * 4), h = new Uint16Array(N * N * 4), wrap = (i, p) => ((i % p) + p) % p;
  const pn = (x, y, per, s) => { const i = Math.floor(x), j = Math.floor(y), a = q3(x - i), b = q3(y - j), i0 = wrap(i, per) + s, i1 = wrap(i + 1, per) + s, j0 = wrap(j, per), j1 = wrap(j + 1, per); return lerp(lerp(h2(i0, j0), h2(i1, j0), a), lerp(h2(i0, j1), h2(i1, j1), a), b); };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) for (let c = 0; c < 2; c++) { let s = 0, a = 0.5, per = 8; for (let o = 0; o < 5; o++) { s += a * pn(x / N * per, y / N * per, per, 1000 * (c * 7 + o + 3)); a *= 0.5; per *= 2; } d[(y * N + x) * 4 + c] = s; }
  const at = (x, y) => d[(((y + N) % N) * N + ((x + N) % N)) * 4], k = N / 16;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const o = (y * N + x) * 4; d[o + 2] = (at(x + 1, y) - at(x - 1, y)) * k; d[o + 3] = (at(x, y + 1) - at(x, y - 1)) * k; }
  for (let i = 0; i < d.length; i++) h[i] = THREE.DataUtils.toHalfFloat(d[i]);
  const t = new THREE.DataTexture(h, N, N, THREE.RGBAFormat, THREE.HalfFloatType); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapNearestFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
function causticTexture() { // light rays refracted by a tileable wave field and splatted on a grid, retraced every frame
  const N = 256, R = 512, r = rng(97), acc = new Float32Array(N * N), px = new Uint8Array(N * N), waves = [];
  for (let i = 0; i < 9; i++) { const a = r() * TAU, k = 1.8 + 6.5 * Math.pow(i / 8, 1.15), kx = Math.round(k * Math.cos(a)), ky = Math.round(k * Math.sin(a)), l = Math.hypot(kx, ky) || 1; waves.push({ kx, ky, a: 0.0135 / Math.pow(l, 1.12), w: 1.1 * Math.sqrt(l), p: r() * TAU, cx: new Float32Array(R), sx: new Float32Array(R), cy: new Float32Array(R), sy: new Float32Array(R) }); }
  for (const q of waves) for (let j = 0; j < R; j++) { q.cy[j] = Math.cos(TAU * q.ky * j / R); q.sy[j] = Math.sin(TAU * q.ky * j / R); }
  const tex = new THREE.DataTexture(px, N, N, THREE.RedFormat, THREE.UnsignedByteType); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapNearestFilter; tex.generateMipmaps = true; tex.unpackAlignment = 1;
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
    for (let i = 0; i < px.length; i++) px[i] = Math.min(255, 255 * Math.sqrt(acc[i] / 36));
    tex.needsUpdate = true;
  } };
}

const L = {
  open: { deep: [.002, .070, .22], mid: [.003, .205, .46], up: [.006, .34, .66], sun: [.07, .44, .50], halo: [.02, .36, .46], fog: .024, key: [.95, .98, 1], keyI: 4.2, hemi: [.32, .80, 1], hemiG: [.06, .26, .40], hemiI: 1.25, rim: [.45, .95, 1], rimI: 2.4, ray: [.22, .58, .60], caus: .55, surf: [.20, .85, 1.1], veil: 0, bio: 0, bok: [.20, .75, .95], bokW: .34, mote: [.6, 1.1, 1.3], moteW: 1.0, air: .007, dim: 1 },
  reef: { deep: [.003, .105, .200], mid: [.003, .235, .400], up: [.006, .330, .56], sun: [.09, .46, .44], halo: [.02, .38, .42], fog: .0215, key: [1, .93, .78], keyI: 5.0, hemi: [.36, .85, 1], hemiG: [.42, .32, .22], hemiI: 1.45, rim: [.45, 1, .95], rimI: 1.9, ray: [.18, .50, .46], caus: .85, surf: [.09, .56, .70], veil: 0, bio: .2, bok: [.25, .8, .75], bokW: .2, mote: [.6, .95, .85], moteW: .8, air: .006, dim: 1 },
};
const KEYS = Object.keys(L.open), LOOK = {}; // k: 0 = open water, 1 = reef
function look(k) { for (const n of KEYS) LOOK[n] = Array.isArray(L.open[n]) ? L.open[n].map((v, j) => lerp(v, L.reef[n][j], k)) : lerp(L.open[n], L.reef[n], k); return LOOK; }

// ---------- shared water shader ----------
const v3u = () => ({ value: V3() });
const U = { uN: { value: null }, uC: { value: null }, uT: { value: 0 }, uD: v3u(), uM: v3u(), uU: v3u(), uS: v3u(), uH: v3u(), uFog: { value: .02 }, uCa: { value: 1 }, uRay: v3u(), uSurf: v3u(), uL: { value: SUN }, uVeil: { value: 0 }, uDim: { value: 1 }, uBio: { value: 0 }, uPx: { value: 1 } };
const WATER = /* glsl */`
uniform sampler2D uN, uC; uniform vec3 uD, uM, uU, uS, uH, uRay, uSurf, uL; uniform float uT, uFog, uCa, uVeil, uBio, uDim;
float tf(vec2 p){ return texture2D(uN, p * .125).r; } float tg(vec2 p){ return texture2D(uN, p * .125).g; }
vec3 waterCol(vec3 d){
  float e = d.y; vec3 c = mix(uM, uD, smoothstep(.03, -.30, e)); c = mix(c, uU, smoothstep(.03, .60, e));
  float a = max(dot(d, normalize(vec3(-.17, .46, -.87))), 0.); a *= a; a *= a; a *= a; c += uS * a * a * .55 * smoothstep(-.05, .32, e);
  float b = max(dot(d, normalize(vec3(.05, .035, -1.))), 0.); b *= b; b *= b; b *= b; b *= b; b *= b; c += uH * b;                       // luminous water behind the octopus
  return c;
}
vec3 addHaze(vec3 col, vec3 wp, float k){ vec3 v = wp - cameraPosition; float l = length(v), f = 1. - exp(-pow(l * k * uFog, 1.45)); return mix(col, waterCol(v / l), max(f, uVeil)); }
float caustic(vec3 p){ vec2 q = p.xz - uL.xz / uL.y * p.y; float s = texture2D(uC, q * .128).r; return 9. * s * s; }
`;
// Gives any lit material caustics and water haze. Keeps an existing onBeforeCompile.
export function underwater(mat, { key = 'uw', head = '', vert = '', color = '', normal = '', glow = '', haze = 1, caustics = 1 } = {}) {
  const prev = mat.onBeforeCompile, prevKey = Object.prototype.hasOwnProperty.call(mat, 'customProgramCacheKey') ? mat.customProgramCacheKey() : prev.toString();
  mat.fog = false; mat.customProgramCacheKey = () => ['sea', key, prevKey, head, vert, color, normal, glow, haze, caustics].join('|');
  mat.onBeforeCompile = (s, r) => {
    prev.call(mat, s, r); Object.assign(s.uniforms, U);
    s.vertexShader = 'attribute float mv; varying float vMv; varying vec3 vOW, vWN; uniform float uT;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vMv = mv;\n' + vert).replace('#include <project_vertex>', `#include <project_vertex>
      { vec4 owp = vec4(transformed, 1.); vec3 own = objectNormal;
      #ifdef USE_INSTANCING
        owp = instanceMatrix * owp; own = mat3(instanceMatrix) * own;
      #endif
      vOW = (modelMatrix * owp).xyz; vWN = mat3(modelMatrix) * own; }`);
    s.fragmentShader = 'varying float vMv; varying vec3 vOW, vWN;\n' + WATER + head + '\n' + s.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + color)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + normal)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n reflectedLight.directDiffuse *= mix(1., .32 + .72 * caustic(vOW), uCa * ${caustics.toFixed(2)} * smoothstep(36., 15., length(vOW - cameraPosition)));\n reflectedLight.directDiffuse *= uDim; reflectedLight.indirectDiffuse *= uDim;`)
      .replace('#include <opaque_fragment>', `${glow}\n#include <opaque_fragment>\n gl_FragColor.rgb = addHaze(gl_FragColor.rgb, vOW, ${haze.toFixed(3)});`);
  };
  return mat;
}
function depthMat(vert, key) { const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }); m.customProgramCacheKey = () => 'sea-depth|' + key; m.onBeforeCompile = s => { s.uniforms.uT = U.uT; s.vertexShader = 'attribute float mv; uniform float uT;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + vert); }; return m; }
export const fx = o => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, ...o, uniforms: { ...U, ...(o.uniforms || {}) } });

// ---------- geometry helpers: indexed, vertex colours, `mv` = motion / glow weight ----------
export const col3 = c => { const k = new THREE.Color(c); return [k.r, k.g, k.b]; };
export const mix3 = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
export function geom(pos, nor, col, mv, idx) { const g = new THREE.BufferGeometry(), F = (a, n) => new THREE.Float32BufferAttribute(a, n); g.setAttribute('position', F(pos, 3)); g.setAttribute('normal', F(nor || new Float32Array(pos.length), 3)); g.setAttribute('color', F(col, 3)); g.setAttribute('mv', F(mv, 1)); g.setIndex(idx); if (!nor) g.computeVertexNormals(); return g; }
export function tube(pts, rad, seg, col, mv = () => 0) {
  const n = pts.length - 1, P = [], N = [], K = [], Q = [], I = [], T = V3(), S = V3(0, 0, 1), B = V3(), v = V3();
  for (let i = 0; i <= n; i++) {
    T.subVectors(pts[Math.min(n, i + 1)], pts[Math.max(0, i - 1)]).normalize(); if (i === 0 && Math.abs(T.z) > 0.9) S.set(1, 0, 0);
    S.addScaledVector(T, -S.dot(T)).normalize(); B.crossVectors(T, S); const u = i / n, r = rad(u), dr = (rad(Math.min(1, u + 1 / n)) - rad(Math.max(0, u - 1 / n))) / Math.max(1e-4, pts[Math.min(n, i + 1)].distanceTo(pts[Math.max(0, i - 1)]));
    for (let j = 0; j <= seg; j++) { const a = j / seg * TAU; v.copy(S).multiplyScalar(Math.cos(a)).addScaledVector(B, Math.sin(a)); P.push(pts[i].x + v.x * r, pts[i].y + v.y * r, pts[i].z + v.z * r); v.addScaledVector(T, -dr).normalize(); N.push(v.x, v.y, v.z); K.push(...col(u, a)); Q.push(mv(u)); }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + seg + 1; I.push(a, a + 1, b, b, a + 1, b + 1); }
  return geom(P, N, K, Q, I);
}
export function sheet(nu, nv, f, col, mv = () => 0) { const P = [], K = [], Q = [], I = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = i / nu, v = j / nv; P.push(...f(u, v)); K.push(...col(u, v)); Q.push(mv(u, v)); } for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + nu + 1; I.push(a, b, a + 1, b, b + 1, a + 1); } return geom(P, null, K, Q, I); }
export function weld(g) { // average the normals of vertices that share a position, so closed sheets show no seam
  const p = g.attributes.position, N = g.attributes.normal, m = new Map(), key = i => `${Math.round(p.getX(i) * 2e4)},${Math.round(p.getY(i) * 2e4)},${Math.round(p.getZ(i) * 2e4)}`;
  for (let i = 0; i < p.count; i++) { const k = key(i), a = m.get(k) || [0, 0, 0]; a[0] += N.getX(i); a[1] += N.getY(i); a[2] += N.getZ(i); m.set(k, a); }
  for (let i = 0; i < p.count; i++) { const a = m.get(key(i)), l = Math.hypot(...a) || 1; N.setXYZ(i, a[0] / l, a[1] / l, a[2] / l); } return g;
}
export function paint(g, c, mv = 0) { const n = g.attributes.position.count, k = typeof c === 'string' ? col3(c) : null, a = [], p = g.attributes.position; for (let i = 0; i < n; i++) a.push(...(k || c(p.getX(i), p.getY(i), p.getZ(i)))); if (g.attributes.uv) g.deleteAttribute('uv'); g.setAttribute('color', new THREE.Float32BufferAttribute(a, 3)); g.setAttribute('mv', new THREE.Float32BufferAttribute(new Float32Array(n).fill(mv), 1)); return g; }
export function ball(x, y, z, r, c, sx = 1, sy = 1, sz = 1, seg = 20) { const g = new THREE.SphereGeometry(r, seg, Math.round(seg * .7)); g.scale(sx, sy, sz); paint(g, c); g.translate(x, y, z); return g; }
export const curve = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n));

// ---------- rock: an ellipsoid worn into overhanging strata ----------
function ledgeGeo(seed, detail, strata = 1) {
  const g0 = new THREE.IcosahedronGeometry(1, detail); g0.deleteAttribute('uv'); g0.deleteAttribute('normal'); const g = mergeVertices(g0, 1e-4), p = g.attributes.position, K = [], s = seed * 9.7;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const big = fb(n3, 3, x * 1.25 + s, y * 1.1 + 4, z * 1.25 + 9) - .44, f1 = fb(n3, 4, x * 4 + s, y * 4, z * 4 + 3) - .47;
    const h = (y + big * .55) * 2.7 + s, f = h - Math.floor(h), shelf = smooth(0, .20, f) * (1 - smooth(.72, 1, f)), id = h2(Math.floor(h), seed);
    const k = 1 + .95 * big + .20 * f1 + strata * (shelf * .20 * (.4 + id) - .08) * Math.sqrt(Math.max(0, 1 - y * y));
    y = y * (1 + .55 * big + .16 * f1); if (y > .62) y = .62 + (y - .62) * .35; p.setXYZ(i, x * k, y, z * k); const c = clamp(.45 + shelf * .5 + f1 * 1.2); K.push(c, c, c);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3)); g.setAttribute('mv', new THREE.Float32BufferAttribute(new Float32Array(p.count), 1)); g.computeVertexNormals(); return g;
}
function archGeo() { // unit: feet at x = -1 and 1, crown near y = 1.25
  const nu = 150, nv = 72, P = [], K = [], Q = [], I = [];
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
    const u = i / nu, a = PI * (1.06 - 1.12 * u), b = j / nv * TAU, cx = Math.cos(a) * (1 + .08 * Math.sin(u * 9)), cy = Math.sin(a) * 1.14 + .06 * Math.sin(u * 13 + 1), th = .30 + .15 * Math.pow(Math.abs(Math.cos(a)), 2) + .05 * Math.sin(u * 7 + 2);
    const ox = Math.cos(a) * Math.cos(b), oy = Math.sin(a) * Math.cos(b), oz = Math.sin(b), wy = cy + oy * th, n = fb(n3, 5, (cx + ox * .3) * 3 + 5, wy * 3, oz * 1.2 + 7) - .47, h = wy * 5.5 + n * 2.5, f = h - Math.floor(h), sh = smooth(0, .2, f) * (1 - smooth(.7, 1, f));
    const r = th * (1 + 1.0 * n + .22 * sh); P.push(cx + ox * r, cy + oy * r, oz * r * 1.35); const c = clamp(.45 + sh * .5 + n); K.push(c, c, c); Q.push(0);
  }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j, b = a + nv + 1; I.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = geom(P, null, K, Q, I), N = g.attributes.normal; for (let i = 0; i <= nu; i++) { const a = i * (nv + 1), b = a + nv, x = N.getX(a) + N.getX(b), y = N.getY(a) + N.getY(b), z = N.getZ(a) + N.getZ(b), l = Math.hypot(x, y, z) || 1; N.setXYZ(a, x / l, y / l, z / l); N.setXYZ(b, x / l, y / l, z / l); } return g;
}

// ---------- reef life ----------
function fanGeo(seed) { // gorgonian: branches grown towards scattered points (space colonisation), thickness by the number of twigs carried
  const r = rng(seed), A = [], X = [0], Y = [0], par = [-1], step = .030;
  while (A.length < 1200) { const a = PI * (.10 + .80 * r()), d = Math.pow(r(), .55), R = .92 + .10 * Math.sin(a * 7 + seed); A.push([Math.cos(a) * d * .66 * R, .10 + Math.sin(a) * d * .92 * R]); }
  for (let i = 0; i < 5; i++) { X.push(.012 * Math.sin(i)); Y.push((i + 1) * step); par.push(i); }
  let live = A; for (let it = 0; it < 110 && live.length; it++) {
    const gx = new Map(); live = live.filter(([ax, ay]) => { let b = -1, bd = .30 * .30; for (let i = 0; i < X.length; i++) { const d = (X[i] - ax) ** 2 + (Y[i] - ay) ** 2; if (d < bd) { bd = d; b = i; } } if (b < 0) return true; if (bd < .034 * .034) return false; const l = Math.sqrt(bd), g = gx.get(b) || [0, 0]; g[0] += (ax - X[b]) / l; g[1] += (ay - Y[b]) / l; gx.set(b, g); return true; });
    for (const [b, g] of gx) { const l = Math.hypot(g[0], g[1]) || 1; X.push(X[b] + g[0] / l * step + (r() - .5) * .018); Y.push(Y[b] + g[1] / l * step + .003); par.push(b); }
  }
  const n = X.length, w = new Float32Array(n).fill(0); for (let i = n - 1; i > 0; i--) { if (!w[i]) w[i] = 1; w[par[i]] += w[i]; }
  const tall = new Uint16Array(n), cut = new Uint8Array(n); for (let i = n - 1; i > 0; i--) tall[par[i]] = Math.max(tall[par[i]], tall[i] + 1); for (let i = 1; i < n; i++) cut[i] = cut[par[i]] || (tall[i] < 3 && tall[par[i]] > tall[i] + 1) ? 1 : 0;
  const P = [], N = [], K = [], Q = [], I = [], base = [.55, .50, .55], tip = [1, 1, 1];
  for (let i = 1; i < n; i++) { if (cut[i]) continue; const q = par[i], dx = X[i] - X[q], dy = Y[i] - Y[q], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l, z = (x, y) => .10 * x * x + .05 * Math.sin(x * 5 + y * 4);
    const b = P.length / 3; for (const [k, W] of [[q, Math.min(w[q], w[i] * 1.6)], [i, w[i]]]) { const R = .0046 + .00125 * Math.sqrt(W), c = mix3(tip, base, clamp(Math.sqrt(W) / 9)); for (let s = 0; s < 4; s++) { const a = s * PI / 2, ca = Math.cos(a), sa = Math.sin(a); P.push(X[k] + nx * R * ca, Y[k] + ny * R * ca, z(X[k], Y[k]) + sa * R); N.push(nx * ca, ny * ca, sa); K.push(...c); Q.push(clamp(1 - Math.sqrt(W) / 6)); } }
    for (let s = 0; s < 4; s++) { const a = b + s, c = b + (s + 1) % 4; I.push(a, c, a + 4, a + 4, c, c + 4); } }
  return geom(P, N, K, Q, I);
}
function anemoneGeo(seed) { // 1 unit wide: short column, crown of soft tentacles with bright tips
  const r = rng(seed), parts = [], body = col3('#8a9a5a'), tip = col3('#ff4fd8');
  parts.push(tube(curve(6, u => V3(0, .22 * u, 0)), u => .15 + .05 * u * u, 16, () => mix3(body, [.2, .1, .1], .5)));
  for (let i = 0; i < 50; i++) { const k = Math.sqrt((i + .5) / 50), a = i * 2.39996, L = .34 + .16 * r(), out = .15 + .9 * k, tw = (r() - .5) * .8;
    parts.push(tube(curve(6, u => { const o = .19 * k + L * out * (u - .28 * u * u * u * k), b = a + tw * u * u; return V3(Math.cos(b) * o, .20 + L * (1.05 - .55 * k) * u * (1 - .35 * k * u), Math.sin(b) * o); }), u => (.025 - .011 * u) * (u > .93 ? 1.25 : 1), 4, u => mix3(mix3([.42, .5, .3], [1, 1, .92], u), tip, smooth(.80, .93, u)), u => u + (u > .85 ? 1 : 0))); }
  return mergeGeometries(parts);
}
function spongeGeo(seed) { // a clump of open tubes
  const r = rng(seed), parts = [];
  for (let i = 0; i < 8; i++) { const a = i * 2.4, d = .06 + .23 * Math.sqrt(i / 8), x = Math.cos(a) * d, z = Math.sin(a) * d, H = (.95 - 1.3 * d) * (.7 + .5 * r()), R = .075 + .03 * r(), lx = x * .7, lz = z * .7, f = u => V3(x + lx * u + .02 * Math.sin(u * 5 + i), H * u, z + lz * u);
    parts.push(tube(curve(10, f), u => R * (.80 + .28 * u + .05 * Math.sin(u * 15 + i) + (u > .94 ? -.12 : 0)), 10, (u, b) => { const k = .62 + .38 * u + .12 * Math.sin(b * 5 + u * 9); return [k, k, k]; }, u => u * .5));
    parts.push(tube(curve(3, u => f(1.0 - .30 * u)), u => R * (.90 - .30 * u), 10, u => [.62 * (1 - u) + .05, .5 * (1 - u) + .03, .5 * (1 - u) + .03])); }
  return mergeGeometries(parts);
}
function grassGeo(seed) { const r = rng(seed), parts = []; for (let i = 0; i < 12; i++) { const a = r() * TAU, d = .16 * Math.sqrt(r()), x = Math.cos(a) * d, z = Math.sin(a) * d, H = .55 + .45 * r(), b = r() * TAU, w = .016 + .006 * r(), lx = Math.cos(b) * .22 * r(), lz = Math.sin(b) * .22 * r(); parts.push(sheet(1, 7, (u, v) => [x + lx * v * v + (u - .5) * 2 * w * Math.sin(b) * (1 - .5 * v ** 4), H * v, z + lz * v * v + (u - .5) * 2 * w * Math.cos(b) * (1 - .5 * v ** 4)], (u, v) => mix3([.10, .20, .07], [.55, .78, .22], v), (u, v) => v * H)); } return mergeGeometries(parts); }
function urchinGeo() { const parts = [ball(0, .13, 0, .15, '#2a1030', 1, .8, 1)]; for (let i = 0; i < 110; i++) { const y = 1 - 1.35 * (i + .5) / 110, q = Math.sqrt(1 - y * y), a = i * 2.39996, d = V3(q * Math.cos(a), y, q * Math.sin(a)), L = .24 + .10 * h2(i, 5); parts.push(tube([d.clone().multiplyScalar(.12), d.clone().multiplyScalar(.12 + L)].map(v => v.add(V3(0, .13, 0))), u => .010 * (1 - .85 * u), 4, u => mix3([.10, .03, .14], [.55, .22, .62], u))); } return mergeGeometries(parts); }
function starGeo() { return weld(sheet(70, 16, (u, v) => { const a = u * TAU, c = Math.pow(.5 + .5 * Math.cos(a * 5), 1.4), R = (.17 + .33 * c) * v, w = Math.sqrt(Math.max(0, 1 - v * v)); return [Math.cos(a) * R, .015 + .075 * w * (1 - .3 * v), -Math.sin(a) * R]; }, (u, v) => { const k = .75 + .25 * Math.cos(v * 40) * Math.cos(u * TAU * 5); return [k, k, k]; })); }
function fishGeo() { // 1 long, head at +x
  const H = u => .19 * Math.pow(Math.sin(PI * Math.pow(clamp(u * .93 + .015), .72)), .8) + .018, body = weld(sheet(12, 16, (a, u) => { const b = a * TAU, h = H(u); return [.42 - .76 * u, Math.sin(b) * h * (Math.sin(b) > 0 ? 1.05 : .95), Math.cos(b) * h * .46]; }, (a, u) => { const s = Math.sin(a * TAU); return mix3([1, 1, 1], [.42, .42, .55], smooth(-.2, .8, s)).map(v => v * (u < .05 ? .8 : 1)); }));
  const parts = [body, sheet(8, 6, (u, v) => { const s = u * 2 - 1; return [-.32 - v * (.10 + .20 * Math.abs(s) ** 1.2), s * (.03 + .20 * v), 0]; }, (u, v) => [.9, .9, 1].map(k => k * (1 - .4 * v)))];
  parts.push(sheet(12, 3, (u, v) => [.16 - .42 * u - .06 * v, H(.34 + .55 * u) + v * .11 * Math.sin(PI * clamp(u * .9 + .1)) - .01, 0], () => [.75, .75, .9]), sheet(8, 3, (u, v) => [-.05 - .22 * u - .06 * v, -H(.62 + .29 * u) - v * .09 * Math.sin(PI * clamp(u * .9 + .1)) + .01, 0], () => [.75, .75, .9]));
  for (const s of [-1, 1]) parts.push(ball(.30, .035, s * .058, .034, '#f8f4e0', 1, 1, .5, 10), ball(.308, .035, s * .070, .022, '#04040a', 1, 1, .5, 10)); return mergeGeometries(parts);
}
const IP = 'instanceMatrix[3].x * .9 + instanceMatrix[3].z * .7';
const SWAY = { fan: `{ float ph = ${IP}, h = position.y; transformed.z += h * h * (.10 * sin(uT * 1.1 + ph) + .05 * sin(uT * 1.9 + ph * 2. + position.x * 3.)); transformed.x += h * h * .03 * sin(uT * .8 + ph); }`,
  anem: `{ float ph = ${IP}, m = min(mv, 1.); transformed.xz += m * m * (.075 * vec2(sin(uT * 1.3 + ph + position.z * 5.), cos(uT * 1.05 + ph + position.x * 5.)) + .05 * sin(uT * .8 + ph)); }`,
  grass: `{ float ph = ${IP}; transformed.x += mv * mv * (.20 * sin(uT * 1.15 + ph) + .08 + .05 * sin(uT * 2.2 + ph * 3.)); transformed.z += mv * mv * .10 * sin(uT * .9 + ph * 1.6); }`,
  fish: `{ float ph = float(gl_InstanceID) * 1.7, q = .45 - position.x; transformed.z += q * q * .16 * sin(uT * 11. + ph - q * 4.5); }` };

// ---------- seabed, surface, dome ----------
function seabed() {
  const NX = 80, NZ = 84, P = [], I = [], wx = u => { const s = u * 2 - 1; return Math.sign(s) * (9 * Math.abs(s) + 46 * Math.abs(s) ** 3); }, wz = v => { const s = v * 1.3 - .3; return s < 0 ? -s * 60 : -(16 * s + 62 * s * s * s); };
  for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) { const x = wx(i / NX), z = wz(j / NZ); P.push(x, groundY(x, z), z); }
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + NX + 1; I.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals();
  const m = new THREE.Mesh(g, underwater(new THREE.MeshLambertMaterial({ color: 0xffffff }), { key: 'floor', head: 'vec2 gG;', color: /* glsl */`
      vec3 wp = vOW; float nr = smoothstep(34., 12., length(wp - cameraPosition));
      vec4 n1 = texture2D(uN, wp.xz * .06), n2 = texture2D(uN, wp.zx * .40), n3 = texture2D(uN, wp.xz * 1.8);
      float peb = smoothstep(.50, .62, n1.g + .22 * (n2.r - .47)), st = smoothstep(.44, .60, n3.g), grain = n3.r;
      vec3 sand = mix(vec3(.42,.29,.15), vec3(.70,.52,.30), .2 + .8 * n2.r) * (.72 + .56 * grain);
      vec3 stone = mix(vec3(.13,.13,.14), mix(vec3(.42,.38,.34), vec3(.36,.18,.24), step(.5, n2.g)), st) * (.6 + .8 * grain);              // pebble drifts
      sand = mix(sand, stone, peb * .85); sand = mix(sand, vec3(.16,.19,.08) * (.5 + grain), smoothstep(.56, .70, n1.r + .3 * (n2.g - .47)) * .75);   // turf
      diffuseColor.rgb = sand; gG = n2.ab * .055 + n3.ba * (.03 + .05 * peb) * nr;`, normal: 'normal = normalize(normal - (viewMatrix * vec4(gG.x, 0., gG.y, 0.)).xyz);' }));
  m.receiveShadow = true; m.frustumCulled = false; return m;
}
function surface() {
  const g = new THREE.PlaneGeometry(260, 260); g.rotateX(PI / 2);
  const m = new THREE.Mesh(g, fx({ transparent: false, depthWrite: true, side: THREE.DoubleSide, vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: WATER + /* glsl */`varying vec3 vW; void main(){ vec3 v = vW - cameraPosition; float l = length(v); v /= l; vec2 p = vW.xz;
      vec4 a = texture2D(uN, p * .018 + vec2(uT * .010, uT * .014)), b = texture2D(uN, p.yx * .050 - vec2(uT * .024, uT * .014)), c = texture2D(uN, p * .15 + vec2(-uT * .04, uT * .05));
      vec2 g = a.ba * .30 + b.ab * .24 + c.ba * .07; vec3 n = normalize(vec3(g.x, 1., g.y)); float c0 = dot(v, n), win = smoothstep(.14, .74, c0), sp = smoothstep(.42, .86, c0);
      vec3 base = waterCol(v), col = base * .70 + uSurf * (win * .42 + sp * .8); vec2 sd = p - vec2(-9., -34.); col += uSurf * exp(-dot(sd, sd) * .004) * (.12 + 1.2 * win);
      gl_FragColor = vec4(mix(col, base, max(1. - exp(-pow(l * uFog * .75, 1.6)), uVeil)), 1.); }` }));
  m.position.y = SURF; m.frustumCulled = false; return m;
}
function dome() { const m = new THREE.Mesh(new THREE.SphereGeometry(150, 24, 16), fx({ transparent: false, side: THREE.BackSide, vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); }', fragmentShader: WATER + 'varying vec3 vD; void main(){ gl_FragColor = vec4(waterCol(normalize(vD)), 1.); }' })); m.frustumCulled = false; m.renderOrder = 5; return m; }
function shafts() {
  const r = rng(31), n = 12, A = [], S = [], g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(2, 1, 1, 10); g.index = q.index; g.setAttribute('position', q.attributes.position);
  for (let i = 0; i < n; i++) { const z = 1 - 30 * Math.pow((i + r()) / n, 1.1); A.push((r() * 2 - 1) * (6 - z * .40) + 2, FLOOR - 1.5, z); S.push(.6 + 2.2 * Math.pow(r(), 1.5), r(), .45 + .7 * r()); }
  g.setAttribute('aP', new THREE.InstancedBufferAttribute(new Float32Array(A), 3)); g.setAttribute('aS', new THREE.InstancedBufferAttribute(new Float32Array(S), 3)); g.instanceCount = n;
  const m = new THREE.Mesh(g, fx({ blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uSrc: { value: RAY_SRC } },
    vertexShader: /* glsl */`attribute vec3 aP, aS; uniform vec3 uSrc; uniform float uT; varying vec2 vU; varying vec3 vS, vW;
      void main(){ float v = position.y + .5; vec3 b = aP; b.x += .8 * sin(uT * .19 + aS.y * 40.); vec3 ax = uSrc - b, top = b + ax * ((16. - b.y) / ax.y), p = mix(b, top, v);
        vec3 sd = normalize(cross(ax, p - cameraPosition)); p += sd * position.x * aS.x * mix(1.35, .45, v); vU = vec2(position.x, v); vS = aS; vW = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
    fragmentShader: WATER + /* glsl */`varying vec2 vU; varying vec3 vS, vW; void main(){ float l = length(vW - cameraPosition), e = 1. - vU.x * vU.x;
      float a = tf(vec2(vU.x * vS.x * .9 + vS.y * 50., vS.y * 30. + uT * .10)), b = tg(vec2(vU.x * vS.x * 2.6 + vS.y * 70., vS.y * 90. - uT * .16));
      float s = smoothstep(.30, .66, a) * (.35 + 1.4 * b), v = vU.y, fall = smoothstep(.02, .45, v) * (.28 + .72 * v * v) * smoothstep(1., .72, v);
      gl_FragColor = vec4(uRay * e * e * s * fall * vS.z * .66 * smoothstep(3., 9., l) * exp(-pow(l * uFog * .6, 1.5)), 1.); }` }));
  m.frustumCulled = false; m.renderOrder = 20; return m;
}

// ---------- particles ----------
function motes({ n, box, at, vel, size, max, seed, wob = .3, disc = 0 }) { // glowing specks, or soft out-of-focus discs
  const r = rng(seed), g = new THREE.BufferGeometry(), P = new Float32Array(n * 3), S = new Float32Array(n * 2); for (let i = 0; i < n; i++) { P.set([r(), r(), r()], i * 3); S.set([.35 + Math.pow(r(), 2.5) * 1.5, r()], i * 2); }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('s', new THREE.BufferAttribute(S, 2)); const w = { value: 1 }, c = { value: V3(1, 1, 1) };
  const m = new THREE.Points(g, fx({ blending: THREE.AdditiveBlending, uniforms: { uW: w, uCol: c, uAt: { value: V3(...at) }, uBox: { value: V3(...box) }, uVel: { value: V3(...vel) }, uOff: { value: V3() } },
    vertexShader: /* glsl */`attribute vec2 s; uniform vec3 uAt, uBox, uVel, uOff; uniform float uT, uPx, uFog; varying float vA, vK; void main(){ vec3 q = fract(position + (uVel * uT * (.6 + .8 * s.y) + uOff) / uBox) - .5, p = q * uBox + uAt;
      p += ${wob.toFixed(2)} * vec3(sin(uT * .8 + s.y * 50.), .6 * sin(uT * 1.1 + s.y * 90.), cos(uT * .7 + s.y * 70.)); vec4 m = viewMatrix * vec4(p, 1.); float l = -m.z, z = ${size.toFixed(1)} * s.x * uPx / l, zc = clamp(z, 1.7 * uPx, ${max.toFixed(1)} * uPx);
      vec3 e = smoothstep(.5, .38, abs(q)); vK = s.y; vA = e.x * e.y * e.z * min(1., z / zc * z / zc) * smoothstep(2., 5., l) * (.55 + .45 * sin(uT * (.7 + s.y) + s.y * 60.)) ${disc ? '* (.25 + .75 * s.y)' : '* exp(-pow(l * uFog * .7, 1.5))'}; gl_PointSize = zc; gl_Position = projectionMatrix * m; }`,
    fragmentShader: `uniform vec3 uCol; uniform float uW; varying float vA, vK; void main(){ float r = length(gl_PointCoord - .5) * 2., a = ${disc ? 'smoothstep(1., mix(.45, .86, vK), r) * (.55 + .45 * r * r)' : '(smoothstep(1., .0, r) * .35 + smoothstep(.5, .1, r))'} * vA * uW; gl_FragColor = vec4(uCol * a, 1.); }` }));
  m.frustumCulled = false; m.renderOrder = disc ? 21 : 22; return { mesh: m, off: m.material.uniforms.uOff.value, set(k, cc) { w.value = k; m.visible = k > .002; c.value.set(...cc); } };
}
export function makeSea({ envMap }) {
  const scene = new THREE.Scene(), focus = V3(0, 0, 0); scene.fog = new THREE.FogExp2(0x000000, .01);
  const caus = causticTexture(); U.uN.value = U.uN.value || noiseTexture(); U.uC.value = caus.tex; U.uPx.value = window.SCALE || 1;
  const reef = new THREE.Group(), sf = surface(), sh = shafts(); scene.add(reef, sf, dome(), sh); const floor = seabed(); floor.renderOrder = 1; sf.renderOrder = 2; reef.add(floor);

  const env = [], mk = (key, o, vert = '', extra = {}, e = .12) => { const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .7, envMap: e > .2 ? envMap : null, envMapIntensity: e, ...o }); /* dull things do without reflections: saves much time */ env.push([m, e, 0]); underwater(m, { key, vert, ...extra }); if (vert) m.userData.depth = depthMat(vert, key); return m; };
  const thin = 'outgoingLight += diffuseColor.rgb * reflectedLight.indirectDiffuse * .5;';
  const mkRock = (key, haze) => mk(key, { roughness: .94 }, '', { haze, caustics: .75, head: 'vec3 gG;', color: /* glsl */`
    vec3 wn = normalize(vWN), aw = abs(wn); aw = aw * aw; aw /= aw.x + aw.y + aw.z; vec3 q = vOW;
    vec4 b = texture2D(uN, q.zy * .11) * aw.x + texture2D(uN, q.xz * .11) * aw.y + texture2D(uN, q.xy * .11) * aw.z;
    vec4 fa = texture2D(uN, q.zy * .62), fb = texture2D(uN, q.xz * .62), fc = texture2D(uN, q.xy * .62), f = fa * aw.x + fb * aw.y + fc * aw.z;
    gG = vec3(0., fa.a, fa.b) * aw.x + vec3(fb.b, 0., fb.a) * aw.y + vec3(fc.b, fc.a, 0.) * aw.z; 
    bool px = aw.x > aw.y && aw.x > aw.z, py = !px && aw.y > aw.z; vec4 dt = texture2D(uN, (px ? q.zy : py ? q.xz : q.xy) * 2.3); float fine = dt.r, nr = smoothstep(30., 12., length(q - cameraPosition)) * smoothstep(.40, .62, max(aw.x, max(aw.y, aw.z)));
    gG += (px ? vec3(0., dt.a, dt.b) : py ? vec3(dt.b, 0., dt.a) : vec3(dt.b, dt.a, 0.)) * .55 * nr; gG -= wn * dot(gG, wn);
    float shade = vColor.r, up = smoothstep(.15, .8, wn.y + .5 * (f.r - .47));
    vec3 lime = mix(vec3(.17,.16,.18), vec3(.60,.50,.40), shade * .75 + .5 * (f.r - .4)); lime *= .45 + 1.0 * f.g;
    lime = mix(lime, vec3(.46,.15,.30) * (.4 + 1.2 * f.r), smoothstep(.45, .54, b.r + .12 * (f.g - .47)) * .85);                 // coralline crust
    lime = mix(lime, vec3(.82,.30,.05) * (.45 + 1.1 * f.g), smoothstep(.545, .58, b.g + .16 * (f.r - .47)) * (1. - up) * .9);   // orange sponge
    lime = mix(lime, vec3(.20,.25,.075) * (.35 + 1.5 * f.r), up * smoothstep(.47, .58, b.g + .2 * f.g - .05) * .7);              // turf on the ledges
    diffuseColor.rgb = lime * (.35 + .75 * shade) * mix(1., .45 + 1.17 * fine, nr);`, normal: 'normal = normalize(normal - (viewMatrix * vec4(gG * .15, 0.)).xyz);' }, .03), mRock = mkRock('rock', 1), mArch = mkRock('arch', .64), mPeak = mkRock('peak', 1.45);
  const mFan = mk('fan', { roughness: .6, side: THREE.DoubleSide }, SWAY.fan, { glow: thin + 'outgoingLight += diffuseColor.rgb * vMv * uBio * vec3(.35,.25,.75);' });
  const mAnem = mk('anem', { roughness: .42 }, SWAY.anem, { glow: thin + 'outgoingLight += diffuseColor.rgb * smoothstep(1.2, 2., vMv) * uBio * vec3(3.2,2.2,3.4);' }, .3);
  const mSpon = mk('sponge', { roughness: .85, side: THREE.DoubleSide }, '', { color: 'diffuseColor.rgb *= .45 + 1.15 * tf(vec2(vOW.x + vOW.z, vOW.y) * 9.);', glow: thin }), mGrass = mk('grass', { roughness: .55, side: THREE.DoubleSide }, SWAY.grass, { glow: thin });
  const mSmall = mk('small', { roughness: .5 }, '', {}, .25), mFish = mk('fish', { roughness: .30 }, SWAY.fish, { glow: 'outgoingLight += diffuseColor.rgb * uBio * .25;' }, .7);

  const o3 = new THREE.Object3D(), tint = new THREE.Color(), UP = V3(0, 1, 0), qa = new THREE.Quaternion();
  function place(m, i, q) { o3.position.set(q.x, q.y, q.z); if (q.n) { o3.quaternion.setFromUnitVectors(UP, q.n); o3.quaternion.multiply(qa.setFromAxisAngle(UP, q.ry || 0)); } else o3.rotation.set(q.rx || 0, q.ry || 0, q.rz || 0, 'YXZ'); const s = q.s || 1; o3.scale.set(s * (q.sx || 1), s * (q.sy || 1), s * (q.sz || 1)); o3.updateMatrix(); m.setMatrixAt(i, o3.matrix); }
  function inst(parent, geo, mat, list, shadow = true) { const m = new THREE.InstancedMesh(geo, mat, list.length); list.forEach((q, i) => { place(m, i, q); m.setColorAt(i, tint.set(q.c || '#ffffff')); }); m.castShadow = shadow; m.receiveShadow = true; m.frustumCulled = false; if (mat.userData.depth) m.customDepthMaterial = mat.userData.depth; parent.add(m); m.updateMatrixWorld(true); return m; }

  // ---------- rock: walls left and right, a sea arch behind, pinnacles in the haze ----------
  const r = rng(404), on = (x, z, s, o = {}) => ({ x, z, s, y: groundY(x, z) + s * (o.sy || 1) * .28, ry: r() * TAU, ...o }), rg = [ledgeGeo(3, 17), ledgeGeo(8, 15), ledgeGeo(5, 5)];
  const RK = [
    [on(-5.6, -7.4, 2.7, { sy: 1.55, ry: .4 }), on(5.9, -9.4, 2.9, { sy: 1.15, ry: 2.2 }), on(-8.5, -14, 4.0, { sy: 1.5 }), on(3.6, -14.5, 1.7, { sy: .8 }), on(12, -20, 5, { sy: 1.5 }), on(-15, -24, 6, { sy: 1.5 })],
    [on(4.7, -5.9, 1.5, { sy: .85, ry: 1.0 }), on(-3.9, -5.0, 1.05, { sy: .75, ry: 5 }), on(-2.9, -10.8, 1.5, { sy: .62 }), on(8.8, -13.5, 3.4, { sy: 1.6 }), on(-6.8, -2.0, 1.6, { sy: .8 }), on(6.6, -1.8, 1.6, { sy: .8 })],
    [on(-3.3, -3.7, .45), on(3.5, -4.0, .5), on(2.4, -6.6, .6), on(-1.6, -7.4, .5), on(.9, -11.5, .9), on(-2.2, 5.0, .38), on(2.3, 5.2, .42), on(.2, -16, 1.0), on(-4.6, .6, .7), on(4.6, .9, .6)]];
  for (let i = 0; i < 30; i++) { const a = (r() * 2 - 1) * 1.1, d = 7 + 22 * r(), x = Math.sin(a) * d, z = -Math.cos(a) * d; if (Math.abs(x) > 1.5) RK[2].push(on(x, z, .22 + .7 * r() * r(), { sy: .8 })); }
  const rocks = RK.map((l, i) => inst(reef, rg[i], mRock, l)); rocks.forEach((m, i) => { m.renderOrder = [-2, -3, -4][i]; m.castShadow = m.receiveShadow = false; });
  const arch = new THREE.Mesh(archGeo(), mArch); arch.scale.set(7.4, 8.6, 7.4); arch.position.set(.6, FLOOR - 1.6, -25); arch.rotation.y = -.16; arch.frustumCulled = false; arch.renderOrder = .5; // the arch stays out: headlines need calm water behind them

  // ---------- planting: cast rays so everything grows out of real rock ----------
  const rc = new THREE.Raycaster(), im = new THREE.Matrix4(), hits = (o, d) => { rc.set(o, d); const h = rc.intersectObjects(rocks, false)[0]; if (!h) return null; h.object.getMatrixAt(h.instanceId, im); return { p: h.point, n: h.face.normal.clone().transformDirection(im) }; };
  function grow(x, y, z, s, o = {}, up = .5) { // y = null: drop from above; otherwise push in from the camera side
    const h = y === null ? hits(V3(x, 14, z), V3(0, -1, 0)) : hits(V3(x, y, 3), V3(0, 0, -1)), g = groundY(x, z);
    if (y !== null && (!h || h.p.z > -3.4)) return null; if (!h || (y === null && h.p.y < g)) return { x, y: g - .02, z, s, n: UP, ry: r() * TAU, ...o };
    const n = h.n.lerp(UP, up).normalize(); return { x: h.p.x - n.x * .03 * s, y: h.p.y - .05 * s, z: h.p.z - n.z * .03 * s, s, n, ry: r() * TAU, ...o };
  }
  const L_ = a => a.filter(Boolean), VIO = '#b03cc8', CRI = '#e03058', GLD = '#ffb52e', ORA = '#ff7a2a';
  inst(reef, fanGeo(5), mFan, L_([grow(-3.7, null, -5.0, 1.5, { c: GLD, ry: .5 }, .9), grow(4.1, null, -5.8, 2.1, { c: CRI, ry: -.35 }, .9), grow(5.2, null, -6.6, 1.7, { c: VIO, ry: .1 }, .9), grow(4.4, .2, 0, 1.9, { c: GLD, ry: -.2 }, .8), grow(-2.7, null, -10.6, 1.9, { c: ORA, ry: .3 }, .9), grow(3.3, null, -14.2, 2.5, { c: VIO, ry: -.3 }, .9)]));
  inst(reef, anemoneGeo(2), mAnem, L_([[-3.0, -4.2, 1.1], [-4.0, -4.6, .9], [3.7, -4.6, 1.15], [4.3, -5.0, .95], [2.4, -6.4, .9], [-1.6, -7.3, .8], [-3.4, -3.7, .7], [5.4, -5.2, 1.1], [-2.5, -10.2, 1.0], [-2.15, 5.0, .62], [2.35, 5.2, .66], [.9, -11.2, 1.1]].map(([x, z, s], i) => grow(x, null, z, s, { c: ['#d8ffb0', '#c8f0ff', '#ffe8b8'][i % 3] }, .7))));
  inst(reef, spongeGeo(4), mSpon, L_([[-4.4, -5.6, 1.2, GLD], [-3.6, -5.6, .8, ORA], [3.2, -5.2, .8, GLD], [5.0, -7.2, 1.3, ORA], [-2.4, -4.4, .5, ORA], [2.9, -7.0, .8, GLD], [-3.3, -10.4, 1.2, GLD], [4.1, -13.8, 1.5, ORA], [-6, -6.0, 1.5, '#ff9ac0'], [6.2, -7.8, 1.5, GLD]].map(([x, z, s, c]) => grow(x, null, z, s, { c }, .8))));
  const gr = []; for (const [cx, cz, n, R] of [[-3.0, -8.6, 26, 1.5], [3.4, -9.2, 24, 1.3], [-5, -3.6, 14, 1.0], [5.2, -3.6, 14, .9], [.2, -14, 26, 2.6], [-6, -18, 26, 3], [6, -17.5, 26, 3]]) for (let i = 0; i < n; i++) { const a = r() * TAU, d = R * Math.sqrt(r()), x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d; gr.push({ x, z, y: groundY(x, z) - .04, s: .9 + .8 * r(), ry: r() * TAU, c: ['#ffffff', '#d8ffc0', '#c0f0d8'][(r() * 3) | 0] }); }
  inst(reef, grassGeo(6), mGrass, gr, false);
  inst(reef, urchinGeo(), mSmall, L_([[-2.6, -4.6, .8], [3.0, -4.7, .85], [-3.7, -4.3, .8], [4.9, -4.9, .9], [1.7, 5.4, .5], [-1.4, -5.8, .7], [2.0, -5.3, .7]].map(([x, z, s]) => grow(x, null, z, s, {}, .6))));
  inst(reef, starGeo(), mSmall, L_([[-1.5, 4.6, .8, '#ff4a2a'], [2.9, -3.7, .9, '#ff6a2a'], [-4.2, -5.2, .9, '#ff3a3a'], [1.0, -5.0, .8, '#ffa030'], [4.6, -5.4, 1, '#ff4060']].map(([x, z, s, c]) => grow(x, null, z, s, { c }, .1))));

  // ---------- fish: [x, y, z, heading, speed, size, colour] at the middle of each look ----------
  const FA = [], FB = [], school = (out, n, cx, cy, cz, R, h, v, s, cols, seed) => { const q = rng(seed); for (let i = 0; i < n; i++) { const a = q() * TAU, b = Math.acos(2 * q() - 1), d = Math.cbrt(q()); out.push({ x: cx + R * 1.5 * d * Math.sin(b) * Math.cos(a), y: cy + R * .62 * d * Math.cos(b), z: cz + R * d * Math.sin(b) * Math.sin(a), h: h + (q() - .5) * .3, v: v * (.85 + .3 * q()), s: s * (.75 + .5 * q()), c: cols[(q() * cols.length) | 0], p: q() * TAU }); } };
  school(FA, 12, 2.9, -1.5, -8, 1.0, PI + .15, .42, .46, ['#ff7a3a', '#ff9a50', '#ff5f7a'], 1); school(FA, 11, -3.2, -1.4, -8.5, 1.0, -.1, .38, .48, ['#ffd23a', '#ffb02a'], 2); school(FA, 6, -2.9, -2.0, -4.9, .7, .2, .22, .34, ['#5a6cff', '#7a50ff'], 4); school(FA, 5, 3.1, -2.0, -5.0, .6, PI, .2, .32, ['#ffd23a', '#ff8a3a'], 6);
  const fa = inst(reef, fishGeo(), mFish, FA, false); reef.children.forEach(m => { if (m.material === mSmall || m.material === mAnem || m.material === mFan || m.material === mSpon) m.castShadow = m.receiveShadow = false; }); fa.receiveShadow = false;
  function swim(m, l, s, part = 1) { l.forEach((f, i) => { const a = f.h + .16 * Math.sin(s * .5 + f.p); place(m, i, { x: f.x * part + Math.cos(f.h) * f.v * s + .10 * Math.sin(s * .9 + f.p), y: f.y + .10 * Math.sin(s * .7 + f.p * 2), z: f.z - Math.sin(f.h) * f.v * s, s: f.s, ry: a, rz: .08 * Math.cos(s * .7 + f.p * 2) }); }); m.instanceMatrix.needsUpdate = true; }
  // the pale flat rock in the clear middle, where the blob lands and the polyp grows
  const lg = ledgeGeo(12, 24, .7), lp = lg.attributes.position; for (let i = 0; i < lp.count; i++) { const y = lp.getY(i); if (y > .3) lp.setY(i, .3 + (y - .3) * .10); } lg.computeVertexNormals();
  const seatRock = inst(reef, lg, mRock, [{ x: 0, y: -3.72, z: 0, s: 1.5, sx: 1.05, sy: .95, sz: .9, ry: .7 }]); seatRock.renderOrder = -5;
  rc.set(V3(0, 3, 0), V3(0, -1, 0)); const seat = rc.intersectObject(seatRock, false)[0].point.clone();

  const specks = motes({ n: 380, box: [20, 16, 26], at: [0, 1, -4], vel: [.14, .10, .04], size: 120, max: 30, seed: 3 }), bokeh = motes({ n: 46, box: [20, 17, 15], at: [0, 0, -13], vel: [.10, .16, .02], size: 1500, max: 110, seed: 9, disc: 1, wob: .5 }); scene.add(specks.mesh, bokeh.mesh);
  const key = new THREE.DirectionalLight(0xffffff, 3); key.castShadow = true; key.shadow.mapSize.set(768, 768); key.shadow.bias = -.0008; key.shadow.normalBias = .045; key.shadow.radius = 5; Object.assign(key.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 2, far: 46 });
  const rim = new THREE.DirectionalLight(0xffffff, 1), hemi = new THREE.HemisphereLight(0xffffff, 0, 1); scene.add(key, key.target, rim, rim.target, hemi);
  // k: 0 open .. 1 reef; showReef: draw the seabed; f: where shadows are centred
  function update(t, { k = 0, showReef = false, f = null, swimT = t, part = 1 } = {}) {
    const m = look(k); if (f) focus.copy(f); else focus.set(0, 0, 0);
    
    U.uT.value = t; U.uD.value.set(...m.deep); U.uM.value.set(...m.mid); U.uU.value.set(...m.up); U.uS.value.set(...m.sun); U.uH.value.set(...m.halo); U.uFog.value = m.fog; U.uCa.value = m.caus; U.uRay.value.set(...m.ray); U.uSurf.value.set(...m.surf); U.uVeil.value = m.veil; U.uDim.value = m.dim; U.uBio.value = m.bio; caus.update(t);
    key.position.copy(focus).addScaledVector(SUN, 24); key.target.position.copy(focus); key.color.setRGB(...m.key); key.intensity = m.keyI; rim.position.copy(focus).add(V3(4.5, 5, -9)); rim.target.position.copy(focus); rim.color.setRGB(...m.rim); rim.intensity = m.rimI; hemi.color.setRGB(...m.hemi); hemi.groundColor.setRGB(...m.hemiG); hemi.intensity = m.hemiI;
    const lum = (m.mid[0] + m.mid[1] + m.mid[2]) * 1.8; for (const [q, e, lo] of env) q.envMapIntensity = e * Math.max(lo, .2 + lum); scene.fog.color.setRGB(...m.mid); scene.fog.density = m.air;
    reef.visible = showReef; if (showReef) swim(fa, FA, swimT, part); specks.set(m.moteW, m.mote); bokeh.set(m.bokW, m.bok);
  }
  update(0, { showReef: true });
  return { scene, update, seat, reef };
}
