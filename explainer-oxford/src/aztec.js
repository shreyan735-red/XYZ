// One lake, three ages: a misty marsh island, the founding and growth of Tenochtitlan, and its fall at dusk.
// World: y up, water at y = 0, camera looks roughly down -z (east), so north (Tlaloc) is on the left. Everything is a pure function of t.
import { THREE, TL, W, H, PI, TAU, clamp, lerp, prog, eio, esin, eout, cityGrow, rng, NOISE } from './core.js';

const FOV = 50, F = H / 2 / Math.tan(FOV * PI / 360), CUT = 17.75;
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const smooth = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
const smoother = k => k * k * k * (k * (k * 6 - 15) + 10);
const spr = x => { x = clamp(x); return (1 - Math.exp(-6 * x) * Math.cos(7.5 * x)) / (1 - Math.exp(-6) * Math.cos(7.5)); };

// ---------- CPU noise ----------
const h2 = (x, y) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function n2(x, y) { const i = Math.floor(x), j = Math.floor(y); let a = x - i, b = y - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); return lerp(lerp(h2(i, j), h2(i + 1, j), a), lerp(h2(i, j + 1), h2(i + 1, j + 1), a), b); }
function fb2(x, y, o = 5) { let s = 0, a = 0.5; for (let i = 0; i < o; i++) { s += a * n2(x, y); x = x * 2.03 + 11.3; y = y * 2.03 + 5.7; a *= 0.5; } return s; }
const ridged = (x, y, o = 5) => { let s = 0, a = 0.5; for (let i = 0; i < o; i++) { const v = 1 - Math.abs(2 * n2(x, y) - 1); s += a * v * v; x = x * 2.1 + 3.1; y = y * 2.1 + 9.2; a *= 0.5; } return s; };
function noiseTexture() { // R, G = two tileable fbm channels, BA = gradient of R; 8 cells per tile
  const N = 512, d = new Float32Array(N * N * 4), wrap = (i, p) => ((i % p) + p) % p;
  const pn = (x, y, per, s) => { const i = Math.floor(x), j = Math.floor(y); let a = x - i, b = y - j; a = a * a * a * (a * (a * 6 - 15) + 10); b = b * b * b * (b * (b * 6 - 15) + 10); const i0 = wrap(i, per) + s, i1 = wrap(i + 1, per) + s, j0 = wrap(j, per), j1 = wrap(j + 1, per); return lerp(lerp(h2(i0, j0), h2(i1, j0), a), lerp(h2(i0, j1), h2(i1, j1), a), b); };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) for (let c = 0; c < 2; c++) { let s = 0, a = 0.5, per = 8; for (let o = 0; o < 5; o++) { s += a * pn(x / N * per, y / N * per, per, 1000 * (c * 7 + o + 1)); a *= 0.5; per *= 2; } d[(y * N + x) * 4 + c] = s; }
  const at = (x, y) => d[(((y + N) % N) * N + ((x + N) % N)) * 4], k = N / 16;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const o = (y * N + x) * 4; d[o + 2] = (at(x + 1, y) - at(x - 1, y)) * k; d[o + 3] = (at(x, y + 1) - at(x, y - 1)) * k; }
  const h = new Uint16Array(d.length); for (let i = 0; i < d.length; i++) h[i] = THREE.DataUtils.toHalfFloat(d[i]);
  const t = new THREE.DataTexture(h, N, N, THREE.RGBAFormat, THREE.HalfFloatType); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}

// ---------- light of each age (linear HDR) ----------
const LIGHT = {
  dawn: { zen: [.050, .068, .135], mid: [.21, .185, .26], hor: [.98, .52, .29], glow: [1.0, .50, .20], haze: [.44, .285, .275], sun: [1.0, .66, .42], sunI: 2.5, up: [.40, .44, .62], dn: [.22, .16, .13], hemi: 1.25, dir: [-.42, .40, -.80], sky: [-.055, .050, -1], deep: [.040, .062, .095], hk: .0024, disc: 1 },
  day: { zen: [.020, .080, .235], mid: [.075, .215, .44], hor: [.52, .66, .74], glow: [.30, .26, .16], haze: [.34, .47, .58], sun: [1.0, .87, .66], sunI: 4.7, up: [.42, .54, .76], dn: [.36, .29, .20], hemi: 1.0, dir: [-.62, .70, .48], sky: [-.7, .7, -.6], deep: [.010, .105, .125], hk: .00088, disc: 0 },
  dusk: { zen: [.030, .012, .030], mid: [.150, .030, .036], hor: [.85, .20, .070], glow: [.95, .26, .06], haze: [.300, .080, .058], sun: [1.0, .30, .12], sunI: 1.9, up: [.27, .15, .32], dn: [.24, .075, .045], hemi: .80, dir: [-.80, .30, .50], sky: [-.16, .015, -1], deep: [.012, .010, .018], hk: .0021, disc: 0 },
};
const U = { uN: { value: null }, uT: { value: 0 }, uG: { value: 0 }, uFall: { value: 0 }, uMist: { value: 0 }, uHk: { value: 0 }, uDisc: { value: 0 } };
for (const k of ['Zen', 'Mid', 'Hor', 'Glow', 'Haze', 'Deep', 'SunC', 'Sky', 'Dir']) U['u' + k] = { value: V3(0, 0, 0) };
// burning quarters at the end: x, z, size, start
const FIRES = [[-26, -48, 1.0, .04], [27, -40, 1.05, .12], [-35, -80, 1.15, .22], [38, -78, 1.2, .0], [14, -90, .85, .34], [-40, -14, .9, .36], [56, -30, 1.0, .3]];
U.uFire = { value: FIRES.map(f => new THREE.Vector4(f[0], 2.2, f[1], 0)) };

const AIR = NOISE.split('\n')[1] + /* glsl */`

uniform sampler2D uN; uniform float uT, uG, uFall, uMist, uHk, uDisc; uniform vec3 uZen, uMid, uHor, uGlow, uHaze, uDeep, uSunC, uSky, uDir;
float tf(vec2 p){ return texture2D(uN, p * .125).r; } float tg(vec2 p){ return texture2D(uN, p * .125).g; }
vec3 air(vec3 d){
  float e = max(d.y, 0.); vec3 c = mix(uHor, uMid, smoothstep(-.02, .105, e)); c = mix(c, uZen, smoothstep(.06, .30, e));
  float a = max(dot(d, uSky), 0.); return c * mix(.80, 1.08, a * a) + uGlow * (pow(a, 60.) * .55 + pow(a, 420.) * .8) * smoothstep(.22, .02, e);
}
vec4 hazeAt(vec3 wp){ vec3 v = wp - cameraPosition; float d = length(v), a = max(dot(v / d, uSky), 0.);
  float low = exp(-max(wp.y, 0.) * .22) * uMist; return vec4(uHaze + uGlow * pow(a, 14.) * .30 + uHor * .16, 1. - exp(-d * uHk * (.75 + .9 * low))); }
`;
const SOFT = /* glsl */`
  { vec3 sc = shadowCoord.xyz / shadowCoord.w; sc.z += shadowBias; if (sc.x < 0. || sc.x > 1. || sc.y < 0. || sc.y > 1. || sc.z > 1.) return 1.;
    vec2 q = sc.xy * shadowMapSize, b = floor(q), f = q - b, px = 1. / shadowMapSize; vec3 wx = vec3(.5 * (1. - f.x) * (1. - f.x), .5 + f.x - f.x * f.x, .5 * f.x * f.x), wy = vec3(.5 * (1. - f.y) * (1. - f.y), .5 + f.y - f.y * f.y, .5 * f.y * f.y); float s = 0.;
    for (int j = 0; j < 3; j++) for (int i = 0; i < 3; i++) s += wx[i] * wy[j] * step(sc.z, unpackRGBAToDepth(texture2D(shadowMap, (b + (vec2(i, j) - 1.) + .5) * px)));
    return s; }
`;
const SHADOW = THREE.ShaderChunk.shadowmap_pars_fragment.replace(/(float getShadow\([^)]*\)\s*\{)/, '$1' + SOFT);
const FIRE = /* glsl */`uniform vec4 uFire[${FIRES.length}];
vec3 fireLight(vec3 p, vec3 n){ vec3 s = vec3(0.); for (int i = 0; i < ${FIRES.length}; i++) { vec3 d = uFire[i].xyz - p; float r2 = dot(d, d); s += uFire[i].w * (.35 + .65 * max(dot(n, d / sqrt(r2 + .01)), 0.)) / (1. + r2 * .020); } return s * vec3(1.9, .52, .10); }
`;
// lit material with cheap soft shadows, distance haze, firelight and optional growth
function lit(mat, key, { vhead = '', vert = '', vnorm = '', head = '', color = '', normal = '', post = '' } = {}) {
  mat.customProgramCacheKey = () => 'aztec-' + key;
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, mat.userData.uniforms || {});
    s.vertexShader = 'varying vec3 vWP, vWN, vFi; varying vec4 vHz;\n' + AIR + FIRE + vhead + '\n' + s.vertexShader
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + vnorm).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + vert)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 wp4 = vec4(transformed, 1.); vec3 wn3 = objectNormal;
        #ifdef USE_INSTANCING
          wp4 = instanceMatrix * wp4; wn3 = mat3(instanceMatrix) * wn3;
        #endif
        vWP = (modelMatrix * wp4).xyz; vWN = normalize(mat3(modelMatrix) * wn3); vHz = hazeAt(vWP); vFi = uFall > 0. ? fireLight(vWP, vWN) : vec3(0.);`);
    s.fragmentShader = 'varying vec3 vWP, vWN, vFi; varying vec4 vHz;\n' + AIR + head + '\n' + s.fragmentShader
      .replace('#include <shadowmap_pars_fragment>', SHADOW).replace('#include <color_fragment>', '#include <color_fragment>\n' + color)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + normal)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>\n gl_FragColor.rgb += diffuseColor.rgb * vFi;\n${post}\n gl_FragColor.rgb = mix(gl_FragColor.rgb, vHz.rgb, vHz.a);`);
  }; return mat;
}
const depthMat = (key, vhead, vert) => { const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); m.customProgramCacheKey = () => 'aztec-depth-' + key;
  m.onBeforeCompile = s => { Object.assign(s.uniforms, { uG: U.uG, uT: U.uT, uFall: U.uFall }); s.vertexShader = 'uniform float uG, uT, uFall;\n' + vhead + '\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + vert); }; return m; };

// ---------- merged geometry builder ----------
// aC = element centre x, z, base y, start of growth (0..1, below 0 = always there); aM = surface kind
const PLASTER = 0, LEAF = 1, EARTH = 2, PAINT = 3, DARK = 4;
class Builder {
  constructor() { this.p = []; this.n = []; this.c = []; this.k = []; this.m = []; this.i = []; this.nv = 0; this.el(0, 0, 0, -1); }
  el(x, z, y, d) { this.e = [x, z, y, d]; return this; }
  v(x, y, z, nx, ny, nz, c, s, m) { this.p.push(x, y, z); this.n.push(nx, ny, nz); this.c.push(c[0] * s, c[1] * s, c[2] * s); this.k.push(...this.e); this.m.push(m); return this.nv++; }
  quad(a, b, c, d, col, m = PLASTER, s0 = 1, s1 = 1) { // a, b = lower edge, c, d = upper edge, counter-clockwise from outside
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = d[0] - a[0], wy = d[1] - a[1], wz = d[2] - a[2]; let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const q = [this.v(...a, nx, ny, nz, col, s0, m), this.v(...b, nx, ny, nz, col, s0, m), this.v(...c, nx, ny, nz, col, s1, m), this.v(...d, nx, ny, nz, col, s1, m)]; this.i.push(q[0], q[1], q[2], q[0], q[2], q[3]);
  }
  // tapered box: bottom w0 x d0 at y0, top w1 x d1 at y1, top may shift; col for walls, top for the lid
  box(x, z, y0, y1, w0, d0, col, { w1 = w0, d1 = d0, top = col, m = PLASTER, mt = m, sx = 0, sz = 0, ao = .72, lid = true, rot = 0 } = {}) {
    const cr = Math.cos(rot), sr = Math.sin(rot), P = (dx, dz, y) => [x + dx * cr + dz * sr, y, z - dx * sr + dz * cr], a = w0 / 2, b = d0 / 2, c = w1 / 2, d = d1 / 2;
    const B = [P(-a, b, y0), P(a, b, y0), P(a, -b, y0), P(-a, -b, y0)], T = [P(sx - c, sz + d, y1), P(sx + c, sz + d, y1), P(sx + c, sz - d, y1), P(sx - c, sz - d, y1)];
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; this.quad(B[i], B[j], T[j], T[i], col, m, ao, 1); }
    if (lid) this.quad(T[0], T[1], T[2], T[3], top, mt);
  }
  cyl(x, z, y0, y1, r0, r1, n, col, { top = col, m = PLASTER, ao = .72, lid = true } = {}) {
    const sl = (r0 - r1) / (y1 - y0), q = 1 / Math.hypot(1, sl), base = this.nv;
    for (let i = 0; i <= n; i++) { const a = i / n * TAU, c = Math.cos(a), s = Math.sin(a); this.v(x + c * r0, y0, z + s * r0, c * q, sl * q, s * q, col, ao, m); this.v(x + c * r1, y1, z + s * r1, c * q, sl * q, s * q, col, 1, m); }
    for (let i = 0; i < n; i++) { const b = base + i * 2; this.i.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
    if (lid && r1 > .01) { const o = this.v(x, y1, z, 0, 1, 0, top, 1, m); for (let i = 0; i <= n; i++) { const a = i / n * TAU; this.v(x + Math.cos(a) * r1, y1, z + Math.sin(a) * r1, 0, 1, 0, top, 1, m); if (i) this.i.push(o, o + i + 1, o + i); } }
  }
  blob(x, y, z, rx, ry, rz, col, m = LEAF, seed = 1, seg = 9, rows = 6, rough = .3) {
    const base = this.nv; for (let j = 0; j <= rows; j++) for (let i = 0; i <= seg; i++) { const a = (i % seg) / seg * TAU, b = j / rows * PI, sy = -Math.cos(b), s = Math.sin(b), k = 1 + rough * (h2(Math.floor((i % seg) + seed * 13), j + seed * 7) - .5) * s, dx = Math.cos(a) * s, dz = Math.sin(a) * s; this.v(x + dx * rx * k, y + sy * ry * k, z + dz * rz * k, dx, sy * .8 + .15, dz, col, lerp(.45, 1.1, j / rows), m); }
    for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) { const a = base + j * (seg + 1) + i, b = a + seg + 1; this.i.push(a, b, a + 1, b, b + 1, a + 1); }
  }
  geo() { const g = new THREE.BufferGeometry(), f = (n, a, s) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, s)); f('position', this.p, 3); f('normal', this.n, 3); f('color', this.c, 3); f('aC', this.k, 4); f('aM', this.m, 1); g.setIndex(this.i); return g; }
}
const GROW_HEAD = /* glsl */`attribute vec4 aC; attribute float aM; varying float vM, vH;
float spr(float x){ return 1. - exp(-6. * x) * cos(7.5 * x); }
vec3 growV(vec3 p){ if (aC.w < 0.) return p; float k = clamp((uG - aC.w) / .17, 0., 1.); if (k <= 0.) return vec3(aC.x, -3., aC.y); float s = mix(k * k * (3. - 2. * k), 1., .0); s = k >= 1. ? 1. : spr(k); return vec3(aC.x + (p.x - aC.x) * mix(.55, 1., clamp(k * 2.2, 0., 1.)), aC.z + (p.y - aC.z) * s, aC.y + (p.z - aC.y) * mix(.55, 1., clamp(k * 2.2, 0., 1.))); }
`;
const GROW = 'transformed = growV(transformed); vM = aM; vH = position.y - aC.z;';
const cityMaterial = () => lit(new THREE.MeshLambertMaterial({ vertexColors: true }), 'city', { vhead: GROW_HEAD, vert: GROW, head: 'varying float vM, vH;',
  color: /* glsl */`vec2 q2 = abs(vWN.y) > .6 ? vWP.xz : vec2(vWP.x + vWP.z, vWP.y); float a1 = tf(q2 * 1.7), a2 = tg(q2 * 6.3), wd = 0.;
    if (vM < .5) diffuseColor.rgb *= (.80 + .22 * a1 + .18 * a2) * mix(vec3(1.), vec3(1., .93, .82), smoothstep(.5, .7, tg(q2 * .8)));
    if (vWN.y > .6 && vM < 2.5 && abs(vWP.x) < 17. && vWP.z > -34. && vWP.z < 18. && vWP.y < 1.0) { vec2 c = vec2(vWP.x / 1.9 + .5 * mod(floor(vWP.z / 1.3), 2.), vWP.z / 1.3), f = abs(fract(c) - .5), fw = fwidth(vWP.xz) + .035; float ln = max(smoothstep(.5 - fw.x, .5, f.x), smoothstep(.5 - fw.y * 1.3, .5, f.y)); diffuseColor.rgb *= (1. - .34 * ln / (1. + 9. * max(fw.x, fw.y))) * (.86 + .26 * h31(vec3(floor(c), 3.))); float bx = step(abs(abs(vWP.x) - 4.6), .22); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.42,.12,.07), bx * .55); }
    else if (vM < 1.5) { float lf = tg(vWP.xz * 5. + vWP.y * 3.7); diffuseColor.rgb *= .35 + 1.35 * lf; }
    else if (vM < 2.5) diffuseColor.rgb *= .60 + .45 * a1 + .40 * a2;
    else if (vM < 3.5) diffuseColor.rgb *= .80 + .22 * a1 + .18 * a2;
    else { wd = step(.62, fract(sin(floor(vWP.x * .7) * 12.9 + floor(vWP.z * .7) * 78.2) * 437.5)); }`,
  post: 'gl_FragColor.rgb += wd * uFall * vec3(.95, .34, .07) * .8;' });

