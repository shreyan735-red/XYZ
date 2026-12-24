// Inside the gut (t 7.2-17.0): outside of the tube -> cross-section with stiff and stretchy zones -> cut-away length where round lumps become cubes.
// The wall is one parametric surface P(angle, s, depth in wall) evaluated in the vertex shader; the axis runs along +z towards the viewer
// (s = 0 is the cut face) and bends gently elsewhere. Zones: cos(2a) > 0 (left, right) stiff and thick; cos(2a) < 0 (top, bottom) stretchy and thin.
import { THREE, W, H, PI, TAU, clamp, lerp, prog, eio, esin, rng, cue, squeeze, NOISE, TL } from './core.js';

const S = (typeof window !== 'undefined' && window.SCALE) || 1, FOV = 40, TANV = Math.tan(FOV / 2 * PI / 180);
const GAP = 3.3, WAVE = 7.0, SMIN = -34, AC = 0.72;                    // lump spacing, squeeze wavelength, far end, middle of the cut-away window
const sm = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
const ism = (t, a, b) => { const k = clamp((t - a) / (b - a)); return (b - a) * (k * k * k - k * k * k * k / 2) + Math.max(0, t - b); }; // integral of sm
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const col = (r, g, b) => new THREE.Color().setRGB(r, g, b);

// ---------- axis of the tube (the same formula is in the shader) ----------
const axis = s => v3(2.4 * (1 - Math.cos(s * 0.17)), 1.7 * (1 - Math.cos(s * 0.13)), s);
const tangent = s => v3(2.4 * 0.17 * Math.sin(s * 0.17), 1.7 * 0.13 * Math.sin(s * 0.13), 1).normalize();

// ---------- baked, tileable tissue: rg = slope of fine folds, b = tiny vessels, a = soft noise ----------
function tissueTexture(N = 1024) {
  const r = rng(41), G = 128, g = new Float32Array(G * G).map(() => r());
  const vn = (x, y, p, q) => { const i = Math.floor(x), j = Math.floor(y); let a = x - i, b = y - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); const f = (m, n) => g[((n % q + q) % q) * G + (m % p + p) % p]; return lerp(lerp(f(i, j), f(i + 1, j), a), lerp(f(i, j + 1), f(i + 1, j + 1), a), b); };
  const ves = new Float32Array(N * N), put = (x, y, w, k) => { // soft round stamp, wraps around
    const R = Math.ceil(w * 2); for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const d = Math.hypot(i + Math.floor(x) - x, j + Math.floor(y) - y) / w, q = k * Math.exp(-d * d * 1.6), id = ((Math.floor(y) + j + N * 4) % N) * N + (Math.floor(x) + i + N * 4) % N; if (q > ves[id]) ves[id] = q; } };
  const walk = (x, y, a, w, len, depth) => { const a0 = a; let c = 0; for (let i = 0; i < len; i++) { c = c * 0.94 + (r() - 0.5) * 0.075; a += c + (a0 - a) * 0.02; x += Math.cos(a) * 1.3; y += Math.sin(a) * 1.3; const e = 1 - i / len; put(x, y, Math.max(0.75, w * (0.35 + 0.65 * e)), (0.35 + 0.65 * Math.min(1, w / 3.4)) * Math.min(1, e * 5)); if (depth < 3 && r() < 0.02) walk(x, y, a + (r() < 0.5 ? -1 : 1) * (0.45 + r() * 0.6), w * 0.6 * (0.6 + 0.4 * e), len * (0.3 + r() * 0.25), depth + 1); } };
  for (let i = 0; i < 7; i++) walk(r() * N, (i + r() * 0.7) / 7 * N, (r() < 0.5 ? 0 : PI) + (r() - 0.5) * 0.9, 3.6, 420, 0);
  const h = new Float32Array(N * N), nz = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N, a = vn(u * 6, v * 6, 6, 6), b = vn(u * 14 + a * 1.5, v * 26, 14, 26), c = vn(u * 40, v * 60 + b * 2, 40, 60);
    const i = y * N + x; nz[i] = 0.6 * a + 0.28 * vn(u * 12 + 3, v * 12, 12, 12) + 0.12 * c; h[i] = 0.55 * a + 0.4 * (1 - Math.abs(2 * b - 1)) + 0.10 * c + 0.10 * ves[i];
  }
  const D = new Uint8Array(N * N * 4), at = (x, y) => h[((y + N) % N) * N + (x + N) % N];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * N + x; D[i * 4] = clamp((at(x + 2, y) - at(x - 2, y)) * 3.2 + 0.5) * 255; D[i * 4 + 1] = clamp((at(x, y + 2) - at(x, y - 2)) * 3.2 + 0.5) * 255; D[i * 4 + 2] = clamp(ves[i]) * 255; D[i * 4 + 3] = clamp(nz[i]) * 255; }
  const t = new THREE.DataTexture(D, N, N, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}

