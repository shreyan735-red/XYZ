// The storm: supercell landscape (0-8.5, 16.8-21.9) and the macro channel (11.9-16.8). Clouds are ray-marched once per viewpoint
// into light layers, then relit every frame. The landscape is drawn into an own target so heat and shock can refract it.
import { THREE, W, H, TL, PI, clamp, lerp, prog, esin, eio, rng, shock, NOISE } from './core.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z), D2R = PI / 180, sm = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
const BASE = 79, SLOW = 8.8; // cloud base height; slow motion ends off screen

// ---------- 3D noise: tileable Worley fbm (r) and a smooth value fbm (g) ----------
function noiseTex() {
  const N = 64, d = new Uint8Array(N * N * N * 2), R = rng(11), oct = [4, 8, 16].map(n => ({ n, p: Float32Array.from({ length: n * n * n * 3 }, R) })), vo = [4, 8, 16].map(n => ({ n, p: Float32Array.from({ length: n * n * n }, R) }));
  const wor = ({ n, p }, x, y, z) => { x *= n; y *= n; z *= n; const i = x | 0, j = y | 0, k = z | 0; let m = 9;
    for (let c = -1; c < 2; c++) for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) { const q = (((k + c + n) % n) * n * n + ((j + b + n) % n) * n + (i + a + n) % n) * 3, dx = i + a + p[q] - x, dy = j + b + p[q + 1] - y, dz = k + c + p[q + 2] - z, e = dx * dx + dy * dy + dz * dz; if (e < m) m = e; } return 1 - Math.min(1, Math.sqrt(m)); };
  const s = f => f * f * (3 - 2 * f), val = ({ n, p }, x, y, z) => { x *= n; y *= n; z *= n; const i = x | 0, j = y | 0, k = z | 0, u = s(x - i), v = s(y - j), w = s(z - k), g = (a, b, c) => p[((k + c) % n) * n * n + ((j + b) % n) * n + (i + a) % n];
    return lerp(lerp(lerp(g(0, 0, 0), g(1, 0, 0), u), lerp(g(0, 1, 0), g(1, 1, 0), u), v), lerp(lerp(g(0, 0, 1), g(1, 0, 1), u), lerp(g(0, 1, 1), g(1, 1, 1), u), v), w); };
  for (let k = 0, o = 0; k < N; k++) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++, o += 2) { const x = i / N, y = j / N, z = k / N;
    d[o] = 255 * clamp((wor(oct[0], x, y, z) * .55 + wor(oct[1], x, y, z) * .3 + wor(oct[2], x, y, z) * .15 - .15) * 1.5); d[o + 1] = 255 * (val(vo[0], x, y, z) * .55 + val(vo[1], x, y, z) * .3 + val(vo[2], x, y, z) * .15); }
  const t = new THREE.Data3DTexture(d, N, N, N); t.format = THREE.RGFormat; t.type = THREE.UnsignedByteType; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true; return t;
}

// ---------- terrain ----------
const h2 = (i, j) => { let n = Math.imul(i, 374761393) ^ Math.imul(j, 668265263); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
const n2 = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * f * (f * (f * 6 - 15) + 10), v = g * g * g * (g * (g * 6 - 15) + 10); return lerp(lerp(h2(i, j), h2(i + 1, j), u), lerp(h2(i, j + 1), h2(i + 1, j + 1), u), v); };
const TREE = V3(18.5, 0, -112), HOUSE = V3(-19, 0, -150);
const riverX = d => -5 + 10 * Math.sin(d * .037 + 1.1) * sm(0, 60, d) + 17 * Math.sin(d * .0122 - .6) * sm(60, 200, d) + 5, riverW = d => 3.6 + d * .013;
const ground = (x, z) => { const d = -z, r = Math.abs(x - riverX(d)) - riverW(d);
  let h = 1 + 2.6 * n2(x * .021 + 5, z * .021) + .8 * n2(x * .07, z * .07 + 9) + sm(120, 420, d) * 5 * n2(x * .011 + 2, z * .011) + sm(380, 900, d) * 46 * Math.pow(n2(x * .0042 + 7.3, z * .0042 + 1.7), 1.6);
  h = lerp(-1.6, h, sm(-1.5, 11, r)); const g = (x - TREE.x) ** 2 / 210 + (z - TREE.z) ** 2 / 340; h += 11.5 * Math.exp(-g);
  return h + 1.1 * Math.exp(-((x - HOUSE.x) ** 2 + (z - HOUSE.z) ** 2) / 160); };
TREE.y = ground(TREE.x, TREE.z) - .3; HOUSE.y = ground(HOUSE.x, HOUSE.z);