// ---------- colours ----------
const WHITE = [.74, .68, .585], CREAM = [.66, .555, .42], OCHRE = [.56, .33, .13], RED = [.46, .062, .038], BLUE = [.045, .235, .44], TEAL = [.05, .32, .33], ROOF = [.50, .42, .32], DOOR = [.035, .024, .018], STONE = [.30, .26, .22], SOIL = [.105, .068, .040], PATH = [.47, .385, .28], GREEN = [.085, .185, .038], GREEN2 = [.17, .27, .05], WOOD = [.17, .095, .05], THATCH = [.40, .28, .12];

// ---------- Templo Mayor: one pyramid, two stairways, two shrines ----------
const TEMPLE = { x: 0, z: -17, y: .55 };
function templeGeometry() {
  const b = new Builder(), T = 4, TH = 3.3, W0 = 27, D0 = 18, R = 1.35, top = T * TH;
  for (let i = 0; i < T; i++) { // terraces with a slight batter, a painted cornice and a row of discs
    const w = W0 - i * R * 2, d = D0 - i * R * 2, y = i * TH;
    b.box(0, 0, y, y + TH - .62, w, d, WHITE, { w1: w - .7, d1: d - .7, lid: false, ao: .70 });
    b.box(0, 0, y + TH - .62, y + TH, w - .25, d - .25, CREAM, { ao: .95, top: [.60, .53, .43] });
    for (const s of [-1, 1]) { const c = s < 0 ? BLUE : RED, hw = (w - .25) / 2; b.box(s * hw / 2, 0, y + TH - .50, y + TH - .17, hw, d - .13, c, { m: PAINT, lid: false, ao: 1 });
      b.box(s * (hw + .06), 0, y + TH - .50, y + TH - .17, .12, d - .2, c, { m: PAINT, lid: false, ao: 1 });
      for (let x = 6.7; x < w / 2 - .7; x += 1.25) b.box(s * x, d / 2 - .22, y + 1.05, y + 1.60, .55, .30, c, { m: PAINT, ao: 1 }); }
  }
  // stairways, split by a double balustrade in the middle
  const z0 = D0 / 2 + 4.1, z1 = D0 / 2 - (T - 1) * R - .5, N = 34, SW = 4.3;
  for (const s of [-1, 1]) {
    const cx = s * 3.35, c = s < 0 ? BLUE : RED;
    for (let i = 0; i < N; i++) { const y = top * i / N, y2 = top * (i + 1) / N, z = lerp(z0, z1, i / N), zb = lerp(z0, z1, (i + 1) / N); const f = [.70, .63, .53];
      b.quad([cx - SW / 2, y, z], [cx + SW / 2, y, z], [cx + SW / 2, y2, z], [cx - SW / 2, y2, z], f, PLASTER, .60, .88); b.quad([cx - SW / 2, y2, z], [cx + SW / 2, y2, z], [cx + SW / 2, y2, zb], [cx - SW / 2, y2, zb], f, PLASTER, 1.12, 1.0); }
    for (const e of [-1, 1]) { // sloping balustrades with an upright block near the top and a serpent head at the foot
      const x = cx + e * (SW / 2 + .42), h = .75, w = .84, k = .84, zt = lerp(z0, z1, k), yt = top * k, L = x - w / 2, Q = x + w / 2, zf = z0 + .5;
      b.quad([L, 0, zf], [Q, 0, zf], [Q, h, zf], [L, h, zf], WHITE, PLASTER, .7, 1); b.quad([L, h, zf], [Q, h, zf], [Q, yt + h, zt + .5], [L, yt + h, zt + .5], WHITE, PLASTER, 1, 1);
      b.quad([L + .18, h + .03, zf - .0], [Q - .18, h + .03, zf], [Q - .18, yt + h + .03, zt + .5], [L + .18, yt + h + .03, zt + .5], c, PAINT);
      for (const [X, d] of [[L, -1], [Q, 1]]) { const p = [[X, 0, zf], [X, h, zf], [X, yt + h, zt + .5], [X, yt - 1.5, zt - 1]]; d > 0 ? b.quad(p[0], p[3], p[2], p[1], CREAM, PLASTER, .7, .9) : b.quad(p[3], p[0], p[1], p[2], CREAM, PLASTER, .7, .9); }
      b.box(x, (zt + z1) / 2 + .1, yt - .6, top + .55, w, Math.abs(zt - z1) + 1.0, WHITE, { ao: .9 }); b.box(x, (zt + z1) / 2 + .1, top - .1, top + .28, w + .08, Math.abs(zt - z1) + 1.08, c, { m: PAINT, lid: false, ao: 1 });
      b.blob(x, .42, zf + .55, .46, .42, .75, s < 0 ? TEAL : OCHRE, PAINT, 3, 8, 6, .12); b.box(x, zf + 1.1, .16, .34, .62, .5, WHITE, { m: PAINT }); b.blob(x - .26, .78, zf + .5, .13, .13, .13, WHITE, PAINT, 2, 6, 4, 0); b.blob(x + .26, .78, zf + .5, .13, .13, .13, WHITE, PAINT, 2, 6, 4, 0);
    }
  }
  // shrines: Tlaloc blue-and-white on the left, Huitzilopochtli red-and-white on the right
  const sz = -1.6, sd = 5.4, sw = 5.5;
  for (const s of [-1, 1]) {
    const x = s * 3.55, c = s < 0 ? BLUE : RED, zf = sz + sd / 2, wh = [.80, .76, .68];
    b.box(x, sz, top, top + .45, sw + .6, sd + .7, CREAM);
    b.box(x, sz, top + .45, top + 3.4, sw, sd, s < 0 ? wh : c, { m: PAINT, ao: .8 });
    if (s < 0) for (let i = 0; i < 9; i++) { const X = x - sw / 2 + (i + .5) * sw / 9; if (Math.abs(X - x) > .95 && i % 2 === 0) b.box(X, zf + .05, top + .45, top + 3.4, sw / 9, .12, BLUE, { m: PAINT, ao: .85 }); }
    else for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const X = x + (i < 2 ? -1 : 1) * (1.5 + (i % 2) * .85); b.box(X, zf + .05, top + .8 + j * .68, top + 1.12 + j * .68, .34, .12, wh, { m: PAINT, ao: 1 }); }
    for (let j = 0; j < 4; j++) { const Z = sz - sd / 2 + .7 + j * 1.35; b.box(x + s * (sw / 2 + .04), Z, top + .5, top + 3.4, .1, .55, s < 0 ? BLUE : wh, { m: PAINT }); }
    b.box(x, zf + .06, top + .45, top + 2.75, 1.75, .2, DOOR, { m: PAINT }); for (const e of [-1, 1]) b.box(x + e * 1.05, zf + .14, top + .45, top + 2.95, .34, .34, s < 0 ? TEAL : OCHRE, { m: PAINT }); b.box(x, zf + .14, top + 2.75, top + 3.08, 2.45, .36, s < 0 ? wh : wh, { m: PAINT });
    // steep roof with coloured bands and a crest of merlons
    let w = sw + .7, d = sd + .6, y = top + 3.4; for (let i = 0; i < 4; i++) { const h = [.42, .85, .42, .85][i], w1 = w - (i ? .42 : .1), d1 = d - (i ? .95 : .2); b.box(x, sz, y, y + h, w, d, i % 2 ? c : wh, { w1, d1, m: PAINT, ao: .88 }); y += h; w = w1; d = d1; }
    for (let i = 0; i < 6; i++) { const X = x - w / 2 + (i + .5) * w / 6; s < 0 ? b.cyl(X, sz + d / 2 - .25, y, y + .62, .30, .12, 6, i % 2 ? wh : BLUE, { m: PAINT }) : b.box(X, sz + d / 2 - .25, y, y + .62, .30, .3, i % 2 ? wh : RED, { m: PAINT, w1: .56 }); }
  }
  for (const s of [-1, 1]) { b.cyl(s * 7.6, 3.6, top, top + .7, .32, .5, 8, OCHRE, { m: PAINT, top: [.1, .05, .02] }); b.cyl(0, 3.9, top, top + .8, .4, .28, 8, STONE); }
  return b.geo();
}

