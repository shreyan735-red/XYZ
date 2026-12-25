// Dunes, ice, coast and the ice-sheet cut: one height-field terrain with two baked surfaces that can turn into each other, sky, sea and blowing grains.
// World: y up, camera looks towards -z. Everything is a pure function of t.
import { THREE, W, H, PI, TAU, clamp, lerp, prog, esin, rng } from './core.js';
export const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const sm = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
const h2 = (x, y) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export function n2(x, y) { const i = Math.floor(x), j = Math.floor(y); let a = x - i, b = y - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); return lerp(lerp(h2(i, j), h2(i + 1, j), a), lerp(h2(i, j + 1), h2(i + 1, j + 1), a), b); }
const fb = (x, y, o = 4) => { let s = 0, a = 0.5; for (let i = 0; i < o; i++) { s += a * n2(x, y); x = x * 2.03 + 17.1; y = y * 2.03 + 9.7; a *= 0.5; } return s; };
const ridge = (x, y, o = 4) => { let s = 0, a = 0.5; for (let i = 0; i < o; i++) { s += a * (1 - Math.abs(2 * n2(x, y) - 1)); x = x * 2.1 + 7.3; y = y * 2.1 + 3.9; a *= 0.48; } return s; };

export const SUN = V3(-0.80, 0.50, -0.12).normalize();
const X0 = -62, X1 = 62, Z0 = -112, Z1 = 12, SP = X1 - X0; // baked square

