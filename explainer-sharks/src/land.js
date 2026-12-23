// Land before and after the first trees: a bare Ordovician shore, tiny moss-like plants, then a Calamophyton-like forest.
// World: metres, y up, sea level at y = 0, camera looks down -z. Everything is a pure function of t.
import { THREE, TL, W, H, PI, TAU, clamp, lerp, prog, eio, esin, eout, grow, rng } from './core.js';

const FOV = 55, F = H / 2 / Math.tan(FOV * PI / 360);      // focal length in screen px
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

// ---------- CPU noise ----------
const h2 = (x, y) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function n2(x, y) { const i = Math.floor(x), j = Math.floor(y); let a = x - i, b = y - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); return lerp(lerp(h2(i, j), h2(i + 1, j), a), lerp(h2(i, j + 1), h2(i + 1, j + 1), a), b); }
function fb2(x, y, o = 5) { let s = 0, a = 0.5; for (let i = 0; i < o; i++) { s += a * n2(x, y); x = x * 2.03 + 11.3; y = y * 2.03 + 5.7; a *= 0.5; } return s; }
const ridged = (x, y) => { let s = 0, a = 0.5; for (let i = 0; i < 4; i++) { const v = 1 - Math.abs(2 * n2(x, y) - 1); s += a * v * v; x = x * 2.1 + 3.1; y = y * 2.1 + 9.2; a *= 0.5; } return s; };
const smooth = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };

// ---------- terrain ----------
// signed distance-like "landness": > 0 on land, < 0 in the sea
function shore(x, z) {
  const d = -z, front = 3.5 - z + 1.7 * (fb2(x * 0.6 + 3, z * 0.4, 3) - 0.45);
  const side = x + 7.5 - 6.6 * smooth(5, 25, d) - 0.02 * Math.max(d - 25, 0) + 3.2 * (fb2(z * 0.16 + 9, x * 0.1, 3) - 0.45);
  const k = clamp(0.5 + 0.5 * (side - front) / 2); return lerp(side, front, k) - 2 * k * (1 - k) * 0.5;
}
// low rock shelves that carry the moss: x, z, radius, height
const MOUNDS = [[-0.17, -1.12, 0.40, 0.10], [0.36, -1.62, 0.46, 0.13], [-0.42, -2.25, 0.55, 0.17], [0.5, -3.0, 0.65, 0.20], [-0.15, -3.5, 0.6, 0.2]];
// hollows that hold the tide pools: x, z, radius
const POOLS = [[0.45, 0.35, 0.75], [-0.85, -0.25, 0.6], [-1.15, -3.7, 1.15], [1.45, -2.4, 0.8], [0.35, -6.4, 1.5], [-2.2, -8.4, 1.6], [1.5, -9.8, 1.4], [-0.1, 1.9, 0.7], [-1.2, 2.2, 0.6]];
function groundY(x, z) {
  const L = shore(x, z), d = -z;
  if (L < -6) return -1.5;
  let h = L < 0 ? L * 0.23 : 0.03 + 0.05 * smooth(0, 2.5, L);
  h += smooth(6, 34, d) * smooth(0, 11, L) * 1.5 + smooth(3, 12, d) * smooth(0, 5, L) * 0.2;
  const land = smooth(-1.5, 0.8, L);
  h += land * ((fb2(x * 0.95 + 4, z * 0.8, 4) - 0.475) * 0.52 + (ridged(x * 0.42 + 2.3, z * 0.36 + 1.7) - 0.4) * 0.2 * smooth(1.5, 7, d));
  for (const [mx, mz, r, a] of MOUNDS) { const q = Math.hypot(x - mx, (z - mz) * 1.15) / r + 0.35 * (fb2(x * 3 + mx * 9, z * 3, 2) - 0.37); if (q < 1.3) { const top = a + 0.05 * (fb2(x * 4, z * 4, 3) - 0.45), k = 1 - smooth(0.4, 1.3, q); h = lerp(h, Math.max(h, top), k); } }
  for (const [mx, mz, r] of POOLS) { const q = Math.hypot(x - mx, (z - mz) * 1.25) / r + 0.8 * (fb2(x * 1.6 + mx * 9, z * 1.6, 3) - 0.44); if (q < 1.4) h = lerp(h, Math.min(h, -0.12 + 0.08 * q), 1 - smooth(0.75, 1.3, q)); }
  // stepped ledges, like bedded shore rock
  const st = 0.062, w = h / st + 1.1 * (fb2(x * 1.7 + 20, z * 1.7, 3) - 0.4), f = w - Math.floor(w), sharp = f < 0.62 ? f * 0.35 : 0.217 + (f - 0.62) * 2.06;
  h = lerp(h, h + (sharp - f) * st, 0.85 * land);
  return h + land * (fb2(x * 7, z * 7, 3) - 0.44) * 0.03;
}
const warpU = (x, X, a) => Math.sign(x) * Math.log(1 + Math.abs(x) * a) / Math.log(1 + X * a);   // log-warped lookup: fine near the origin
const HX = 70, HZ = 110, HA = 0.6;

// ---------- baked textures ----------
function dataTexture(d, N, aniso, wrap = THREE.RepeatWrapping, mip = true) {
  const h = new Uint16Array(d.length); for (let i = 0; i < d.length; i++) h[i] = THREE.DataUtils.toHalfFloat(d[i]);
  const t = new THREE.DataTexture(h, N, N, THREE.RGBAFormat, THREE.HalfFloatType); t.wrapS = t.wrapT = wrap; t.magFilter = THREE.LinearFilter; t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.generateMipmaps = mip; t.anisotropy = aniso; t.needsUpdate = true; return t;
}
function noiseTexture() { // two fbm channels + gradient of the first, 8 cells per tile
  const N = 512, d = new Float32Array(N * N * 4), wrap = (i, p) => ((i % p) + p) % p;
  const pn = (x, y, per, s) => { const i = Math.floor(x), j = Math.floor(y); let a = x - i, b = y - j; a = a * a * a * (a * (a * 6 - 15) + 10); b = b * b * b * (b * (b * 6 - 15) + 10); const i0 = wrap(i, per) + s, i1 = wrap(i + 1, per) + s, j0 = wrap(j, per), j1 = wrap(j + 1, per); return lerp(lerp(h2(i0, j0), h2(i1, j0), a), lerp(h2(i0, j1), h2(i1, j1), a), b); };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) for (let c = 0; c < 2; c++) { let s = 0, a = 0.5, per = 8; for (let o = 0; o < 5; o++) { s += a * pn(x / N * per, y / N * per, per, 1000 * (c * 7 + o + 1)); a *= 0.5; per *= 2; } d[(y * N + x) * 4 + c] = s; }
  const at = (x, y) => d[(((y + N) % N) * N + ((x + N) % N)) * 4], k = N / 8 / 2;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const o = (y * N + x) * 4; d[o + 2] = (at(x + 1, y) - at(x - 1, y)) * k; d[o + 3] = (at(x, y + 1) - at(x, y - 1)) * k; }
  return dataTexture(d, N, 1);
}
function slabTexture() { // tileable cells: RG = height gradient, B = distance to the crack, A = cell id
  const N = 1024, P = 9, d = new Float32Array(N * N * 4), hgt = new Float32Array(N * N), w = i => ((i % P) + P) % P;
  const px = [], py = []; for (let j = 0; j < P; j++) for (let i = 0; i < P; i++) { px.push(0.1 + 0.8 * h2(i + 31, j + 5)); py.push(0.1 + 0.8 * h2(i + 77, j + 19)); }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N * P, v = y / N * P, ci = Math.floor(u), cj = Math.floor(v); let md = 9, mx = 0, my = 0, mi = 0, mj = 0, b = 9;
    for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) { const q = w(j) * P + w(i), rx = i + px[q] - u, ry = j + py[q] - v, dd = rx * rx + ry * ry; if (dd < md) { md = dd; mx = rx; my = ry; mi = i; mj = j; } }
    for (let j = mj - 2; j <= mj + 2; j++) for (let i = mi - 2; i <= mi + 2; i++) { const q = w(j) * P + w(i), ex = i + px[q] - u - mx, ey = j + py[q] - v - my, l = Math.sqrt(ex * ex + ey * ey); if (l > 1e-4) b = Math.min(b, (0.5 * (2 * mx + ex) * ex + 0.5 * (2 * my + ey) * ey) / l); }
    const o = (y * N + x) * 4, a = h2(w(mi) + 201, w(mj) + 3) - 0.5, c = h2(w(mi) + 401, w(mj) + 9) - 0.5; d[o + 2] = b; d[o + 3] = h2(w(mi) + 91, w(mj) + 63);
    hgt[y * N + x] = -(mx * a + my * c) * 0.15 + 0.2 * Math.sqrt(clamp(b / 0.36));
  }
  const at = (x, y) => hgt[((y + N) % N) * N + ((x + N) % N)], k = N / P / 2;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const o = (y * N + x) * 4; d[o] = clamp((at(x + 1, y) - at(x - 1, y)) * k, -1.2, 1.2); d[o + 1] = clamp((at(x, y + 1) - at(x, y - 1)) * k, -1.2, 1.2); }
  return dataTexture(d, N, 2);
}
function heightTexture() { // R = ground height, G = landness, log-warped
  const N = 384, d = new Float32Array(N * N * 4), un = (v, X) => Math.sign(v) * (Math.exp(Math.abs(v) * Math.log(1 + X * HA)) - 1) / HA;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = un((i + 0.5) / N * 2 - 1, HX), z = un((j + 0.5) / N * 2 - 1, HZ), o = (j * N + i) * 4; d[o] = groundY(x, z); d[o + 1] = clamp(shore(x, z), -40, 40); }
  return dataTexture(d, N, 1, THREE.ClampToEdgeWrapping, false);
}