// ---------- city ----------
const COLS = [[5.6, 17.4], [20, 31.8], [34.4, 46.2], [48.8, 60.6]], ROWS = []; for (let z = -92; z < 76; z += 14.4) ROWS.push([z + 1.2, z + 13.0]);
const PRE = { x: 17.4, z0: -34.4, z1: 18.4 };            // sacred precinct
const inCity = (x, z) => { const a = Math.abs(x) / 62, b = (z + 10) / 74; return Math.pow(a, 2.6) + Math.pow(Math.abs(b), 2.6); };
const delayAt = (x, z, r) => .04 + .74 * clamp(Math.hypot(x, z + 12) / 98) + .05 * r;
const MARKET = [20, 31.8];
const NORTH = [-47.5, -78, -126, -352], SOUTH = [47.5, -78, 112, -350]; // causeways to the far shore
const nearRoad = (x, z) => [NORTH, SOUTH].some(([a, b, c, d]) => z < -66 && Math.abs(x - lerp(a, c, (z - b) / (d - b))) < 6.5);
function cityGeometry(walk) {
  const b = new Builder(), r = rng(77), top = .55;
  const pick = a => a[Math.floor(r() * a.length)];
  function house(x, z, w, d, h, dl, big) {
    b.el(x, z, top, dl); const wall = pick([WHITE, WHITE, WHITE, CREAM, [.70, .60, .47], big ? RED : WHITE]), dado = pick([RED, OCHRE, RED, TEAL, CREAM]), dh = .42;
    b.box(x, z, top, top + dh, w + .04, d + .04, dado, { m: PAINT, lid: false, ao: .62 }); b.box(x, z, top + dh, top + h, w, d, wall, { lid: false, ao: .86 });
    const p = .16, y = top + h, yr = y - .24, L = x - w / 2, R = x + w / 2, N = z - d / 2, S = z + d / 2; // parapet rim, sunken roof
    b.quad([L, y, S], [R, y, S], [R - p, y, S - p], [L + p, y, S - p], wall); b.quad([R, y, S], [R, y, N], [R - p, y, N + p], [R - p, y, S - p], wall); b.quad([R, y, N], [L, y, N], [L + p, y, N + p], [R - p, y, N + p], wall); b.quad([L, y, N], [L, y, S], [L + p, y, S - p], [L + p, y, N + p], wall);
    b.quad([L + p, yr, S - p], [R - p, yr, S - p], [R - p, yr, N + p], [L + p, yr, N + p], pick([ROOF, ROOF, [.58, .47, .35], [.44, .33, .24]]), EARTH, .8, 1);
    b.quad([L + p, yr, N + p], [R - p, yr, N + p], [R - p, y, N + p], [L + p, y, N + p], wall, PLASTER, .6, .8); b.quad([L + p, yr, S - p], [L + p, yr, N + p], [L + p, y, N + p], [L + p, y, S - p], wall, PLASTER, .6, .8);
    const dx = (r() - .5) * (w - 1.2); b.box(x + dx, S + .02, top, top + 1.05, .55, .1, DOOR, { m: DARK, ao: 1 }); b.box(x + dx, S + .06, top + 1.05, top + 1.18, .85, .16, WOOD, { m: PAINT });
    if (w > 2.6) { b.box(x + dx + (dx > 0 ? -1.15 : 1.15), S + .02, top + .72, top + 1.08, .34, .08, DOOR, { m: DARK, ao: 1 }); }
    b.box(R + .02, z + (r() - .5) * (d - 1.2), top, top + 1.0, .1, .5, DOOR, { m: DARK, ao: 1 });
    if (r() < .5) for (let i = 0; i < 2 + r() * 3; i++) b.cyl(x + (r() - .5) * (w - .9), z + (r() - .5) * (d - .9), yr, yr + .2 + r() * .22, .1 + r() * .06, .08, 6, pick([OCHRE, [.42, .17, .08], [.25, .13, .07]]), { m: PAINT });
    if (r() < .3) b.box(x + (r() - .5) * (w - 1.4), z + (r() - .5) * (d - 1.3), yr + .5, yr + .56, 1.1, .9, pick([THATCH, RED, TEAL, OCHRE]), { m: PAINT, rot: r() });
    if (big && r() < .8) { const w2 = w * .55, d2 = d * .55; b.box(x - w * .1, z - d * .12, yr, y + 1.25, w2, d2, wall, { top: ROOF, mt: EARTH, ao: .7 }); b.box(x - w * .1, z - d * .12, y + .9, y + 1.1, w2 + .06, d2 + .06, dado, { m: PAINT, lid: false, ao: 1 }); }
  }
  const tree = (x, z, s, dl, y = top) => { b.el(x, z, y, dl); const c = pick([GREEN, GREEN2, [.06, .15, .04], [.11, .22, .05]]); b.cyl(x, z, y, y + s * .9, .09 * s, .06 * s, 5, WOOD, { lid: false, m: PAINT }); b.blob(x, y + s * 1.35, z, s * .72, s * .62, s * .7, c, LEAF, Math.floor(r() * 99)); b.blob(x + s * .35, y + s * 1.08, z + s * .2, s * .48, s * .4, s * .46, c, LEAF, Math.floor(r() * 99), 8, 5); };
  const willow = (x, z, s, dl, y = .3) => { b.el(x, z, y, dl); b.cyl(x, z, y, y + s * .5, .07, .05, 5, WOOD, { lid: false, m: PAINT }); b.blob(x, y + s * 1.25, z, s * .27, s * .95, s * .27, pick([GREEN, [.10, .21, .045]]), LEAF, Math.floor(r() * 99), 7, 7); };
  function smallTemple(x, z, s, dl, col, col2, tiers = 3) { // single stairway, facing the viewer
    b.el(x, z, top, dl); let w = 6 * s, y = top; for (let i = 0; i < tiers; i++) { b.box(x, z, y, y + s * .95, w, w * .9, WHITE, { w1: w - .2, d1: w * .9 - .2, ao: .7 }); b.box(x, z, y + s * .70, y + s * .88, w - .02, w * .9 - .02, col, { m: PAINT, lid: false, ao: 1 }); y += s * .95; w -= 1.15 * s; }
    const z0 = z + 2.7 * s + .95 * s, z1 = z + w * .45 + .35 * s, n = 12; for (let i = 0; i < n; i++) { const ya = lerp(top, y, i / n), yb = lerp(top, y, (i + 1) / n), za = lerp(z0, z1, i / n), zb = lerp(z0, z1, (i + 1) / n), hw = s * .85; b.quad([x - hw, ya, za], [x + hw, ya, za], [x + hw, yb, za], [x - hw, yb, za], CREAM, PLASTER, .55, .8); b.quad([x - hw, yb, za], [x + hw, yb, za], [x + hw, yb, zb], [x - hw, yb, zb], CREAM, PLASTER, 1.1, 1.1); }
    for (const e of [-1, 1]) { const X = x + e * s * 1.02, hw = s * .17, q = .28 * s; b.quad([X - hw, top + q, z0 + .1], [X + hw, top + q, z0 + .1], [X + hw, y + q, z1 + .1], [X - hw, y + q, z1 + .1], col, PAINT); b.quad([X - hw, top, z0 + .1], [X + hw, top, z0 + .1], [X + hw, top + q, z0 + .1], [X - hw, top + q, z0 + .1], col, PAINT); const f = e > 0 ? X + hw : X - hw, p = [[f, top, z0 + .1], [f, top + q, z0 + .1], [f, y + q, z1 + .1], [f, y - s, z1 - .2]]; e > 0 ? b.quad(p[0], p[3], p[2], p[1], CREAM) : b.quad(p[3], p[0], p[1], p[2], CREAM); }
    const sw = w * .74; b.box(x, z - s * .25, y, y + 1.25 * s, sw, sw * .8, col2, { m: PAINT }); b.box(x, z - s * .25 + sw * .4, y, y + .95 * s, sw * .36, .12, DOOR, { m: DARK }); b.box(x, z - s * .25, y + 1.25 * s, y + 1.45 * s, sw + .25, sw * .8 + .25, WHITE, { m: PAINT }); b.box(x, z - s * .25, y + 1.45 * s, y + 2.3 * s, sw, sw * .8, col, { w1: sw * .8, d1: sw * .35, m: PAINT });
  }
  // sacred precinct: plaza, low wall, side temples, halls
  const pz = (PRE.z0 + PRE.z1) / 2, pd = PRE.z1 - PRE.z0; b.el(0, pz, -1.2, 0); b.box(0, pz, -1.2, top, PRE.x * 2, pd, STONE, { top: [.60, .53, .42], ao: .5 });
  b.el(0, pz, top, .10); for (const s of [-1, 1]) { b.box(s * (PRE.x - .5), pz, top, top + .95, .8, pd - .4, WHITE); b.box(s * (PRE.x - .5), pz, top + .55, top + .75, .84, pd - .36, RED, { m: PAINT, lid: false }); b.box(s * (PRE.x / 2 + 1.7), PRE.z1 - .6, top, top + .95, PRE.x - 4.4, .8, WHITE); b.box(s * (PRE.x / 2 + 1.7), PRE.z1 - .6, top + .55, top + .75, PRE.x - 4.36, .84, RED, { m: PAINT, lid: false }); for (let i = 0; i < 10; i++) b.box(s * (4 + i * 1.33), PRE.z1 - .6, top + .95, top + 1.35, .5, .6, CREAM); }
  smallTemple(11.8, 5.5, 1.28, .06, RED, OCHRE); smallTemple(-13.4, 12.2, .72, .11, TEAL, WHITE, 2); smallTemple(13.7, 13.4, .7, .12, OCHRE, RED, 2);
  { const x = -11.4, z = 3.4; b.el(x, z, top, .08); // round temple of the wind god
    b.box(x, z, top, top + .5, 8.2, 8.0, CREAM, { ao: .65 }); let rad = 3.75, y = top + .5; for (let i = 0; i < 3; i++) { b.cyl(x, z, y, y + 1.0, rad, rad - .12, 28, WHITE, { top: CREAM }); b.cyl(x, z, y + .68, y + .9, rad - .02, rad - .02, 28, i % 2 ? RED : TEAL, { m: PAINT, lid: false, ao: 1 }); y += 1.0; rad -= .62; }
    b.cyl(x, z, y, y + 1.5, 1.55, 1.5, 24, WHITE); b.cyl(x, z, y + .95, y + 1.2, 1.58, 1.58, 24, RED, { m: PAINT, lid: false, ao: 1 }); b.cyl(x, z, y + 1.4, y + 3.7, 2.05, .05, 24, THATCH, { m: EARTH, ao: .75 }); b.box(x, z + 1.5, y, y + 1.05, .75, .2, DOOR, { m: DARK });
    for (let i = 0; i < 10; i++) { const Y = top + .5 + 3.0 * i / 10, Z = z + 4.6 - 2.7 * i / 10; b.box(x, Z - .5, top, Y + .3, 1.7, 1.0, CREAM, { ao: .85 }); } }
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { b.el(s * 14.6, -6.5 - i * 8.8, top, .12 + i * .03); b.box(s * 15.1, -6.5 - i * 8.8, top, top + .5, 3.0, 7.6, CREAM); b.box(s * 15.3, -6.5 - i * 8.8, top + .5, top + 2.4, 2.9, 7.0, WHITE, { top: ROOF, mt: EARTH }); b.box(s * 15.3, -6.5 - i * 8.8, top + 2.0, top + 2.25, 2.95, 7.05, s < 0 ? TEAL : RED, { m: PAINT, lid: false, ao: 1 }); for (let j = 0; j < 5; j++) b.box(s * 13.84, -9.3 - i * 8.8 + j * 1.4, top + .6, top + 1.75, .1, .7, DOOR, { m: DARK }); }
  for (let i = 0; i < 90; i++) { const s = i % 2 ? 1 : -1; walk.push([s * (1 + r() * 7.5), lerp(-2.5, 16, r()), top, r() * TAU, .6 + 2.2 * r(), .07 + .12 * r()]); }
  // blocks on the canal grid
  for (const s of [-1, 1]) for (const [c0, c1] of COLS) for (const [z0, z1] of ROWS) {
    const cx = s * (c0 + c1) / 2, cz = (z0 + z1) / 2, w = c1 - c0, d = z1 - z0; if (Math.abs(cx) < PRE.x && z1 > PRE.z0 && z0 < PRE.z1) continue; const e = inCity(cx, cz); if (e > 1.02) continue;
    const dl = delayAt(cx, cz, 0); b.el(cx, cz, -1.2, dl); b.box(cx, cz, -1.2, top, w, d, STONE, { top: pick([PATH, [.52, .43, .32], [.42, .35, .25]]), mt: EARTH, ao: .4 });
    for (const q of [-1, 1]) { b.box(cx, cz + q * (d / 2 - .1), top, top + .10, w, .25, CREAM); b.box(cx + q * (w / 2 - .1), cz, top, top + .10, .25, d, CREAM); }
    for (let i = 0; i < 9; i++) { const q = i % 4, u = r() - .5; walk.push(q < 2 ? [cx, cz + (q ? 1 : -1) * (d / 2 - .55), top, PI / 2, w * .42, dl + .12] : [cx + (q > 2 ? 1 : -1) * (w / 2 - .55), cz + u, top, 0, d * .4, dl + .12]); }
    if ((s > 0 && c0 === MARKET[0] && cz > 18 && cz < 46) || (s < 0 && c0 === COLS[0][0] && cz > 18 && cz < 34)) { // market: rows of awnings
      for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) { const x = cx - 4.4 + i * 2.2, z = cz - 4.3 + j * 2.15, c = pick([RED, OCHRE, TEAL, WHITE, BLUE, [.62, .22, .06]]); b.el(x, z, top, dl + .1 + .02 * r()); const y = top + 1.05 + r() * .15, ww = 1.6, dd = 1.25; b.quad([x - ww / 2, y - .22, z + dd / 2], [x + ww / 2, y - .22, z + dd / 2], [x + ww / 2, y + .08, z - dd / 2], [x - ww / 2, y + .08, z - dd / 2], c, PAINT); b.box(x, z + dd / 2, y - .34, y - .2, ww, .04, c === WHITE ? RED : WHITE, { m: PAINT, ao: 1 }); for (const [a, q] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) b.box(x + a * ww * .47, z + q * dd * .46, top, y - .1, .06, .06, WOOD, { m: PAINT, lid: false }); b.box(x, z, top, top + .32, 1.2, .7, pick([WOOD, THATCH]), { m: PAINT, top: pick([RED, GREEN2, OCHRE, [.7, .4, .05]]) }); }
      for (let i = 0; i < 46; i++) walk.push([cx + (Math.floor(r() * 6) - 2.5) * 2.2 + (r() - .5) * .3, cz + (r() - .5) * 9, top, r() < .5 ? 0 : PI, 1.2 * r(), dl + .14]); continue;
    }
    const big = Math.hypot(cx, cz + 10) < 40 && r() < .45;
    if (big) { // walled palace around a planted court
      house(cx, cz - 3.3, 9.6, 3.0, 2.5 + r() * .5, dl + .06, true); house(cx - 3.6, cz + 1.1, 2.6, 5.2, 1.9, dl + .08); house(cx + 3.6, cz + 1.1, 2.6, 5.2, 1.9, dl + .1); house(cx - 2.9, cz + 4.4, 3.4, 1.5, 1.5, dl + .11); house(cx + 2.9, cz + 4.4, 3.4, 1.5, 1.5, dl + .12); tree(cx - .8, cz + .6, 1.25, dl + .12); tree(cx + 1.1, cz + 1.6, 1.05, dl + .13); continue;
    }
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      const x = cx + (i - 1) * 3.45 + (r() - .5) * .3, z = cz + (j - 1) * 3.45 + (r() - .5) * .3, q = r(), dd = dl + .05 + .07 * r();
      if (e > .55 && q < .22) { b.el(x, z, top, dd); b.box(x, z, top, top + .16, 2.9, 2.9, SOIL, { m: EARTH }); for (let k = 0; k < 4; k++) b.box(x - 1.05 + k * .7, z, top + .1, top + .42, .4, 2.6, pick([GREEN, GREEN2, [.20, .30, .05]]), { m: LEAF, w1: .2 }); continue; }
      if (q < .32) { tree(x + (r() - .5), z + (r() - .5), 1.0 + r() * .5, dd); if (r() < .6) tree(x + 1, z - .9, .8 + r() * .3, dd); continue; }
      house(x, z, 2.2 + r() * .95, 2.2 + r() * .95, 1.45 + r() * .85 + (r() < .15 ? .9 : 0), dd);
    }
  }
  // chinampas: long planted plots between narrow canals, all round the city
  for (let gx = -96; gx <= 96; gx += 5.2) for (let gz = -104; gz < 98; gz += 17) {
    const e = inCity(gx, gz + 8), x = gx, z = gz + 8 + (h2(gx + 300, 3) - .5) * 5; if (e < 1.42 || e > 3.3 + 2.2 * (h2(gx * 7 + 900, gz * 3 + 700) - .5) || Math.abs(x) < 7 || nearRoad(x, z - 6) || nearRoad(x, z + 6)) continue; if (Math.abs(x) < 62 && inCity(Math.max(Math.abs(gx) - 7, 0), z - Math.sign(z) * 9) < 1.02) continue;
    const L = 13.2, w = 3.3, dl = delayAt(x, z, r()); b.el(x, z, -1, dl); b.box(x, z, -1, .30, w, L, [.13, .085, .05], { top: SOIL, m: EARTH, w1: w - .25, d1: L - .25 });
    const crop = pick([GREEN, GREEN2, [.24, .31, .045], [.075, .20, .06], [.62, .26, .025]]); b.el(x, z, .28, dl + .05); for (let k = 0; k < 4; k++) for (let j = 0; j < 3; j++) b.box(x - 1.12 + k * .75, z - L / 3 + j * L / 3, .28, .62 + .25 * h2(k + gx, j + gz), .5, L / 3 - .55, crop, { m: LEAF, w1: .26, ao: .5 });
    for (const q of [-1, 1]) if (r() < .72) willow(x + (r() - .5) * 2.4, z + q * (L / 2 - .5), 2.1 + r() * 1.3, dl + .06);
    if (r() < .2) { b.el(x, z + 4, .3, dl + .06); b.box(x, z + 4, .3, 1.35, 1.7, 1.5, CREAM, { lid: false }); b.box(x, z + 4, 1.3, 2.25, 2.2, 2.0, THATCH, { w1: .3, d1: 1.2, m: EARTH }); }
  }
  // the avenue runs into the western causeway towards the viewer; two more reach the far shores
  const road = (x0, z0, x1, z1, w, d0, d1) => { const L = Math.hypot(x1 - x0, z1 - z0), n = Math.round(L / 7), rot = Math.atan2(x1 - x0, z1 - z0); for (let i = 0; i < n; i++) { const k = (i + .5) / n, x = lerp(x0, x1, k), z = lerp(z0, z1, k), gap = i % 7 === 5; b.el(x, z, gap ? .2 : -1.2, lerp(d0, d1, k)); if (gap) { b.box(x, z, .30, .52, w - .7, L / n + .06, WOOD, { rot, m: PAINT, top: [.26, .16, .085] }); } else { b.box(x, z, -1.2, top - .02, w, L / n + .02, STONE, { rot, top: PATH, mt: EARTH, ao: .4 }); for (const s of [-1, 1]) b.box(x + s * Math.cos(rot) * (w / 2 - .15), z - s * Math.sin(rot) * (w / 2 - .15), top - .02, top + .2, .3, L / n - .1, CREAM, { rot }); } } };
  road(0, PRE.z1, 0, 300, 5.0, .16, .98 - .17); road(...NORTH, 5, .62, .82); road(...SOUTH, 5, .62, .82);
  for (let i = 0; i < 80; i++) { const s = i % 2 ? 1 : -1; walk.push([s * (.4 + r() * 1.5), 21 + 100 * r(), top, r() < .5 ? 0 : PI, 6 + 5 * r(), .5]); }
  return b.geo();
}