// ---------- shared shader code ----------
const WALL = /* glsl */`
uniform float uT, uCut, uW, uTr, uSt, uAmp;
float lumpAt(float s){ float c = .5 + .5 * cos(6.2831853 * (s - uTr) / ${GAP.toFixed(2)}); return c * c * (3. - 2. * c); }
float wave(float s){ float q = .5 + .5 * sin((uT * ${TL.squeezeHz.toFixed(3)} - s / ${WAVE.toFixed(2)}) * 6.2831853); return q * q; }
float stiffAt(float a){ return smoothstep(.16, .84, .5 + .5 * cos(2. * a)); }
vec2 radii(float a, float s){ float K = stiffAt(a), F = 1. - K, l = lumpAt(s), q = wave(s) * uAmp * (1. - .62 * l);
  float ri = mix(1.80, 1.46, K) - q * mix(.36, .10, K) + uSt * F * .34;
  float th = mix(.40, .80, K) * (1. - .55 * uSt * F) + .05 * l;
  return vec2(ri + .034 * sin(a * 17. + 1.2 * sin(s * .8)) + .024 * sin(a * 9. - s * 1.1 + 2.), ri + th + .03 * sin(a * 3. + s * .9)); }
vec3 ctr(float s){ return vec3(2.4 * (1. - cos(s * .17)), 1.7 * (1. - cos(s * .13)), s); }
vec3 tng(float s){ return normalize(vec3(.408 * sin(s * .17), .221 * sin(s * .13), 1.)); }
void frame(float s, out vec3 T, out vec3 e1, out vec3 e2){ T = tng(s); e1 = normalize(vec3(T.z, 0., -T.x)); e2 = cross(T, e1); }
vec3 P(float a, float s, float k){ vec3 T, e1, e2; frame(s, T, e1, e2); vec2 r = radii(a, s); return ctr(s) + (e1 * cos(a) + e2 * sin(a)) * mix(r.x, r.y, k); }
float win(float s){ return uW * smoothstep(-15.5, -9., s); }
`;
const LOOK = /* glsl */`
uniform vec4 uGlow; uniform vec2 uFog; 
const vec2 RES = vec2(${(W * S).toFixed(1)}, ${(H * S).toFixed(1)});
vec2 scr(){ return gl_FragCoord.xy / RES * 2. - 1.; }
float calm(vec2 p){ return (1. - .45 * smoothstep(.30, .85, p.y)) * (1. - .40 * smoothstep(-.22, -.75, p.y)); }
vec3 airCol(vec2 p){ vec2 q = (p - uGlow.xy) * vec2(.62, 1.); float r = dot(q, q);
  vec3 b = mix(vec3(.050, .015, .058), vec3(.010, .017, .062), smoothstep(-.8, .75, p.y + p.x * .35));
  return b + vec3(.150, .032, .105) * exp(-r * 4.2) * uGlow.z + vec3(.030, .022, .080) * exp(-r * 1.1) * uGlow.w; }
vec3 air(vec3 c, float d){ vec2 p = scr(); float f = 1. - exp(-pow(max(d - uFog.x, 0.) * uFog.y, 1.5)); return mix(c, airCol(p), f) * calm(p); }
const vec3 KEY = vec3(-.46, .70, .55), RIM = vec3(.74, .28, -.61), COR = vec3(1.0, .205, .115), TEA = vec3(.075, .72, .60);
float boxl(vec3 R, vec3 c, vec3 x, vec3 y, vec2 e, float s){ float w = dot(R, c); if (w < .05) return 0.; vec2 q = abs(vec2(dot(R, x), dot(R, y)) / w) - e; return smoothstep(s, -s, max(q.x, q.y)); }
vec3 studio(vec3 R){ // soft boxes seen in the wet surface
  return vec3(1., .95, .9) * boxl(R, vec3(-.50, .68, .54), vec3(.80, .60, 0.), vec3(-.32, .43, -.84), vec2(.30, .52), .10)
    + vec3(.55, .62, 1.) * .55 * boxl(R, vec3(.93, .1, .35), vec3(-.35, 0., .94), vec3(0., 1., 0.), vec2(.16, .9), .12)
    + vec3(.10, .05, .11) * smoothstep(-.2, 1., R.y); }
`;