// ---------- baked height fields: height, slope x, slope z, sunlight ----------
const SZ = 620;
export function bake(fn) {
  const h = new Float32Array(SZ * SZ), d = new Uint16Array(SZ * SZ * 4), st = SP / (SZ - 1), hf = THREE.DataUtils.toHalfFloat;
  for (let j = 0; j < SZ; j++) for (let i = 0; i < SZ; i++) h[j * SZ + i] = fn(X0 + i * st, Z0 + j * st);
  const at = (x, z) => { const u = clamp((x - X0) / st, 0, SZ - 1.001), v = clamp((z - Z0) / st, 0, SZ - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, o = j * SZ + i; return (h[o] * (1 - a) + h[o + 1] * a) * (1 - b) + (h[o + SZ] * (1 - a) + h[o + SZ + 1] * a) * b; };
  for (let j = 0; j < SZ; j++) for (let i = 0; i < SZ; i++) {
    const o = j * SZ + i, y = h[o], x = X0 + i * st, z = Z0 + j * st; let lit = 1;
    for (let k = 1, s = 0.35; k < 26; k++, s *= 1.17) { const c = y + 0.03 + SUN.y * s - at(x + SUN.x * s, z + SUN.z * s); lit = Math.min(lit, 0.5 + c / (0.07 * s + 0.08)); if (lit <= 0) { lit = 0; break; } }
    const gx = (h[j * SZ + Math.min(SZ - 1, i + 1)] - h[j * SZ + Math.max(0, i - 1)]) / (2 * st), gz = (h[Math.min(SZ - 1, j + 1) * SZ + i] - h[Math.max(0, j - 1) * SZ + i]) / (2 * st);
    d[o * 4] = hf(y); d[o * 4 + 1] = hf(gx); d[o * 4 + 2] = hf(gz); d[o * 4 + 3] = hf(clamp(lit));
  }
  const t = new THREE.DataTexture(d, SZ, SZ, THREE.RGBAFormat, THREE.HalfFloatType); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return { tex: t, at };
}

// a dune: a winding sharp crest, a long windward side and a steep slip side
const crest = (d, x, z) => { const cx = d.x + d.a * Math.sin(z * d.f + d.p) + d.a * 0.35 * Math.sin(z * d.f * 2.3 + d.p * 2), e = Math.exp(-(((z - d.z) / d.l) ** 2)), hh = d.h * e * (0.9 + 0.2 * Math.sin(z * 0.35 + d.p)); if (hh < 0.02) return 0; const q = (x - cx) * (d.s || 1); return q < 0 ? hh * Math.pow(Math.max(0, 1 + q / (hh * d.w)), 1.7) : hh * Math.pow(Math.max(0, 1 - q / (hh * 1.75)), 1.15); };
const DUNES = [
  { x: 1.6, z: -13, l: 11, h: 3.3, w: 3.4, a: 2.6, f: 0.22, p: 0.6 }, { x: -9, z: -24, l: 10, h: 4.6, w: 3.0, a: 2.2, f: 0.20, p: 2.2 }, { x: 9.5, z: -34, l: 13, h: 7.0, w: 2.8, a: 3.2, f: 0.15, p: 1.0 },
  { x: -8, z: -50, l: 15, h: 9.0, w: 2.6, a: 3.4, f: 0.13, p: 3.0 }, { x: 12, z: -68, l: 16, h: 11, w: 2.4, a: 4, f: 0.11, p: 0.2 }, { x: -24, z: -74, l: 18, h: 11.5, w: 2.3, a: 4, f: 0.10, p: 1.4 }, { x: 32, z: -82, l: 18, h: 12, w: 2.3, a: 4, f: 0.10, p: 2.4 }, { x: -4, z: -96, l: 16, h: 13, w: 2.4, a: 4, f: 0.1, p: 0 },
  { x: -3.4, z: -1, l: 5, h: 0.9, w: 4.2, a: 1.2, f: 0.4, p: 1.8 }];
const dunes = (x, z) => { let m = 0; for (const d of DUNES) m = Math.max(m, crest(d, x, z)); return m + 0.5 * fb(x * 0.09 + 3, z * 0.09 + 5, 3) - 0.25; };
// Antarctic ice: snowfields, long wind ridges, pressure ice and far sharp mountains
const ice = (x, z) => {
  const far = sm(-24, -62, z), r = ridge(x * 0.045 + 4.2, z * 0.045 + 1.7, 5), mt = far * Math.pow(r, 2.6) * 27 * (0.5 + 0.9 * n2(x * 0.05 + 8, 3.3)), side = sm(5, 17, Math.abs(x - 0.5) - (z + 20) * -0.12) * sm(2, -20, z);
  return mt + side * Math.pow(ridge(x * 0.13 + 1, z * 0.13 + 6, 4), 2.2) * 5.2 + 1.3 * fb(x * 0.08 + 31, z * 0.10 + 2, 3) - 0.6 + 0.16 * Math.pow(1 - Math.abs(2 * n2(x * 0.5 + z * 0.22, z * 0.2 - x * 0.05) - 1), 2);
};
// the same ice, split by deep blue crevasses, for the low flight
const crev = (x, z) => { const c = Math.abs(n2(x * 0.16 + 0.10 * z + 40, z * 0.20 + 11 + 0.5 * n2(x * 0.7, z * 0.7)) - 0.5), k = sm(0.040, 0.008, c) * sm(0.35, 0.6, n2(x * 0.09 + 3, z * 0.09 + 60)); return ice(x, z) + 0.35 * sm(0.13, 0.045, c) * (1 - k) - 1.5 * k; };
const flat = (f, y0, r = 9) => (x, z) => { const d = Math.hypot(x * 0.8, z + 1), k = sm(r * 0.62, r * 1.7, d); return lerp(y0 + 0.10 * (fb(x * 0.4, z * 0.4, 3) - 0.45), f(x, z), k); };
// a bay: the ice shelf we stand on, a cliff line running away on the left, open water on the right
export const shore = z => 30 * sm(-7.2, -2.2, z) - 1.0 - 0.30 * (-z) + 1.3 * Math.sin(z * 0.33 + 1) * sm(-3, -8, z) + 0.7 * Math.sin(z * 0.9) * sm(-4, -9, z);
const coast = (x, z) => {
  const e = shore(z) - x + 0.5 * (n2(x * 1.7, z * 1.7) - 0.5), land = sm(-0.12, 0.22, e), rise = 0.55 + 2.6 * sm(-5, -26, z) + 0.12 * Math.max(0, e) * sm(-6, -20, z), mt = sm(6, 26, e) * sm(-14, -40, z) * Math.pow(ridge(x * 0.05 + 2, z * 0.05 + 8, 5), 2.2) * 19;
  return lerp(-1.6, rise + mt + 0.22 * (fb(x * 0.35 + 5, z * 0.35, 3) - 0.45), land);
};
let maps = null;
export const getMaps = () => maps || (maps = { dune: bake(dunes), ice: bake(ice), duneF: bake(flat(dunes, 0, 7)), iceF: bake(flat((x, z) => { const y = ice(x, z); return y > 1 ? 1 + (y - 1) * 0.60 : y; }, 0, 7)), coast: bake(coast), crev: bake(crev) });

// tiling noise: RG = two fbm channels, BA = gradient of the first
function noiseTexture() {
  const N = 256, d = new Float32Array(N * N * 4), pn = (x, y, per, s) => { const i = Math.floor(x), j = Math.floor(y); let a = x - i, b = y - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); const i0 = i % per + s, i1 = (i + 1) % per + s, j0 = j % per, j1 = (j + 1) % per; return lerp(lerp(h2(i0, j0), h2(i1, j0), a), lerp(h2(i0, j1), h2(i1, j1), a), b); };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) for (let c = 0; c < 2; c++) { let s = 0, a = 0.52, per = 8; for (let o = 0; o < 5; o++) { s += a * pn(x / N * per, y / N * per, per, 1000 * (c * 7 + o + 1)); a *= 0.5; per *= 2; } d[(y * N + x) * 4 + c] = s; }
  const at = (x, y) => d[(((y + N) % N) * N + ((x + N) % N)) * 4];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const o = (y * N + x) * 4; d[o + 2] = (at(x + 1, y) - at(x - 1, y)) * 16; d[o + 3] = (at(x, y + 1) - at(x, y - 1)) * 16; }
  const q = new Uint16Array(d.length); for (let i = 0; i < d.length; i++) q[i] = THREE.DataUtils.toHalfFloat(d[i]);
  const t = new THREE.DataTexture(q, N, N, THREE.RGBAFormat, THREE.HalfFloatType); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}