// ---------- shared sky + haze ----------
const SUN = V3(-0.150, 0.068, -1).normalize();
const U = { uN: { value: null }, uS: { value: null }, uH: { value: null }, uSun: { value: SUN.clone() }, uT: { value: 0 }, uCloud: { value: 0 }, uEra: { value: 0 }, uMoss: { value: 0 }, uGreen: { value: 0 } };
const SKY = /* glsl */`
uniform vec3 uSun; uniform float uT, uCloud, uEra, uMoss, uGreen; uniform sampler2D uN;
float tf(vec2 p){ return texture2D(uN, p * .125).r; } float tg(vec2 p){ return texture2D(uN, p * .125).g; }
vec3 skyGlow(vec3 d, float tight){
  float e = max(d.y, 0.);
  vec3 c = mix(mix(vec3(1.00,.56,.30), vec3(.86,.70,.32), uEra), mix(vec3(.60,.33,.25), vec3(.40,.44,.22), uEra), smoothstep(0., .085, e));
  c = mix(c, mix(vec3(.235,.185,.205), vec3(.135,.215,.150), uEra), smoothstep(.06, .175, e));
  c = mix(c, mix(vec3(.070,.105,.145), vec3(.040,.098,.090), uEra), smoothstep(.15, .31, e));
  c = mix(c, mix(vec3(.028,.052,.085), vec3(.018,.050,.052), uEra), smoothstep(.30, .60, e));
  float a = max(dot(d, uSun), 0.), up = smoothstep(.30, .10, d.y);
  c *= mix(.62, 1., smoothstep(.55, 1., a));
  c += up * (vec3(.62,.30,.10) * pow(a, 26.) * .55 + tight * (vec3(1.,.55,.20) * pow(a, 260.) * .9 + vec3(1.,.72,.38) * pow(a, 1800.) * 1.4));
  return c;
}
vec3 hazeCol(vec3 d){ return skyGlow(normalize(vec3(d.x, max(d.y, 0.) * .6 + .012, d.z)), .10); }
vec4 hazeAt(vec3 wp, float k){
  vec3 v = wp - cameraPosition; float dist = length(v), low = exp(-max(wp.y, 0.) * .35);
  return vec4(hazeCol(v / dist) * .92, clamp(1. - exp(-pow(dist * k * (.6 + .5 * low), 1.3)), 0., 1.));
}
`;
const HAZE = 0.0145;
// nine point samples with smooth weights: as soft as the stock filter for a third of the cost
const SOFT = /* glsl */`
  { vec3 sc = shadowCoord.xyz / shadowCoord.w; sc.z += shadowBias; if (sc.x < 0. || sc.x > 1. || sc.y < 0. || sc.y > 1. || sc.z > 1.) return 1.;
    vec2 q = sc.xy * shadowMapSize, b = floor(q), f = q - b, px = 1. / shadowMapSize; vec3 wx = vec3(.5 * (1. - f.x) * (1. - f.x), .5 + f.x - f.x * f.x, .5 * f.x * f.x), wy = vec3(.5 * (1. - f.y) * (1. - f.y), .5 + f.y - f.y * f.y, .5 * f.y * f.y); float s = 0.;
    for (int j = 0; j < 3; j++) for (int i = 0; i < 3; i++) s += wx[i] * wy[j] * step(sc.z, unpackRGBAToDepth(texture2D(shadowMap, (b + (vec2(i, j) - 1.) * shadowRadius + .5) * px)));
    return s; }
`;
const SHADOW = THREE.ShaderChunk.shadowmap_pars_fragment.replace(/(float getShadow\([^)]*\)\s*\{)/, '$1' + SOFT);
// patch a lit material: cheap soft shadows, own colour / normal / gloss code, haze worked out per vertex
function hazy(mat, { head = '', color = '', normal = '', spec = '', post = '', vert = '', vhead = '', k = HAZE, key = '' } = {}) {
  mat.customProgramCacheKey = () => ['land', key, head, color, normal, spec, post, vert, vhead, k].join('|');
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, mat.userData.uniforms || {});
    s.vertexShader = 'varying vec3 vWP; varying vec4 vHz;\n' + SKY + vhead + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + vert).replace('#include <project_vertex>', `#include <project_vertex>
      vec4 wp4 = vec4(transformed, 1.);
      #ifdef USE_INSTANCING
        wp4 = instanceMatrix * wp4;
      #endif
      vWP = (modelMatrix * wp4).xyz; vHz = hazeAt(vWP, ${k.toFixed(4)});`);
    s.fragmentShader = 'varying vec3 vWP; varying vec4 vHz;\n' + SKY + head + '\n' + s.fragmentShader
      .replace('#include <shadowmap_pars_fragment>', SHADOW)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + color)
      .replace('#include <lights_phong_fragment>', '#include <lights_phong_fragment>\n' + spec)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + normal)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>\n${post}\n gl_FragColor.rgb = mix(gl_FragColor.rgb, vHz.rgb, vHz.a);`);
  };
  return mat;
}
// wet rock mirrors the sky at grazing angles; moss threshold is shared by ground and boulders
const WET = /* glsl */`
float gWet, gMoss; vec3 i2w(vec3 n){ return normalize((vec4(n, 0.) * viewMatrix).xyz); }
vec3 wetSky(vec3 vn, vec3 wp){ vec3 n = i2w(vn), v = normalize(wp - cameraPosition), r = reflect(v, n); r.y = abs(r.y) + .03; r = normalize(r);
  float f = .035 + .75 * pow(1. - clamp(dot(-v, n), 0., 1.), 4.); float e = r.y, a = max(dot(r, uSun), 0.); a *= a; a *= a; a *= a;
  vec3 c = mix(mix(vec3(.80,.46,.27), vec3(.58,.56,.26), uEra), mix(vec3(.12,.13,.17), vec3(.06,.13,.11), uEra), smoothstep(0., .22, e)); return (c * mix(1., .45, smoothstep(.2, .7, e)) + vec3(.7,.36,.14) * a * a * smoothstep(.4, .1, e)) * f; }