// ---------- people and canoes ----------
function personGeometry(b = new Builder(), x = 0, y = 0, z = 0, s = 1, robe = [1, 1, 1]) {
  const skin = [.30, .15, .08], hair = [.02, .015, .012]; b.cyl(x, z, y, y + .36 * s, .10 * s, .115 * s, 6, robe, { m: 1, ao: .7 }); b.cyl(x, z, y + .36 * s, y + .60 * s, .125 * s, .085 * s, 6, robe, { m: 1, ao: 1 }); b.blob(x, y + .70 * s, z, .078 * s, .095 * s, .078 * s, skin, 0, 1, 6, 4, 0); b.blob(x, y + .74 * s, z - .02 * s, .085 * s, .075 * s, .085 * s, hair, 0, 1, 6, 4, 0); return b;
}
function people(walk) {
  const r = rng(9), geo = personGeometry().geo(), n = walk.length, a = new Float32Array(n * 4), q = new Float32Array(n * 4), k = new Float32Array(n * 3), cols = [[.72, .66, .55], [.72, .66, .55], [.62, .52, .38], [.55, .10, .05], [.08, .30, .36], [.62, .33, .07], [.50, .20, .10]];
  walk.forEach((w, i) => { a.set([w[0], w[1], w[2], w[3]], i * 4); q.set([w[4], w[5], r() * TAU, .85 + r() * .3], i * 4); k.set(cols[Math.floor(r() * cols.length)], i * 3); });
  const g = new THREE.InstancedBufferGeometry(); g.index = geo.index; for (const n of ['position', 'normal', 'color', 'aM']) g.setAttribute(n, geo.attributes[n]); g.instanceCount = n;
  g.setAttribute('iA', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('iQ', new THREE.InstancedBufferAttribute(q, 4)); g.setAttribute('iK', new THREE.InstancedBufferAttribute(k, 3));
  const head = `attribute vec4 iA, iQ; attribute float aM; vec4 walkV(){ float w = .62 / max(iQ.x, .4), ph = uT * w + iQ.z, s = sin(ph), k = clamp((uG - iQ.y) / .1, 0., 1.) * (1. - smoothstep(.10 + .05 * iQ.z, .25 + .05 * iQ.z, uFall)); float an = iA.w + (cos(ph) < 0. ? 3.14159 : 0.); vec2 p = iA.xy + vec2(sin(iA.w), cos(iA.w)) * s * iQ.x; return vec4(p, an, k * iQ.w); }\n`;
  const vert = 'vec4 wk = walkV(); { float c = cos(wk.z), s = sin(wk.z); vec3 p = position * 1.12 * wk.w; p.y += abs(sin(uT * 5. + iQ.z * 9.)) * .03 * wk.w; transformed = vec3(wk.x + p.x * c + p.z * s, iA.z + p.y, wk.y - p.x * s + p.z * c); if (wk.w < .01) transformed.y = -5.; }';
  const mat = lit(new THREE.MeshLambertMaterial({ vertexColors: true }), 'people', { vhead: 'attribute vec3 iK; varying vec3 vK;\n' + head, vert: vert + ' vK = mix(vec3(1.), iK, aM);', head: 'varying vec3 vK;', color: 'diffuseColor.rgb *= vK;' });
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true; m.customDepthMaterial = depthMat('people', head, vert); return m;
}
function canoes() {
  const b = new Builder(), N = 10, S = 7, L = 1.75, prof = u => [.27 * Math.pow(1 - Math.pow(Math.abs(u), 2.6), .6) + .015, .16 + .17 * Math.pow(Math.abs(u), 3)], hull = [.30, .16, .075];
  for (let i = 0; i < N; i++) { const u0 = i / N * 2 - 1, u1 = (i + 1) / N * 2 - 1, [w0, h0] = prof(u0), [w1, h1] = prof(u1); const P = (u, w, h, k) => { const a = (k / S - .5) * PI; return [Math.sin(a) * w, h - Math.cos(a) * (h + .1), u * L]; };
    for (let k = 0; k < S; k++) { b.quad(P(u1, w1, h1, k + 1), P(u1, w1, h1, k), P(u0, w0, h0, k), P(u0, w0, h0, k + 1), hull, 3, .7, 1.0); }
    b.quad([-w0 * .9, h0 - .10, u0 * L], [-w1 * .9, h1 - .10, u1 * L], [w1 * .9, h1 - .10, u1 * L], [w0 * .9, h0 - .10, u0 * L], [.12, .065, .035], 3); }
  const c2 = [[.62, .54, .42], [.50, .10, .05]]; personGeometry(b, 0, .05, -.95, 1.05, c2[0]); personGeometry(b, 0, .02, .35, .8, c2[1]); for (const [z, c] of [[-.35, GREEN2], [0, [.62, .28, .04]], [.85, [.45, .20, .08]]]) b.blob(0, .22, z, .2, .15, .17, c, 3, 5, 7, 4, .2);
  b.cyl(.22, -.8, .0, 1.35, .018, .018, 4, WOOD, { lid: false });
  const mat = lit(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'canoe', { color: 'diffuseColor.rgb *= .8 + .4 * tg(vWP.xz * 3. + vWP.y);' });
  const r = rng(31), list = [], add = (x, z, dir, span, sp, dl) => list.push({ x, z, dir, span, sp, ph: r() * TAU, dl });
  for (const s of [-1, 1]) { for (let i = 0; i < 5; i++) add(s * 4.1, 26 + i * 12.5, 0, 4.2, .24, .45 + i * .06); for (const x of [18.7, 33.1, 47.5]) for (let i = 0; i < 6; i++) add(s * x + (r() - .5) * .3, -62 + i * 24, 0, 8.5, .17 + .05 * r(), .5); }
  for (let i = 0; i < 26; i++) { const a = r() * TAU, d = 112 + r() * 40; add(Math.cos(a) * d * .95, Math.sin(a) * d * 1.05, r() * TAU, 9, .12 + r() * .06, .6); } for (let i = 0; i < 10; i++) add((i % 2 ? 1 : -1) * (6 + r() * 26), 98 + i * 7.5, r() * TAU, 6, .14, .68);
  const m = new THREE.InstancedMesh(b.geo(), mat, list.length), o = new THREE.Object3D(); m.frustumCulled = false; m.castShadow = m.receiveShadow = true;
  return { mesh: m, update(t, g, fall) { list.forEach((c, i) => { const a = t * c.sp + c.ph, s = Math.sin(a), turn = smoother(clamp(.5 - Math.cos(a) * 3)) * PI, k = smooth(c.dl, c.dl + .1, g) * (1 - smooth(.15 + .3 * h2(i, 5), .4 + .3 * h2(i, 5), fall)); o.position.set(c.x + Math.sin(c.dir) * s * c.span, .02 + .02 * Math.sin(t * 1.7 + i) - (1 - k) * .3, c.z + Math.cos(c.dir) * s * c.span); o.rotation.set(0, c.dir + turn, .03 * Math.sin(t * 1.3 + i)); o.scale.setScalar(Math.max(k, 1e-4)); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }); m.instanceMatrix.needsUpdate = true; } };
}

// ---------- the marsh island ----------
const CAC = { x: 0, z: 4.6 };
function islandY(x, z) {
  const n = fb2(x * .33 + 4, z * .33 + 9, 4) - .47, q = Math.hypot(x / 10.5, (z - 1.5) / 7.2) + n * .85, m = Math.hypot(x - CAC.x, (z - CAC.z) * 1.1);
  let h = lerp(.42, -.9, smooth(.45, 1.35, q)) + (fb2(x * .9, z * .9 + 30, 4) - .47) * .38; const pool = smooth(.56, .66, fb2(x * .42 + 21, z * .55 + 2, 3)); h -= pool * .32 * smooth(2.6, 4, m);
  return h + .52 * (1 - smooth(.5, 3.1, m)) + .05 * (fb2(x * 4, z * 4, 3) - .45);
}
function buildIsland() {
  const N = 150, X = 17, Z = 13, pos = [], idx = []; for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const x = (i / N * 2 - 1) * X, z = 1.5 + (j / N * 2 - 1) * Z; pos.push(x, islandY(x, z), z); }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, b = a + N + 1; if (Math.max(pos[a * 3 + 1], pos[b * 3 + 4]) < -.45) continue; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, lit(new THREE.MeshLambertMaterial(), 'island', { head: 'float gWet;', color: /* glsl */`float s1 = tf(vWP.xz * 2.2), s2 = tg(vWP.xz * 9.), s3 = tg(vWP.xz * .9 + 3.); gWet = smoothstep(.20, .03, vWP.y + .12 * (s1 - .5));
      vec3 mud = mix(vec3(.085,.060,.040), vec3(.20,.15,.10), s1 * .6 + s2 * .4) * mix(1., .5, gWet), gr = mix(vec3(.050,.085,.022), vec3(.21,.23,.065), clamp(s2 * 1.4 - .25 + .5 * (s3 - .5), 0., 1.));
      diffuseColor.rgb = mix(mud, gr, smoothstep(.10, .26, vWP.y + .5 * (s3 - .5) + .3 * (s2 - .5)) * smoothstep(.5, .85, vWN.y));`,
    normal: 'vec2 ng = texture2D(uN, vWP.xz * 3.1 * .125).ba * .10 + texture2D(uN, vWP.zx * 11. * .125).ab * .05; normal = normalize(normal - (viewMatrix * vec4(ng.x, 0., ng.y, 0.)).xyz);',
    post: 'vec3 rv = reflect(normalize(vWP - cameraPosition), normalize(vec3(-ng.x * .4, 1., -ng.y * .4))); gl_FragColor.rgb += air(vec3(rv.x, abs(rv.y), rv.z)) * gWet * .38;' }));
  m.receiveShadow = true; m.frustumCulled = false; return m;
}
function rocks() {
  const r = rng(12), out = [], mat = lit(new THREE.MeshLambertMaterial(), 'rock', { color: /* glsl */`vec2 fp = vec2(vWP.x + vWP.z * .7, vWP.y * 1.6); float b1 = tf(fp * 2.6), b2 = tg(fp * 9.); diffuseColor.rgb = mix(vec3(.075,.068,.066), vec3(.30,.245,.20), b1 * .7 + b2 * .4 - .1) * (.55 + .8 * b2) * mix(1., .45, smoothstep(.16, .0, vWP.y));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.10,.15,.035), smoothstep(.48, .62, tg(vWP.xz * 2.4) + .25 * (vWN.y - .6)) * .7);`,
    normal: 'vec4 bb = texture2D(uN, fp * 4. * .125); normal = normalize(normal - (viewMatrix * vec4(bb.b * .16, bb.a * .16, 0., 0.)).xyz);' }), q = V3(), o = new THREE.Object3D();
  const spots = [[-.75, 5.15, .62], [.62, 5.35, .55], [.05, 5.75, .42], [-.35, 4.0, .7], [1.15, 4.6, .48], [-1.45, 4.7, .36], [-4.9, 7.3, .55], [-5.7, 6.6, .36], [4.6, 7.6, .62], [5.4, 8.1, .33], [3.3, 9.2, .26], [-2.4, 8.9, .24], [7.4, 4.2, .6], [-8.0, 2.8, .7], [1.7, 7.9, .2]];
  for (let v = 0; v < 3; v++) { const g = new THREE.IcosahedronGeometry(1, 5), p = g.attributes.position, cuts = Array.from({ length: 10 }, () => { const a = r() * TAU, z = r() * 2 - 1, k = Math.sqrt(1 - z * z); return [V3(k * Math.cos(a), z, k * Math.sin(a)), .55 + r() * .28]; });
    for (let i = 0; i < p.count; i++) { q.fromBufferAttribute(p, i); for (const [n, d] of cuts) { const k = q.dot(n) - d; if (k > 0) q.addScaledVector(n, -k * .9); } q.multiplyScalar(1 + .3 * (fb2(q.x * 2 + v * 9, q.y * 2 + q.z * 1.7, 4) - .45)); p.setXYZ(i, q.x, q.y * .75, q.z); } g.computeVertexNormals();
    const set = spots.filter((_, i) => i % 3 === v), m = new THREE.InstancedMesh(g, mat, set.length); set.forEach(([x, z, s], i) => { o.position.set(x, Math.max(islandY(x, z), -.12) + s * .12, z); o.rotation.set(r() * .5, r() * TAU, r() * .5); o.scale.set(s * (.9 + r() * .4), s * (.8 + r() * .35), s); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; out.push(m); }
  return out;
}
// reeds and grass: instanced tufts that sway, and sink as the city's edge passes over them
function tufts() {
  const mk = (n, h, w, tails, seed) => { const r = rng(seed), b = new Builder(); for (let i = 0; i < n; i++) { const a = r() * TAU, q = Math.sqrt(r()) * .34, x = Math.cos(a) * q, z = Math.sin(a) * q, l = h * (.6 + .5 * r()), lean = .12 + .38 * r() * (h > 1 ? .7 : 1.4), da = a + (r() - .5), fx = Math.cos(da) * lean * l, fz = Math.sin(da) * lean * l, sx = -Math.sin(da + r()) * w, sz = Math.cos(da + r()) * w, c = [lerp(.085, .25, r()), lerp(.15, .25, r()), .045]; const P = (k, s) => [x + fx * k * k + sx * s, l * k * (1 - .12 * k * lean), z + fz * k * k + sz * s];
      const K = [0, .35, .7, 1]; for (let j = 0; j < 3; j++) { const a0 = K[j], a1 = K[j + 1], w0 = 1 - a0 * .75, w1 = 1 - a1 * .97; const base = b.nv; for (const [k, s] of [[a0, -w0], [a0, w0], [a1, w1], [a1, -w1]]) { const p = P(k, s); b.v(p[0], p[1], p[2], fx * .4, .9, fz * .4 + .3, c, lerp(.35, 1.15, k), 0); } b.i.push(base, base + 1, base + 2, base, base + 2, base + 3); } }
    for (let i = 0; i < tails; i++) { const x = (r() - .5) * .4, z = (r() - .5) * .4, l = h * (.95 + r() * .25); b.cyl(x, z, 0, l, .012, .009, 4, [.16, .17, .06], { lid: false, m: 0 }); b.cyl(x, z, l - .30, l - .05, .038, .034, 6, [.13, .062, .028], { m: 0 }); } return b.geo(); };
  const vhead = 'attribute vec2 iS;\n', vert = '{ float k = 1. - smoothstep(iS.x, iS.x + .12, uG); transformed *= k; float a = position.y * position.y; transformed.x += a * .05 * sin(uT * 1.5 + iS.y) + a * .018 * sin(uT * 3.7 + iS.y * 3.); transformed.z += a * .03 * cos(uT * 1.2 + iS.y); if (k <= 0.) transformed.y = -9.; }';
  const mat = lit(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'reed', { vhead, vert, post: 'gl_FragColor.rgb += diffuseColor.rgb * uSunC * (.25 + 1.2 * pow(max(dot(normalize(vWP - cameraPosition), uDir), 0.), 2.)) * .8;' });
  mat.shadowSide = THREE.DoubleSide; const r = rng(55), reeds = [], grass = [], o = new THREE.Object3D(); let guard = 0;
  while (reeds.length < 250 && guard++ < 30000) { const x = (r() * 2 - 1) * 13, z = 1.5 + (r() * 2 - 1) * 9.5, y = islandY(x, z); if (y > .12 || y < -.28 || fb2(x * .5 + 7, z * .5, 2) < .34) continue; if (z > 6.2 && Math.abs(x) < 3.4 && r() < .93) continue; if (Math.hypot(x + 2.75, z - 9.1) < 1.1 || Math.hypot(x - 3.1, z - 9.2) < 1) continue; reeds.push([x, Math.max(y, -.2) - .03, z, .72 + r() * .55, .02 + .1 * r()]); }
  for (const [cx, cz, rx, rz, n] of [[-24, -22, 8, 2, 46], [21, -34, 10, 2.4, 54], [-13, -58, 14, 3, 50], [38, -80, 16, 3, 40], [-48, -76, 16, 3, 40], [3.0, 14.2, .4, .35, 5], [-3.7, 14.9, .5, .4, 6], [4.9, 12.2, .7, .4, 6]]) for (let i = 0; i < n; i++) { const a = r() * TAU, q = Math.sqrt(r()); reeds.push([cx + Math.cos(a) * q * rx, -.06, cz + Math.sin(a) * q * rz, (cz > 10 ? .75 : 1) + r() * (cz > 10 ? .3 : .7), cz > 10 ? .0 : delayAt(cx, cz, 0) - .06]); }
  guard = 0; while (grass.length < 420 && guard++ < 30000) { const x = (r() * 2 - 1) * 10, z = 1.5 + (r() * 2 - 1) * 8, y = islandY(x, z); if (y < .16) continue; grass.push([x, y - .02, z, .6 + r() * .7, Math.hypot(x, z - CAC.z) < 2.2 ? 9 : .02 + .08 * r()]); }
  return [[reeds, [mk(15, 1.35, .026, 2, 3), mk(17, 1.15, .024, 1, 8)]], [grass, [mk(16, .42, .018, 0, 4), mk(14, .34, .02, 0, 6)]]].flatMap(([list, geos]) => geos.map((g, v) => { const set = list.filter((_, i) => i % 2 === v), m = new THREE.InstancedMesh(g, mat, set.length), a = new Float32Array(set.length * 2); set.forEach(([x, y, z, s, d], i) => { o.position.set(x, y, z); o.rotation.set(0, r() * TAU, 0); o.scale.set(s, s * (.85 + r() * .3), s); o.updateMatrix(); m.setMatrixAt(i, o.matrix); a.set([d, r() * TAU], i * 2); }); g.setAttribute('iS', new THREE.InstancedBufferAttribute(a, 2)); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.customDepthMaterial = Object.assign(depthMat('reed', vhead, vert), { side: THREE.DoubleSide }); return m; }));
}

// ---------- prickly pear ----------
// pads: parent, lean on screen, turn, size, offset along the parent's rim
const PADS = [[-1, .02, .1, .62], [-1, -.62, -.5, .52], [-1, .66, .6, .54], [0, .03, .35, .60, 0], [0, -.75, -.7, .44, -.5], [0, .8, .9, .42, .5], [3, .02, -.15, .56, 0], [3, -.62, .5, .42, -.45], [3, .66, -.5, .42, .45], [1, -.35, .4, .46, 0], [1, -1.15, -.3, .36, -.5], [2, .3, -.4, .47, 0], [2, 1.1, .5, .36, .5], [9, -.12, -.6, .38, .1], [9, -.95, .7, .32, -.4], [11, .1, .7, .40, -.1], [11, .9, -.5, .32, .4], [7, -.35, -.5, .30, 0], [8, .35, .6, .31, 0]];
function cactus() {
  const g = new THREE.Group(), base = V3(CAC.x, islandY(CAC.x, CAC.z) - .1, CAC.z), geo = new THREE.SphereGeometry(1, 26, 18), p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i), k = .82 + .22 * smooth(-1, .5, y); p.setXYZ(i, p.getX(i) * .80 * k, y + 1, p.getZ(i) * (.17 + .05 * (1 - y) * .5)); } geo.computeVertexNormals();
  const mat = lit(new THREE.MeshLambertMaterial(), 'nopal', { vhead: 'varying vec3 vL;', vert: 'vL = position;', head: 'varying vec3 vL;', color: /* glsl */`vec2 c = vec2(vL.x, vL.y) * 4.6; c.x += .5 * mod(floor(c.y), 2.); vec2 f = fract(c) - .5; float dt = length(f), rim = smoothstep(.45, .80, length(vec2(vL.x * 1.2, vL.y - 1.05)));
      diffuseColor.rgb = mix(vec3(.075,.200,.070), vec3(.155,.290,.085), tf(vL.xy * 5. + vWP.x) + .25 * vL.y - .15); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.29,.32,.10), rim * .55); diffuseColor.rgb *= mix(.60, 1., smoothstep(.05, .5, vL.y)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.34,.27,.13), smoothstep(.15, .07, dt)); diffuseColor.rgb *= 1. - .25 * smoothstep(.30, .16, dt) * smoothstep(.07, .16, dt);`,
    post: 'gl_FragColor.rgb += diffuseColor.rgb * uSunC * pow(max(dot(normalize(vWP - cameraPosition), uDir), 0.), 2.) * rim * 1.3;' });
  const M = [], o = new THREE.Object3D(), up = V3(0, 1, 0); PADS.forEach(([pa, lean, turn, s, off]) => { const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, turn, -lean, 'ZYX')); let at; if (pa < 0) at = base.clone().add(V3(lean * .35, 0, turn * .12)); else { const P = M[pa], a = off * 1.5; at = V3(Math.sin(a) * .78, 1 + Math.cos(a) * .94, 0).multiplyScalar(P.s).applyQuaternion(P.q).add(P.at); } M.push({ at, q, s }); });
  const pads = new THREE.InstancedMesh(geo, mat, M.length); M.forEach((m, i) => { o.position.copy(m.at); o.quaternion.copy(m.q); o.scale.setScalar(m.s); o.updateMatrix(); pads.setMatrixAt(i, o.matrix); });
  // spines and red fruit
  const r = rng(3), sp = [], fr = [], kids = new Set(PADS.map(q => q[0])); M.forEach((m, i) => { for (const f of [-1, 1]) for (let j = 0; j < 8; j++) for (let k = 0; k < 6; k++) { const y = .22 + j * .217, x = (k - 2.5 + .5 * (j % 2)) * .217, e = Math.hypot(x / .74, (y - 1) / .92); if (e > .93) continue; sp.push([V3(x, y, f * .19 * Math.sqrt(1 - e * e)), V3(x * .5, .25, f).normalize(), m]); }
    if (!kids.has(i) || r() < .5) for (let k = 0; k < 4; k++) { const a = (k - 1.5) * .42 + (r() - .5) * .2; if (i === 6 && Math.abs(a) < .5) continue; fr.push([V3(Math.sin(a) * .80, 1 + Math.cos(a) * .98, 0), V3(Math.sin(a), Math.cos(a), (r() - .5) * .5).normalize(), m]); } });
  const sb = new Builder(); for (let i = 0; i < 4; i++) { const a = i * TAU / 4 + .4, x = Math.cos(a) * .035, z = Math.sin(a) * .035; for (const q of [0, PI / 2]) { const w = .0045, c = Math.cos(q) * w, s = Math.sin(q) * w; b3(sb, [-c, 0, -s], [c, 0, s], [x, .13 - (i % 2) * .03, z]); } } function b3(b, a, c, d) { const q = [a, c, d].map(v => b.v(...v, 0, 1, 0, [.80, .72, .52], 1, 0)); b.i.push(...q); }
  const plain = lit(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'plain'), spines = new THREE.InstancedMesh(sb.geo(), plain, sp.length); const place = (mesh, i, [v, n, m], s) => { o.position.copy(v).multiplyScalar(m.s).applyQuaternion(m.q).add(m.at); o.quaternion.setFromUnitVectors(up, n).premultiply(m.q); o.scale.setScalar(s); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); };
  sp.forEach((s, i) => place(spines, i, s, 1)); const fb = new Builder(); fb.blob(0, .075, 0, .058, .095, .058, [.52, .035, .055], 0, 1, 10, 8, 0); fb.cyl(0, 0, .15, .175, .036, .045, 8, [.62, .20, .06], {}); const fruit = new THREE.InstancedMesh(fb.geo(), plain, fr.length); fr.forEach((s, i) => place(fruit, i, s, .95 + .3 * r()));
  for (const m of [pads, spines, fruit]) { m.frustumCulled = false; m.receiveShadow = true; m.castShadow = m !== spines; g.add(m); }
  const T = M[6]; g.userData.top = V3(0, 1.93, 0).multiplyScalar(T.s).applyQuaternion(T.q).add(T.at); return g;
}