// uFr: ice lies where x + skew * z + ragged edge < uFr. uSkyI: how icy the sky is; uSplit: hard split of the sky at the screen middle
export const U = { uN: { value: noiseTexture() }, uT: { value: 0 }, uSun: { value: SUN }, uFr: { value: -999 }, uSk: { value: 0.25 }, uRag: { value: 1 }, uSkyI: { value: 0 }, uSplit: { value: 0 }, uRise: { value: 0 }, uCut: { value: 99 }, uBl: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 0, 0)) }, uW: { value: 1.1 }, uDp: { value: 1 } };
export const AIR = /* glsl */`
uniform sampler2D uN; uniform float uT, uFr, uSk, uRag, uSkyI, uSplit, uW, uDp; uniform vec3 uSun;
vec4 nz(vec2 p){ return texture2D(uN, p * .125); }
float icy(vec2 p){ return smoothstep(-uW, uW, uFr - p.x - uSk * p.y - uRag * 5. * (texture2D(uN, p * .02).r - .5) - uRag * 1.6 * (texture2D(uN, p * .11).g - .5)); }
vec3 skyBase(vec3 d, float k){ float e = max(d.y, 0.) * uDp;
  vec3 a = mix(vec3(1.55,.86,.40), vec3(.62,.66,.72), smoothstep(0., .13, e)); a = mix(a, vec3(.085,.27,.66), smoothstep(.06, .30, e)); a = mix(a, vec3(.018,.085,.36), smoothstep(.24, .60, e));
  vec3 b = mix(vec3(.80,1.10,1.30), vec3(.26,.66,1.12), smoothstep(0., .15, e)); b = mix(b, vec3(.030,.22,.74), smoothstep(.09, .32, e)); b = mix(b, vec3(.008,.055,.33), smoothstep(.26, .62, e));
  float s = max(dot(d, normalize(vec3(-.62,.30,-1.))), 0.); vec3 g = mix(vec3(1.3,.70,.25), vec3(.7,.9,1.1), k) * (pow(s, 10.) * .22 + pow(s, 80.) * .5); return mix(a, b, k) + g; }
float skyK(vec3 d){ return mix(uSkyI, smoothstep(.006, -.006, d.x / max(-d.z, .05)), uSplit); }
vec3 fogIt(vec3 c, vec3 wp, float k){ vec3 v = wp - cameraPosition; float l = length(v); float f = 1. - exp(-pow(l * mix(.0105, .0056, k), 1.5)); vec3 h = skyBase(normalize(vec3(v.x, abs(v.y) * .12 + .02 * l, v.z)), k) * mix(vec3(.80,.80,.86), vec3(.80,.9,1.), k); return mix(c, h, f); }
`;