// ---------- lightning: fractal paths, branches always fork downward ----------
function crack(a, b, amp, lv, R) { // midpoint displacement with uneven split points
  let p = [a, b];
  for (let l = 0; l < lv; l++) { const q = [p[0]]; for (let i = 1; i < p.length; i++) { const u = p[i - 1], v = p[i], k = .32 + .36 * R(), L = u.distanceTo(v), w = (R() + R() - 1) * amp * L * (R() < .22 ? 1.9 : 1); q.push(V3(lerp(u.x, v.x, k) + w * (v.y - u.y) / -L, lerp(u.y, v.y, k) + w * .55 * (v.x - u.x) / L, lerp(u.z, v.z, k) + (R() - .5) * amp * L * .5), v); } p = q; amp *= .97; }
  return p;
}
function bolt(seed, top, bot, { n = 13, spread = 1, amp = .3 } = {}) {
  const R = rng(seed), main = crack(top, bot, amp, 8, R), T = top.y - bot.y, out = [{ p: main, m: 1, b: 1, w: .15, v0: 0, v1: 1 }];
  const grow = (o, len, side, b, w, dep, v) => { const an = (.42 + .62 * R()) * side * spread, e = V3(o.x + Math.sin(an) * len, Math.max(o.y - Math.cos(an) * len, bot.y + 2 + R() * 5), o.z + (R() - .5) * len * .5);
    const p = crack(o, e, amp * 1.15, dep ? 5 : 6, R), v1 = v + len / T; out.push({ p, m: 0, b, w, v0: v, v1 });
    if (dep < 3) for (let i = 0, c = dep ? 1 + (R() * 2 | 0) : 3 + (R() * 3 | 0); i < c; i++) { const k = .15 + .7 * R(), q = p[Math.floor(k * (p.length - 1))]; grow(q, len * (.28 + .3 * R()), R() < .72 ? side : -side, b * (1 - k * .5) * .62, w * .7, dep + 1, lerp(v, v1, k)); } };
  for (let i = 0; i < n; i++) { const v = .04 + .8 * (i + R() * .9) / n, o = main[Math.floor(v * 256)]; grow(o, T * (.1 + .36 * R() * R() + .14 * (1 - v)), (i % 2 ? 1 : -1) * (R() < .85 ? 1 : -1), .3 + .32 * R(), .075, 0, v); }
  return out;
}
function ribbons(lines) {
  const P = [], N = [], S = [], M = [], I = [];
  for (const { p, m, b, w, v0, v1 } of lines) for (let i = 0; i < p.length; i++) { const a = p[Math.max(0, i - 1)], c = p[Math.min(p.length - 1, i + 1)], t = c.clone().sub(a).normalize(), k = i / (p.length - 1), f = m ? 1 : Math.pow(1 - k, .7), o = P.length / 3;
    for (const s of [-1, 1]) { P.push(p[i].x, p[i].y, p[i].z); N.push(t.x, t.y, t.z); S.push(s, lerp(v0, v1, k), b * f, w * (m ? 1 : .45 + .55 * (1 - k))); M.push(m, p[0].y); }
    if (i) I.push(o - 2, o - 1, o, o - 1, o + 1, o); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('tan', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('aS', new THREE.Float32BufferAttribute(S, 4)); g.setAttribute('aM', new THREE.Float32BufferAttribute(M, 2)); g.setIndex(I); return g;
}
const BP = [V3(-9, 0, -254), V3(-64, 0, -335), V3(3, 0, -255), V3(-9, 0, -252)]; BP.forEach(p => { p.y = ground(p.x, p.z) - .2; });
const BOLTS = [bolt(41, V3(-1, BASE + 5, -256), BP[0], { n: 15 }), bolt(23, V3(-51, BASE + 6, -338), BP[1], { n: 9 }), bolt(134, V3(5, BASE + 5, -257), BP[2], { n: 13, amp: .20 }), bolt(58, V3(-15, BASE + 5, -254), BP[3], { n: 14 })];
function atlas() { // blurred copies of every bolt, for halos, reflections and rain light: r tight, g medium, b wide
  const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 1024); g.lineCap = g.lineJoin = 'round';
  BOLTS.forEach((ls, i) => { const ox = (i % 2) * 512, oy = (1 - (i >> 1)) * 512; g.save(); g.beginPath(); g.rect(ox, oy, 512, 512); g.clip(); g.globalCompositeOperation = 'lighter';
    for (const [col, bl, wd] of [['255,0,0', 1.6, 3], ['0,255,0', 9, 11], ['0,0,255', 38, 42]]) { g.filter = `blur(${bl}px)`; for (const { p, m, b } of ls) { if (!m && b < .2) continue; g.strokeStyle = `rgba(${col},${m ? 1 : b * .5})`; g.lineWidth = wd * (m ? 1 : .5); g.beginPath(); p.forEach((q, j) => g[j ? 'lineTo' : 'moveTo'](ox + (q.x - BP[i].x + 50) * 5.12, oy + 512 - (q.y + 10) * 5.12)); g.stroke(); } }
    g.restore(); });
  const t = new THREE.CanvasTexture(c); t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return t;
}

// ---------- shared GLSL ----------
const COMMON = /* glsl */`
uniform float uT, uR, uS; uniform vec4 uE; uniform vec2 uG; uniform sampler3D uN; uniform sampler2D uA;
const vec3 LC = vec3(.52, .60, 1.);
vec3 bp(int i){ return i == 0 ? vec3(${BP[0].x}, 30., ${BP[0].z}) : i == 1 ? vec3(${BP[1].x}, 30., ${BP[1].z}) : i == 2 ? vec3(${BP[2].x}, 30., ${BP[2].z}) : vec3(${BP[3].x}, 30., ${BP[3].z}); }
const vec2 SK = vec2(${BP[3].x}, ${BP[3].z});
float resp(float d){ float q = uR - d; return uS * smoothstep(-5., 7., q) * exp(-max(q, 0.) / 46.) * cos(max(q - 4., 0.) * .075); } // push after the front has passed
vec3 strikeLight(vec3 p, vec3 n, float wrap){ float s = 0.; for (int i = 0; i < 4; i++) { if (uE[i] < .002) continue; vec3 d = bp(i) - p; float r2 = dot(d, d); s += uE[i] * max(0., (dot(n, d) / sqrt(r2) + wrap) / (1. + wrap)) / (1. + r2 / 5200.); } return LC * s; }
vec3 grad(vec3 rd){ float e = max(rd.y, 0.) / length(rd.xz), az = rd.x / max(-rd.z, .1);
  vec3 c = mix(vec3(.150, .290, .400), vec3(.050, .112, .245), smoothstep(0., .2, e)); c = mix(c, vec3(.012, .028, .085), smoothstep(.12, .62, e));
  return c + vec3(.50, .215, .10) * .62 * exp(-e * 13.) * smoothstep(.22, -.42, az) + vec3(.16, .16, .15) * exp(-e * 20.); }
vec3 flashSky(vec3 p, vec3 rd){ vec3 c = vec3(0.); for (int i = 0; i < 4; i++) { if (uE[i] < .002) continue; vec3 b = bp(i); float k = (b.z - p.z) / min(rd.z, -.05); vec2 q = p.xy + rd.xy * k - b.xy; c += LC * uE[i] * (.10 * exp(-abs(q.x) / 34.) + .035) * exp(-max(q.y - 40., 0.) / 40.); } return c; }
vec3 haze(vec3 c, vec3 p, vec3 ro){ vec3 v = p - ro; float d = length(v), k = 1. - exp(-d * .0013 - .24 * smoothstep(30., 330., d) * exp(-max(p.y, 0.) * .06)); return mix(c, grad(vec3(v.x, .0, v.z) / d) * .78 + flashSky(ro, v / d) * .5, clamp(k, 0., 1.)); }
`;
const CLOUDS = /* glsl */`
uniform sampler2D k1a, k1b, k2a, k2b; uniform float uK; uniform vec3 pb1, pb2;
float prof(float h){ return mix(172., 80., smoothstep(3., 66., h)) + 130. * smoothstep(150., 250., h); }
vec3 proxy(vec3 ro, vec3 rd){ vec2 s = rd.xy / max(-rd.z, .05); float x0 = ro.x + s.x * (ro.z + 250.), zl = -420. + sqrt(max(29584. - x0 * x0, 0.)), z;
  if (ro.y + s.y * (ro.z - zl) < ${BASE}.) z = s.y > .01 ? max(ro.z - (${BASE}. - ro.y) / s.y, -600.) : -600.;
  else { z = zl; for (int i = 0; i < 4; i++) { float D = ro.z - z, r = prof(ro.y + s.y * D - ${BASE}.), x = ro.x + s.x * D; z = mix(z, -420. + sqrt(max(r * r - x * x, 0.)), .75); } }
  return vec3(ro.xy + s * (ro.z - z), z); }
vec2 bkUv(vec3 p, vec3 b, float ty){ vec3 v = p - b; vec2 s = v.xy / max(-v.z, 1.); return vec2(s.x / .72 + .5, s.y / ty); }
void lay(vec3 p, vec2 o, out vec4 a, out vec4 b){ if (uK < .999) { vec2 u = bkUv(p, pb1, .68) + o; a = texture2D(k1a, u); b = texture2D(k1b, u); } if (uK > .001) { vec2 u = bkUv(p, pb2, .80) + o; vec4 c = texture2D(k2a, u), d = texture2D(k2b, u); a = uK > .999 ? c : mix(a, c, uK); b = uK > .999 ? d : mix(b, d, uK); } }
vec4 cloud(vec3 p, vec2 o){ vec4 a, b; lay(p, o, a, b); return vec4(a.rgb * vec3(.60, .62, .66) * (1. - .22 * uK) + b.r * LC * (uE.x + uE.z + uE.w) * 1.5 * (1. - .62 * uK) + b.g * LC * uE.y * 1.2 + b.b * vec3(.50, .50, 1.) * uG.x + b.a * vec3(.46, .42, .86) * uG.y, a.a); }
`;
const WATER = /* glsl */`
vec3 mirror(vec3 p, vec3 ro, float amp){ vec3 v = normalize(p - ro); float dd = distance(p.xz, SK) - uR, f = 1. / (1. + distance(p, ro) * .012);
  vec2 n = (vec2(texture(uN, vec3(p.xz * vec2(.11, .05), uT * .11)).g, texture(uN, vec3(p.zx * .13 + .4, uT * .13)).g) - .5) * .16 + (vec2(texture(uN, vec3(p.xz * .43, uT * .3)).r, texture(uN, vec3(p.zx * .47, uT * .3)).r) - .5) * .05 * f;
  n += normalize(p.xz - SK) * uS * .055 * sin(dd * 1.1) * exp(-dd * dd / 90.);
  vec3 r = reflect(v, normalize(vec3(n.x * amp, 1., n.y * amp))); r.y = abs(r.y) + .004; r = normalize(r);
  vec4 k = cloud(proxy(p, r), vec2(0.)); vec3 c = mix(grad(r), k.rgb, k.a * smoothstep(0., .06, r.y)) + flashSky(p, r);
  for (int i = 0; i < 4; i++) { if (uE[i] < .002) continue; vec3 b = bp(i); vec2 q = p.xy + r.xy * (b.z - p.z) / min(r.z, -.05), w = vec2(q.x - b.x + 50., q.y + 10.) / 100.; if (w.x < 0. || w.x > 1. || w.y > 1.) continue; vec3 h = texture2D(uA, (w + vec2(i % 2, i / 2)) * .5).rgb; c += (h.r * vec3(2.4, 2.6, 3.2) + h.g * vec3(.5, .55, 1.2) + h.b * vec3(.10, .11, .3)) * min(uE[i], 1.) * 1.1; }
  float fr = .12 + .88 * pow(1. - max(dot(-v, vec3(0., 1., 0.)), 0.), 4.); return mix(vec3(.010, .022, .035), c, fr); }
`;

// ---------- cloud bake: density field of a rotating supercell, four light layers ----------
const BAKE = /* glsl */`
precision highp sampler3D; uniform sampler3D uN; uniform vec3 pb; uniform float ty; in vec2 u; layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1;
float prof(float h){ return mix(172., 80., smoothstep(3., 66., h)) + 130. * smoothstep(150., 250., h); }
float sd(vec3 p){ float h = p.y - ${BASE}.; vec2 q = p.xz - vec2(0., -420.); float r = length(q), an = atan(q.x, q.y), w = smoothstep(16., 74., h);
  float ca = cos(h * .011), sa = sin(h * .011); vec3 pt = vec3(q.x * ca - q.y * sa, p.y, q.x * sa + q.y * ca);
  vec2 a = texture(uN, pt / vec3(150., 128., 150.)).rg, b = texture(uN, pt / vec3(47., 41., 47.) + .3).rg; float c = texture(uN, pt / 15.7).r;
  float lam = texture(uN, vec3(an * .55 + h * .004, h / 46., .2)).g, lam2 = texture(uN, vec3(an * 1.3 + h * .01, h / 13., .6)).g;
  float R = prof(h) + (1. - w) * (15. * (fract(h / 13. + (lam - .5) * .7) - .5) * smoothstep(5., 12., h));
  float d = R - r + w * ((a.r - .46) * 74. + (b.r - .5) * 26. + (c - .5) * 6.5) + (1. - w) * ((lam - .5) * 34. + (lam2 - .5) * 13. + (b.g - .5) * 9.);
  float under = h + (a.g - .5) * 13. + (b.r - .5) * 7. + (c - .5) * 3. + 5. * exp(-pow((r - 150.) / 26., 2.)); return min(d, under * 1.3); }
float dn(vec3 p){ return clamp(sd(p) * .16, 0., 1.); }
float occ(vec3 p, vec3 l, float s){ return exp(-(dn(p + l * s) * .9 + dn(p + l * s * 2.6) * 1.25)); }
void main(){ vec3 rd = normalize(vec3((u.x - .5) * .72, u.y * ty, -1.)); o0 = o1 = vec4(0.); if (rd.y < .02) return;
  float t = min((74. - pb.y) / rd.y, 900.), tz = (pb.z + 236.) / -rd.z; t = max(t, tz); float T = 1.; vec3 C = vec3(0.); vec4 L = vec4(0.);
  vec3 S[4]; S[0] = vec3(-1., 91., -262.); S[1] = vec3(-54., 92., -338.); S[2] = vec3(-34., 168., -372.); S[3] = vec3(40., 128., -350.); vec4 rg = vec4(30., 30., 40., 34.);
  for (int i = 0; i < 88; i++) { vec3 p = pb + rd * t; if (p.y > 360. || p.z < -640. || T < .02) break; float d = sd(p);
    if (d > 0.) { float a = clamp(d * .16, 0., 1.), st = 2.6, k = 1. - exp(-a * st * .34), h = p.y - ${BASE}.;
      float up = occ(p, normalize(vec3(-.25, 1., .35)), 7.), sd1 = occ(p, normalize(vec3(-1., .12, .25)), 9.), fr = occ(p, vec3(0., .1, 1.), 6.);
      vec3 c = vec3(.020, .032, .068) + vec3(.090, .150, .280) * up * (.35 + .65 * smoothstep(0., 90., h)) + vec3(.040, .066, .125) * fr + vec3(.25, .135, .13) * sd1 * .55 * smoothstep(-8., 30., h) * exp(-h / 95.);
      c *= mix(.42, 1., smoothstep(-4., 20., h)); vec4 l = vec4(0.);
      for (int j = 0; j < 4; j++) { vec3 e = S[j] - p; float r = length(e); if (r < rg[j] * 5.) l[j] = (.25 + occ(p, e / r, min(r * .3, 7.))) * exp(-r / rg[j]) / (1. + r * r / 2600.) * 1.5; }
      C += T * k * c; L += T * k * l; T *= 1. - k; t += st; }
    else t += clamp(-d * .55, 1.1, 14.); }
  o0 = vec4(C, 1. - T); o1 = L; }`;

export function makeStorm({ envMap } = {}) {
  const R = rng(5), scene = new THREE.Scene(), land = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, W / H, .5, 4000), lcam = new THREE.PerspectiveCamera(50, W / H, .5, 4000);
  const PB1 = V3(0, 9, 0), PB2 = V3(3, 42, -161), blank = new THREE.DataTexture(new Uint8Array(4), 1, 1); blank.needsUpdate = true;
  const U = { uT: { value: 0 }, uR: { value: 0 }, uS: { value: 0 }, uE: { value: new THREE.Vector4() }, uG: { value: new THREE.Vector2() }, uN: { value: noiseTex() }, uA: { value: atlas() },
    k1a: { value: blank }, k1b: { value: blank }, k2a: { value: blank }, k2b: { value: blank }, uK: { value: 0 }, pb1: { value: PB1 }, pb2: { value: PB2 }, uRain: { value: 0 }, uRv: { value: 1 }, uFw: { value: V3() } };
  const mat = (vertexShader, fragmentShader, o = {}, un = {}) => new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: { ...U, ...un }, ...o });
  const add = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }, put = (g, m, o = 0, s = land) => { const x = new THREE.Mesh(g, m); x.frustumCulled = false; x.renderOrder = o; s.add(x); return x; };

  // sky, supercell, distant rain curtains
  const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  put(tri, mat(`varying vec3 vd; void main(){ vec4 v = inverse(projectionMatrix) * vec4(position.xy, 1., 1.); vd = (inverse(viewMatrix) * vec4(v.xyz / v.w, 0.)).xyz; gl_Position = vec4(position.xy, .99999, 1.); }`,
    `varying vec3 vd; uniform float uRain; ${COMMON} ${CLOUDS}
    void main(){ vec3 rd = normalize(vd), ro = cameraPosition; vec3 c = grad(rd); float e = rd.y / max(-rd.z, .05);
      float ci = texture(uN, vec3(rd.x / -rd.z * 1.1 + e * .5, e * 3.6, uT * .004)).g; c = mix(c, c * .55 + vec3(.05, .06, .10), smoothstep(.48, .78, ci) * .8 * smoothstep(.02, .12, e));
      c += flashSky(ro, rd);
      vec3 P = proxy(ro, rd); float q = distance(P, vec3(SK.x, ${BASE}., SK.y)) - uR; vec2 fl = vec2(.0052 * cos((P.x) * .012), .0012 * sin(P.x * .05)) , shd = uS * vec2(.002, .010) * sin(q * .22) * exp(-q * q / 500.);
      fl += (vec2(texture(uN, vec3(P.xy * .012, uT * .02)).g, texture(uN, vec3(P.yx * .012 + .5, uT * .02)).g) - .5) * .008;
      float a = fract(uT / 6.), b = fract(a + .5), w = abs(2. * a - 1.); vec4 k = mix(cloud(P, shd - fl * (a - .5)), cloud(P, shd - fl * (b - .5)), w); c = c * (1. - k.a) + k.rgb;
      vec4 tx = P.x - vec4(-1., -51., 5., -15.), ty = vec4(P.y - 80.) * 1.7, tz = (P.z - vec4(-252., -338., -252., -250.)) * .8; tx = sqrt(tx * tx + tz * tz); c += LC * (1. - .72 * uK) * dot(uE, exp(-(tx * tx + ty * ty) / 150.) * .55 + exp(-(tx * tx + ty * ty) / 900.) * .12); // cloud burning where each channel leaves it
      // rain shafts hang from the base, slanted by the wind
      float D = ro.z + 330.; vec2 Q = ro.xy + rd.xy / max(-rd.z, .05) * D; float sl = Q.x + Q.y * .24, H0 = ${BASE}. + 3.;
      float s1 = texture(uN, vec3(sl / 74., Q.y / 640. + uRain * .035, .31)).g, s2 = texture(uN, vec3(sl / 21., Q.y / 420. + uRain * .09, .77)).g, s3 = texture(uN, vec3(sl / 6.5, Q.y / 170. + uRain * .22, .12)).g;
      float sh = smoothstep(8., 52., sl) * .95 + smoothstep(-52., -92., sl) * .75 + .16, ra = clamp(sh * smoothstep(.30, .62, s1 * .62 + s2 * .38) * (.62 + .75 * s3), 0., .92) * smoothstep(H0 + 4., H0 - 26., Q.y);
      vec3 rc = mix(vec3(.050, .085, .135), grad(vec3(rd.x, .02, rd.z)) * .55, .45) * (.75 + .5 * s3); for (int i = 0; i < 4; i++) rc += LC * uE[i] * .30 * exp(-abs(Q.x - bp(i).x) / 38.) * (.4 + 1.2 * s3 * s2);
      c = mix(c, rc, ra); gl_FragColor = vec4(c, 1.); }`, { depthWrite: false, depthFunc: THREE.LessEqualDepth }), 5);

  // rolling fields
  { const nx = 170, nz = 270, P = [], N = [], I = [];
    for (let j = 0; j <= nz; j++) { const d = 7 * Math.pow(260, j / nz); for (let i = 0; i <= nx; i++) { const x = (i / nx * 2 - 1) * (16 + d * .5), z = -d, h = ground(x, z), e = .25 + d * .004; P.push(x, h, z); const v = V3(ground(x - e, z) - ground(x + e, z), 2 * e, ground(x, z - e) - ground(x, z + e)).normalize(); N.push(v.x, v.y, v.z); if (i && j) { const a = j * (nx + 1) + i; I.push(a, a - 1, a - nx - 2, a, a - nx - 2, a - nx - 1); } } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setIndex(I);
    put(g, mat(`varying vec3 p, n; void main(){ p = position; n = normal; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`, `varying vec3 p, n; ${COMMON} ${CLOUDS} ${WATER}
    float h21(vec2 q){ return fract(sin(dot(q, vec2(41.3, 289.1))) * 43758.5); }
    void main(){ float D = distance(p, cameraPosition); vec2 a = vec2(p.x * .94 + p.z * .34, p.z * .94 - p.x * .34); a += (texture(uN, vec3(p.xz * .006, .2)).rg - .5) * 9.; vec2 g = a / vec2(48., 37.), id = floor(g), f = fract(g); float h = h21(id), h2 = h21(id + 7.7);
      vec3 c = h < .34 ? vec3(.040, .085, .034) : h < .58 ? vec3(.105, .110, .040) : h < .8 ? vec3(.028, .062, .036) : vec3(.085, .058, .036); c *= .75 + .5 * h2;
      vec3 no = texture(uN, vec3(p.xz * .021, .4)).rgg, n3 = texture(uN, vec3(p.xz * .17, .1)).rgg; float rw = sin((h2 > .5 ? a.x : a.y) * 2.6) * smoothstep(170., 40., D);
      float hill = exp(-dot(p.xz - vec2(${TREE.x}, ${TREE.z}), p.xz - vec2(${TREE.x}, ${TREE.z})) / 420.), nr = smoothstep(70., 30., -p.z); c = mix(c, vec3(.040, .080, .030), max(hill, nr)); rw *= 1. - max(hill, nr);
      c *= (.62 + .6 * no.r) * (.72 + .52 * n3.x) * (1. + .28 * rw); vec2 e = min(f, 1. - f) * vec2(48., 37.); c *= mix(.5, 1., smoothstep(.4, 2.2, min(e.x, e.y))); c *= mix(.55, 1., smoothstep(-.2, 1.1, p.y));
      vec3 N = normalize(n + vec3(n3.x - .5, 0., n3.y - .5) * .35 * smoothstep(200., 40., D)); vec3 v = normalize(p - cameraPosition);
      // long soft shadow of the lone tree, thrown by whichever channel is burning
      float shd = 1.; for (int i = 0; i < 4; i++) { if (uE[i] < .01) continue; vec2 b = bp(i).xz, tv = vec2(${TREE.x}, ${TREE.z}) - b, q = p.xz - b; float L = length(tv); tv /= L; float al = dot(q, tv) - L, la = abs(dot(q, vec2(-tv.y, tv.x))); shd *= 1. - .65 * smoothstep(-1., 3., al) * smoothstep(70., 10., al) * smoothstep(4.4 + al * .05, 1.6, la); }
      vec3 col = c * (vec3(.42, .60, .92) * (.55 + .45 * N.y) + vec3(.55, .30, .18) * max(0., dot(N, normalize(vec3(-.8, .25, -.55)))) * .7) + c * strikeLight(p, N, .35) * 5.2 * shd;
      // wet sheen toward the light and standing puddles
      float fz = pow(1. - max(dot(-v, N), 0.), 5.); col += grad(reflect(v, N)) * fz * .24 * (.5 + no.y);
      vec2 cd = normalize(v.xz); for (int i = 0; i < 4; i++) { if (uE[i] < .002) continue; float al = max(dot(cd, normalize(bp(i).xz - p.xz)), 0.); col += LC * uE[i] * shd * (pow(al, 900.) * .55 + pow(al, 90.) * .10) * (.35 + 1.1 * n3.x) * fz * 1.6; }
      float pu = smoothstep(.565, .60, texture(uN, vec3(p.xz * vec2(.034, .021) + .13, .63)).g + n3.y * .05) * smoothstep(.955, .985, n.y) * smoothstep(190., 90., D) * (1. - hill);
      if (pu > .01) col = mix(col, mirror(p, cameraPosition, .7), pu * .92);
      float dd = distance(p.xz, SK) - uR; col += LC * uS * (.24 * exp(-dd * dd / (12. + 9. * fwidth(dd) * fwidth(dd))) / (1. + .5 * fwidth(dd)) + .055 * exp(-dd * dd / 260.)) * (.35 + 1.3 * n3.x);
      gl_FragColor = vec4(haze(col, p, cameraPosition), 1.); }`)); }
  // river
  { const P = [], I = [], n = 220; for (let i = 0; i <= n; i++) { const d = 7 * Math.pow(100, i / n), x = riverX(d), w = riverW(d) + 7; P.push(x - w, 0, -d, x + w, 0, -d); if (i) { const a = i * 2; I.push(a - 2, a - 1, a, a - 1, a + 1, a); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I);
    put(g, mat(`varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`, `varying vec3 p; ${COMMON} ${CLOUDS} ${WATER} void main(){ gl_FragColor = vec4(haze(mirror(p, cameraPosition, 1.), p, cameraPosition), 1.); }`, { side: THREE.DoubleSide }), 1); }

  // plants and buildings: vertex colour, sway, strike light, optional back-lit translucency
  const SWAY = `attribute vec3 color; attribute vec4 aW; varying vec3 p, n, vc; varying float tr; ${COMMON}
    void main(){ vec3 q = position; float d = distance(aW.xy, SK), k = resp(d); vec2 dir = normalize(aW.xy - SK); float w = aW.z; // aW: root x, root z, bend weight, flutter
      q.xz += dir * k * w * 1.9 + vec2(1., .25) * w * (.07 * sin(uT * 1.3 + aW.x * .21 + aW.y * .13) + .05 * sin(uT * 2.9 + aW.x * .7) + .10); q.y -= abs(k) * w * .5; q += aW.w * (.03 + .16 * uS * exp(-pow((uR - d - 14.) / 26., 2.))) * sin(uT * vec3(9., 11., 8.) + position.yzx * 7.);
      p = q; n = normal; vc = color; tr = aW.w; gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.); }`;
  const LIT = `varying vec3 p, n, vc; varying float tr; ${COMMON}
    void main(){ if (vc.r > 1.5) { gl_FragColor = vec4(vc, 1.); return; } vec3 N = normalize(gl_FrontFacing ? n : -n), v = normalize(p - cameraPosition); float rim = pow(1. - abs(dot(N, v)), 3.);
      vec3 c = vc * (vec3(.36, .52, .82) * (.55 + .45 * N.y) + vec3(.6, .32, .2) * max(0., dot(N, vec3(-.8, .2, -.55))) * .7) + vc * strikeLight(p, N, .2) * 5.; c += (vc * 2.4 + .02) * (strikeLight(p, v, .0) * (1.6 * tr + rim * 1.2) + grad(vec3(v.x, .03, v.z)) * rim * .35);
      gl_FragColor = vec4(haze(c, p, cameraPosition), 1.); }`;
  const plant = mat(SWAY, LIT, { side: THREE.DoubleSide });
  const paint = (g, col, rx, rz, bend, fl = 0) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); const n = g.attributes.position.count, c = new THREE.Color(...col), C = new Float32Array(n * 3), A = new Float32Array(n * 4), pa = g.attributes.position; for (let i = 0; i < n; i++) { C.set([c.r, c.g, c.b], i * 3); A.set([rx, rz, bend(pa.getY(i)), fl], i * 4); } g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.setAttribute('aW', new THREE.BufferAttribute(A, 4)); return g; };
  { // the lone tree
    const parts = [], tips = [], RT = rng(19), bend = y => 3.4 * Math.pow(Math.max(0, (y - TREE.y) / 15), 1.7), up = V3(0, 1, 0);
    const limb = (o, dir, len, r, dep) => { let a = o.clone(), d = dir.clone(); const n = dep ? 3 : 5; for (let i = 0; i < n; i++) { const L = len / n, b = a.clone().addScaledVector(d, L), r0 = r * (1 - i / n * .45) * (dep || i ? 1 : 1.5), r1 = r * (1 - (i + 1) / n * .45), g = new THREE.CylinderGeometry(r1, r0, L * 1.06, dep < 2 ? 9 : 5, 1, true); g.translate(0, L / 2, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, d)); g.translate(a.x, a.y, a.z); parts.push(paint(g, [.030, .024, .022], TREE.x, TREE.z, bend)); a = b; d.add(V3(RT() - .5, .10, RT() - .5).multiplyScalar(.42)).normalize();
        if (dep < 4 && (dep || i > 1)) { const c = i === n - 1 ? 3 : 1 + (RT() < .5 ? 1 : 0); for (let j = 0; j < c; j++) { const an = RT() * PI * 2, sp = .55 + RT() * .5; limb(a, d.clone().multiplyScalar(1 - sp * .35).add(V3(Math.cos(an) * sp, .12, Math.sin(an) * sp)).normalize(), len * (.5 + .22 * RT()), r1 * .62, dep + 1); } } }
      if (dep > 2) tips.push(a); else if (dep > 1) tips.push(a, o.clone().lerp(a, .6)); };
    limb(TREE.clone(), V3(.05, 1, 0).normalize(), 7.6, .52, 0);
    const P = [], N = [], C = [], A = []; const lf = 8200; for (let i = 0; i < lf; i++) { const t = tips[(RT() * tips.length) | 0], q = V3(RT() + RT() - 1, (RT() + RT() - 1) * .75, RT() + RT() - 1).multiplyScalar(1.15), s = .17 + .2 * RT(), e = new THREE.Euler(RT() * 6, RT() * 6, RT() * 6), sh = .5 + .8 * RT(), cv = [[-s, 0], [0, -s * .55], [s, 0], [-s, 0], [s, 0], [0, s * .55]], nn = V3(q.x, q.y + .35, q.z).normalize();
      for (const [x, y] of cv) { const w = V3(x, y, 0).applyEuler(e).add(t).add(q); P.push(w.x, w.y, w.z); N.push(nn.x, nn.y, nn.z); C.push(.030 * sh, .066 * sh, .026 * sh); A.push(TREE.x, TREE.z, bend(w.y), 1); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('aW', new THREE.Float32BufferAttribute(A, 4)); parts.push(g);
    put(mergeGeometries(parts), plant); }
  { // farmhouse, barn, warm window
    const parts = [], b0 = () => 0, M = new THREE.Matrix4().makeRotationY(.42).setPosition(HOUSE.x, HOUSE.y - .3, HOUSE.z), box = (w, h, d, x, y, z, c) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y + h / 2, z); g.applyMatrix4(M); parts.push(paint(g, c, 0, 0, b0)); };
    const roof = (w, h, d, x, y, z, c) => { const s = new THREE.Shape([[-d / 2, 0], [d / 2, 0], [0, h]].map(q => new THREE.Vector2(...q))), g = new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: false }); g.translate(0, 0, -w / 2); g.rotateY(PI / 2); g.translate(x, y, z); g.applyMatrix4(M); parts.push(paint(g, c, 0, 0, b0)); };
    box(6.4, 3.1, 4.2, 0, 0, 0, [.30, .28, .25]); roof(7, 2.4, 5, 0, 3.05, 0, [.060, .048, .055]); box(.7, 2.4, .7, 2, 4, 0, [.16, .10, .085]); box(4.2, 2.3, 3.4, 5.6, 0, -.6, [.13, .055, .04]); roof(4.7, 1.8, 4.1, 5.6, 2.25, -.6, [.045, .042, .05]);
    box(.95, 1.05, .1, -1.5, 1.2, 2.12, [9, 4.3, 1.15]); box(.95, 1.05, .1, .6, 1.2, 2.12, [6.5, 3.1, .85]); box(1.2, .14, .18, -1.5, 1.02, 2.14, [.35, .33, .3]); box(.8, 1.8, .1, 2.2, 0, 2.12, [.08, .04, .03]);
    put(mergeGeometries(parts), plant);
    const g = put(new THREE.PlaneGeometry(26, 15), mat(`varying vec2 q; void main(){ q = position.xy; vec4 v = viewMatrix * vec4(${HOUSE.x + .2}, ${HOUSE.y + 1.3}, ${HOUSE.z + 3.2}, 1.); v.xy += q; gl_Position = projectionMatrix * v; }`, `varying vec2 q; void main(){ float d = length(q * vec2(.8, 1.2)); gl_FragColor = vec4(vec3(1., .46, .13) * (.34 * exp(-d * .95) + .05 * exp(-d * .4)) * smoothstep(8., 4., d), 1.); }`, { ...add }), 20); }
  { // hedgerows and copses: one lumpy bush, many instances
    const lumps = [[0, .9, 0, 1], [.85, .6, .2, .7], [-.8, .65, -.15, .75], [.1, 1.45, -.1, .7]].map(([x, y, z, s]) => { let g = new THREE.IcosahedronGeometry(s, 3); g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g, 1e-3); const a = g.attributes.position; for (let i = 0; i < a.count; i++) { const v = V3().fromBufferAttribute(a, i), k = .70 + .42 * n2(v.x * 2.6 / s + 9 + x * 5, v.y * 2.6 / s + v.z * 2.1 / s + 4) + .26 * n2(v.x * 7 / s + 30 + v.z * 4 / s, v.y * 7 / s + 11); a.setXYZ(i, v.x * k + x, v.y * k + y, v.z * k + z); } g.computeVertexNormals(); return g; });
    const spots = [], RH = rng(31), cs = Math.hypot(.94, .34), ok = (x, z) => { const d = -z; return d > 122 && Math.abs(x - riverX(d)) > riverW(d) + 3 && (x - TREE.x) ** 2 + (z - TREE.z) ** 2 > 620 && (x - HOUSE.x) ** 2 + (z - HOUSE.z) ** 2 > 90 && Math.abs(x) < 26 + d * .32 && ground(x, z) > .8; };
    for (let i = 0; i < 9000 && spots.length < 720; i++) { const u = RH() < .5, a = u ? (Math.floor(RH() * 40 - 20)) * 48 : RH() * 900 - 450, b = u ? -RH() * 760 : -Math.floor(RH() * 21) * 37, x = (a * .94 - b * .34) / cs / cs, z = (b * .94 + a * .34) / cs / cs; if (n2(a * .05, b * .05) < .42) continue; if (ok(x, z)) spots.push([x + RH() * 1.6, z + RH() * 1.6, .8 + 1.1 * RH() + (RH() < .12 ? 1.6 : 0)]); }
    for (let i = 0; i < 260; i++) { const d = 60 + 420 * RH(), s = RH() < .5 ? -1 : 1, x = riverX(d) + s * (riverW(d) + 4 + RH() * 5), z = -d; if (n2(d * .06, s * 9) > .5 && ok(x, z)) spots.push([x, z, .9 + 1.2 * RH()]); }
    for (let i = 0; i < 26; i++) { const a = RH() * 6.3, r = 6 + RH() * 5; spots.push([HOUSE.x - 3 + Math.cos(a) * r, HOUSE.z - 4 - Math.abs(Math.sin(a)) * r, 1.1 + RH() * 1.5]); }
    const g = new THREE.InstancedBufferGeometry().copy(mergeGeometries(lumps)); g.instanceCount = spots.length; const O = new Float32Array(spots.length * 4), Q = new Float32Array(spots.length * 2); spots.forEach(([x, z, s], i) => { O.set([x, ground(x, z) - .25, z, s], i * 4); Q.set([RH() * 6.3, .6 + RH() * .8], i * 2); }); g.setAttribute('iO', new THREE.InstancedBufferAttribute(O, 4)); g.setAttribute('iQ', new THREE.InstancedBufferAttribute(Q, 2));
    put(g, mat(`attribute vec4 iO; attribute vec2 iQ; varying vec3 p, n, vc; varying float tr; ${COMMON} void main(){ float c = cos(iQ.x), s = sin(iQ.x); mat3 r = mat3(c, 0., -s, 0., 1., 0., s, 0., c); vec3 q = r * position * iO.w; q.xz += normalize(iO.xz - SK) * resp(distance(iO.xz, SK)) * max(position.y, 0.) * .4 * iO.w; p = iO.xyz + q; n = r * normal; vc = vec3(.018, .038, .020) * iQ.y * (.55 + .4 * position.y); tr = .25; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`, LIT)); }
  { // foreground grass
    const P = [], N = [], C = [], A = [], RG = rng(47); let n = 0; for (let i = 0; i < 30000 && n < 9500; i++) { const d = 17 + 95 * Math.pow(RG(), 1.5), x = (RG() * 2 - 1) * (12 + d * .32), z = -d; if (Math.abs(x - riverX(d)) < riverW(d) + 1.4 + RG() || n2(x * .33 + 3, z * .33) < .36 + .2 * RG()) continue; n++;
      const y = ground(x, z) - .08, h = (.45 + .75 * RG()) * (.7 + .7 * n2(x * .2, z * .2)), a = (RG() - .5) * 1.4, w = .028 + .03 * RG() + d * .0004, l = (RG() - .4) * .6 * h, sh = .5 + RG() * .9, c = RG() < .2 ? [.12, .10, .045] : [.045, .088, .032], cx = Math.cos(a) * w, cz = Math.sin(a) * w, q = [[x - cx, y, z - cz, 0], [x + cx, y, z + cz, 0], [x + cx * .7 + l * .35, y + h * .55, z + cz * .7, .3], [x - cx * .7 + l * .35, y + h * .55, z - cz * .7, .3], [x + l, y + h, z, 1]];
      for (const k of [0, 1, 2, 0, 2, 3, 3, 2, 4]) { const v = q[k], g = .35 + v[3] * .9; P.push(v[0], v[1], v[2]); N.push(-Math.sin(a) * .4, .9, Math.cos(a) * .4); C.push(c[0] * sh * g, c[1] * sh * g, c[2] * sh * g); A.push(x, z, v[3] * h * .75, .0); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('aW', new THREE.Float32BufferAttribute(A, 4)); put(g, plant); }

  // bolts: thin ribbons (max blended, so joints never blotch) plus a soft halo sheet
  const RIB = body => `attribute vec3 tan; attribute vec4 aS; attribute vec2 aM; varying vec3 vI; varying vec2 vW; uniform vec4 uF, uP; ${body}
    vec4 c = projectionMatrix * viewMatrix * vec4(q, 1.), c2 = projectionMatrix * viewMatrix * vec4(q + tan * .2, 1.); vec2 d = normalize((c2.xy / c2.w - c.xy / c.w) * vec2(${W}., ${H}.) + 1e-6);
    float px = ${H / 2}. * projectionMatrix[1][1] / c.w, w0 = aS.w * px, w = max(w0, .85), v = aS.y; // aS: side, path position, brightness, half width
    float e = aM.x > .5 ? uF.x + uP.x * exp(-pow((v - uP.y) / .26, 2.)) + uP.z * exp(-pow((v - uP.w) / .26, 2.)) : uF.y; e = max(e, uF.w * smoothstep(uF.z, uF.z - .02, v) * (.30 + .9 * smoothstep(uF.z - .14, uF.z, v)));
    e *= smoothstep(.0, .15, v) * ev(q); vI = vec3(e * aS.z * mix(1., min(w0 / w, 1.), .5), aS.x, aM.x); vW = vec2(w, w * 4.6 + 1.5); c.xy += vec2(-d.y, d.x) * aS.x * vW.y / vec2(${W / 2}., ${H / 2}.) * c.w; gl_Position = c; }`;
  const RIBF = `varying vec3 vI; varying vec2 vW; void main(){ float d = abs(vI.y) * vW.y, k = exp(-pow(d / vW.x, 2.)), g = exp(-d / (vW.x * 1.35)) * max(1. - abs(vI.y), 0.); float I = vI.x; gl_FragColor = vec4(mix(vec3(.62, .60, 1.), vec3(1.), min(k * 1.2, 1.)) * k * I * mix(6.5, 15., vI.z) + vec3(.42, .36, 1.) * g * I * 1.7, 1.); }`;
  const MAX = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, side: THREE.DoubleSide };
  const bolts = BOLTS.map((ls, i) => { const un = { uF: { value: new THREE.Vector4() }, uP: { value: new THREE.Vector4() } }, m = put(ribbons(ls), mat(RIB('float ev(vec3 q){ return 1.; } void main(){ vec3 q = position;'), RIBF, MAX, un), 11);
    const h = put(new THREE.PlaneGeometry(100, 100), mat(`varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * viewMatrix * vec4(position + vec3(${BP[i].x}, 40., ${BP[i].z - .5}), 1.); }`, `varying vec2 u; uniform sampler2D uA; uniform vec4 uF; void main(){ vec3 h = texture2D(uA, (u + vec2(${i % 2}., ${i >> 1}.)) * .5).rgb; float e = smoothstep(0., .1, u.x) * smoothstep(1., .9, u.x); gl_FragColor = vec4((vec3(.20, .20, .95) * h.g * .62 + vec3(.17, .13, .62) * h.b * .42) * uF.x * e * smoothstep(1., .86, u.y), 1.); }`, add, un), 10);
    return { m, h, un }; });

  // rain: world-anchored streaks around the camera
  { const n = 1500, S = new Float32Array(n * 4).map(() => R()), g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('iS', new THREE.InstancedBufferAttribute(S, 4)); g.instanceCount = n;
    put(g, mat(`attribute vec4 iS; uniform float uRain, uRv; uniform vec3 uFw; varying float a, sd; varying vec2 e; ${COMMON}
      void main(){ vec3 B = vec3(52., 70., 74.), w = iS.xyz * B + vec3(-.2, -1., .04) * uRain * (24. + 8. * iS.w), c0 = cameraPosition + uFw * 38., q = c0 + mod(w - c0 + .5 * B, B) - .5 * B;
        float d = distance(q.xz, SK), k = d - uR, ps = uS * 6.5 * exp(-k * k / 110.), ins = uS * smoothstep(4., -10., k) * exp(min(k, 0.) / 60.); vec3 o = vec3(normalize(q.xz - SK), .12).xzy; q += o * ps; 
        vec3 dir = normalize(vec3(-.2, -1., .04) - o * ins * 1.5), v = q - dir * position.y * (.18 + 1.9 * uRv) * (.6 + .8 * iS.w); vec4 c = projectionMatrix * viewMatrix * vec4(v, 1.), c2 = projectionMatrix * viewMatrix * vec4(v - dir, 1.); vec2 s = normalize((c2.xy / c2.w - c.xy / c.w) * vec2(${W}., ${H}.) + 1e-6);
        float px = max(.013 * ${H / 2}. * projectionMatrix[1][1] / c.w, .75); a = smoothstep(4., 9., c.w) * smoothstep(74., 48., c.w) * (.35 + .65 * iS.w) * (.55 + .45 * exp(-k * k / 60.) * uS * 4. + .45); e = vec2(0.); for (int i = 0; i < 4; i++) e.x += uE[i] * (.35 + .65 * exp(-abs(q.x - bp(i).x) / 30.)); e.y = position.y; sd = position.x; c.xy += vec2(-s.y, s.x) * position.x * px / vec2(${W / 2}., ${H / 2}.) * c.w; gl_Position = c; }`,
      `varying float a, sd; varying vec2 e; void main(){ float k = a * max(1. - sd * sd, 0.) * smoothstep(0., .25, e.y) * smoothstep(1., .5, e.y); gl_FragColor = vec4((vec3(.12, .18, .27) * .75 + vec3(.55, .62, 1.) * e.x * .85) * k, 1.); }`, { ...add, side: THREE.DoubleSide }), 15); }

  // final landscape image: heat shimmer and the refracting pressure shell
  const Q = { w: { value: blank }, cF: { value: V3() }, cR: { value: V3() }, cU: { value: V3() }, cP: { value: V3() }, uHeat: { value: 0 }, uHx: { value: 0 } };
  const view = put(tri, mat('varying vec2 u; void main(){ u = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }', `varying vec2 u; uniform sampler2D w; uniform vec3 cF, cR, cU, cP; uniform float uHeat, uHx; ${COMMON}
    void main(){ vec2 s = u * 2. - 1., o = vec2(0.); vec3 rd = cF + cR * s.x + cU * s.y, ad = vec3(0.); float ca = 0.;
      if (uHeat > .001) { float k = (${BP[2].z.toFixed(1)} - cP.z) / rd.z; vec2 q = cP.xy + rd.xy * k; float dx = q.x - uHx, m = exp(-dx * dx / 60.) * uHeat; vec3 tc = vec3(q.x * .085, q.y * .05 - uT * .10, uT * .05); vec2 n = texture(uN, tc).rg, n1 = texture(uN, tc * 2.7 + .3).rg; o += (vec2(n.g, n1.g) - .5) * vec2(.030, .016) * m; m *= smoothstep(84., 66., q.y); ad += vec3(.42, .30, 1.) * m * .075 * smoothstep(.3, .75, n.g * .7 + n1.g * .3) + vec3(.9, .45, .55) * .045 * exp(-dx * dx / 9.) * uHeat * n1.g * smoothstep(84., 66., q.y); }
      if (uS > .001) { vec3 d = normalize(rd), c = vec3(SK.x, 22., SK.y) - cP; c.y /= 1.12; vec3 d1 = normalize(vec3(d.x, d.y / 1.12, d.z)); float tc = dot(c, d1); vec3 nr = d1 * tc - c; float b = length(nr), wd = 1.6 + uR * .05, x = (b - uR) / wd, rim = exp(-x * x), tail = x < 0. ? exp(x * .32) : 0., out1 = step(uR, length(c)); vec2 dir = normalize(vec2(dot(nr, cR), dot(nr, cU)) / vec2(length(cR) * 1.777, length(cU)) + 1e-5);
        float gy = 1.5 - cP.y, kg = gy / min(d.y, -.0005), under = d.y < 0. ? smoothstep(tc * 1.25, tc * .85, kg) : 0.; vec3 gp = cP + d * kg; float x2 = (distance(gp.xz, SK) - uR) / (2.5 + uR * .02), ring = d.y < 0. ? exp(-x2 * x2) : 0.; ring *= smoothstep(0., .035, -d.y); vec2 hl = cP.xy + rd.xy * (${TREE.z.toFixed(1)} - cP.z) / rd.z; float hx = hl.x - ${TREE.x.toFixed(1)}, hid = smoothstep(-.3, .5, 11.5 * exp(-hx * hx / 210.) + 1.6 - hl.y) * smoothstep(150., 115., uR); /* the hill stands in front of the young shell */ float f = (1. - under) * out1 * (1. - hid), nz = texture(uN, vec3(u * vec2(2., 3.5), uT * .3)).g;
        o += dir * vec2(1., .5625) * uS * f * (.034 * x * rim - .012 * tail * rim - .010 * tail);  ca = uS * (rim * f + ring * .5) * .0035; ad += LC * uS * (f * (rim * .34 + tail * .10) * (.6 + .8 * nz)); }
      vec3 c = texture2D(w, u + o).rgb; if (ca > .00005) { c.r = texture2D(w, u + o * 1.1 + vec2(ca, 0.)).r; c.b = texture2D(w, u + o * .9 - vec2(ca, 0.)).b; } gl_FragColor = vec4(c + ad, 1.); }`, { depthTest: false, depthWrite: false }, Q), 0, scene);

  // ---------- macro channel: 1 unit = 100 px at z = 0 ----------
  const macro = new THREE.Group(); scene.add(macro); const UM = { uI: { value: 1 }, uG2: { value: 0 } };
  const CH = NOISE + /* glsl */`uniform float uI, uG2;
    float k1(float x, float s){ float i = floor(x), f = fract(x); f = mix(f, f * f * (3. - 2. * f), .35); float a = fract(sin(i * 127.1 + s) * 43758.5), b = fract(sin((i + 1.) * 127.1 + s) * 43758.5); return mix(a, b, f) * 2. - 1.; }
    float wob(float y, float s){ return sin(y * 1.1 + uT * .5 + s) * .02 + sin(y * 2.7 - uT * .8 + s * 2.) * .010; }
    float s1(float x, float s){ float i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(fract(sin(i * 127.1 + s) * 43758.5), fract(sin((i + 1.) * 127.1 + s) * 43758.5), f) * 2. - 1.; }
    float calm(float y){ return 1. - .85 * exp(-pow((y + .4) / 1.1, 2.)); } /* straight and centred where the width marker sits */
    float chs(float y){ return (.32 * s1(y * .55 + 7.3, 1.) + .15 * s1(y * 1.7 + .3, 2.)) * calm(y) + wob(y, 0.); }
    float chx(float y){ return chs(y) + (.075 * k1(y * 3.1, 3.) + .030 * k1(y * 7.3, 4.)) * (.4 + .6 * calm(y)); }
    float vis(float y){ return smoothstep(5.2, 3.0, y) * smoothstep(-4.3, -2.3, y); } /* dim behind headline and captions */`;
  const mm = (g, v, f, o, ord) => put(g, mat(v, f, o, UM), ord, macro);
  mm(tri, 'varying vec2 q; void main(){ q = position.xy * vec2(5.4, 9.6) * cameraPosition.z / 35.83; gl_Position = vec4(position.xy, 0., 1.); }', `varying vec2 q; ${COMMON} ${CH}
    void main(){ float vs = vis(q.y), I = uI * mix(.13, 1., vs), wk = mix(.42, 1., vs), c = chx(q.y), cs = chs(q.y), sl = (chx(q.y + .05) - chx(q.y - .05)) / .1, d = abs(q.x - c) / sqrt(1. + sl * sl), ds = abs(q.x - cs), far = abs(q.x - .3 * k1(q.y * .4 + 5., 1.) * .5); vec3 tc = vec3(q * vec2(.05, .032), uT * .012);
      float n = texture(uN, tc).g, n2 = texture(uN, tc * 2.6 + .4).g, n3 = texture(uN, vec3(q.x * .22, q.y * .12 - uT * .02, uT * .03)).r; vec3 col = mix(vec3(.007, .012, .036), vec3(.014, .034, .088), smoothstep(.3, .72, n)) * (.8 + .5 * n2);
      float vw = exp(-pow((q.y - .4) / 6.4, 2.)), glow = exp(-far * .62) * vw; col += vec3(.060, .075, .30) * glow * uI * (.55 + .9 * n * n2 * 2.) + vec3(.02, .035, .10) * uI * vw * exp(-far * .22);
      // sheath: a turbulent violet column, about 1.7 units across
      float w = .62 + .16 * s1(q.y * .8 + uT * .15, 9.) + .07 * s1(q.y * 1.6 - uT * .3, 8.), sh = smoothstep(w + .34, w * .15, ds); vec3 sc = vec3((q.x - cs) * .42, q.y * .16 - uT * .045, uT * .06); float t1 = texture(uN, sc).r, t2 = texture(uN, sc * 2.7 + .2).r, rd = 1. - abs(2. * texture(uN, sc * vec3(2.2, 1.1, 1.) + .6).g - 1.);
      float edge = exp(-pow((ds - w * .92) / .13, 2.)); col += (vec3(.30, .20, 1.25) * sh * (.12 + .85 * t1 * t2) + vec3(.36, .42, 1.5) * edge * (.10 + .55 * pow(rd, 6.)) + vec3(.65, .55, 1.8) * exp(-ds * 5.2) * .6) * I;
      if (d < 1.4) { float s = 0.; for (int i = 0; i < 6; i++) { float fi = float(i), a = q.y * (1.15 + fi * .23) + fi * 2.1 + uT * (.35 + fi * .07) * (mod(fi, 2.) * 2. - 1.), r = (.20 + .075 * fi) * (1. + .5 * s1(q.y * 1.3 + fi * 5.7 + uT * .2, fi)), x = cs + sin(a) * r + .07 * k1(q.y * 3.7 + fi * 3., fi + 20.) + .025 * k1(q.y * 8.3, fi + 31.), e = abs(q.x - x) * .72; float br = smoothstep(.1, .75, .5 + .5 * s1(q.y * .9 + fi * 8.1 - uT * .35, fi + 11.)) * (.6 + .4 * cos(a)); s += br * (exp(-pow(e / .012, 2.)) * 1.3 + .13 * exp(-e / .035)); } col += vec3(.62, .60, 1.55) * s * I; }
      float fk = 1. + .06 * sin(uT * 5.) + .04 * sin(uT * 8.3); col += (vec3(16., 16.5, 18.) * exp(-pow(d / (.052 * wk), 2.)) + vec3(1.7, 1.8, 4.6) * exp(-d / (.082 * wk))) * I * fk;
      // after the current stops: a dim recombination glow and loose warm air
      col += (vec3(.105, .060, .175) * exp(-pow(ds / .22, 2.)) * (.2 + 1.3 * t1 * t2 * 2.) * (.35 + .65 * vs) + vec3(.045, .036, .115) * sh * t1 * 1.3 + vec3(.012, .016, .05) * glow) * uG2; gl_FragColor = vec4(col, 1.); }`, { depthTest: false, depthWrite: false }, 0);
  { const RM = rng(91), ls = []; for (let i = 0; i < 46; i++) { const y = -9.5 + 19 * (i + RM()) / 46, side = RM() < .5 ? -1 : 1, len = (.35 + 1.1 * RM() * RM()) * (side > 0 && y > -1.6 && y < 1 ? .4 : 1), an = .5 + RM() * .75, o = V3(0, y, 0), e = V3(Math.sin(an) * side * len, y - Math.cos(an) * len, 0); const p = crack(o, e, .34, 5, RM); ls.push({ p, m: 0, b: .22 + .5 * RM(), w: .008, v0: .1, v1: 1 }); if (RM() < .7) { const q = p[10 + (RM() * 12 | 0)]; ls.push({ p: crack(q, V3(q.x + side * len * .3 * (RM() + .3), q.y - len * .5, 0), .34, 4, RM), m: 0, b: .2, w: .006, v0: .5, v1: 1, y0: 1 }); } }
    const g = ribbons(ls); { const M = g.attributes.aM; let y = 0, k = 0; ls.forEach(l => { if (!l.y0) y = l.p[0].y; l.p.forEach(() => { M.setY(k++, y); M.setY(k++, y); }); }); }
    mm(g, RIB(`${COMMON} ${CH} float ev(vec3 q){ return mix(.16, 1., vis(q.y)); } void main(){ vec3 q = position; q.x += chx(aM.y); q.x += .03 * sin(uT * 1.7 + position.y * 5.) * abs(position.x);`), RIBF.replace('void main(){', 'uniform float uI; void main(){').replace('float I = vI.x;', 'float I = vI.x * uI;'), MAX, 2).material.uniforms = { ...U, ...UM, uF: { value: new THREE.Vector4(0, .75, 0, 0) }, uP: { value: new THREE.Vector4() } }; }
  { // raindrops: tiny lenses, each carrying a slit image of the channel
    const RD = rng(63), pos = []; for (let i = 0; pos.length < 92 && i < 4000; i++) { const z = RD() * 11 - 7, x = (RD() * 2 - 1) * (6 - z * .12), y = (RD() * 2 - 1) * 10.5, s = .085 + .10 * RD() * RD() + .02; if (Math.abs(x) < 1.15 || (x > 0 && x < 4.8 && y > -2.0 && y < 1.4) || pos.some(p => Math.hypot(p[0] - x, p[1] - y) < .55)) continue; pos.push([x, y, z, s]); }
    const g = new THREE.InstancedBufferGeometry().copy(new THREE.SphereGeometry(1, 26, 18)), n = pos.length; g.instanceCount = n; g.setAttribute('iO', new THREE.InstancedBufferAttribute(new Float32Array(pos.flat()), 4)); g.setAttribute('iQ', new THREE.InstancedBufferAttribute(new Float32Array(n * 2).map(() => RD()), 2));
    mm(g, `attribute vec4 iO; attribute vec2 iQ; varying vec3 n, p; ${COMMON} void main(){ float t = uT - 14.; vec3 s = vec3(1. + .05 * sin(uT * 2.1 + iQ.x * 6.), .92 + .05 * sin(uT * 2.1 + iQ.x * 6. + 3.1), 1.); n = normalize(position / s); p = iO.xyz + position * s * iO.w + vec3(-.030, -.17 - .08 * iQ.y, 0.) * t; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
      `varying vec3 n, p; ${COMMON} ${CH} float slit(vec3 d, float w){ vec2 o = p.xz, k = d.xz; float t = -dot(o, k) / max(dot(k, k), 1e-3), r = length(o + k * t); return t > 0. ? exp(-r * r / (w * w)) + .12 * exp(-r / (w * 5.)) : 0.; }
      void main(){ vec3 N = normalize(n), v = normalize(p - cameraPosition), r = reflect(v, N), t = refract(v, N, 1. / 1.33); vec3 t2 = refract(t, normalize(N - 1.6 * v), 1.05); if (dot(t2, t2) < .1) t2 = t; float c = max(dot(-v, N), 0.), f = .03 + .97 * pow(1. - c, 5.), L = uI + uG2 * .035;
        vec3 bg = mix(vec3(.010, .018, .050), vec3(.05, .075, .17), smoothstep(-.6, .7, -t2.y)); vec3 col = bg * (.5 + .5 * c) + vec3(.55, .62, 1.25) * (slit(t2, .26) * 4.2 * c + slit(r, .20) * f * 9. + slit(r, .5) * .16) * L; col += vec3(.20, .26, .55) * pow(1. - c, 3.) * (.25 + .8 * L * exp(-abs(p.x) * .25)); gl_FragColor = vec4(col, 1.); }`, {}, 1);
    const B = [], RB = rng(12); for (let i = 0; i < 120; i++) { const b = i < 108; const x = (RB() * 2 - 1) * 5.6, y = (RB() * 2 - 1) * 10; if (!b && (Math.abs(x) < 1.7 || (x > 0 && y > -3 && y < 2.6))) continue; B.push(x, y, b ? .05 + .13 * RB() : .34 + .42 * RB(), b ? .10 + .30 * RB() : -.075); }
    const h = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(2, 2)); h.instanceCount = B.length / 4; h.setAttribute('iO', new THREE.InstancedBufferAttribute(new Float32Array(B), 4));
    mm(h, `attribute vec4 iO; varying vec2 q; varying float a; ${COMMON} void main(){ q = position.xy; float f = iO.w < 0. ? 1. : 0.; a = abs(iO.w) * exp(-abs(iO.x) * mix(.28, .1, f)); vec2 o = iO.xy + vec2(-.03, mix(-.06, -.34, f)) * (uT - 14.); gl_Position = projectionMatrix * viewMatrix * vec4(o + position.xy * iO.z, 0., 1.); }`,
      `varying vec2 q; varying float a; uniform float uI, uG2; void main(){ float r = length(q); gl_FragColor = vec4(vec3(.32, .40, 1.) * a * smoothstep(1., .72, r) * (.5 + .7 * smoothstep(.45, .9, r)) * (uI * .75 + .09 + uG2 * .05), 1.); }`, { ...add, depthTest: false }, 3); }

  // ---------- clocks ----------
  const ONE = (t, a, k) => t < a ? 0 : k * Math.min(1, (t - a) / .03 + .2) * Math.exp(-(t - a) * 3), ST = TL.strikes, own = [[0], [1], [2, 3], [4]]; // the 6.3 stroke re-uses the 3.8 channel
  const hold = t => t > 11 ? 0 : .34 * sm(3.8, 4.3, t) * (1 + .10 * Math.sin(t * 2.1) + .06 * Math.sin(t * 3.7 + 1)), tail = t => .30 * sm(18.8, 19.0, t) * (1 - sm(19.3, 20.7, t));
  const glow = (t, i) => { let f = 0, p = [0, -9, 0, -9]; for (const j of own[i]) { const [a, k] = ST[j], u = t - a; f += ONE(t, a, k); if (u > .15 && u < 1.6) p = [.42 * k * sm(.15, .3, u) * (1 - sm(.5, .9, u)), (u - .30) / .34, .26 * k * sm(.45, .62, u) * (1 - sm(.9, 1.4, u)), (u - .66) / .40]; } return { f, p }; };
  const slow = t => { const a = 4.3, b = 5.2, m = .05, d = b - a; if (t < a) return t; if (t < b) { const x = t - a; return t - (1 - m) * x * x / (2 * d); } return b - (1 - m) * d / 2 + (t - b) * m; };
  const chan = BOLTS[2][0].p.filter(p => p.y > 30 && p.y < 74), cx = chan.reduce((s, p) => s + p.x, 0) / chan.length;
  function pose(t, c) {
    let p, pitch, yaw = 0, roll = 0;
    if (t < 11) { const k = esin(prog(t, 3.35, 5.45)), a = V3(.9 * Math.sin(t * .35), 9 + .12 * t, -1.5 * t), b = V3(cx + .5 * Math.sin((t - 5) * .5), 42 + .55 * (t - 5), -160 - 1.5 * (t - 5)); p = a.lerp(b, k); pitch = lerp(6.9, 12.6, k); roll = -.9 * Math.sin(k * PI); }
    else { const u = t - 16.8, q = shock(t) > 0 ? Math.pow(shock(t), 1.45) * 300 - 205 : -99, s = q > -6 ? sm(-6, 8, q) * Math.exp(-Math.max(0, q) / 34) : 0; p = V3(6.4 - .22 * u, 9.6, -36 - 1.7 * u + 1.1 * s); pitch = 6.9 + .55 * s * Math.sin(q * .16); roll = .5 * s * Math.sin(q * .13 + 1); }
    c.position.copy(p); c.rotation.set(pitch * D2R, yaw, roll * D2R, 'YXZ'); c.fov = 50; c.near = .5; c.far = 4000; c.updateProjectionMatrix(); c.updateMatrixWorld();
  }

  // ---------- nested rendering ----------
  let rt = null; const bake = {}, bq = {};
  function doBake(r, id, pb, ty, w, h) { if (bake[id]) return; const t = bake[id] = new THREE.WebGLRenderTarget(w, h, { count: 2, type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
    const q = bq.q = bq.q || new FullScreenQuad(new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: 'out vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: BAKE, uniforms: { uN: U.uN, pb: { value: pb }, ty: { value: ty } }, depthTest: false, depthWrite: false })); q.material.uniforms.pb.value = pb; q.material.uniforms.ty.value = ty;
    r.setRenderTarget(t); q.render(r); U['k' + id + 'a'].value = t.textures[0]; U['k' + id + 'b'].value = t.textures[1]; }
  let T = 0;
  scene.onBeforeRender = r => { if (macro.visible) return; const cur = r.getRenderTarget(), sz = new THREE.Vector2(); if (cur) sz.set(cur.width, cur.height); else r.getDrawingBufferSize(sz);
    if (U.uK.value < .999) doBake(r, 1, PB1, .68, 1080, 1020); if (U.uK.value > .001) doBake(r, 2, PB2, .80, 960, 1070);
    if (!rt || rt.width !== sz.x || rt.height !== sz.y) { rt && rt.dispose(); rt = new THREE.WebGLRenderTarget(sz.x, sz.y, { type: THREE.HalfFloatType, samples: 4, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); }
    Q.w.value = rt.texture; r.setRenderTarget(rt); r.clear(true, true, false); r.render(land, lcam); r.setRenderTarget(cur); };

  function update(t) {
    T = t; U.uT.value = t; const isM = t >= 11 && t < 16.8; macro.visible = isM; view.visible = !isM;
    if (isM) { camera.position.set(0, 0, 9.6 / Math.tan(15 * D2R) - .35 * (t - 12)); camera.rotation.set(0, 0, 0); camera.fov = 30; camera.near = 1; camera.far = 200; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
      const k = sm(TL.blink[0], TL.blink[1], t); UM.uI.value = Math.pow(1 - k, 2.6); UM.uG2.value = k * Math.exp(-Math.max(0, t - TL.blink[1]) * 1.1); U.uE.value.set(0, 0, 0, 0); U.uS.value = 0; return; }
    pose(t, camera); pose(t, lcam);
    const s = shock(t); U.uR.value = 300 * Math.pow(s, 1.45) + 1.5 * sm(0, .05, s); U.uS.value = sm(.0, .06, s) * (1 - .45 * sm(.35, 1, s)) * (1 - sm(.86, 1, s)) * (t < 21.9 ? 1 : 0); if (t < 11) U.uS.value = 0;
    const E = [0, 1, 2, 3].map(i => { const { f, p } = glow(t, i), b = bolts[i], a = ST[own[i][0]][0], x = i === 2 ? hold(t) : i === 3 ? tail(t) : 0, ld = sm(a - .2, a - .16, t) * (t < a + .02 ? 1 : 0), main = f + x;
      b.un.uF.value.set(main, Math.pow(f, 1.25) * 1.5 + x * (i === 2 ? .30 : .16), t < a ? prog(t, a - .2, a) * 1.02 : 9, ld * .16); b.un.uP.value.set(...p); b.m.visible = b.h.visible = main + p[0] + p[2] + ld > .003; const e = main + (p[0] + p[2]) * .22; b.un.uF.value.x = main; return e > .003 ? e : 0; });
    U.uE.value.set(...E); if (t >= 11 && t < 18.5) U.uE.value.set(0, 0, 0, 0);
    U.uG.value.set(.55 + .30 * Math.sin(t * .9 + .6) + .16 * Math.sin(t * 2.3) + .5 * E[0] + .4 * E[2], .42 + .28 * Math.sin(t * .7 + 2.4) + .14 * Math.sin(t * 1.9 + 1) + .35 * E[3]); // soft lightning inside the tower
    U.uK.value = t < 11 ? sm(4.35, 5.0, t) : 0; const sl = t < 11; U.uRain.value = sl ? slow(t) : t; U.uRv.value = sl ? lerp(1, .06, sm(4.3, 5.2, t)) : 1;
    lcam.getWorldDirection(U.uFw.value); const ty = Math.tan(25 * D2R), m = lcam.matrixWorld.elements; Q.cR.value.set(m[0], m[1], m[2]).multiplyScalar(ty * W / H); Q.cU.value.set(m[4], m[5], m[6]).multiplyScalar(ty); Q.cF.value.copy(U.uFw.value); Q.cP.value.copy(lcam.position);
    Q.uHeat.value = t < 11 ? sm(4.3, 5.4, t) * .9 : 0; Q.uHx.value = cx;
  }
  update(0); return { scene, camera, update };
}