// ---------- birds ----------
const featherGeo = (w = .5, tip = .8) => { const b = new Builder(), n = 6; for (let j = 0; j <= n; j++) { const k = j / n, ww = w * (.45 + .55 * Math.sin(Math.min(k * 1.7, 1) * PI / 2)) * (k > tip ? Math.sqrt(Math.max(0, 1 - Math.pow((k - tip) / (1 - tip), 2))) : 1); for (const s of [-1, 0, 1]) b.v(s * ww, k, (s ? -.02 : .015) - .06 * k * k, s * .25, 0, 1, [1, 1, 1], lerp(.75, 1.05, k) * (s ? 1 : .8), 0); } for (let j = 0; j < n; j++) for (let s = 0; s < 2; s++) { const a = j * 3 + s; b.i.push(a, a + 1, a + 4, a, a + 4, a + 3); } return b.geo(); };
function eagle() {
  const root = new THREE.Group(), body = new THREE.Group(), head = new THREE.Group(); root.add(body); const mat = lit(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'eagle', { color: 'diffuseColor.rgb *= .72 + .56 * tg(vWP.xy * 7. + vWP.z);', post: 'gl_FragColor.rgb += diffuseColor.rgb * uSunC * .12;' });
  const BR = [.115, .058, .028], DK = [.050, .028, .018], GO = [.44, .235, .075], YE = [.85, .50, .04], b = new Builder(); // body lies along +z (head forward)
  b.blob(0, 0, .02, .185, .185, .44, BR, 0, 1, 18, 14, 0); b.blob(0, .035, .27, .150, .150, .24, [.17, .088, .04], 0, 1, 16, 12, 0); b.blob(0, .055, .42, .115, .118, .19, GO, 0, 1, 16, 12, 0);
  const bm = new THREE.Mesh(b.geo(), mat); body.add(bm); const h = new Builder(); h.blob(0, 0, 0, .098, .092, .125, GO, 0, 1, 16, 12, 0); h.blob(0, .035, .03, .088, .066, .108, [.30, .155, .055], 0, 1, 14, 10, 0);
  h.blob(0, -.012, .125, .036, .040, .062, YE, 0, 1, 10, 8, 0); h.blob(0, -.022, .180, .026, .036, .044, [.05, .045, .05], 0, 1, 10, 8, 0); h.blob(0, -.050, .206, .013, .034, .017, [.05, .045, .05], 0, 1, 8, 6, 0); for (const s of [-1, 1]) { h.blob(s * .074, .022, .070, .018, .021, .021, [.95, .55, .05], 0, 1, 10, 8, 0); h.blob(s * .086, .022, .077, .0095, .012, .012, [.004, .004, .004], 0, 1, 8, 6, 0); h.box(s * .070, .072, .040, .052, .042, .07, DK, {}); }
  head.add(new THREE.Mesh(h.geo(), mat)); head.position.set(0, .085, .56); body.add(head);
  const legs = new THREE.Group(), lb = new Builder(); for (const s of [-1, 1]) { lb.blob(s * .10, -.15, 0, .072, .15, .080, [.20, .105, .05], 0, 1, 10, 8, 0); lb.cyl(s * .10, 0, -.36, -.24, .024, .028, 8, YE, {}); for (const a of [-.55, 0, .55, PI]) lb.blob(s * .10 + Math.sin(a) * .055, -.365, Math.cos(a) * .055, .02 + .035 * Math.abs(Math.sin(a)), .020, .055, YE, 0, 1, 8, 6, 0); } legs.add(new THREE.Mesh(lb.geo(), mat)); root.add(legs);
  const NF = 64, fe = new THREE.InstancedMesh(featherGeo(), mat, NF * 2 + 9), M = new THREE.Matrix4(), X = V3(), Y = V3(), Z = V3(), P = V3(), col = new THREE.Color(); body.add(fe); fe.frustumCulled = false;
  const paint = (i, c, k) => fe.setColorAt(i, col.setRGB(c[0] * k, c[1] * k, c[2] * k)); const defs = [];
  for (let i = 0; i < 10; i++) defs.push(['p', i / 9, .74 - .22 * Math.pow(1 - i / 9, 1.4) - (i === 9 ? .1 : 0), .070, DK, 0]); for (let i = 0; i < 12; i++) defs.push(['s', i / 11, .46, .085, [.075, .042, .026], 0]);
  for (let i = 0; i < 9; i++) defs.push(['p', i / 8, .33, .072, [.105, .056, .030], 1]); for (let i = 0; i < 12; i++) defs.push(['s', i / 11, .27, .080, [.17, .092, .042], 1]); for (let i = 0; i < 12; i++) defs.push(['s', i / 11, .16, .070, [.27, .15, .065], 2]); for (let i = 0; i < 9; i++) defs.push(['u', i / 8, .24, .085, [.17, .09, .042], 1]);
  while (defs.length > NF) defs.pop(); for (let s = 0; s < 2; s++) defs.forEach((d, i) => paint(s * NF + i, d[4], .85 + .3 * h2(i, 7))); for (let i = 0; i < 9; i++) paint(NF * 2 + i, i % 2 ? DK : BR, 1); fe.instanceColor.needsUpdate = true;
  function pose({ fold, flap, bend, tail, pitch }) {
    body.rotation.x = -pitch; head.rotation.x = pitch * .92; const rad = PI / 180, f = fold;
    for (let si = 0; si < 2; si++) { const s = si ? 1 : -1, S = V3(s * .12, .085, .26), a1 = lerp(14, 74, f) * rad, a2 = lerp(-16, -98, f) * rad, dirv = (a, fl) => V3(s * Math.cos(a) * Math.cos(fl), Math.cos(a) * Math.sin(fl), -Math.sin(a)); // a: 0 = straight out, 90 = straight back
      const fl1 = lerp(flap, -.55, f), fl2 = lerp(flap + bend, -.75, f), E = S.clone().addScaledVector(dirv(a1, fl1), lerp(.36, .27, f)), Wr = E.clone().addScaledVector(dirv(a2, fl2), lerp(.44, .30, f)), fl3 = lerp(flap + bend * 2, -.95, f);
      defs.forEach(([kind, k, len, w, , layer], i) => { let a, fl; if (kind === 'p') { P.copy(Wr).addScaledVector(dirv(a2, fl3), lerp(.17, .02, f) * k); a = lerp(lerp(76, 2, Math.pow(k, .85)), 86 - 3 * k, f) * rad; fl = fl3; } else if (kind === 's') { P.lerpVectors(E, Wr, k); a = lerp(lerp(96, 78, k), 88, f) * rad; fl = fl2; } else { P.lerpVectors(S, E, k); a = lerp(98, 90, f) * rad; fl = fl1; }
        const L = len * (kind === 'p' ? 1 : lerp(1, .92, f)); Y.copy(dirv(a, fl)); Z.set(-s * Math.sin(fl), Math.cos(fl), 0); if (f > .01) Z.lerp(V3(s, .35, 0).normalize(), f * .75).normalize(); X.crossVectors(Y, Z).normalize(); Z.crossVectors(X, Y); P.addScaledVector(Z, .006 + layer * .014 + (kind === 'p' ? k : 1 - k) * .012); M.makeBasis(X.clone().multiplyScalar(w * 2), Y.clone().multiplyScalar(L), Z.clone().multiplyScalar(L * .6)); M.setPosition(P); fe.setMatrixAt(si * NF + i, M); }); }
    for (let i = 0; i < 9; i++) { const a = (i - 4) / 4 * lerp(.10, .62, tail); Y.set(Math.sin(a), -.10, -Math.cos(a)).normalize(); Z.set(0, 1, 0); X.crossVectors(Y, Z).normalize(); Z.crossVectors(X, Y); M.makeBasis(X.clone().multiplyScalar(.15), Y.clone().multiplyScalar(.46), Z.clone().multiplyScalar(.2)); M.setPosition(P.set(Math.sin(a) * .05, .0 + .004 * (4 - Math.abs(i - 4)), -.36)); fe.setMatrixAt(NF * 2 + i, M); } fe.instanceMatrix.needsUpdate = true;
  }
  root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; o.frustumCulled = false; } });
  return { root, update(t, top) {
    root.visible = t > 12.75 && t < CUT; if (!root.visible) return; const k = prog(t, 12.8, 14.0), e = 1 - Math.pow(1 - k, 2.1), q = 1 - e;
    const off = V3(7.2 * q, 2.0 * q + .55 * Math.sin(PI * clamp(e)) * q - .55 * Math.sin(PI * smooth(.55, 1, k)) * (1 - k) * 2, -4.5 * q); root.position.copy(top).add(off); root.position.y += .355 * 1.18; root.scale.setScalar(1.18);
    const land = smooth(13.98, 14.6, t), flare = smooth(13.45, 13.85, t), fast = t * TAU * 1.9, amp = lerp(.55, .75, flare) * (1 - smooth(13.92, 14.2, t)), fl = .20 + Math.sin(fast) * amp + flare * .35 * (1 - land);
    root.rotation.set(0, lerp(-1.25, -.55, smooth(13.2, 14.3, t)), lerp(-.35, 0, smooth(13.0, 13.8, t)) * (1 - flare));
    pose({ fold: land, flap: fl, bend: -.22 * Math.cos(fast) * amp * 1.3 - .06, tail: flare * (1 - land * .85), pitch: lerp(.12, .92, flare) + .06 * land }); legs.position.set(0, lerp(.16, 0, flare), lerp(-.25, 0, flare)); legs.rotation.x = lerp(1.1, 0, flare); head.rotation.y = .5 * Math.sin((t - 14) * 1.1) * smooth(14.2, 14.8, t);
  } };
}
function waders() { // two white herons and three ducks; they lift off when the eagle comes down
  const mat = lit(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'heron', { color: 'diffuseColor.rgb *= .82 + .36 * tg(vWP.xy * 8.);', post: 'gl_FragColor.rgb += diffuseColor.rgb * uSunC * .10;' }), group = new THREE.Group(), birds = [];
  const tube = (b, pts, rad, col, n = 8) => { const c = new THREE.CatmullRomCurve3(pts), m = 22, fr = c.computeFrenetFrames(m), base = b.nv; for (let i = 0; i <= m; i++) { const p = c.getPointAt(i / m), rr = rad(i / m); for (let j = 0; j <= n; j++) { const a = j / n * TAU, nx = fr.normals[i].x * Math.cos(a) + fr.binormals[i].x * Math.sin(a), ny = fr.normals[i].y * Math.cos(a) + fr.binormals[i].y * Math.sin(a), nz = fr.normals[i].z * Math.cos(a) + fr.binormals[i].z * Math.sin(a); b.v(p.x + nx * rr, p.y + ny * rr, p.z + nz * rr, nx, ny, nz, col, 1, 0); } } for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) { const a = base + i * (n + 1) + j, d = a + n + 1; b.i.push(a, a + 1, d, a + 1, d + 1, d); } };
  const wingGeo = c => { const b = new Builder(), n = 8; for (let j = 0; j <= n; j++) { const k = j / n; b.v(k, .10 * Math.sin(k * PI), .14 - .10 * k * k, 0, 1, 0, c, 1, 0); b.v(k, .10 * Math.sin(k * PI), -.30 + .24 * k * k * k, 0, 1, 0, c, k > .7 ? .35 : .85, 0); } for (let j = 0; j < n; j++) { const a = j * 2; b.i.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } return b.geo(); };
  const WHT = [.80, .78, .74];
  function make(kind, x, z, yaw, s, dir) {
    const g = new THREE.Group(), b = new Builder(), lg = new THREE.Group(), l = new Builder(); if (kind === 'heron') { b.blob(0, 0, 0, .13, .15, .33, WHT, 0, 1, 14, 10, 0); b.blob(0, -.05, -.32, .06, .05, .17, WHT, 0, 1, 10, 8, 0); tube(b, [V3(0, .03, .25), V3(0, .16, .40), V3(0, .36, .36), V3(0, .54, .27), V3(0, .68, .33), V3(0, .71, .40)], k => lerp(.068, .032, Math.min(k * 1.6, 1)), WHT); b.blob(0, .715, .42, .040, .040, .072, WHT, 0, 1, 10, 8, 0); tube(b, [V3(0, .708, .47), V3(0, .695, .57), V3(0, .675, .70)], k => .019 * (1 - k * .9), [.75, .42, .05], 6); b.blob(.034, .728, .45, .009, .009, .009, [.01, .01, .01], 0, 1, 6, 4, 0); b.blob(-.034, .728, .45, .009, .009, .009, [.01, .01, .01], 0, 1, 6, 4, 0); for (const e of [-1, 1]) l.cyl(e * .05, e * .04, -.68, -.08, .011, .016, 6, [.05, .045, .04], { lid: false }); }
    else { const c = [.13, .085, .055]; b.blob(0, .03, 0, .12, .095, .23, c, 0, 1, 14, 10, 0); b.blob(0, .08, -.21, .05, .035, .09, [.30, .26, .20], 0, 1, 8, 6, 0); b.blob(0, .13, .16, .048, .10, .052, c, 0, 1, 10, 8, 0); b.blob(0, .22, .19, .056, .054, .072, [.03, .13, .085], 0, 1, 12, 8, 0); b.blob(0, .205, .275, .028, .013, .046, [.62, .42, .07], 0, 1, 8, 6, 0); }
    g.add(new THREE.Mesh(b.geo(), mat)); if (kind === 'heron') { lg.add(new THREE.Mesh(l.geo(), mat)); g.add(lg); } const wg = wingGeo(kind === 'heron' ? WHT : [.16, .11, .075]), wings = [-1, 1].map(e => { const w = new THREE.Mesh(wg, mat); w.userData.e = e; g.add(w); return w; }); g.scale.setScalar(s); g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } }); group.add(g); birds.push({ kind, g, lg, wings, x, z, yaw, s, dir, i: birds.length });
  }
  make('heron', -2.75, 8.9, 1.25, 1.2, -1); make('heron', 3.1, 9.0, -1.9, 1.05, 1); make('heron', -6.6, 6.2, -.6, 1.0, -1); make('duck', 1.4, 10.6, -1.3, 1, 1); make('duck', 2.3, 11.0, -1.15, .95, 1); make('duck', 3.0, 10.4, -1.4, .85, 1);
  return { group, update(t) { group.visible = t < 15.6; if (!group.visible) return; for (const b of birds) { const t0 = 13.2 + .16 * (b.kind === 'duck' ? 6.5 - b.i : b.i), // rightmost duck leaves first
      u = Math.max(t - t0, 0), k = smooth(0, .5, u), heron = b.kind === 'heron', bob = heron ? 0 : .012 * Math.sin(t * 2.2 + b.i), sw = heron ? 0 : -(t - 10) * .16, d = u * u * (heron ? 2.4 : 5.5) + u * .6;
      const fx = b.x + sw + b.dir * d * 1.3, fz = b.z - d * .35, y0 = heron ? Math.max(islandY(b.x, b.z), -.12) + .66 * b.s : .02; b.g.position.set(fx, y0 + bob + d * .72, fz); const yf = b.dir > 0 ? PI / 2 + .3 : -PI / 2 - .3; b.g.rotation.set(-.25 * k, lerp(b.yaw + (heron ? .12 * Math.sin(t * .6 + b.i * 2) : 0), yf, k), 0); b.g.scale.setScalar(b.s * (1 - smooth(1.5, 2.1, u)) + 1e-4); b.lg.rotation.x = k * 1.35;
      const fl = Math.sin(u * TAU * 2.6) * .8 + .25; for (const w of b.wings) { const e = w.userData.e, sp = (heron ? .85 : .42) * k + .001; w.position.set(e * .08, .08, .05); w.rotation.set(0, 0, e * fl * k); w.scale.set(e * sp, 1, (heron ? 1.0 : .55) * (.2 + .8 * k)); w.visible = k > .01; } } } };
}