export function makeSky() {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: U, depthWrite: false,
    vertexShader: 'varying vec3 vD; void main(){ vec4 q = inverse(projectionMatrix) * vec4(position.xy, 1., 1.); vD = mat3(inverse(viewMatrix)) * (q.xyz / q.w); gl_Position = vec4(position.xy, 1., 1.); }',
    fragmentShader: AIR + `varying vec3 vD; void main(){ vec3 d = normalize(vD); float k = skyK(d); vec3 c = skyBase(d, k);
      vec2 p = d.xz / (max(d.y, 0.) + .22); vec4 a = nz(p * vec2(.9, 2.2) + vec2(uT * .05, 0.)), b = nz(p * vec2(3.1, 5.) + a.rg * 1.6 + vec2(uT * .09, 0.)); float w = smoothstep(.50, .78, a.r * .65 + b.g * .42) * smoothstep(.015, .10, d.y * uDp) * smoothstep(.30, .12, d.y * uDp); c = mix(c, mix(vec3(1.35,1.02,.78), vec3(1.0,1.2,1.34), k), w * .42);
      gl_FragColor = vec4(c, 1.); }` }));
  m.frustumCulled = false; m.renderOrder = 5; return m;
}

export function makeTerrain(a, b, { cols = 180, rows = 270 } = {}) { // surface a turns into b behind the front
  const pos = [], ha = [], hb = [], idx = [];
  for (let j = 0; j <= rows; j++) { const z = 10 - 121 * Math.pow(j / rows, 2.0), w = Math.min(60, 7.5 + 0.44 * (10 - z)); for (let i = 0; i <= cols; i++) { const x = (i / cols * 2 - 1) * w; pos.push(x, 0, z); ha.push(a.at(x, z)); hb.push(b.at(x, z)); } }
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const o = j * (cols + 1) + i, p = o + cols + 1; idx.push(o, o + 1, p, o + 1, p + 1, p); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('ha', new THREE.Float32BufferAttribute(ha, 1)); g.setAttribute('hb', new THREE.Float32BufferAttribute(hb, 1)); g.setIndex(idx);
  const un = { ...U, mA: { value: a.tex }, mB: { value: b.tex } };
  const mat = new THREE.ShaderMaterial({ uniforms: un, side: THREE.DoubleSide,
    vertexShader: AIR + 'attribute float ha, hb; varying vec3 vW; varying float vK; void main(){ vec3 p = position; vK = icy(p.xz); p.y = mix(ha, hb, vK); vW = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }',
    fragmentShader: AIR + /* glsl */`uniform sampler2D mA, mB; uniform float uCut; uniform vec4 uBl[8]; varying vec3 vW; varying float vK;
      void main(){ if (vW.z > uCut) discard; vec2 q = (vW.xz - vec2(${X0}., ${Z0}.)) / ${SP}.; float k = vK, dist = length(vW - cameraPosition); vec3 V = (cameraPosition - vW) / dist; vec3 c = vec3(0.);
        float bs = 1.; for (int i = 0; i < 8; i++) { vec4 b = uBl[i]; if (b.w > 0.) { vec2 r = vW.xz - b.xy, s = -normalize(uSun.xz); float al = dot(r, s), ac = dot(r, vec2(-s.y, s.x)); float ln = b.w; al -= clamp(al, 0., ln); bs *= 1. - .78 * smoothstep(b.z * 1.15, b.z * .55, length(vec2(al, ac)) ); } }
        if (k < .999) { vec4 m = texture2D(mA, q); vec4 a = nz(vW.xz * .9), f = nz(vW.xz * 9.); float nr = smoothstep(26., 4., dist);
          float ph = (vW.x * 1.0 + vW.z * .35) * 15. + a.r * 26. + m.y * 14.; vec2 rp = normalize(vec2(1., .35)) * cos(ph) * .22 * smoothstep(15., 2., dist) * smoothstep(.75, .3, abs(m.y)) + a.ba * .06 + f.ba * .05 * nr;
          vec3 n = normalize(vec3(-m.y - rp.x, 1., -m.z - rp.y)); float nl = max(dot(n, uSun), 0.) * m.a * bs;
          vec3 al = mix(vec3(.74,.27,.045), vec3(.93,.45,.105), clamp(a.g * 1.3 - .1 + .25 * sin(ph) * nr * .5, 0., 1.)); al *= .88 + .3 * f.r;
          vec3 l = vec3(2.45,1.85,1.25) * nl + vec3(.30,.33,.52) * (.55 + .45 * n.y) * mix(.45, 1., bs) + vec3(.60,.22,.06) * max(-dot(n.xz, uSun.xz), 0.) * .5; vec3 h = normalize(uSun + V); l += vec3(1.4,.9,.4) * pow(max(dot(n, h), 0.), 18.) * m.a * .35 * bs;
          c = al * l; }
        if (k > .001) { vec4 m = texture2D(mB, q); vec4 a = nz(vW.xz * vec2(.5, 1.3)), f = nz(vW.xz * 6.); float nr = smoothstep(30., 4., dist), st = length(m.yz);
          vec2 rp = a.ba * .10 + f.ba * .055 * nr; vec3 n = normalize(vec3(-m.y - rp.x, 1., -m.z - rp.y)); float nl = max(dot(n, uSun), 0.) * m.a * bs;
          float blue = smoothstep(.55, 1.5, st + .5 * (a.r - .5)); float lay = smoothstep(.3, .7, nz(vec2(vW.x + vW.z, vW.y * 2.6) * .7).r); vec3 al = mix(vec3(.80,.90,.98), mix(vec3(.09,.42,.78), vec3(.42,.78,.96), lay), blue * .75);
          vec3 l = vec3(2.45,2.32,2.15) * nl + vec3(.05,.19,.56) * (.6 + .4 * n.y) * mix(.6, 1., bs); c = mix(c, vec3(0.), 0.); vec3 ic = al * l + vec3(.02,.16,.30) * blue * (.5 + .5 * m.a);
          vec3 h = normalize(uSun + V); float sp = pow(max(dot(n, h), 0.), 60.); ic += vec3(1.1,1.15,1.2) * sp * .5 * m.a * mix(.4, 1., blue); float gl = nz(vW.xz * 61.).r * nz(vW.zx * 47. + uT * .02).g; ic += vec3(1.6,1.8,2.) * smoothstep(.40, .46, gl) * nr * m.a * bs * .8;
          c = mix(c, ic, k); }
        float ed = k * (1. - k) * 4.; c += vec3(.25,.75,1.3) * pow(ed, 2.) * .7;
        gl_FragColor = vec4(fogIt(c, vW, mix(skyK((vW - cameraPosition) / dist), k, .35)), 1.); }` });
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; return m;
}