vec3 mossCol(float a, float b){ return mix(vec3(.018,.050,.010), vec3(.135,.245,.040), clamp(a * 1.5 - .3 + .4 * (b - .5), 0., 1.)); }
`;

// ---------- ground ----------
const PATCH = []; // moss patch centres: x, z, r, delay  (filled below, also sent to the shader)
{ const r = rng(5); const at = [[-0.20, -1.10, 0.23, 0], [0.33, -1.55, 0.25, 0.14], [-0.40, -2.2, 0.32, 0.26], [0.05, -1.95, 0.15, 0.3], [0.47, -2.9, 0.36, 0.38], [-0.12, -3.4, 0.4, 0.46], [-0.75, -1.65, 0.2, 0.42]]; for (const p of at) PATCH.push([p[0] + (r() - 0.5) * 0.02, p[1], p[2], p[3]]); }
const GROUND = {
  head: WET + `uniform sampler2D uS; uniform vec4 uP[${PATCH.length}]; vec2 gGrad;`,
  color: /* glsl */`
    vec3 wp = vWP; float gd = length(wp - cameraPosition);
    vec2 q = wp.xz + .22 * vec2(tf(wp.xz * .9), tg(wp.xz * .9));
    vec4 s1 = texture2D(uS, q * vec2(1.05, 1.5) / 9.), s2 = texture2D(uS, (wp.zx * 9.5 + 3.) / 9.);
    vec4 nf = texture2D(uN, wp.xz * 5.5 * .125), nh = texture2D(uN, wp.zx * 23. * .125);
    float big = tf(wp.xz * .5 + 3.), fine = .6 * nf.r + .4 * nh.g, near = smoothstep(14., 4., gd);
    float grav = smoothstep(.49, .57, tg(wp.xz * .62 + 1.7) + .10 * (fine - .5));              // pockets of gravel between slabs
    float ck = smoothstep(.46, .60, tg(wp.xz * .43 + 5.)) * .8, crack = mix(1., smoothstep(.0, .045 + .03 * nf.g, s1.z), ck), peb = smoothstep(.0, .10, s2.z);
    vec3 rock = mix(vec3(.050,.052,.058), vec3(.150,.125,.105), smoothstep(.30, .70, .5 * s1.w + .5 * big)) * (.55 + .9 * fine);
    rock = mix(rock, vec3(.23,.145,.085) * (.6 + .8 * fine), smoothstep(.52, .68, tg(wp.xz * 1.9)) * .55);
    vec3 pebc = mix(vec3(.060,.060,.066), vec3(.30,.24,.19), s2.w * s2.w) * (.6 + .8 * nh.r);
    vec3 g = mix(rock * mix(.30, 1., crack), pebc * mix(.12, 1., peb), grav);
    float wl = wp.y + .10 * (big - .5) + .05 * (nf.g - .5);
    gWet = clamp(smoothstep(.17, .03, wl) + .55 * smoothstep(.50, .62, tf(wp.xz * 1.3 + 7.)), 0., 1.) * (1. - .55 * uEra * smoothstep(.05, .2, wp.y));
    g *= mix(1., .46, gWet);
    g *= mix(1., .35, smoothstep(0., -.25, wp.y));
    // moss: patches spreading from their centres, then a wide green carpet in the age of trees
    float m = 0.; for (int i = 0; i < ${PATCH.length}; i++) { float r = length(wp.xz - uP[i].xy) / uP[i].z, k = clamp((uMoss - uP[i].w) / .5, 0., 1.); m = max(m, k * 1.25 - r); }
    float edge = .9 * (fine - .5) + .9 * (tg(wp.xz * 7.) - .5), slope = i2w(normalize(vNormal)).y; edge += .7 * smoothstep(.95, .55, slope) * -1.;
    gMoss = smoothstep(-.02, .22, m + edge - .12) * step(.001, uMoss) * smoothstep(.005, .045, wp.y);
    float carpet = smoothstep(.40, .60, .55 * tf(wp.xz * .8 + 11.) + .45 * tg(wp.xz * 3.1) + .50 * (uGreen - .62) + .34 * (fine - .5)) * smoothstep(.02, .10, wp.y) * smoothstep(.45, .8, slope + .5 * (fine - .5)) * smoothstep(0., .25, uGreen);
    gMoss = max(gMoss, carpet * .92);
    vec4 n34 = texture2D(uN, wp.xz * 34. * .125); float mt = .55 * n34.r + .3 * nh.r + .25 * nf.g;
    diffuseColor.rgb = mix(g, mossCol(mt, big) * .85, gMoss);
    gWet *= 1. - gMoss;
    gGrad = mix(s1.xy * vec2(1.05, 1.5) * .20 * ck, s2.yx * 9.5 * .032 * near, grav) + nf.ba * 5.5 * .016 + nh.ab * 23. * .0036 * near;
    gGrad *= smoothstep(.30, .80, slope); gWet *= mix(.35, 1., smoothstep(.40, .80, slope)); // steep faces would only show stretched streaks
    gGrad = mix(gGrad, n34.ba * .6 * near + nf.ba * .25, gMoss * .8);
  `,
  spec: 'material.specularShininess = mix(9., 130., gWet); material.specularStrength = (1. - gMoss) * smoothstep(-.03, .0, vWP.y) * mix(.6, 1.15, gWet);',
  normal: 'normal = normalize(normal - (viewMatrix * vec4(gGrad.x, 0., gGrad.y, 0.)).xyz);',
  post: 'gl_FragColor.rgb += wetSky(normal, vWP) * mix(.10, .95, gWet) * (1. - gMoss) * smoothstep(-.02, .0, vWP.y); gl_FragColor.rgb += gMoss * diffuseColor.rgb * vec3(.17,.20,.06);',
};
function buildGround() {
  const NX = 210, NZ = 300, pos = new Float32Array((NX + 1) * (NZ + 1) * 3), idx = [], A = 3.4, zs = [];
  // rows: fine steps where the moss close-up happens, growing outwards both ways
  for (let j = 0; j <= NZ; j++) { const u = j / NZ, near = 0.20; zs.push(u < near ? lerp(6.8, 0, 1 - Math.pow(1 - u / near, 1.35)) : -(Math.exp((u - near) / (1 - near) * 4.55) - 1) * (130 / (Math.exp(4.55) - 1))); }
  for (let j = 0; j <= NZ; j++) {
    const z = zs[j], half = 6 + Math.max(-z, 0) * 0.5;
    for (let i = 0; i <= NX; i++) { const u = i / NX * 2 - 1, x = Math.sinh(u * A) / Math.sinh(A) * half, o = (j * (NX + 1) + i) * 3; pos[o] = x; pos[o + 1] = groundY(x, z); pos[o + 2] = z; }
  }
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + NX + 1; if (Math.max(pos[a * 3 + 1], pos[b * 3 + 1], pos[a * 3 + 4], pos[b * 3 + 4]) < -0.9) continue; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const mat = new THREE.MeshPhongMaterial({ color: 0xffffff, specular: 0x0c0c0c }); mat.userData.uniforms = { uP: { value: PATCH.map(p => new THREE.Vector4(...p)) } };
  const m = new THREE.Mesh(g, hazy(mat, GROUND)); m.receiveShadow = true; m.castShadow = true; m.frustumCulled = false; return m;
}

// ---------- boulders ----------
function boulders() {
  const out = [], r = rng(41), q = V3(), o = new THREE.Object3D();
  const mat = hazy(new THREE.MeshPhongMaterial({ color: 0xffffff, specular: 0x0c0c0c }), { head: WET + 'vec2 gR;', key: 'boulder',
    color: /* glsl */`vec2 fp = vec2(vWP.x + vWP.z * .7, vWP.y); vec4 b1 = texture2D(uN, fp * vec2(2.2, 5.) * .125), b2 = texture2D(uN, fp * vec2(9., 14.) * .125), b3 = texture2D(uN, vWP.xz * 1.7 * .125);
      float fine = .55 * b1.r + .45 * b2.g; gR = b1.ba * vec2(2.2, 5.) * .10 + b2.ba * vec2(9., 14.) * .022; vec3 up = i2w(normalize(vNormal));
      gWet = smoothstep(.30, .04, vWP.y + .15 * (b3.g - .5)); vec3 g = mix(vec3(.050,.050,.056), vec3(.185,.140,.108), smoothstep(.34, .66, b3.r * .5 + b1.g * .5)) * (.35 + 1.3 * fine) * mix(.75, 1.15, up.y * .5 + .5); g *= mix(1., .45, gWet);
      gMoss = smoothstep(.42, .60, b3.g + .5 * (fine - .5) + .55 * (uGreen - .78)) * smoothstep(0., .25, uGreen) * smoothstep(.15, .75, up.y + .9 * (fine - .5));
      diffuseColor.rgb = mix(g, mossCol(fine, b3.r) * .8, gMoss);`,
    spec: 'material.specularShininess = mix(10., 130., gWet); material.specularStrength = (1. - gMoss) * mix(.6, 1.1, gWet);',
    normal: 'vec3 bn = i2w(normal), bt = normalize(vec3(bn.z, 0., -bn.x) + 1e-4); normal = normalize(normal - (viewMatrix * vec4(bt * gR.x + vec3(0., gR.y, 0.), 0.)).xyz);',
    post: 'gl_FragColor.rgb += wetSky(normal, vWP) * mix(.12, .9, gWet) * (1. - gMoss); gl_FragColor.rgb += gMoss * diffuseColor.rgb * vec3(.17,.20,.06);' });
  // hand-placed anchors first (x, z, size), then a scatter
  const fixed = [[1.55, -4.6, 0.55], [-1.75, -5.6, 0.5], [2.5, -8.5, 1.1], [3.7, -10.5, 1.5], [-3.0, -9.2, 0.75], [5.4, -15, 2.3], [7.4, -20, 3.2], [-2.7, -17.5, 0.8], [-4.0, -21, 1.1], [1.15, 1.35, 0.26], [-1.2, 0.7, 0.24], [-1.3, 3.4, 0.33], [1.6, 3.0, 0.42], [-5.2, -27, 1.5], [-3.8, -34, 1.6]];
  const per = 70;
  for (let v = 0; v < 3; v++) {
    const g = new THREE.IcosahedronGeometry(1, 5), p = g.attributes.position, s = 13 + v * 31;
    const cuts = Array.from({ length: 11 }, () => { const a = r() * TAU, z = r() * 2 - 1, k = Math.sqrt(1 - z * z); return [V3(k * Math.cos(a), z, k * Math.sin(a)), 0.5 + r() * 0.3]; });
    for (let i = 0; i < p.count; i++) { q.fromBufferAttribute(p, i); for (const [n, d] of cuts) { const k = q.dot(n) - d; if (k > 0) q.addScaledVector(n, -k * 0.93); } q.multiplyScalar(1 + 0.34 * (fb2(q.x * 1.9 + s, q.y * 1.9 + q.z * 1.7, 5) - 0.45) + 0.07 * (ridged(q.x * 1.5 + q.z + s, q.y * 3.2) - 0.4)); p.setXYZ(i, q.x, q.y * 0.72, q.z); }
    g.computeVertexNormals();
    const m = new THREE.InstancedMesh(g, mat, per); m.castShadow = m.receiveShadow = true; m.frustumCulled = false;
    for (let i = 0; i < per; i++) {
      let x, z, sz; const f = fixed[i * 3 + v];
      if (f) [x, z, sz] = f; else for (let k = 0; k < 30; k++) { const d = 0.5 + 44 * Math.pow(r(), 1.5); z = 2.2 - d; x = (r() * 2 - 1) * (0.8 + d * 0.36); sz = (0.03 + 0.12 * Math.pow(r(), 3)) * (0.8 + d * 0.09); if ((Math.abs(x) > 0.55 || z < -5) && groundY(x, z) > -0.15 && !MOUNDS.some(b => Math.hypot(b[0] - x, b[1] - z) < b[2] + sz)) break; sz = 0; }
      o.position.set(x, groundY(x, z) + sz * 0.15, z); o.rotation.set((r() - 0.5) * 0.5, r() * TAU, (r() - 0.5) * 0.5); o.scale.set(sz * (0.85 + r() * 0.5), sz * (0.7 + r() * 0.5), sz * (0.85 + r() * 0.5)); if (!sz) o.scale.setScalar(1e-4);
      o.updateMatrix(); m.setMatrixAt(i, o.matrix);
    }
    out.push(m);
  }
  return out;
}

// ---------- far hills ----------
function range(z, seed, profile, k) {
  const N = 420, half = -z * 0.5, pos = [], up = [], idx = [];
  for (let i = 0; i <= N; i++) { const u = i / N * 2 - 1, x = u * half, y = profile(u, seed); pos.push(x, -3, z, x, y, z); up.push(y, y); if (i < N) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('top', new THREE.Float32BufferAttribute(up, 1)); g.setIndex(idx);
  const m = new THREE.ShaderMaterial({ uniforms: { ...U, uK: { value: k } }, side: THREE.DoubleSide,
    vertexShader: 'attribute float top; varying float vTop; varying vec3 vP; void main(){ vTop = top; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: SKY + /* glsl */`uniform float uK; varying float vTop; varying vec3 vP;
      void main(){ vec3 v = normalize(vP - cameraPosition); float dn = max(vTop - vP.y, 0.);
        float tex = tf(vec2(vP.x * .14, vP.y * .36) + uK * 40.), gul = tg(vec2(vP.x * .42 + dn * .35 + tex * 1.6, vP.y * .10 + uK * 9.));
        vec3 rock = mix(mix(vec3(.10,.070,.062), vec3(.040,.075,.036), uGreen * .9), vec3(.26,.16,.11) * mix(vec3(1.), vec3(.6,1.1,.5), uGreen), smoothstep(.40,.62,gul)) * .9;
        float a = max(dot(v, uSun), 0.); rock += vec3(1.,.50,.20) * pow(a, 60.) * smoothstep(1.4, 0., dn) * .4;
        float mist = clamp(uK + (1. - uK) * exp(-max(vP.y, 0.) * .34) * .8, 0., 1.);
        gl_FragColor = vec4(mix(rock, hazeCol(v), mist), 1.); }` });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; return mesh;
}

// ---------- water: one sheet at y = 0; the rock pokes through it, so hollows become tide pools ----------
function buildWater(scene) {
  const NX = 110, NZ = 150, pos = [], idx = [], A = 3;
  for (let j = 0; j <= NZ; j++) { const u = j / NZ, z = 7.5 - (Math.exp(u * 5) - 1) * (420 / (Math.exp(5) - 1)), half = 7 + (7.5 - z) * 0.55; for (let i = 0; i <= NX; i++) pos.push(Math.sinh((i / NX * 2 - 1) * A) / Math.sinh(A) * half, 0, z); }
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + NX + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  const S = window.SCALE || 1, rt = new THREE.WebGLRenderTarget(Math.round(W * S * 0.33), Math.round(H * S * 0.33), { type: THREE.HalfFloatType }), texM = new THREE.Matrix4();
  const LOOK = /* glsl */`uniform sampler2D uH; vec2 gl2(vec2 p){ vec2 w = sign(p) * log(1. + abs(p) * ${HA.toFixed(2)}) / vec2(${Math.log(1 + HX * HA).toFixed(5)}, ${Math.log(1 + HZ * HA).toFixed(5)}); return texture2D(uH, w * .5 + .5).rg; }
    float swell(vec2 p, float L){ float o = smoothstep(.6, -2.5, L), n = tf(p * .35); return o * (.050 * sin(L * 2.3 + uT * 1.9 + n * 5.) + .025 * sin(p.x * 1.7 - p.y * 1.1 + uT * 1.3)); }`;
  const m = new THREE.ShaderMaterial({ transparent: true, premultipliedAlpha: true, depthWrite: true, uniforms: { ...U, uR: { value: rt.texture }, uTM: { value: texM } },
    vertexShader: SKY.replace(/varying/g, '') + LOOK + 'uniform mat4 uTM; varying vec3 vP; varying vec4 vR, vHz; void main(){ vP = position; float L = gl2(vP.xz).y; vP.y += swell(vP.xz, L) * smoothstep(60., 20., length(vP.xz)); vHz = hazeAt(vP, .0092); vR = uTM * vec4(position, 1.); gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }',
    fragmentShader: SKY + LOOK + /* glsl */`uniform sampler2D uR; varying vec3 vP; varying vec4 vR, vHz;
      void main(){
        vec3 v = vP - cameraPosition; float dist = length(v); v /= dist; vec2 hl = gl2(vP.xz); float L = hl.y, dep = max(vP.y - hl.x, 0.), open = smoothstep(.8, -2., L);
        vec2 p = vP.xz; float att = 1. / (1. + dist * .035);
        vec2 gr = texture2D(uN, (p * vec2(1.6, 2.6) + vec2(.10, .28) * uT) * .125).ba * .055 + texture2D(uN, (p.yx * 4.7 + vec2(-.32, .22) * uT) * .125).ba * .05;
        gr *= mix(.10, 1.5, open) * att; gr.y += open * .16 * att * cos(L * 2.3 + uT * 1.9 + tf(p * .35) * 5.) * smoothstep(-14., -1., L);
        vec3 n = normalize(vec3(-gr.x, 1., -gr.y)); float c = clamp(dot(-v, n), 0., 1.), fr = .022 + .978 * pow(1. - c, 5.);
        vec3 r = reflect(v, n); r.y = abs(r.y) + .004; r = normalize(r);
        vec3 sky = skyGlow(r, .55); float sg = max(dot(r, uSun), 0.); sky += vec3(1.,.62,.28) * (pow(sg, 900.) * 9. + pow(sg, 120.) * .8) * mix(.35, 1., open);
        vec2 ruv = vR.xy / vR.w + vec2(gr.x, gr.y * .7) * .35; vec4 rf = texture2D(uR, clamp(ruv, .002, .998)); vec3 refl = mix(sky, rf.rgb / max(rf.a, .01), clamp(rf.a, 0., 1.));
        float trans = exp(-dep * mix(5.5, 3.6, open)); vec3 body = mix(vec3(.018,.060,.064), vec3(.022,.066,.044), uEra) + vec3(.03,.13,.12) * open * exp(-dep * 1.6);
        vec3 col = refl * fr + body * (1. - fr) * (1. - trans); float al = 1. - (1. - fr) * trans;
        // surf: rolling foam lines close to the shore and a thin lace where the sheet meets rock
        float n1 = tf(p * 6. + vec2(0., uT * .15)), n2 = tg(p * 17.), ph = L * 2.3 + uT * 1.9 + tf(p * .35) * 5.;
        float crest = pow(.5 + .5 * sin(ph + .6), 7.) * smoothstep(-5.5, -.8, L) * smoothstep(1.2, -.1, L);
        float lace = smoothstep(.085, .0, dep) * smoothstep(1.6, .0, L) * (.6 + .4 * sin(ph));
        float fo = smoothstep(.40, .66, crest * .62 + lace * .42 + (n1 - .5) * .9 + (n2 - .5) * .6) * smoothstep(40., 12., dist);
        vec3 fc = vec3(.52,.44,.38) + vec3(.4,.22,.1) * pow(max(dot(v, uSun), 0.), 8.);
        col = mix(col, fc, fo * .8); al = mix(al, 1., fo * .8);
        col = mix(col, vHz.rgb * al, vHz.a);
        gl_FragColor = vec4(col, al);
      }` });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 20;
  // planar reflection at low resolution (layer 1 only), so every frame is still self-contained
  const cam2 = new THREE.PerspectiveCamera(); cam2.layers.set(1); const plane = new THREE.Plane(), cp = new THREE.Vector4(), qv = new THREE.Vector4(), clr = new THREE.Color(); let busy = false;
  mesh.onBeforeRender = (R, sc, cam) => {
    if (busy || cam === cam2) return; busy = true;
    cam2.projectionMatrix.copy(cam.projectionMatrix); cam2.matrixAutoUpdate = false; cam2.matrixWorldAutoUpdate = false;
    // mirror the camera in y = 0; flipping its local x too keeps the winding order
    const M = new THREE.Matrix4().makeScale(1, -1, 1).multiply(cam.matrixWorld).multiply(new THREE.Matrix4().makeScale(1, -1, 1)); cam2.matrixWorld.copy(M); cam2.matrixWorldInverse.copy(M).invert();
    texM.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(cam2.projectionMatrix).multiply(cam2.matrixWorldInverse);
    plane.set(V3(0, 1, 0), -0.0).applyMatrix4(cam2.matrixWorldInverse); cp.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const e = cam2.projectionMatrix.elements; qv.set((Math.sign(cp.x) + e[8]) / e[0], (Math.sign(cp.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); cp.multiplyScalar(2 / cp.dot(qv)); e[2] = cp.x; e[6] = cp.y; e[10] = cp.z + 1; e[14] = cp.w; cam2.projectionMatrixInverse.copy(cam2.projectionMatrix).invert();
    const old = R.getRenderTarget(), au = R.shadowMap.autoUpdate, ca = R.getClearAlpha(); R.getClearColor(clr); R.shadowMap.autoUpdate = false; mesh.visible = false;
    R.setRenderTarget(rt); R.setClearColor(0, 0); R.state.buffers.depth.setMask(true); R.state.buffers.color.setMask(true); // the sky leaves depth writes off, which would skip this clear and keep last frame's depth
    R.clear(true, true, true); R.render(sc, cam2);
    R.setRenderTarget(old); R.setClearColor(clr, ca); R.shadowMap.autoUpdate = au; mesh.visible = true; busy = false;
  };
  return mesh;
}

// ---------- the first trees ----------
// Growth runs in the vertex shader. aA = branch foot on the trunk (xyz) + order 0..1, w < 0 marks the trunk; aB = tuft foot (xyz) + 1 for tuft vertices.
const spr = x => { x = clamp(x); return (1 - Math.exp(-5.5 * x) * Math.cos(8.5 * x)) / (1 - Math.exp(-5.5) * Math.cos(8.5)); };
const TREE_HEAD = inst => `attribute vec4 aA, aB; uniform float uTT; ${inst ? 'attribute vec2 iK;' : 'uniform vec2 iK;'} varying float vTuft; varying float vTr;
float spr(float x){ x = clamp(x, 0., 1.); return (1. - exp(-5.5 * x) * cos(8.5 * x)) / 1.00246; }
vec3 treeGrow(vec3 p){
  float k = iK.x, ph = iK.y, g = mix(clamp(k * 1.7, 0., 1.), spr(k * 1.3), .75); vec3 q;
  if (aA.w < 0.) { q = p; q.y *= g; q.xz *= clamp(k * 2.6, 0., 1.) * (.55 + .45 * clamp(k * 1.2, 0., 1.)); }
  else {
    float o = aA.w, b = spr((k - .20 - .14 * o) / .62), op = spr((k - .34 - .1 * o) / .54), tk = spr((k - .42 - .14 * o) / .42);
    vec3 r = mix(p, aB.xyz + (p - aB.xyz) * tk, aB.w) - aA.xyz; r.xz *= mix(.12, 1., op); r.y *= mix(1.18, 1., op); r *= b * step(.001, k);
    q = vec3(aA.x, aA.y * g, aA.z) + r;
    float fl = dot(r, r); q.x += .05 * fl * sin(uTT * 2.1 + ph + aA.w * 5.); q.z += .04 * fl * cos(uTT * 1.7 + ph * 1.3 + aA.w * 7.); q.y += .018 * fl * sin(uTT * 2.9 + aA.w * 11. + ph);
  }
  float h = q.y * q.y; q.x += h * .0055 * sin(uTT * 1.15 + ph); q.z += h * .004 * cos(uTT * .9 + ph); return q; }