// ---------- far shore, hills and the two volcanoes ----------
const PEAK = [.152, 1150], IZTA = [-.150, 1120]; // azimuth, distance: Popocatepetl on the right, Iztaccihuatl on the left
function buildMountains() {
  const NA = 560, NR = 84, A = .95, pos = [], idx = [], pp = [Math.sin(PEAK[0]) * PEAK[1], -Math.cos(PEAK[0]) * PEAK[1]], ip = [Math.sin(IZTA[0]) * IZTA[1], -Math.cos(IZTA[0]) * IZTA[1]];
  const hgt = (x, z, r) => { const sh = 345 + 46 * (fb2(x * .012 + 5, z * .012, 4) - .45), l = smooth(sh - 8, sh + 90, r); let h = -3 + 5 * smooth(sh - 12, sh + 14, r) + l * (5 + 40 * Math.pow(ridged(x * .0052 + 8, z * .0052 + 3), 1.3) * smooth(370, 760, r) + 9 * fb2(x * .03, z * .03, 4));
    const dp = Math.hypot(x - pp[0], z - pp[1]) * (1 + .10 * (fb2(x * .011 + 40, z * .011, 3) - .45)), an = Math.atan2(z - pp[1], x - pp[0]), g = ridged(an * 2.6 + 9, dp * .004, 4) - .45; let v = 172 * Math.pow(clamp(1 - dp / 240), 1.55) * (1 + .16 * g * smooth(14, 90, dp)); v = Math.min(v, 143 + dp * .16); h = lerp(Math.max(h, 0), 8, smooth(150, 40, dp)) * (dp < 240 ? 1 : 1) + v;
    for (const [ox, oz, hh, rr] of [[-92, 0, 72, 62], [-52, 0, 84, 78], [4, 0, 112, 92], [50, 8, 98, 74], [98, 0, 66, 84]]) { const d = Math.hypot((x - ip[0] - ox) * .9, z - ip[1] - oz); h = Math.max(h, 4 + hh * Math.pow(clamp(1 - d / (rr * 1.9)), 1.3) * (1.10 + .30 * (ridged(x * .017, z * .017 + 7) - .45))); } return h; };
  for (let j = 0; j <= NR; j++) { const r = 318 + 1000 * Math.pow(j / NR, 1.25); for (let i = 0; i <= NA; i++) { const a = (i / NA * 2 - 1) * A, x = Math.sin(a) * r, z = -Math.cos(a) * r; pos.push(x, hgt(x, z, r), z); } }
  for (let j = 0; j < NR; j++) for (let i = 0; i < NA; i++) { const a = j * (NA + 1) + i, b = a + NA + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: U, vertexShader: AIR + 'varying vec3 vP, vN; varying vec4 vHz; void main(){ vP = position; vN = normal; vHz = hazeAt(position); gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }',
    fragmentShader: AIR + /* glsl */`varying vec3 vP, vN; varying vec4 vHz; void main(){ vec4 t3 = texture2D(uN, vP.xz * .031), t1 = texture2D(uN, vP.xz * .0042), t2 = texture2D(uN, vec2(vP.x + vP.z * .4, vP.y * 1.5) * .017); vec3 n = normalize(vN + vec3(t1.b, 0., t1.a) * -.06 + vec3(t2.b, 0., t2.a) * -.075 + vec3(t3.b, 0., t3.a) * -.05);
      vec3 low = mix(vec3(.022,.052,.016), vec3(.150,.135,.050), clamp(t1.g * .5 + t3.r * 1.7 - .62, 0., 1.)), rock = mix(vec3(.075,.062,.066), vec3(.185,.15,.135), t2.r); vec3 c = mix(low, rock, smoothstep(24., 50., vP.y + 20. * (t1.r - .5))); float snow = smoothstep(70., 86., vP.y + 34. * (t2.g - .5) + 40. * (n.y - .70) + 26. * (t1.r - .5));
      c = mix(c, vec3(.44,.47,.53), snow * smoothstep(420., 700., length(vP.xz)));
      float d = max(dot(n, uDir), 0.); vec3 l = uSunC * (d * 2.5 + .12) + mix(uMid, uHor, .35) * (.55 + .45 * n.y) * 1.1; c *= l; c = mix(c, vHz.rgb, min(vHz.a, .90) * mix(1., .82, snow)); gl_FragColor = vec4(c, 1.); }` })); m.frustumCulled = false; return m;
}
const billboardVS = 'varying vec2 u; varying vec3 vP; void main(){ u = uv; vP = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }';
function plume() { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, vertexShader: billboardVS, fragmentShader: AIR + /* glsl */`varying vec2 u; void main(){ float x = u.x, c = .10 + .62 * pow(x, .62), w = .035 + .22 * x, n = tf(vec2(x * 5. - uT * .10, u.y * 4.)) * .65 + tg(vec2(x * 11. - uT * .16, u.y * 9.)) * .35; float a = smoothstep(w, w * .15, abs(u.y - c + (n - .5) * .22 * (.2 + x))) * smoothstep(.0, .05, x) * smoothstep(1., .25, x) * smoothstep(.30, .62, n + .12); gl_FragColor = vec4(mix(uHor, uMid, .35) * .8 + uSunC * .10, a * .55); }` })); m.scale.set(150, 62, 1); m.position.set(Math.sin(PEAK[0]) * PEAK[1] + 60, 167, -Math.cos(PEAK[0]) * PEAK[1]); m.frustumCulled = false; m.renderOrder = 2; return m; }