// ---------- grains: streaks of sand or snow carried by the wind, looping boxes of particles ----------
export function makeGrains({ count = 700, box = [16, 7, 16], center = [0, 2.5, -5], seed = 3, size = 0.02, stretch = 0.35, color = [1.6, 0.95, 0.42], key = 'g' }) {
  const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1), r = rng(seed); g.index = q.index; g.setAttribute('position', q.attributes.position); g.instanceCount = count;
  const a = new Float32Array(count * 4); for (let i = 0; i < a.length; i++) a[i] = r(); g.setAttribute('aR', new THREE.InstancedBufferAttribute(a, 4));
  const un = { uP: { value: 0 }, uVel: { value: V3(6, 0.4, 0) }, uA: { value: 1 }, uBox: { value: V3(...box) }, uC: { value: V3(...center) }, uS: { value: new THREE.Vector2(size, stretch) }, uCol: { value: V3(...color) }, uLow: { value: 0 } };
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: un, transparent: true, depthWrite: false,
    vertexShader: `attribute vec4 aR; uniform float uP, uA, uLow; uniform vec3 uVel, uBox, uC; uniform vec2 uS; varying vec2 vQ; varying float vA;
      void main(){ vec3 p = fract(aR.xyz + uVel * uP * (.6 + .8 * aR.w) / uBox); vec3 e = smoothstep(0., .12, p) * smoothstep(1., .88, p); p = (p - .5) * uBox; p.y = mix(p.y, -uBox.y * .5 + pow(p.y / uBox.y + .5, 2.6) * uBox.y, uLow); p += uC; p.y += .18 * sin(uP * 5. + aR.w * 40.);
        vec4 v = viewMatrix * vec4(p, 1.); vec3 d = mat3(viewMatrix) * uVel; vec2 D = normalize(d.xy + vec2(1e-4)); vec2 o = D * position.x * (uS.x + uS.y * length(d.xy) * .1) + vec2(-D.y, D.x) * position.y * uS.x; v.xy += o * (.5 + aR.w); vQ = position.xy * 2.; vA = uA * e.x * e.y * e.z * smoothstep(.6, 2., -v.z); gl_Position = projectionMatrix * v; }`,
    fragmentShader: 'uniform vec3 uCol; varying vec2 vQ; varying float vA; void main(){ float a = smoothstep(1., .1, length(vQ)) * vA; if (a < .01) discard; gl_FragColor = vec4(uCol, a); }' }));
  m.frustumCulled = false; m.userData.u = un; return m;
}
// billowing clouds that ride along the front
export function makePuffs(n = 12, seed = 5) {
  const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1), r = rng(seed); g.index = q.index; g.setAttribute('position', q.attributes.position); g.instanceCount = n;
  const a = new Float32Array(n * 4); for (let i = 0; i < n; i++) { a[i * 4] = -1.5 + 3 * r(); a[i * 4 + 1] = 0.2 + 1.6 * r(); a[i * 4 + 2] = -21 + (i / (n - 1)) * 22; a[i * 4 + 3] = r(); } g.setAttribute('aR', new THREE.InstancedBufferAttribute(a, 4));
  const un = { ...U, uA: { value: 0 }, uWarm: { value: 1 } };
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: un, transparent: true, depthWrite: false, depthTest: false,
    vertexShader: 'attribute vec4 aR; uniform float uFr, uSk; varying vec2 vQ; varying float vR; void main(){ vec3 p = vec3(uFr - uSk * aR.z + 1.2 + aR.x, aR.y, aR.z); vec4 v = viewMatrix * vec4(p, 1.); float s = 5.2 + 2.4 * aR.w - aR.z * .10; v.xy += position.xy * vec2(s * 1.15, s); vQ = position.xy * 2.; vR = aR.w; gl_Position = projectionMatrix * v; }',
    fragmentShader: AIR + 'uniform float uA, uWarm; varying vec2 vQ; varying float vR; void main(){ vec2 p = vQ * 1.6 + vR * 7.; vec4 a = nz(p * 1.2 - vec2(uT * 2.2, 0.)), b = nz(p * 3.4 + a.rg * 1.5 - vec2(uT * 4., uT)); float n = a.r * .6 + b.g * .5, l = smoothstep(1., .15, length(vQ)); float d = smoothstep(.34, .72, n * (.45 + .75 * l)) * l * uA; if (d < .01) discard; vec3 c = mix(mix(vec3(.30,.55,.85), vec3(1.15,1.3,1.4), n), mix(vec3(.62,.27,.08), vec3(1.65,1.0,.48), smoothstep(.3, .75, n + vQ.y * .12 - vQ.x * .1)), uWarm); gl_FragColor = vec4(c, d * .92); }' }));
  m.frustumCulled = false; m.userData.u = un; return m;
}