`;
const treeGeo = new Map();
function treeGeometry(seed, lod) {
  const id = seed + '/' + lod; if (treeGeo.has(id)) return treeGeo.get(id);
  const r = rng(seed * 7919 + 3), P = [], N = [], K = [], AA = [], BB = [], I = []; let nv = 0;
  const push = (p, n, c, a, b) => { P.push(p.x, p.y, p.z); N.push(n.x, n.y, n.z); K.push(c[0], c[1], c[2]); AA.push(...a); BB.push(...b); return nv++; };
  const mixc = (a, b, k) => a.map((v, i) => lerp(v, b[i], k)), up = V3(0, 1, 0);
  // tube along points; rad(k), col(k, side)
  function tube(pts, sides, rad, col, a, b = [0, 0, 0, 0]) {
    const base = nv, u = V3(), w = V3(), d = V3();
    pts.forEach((p, i) => { d.copy(pts[Math.min(i + 1, pts.length - 1)]).sub(pts[Math.max(i - 1, 0)]).normalize(); u.crossVectors(Math.abs(d.y) > 0.9 ? V3(1, 0, 0) : up, d).normalize(); w.crossVectors(d, u); const k = i / (pts.length - 1);
      for (let s = 0; s < sides; s++) { const an = s / sides * TAU, n = u.clone().multiplyScalar(Math.cos(an)).addScaledVector(w, Math.sin(an)); push(p.clone().addScaledVector(n, rad(k, s)), n, col(k, s), a, b); } });
    for (let i = 0; i < pts.length - 1; i++) for (let s = 0; s < sides; s++) { const p = base + i * sides + s, q = base + i * sides + (s + 1) % sides; I.push(p, q, p + sides, q, q + sides, p + sides); }
  }
  const hi = lod === 0, BARK = [0.115, 0.075, 0.045], BARK2 = [0.235, 0.165, 0.095], STEM = [0.13, 0.17, 0.05], LEAF = [0.045, 0.13, 0.022], TIP = [0.25, 0.42, 0.065];
  const TH = 2.12, lean = (r() - 0.5) * 0.22, lz = (r() - 0.5) * 0.18, bend = r() * TAU, axis = k => V3(lean * k * k + 0.03 * Math.sin(k * 5 + bend), TH * k, lz * k * k + 0.03 * Math.cos(k * 4 + bend) - 0.03 * Math.cos(bend)).sub(V3(0.03 * Math.sin(bend) * (1 - k), 0, 0));
  const rows = hi ? 40 : 9, sides = hi ? 10 : 5;
  tube(Array.from({ length: rows + 1 }, (_, i) => axis(i / rows).setY(TH * i / rows - (i ? 0 : 0.08))), sides, (k, s) => (0.047 + 0.026 * (1 - k) + 0.085 * Math.exp(-k * 16)) * (1 + (hi ? 0.10 * Math.sin(s * 2.51 + 1) + 0.16 * (h2(s + seed, Math.round(k * rows)) - 0.5) : 0)) * (k > 0.97 ? 0.6 : 1),
    (k, s) => mixc(mixc(BARK, BARK2, hi ? h2(s * 3 + seed, Math.round(k * rows * 0.4)) : 0.45), STEM, smooth(0.62, 1, k) * 0.7), [0, 0, 0, -1]);
  if (hi) for (let i = 0; i < 16; i++) { // stubs of shed branches
    const k = 0.42 + 0.36 * i / 16, a = i * 2.4 + bend, f = axis(k), o = V3(Math.cos(a), 0.75, Math.sin(a)).normalize(); tube([f.clone().addScaledVector(o, 0.04), f.clone().addScaledVector(o, 0.1 + 0.04 * r())], 5, q => 0.017 - 0.007 * q, () => mixc(BARK, BARK2, 0.7), [f.x, f.y, f.z, 0.05], [0, 0, 0, 0]);
  }
  const NB = hi ? 30 : 13, fingers = hi ? 5 : 3, twigs = hi ? 13 : 6;
  for (let i = 0; i < NB; i++) {
    const q = i / (NB - 1), foot = axis(0.80 + 0.195 * q), a = i * 2.39996 + bend + (r() - 0.5) * 0.4, tilt = lerp(1.38, 0.14, Math.pow(q, 0.8)) + (r() - 0.5) * 0.2, len = (0.70 + 0.16 * Math.sin(q * 2.6)) * (0.9 + r() * 0.2), A4 = [foot.x, foot.y, foot.z, 1 - q], out = V3(Math.cos(a), 0, Math.sin(a));
    const dir = out.clone().multiplyScalar(Math.sin(tilt)).addScaledVector(up, Math.cos(tilt)), at = s => foot.clone().addScaledVector(dir, len * 0.62 * s).addScaledVector(up, len * 0.20 * s * s * Math.sin(tilt));
    const steps = hi ? 5 : 2; tube(Array.from({ length: steps + 1 }, (_, j) => at(j / steps)), hi ? 5 : 3, k => lerp(0.021, 0.012, k) * (hi ? 1 : 1.25), k => mixc(STEM, LEAF, k), A4);
    const fork = at(1), fd = at(1).sub(at(0.8)).normalize(), s1 = V3().crossVectors(fd, Math.abs(fd.y) > 0.95 ? out : up).normalize(), s2 = V3().crossVectors(fd, s1);
    for (let f = 0; f < fingers; f++) {
      const fa = f / fingers * TAU + r(), sp = f ? 0.62 : 0.1, d = fd.clone().addScaledVector(s1, Math.cos(fa) * sp).addScaledVector(s2, Math.sin(fa) * sp).addScaledVector(up, 0.22).normalize(), fl = len * (0.34 + 0.16 * r()), pt = s => fork.clone().addScaledVector(d, fl * s).addScaledVector(up, 0.05 * s * s);
      tube(hi ? [pt(0), pt(0.5), pt(1)] : [pt(0), pt(1)], 3, k => lerp(0.011, 0.005, k) * (hi ? 1 : 1.4), k => mixc(LEAF, TIP, k * 0.5), A4);
      for (let w = 0; w < twigs; w++) { // forked twiglets, set all round the finger
        const s = 0.22 + 0.78 * (w + r() * 0.6) / twigs, b = pt(s), wa = w * 2.4 + fa, e = d.clone().multiplyScalar(lerp(0.75, 1.5, s)).addScaledVector(s1, Math.cos(wa)).addScaledVector(s2, Math.sin(wa)).addScaledVector(up, 0.35).normalize(), l = (hi ? 0.115 : 0.15) * (0.7 + 0.6 * r()), wd = hi ? 0.0065 : 0.017;
        const sd = V3(r() - 0.5, r() - 0.5, r() - 0.5).cross(e).normalize(), nn = b.clone().sub(V3(foot.x, foot.y + 0.12, foot.z)).normalize().addScaledVector(e, 0.5).normalize(), B4 = [b.x, b.y, b.z, 1], ao = lerp(0.45, 1, smooth(0.35, 1.05, b.distanceTo(foot))), c0 = mixc(LEAF, TIP, 0.12 + 0.2 * r()).map(q => q * ao), c1 = mixc(LEAF, TIP, 0.6 + 0.4 * r()).map(q => q * ao);
        const m = b.clone().addScaledVector(e, l * 0.55), v0 = push(b.clone().addScaledVector(sd, wd * 0.7), nn, c0, A4, B4), v1 = push(b.clone().addScaledVector(sd, -wd * 0.7), nn, c0, A4, B4), v2 = push(m.clone().addScaledVector(sd, wd), nn, c1, A4, B4), v3 = push(m.clone().addScaledVector(sd, -wd), nn, c1, A4, B4);
        const t1 = push(b.clone().addScaledVector(e, l).addScaledVector(sd, l * 0.24), nn, c1, A4, B4), t2 = push(b.clone().addScaledVector(e, l * 0.95).addScaledVector(sd, -l * 0.24), nn, c1, A4, B4); I.push(v0, v1, v2, v2, v1, v3, v2, v3, t1, v2, v3, t2);
      }
    }
  }
  const g = new THREE.BufferGeometry(); for (const [n, a, s] of [['position', P, 3], ['normal', N, 3], ['color', K, 3], ['aA', AA, 4], ['aB', BB, 4]]) g.setAttribute(n, new THREE.Float32BufferAttribute(a, s)); g.setIndex(I);
  let top = 0; for (let i = 1; i < P.length; i += 3) top = Math.max(top, P[i]); const s = 3 / top; g.scale(s, s, s); // exactly 3 units tall
  for (const n of ['aA', 'aB']) { const a = g.attributes[n]; for (let i = 0; i < a.count; i++) a.setXYZ(i, a.getX(i) * s, a.getY(i) * s, a.getZ(i) * s); }
  g.boundingSphere = new THREE.Sphere(V3(0, 1.6, 0), 2.4); treeGeo.set(id, g); return g;
}
const TREE_VERT = 'transformed = treeGrow(transformed); vTuft = aB.w; vTr = aA.w < 0. ? position.y : 9.;';
const TREE_FRAG_VARS = 'varying float vTuft, vTr;\n';
function treeDepth(uniforms, inst) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }); m.customProgramCacheKey = () => 'early-tree-depth-' + inst;
  m.onBeforeCompile = s => { Object.assign(s.uniforms, uniforms); s.vertexShader = TREE_HEAD(inst) + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + TREE_VERT); }; return m;
}
/** One early tree: base at the origin, 3 units tall at set(1), nothing at set(0). Works in any lit scene. */
export function makeTree(seed = 1) {
  const un = { iK: { value: new THREE.Vector2(0, seed * 1.7) }, uTT: { value: 0 } };
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, side: THREE.DoubleSide }); mat.customProgramCacheKey = () => 'early-tree-single';
  mat.onBeforeCompile = s => { Object.assign(s.uniforms, un); s.vertexShader = TREE_HEAD(false) + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + TREE_VERT);
    // twigs glow a little, as if lit through; both faces share the crown normal so the tuft shades softly
    s.fragmentShader = TREE_FRAG_VARS + s.fragmentShader.replace('float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;', 'float faceDirection = (gl_FrontFacing || vTuft > .5) ? 1.0 : - 1.0;').replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;', 'float faceDirection = (gl_FrontFacing || vTuft > .5) ? 1.0 : - 1.0;'))
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\n gl_FragColor.rgb += vTuft * diffuseColor.rgb * .16;'); };
  const mesh = new THREE.Mesh(treeGeometry(seed, 0), mat); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.customDepthMaterial = treeDepth(un, false);
  const group = new THREE.Group(); group.add(mesh); group.visible = false;
  return { group, set(k) { k = clamp(k); un.iK.value.x = k; group.visible = k > 0.0005; }, update(t) { un.uTT.value = t; } };
}
function forestMaterial(un) {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }); mat.userData.uniforms = un;
  hazy(mat, { key: 'forest', vhead: TREE_HEAD(true), vert: TREE_VERT, head: TREE_FRAG_VARS + 'float gBk;',
    color: 'gBk = tf(vec2(vWP.x * 9. + vWP.z * 9., vWP.y * 2.6)); if (vTuft < .5) diffuseColor.rgb *= .45 + 1.1 * gBk; if (vTr < 8.) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.075,.16,.025), smoothstep(.9, .05, vTr + .7 * (gBk - .4)) * .7);',
    post: /* glsl */`vec3 tv = normalize(vWP - cameraPosition); float bl = pow(max(dot(tv, uSun), 0.), 7.);
      gl_FragColor.rgb += diffuseColor.rgb * mix(vec3(.05,.045,.03), vec3(.12,.12,.04) + vec3(1.5,1.05,.30) * bl, vTuft);` });
  const o = mat.onBeforeCompile; mat.onBeforeCompile = s => { o(s); s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;', 'float faceDirection = (gl_FrontFacing || vTuft > .5) ? 1.0 : - 1.0;')); };
  return mat;
}
// x, z, height scale (1 = 3 m): chosen for the closing frame, with a clear lane towards the Sun
const HEROES = [[-1.5, -3.5, 1.16], [1.55, -4.7, 1.24], [2.75, -7.0, 1.3], [-2.75, -7.2, 1.2], [0.5, -8.2, 1.12], [-1.05, -10.4, 1.16], [3.3, -10.8, 1.32], [1.75, -11.8, 1.3], [-3.6, -11.4, 1.25], [0.45, -14.5, 1.25]];
function forest() {
  const r = rng(23), un = { uTT: { value: 0 } }, mat = forestMaterial(un), list = HEROES.map(([x, z, s], i) => ({ x, z, s, g: i % 3, d: clamp(0.46 + z * 0.028, 0.09, 0.44) }));
  let guard = 0;
  while (list.length < 118 && guard++ < 6000) {
    const d = 13 + 46 * Math.pow(r(), 1.15), z = 2 - d, x = (r() * 2 - 1) * (2 + d * 0.38), L = shore(x, z); if (L < 0.8 || groundY(x, z) < 0.06) continue;
    if (Math.abs(x / d + 0.15) < 0.035 && d > 20) continue; // the lane under the Sun
    if (list.some(o => Math.hypot(o.x - x, o.z - z) < 0.95 + d * 0.01)) continue;
    list.push({ x, z, s: 0.8 + 0.5 * r(), g: 3 + (list.length % 3), d: 0.07 + 0.40 * clamp((d - 12) / 46) + 0.09 * r() });
  }
  const meshes = [], o = new THREE.Object3D();
  for (let g = 0; g < 6; g++) {
    const set = list.filter(q => q.g === g), geo = treeGeometry(11 + g, g < 3 ? 0 : 1).clone(), k = new THREE.InstancedBufferAttribute(new Float32Array(set.length * 2), 2); geo.setAttribute('iK', k);
    const m = new THREE.InstancedMesh(geo, mat, set.length); m.frustumCulled = false; m.castShadow = true; m.receiveShadow = g < 3; m.customDepthMaterial = treeDepth(un, true);
    set.forEach((q, i) => { o.position.set(q.x, groundY(q.x, q.z) - 0.03, q.z); o.rotation.set((r() - 0.5) * 0.1, r() * TAU, (r() - 0.5) * 0.1); o.scale.setScalar(q.s); o.updateMatrix(); m.setMatrixAt(i, o.matrix); k.setY(i, r() * TAU); });
    meshes.push({ m, k, set });
  }
  return { meshes: meshes.map(q => q.m), count: list.length, update(t) {
    un.uTT.value = t; const lin = 1 - Math.cbrt(1 - grow(t)); // undo the ease-out so the wave itself travels evenly
    for (const { m, k, set } of meshes) { let any = false; set.forEach((q, i) => { const v = clamp((lin - q.d) / 0.40); k.setX(i, v); if (v > 0) any = true; }); k.needsUpdate = true; m.visible = any; }
  } };
}

// ---------- moss cushions ----------
function cushionGeometry(seed) {
  const r = rng(seed), P = [], N = [], K = [], I = []; let nv = 0; const v = (p, n, c) => { P.push(p.x, p.y, p.z); N.push(n.x, n.y, n.z); K.push(c, c, c); return nv++; };
  const lump = (a, y) => 1 + 0.16 * Math.sin(a * 3 + seed) + 0.1 * Math.sin(a * 5 - seed * 2) * (1 - y);
  const dome = (a, h) => { const c = Math.sqrt(1 - h * h) * lump(a, h); return V3(Math.cos(a) * c, h * 0.42, Math.sin(a) * c); };
  const R = 7, S = 18; for (let j = 0; j <= R; j++) for (let i = 0; i < S; i++) { const h = Math.sin(j / R * PI / 2 * 0.999), p = dome(i / S * TAU, h); v(p, V3(p.x * 0.6, 0.35 + p.y * 2, p.z * 0.6).normalize(), 0.16 + 0.2 * h); }
  for (let j = 0; j < R; j++) for (let i = 0; i < S; i++) { const a = j * S + i, b = j * S + (i + 1) % S; I.push(a, a + S, b, b, a + S, b + S); }
  const ML = 190;
  for (let i = 0; i < ML; i++) { // little forked, cupped lobes
    const h = 0.04 + 0.95 * (i + 0.5) / ML, a = i * 2.39996 + r() * 0.3, b = dome(a, h), n = V3(b.x * 0.75, 0.28 + b.y * 2, b.z * 0.75).normalize(), tw = r() * TAU, side = V3(Math.cos(tw), 0, Math.sin(tw)).cross(n).normalize(), fw = V3().crossVectors(side, n), l = 0.13 + 0.10 * r(), w = 0.040 + 0.022 * r(), row = [];
    b.addScaledVector(n, -0.03);
    for (let j = 0; j < 4; j++) { const s = j / 3, wd = w * [0.45, 0.95, 1.15, 0.75][j], c = b.clone().addScaledVector(n, l * s).addScaledVector(fw, l * 0.55 * s * s), nn = n.clone().multiplyScalar(0.8).addScaledVector(fw, -0.5).normalize(), br = lerp(0.18, 1, s) * (0.8 + 0.35 * r());
      row.push([v(c.clone().addScaledVector(side, wd).addScaledVector(n, 0.016 * s + (j === 3 ? 0.02 : 0)), nn.clone().addScaledVector(side, 0.35).normalize(), br), v(c.clone().addScaledVector(n, j === 3 ? -0.035 : -0.012), nn, br * 0.72), v(c.clone().addScaledVector(side, -wd).addScaledVector(n, 0.016 * s + (j === 3 ? 0.02 : 0)), nn.clone().addScaledVector(side, -0.35).normalize(), br)]); }
    for (let j = 0; j < 3; j++) for (let k = 0; k < 2; k++) I.push(row[j][k], row[j][k + 1], row[j + 1][k], row[j + 1][k], row[j][k + 1], row[j + 1][k + 1]);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3)); g.setIndex(I); return g;
}
function moss() {
  const r = rng(61), mat = hazy(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), { key: 'cushion',
    color: 'float cb = diffuseColor.r, cv = tg(vWP.xz * 3.); diffuseColor.rgb = mix(vec3(.012,.045,.008), mix(vec3(.100,.205,.034), vec3(.29,.345,.072), smoothstep(.35,.65,cv)), clamp(cb, 0., 1.2));',
    post: 'gl_FragColor.rgb += diffuseColor.rgb * (vec3(.26,.30,.10) + vec3(.9,.72,.25) * pow(max(dot(normalize(vWP - cameraPosition), uSun), 0.), 6.));' });
  const items = [];
  PATCH.forEach(([px, pz, pr, delay], pi) => { const n = Math.round(6 + pr * 34); for (let i = 0; i < n; i++) { for (let k = 0; k < 20; k++) { const q = Math.sqrt((i + 0.4) / n) * 0.95, a = i * 2.39996 + pi + r() * 0.7, x = px + Math.cos(a) * q * pr, z = pz + Math.sin(a) * q * pr, s = (0.034 + 0.040 * r()) * (1.15 - 0.45 * q); const hy = groundY(x, z); if (hy < 0.035 || Math.hypot(groundY(x + 0.03, z) - hy, groundY(x, z + 0.03) - hy) > 0.03) continue; items.push({ x, z, s, d: delay + 0.36 * q + 0.05 * r() }); break; } } });
  const o = new THREE.Object3D(), nr = V3(), up = V3(0, 1, 0), sets = [0, 1].map(v => items.filter((_, i) => i % 2 === v));
  const meshes = sets.map((set, v) => { const m = new THREE.InstancedMesh(cushionGeometry(3 + v * 5), mat, set.length); m.frustumCulled = false; m.castShadow = m.receiveShadow = true;
    for (const q of set) { const e = 0.03, gx = groundY(q.x + e, q.z) - groundY(q.x - e, q.z), gz = groundY(q.x, q.z + e) - groundY(q.x, q.z - e); nr.set(-gx * 0.6, 2 * e, -gz * 0.6).normalize(); q.q = new THREE.Quaternion().setFromUnitVectors(up, nr).multiply(new THREE.Quaternion().setFromAxisAngle(up, r() * TAU)); q.y = groundY(q.x, q.z) - 0.004; q.h = 0.85 + 0.5 * r(); } return m; });
  return { meshes, update(t, k) { meshes.forEach((m, v) => { m.visible = k > 0; if (!k) return; sets[v].forEach((q, i) => { const s = spr((k - q.d) / 0.42) * q.s + 1e-5; o.position.set(q.x, q.y, q.z); o.quaternion.copy(q.q); o.scale.set(s, s * q.h, s); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }); m.instanceMatrix.needsUpdate = true; }); } };
}

// ---------- light shafts: planes between the tree rows, streaked radially from the Sun ----------
function shafts() {
  const out = []; for (const [z, a, s] of [[-7, 0.5, 1], [-13, 0.8, 2], [-24, 1, 3]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...U, uA: { value: 0 }, uQ: { value: s } },
      vertexShader: 'varying vec3 vP; void main(){ vP = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }',
      fragmentShader: SKY + /* glsl */`uniform float uA, uQ; varying vec3 vP;
        void main(){ vec3 v = vP - cameraPosition; v /= -v.z; vec2 d = v.xy - uSun.xy / -uSun.z; float r = length(d), a = atan(d.x, -d.y);
          float s = smoothstep(.40, .72, texture2D(uN, vec2(a * .85 + uQ * .37 + uT * .004, uQ * .21 + r * .02)).r) * .75 + .35 * smoothstep(.42, .7, texture2D(uN, vec2(a * 2.3 - uT * .006, uQ * .53)).g);
          float f = s * smoothstep(.02, .16, r) * exp(-r * 2.6) * smoothstep(1.75, .9, abs(a)) * smoothstep(-.05, .5, vP.y);
          gl_FragColor = vec4(vec3(1., .80, .36) * f * uA, 1.); }` }));
    m.position.set(0, -z * 0.12 + 1, z); m.scale.set(-z * 0.5 + 6, -z * 0.45 + 4, 1); m.frustumCulled = false; m.renderOrder = 30; m.userData.a = a; out.push(m);
  } return out;
}

// ---------- scene ----------
export function makeLand({ envMap } = {}) {
  U.uN.value = U.uN.value || noiseTexture(); U.uS.value = U.uS.value || slabTexture(); U.uH.value = U.uH.value || heightTexture();
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV, W / H, 0.05, 1200);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 40, 28), new THREE.ShaderMaterial({ uniforms: U, side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.); gl_Position = p; }',
    fragmentShader: SKY + /* glsl */`varying vec3 vD;
      float deck(vec3 d, float k, float sp, float seed){ vec2 q = d.xz / (d.y + .07); q.x += sp * uCloud; vec2 p = q * vec2(.62, 1.5) * k + seed; return tf(p + .7 * tg(p * .5 + 3.)); }
      void main(){ vec3 d = normalize(vD), c = skyGlow(d, 1.); float e = d.y, a = max(dot(d, uSun), 0.), ang = acos(min(a, 1.));
        float hi = smoothstep(.44, .70, deck(d, .8, .05, 1.)) * smoothstep(.02, .09, e), lo = smoothstep(.45, .66, deck(d, 1.7, -.09, 6.)) * smoothstep(.24, .10, e) * smoothstep(-.005, .03, e), nr = pow(a, 40.) * smoothstep(.30, .12, e);
        c = mix(c, c * vec3(.62,.60,.68) + vec3(.70,.32,.14) * nr * .5, hi * .7); c = mix(c, c * vec3(.68,.60,.62) + vec3(.95,.46,.18) * nr * .5, lo * .65);
        c += vec3(1.,.56,.28) * (hi * (1. - hi) + lo * (1. - lo)) * (nr * .9 + .10 * smoothstep(.30, .06, e));
        float dv = 1. - .6 * lo - .4 * hi, disc = smoothstep(.0265, .0225, ang); c += (vec3(4.6,2.6,1.05) * disc + vec3(1.4,.70,.26) * exp(-ang * 24.) * .7) * dv;
        gl_FragColor = vec4(c, 1.); }` })); sky.renderOrder = 9; sky.frustumCulled = false; scene.add(sky);
  const hills = [range(-300, 1, (u, s) => 1.5 + 17 * smooth(-0.35, 0.55, u) * (0.45 + ridged(u * 2.1 + s, 2.2)) + 6 * ridged(u * 3 + 7, 1) * smooth(-0.1, -0.7, u) + 2 * fb2(u * 14, 3), 0.62),
    range(-185, 2, (u, s) => -1.4 + 16 * smooth(-0.12, 0.75, u) * (0.35 + ridged(u * 2.7 + s, 5.1)) + 2.2 * fb2(u * 16 + s, 7), 0.38),
    range(-120, 3, (u, s) => -2 + 10.5 * smooth(0.02, 0.8, u) * (0.45 + 0.8 * ridged(u * 3.4 + s, 8.4)) + 1.6 * fb2(u * 20 + s, 1), 0.2)]; hills.forEach((m, i) => { m.renderOrder = 8 - i; scene.add(m); });
  const ground = buildGround(); ground.renderOrder = 3; scene.add(ground); const rocks = boulders(); rocks.forEach(m => { m.renderOrder = 2; scene.add(m); });
  const F1 = forest(), M = moss(), SH = shafts(), water = buildWater(scene); scene.add(...F1.meshes, ...M.meshes, ...SH, water);
  for (const m of [...hills, ground, ...rocks, ...F1.meshes]) m.layers.enable(1);

  const key = new THREE.DirectionalLight('#ffc18a', 6); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0008; key.shadow.normalBias = 0.012; key.shadow.radius = 3; scene.add(key, key.target);
  const hemi = new THREE.HemisphereLight('#a9bccb', '#3a2c26', 1); hemi.position.set(0.25, 1, 0.6); scene.add(hemi);
  for (const l of [key, hemi]) l.layers.enable(1);

  // camera keys: x, y, z, screen y of the horizon, yaw. Moves are summed deltas, so overlapping eases stay smooth.
  const KEYS = [[-0.35, 0.34, 6.3, 905, 0.02], [0.02, 1.12, 2.3, 800, 0.0], [0.05, 0.53, 0.06, 632, -0.01], [0.02, 0.49, -0.06, 622, -0.015], [0, 2.2, 4.1, 870, 0.0], [0, 2.35, 4.45, 885, 0.0]];
  const MOVES = [[8.1, 11.7, eout], [11.35, 13.15, esin], [12.9, 14.5, esin], [14.02, 15.85, esin], [16.2, 18.4, esin]];
  function update(t) {
    const k = KEYS[0].slice(); MOVES.forEach(([a, b, f], i) => { const e = f(prog(t, a, b)); for (let j = 0; j < 5; j++) k[j] += (KEYS[i + 1][j] - KEYS[i][j]) * e; });
    const era = esin(prog(t, 14.1, 16.3)), mk = prog(t, TL.moss[0] - 0.15, TL.moss[1] + 0.3);
    U.uT.value = t; U.uEra.value = era; U.uMoss.value = mk; U.uGreen.value = esin(prog(t, 14.2, 16.6)); U.uCloud.value = t + 26 * esin(prog(t, 14.1, 16.9)); // clouds race while the ages pass
    camera.position.set(k[0] + 0.02 * Math.sin(t * 0.9), k[1] + 0.012 * Math.sin(t * 1.3), k[2]); camera.rotation.order = 'YXZ'; camera.rotation.set(Math.atan((k[3] - H / 2) / F), k[4] + 0.004 * Math.sin(t * 0.6), 0.004 * Math.sin(t * 0.8)); camera.updateMatrixWorld();
    // shadow box follows the shot: tight for the rocks, wide for the forest
    const wide = eio(prog(t, 14.1, 15.2)), sc = key.shadow.camera, S = lerp(4.6, 11, wide); Object.assign(sc, { left: -S, right: S, top: S * 1.05, bottom: -S * 1.05, near: 1, far: 70 }); sc.updateProjectionMatrix();
    key.target.position.set(0, 0, lerp(-1.6, -6.2, wide)); key.position.set(-15, lerp(11.5, 13.5, wide), key.target.position.z - 22);
    key.color.setRGB(1, lerp(0.66, 0.78, era), lerp(0.40, 0.42, era)); key.intensity = lerp(6.2, 6.4, era);
    hemi.color.setRGB(lerp(0.62, 0.62, era), lerp(0.66, 0.78, era), lerp(0.76, 0.52, era)); hemi.groundColor.setRGB(0.2, lerp(0.15, 0.2, era), 0.12); hemi.intensity = 1.35 + 0.75 * esin(prog(t, 11.6, 13)) * (1 - 0.7 * era); // open up the shadows for the close-up
    M.update(t, mk); F1.update(t); SH.forEach(m => { m.material.uniforms.uA.value = m.userData.a * lerp(0.0, 0.62, era); m.visible = era > 0; });
  }
  update(8.3);
  return { scene, camera, update, makeTree, treeCount: F1.count };
}