// ---------- water with a low-resolution planar reflection ----------
function buildWater() {
  const S = window.SCALE || 1, rt = new THREE.WebGLRenderTarget(Math.round(W * S * .36), Math.round(H * S * .36), { type: THREE.HalfFloatType, samples: 4 }), texM = new THREE.Matrix4(), g = new THREE.PlaneGeometry(2400, 2400, 48, 48); g.rotateX(-PI / 2);
  const m = new THREE.ShaderMaterial({ uniforms: { ...U, uR: { value: rt.texture }, uTM: { value: texM } }, vertexShader: 'uniform mat4 uTM; varying vec3 vP; varying vec4 vR; void main(){ vP = (modelMatrix * vec4(position, 1.)).xyz; vR = uTM * vec4(vP, 1.); gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }',
    fragmentShader: AIR + 'uniform vec4 uFire[' + FIRES.length + '];' + /* glsl */`uniform sampler2D uR; varying vec3 vP; varying vec4 vR; void main(){
      vec3 v = vP - cameraPosition; float dist = length(v); v /= dist; vec2 p = vP.xz; float att = 1. / (1. + dist * .012), calm = mix(1., .42, uMist);
      vec2 g1 = texture2D(uN, (p * vec2(.55, 1.0) + vec2(.05, .11) * uT) * .125).ba, g2 = texture2D(uN, (p.yx * vec2(2.3, 1.7) + vec2(-.18, .13) * uT) * .125).ba, g3 = texture2D(uN, (p * vec2(.045, .075) + vec2(.01, .02) * uT) * .125).rg;
      float pat = smoothstep(.35, .62, g3.r); vec2 gr = (g1 * .030 + g2 * .026 * att) * calm * mix(.45, 1.25, pat); vec3 n = normalize(vec3(-gr.x, 1., -gr.y)); float c = clamp(dot(-v, n), 0., 1.), fr = .03 + .97 * pow(1. - c, 5.);
      vec3 r = reflect(v, n); r.y = abs(r.y) + .01; r = normalize(r); vec3 sky = air(r) * mix(1., .8, smoothstep(.1, .5, r.y)); vec2 ru = vR.xy / vR.w + vec2(gr.x, gr.y * .8) * .55, rs = vec2(.0012, .0045); vec4 rf = vec4(0.); for (int i = 0; i < 4; i++) rf += texture2D(uR, clamp(ru + rs * (float(i) - 1.5 + (g2.y * .1)), .002, .998)) * .25; vec3 refl = mix(sky, rf.rgb / max(rf.a, .01), clamp(rf.a, 0., 1.));
      float sg = max(dot(r, uSky), 0.); refl += uGlow * (pow(sg, 500.) * 4. + pow(sg, 60.) * .35) * (uDisc + .15) * (1. - rf.a);
      vec3 body = uDeep * (.75 + .6 * g3.g) + uDeep * .5 * pat; float sp = pow(max(dot(normalize(uDir - v), n), 0.), 240.); vec3 col = mix(body, refl, clamp(fr * 1.25 + .10, 0., 1.)) + uSunC * sp * .9 * (1. - uMist) * (1. - uFall);
      if (uFall > 0.) for (int i = 0; i < ${FIRES.length}; i++) { vec2 d = p - uFire[i].xz; float along = d.y, w = 2.5 + abs(along) * .10; col += vec3(1.3, .36, .07) * uFire[i].w * exp(-d.x * d.x / (w * w)) * smoothstep(0., 6., along) * exp(-max(along, 0.) * .035) * (.25 + 1.2 * smoothstep(.45, .65, g2.x * .1 + .5 + gr.y * 3.)) * .30; }
      vec4 hz = hazeAt(vP); col = mix(col, hz.rgb, hz.a * .92); gl_FragColor = vec4(col, 1.); }` });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 1;
  const cam2 = new THREE.PerspectiveCamera(); cam2.layers.set(1); const plane = new THREE.Plane(), cp = new THREE.Vector4(), qv = new THREE.Vector4(), clr = new THREE.Color(); let busy = false;
  mesh.onBeforeRender = (R, sc, cam) => { if (busy || cam === cam2) return; busy = true;
    cam2.projectionMatrix.copy(cam.projectionMatrix); cam2.matrixAutoUpdate = false; cam2.matrixWorldAutoUpdate = false; const M = new THREE.Matrix4().makeScale(1, -1, 1).multiply(cam.matrixWorld).multiply(new THREE.Matrix4().makeScale(1, -1, 1)); cam2.matrixWorld.copy(M); cam2.matrixWorldInverse.copy(M).invert();
    texM.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(cam2.projectionMatrix).multiply(cam2.matrixWorldInverse); // the mirrored camera keeps screen orientation, so v is flipped once here
    plane.set(V3(0, 1, 0), .02).applyMatrix4(cam2.matrixWorldInverse); cp.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant); const e = cam2.projectionMatrix.elements; qv.set((Math.sign(cp.x) + e[8]) / e[0], (Math.sign(cp.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); cp.multiplyScalar(2 / cp.dot(qv)); e[2] = cp.x; e[6] = cp.y; e[10] = cp.z + 1; e[14] = cp.w; cam2.projectionMatrixInverse.copy(cam2.projectionMatrix).invert();
    const old = R.getRenderTarget(), au = R.shadowMap.autoUpdate, ca = R.getClearAlpha(); R.getClearColor(clr); R.shadowMap.autoUpdate = false; mesh.visible = false; R.setRenderTarget(rt); R.setClearColor(0, 0); R.state.buffers.depth.setMask(true); R.state.buffers.color.setMask(true); R.clear(true, true, true); R.render(sc, cam2); R.setRenderTarget(old); R.setClearColor(clr, ca); R.shadowMap.autoUpdate = au; mesh.visible = true; busy = false; };
  return mesh;
}

// ---------- mist, smoke, flames, embers ----------
function mist() { return [[-5.5, 1.3, 0], [-11, 1.8, 1], [-22, 3, 2], [-48, 5, 3], [-105, 9, 4], [-210, 14, 5]].map(([z, h, i]) => { const w = 46 + Math.abs(z - 20) * 1.1, m = new THREE.Mesh(new THREE.PlaneGeometry(w, h * 2.4), new THREE.ShaderMaterial({ uniforms: { ...U, uI: { value: i }, uW: { value: w / h } }, transparent: true, depthWrite: false, vertexShader: billboardVS, fragmentShader: AIR + /* glsl */`uniform float uI, uW; varying vec2 u; varying vec3 vP; void main(){ float n = tf(vec2(u.x * uW * .30 + uT * .10 + uI * 3.1, u.y * 1.4 + uI)) * .65 + tg(vec2(u.x * uW * .8 - uT * .07, u.y * 3.2 + uI * 2.)) * .35; float a = smoothstep(.34, .72, n + .16) * smoothstep(1., .30, u.y) * smoothstep(0., uW > 40. ? .5 : .9, vP.y) * smoothstep(0., .1, u.x) * smoothstep(1., .9, u.x); vec4 hz = hazeAt(vP); gl_FragColor = vec4(hz.rgb * 1.12, a * uMist * ${i ? '.62' : '.30'}); }` })); m.position.set(0, h * .82, z); m.frustumCulled = false; m.renderOrder = 6 + (5 - i); return m; }); }
function smoke() {
  const g = new THREE.Group(), items = [];
  FIRES.forEach(([x, z, s], i) => { const un = { ...U, uK: { value: 0 }, uI: { value: i } }, hh = 62 * s, w = 40 * s;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, hh), new THREE.ShaderMaterial({ uniforms: un, transparent: true, depthWrite: false, vertexShader: billboardVS, fragmentShader: AIR + /* glsl */`uniform float uK, uI; varying vec2 u; varying vec3 vP; void main(){ float y = u.y, rise = uT * .42; vec2 q = vec2(u.x * 5.2 + uI * 1.7, y * 6.4 - rise); float n1 = tf(q), n2 = tg(q * 2.1 + vec2(n1 * 1.6, -rise * .6)), n3 = tf(q * 4.6 + vec2(n2 * 1.5, -rise)); float n = n1 * .5 + n2 * .33 + n3 * .17;
        float c = .26 + .42 * pow(y, 1.35) + (n1 - .5) * .22 * y + .03 * sin(y * 7. + uI - uT * .5), w = .035 + .20 * pow(y, .75), e = abs(u.x - c) / w, top = uK * 1.35; float a = smoothstep(1.15, .25, e + (n - .48) * 2.1) * smoothstep(top, top - .5, y) * smoothstep(0., .03, y) * smoothstep(1., .55, y);
        float side = clamp((c - u.x) / w * .5 + .5, 0., 1.); vec3 col = mix(vec3(.030,.016,.020), vec3(.20,.060,.042), clamp(side * .6 + (n2 - .4) * 1.2, 0., 1.)); col += vec3(1.5,.36,.06) * exp(-y * 15.) * (.5 + n2); vec4 hz = hazeAt(vP); col = mix(col, hz.rgb, hz.a * .5); gl_FragColor = vec4(col, a * .86); }` }));
    m.position.set(x + w * .24, hh / 2 + .8, z); m.frustumCulled = false; m.renderOrder = 10 + Math.round((z + 100) / 10); g.add(m);
    const f = new THREE.Mesh(new THREE.PlaneGeometry(9 * s, 8 * s), new THREE.ShaderMaterial({ uniforms: un, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: billboardVS, fragmentShader: AIR + /* glsl */`uniform float uK, uI; varying vec2 u; void main(){ vec2 p = vec2(u.x - .5, u.y); float n = tg(vec2(p.x * 13. + uI * 3., p.y * 7. - uT * 2.6)), n2 = tf(vec2(p.x * 6. - uI, p.y * 4. - uT * 1.7)); float h = .62 * (.35 + n2 * 1.0) * smoothstep(.36, .05, abs(p.x)) * uK + .002; float fl = step(.02, h) * smoothstep(h, h * .25, p.y + (n - .5) * .30) * smoothstep(.02, .08, p.y); vec3 c = mix(vec3(1.5,.24,.03), vec3(3.2,1.35,.30), smoothstep(.55, 1., fl * (1.1 - p.y))) * fl; float gl = exp(-dot(p - vec2(0., .22), p - vec2(0., .22)) * 17.) - .02; c += vec3(.85,.20,.04) * max(gl, 0.) * uK * (.85 + .15 * sin(uT * 9. + uI * 2.)); gl_FragColor = vec4(c, 1.); }` }));
    f.position.set(x, 4.6 * s, z + .5); f.frustumCulled = false; f.renderOrder = m.renderOrder + 1; g.add(f); items.push({ un, i }); });
  const N = 260, r = rng(8), seed = new Float32Array(N * 4); for (let i = 0; i < N; i++) seed.set([r(), r(), r(), r()], i * 4); const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(N * 3), 3)); pg.setAttribute('aS', new THREE.BufferAttribute(seed, 4));
  const emb = new THREE.Points(pg, new THREE.ShaderMaterial({ uniforms: { ...U, uPx: { value: (window.SCALE || 1) } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'uniform float uT, uFall, uPx; attribute vec4 aS; varying float vA; void main(){ float l = fract(aS.x + uT * (.05 + .07 * aS.y)); vec3 p = cameraPosition + vec3((aS.z - .5) * 34. + l * 9. + sin(uT * .9 + aS.w * 20.) * 1.1 - 4., -17. + l * 24., -(9. + aS.y * 46.)); p.z += cos(uT * .7 + aS.x * 30.) * .8; vec4 q = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * q; gl_PointSize = uPx * (60. + 80. * aS.w) / -q.z * 2.2; vA = smoothstep(0., .15, l) * smoothstep(1., .55, l) * smoothstep(.12, .6, uFall) * (.55 + .45 * sin(uT * (5. + 6. * aS.y) + aS.w * 30.)); }', fragmentShader: 'varying float vA; void main(){ vec2 p = gl_PointCoord - .5; float d = length(p); gl_FragColor = vec4((vec3(6.0,1.9,.30) * smoothstep(.16, .04, d) + vec3(.7,.15,.02) * smoothstep(.5, .0, d) * .35) * vA, 1.); }' })); emb.frustumCulled = false; emb.renderOrder = 40; g.add(emb);
  return { group: g, update(t, fall) { g.visible = fall > 0; for (const { un, i } of items) un.uK.value = smooth(FIRES[i][3] * .8, FIRES[i][3] * .8 + .45, fall); } };
}