// ---------- sea with drifting icebergs ----------
export function makeSea() {
  const g = new THREE.PlaneGeometry(260, 230, 1, 1).rotateX(-PI / 2); g.translate(40, 0, -100);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: U, vertexShader: 'varying vec3 vW; void main(){ vW = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.); }',
    fragmentShader: AIR + `varying vec3 vW; void main(){ vec3 v = cameraPosition - vW; float l = length(v); vec3 V = v / l; vec2 p = vW.xz; float fd = 1. / (1. + l * .05); vec4 a = nz(p * .9 + vec2(uT * .5, uT * .22)), b = nz(p.yx * 2.6 - vec2(uT * .55, uT * .35)); vec3 n = normalize(vec3((a.b + b.b) * .10 * fd, 1., (a.a + b.a) * .10 * fd));
      float fr = .04 + .96 * pow(1. - max(dot(n, V), 0.), 5.); vec3 R = reflect(-V, n); R.y = abs(R.y); vec3 deep = mix(vec3(.004,.10,.24), vec3(.01,.30,.44), smoothstep(.35, .75, a.r)); vec3 c = mix(deep, skyBase(R, 1.), fr * .75); c += vec3(1.6,1.7,1.7) * smoothstep(.60, .72, a.r * b.r * 1.9) * .35 * fd * 2.; gl_FragColor = vec4(fogIt(c, vW, 1.), 1.); }` }));
  return m;
}
export function makeBergs(list, seed = 4) {
  const G = new THREE.Group();
  list.forEach(([x, z, s, h], i) => {
    const N = 40, pos = [], idx = [], R = (a, y) => s * (0.72 + 0.38 * n2(Math.cos(a) * 1.4 + 5 + i * 9, Math.sin(a) * 1.4 + 5) + 0.12 * (n2(a * 5 + i, y * 2) - 0.5)) * (1 - 0.16 * Math.max(0, y) / h);
    const rows = 12; for (let j = 0; j <= rows; j++) for (let k = 0; k <= N; k++) { const a = k / N * TAU, y = -0.6 + (h + 0.6) * j / rows, r = R(k === N ? 0 : a, y), tl = 0.16 * Math.cos(a - 0.7) * s * (j / rows); pos.push(Math.cos(a) * r, y + tl, Math.sin(a) * r); }
    for (let j = 0; j < rows; j++) for (let k = 0; k < N; k++) { const o = j * (N + 1) + k, p = o + N + 1; idx.push(o, p, o + 1, o + 1, p, p + 1); }
    const base = rows * (N + 1), rings = 6; let prev = base; // top, gently domed and rough
    for (let q = 1; q <= rings; q++) { const st = pos.length / 3; for (let k = 0; k <= N; k++) { const f = 1 - q / rings, o = (base + k) * 3, X = pos[o] * f, Z = pos[o + 2] * f; pos.push(X, lerp(h, pos[o + 1], f) + 0.22 * h * (n2(X * 2 / s + 3 + i, Z * 2 / s + 3) - 0.4) * Math.min(1, q / 1.5), Z); } for (let k = 0; k < N; k++) idx.push(prev + k, st + k, prev + k + 1, prev + k + 1, st + k, st + k + 1); prev = st; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, iceMat()); m.position.set(x, 0, z); m.userData.p = i * 1.7; G.add(m);
  });
  G.userData.update = t => G.children.forEach(m => { m.position.y = 0.04 * Math.sin(t * 1.1 + m.userData.p); m.rotation.z = 0.012 * Math.sin(t * 0.8 + m.userData.p); });
  return G;
}
let _im; export function iceMat() {
  return _im || (_im = new THREE.ShaderMaterial({ uniforms: U, side: THREE.DoubleSide, vertexShader: 'varying vec3 vW, vN2, vL; void main(){ vL = position; vN2 = mat3(modelMatrix) * normal; vW = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.); }',
    fragmentShader: AIR + `varying vec3 vW, vN2, vL; void main(){ vec3 n = normalize(vN2), V = normalize(cameraPosition - vW); if (dot(n, V) < 0.) n = -n; vec4 a = nz(vec2(vL.x + vL.z, vL.y * 2.) * 1.1), b = nz(vL.xz * 2.); n = normalize(n + vec3(a.b, b.b, a.a) * .12); float top = smoothstep(.45, .8, n.y), nl = max(dot(n, uSun), 0.);
      vec3 al = mix(mix(vec3(.16,.55,.84), vec3(.55,.86,.98), .5 + .5 * sin(vL.y * 7. + a.r * 8.)), vec3(.86,.94,1.), top); vec3 c = al * (vec3(1.6,1.5,1.35) * nl + vec3(.22,.46,.88) * (.65 + .35 * n.y)); c += vec3(.0,.20,.30) * (1. - top) * (.4 + .6 * smoothstep(1.2, 0., vW.y)); c += vec3(1.) * pow(max(dot(n, normalize(uSun + V)), 0.), 40.) * .5; c = mix(c, vec3(.05,.42,.52), smoothstep(.16, .0, vW.y) * .7); gl_FragColor = vec4(fogIt(c, vW, 1.), 1.); }` }));
}