export function makeGut({ envMap }) { // eslint-disable-line no-unused-vars -- lit by its own studio lights
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV, W / H, 0.5, 140);
  camera.setViewOffset(W, H, 0, 60, W, H); // the point looked at lands at y = 900
  const tT = tissueTexture();
  const U = { uT: { value: 0 }, uCut: { value: 0 }, uW: { value: 0 }, uTr: { value: 0 }, uSt: { value: 0 }, uAmp: { value: 1 }, uGlow: { value: new THREE.Vector4(0, 0.06, 1, 1) }, uFog: { value: new THREE.Vector2(20, 0.05) }, uZ: { value: new THREE.Vector4() }, tT: { value: tT } };
  const add = (geo, mat, order) => { const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = order; scene.add(m); return m; };
  const shader = (vs, fs, o = {}) => new THREE.ShaderMaterial({ uniforms: { ...U, ...(o.un || {}) }, vertexShader: vs, fragmentShader: fs, ...o.p });

  // ---------- surroundings: plum to navy haze with soft bokeh ----------
  add(new THREE.PlaneGeometry(2, 2), shader('void main(){ gl_Position = vec4(position.xy, 1., 1.); }',
    `${LOOK} uniform sampler2D tT; uniform float uT; void main(){ vec2 p = scr(); float n = texture2D(tT, p * vec2(.16, .28) + vec2(uT * .006, .1)).a, m = texture2D(tT, p * vec2(.3, .5) + vec2(.4, -uT * .008)).a; gl_FragColor = vec4(airCol(p) * (.55 + .9 * smoothstep(.25, .75, n * .6 + m * .4)) * calm(p), 1.); }`, { p: { depthTest: false, depthWrite: false } }), 0);
  {
    const r = rng(9), n = 900, pos = new Float32Array(n * 3), dat = new Float32Array(n * 4), pal = [[1, 0.30, 0.34], [1, 0.52, 0.30], [0.62, 0.28, 0.95], [0.20, 0.62, 0.75], [0.95, 0.35, 0.65]];
    const cl = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const z = r() * 2 - 1, a = r() * TAU, q = Math.sqrt(1 - z * z), R = 26 + r() * 16; pos.set([Math.cos(a) * q * R, z * R, Math.sin(a) * q * R], i * 3); dat.set([0.35 + r() * r() * 1.5, r(), 0.25 + 0.75 * r() * r(), 0], i * 4); cl.set(pal[Math.floor(r() * pal.length)], i * 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aD', new THREE.BufferAttribute(dat, 4)); g.setAttribute('aC', new THREE.BufferAttribute(cl, 3));
    const m = new THREE.Points(g, shader(`attribute vec4 aD; attribute vec3 aC; uniform float uT; varying vec3 vC; void main(){ vec3 p = position + .6 * vec3(sin(uT * .5 + aD.y * 40.), sin(uT * .4 + aD.y * 70.), cos(uT * .45 + aD.y * 20.)); vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv;
        gl_PointSize = aD.x * ${(H * S / 2 / TANV).toFixed(1)} / max(-mv.z, 8.) * 1.5; vC = aC * aD.z * (.8 + .2 * sin(uT * 1.1 + aD.y * 50.)) * smoothstep(20., 34., -mv.z); }`,
      `${LOOK} varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5) * 2.; float a = smoothstep(1., .78, r) * (.55 + .45 * smoothstep(.3, .95, r)); vec2 p = scr(); float c = calm(p); gl_FragColor = vec4(vC * a * .26 * c * c, 1.); }`, { p: { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending } }));
    m.frustumCulled = false; m.renderOrder = 0.5; scene.add(m);
  }

  // ---------- the wall ----------
  const VARY = 'varying vec3 vP, vN, vTa, vTs; varying vec3 vC; varying float vK;'; // view position, normal, tangents; vC = (angle, s, lump)
  const TISSUE = /* glsl */`uniform sampler2D tT; uniform vec4 uZ; ${VARY} ${LOOK}
    vec4 tis(){ return texture2D(tT, vec2(vC.x * .31831, vC.y * .142)); }
    vec3 bumped(vec4 w, float k){ return normalize(normalize(vN) - (normalize(vTa) * (w.r - .5) + normalize(vTs) * (w.g - .5)) * k); }
    vec3 zone(vec3 base, float a, out vec3 glow){ float c = cos(2. * a), K = smoothstep(.12, .62, c), F = smoothstep(.12, .62, -c); glow = COR * K * uZ.x + TEA * F * uZ.y; return mix(mix(base, COR * .78 + .05, K * uZ.z), TEA * .72 + .04, F * uZ.w); }`;
  const surf = new THREE.PlaneGeometry(1, 1, 176, 210);
  const surfVs = (k, sgn) => `${WALL} ${VARY} void main(){ float s = uCut - pow(1. - uv.y, 1.5) * (uCut - (${SMIN.toFixed(1)})), w = win(s), a = ${AC} + w + uv.x * (6.2831853 - 2. * w);
      vec3 p = P(a, s, ${k}), pa = P(a + .012, s, ${k}) - p, ps = P(a, s + .03, ${k}) - p; vN = normalMatrix * normalize(cross(pa, ps)) * ${sgn}; vTa = normalMatrix * normalize(pa); vTs = normalMatrix * normalize(ps);
      vC = vec3(a, s, lumpAt(s)); vK = wave(s) * uAmp; vec4 mv = modelViewMatrix * vec4(p, 1.); vP = mv.xyz; gl_Position = projectionMatrix * mv; }`;
  // inside of the tube
  add(surf, shader(surfVs('0.', '-1.'), `${TISSUE} uniform float uCut, uW; void main(){ vec4 w = tis(); vec3 N = bumped(w, .8), Ns = bumped(w, .3), V = normalize(-vP), gl; vec3 base = zone(vec3(.52, .17, .24) * (.72 + .5 * w.a), vC.x, gl);
      float deep = exp((vC.y - uCut) * .13), open = max(deep, smoothstep(-15., -8., vC.y) * smoothstep(.1, .8, uW) * .95), ao = 1. - .55 * vC.z * vC.z;
      float d = max(dot(N, normalize(KEY)) * .7 + .3, 0.), f = 1. - max(dot(N, V), 0.);
      vec3 c = base * (d * 1.25 * open * ao + .16 + .10 * (1. - vC.z)) + base * vec3(1.2, .7, .8) * pow(f, 2.) * .35 * open + gl * (.10 + .25 * vK) * open * ao;
      c = mix(c, vec3(.33, .02, .08), w.b * .35 * open);
      c += studio(reflect(-V, Ns)) * (.04 + .5 * pow(f, 4.)) * open * ao + vec3(1., .9, .88) * pow(max(dot(N, normalize(normalize(KEY) + V)), 0.), 40.) * .22 * open * ao;
      gl_FragColor = vec4(air(c, -vP.z), 1.); }`, { p: { side: THREE.BackSide } }), 2);
  // cut faces: the ring at the open end, and the two long edges of the window
  const cutFs = ring => `${TISSUE} uniform float uCut; void main(){ float k = vK; vec2 q = ${ring ? 'vec2(vC.x * 1.25, k * .09)' : 'vec2(vC.y * .30, k * .09 + .4)'}; vec4 w = texture2D(tT, q), w2 = texture2D(tT, q * vec2(3., 4.) + .3);
      float e = 2. * k - 1., e5 = e * e * e * e * e; vec3 N = normalize(normalize(vN) + normalize(vTa) * (e5 * .95 + (w.g - .5) * .55 + (w2.g - .5) * .35) + normalize(vTs) * (w.r - .5) * .4), V = normalize(-vP), gl;
      float mu = smoothstep(.17, .11, k), sub = smoothstep(.09, .16, k) * smoothstep(.27, .20, k), ser = smoothstep(.93, .97, k), mid = smoothstep(.62, .645, k) * smoothstep(.69, .665, k);
      float fib = .5 + .5 * sin(k * 74. + (w.a - .5) * 26. + w2.a * 5.); fib = mix(fib, w2.a, .35);
      vec3 base = vec3(.66, .205, .29) * (.70 + .28 * fib + .35 * w.a); base = mix(base, vec3(.88, .47, .47), sub * .75 + mid * .45 + ser * .55); base = mix(base, vec3(.72, .17, .24), mu);
      base = mix(base, zone(base, vC.x, gl) * (.62 + .22 * fib + .42 * w.a + .35 * (sub + mid + ser)), 1.);
      float d = max(dot(N, normalize(KEY)) * .62 + .38, 0.), f = 1. - max(dot(N, V), 0.);
      vec3 c = base * (d * 1.12 + .12) + gl * (.16 + .16 * fib + .20 * sub) * (1. - .35 * mu) + base * pow(f, 2.) * .5;
      c += studio(reflect(-V, N)) * (.035 + .6 * pow(f, 3.)) * 1.3 + vec3(1., .93, .9) * pow(max(dot(N, normalize(normalize(KEY) + V)), 0.), 46.) * .42;
      gl_FragColor = vec4(air(c, -vP.z), 1.); }`;
  add(new THREE.PlaneGeometry(1, 1, 200, 12), shader(`${WALL} ${VARY} void main(){ float s = uCut, w = win(s), a = ${AC} + w + uv.x * (6.2831853 - 2. * w), k = uv.y; vec3 T, e1, e2; frame(s, T, e1, e2); vec3 er = e1 * cos(a) + e2 * sin(a);
      float e = 2. * k - 1.; vec3 p = P(a, s, k) + T * .05 * (1. - e * e * e * e * e * e) * mix(1., smoothstep(0., .03, min(uv.x, 1. - uv.x)), min(1., uW * 8.)); vN = normalMatrix * T; vTa = normalMatrix * er; vTs = normalMatrix * cross(T, er); vC = vec3(a, s, 0.); vK = k; vec4 mv = modelViewMatrix * vec4(p, 1.); vP = mv.xyz; gl_Position = projectionMatrix * mv; }`, cutFs(true), { p: { side: THREE.DoubleSide } }), 3);
  const edges = [1, -1].map(sg => add(new THREE.PlaneGeometry(1, 1, 150, 8), shader(`${WALL} ${VARY} void main(){ float s = uCut - uv.x * (uCut + 15.6), w = win(s), a = ${AC} + w * ${sg.toFixed(1)}, k = uv.y; vec3 T, e1, e2; frame(s, T, e1, e2); vec3 er = e1 * cos(a) + e2 * sin(a), ea = cross(T, er);
      float e = 2. * k - 1.; vec3 n = -ea * ${sg.toFixed(1)}; vec3 p = P(a, s, k) + n * .05 * (1. - e * e * e * e * e * e) * smoothstep(0., .1, w) * smoothstep(0., .3, uCut - s); vN = normalMatrix * n; vTa = normalMatrix * er; vTs = normalMatrix * T; vC = vec3(a, s, lumpAt(s)); vK = k; vec4 mv = modelViewMatrix * vec4(p, 1.); vP = mv.xyz; gl_Position = projectionMatrix * mv; }`, cutFs(false), { p: { side: THREE.DoubleSide } }), 3));
  // glossy, see-through outside
  add(surf, shader(surfVs('1.', '1.'), `${TISSUE} void main(){ vec4 w = tis(); vec3 N = bumped(w, .55), Ns = bumped(w, .07), V = normalize(-vP), gl; float f = 1. - max(dot(N, V), 0.), f0 = 1. - max(dot(normalize(vN), V), 0.), l = vC.z;
      vec3 base = zone(vec3(.64, .205, .32) * (.75 + .5 * w.a), vC.x, gl);
      float d = max(dot(N, normalize(KEY)) * .6 + .4, 0.), back = pow(max(dot(N, normalize(RIM)) * .5 + .5, 0.), 2.);
      vec3 c = base * (d * .95 + .10) + vec3(.95, .33, .36) * (1. - .75 * l) * (.06 + .16 * (1. - f0)) + vec3(.62, .22, .62) * back * pow(f0, 1.6) * .95 + base * vec3(1.3, .8, 1.) * pow(f0, 3.) * .7 + gl * (.07 + .2 * vK);
      c = mix(c, vec3(.42, .018, .085), w.b * .45);
      float al = clamp(mix(.12, .96, pow(f0, 1.0)) + w.b * .28 + (w.a - .5) * .22 + .10 * (1. - l), 0., 1.);
      vec3 sp = studio(reflect(-V, Ns)) * (.040 + .8 * pow(f0, 4.)) * 1.25 + vec3(1., .94, .92) * pow(max(dot(N, normalize(normalize(KEY) + V)), 0.), 50.) * .16;
      float d0 = -vP.z; vec2 p = scr(); float fg = 1. - exp(-pow(max(d0 - uFog.x, 0.) * uFog.y, 1.5)); al = mix(al, 1., fg * .6);
      gl_FragColor = vec4((mix(c, airCol(p), fg) * al + sp * (1. - fg)) * calm(p), al); }`, { p: { side: THREE.FrontSide, transparent: true, premultipliedAlpha: true } }), 5);

  // ---------- contents: one rounded-box family, corner radius 1 (ball) -> 0.3 (cube) ----------
  const NL = 11, M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), E = new THREE.Euler(), Z = v3(0, 0, 1), aF = new THREE.InstancedBufferAttribute(new Float32Array(NL * 3), 3); // form, seed, s
  const lg = new THREE.BoxGeometry(2, 2, 2, 30, 30, 30); lg.deleteAttribute('uv'); lg.deleteAttribute('normal'); lg.setAttribute('aF', aF);
  const lumps = new THREE.InstancedMesh(lg, shader(`attribute vec3 aF; varying vec3 vP, vN, vQ, vO; varying vec3 vF; varying vec3 vE; ${NOISE} void main(){ float f = aF.x, r = mix(1., .31, f), h = mix(1.17, 1.02, f); vec3 i = clamp(position, r - 1., 1. - r), n = normalize(position - i), q = (i + n * r) * h; vec3 o = normalize(position);
      float b = vnoise(o * 1.9 + aF.y) - .5; q += n * b * mix(.20, .11, f); vQ = o; vO = q; vE = n; vF = vec3(f, aF.y, aF.z + q.z); mat3 im = mat3(instanceMatrix); vN = normalMatrix * im * n; vec4 mv = modelViewMatrix * instanceMatrix * vec4(q, 1.); vP = mv.xyz; gl_Position = projectionMatrix * mv; }`,
    `${LOOK} ${NOISE} uniform float uClip, uHero; varying vec3 vP, vN, vQ, vO; varying vec3 vF; varying vec3 vE;
      const mat3 TW = mat3(.36, .48, -.80, -.80, .60, 0., .48, .64, .60); float ht(vec3 p){ p = TW * p; return vnoise(p * 3.2) * .66 + vnoise(p * 9. + 3.) * .22 + vnoise(p * vec3(38., 10., 34.)) * .12; }
      void main(){ if (vF.z > uClip) discard; float f = vF.x; vec3 p = vQ * 1.05 + vF.y, V = normalize(-vP), N = normalize(vN); float e = .012, h = ht(p); 
        vec3 g = vec3(ht(p + vec3(e, 0., 0.)), ht(p + vec3(0., e, 0.)), ht(p + vec3(0., 0., e))) - h; g /= e; g = (viewMatrix * vec4(g, 0.)).xyz; 
        N = normalize(N - (g - N * dot(g, N)) * mix(.05, .06, f)); bool cut = !gl_FrontFacing; if (cut) N = normalize(vec3(-.2, .35, 1.) + g * .03);
        vec3 p2 = TW * p; float fib = smoothstep(.70, .80, vnoise(p2 * vec3(30., 4., 11.))) + smoothstep(.72, .82, vnoise(p2.zxy * vec3(30., 5., 10.) + 9.));
        vec3 wet = vec3(.150, .058, .022), dry = vec3(.330, .150, .062), base = mix(wet, dry, f) * (.86 + .30 * h); base = mix(base, vec3(.56, .37, .17), fib * mix(.06, .22, f)); { vec3 e0 = abs(normalize(vE)); base *= 1. + .75 * f * smoothstep(.02, .30, 1. - max(e0.x, max(e0.y, e0.z))); } if (cut) base = mix(vec3(.13, .055, .024), vec3(.21, .10, .045), h);
        if (cut) V = N; float nk = dot(N, normalize(KEY)), d = max(nk * .8 + .2, 0.), fr = 1. - max(dot(N, V), 0.), inn = 1. - uHero * step(-.2, vF.z);
        vec3 en = abs(normalize(vE)); float edge = smoothstep(.02, .30, 1. - max(en.x, max(en.y, en.z))) * f; float cav = mix(.80, 1., smoothstep(.2, .6, h));
        vec3 c = base * (vec3(1.75, 1.62, 1.45) * d * d * cav + vec3(.22, .13, .19)) + base * vec3(1., .42, .62) * pow(max(dot(N, normalize(RIM)) * .6 + .4, 0.), 2.) * 1.25 + vec3(.42, .20, .30) * pow(fr, 3.) * (.22 + .5 * pow(max(dot(N, normalize(RIM)), 0.), 1.));
        vec3 R = reflect(-V, N); float gls = pow(max(dot(N, normalize(normalize(KEY) + V)), 0.), mix(42., 11., f));
        c += vec3(1., .90, .78) * gls * (mix(.36, .10, f) + .22 * edge) * cav + studio(R) * mix(.10 + .5 * pow(fr, 3.), .012, f);
        gl_FragColor = vec4(air(c, -vP.z), 1.); }`, { un: { uClip: { value: 99 }, uHero: { value: 0 } }, p: { side: THREE.DoubleSide } }), NL);
  lumps.frustumCulled = false; lumps.renderOrder = 1; scene.add(lumps); const LU = lumps.material.uniforms;

  // ---------- drive ----------
  const train = t => -1.8 + 1.15 * (t - 9.6) - 1.09 * (ism(t, 8.9, 9.9) - ism(9.6, 8.9, 9.9)) + 0.38 * ism(t, 12.7, 13.4);
  const OPEN = 9.36; // the cut has settled at s = 0; lumps ahead of it are gone
  const cam = { tg: v3(), az: 0, el: 0, d: 0, roll: 0 }, up = v3();
  function update(t) {
    const kB = eio(prog(t, 8.15, 9.7)), kC = eio(prog(t, 12.6, 13.85)), kD = esin(prog(t, 14.75, 16.2));
    const tr = train(t), hs = tr + 6.8 * esin(prog(t, 14.8, 16.25)) + 0.12 * Math.max(0, t - 16.25);
    U.uT.value = t; U.uTr.value = tr; U.uCut.value = 15 * (1 - esin(prog(t, 7.75, 9.35))); U.uW.value = 1.02 * esin(prog(t, 12.78, 14.0));
    U.uSt.value = Math.sin((t - 11.72) * TAU * 1.25) * sm(11.65, 11.95, t) * (1 - 0.45 * sm(12.5, 13.1, t)) * (1 - sm(13.0, 13.6, t));
    U.uAmp.value = 1 - 0.55 * sm(11.5, 11.8, t) * (1 - sm(12.6, 13.3, t)) + 0.45 * sm(13, 13.8, t);
    // zone light: x coral glow, y teal glow, z coral paint, w teal paint
    const ks = cue(t, 'stiff'), kf = cue(t, 'stretchy'), late = sm(12.7, 13.6, t), base = 0.12 + 0.10 * sm(9.2, 10, t), pu = 0.5 + 0.5 * Math.sin((t - 10.6) * TAU * 1.4 - PI / 2);
    U.uZ.value.set(ks * (0.55 + 0.35 * pu) * (1 - 0.72 * kf) + 0.10 * late, kf * (0.75 + 0.25 * U.uSt.value) * (1 - 0.7 * late), lerp(base, 0.88, ks) - 0.25 * kf, lerp(base, 0.9, kf) - 0.18 * late);

    // contents
    LU.uClip.value = t < OPEN ? U.uCut.value : 99; LU.uHero.value = kD;
    const form = cue(t, 'form', esin);
    for (let i = 0; i < NL; i++) {
      const j = i - 4, s = j === 0 ? hs : tr - j * GAP, sa = Math.min(s, 0), p = axis(t < OPEN ? s : sa), q = squeeze(t, s / WAVE) * (1 - sm(-0.5, 1.5, s)), out = j === 0 ? sm(0.4, 3.5, s) : 0;
      if (t >= OPEN) { p.z = s; if (j < 0) p.set(0, 0, -200); }
      Q.setFromUnitVectors(Z, tangent(t < OPEN ? s : sa)); const free = Math.max(0, t - 14.9);
      E.set(0.05 * Math.sin(t * 0.9 + j * 2) + out * 0.30, 0.06 * Math.sin(t * 0.8 + j) + out * (0.30 + 0.42 * free), 0.07 * Math.sin(t * 0.7 + j * 3) + out * 0.10); Q.multiply(Q2.setFromEuler(E));
      M.compose(p, Q, v3(1 - 0.04 * q, 1 + 0.02 * q, 1 + 0.02 * q)); lumps.setMatrixAt(i, M);
      aF.setXYZ(i, clamp(form * 1.35 - 0.11 * Math.max(0, j)), 3.7 + i * 5.3, s);
    }
    lumps.instanceMatrix.needsUpdate = true; aF.needsUpdate = true;

    // camera: glide along the outside, swing round to face the cut, then three-quarter view, then the hero cube
    const gs = -12.5 + 3.6 * (t - 7.2) * 1.0; cam.tg.copy(axis(gs)).lerp(v3(0, 0, 0), kB).lerp(axis(-3.4), kC).lerp(v3(0, 0.26, hs), kD);
    cam.az = lerp(lerp(lerp(-1.05, 0.035 * Math.sin(t * 0.8), kB), 0.86, kC), 0.20, kD); cam.el = lerp(lerp(lerp(0.30, 0.03 * Math.sin(t * 0.6), kB), 0.46, kC), 0.36, kD);
    cam.d = lerp(lerp(lerp(20.0, 18.9 - 0.12 * (t - 11), kB), 23.5 - 0.5 * (t - 14), kC), 20.4, kD); cam.roll = lerp(lerp(0.62, 0, kB), -0.24, kC) * (1 - 0.6 * kD);
    const ce = Math.cos(cam.el); camera.position.set(cam.tg.x + Math.sin(cam.az) * ce * cam.d, cam.tg.y + Math.sin(cam.el) * cam.d, cam.tg.z + Math.cos(cam.az) * ce * cam.d);
    camera.up.copy(up.set(0, 1, 0)); camera.lookAt(cam.tg); camera.rotateZ(cam.roll); camera.updateMatrixWorld();
    U.uFog.value.set(cam.d + lerp(2.5, 1.0, kC), lerp(lerp(0.06, 0.05, kB), 0.052, kC)); for (const e of edges) e.visible = U.uW.value > 0.001;
  }
  return { scene, camera, update };
}