// ---------- scene ----------
export function makeAztec({ envMap } = {}) {
  U.uN.value = U.uN.value || noiseTexture();
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV, W / H, .5, 2600);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(2000, 32, 20), new THREE.ShaderMaterial({ uniforms: U, side: THREE.BackSide, depthWrite: false, vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.); }',
    fragmentShader: AIR + /* glsl */`varying vec3 vD; void main(){ vec3 d = normalize(vD); vec3 c = air(d); float e = max(d.y, 0.); vec2 p = vec2(d.x, d.z) / (e + .11); float n = tf(p * .85 + vec2(uT * .012, 0.)) * .62 + tg(p * vec2(2.3, 1.8) + vec2(uT * .02, 3.)) * .38; float cl = smoothstep(.50, .76, n) * smoothstep(.0, .05, e) * smoothstep(.36, .14, e);
      vec3 cc = mix(uHor * .95 + uSunC * .10, uMid * 1.1, smoothstep(.02, .17, e)); c = mix(c, cc, cl * .55); float a = dot(d, normalize(uSky)); c += uDisc * vec3(1., .62, .32) * (smoothstep(.99962, .99985, a) * 5. + pow(max(a, 0.), 2600.) * 1.2); gl_FragColor = vec4(c, 1.); }` }));
  sky.renderOrder = -10; sky.frustumCulled = false; scene.add(sky);
  const sun = new THREE.DirectionalLight(0xffffff, 1), hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0006; sun.shadow.normalBias = .05; scene.add(sun, sun.target, hemi); sun.layers.enable(1); hemi.layers.enable(1);
  const walk = [], city = new THREE.Mesh(cityGeometry(walk), cityMaterial()), temple = new THREE.Mesh(templeGeometry(), city.material), mts = buildMountains(), isl = buildIsland(), rk = rocks(), tf = tufts(), cac = cactus(), eg = eagle(), wd = waders(), cn = canoes(), pp = people(walk), sm = smoke(), ms = mist(), water = buildWater(), pl = plume();
  city.customDepthMaterial = temple.customDepthMaterial = depthMat('city', GROW_HEAD.replace('varying float vM, vH;', ''), 'transformed = growV(transformed);'); for (const m of [city, temple]) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; }
  const wild = new THREE.Group(); wild.add(isl, ...rk, ...tf); scene.add(mts, pl, city, temple, wild, cac, eg.root, wd.group, cn.mesh, pp, sm.group, ...ms, water);
  for (const o of [mts, city, temple, wild, cac, eg.root, wd.group, cn.mesh]) o.traverse(q => q.layers.enable(1)); const top = cac.userData.top, D = LIGHT.dawn, Y = LIGHT.day, K = LIGHT.dusk;
  // key poses for the great city: t, x, y, z, horizon line in screen px
  const KEYS = [[16.2, -15.5, 27.5, 114, 640], [17.7, -12.5, 25, 97, 640], [19.4, -7.5, 21.5, 77, 640], [21.0, -1.5, 21, 65, 648], [22.6, 2.5, 23.5, 66, 655], [24.3, 5, 27, 71, 655], [26, 7, 30, 76, 655]];
  const cat = (a, b, c, d, k) => .5 * (2 * b + (c - a) * k + (2 * a - 5 * b + 4 * c - d) * k * k + (3 * b - a - 3 * c + d) * k * k * k);
  function view(t) {
    if (t < CUT) { const d = 1 - Math.pow(1 - prog(t, 7.4, 14.6), 1.5), k = smoother(prog(t, 13.9, 18.3)), kh = Math.pow(k, .84); return [lerp(-1.7, .5, d) - 25 * k, lerp(3.0, 3.55, d) + 53 * kh, lerp(25.5, 18.9, d) + 182 * k, lerp(752, 764, d) - 135 * smooth(0, .8, k), .10 * k]; }
    let i = 1; while (i < KEYS.length - 3 && t >= KEYS[i + 1][0]) i++; const k = prog(t, KEYS[i][0], KEYS[i + 1][0]), q = j => cat(KEYS[i - 1][j], KEYS[i][j], KEYS[i + 1][j], KEYS[i + 2][j], k); const x = q(1), z = q(3); return [x, q(2), z, q(4), .5 * Math.atan2(-x, z + 17)];
  }
  const vec = (u, f) => u.value.set(f(0), f(1), f(2));
  function update(t) {
    const late = t >= CUT, g = late ? 3 : cityGrow(t), day = late ? 1 : smooth(13.4, 16.6, t), fall = late ? smooth(TL.fall[0] - .15, TL.fall[1], t) : 0, mx = (k, i) => { const q = v => i === undefined ? v[k] : v[k][i]; return lerp(lerp(q(D), q(Y), day), q(K), fall); };
    U.uT.value = t; U.uG.value = g; U.uFall.value = fall; U.uMist.value = 1 - smooth(12.8, 15.6, t); U.uHk.value = Math.exp(lerp(lerp(Math.log(D.hk), Math.log(Y.hk), day), Math.log(K.hk), fall)); U.uDisc.value = mx('disc') * (late ? 1 : 1 - smooth(13.5, 14.1, t));
    for (const [n, k] of [['uZen', 'zen'], ['uMid', 'mid'], ['uHor', 'hor'], ['uGlow', 'glow'], ['uHaze', 'haze'], ['uDeep', 'deep'], ['uSunC', 'sun'], ['uSky', 'sky'], ['uDir', 'dir']]) vec(U[n], i => late && k === 'sky' ? K.sky[i] : mx(k, i)); // the dusk glow stays put after the cut
    U.uDir.value.y += .55 * Math.sin(PI * day) * (late ? 0 : 1); U.uDir.value.normalize(); U.uSky.value.normalize();
    U.uFire.value.forEach((f, i) => { f.w = FIRES[i][2] * smooth(FIRES[i][3] * .8, FIRES[i][3] * .8 + .45, fall) * (.88 + .08 * Math.sin(t * 11 + i * 2) + .06 * Math.sin(t * 17.3 + i)); });
    const [x, y, z, hz, yaw] = view(t); camera.position.set(x, y, z); camera.rotation.set(-Math.atan((H / 2 - hz) / F), -yaw, 0, 'YXZ'); camera.updateMatrixWorld();
    // light and its shadow window follow the shot
    const wide = late ? 58 : lerp(13, 105, smoother(prog(t, 13.9, 17.4))), cz = late ? z - 62 : lerp(4, -4, prog(wide, 13, 105)), dir = U.uDir.value; sun.target.position.set(late ? x * .5 : 0, 0, cz); sun.position.copy(sun.target.position).addScaledVector(dir, 220); sun.color.setRGB(...[0, 1, 2].map(i => mx('sun', i))); sun.intensity = mx('sunI');
    const sc = sun.shadow.camera; sc.left = -wide; sc.right = wide; sc.top = wide; sc.bottom = -wide; sc.near = 20; sc.far = 420; sc.updateProjectionMatrix(); sun.shadow.normalBias = wide * .0016; hemi.color.setRGB(...[0, 1, 2].map(i => mx('up', i))); hemi.groundColor.setRGB(...[0, 1, 2].map(i => mx('dn', i))); hemi.intensity = mx('hemi') * PI * .55;
    const ts = late ? 1 : .36 * spr(prog(g, .015, .17)) + .34 * smooth(.25, .95, g); temple.visible = ts > .001; temple.scale.set(ts, ts, ts); temple.position.set(TEMPLE.x, TEMPLE.y - (late ? 0 : .8 * (1 - smooth(0, .1, g))), late ? TEMPLE.z : lerp(-8, TEMPLE.z, smooth(.2, .95, g)));
    city.visible = pp.visible = cn.mesh.visible = g > 0; wild.visible = cac.visible = !late; pl.position.x = Math.sin(PEAK[0]) * PEAK[1] + 60; for (const m of ms) m.visible = U.uMist.value > .002;
    eg.update(t, top); wd.update(t); cn.update(t, g, fall); sm.update(t, fall);
  }
  return { scene, camera, update };
}