// ---------- the cut through the ice sheet ----------
export function makeCut(at, zc, depth = 13) {
  const N = 220, w = 16, pos = [], idx = [], top = [];
  for (let i = 0; i <= N; i++) { const x = (i / N * 2 - 1) * w, y = at(x, zc); pos.push(x, y, zc, x, -depth - 45, zc); top.push(y, y); if (i < N) { const o = i * 2; idx.push(o, o + 1, o + 2, o + 2, o + 1, o + 3); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('top', new THREE.Float32BufferAttribute(top, 1)); g.setIndex(idx);
  const un = { ...U, uD: { value: depth }, uLit: { value: 0 } };
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: un, side: THREE.DoubleSide, vertexShader: 'attribute float top; varying float vTop; varying vec3 vW; void main(){ vTop = top; vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }',
    fragmentShader: AIR + `uniform float uD, uLit; varying float vTop; varying vec3 vW; void main(){ vec2 p = vW.xy; float d = vTop - p.y; vec4 a = nz(p * vec2(.22, .5)), b = nz(p * vec2(.9, 2.2) + 3.), f = nz(p * 7.);
      float bed = -uD + .75 * sin(p.x * .42 + .6) + .45 * sin(p.x * .93 + 2.) + .7 * (nz(vec2(p.x * .8, 9.)).r - .5), k = clamp((vTop - p.y) / (vTop - bed), 0., 1.);
      vec3 c = mix(vec3(1.15,1.28,1.36), vec3(.36,.88,1.22), smoothstep(.0, .22, k)); c = mix(c, vec3(.06,.42,.98), smoothstep(.16, .60, k)); c = mix(c, vec3(.018,.15,.60), smoothstep(.5, 1., k));
      float w = p.y * mix(1., .75, k) + (a.r - .5) * 1.1 - (bed + uD) * k * .8; float l1 = smoothstep(.62, .98, .5 + .5 * sin(w * 7.)), l2 = smoothstep(.80, 1., .5 + .5 * sin(w * 17.3 + 1.)); c *= 1. + .34 * l1 * (.4 + k) - .16 * l2; c = mix(c, vec3(.55,.75,.86) * .6, smoothstep(.985, 1., sin(w * 2.3 + .7)) * .55 * smoothstep(.1, .3, k));
      float sh = pow(clamp(nz(vec2(p.x * .55 + p.y * .28, uT * .25 + 1.)).r * 1.6 - .35, 0., 1.), 2.); c += vec3(.25,.75,1.1) * sh * exp(-d * .22) * .9; c *= .88 + .26 * b.r + .12 * (f.g - .5);
      float bub = smoothstep(.70, .76, f.r) * smoothstep(.9, .1, k); c += vec3(.5,.8,1.) * bub * .5; c += vec3(.9,1.1,1.2) * smoothstep(.10, .0, d); c *= 1. + uLit * .35 * smoothstep(.25, .0, abs(k - uLit * 1.1 + .05));
      vec4 r = nz(p * vec2(.8, 1.6)), s = nz(p * 4.); vec3 rock = mix(vec3(.13,.075,.055), vec3(.42,.27,.19), clamp(r.r * .9 + s.g * .6 - .3, 0., 1.)) * (.75 + .5 * smoothstep(.45, .6, .5 + .5 * sin(p.y * 5. + r.g * 9. + p.x * .7))); rock += vec3(.02,.10,.16) * exp(-(bed - p.y) * 1.6);
      c = mix(c, rock, smoothstep(.05, -.05, p.y - bed)); gl_FragColor = vec4(c, 1.); }` }));
  m.frustumCulled = false; m.userData.u = un; return m;
}
export const camera = (fov = 46) => new THREE.PerspectiveCamera(fov, W / H, 0.1, 400);
