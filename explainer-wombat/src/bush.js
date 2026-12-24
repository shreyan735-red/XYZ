// The wombat's forest at blue hour: hook boulder, burrow, scent rocks and a tiny awards stage.
// World: 1 unit = 1 wombat unit (about 33 cm), y up, the camera looks towards -z. Everything is a pure function of t.
import { THREE, TL, W, H, PI, TAU, NOISE, clamp, lerp, prog, eio, esin, rng } from './core.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), rad = d => d * PI / 180;
const smooth = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
const h2 = (x, y) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function n2(x, y) { const i = Math.floor(x), j = Math.floor(y); let a = x - i, b = y - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); return lerp(lerp(h2(i, j), h2(i + 1, j), a), lerp(h2(i, j + 1), h2(i + 1, j + 1), a), b); }
const fb2 = (x, y) => 0.55 * n2(x, y) + 0.28 * n2(x * 2.1 + 7, y * 2.1 + 3) + 0.17 * n2(x * 4.3 + 1, y * 4.3 + 9);

// tiling noise: RG = two fbm channels, BA = gradient of the first
function noiseTexture() {
  const N = 256, d = new Float32Array(N * N * 4), pn = (x, y, per, s) => { const i = Math.floor(x), j = Math.floor(y); let a = x - i, b = y - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); const i0 = i % per + s, i1 = (i + 1) % per + s, j0 = j % per, j1 = (j + 1) % per; return lerp(lerp(h2(i0, j0), h2(i1, j0), a), lerp(h2(i0, j1), h2(i1, j1), a), b); };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) for (let c = 0; c < 2; c++) { let s = 0, a = 0.52, per = 8; for (let o = 0; o < 5; o++) { s += a * pn(x / N * per, y / N * per, per, 1000 * (c * 7 + o + 1)); a *= 0.5; per *= 2; } d[(y * N + x) * 4 + c] = s; }
  const at = (x, y) => d[(((y + N) % N) * N + ((x + N) % N)) * 4];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const o = (y * N + x) * 4; d[o + 2] = (at(x + 1, y) - at(x - 1, y)) * 16; d[o + 3] = (at(x, y + 1) - at(x, y - 1)) * 16; }
  const q = new Uint16Array(d.length); for (let i = 0; i < d.length; i++) q[i] = THREE.DataUtils.toHalfFloat(d[i]);
  const t = new THREE.DataTexture(q, N, N, THREE.RGBAFormat, THREE.HalfFloatType); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}

// ---------- shared light and air ----------
const U = { uN: { value: null }, uT: { value: 0 }, uGlow: { value: V3(-0.25, 0.1, -1).normalize() }, uWarm: { value: 0 }, uPool: { value: new THREE.Vector4(0, 0, 0, 4) }, uDim: { value: 0.4 }, uFog: { value: 0.03 }, uBur: { value: 0 } };
const AIR = /* glsl */`
uniform sampler2D uN; uniform float uT, uWarm, uDim, uFog, uBur; uniform vec3 uGlow; uniform vec4 uPool;
vec4 nz(vec2 p){ return texture2D(uN, p * .125); }
vec3 skyCol(vec3 d){ float e = max(d.y, 0.);
  vec3 c = mix(vec3(.115,.215,.300), vec3(.050,.105,.205), smoothstep(0., .14, e)); c = mix(c, vec3(.014,.030,.085), smoothstep(.10, .42, e));
  float a = max(dot(d, uGlow), 0.); c += mix(vec3(.16,.27,.32), vec3(.34,.20,.10), uWarm) * (pow(a, 14.) * .50 + pow(a, 70.) * .45); return c * mix(.55, .80, a * a * a); }
vec3 airCol(vec3 d){ return skyCol(normalize(vec3(d.x, abs(d.y) * .3 + .02, d.z))); }
vec3 misty(vec3 c, vec3 wp){ vec3 v = wp - cameraPosition; float l = length(v), q = length((wp - uPool.xyz) * vec3(1., .45, 1.)) / uPool.w;
  c *= mix(uDim, 1., smoothstep(1.5, .55, q)); float f = 1. - exp(-pow(max(l - 11., 0.) * uFog * (.65 + .8 * exp(-max(wp.y, 0.) * .45)), 1.25)); return mix(c, airCol(v / l) * .82, f); }
`;
function air(mat, { key, head = '', color = '', normal = '', post = '', vert = '' }) {
  mat.customProgramCacheKey = () => 'bush|' + key;
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = 'varying vec3 vWP, vLP, vWN; varying vec2 vQ; varying float vS; attribute vec2 aQ; uniform float uT;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vQ = aQ; vLP = position; vS = 0.; vWN = normal; vec3 iP = vec3(0.);
      #ifdef USE_INSTANCING
        iP = instanceMatrix[3].xyz; vS = fract(sin(dot(iP.xz, vec2(12.99, 78.23))) * 437.5); vWN = mat3(instanceMatrix) * vWN;
      #endif
      vWN = normalize(mat3(modelMatrix) * vWN);
      ${vert}`).replace('#include <project_vertex>', `#include <project_vertex>
      vec4 wq = vec4(transformed, 1.);
      #ifdef USE_INSTANCING
        wq = instanceMatrix * wq;
      #endif
      vWP = (modelMatrix * wq).xyz;`);
    s.fragmentShader = 'varying vec3 vWP, vLP, vWN; varying vec2 vQ; varying float vS;\n' + AIR + head + '\n' + s.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + color).replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + normal)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>\nfloat vHaze = 1.; ${post}\ngl_FragColor.rgb = mix(gl_FragColor.rgb, misty(gl_FragColor.rgb, vWP), vHaze);`);
  };
  return mat;
}
const BUMP = 'normal = normalize(normal - (viewMatrix * vec4(gB, 0.)).xyz);';
const MOSS = 'vec3 mossCol(float a, float b){ return mix(vec3(.016,.040,.010), vec3(.112,.175,.048), clamp(a * 1.9 - .5 + .5 * (b - .5), 0., 1.)); }\n';
const BUR = { x: -0.95, z: -1.9, w: 1.12, h: 1.75 };

function materials() {
  const L = o => new THREE.MeshLambertMaterial({ color: 0xffffff, ...o }), P = o => new THREE.MeshPhongMaterial({ color: 0xffffff, specular: 0x141414, shininess: 14, ...o });
  const EARTH = /* glsl */`vec3 gB; vec3 earth(vec3 wp, vec3 n){ vec2 p = wp.xz + n.xz * wp.y * 1.2; vec4 a = nz(p * 1.1), b = nz(p.yx * 5.3), c = nz(p * 17.); float f = .5 * b.r + .5 * c.g, st = smoothstep(.75, .45, n.y);
      vec3 e = mix(vec3(.036,.023,.015), vec3(.135,.085,.050), smoothstep(.3, .75, f + .3 * (a.g - .5))); e = mix(e, vec3(.17,.09,.045) * (.5 + f), smoothstep(.55, .72, c.r) * .6);
      float m = smoothstep(.47, .60, a.r + .28 * (f - .5)) * (1. - st * .8); gB = vec3(b.b, 0., b.a) * .20 + vec3(c.b, 0., c.a) * .10; return mix(e, mossCol(f, a.g) * .75, m); }\n`;
  const arch = s => s.replaceAll('BX', BUR.x.toFixed(2)).replaceAll('BW', BUR.w.toFixed(2)).replaceAll('BH', BUR.h.toFixed(2));
  const ground = air(L(), { key: 'ground', head: MOSS + EARTH, color: 'diffuseColor.rgb = earth(vWP, vWN);', normal: BUMP, post: arch('float hb = uBur * smoothstep(1.02, .94, abs(vWP.x - BX) / BW) * smoothstep(-1.45, -2.6, vWP.z); gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(.012,.007,.005), hb); vHaze = 1. - hb;') });
  const bank = air(L({ side: THREE.DoubleSide }), { key: 'bank', head: MOSS + EARTH, color: arch('float ar = length((vWP.xy - vec2(BX, 0.)) / vec2(BW, BH)); if (vQ.x > .5 && ar + .06 * (nz(vWP.xy * 3.).r - .5) < 1.) discard; diffuseColor.rgb = earth(vWP, normalize(vWN)); diffuseColor.rgb *= mix(.45, 1., smoothstep(.98, 1.35, ar));'), normal: BUMP });
  const tunnel = air(L({ side: THREE.DoubleSide }), { key: 'tunnel', head: 'vec3 gB;', color: 'vec4 a = nz(vec2(vQ.x * 5., vQ.y * 2.)); gB = vec3(a.b, a.a, 0.) * .2; diffuseColor.rgb = vec3(.16,.095,.055) * (.3 + a.r) * exp(-vQ.y * 1.1);', normal: BUMP, post: 'gl_FragColor.rgb += diffuseColor.rgb * vec3(.35,.28,.24) + vec3(.012,.007,.005); vHaze = 0.;' });
  const rock = air(P(), { key: 'rock', head: MOSS + 'float gM; vec3 gB;', color: /* glsl */`
      vec3 wn = normalize(vWN), w = pow(abs(wn), vec3(4.)); w /= w.x + w.y + w.z; vec3 q = vWP * 1.6 + 3.; vec4 a = nz(q.zy) * w.x + nz(q.xz) * w.y + nz(q.xy) * w.z; q = vWP * 8.; vec4 x = nz(q.zy), y = nz(q.xz), z = nz(q.xy), b = x * w.x + y * w.y + z * w.z;
      q = vWP * 26.; vec4 s = nz(q.zy) * w.x + nz(q.xz) * w.y + nz(q.xy) * w.z; float f = .5 * b.r + .5 * s.g; vec3 g = mix(vec3(.060,.064,.075), vec3(.255,.245,.240), smoothstep(.28, .72, .5 * a.r + .5 * b.g)) * (.45 + 1.1 * f); g = mix(g, vec3(.33,.30,.27), smoothstep(.62, .72, s.r) * .5); g *= mix(1., .45, smoothstep(.60, .70, s.g) * .8);
      g = mix(g, vec3(.29,.33,.25), smoothstep(.57, .62, a.g + .12 * (b.r - .5)) * .5);
      gM = smoothstep(.45, .62, a.r + .42 * (f - .5) + .40 * (wn.y - .62)) * smoothstep(.1, .6, wn.y); diffuseColor.rgb = mix(g, mossCol(f, a.g), gM) * mix(.45, 1., smoothstep(0., .35, vWP.y + .2));
      gB = (vec3(0., x.a, x.b) * w.x + vec3(y.b, 0., y.a) * w.y + vec3(z.b, z.a, 0.) * w.z) * mix(.22, .34, gM) + vec3(s.b, 0., s.a) * .12 * mix(.5, 1.6, gM);`, normal: BUMP });
  const bark = air(L({ side: THREE.DoubleSide }), { key: 'bark', head: 'vec3 gB;', color: /* glsl */`
      vec2 p = vec2(vQ.x, vQ.y * .30) + vS * 17.; vec4 a = nz(p * vec2(2.2, .8)), b = nz(p * vec2(9., 2.2)), c = nz(p * vec2(26., 7.));
      vec3 pale = mix(vec3(.40,.36,.31), vec3(.64,.60,.53), smoothstep(.3, .7, b.r)); pale = mix(pale, vec3(.30,.34,.33), smoothstep(.45, .62, a.g) * .75); pale = mix(pale, vec3(.42,.22,.11), smoothstep(.57, .61, a.r + .10 * (b.g - .5)) * .85);
      float sh = smoothstep(.0, .22, a.r * 1.3 + .4 * b.r - .30 - vQ.y * .30); vec3 rough = mix(vec3(.050,.034,.025), vec3(.21,.135,.085), smoothstep(.35, .7, .6 * b.r + .4 * c.g));
      diffuseColor.rgb = mix(pale * (1.3 + .5 * c.r), rough, sh); vec3 t = normalize(vec3(vWN.z, 0., -vWN.x) + 1e-4); gB = (t * b.b + vec3(0., b.a * .3, 0.)) * mix(.10, .38, sh) + t * c.b * .12;`, normal: BUMP });
  const logm = air(L({ side: THREE.DoubleSide }), { key: 'log', head: MOSS + 'vec3 gB;', color: /* glsl */`
      if (vQ.y < -50.) { vec2 e = vec2(vQ.x, vQ.y + 99.); float r = length(e); vec4 a = nz(e * 3. + 5.), c = nz(vec2(atan(e.y, e.x) * 9., r * 2.)); float g = .5 + .5 * sin((r + .05 * (a.r - .5)) * 75.); vec3 w = mix(vec3(.30,.175,.085), vec3(.52,.34,.18), g * .6 + .4 * a.g); w *= mix(1., .45, smoothstep(.66, .72, c.r)); diffuseColor.rgb = w * smoothstep(-.5, 1., vHol); gB = vec3(a.b, 0., a.a) * .06; }
      else { vec4 a = nz(vQ * vec2(1.6, .7) + vS * 9.), b = nz(vec2(vQ.x * 8., vQ.y * 1.8)), c = nz(vQ * 17.); vec3 g = mix(vec3(.030,.020,.014), vec3(.20,.125,.078), smoothstep(.32, .70, .65 * b.r + .35 * c.g)); float m = smoothstep(.45, .62, a.r + .4 * (c.r - .5) + .3 * (vWN.y - .4)); diffuseColor.rgb = mix(g, mossCol(c.r, a.g), m); gB = cross(normalize(vWN), vec3(b.b * .3, c.a * .2, b.b * .3)); }`.replace('smoothstep(-.5, 1., vHol)', '1.'), normal: BUMP });
  const plant = air(L({ side: THREE.DoubleSide, vertexColors: true }), { key: 'plant', vert: 'float h = max(position.y, 0.); transformed += vec3(sin(uT * 1.3 + iP.x * .9 + iP.z * .6), 0., .5 * sin(uT * 1.7 + iP.z)) * h * h * .045;', color: 'diffuseColor.rgb *= .75 + .5 * vS;', post: 'gl_FragColor.rgb += diffuseColor.rgb * mix(vec3(.10,.19,.26), vec3(.34,.20,.10), uWarm * .6) * vQ.x;', normal: 'normal = normalize(mix(normal, (viewMatrix * vec4(0., 1., 0., 0.)).xyz, .55));' });
  const leaf = air(L({ side: THREE.DoubleSide, vertexColors: true }), { key: 'leaf', vert: 'transformed.x += .05 * sin(uT * 1.2 + iP.x * 3. + position.y * 2.) * -min(position.y, 0.);', color: 'diffuseColor.rgb *= .6 + .8 * vS;' });
  const poo = air(L(), { key: 'poo', head: 'vec3 gB;', color: /* glsl */`
      vec3 w = pow(abs(normalize(vLP)), vec3(3.)); w /= w.x + w.y + w.z; vec3 q = vLP * 6. + vQ.x * 11.; vec4 a = nz(q.zy) * w.x + nz(q.xz) * w.y + nz(q.xy) * w.z; q *= 4.1; vec4 x = nz(q.zy), y = nz(q.xz), z = nz(q.xy), b = x * w.x + y * w.y + z * w.z;
      diffuseColor.rgb = mix(vec3(.115,.060,.028), vec3(.31,.180,.088), smoothstep(.28, .72, .55 * a.r + .45 * b.g)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.46,.33,.16), smoothstep(.62, .70, b.r) * .55); diffuseColor.rgb *= mix(.55, 1., smoothstep(.30, .46, b.r));
      gB = (vec3(0., x.a, x.b) * w.x + vec3(y.b, 0., y.a) * w.y + vec3(z.b, z.a, 0.) * w.z) * .16;`, normal: BUMP });
  const cloth = air(L({ vertexColors: true, side: THREE.DoubleSide }), { key: 'cloth', color: 'if (vQ.y > .5) diffuseColor.rgb = mix(vec3(.23,.012,.020), vec3(.50,.29,.07), smoothstep(.405, .415, abs(vQ.x)) * smoothstep(.475, .465, abs(vQ.x))); diffuseColor.rgb *= .6 + .8 * nz(vWP.xz * 9.).r;' });
  return { ground, bank, tunnel, rock, bark, log: logm, plant, leaf, poo, cloth };
}

// ---------- geometry ----------
const setQ = (g, f) => { const p = g.attributes.position, a = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { const q = f(p.getX(i), p.getY(i), p.getZ(i), i); a[i * 2] = q[0]; a[i * 2 + 1] = q[1]; } g.setAttribute('aQ', new THREE.BufferAttribute(a, 2)); return g; };
const paint = (g, f) => { const p = g.attributes.position, a = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) a.set(typeof f === 'function' ? f(p.getX(i), p.getY(i), p.getZ(i), i) : f, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
const raw = (pos, idx, q, col) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); if (q) g.setAttribute('aQ', new THREE.Float32BufferAttribute(q, 2)); if (col) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); return g; };

function tube(R, Hh, { seg = 28, rows = 40, bend = 0.6, seed = 1, taper = 0.55, flare = 0.6, lump = 0.12 } = {}) { // a trunk standing on y = 0
  const pos = [], q = [], idx = [], ax = y => [bend * (fb2(y * 0.16 + seed * 7, seed) - fb2(seed * 7, seed)), bend * (fb2(y * 0.16 + seed * 13, seed + 5) - fb2(seed * 13, seed + 5))], per = Math.max(1, Math.round(R * 2.5)) * 8;
  for (let j = 0; j <= rows; j++) { const k = j / rows, y = Hh * k * k * 0.4 + Hh * k * 0.6 - 0.15, c = ax(y), r0 = R * lerp(1, taper, k) * (1 + flare * Math.exp(-y * 1.5)); for (let i = 0; i <= seg; i++) { const a = i / seg * TAU, r = r0 * (1 + lump * (n2(Math.cos(a) * 1.6 + 9 + seed * 3, y * 0.5 + Math.sin(a) * 1.6 + 9) - 0.5) + 0.3 * flare * Math.exp(-y * 1.8) * Math.cos(a * 5 + seed)); pos.push(c[0] + r * Math.cos(a), y, c[1] + r * Math.sin(a)); q.push(i / seg * per, y); } }
  for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) { const a = j * (seg + 1) + i, b = a + seg + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = raw(pos, idx, q), n = g.attributes.normal; for (let j = 0; j <= rows; j++) { const a = j * (seg + 1), b = a + seg, v = V3(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize(); n.setXYZ(a, v.x, v.y, v.z); n.setXYZ(b, v.x, v.y, v.z); } g.userData.ax = ax; return g;
}
function trunk(seed) {
  const r = rng(seed * 91), R = 0.42, g = tube(R, 20, { seed, bend: 1.4 }), parts = [g];
  for (let i = 0; i < 9; i++) { // ribbons of peeling bark
    const y0 = 1.6 + r() * 5.5, a = r() * TAU, L = 0.7 + r() * 1.5, w = 0.03 + r() * 0.035, pos = [], q = [], idx = [], c = g.userData.ax(y0), rr = R * lerp(1, 0.55, y0 / 20) * 1.03, tw = (r() - 0.5) * 1.6;
    for (let j = 0; j <= 8; j++) { const k = j / 8, o = rr + 0.15 * k * k * L, an = a + tw * k * k * 0.4, y = y0 - L * k + 0.12 * k * k; for (const s of [-1, 1]) { const an2 = an + s * w * Math.pow(Math.sin(PI * (0.03 + 0.93 * k)), 0.6) / rr; pos.push(c[0] + o * Math.cos(an2), y, c[1] + o * Math.sin(an2)); q.push(0.3 + s * 0.05 + i, 1.5 + k); } if (j < 8) { const b = j * 2; idx.push(b, b + 1, b + 2, b + 2, b + 1, b + 3); } }
    parts.push(raw(pos, idx, q));
  }
  for (let i = 0; i < 4; i++) { const y0 = 7 + i * 2.3 + r(), a = r() * TAU, b = tube(0.13, 4, { seg: 10, rows: 10, seed: seed + i * 3, bend: 1.2, flare: 0.5, taper: 0.3 }); b.rotateZ(-0.85); b.rotateY(a); const c = g.userData.ax(y0); b.translate(c[0], y0, c[1]); setQ(b, (x, y, z) => [Math.atan2(z, x), 9 + y]); parts.push(b); }
  return mergeGeometries(parts);
}
function tussock(seed, n = 34, hgt = 0.75) {
  const r = rng(seed), pos = [], idx = [], q = [], col = [];
  for (let b = 0; b < n; b++) {
    const a = r() * TAU, rr = 0.13 * Math.sqrt(r()), h = hgt * (0.5 + 0.6 * r()), out = (0.2 + 0.65 * r()) * h, w = 0.013 + 0.010 * r(), dx = Math.cos(a), dz = Math.sin(a), dry = r() < 0.3, o = pos.length / 3, S = 5, tn = dry ? [0.42, 0.33, 0.16] : [0.16 + 0.12 * r(), 0.27 + 0.08 * r(), 0.10];
    for (let j = 0; j <= S; j++) { const k = j / S, R = rr + out * k * k, y = h * (k - 0.38 * k * k * k * (out / h)) - 0.03, ww = w * (1 - k * 0.93); for (const s of [-1, 1]) { pos.push(dx * R - dz * s * ww, y, dz * R + dx * s * ww); q.push(k, 0); const m = 0.12 + 0.88 * k; col.push(tn[0] * m, tn[1] * m, tn[2] * m); } if (j < S) { const e = o + j * 2; idx.push(e, e + 1, e + 2, e + 2, e + 1, e + 3); } }
  }
  return raw(pos, idx, q, col);
}
function fern(seed) {
  const r = rng(seed), pos = [], idx = [], q = [], col = [], N = 11;
  for (let f = 0; f < N; f++) {
    const a = f / N * TAU + r() * 0.4, L = 0.95 + 0.4 * r(), up = 0.75 + 0.35 * r(), dx = Math.cos(a), dz = Math.sin(a), P = k => { const R = L * k * (0.65 + 0.35 * k), y = up * (1.5 * k - 1.35 * k * k) * 1.1; return [dx * R, y, dz * R]; }, M = 20, g = 0.8 + 0.4 * r();
    for (let j = 1; j < M; j++) {
      const k = j / M, p = P(k), p2 = P(k + 0.045), len = 0.30 * Math.pow(Math.sin(PI * Math.pow(k, 0.62)), 0.8) + 0.015;
      for (const s of [-1, 1]) { const o = pos.length / 3, ex = p[0] - dz * s * len + dx * len * 0.35, ez = p[2] + dx * s * len + dz * len * 0.35, ey = p[1] - len * 0.28, mx = (p[0] + ex) / 2, mz = (p[2] + ez) / 2, my = (p[1] + ey) / 2 + len * 0.06, wd = 0.020;
        pos.push(...p, mx - dx * wd, my, mz - dz * wd, mx + dx * wd, my, mz + dz * wd, ex, ey, ez); idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); for (let v = 0; v < 4; v++) { const m = g * (0.35 + 0.65 * k) * (v === 3 ? 1.2 : 0.9); col.push(0.075 * m, 0.225 * m, 0.060 * m); q.push(0.35 + 0.5 * k, 0); } }
      const o = pos.length / 3; pos.push(...p, p[0] - dz * 0.008, p[1], p[2] + dx * 0.008, ...p2); idx.push(o, o + 1, o + 2); for (let v = 0; v < 3; v++) { col.push(0.10, 0.10, 0.04); q.push(0.2, 0); }
    }
  }
  return raw(pos, idx, q, col);
}
function spray(seed) { // a drooping spray of long gum leaves
  const r = rng(seed), pos = [], idx = [], q = [], col = [];
  for (let b = 0; b < 26; b++) { const x0 = (r() - 0.5) * 1.5, z0 = (r() - 0.5) * 1.1, y0 = -r() * 0.9 + 0.2, L = 0.32 + 0.25 * r(), a = r() * TAU, w = 0.028 + 0.012 * r(), lean = (r() - 0.5) * 0.7, o = pos.length / 3; for (let j = 0; j <= 4; j++) { const k = j / 4, ww = w * Math.sin(PI * (0.08 + 0.92 * k) * 0.98); for (const s of [-1, 1]) { pos.push(x0 + lean * L * k * k + Math.cos(a) * ww * s, y0 - L * k, z0 + Math.sin(a) * ww * s + 0.2 * L * k); q.push(k, 0); col.push(0.10, 0.17, 0.12); } if (j < 4) { const e = o + j * 2; idx.push(e, e + 1, e + 2, e + 2, e + 1, e + 3); } } }
  return raw(pos, idx, q, col);
}
function deadLeaf() { const pos = [], idx = [], q = [], col = []; for (let j = 0; j <= 6; j++) { const k = j / 6, w = 0.032 * Math.sin(PI * (0.06 + 0.9 * k)); for (const s of [-1, 1]) { pos.push(s * w + 0.04 * k * k, 0.024 + 0.11 * (k - 0.5) ** 2, (k - 0.5) * 0.3); q.push(0.2, 0); col.push(0.34, 0.17, 0.07); } if (j < 6) { const e = j * 2; idx.push(e, e + 2, e + 1, e + 1, e + 2, e + 3); } } return raw(pos, idx, q, col); }
// a granite boulder; `top` cuts it to an exactly flat top at that height
function boulder(rx, ry, rz, seed, top = 9, pw = 0.8) {
  let g = new THREE.IcosahedronGeometry(1, top < 9 ? 30 : 14); g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g, 1e-5); const p = g.attributes.position, f = v => Math.sign(v) * Math.pow(Math.abs(v), pw);
  for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const k = 1 + 0.30 * (fb2(x * 1.5 + seed * 5 + y * 0.7, z * 1.5 + y * 1.2 + seed) - 0.48) + 0.07 * (fb2(x * 5 + seed, z * 5 + y * 5 + 40) - 0.5); x = f(x) * rx * k; y = f(y) * ry * k; z = f(z) * rz * k; if (top < 9) { const s = 0.09, h = Math.max(s - Math.abs(y - top), 0) / s; y = Math.min(y, top) - h * h * s * 0.25; } p.setXYZ(i, x, y, z); }
  g.computeVertexNormals(); return setQ(g, () => [0, 0]);
}
function dropping(seed, round = false) { // unit-sized: a slightly rough cube with softly rounded edges
  let g; const n = 12; if (round) g = new THREE.IcosahedronGeometry(0.5, 14); else g = new THREE.BoxGeometry(1, 1, 1, n, n, n);
  g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g, 1e-5); const p = g.attributes.position, r = rng(seed * 57), tx = (r() - 0.5) * 0.12, tz = (r() - 0.5) * 0.12, v = V3(), c = V3(), rr = 0.15;
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); if (!round) { c.set(clamp(v.x, -0.5 + rr, 0.5 - rr), clamp(v.y, -0.5 + rr, 0.5 - rr), clamp(v.z, -0.5 + rr, 0.5 - rr)); v.sub(c).normalize().multiplyScalar(rr).add(c); const y = v.y; v.x *= 1 + tx * y; v.z *= 1 + tz * y; } const l = 1 + 0.10 * (fb2(v.x * 3 + seed * 3 + v.y * 2 + 9, v.z * 3 + v.y * 2.4 + 9) - 0.5) + 0.05 * (fb2(v.x * 9 + v.y * 7 + seed + 20, v.z * 9 + 30 + v.y * 5) - 0.5); if (round) v.y *= 0.95; p.setXYZ(i, v.x * l, v.y * lerp(l, 1, 0.8), v.z * l); }
  g.computeVertexNormals(); return setQ(g, () => [seed, 0]);
}
function capped(R, L, seed, o) { // a tube with sawn ends that show growth rings
  const seg = o.seg, rows = o.rows, g = tube(R, L, { seed, ...o }), p = g.attributes.position, parts = [g];
  for (const [row, flip] of [[0, true], [rows, false]]) { const s = row * (seg + 1), pos = [], q = [], idx = []; let cx = 0, cz = 0; for (let i = 0; i < seg; i++) { cx += p.getX(s + i) / seg; cz += p.getZ(s + i) / seg; } const y = p.getY(s);
    for (let k = 0; k <= 5; k++) for (let i = 0; i <= seg; i++) { const e = k / 5, dx = (p.getX(s + i) - cx) * e, dz = (p.getZ(s + i) - cz) * e; pos.push(cx + dx, y, cz + dz); q.push(dx, dz - 99); }
    for (let k = 0; k < 5; k++) for (let i = 0; i < seg; i++) { const a = k * (seg + 1) + i, b = a + seg + 1; if (flip) idx.push(a, b, a + 1, b, b + 1, a + 1); else idx.push(a, a + 1, b, b, a + 1, b + 1); } parts.push(raw(pos, idx, q)); }
  return mergeGeometries(parts);
}
const logGeo = (R, L, seed) => { const m = capped(R, L, seed, { bend: 0.5, taper: 0.8, flare: 0.25, seg: 32, rows: 30 }); m.rotateZ(-PI / 2); m.translate(-L / 2, R * 0.85, 0); return m; }; // lies along x on y = 0
const stumpGeo = (R, Hh, seed) => capped(R, Hh + 0.15, seed, { bend: 0, taper: 0.97, flare: 0.3, seg: 64, rows: 24, lump: 0.10 });

export function makeBush({ envMap }) {
  U.uN.value = noiseTexture();
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, W / H, 0.5, 220), M = materials(), O = new THREE.Object3D();
  const spot = { x: 0, y: 0, z: 0, yaw: 0, scale: 1, walk: 0, phase: 0, sniff: 0, wiggle: 0, sit: 0, visible: true };
  const key = new THREE.DirectionalLight(0xffffff, 3), rim = new THREE.DirectionalLight(0xffffff, 2), fill = new THREE.HemisphereLight(0x7fa8d8, 0x2a2a20, 1);
  key.castShadow = true; key.shadow.mapSize.set(1536, 1536); key.shadow.bias = -0.0008; key.shadow.normalBias = 0.035; key.shadow.radius = 2.5; const sc = key.shadow.camera; sc.left = -6; sc.right = 6; sc.top = 6; sc.bottom = -6; sc.near = 1; sc.far = 40; scene.add(key, key.target, rim, rim.target, fill);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(180, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: U, vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: AIR + NOISE + `varying vec3 d; void main(){ vec3 v = normalize(d), c = skyCol(v), p = v * 260.; float h = h31(floor(p)); vec3 f = fract(p) - .5; c += vec3(.7,.85,1.) * step(.9965, h) * smoothstep(.35, .0, length(f)) * smoothstep(.10, .3, v.y) * .8; c *= 1. - .30 * smoothstep(.45, .7, nz(v.xy * vec2(5., 16.) + vec2(uT * .01, 0.)).r) * smoothstep(.02, .15, v.y); gl_FragColor = vec4(c, 1.); }` })); sky.renderOrder = 10; /* after everything solid, so only open sky is shaded */ sky.frustumCulled = false; scene.add(sky);

  // ---------- shared shapes ----------
  const G = { trunk: [1, 2, 3].map(trunk), grass: [11, 12].map(s => tussock(s)), fern: fern(5), spray: spray(8), leaf: deadLeaf(), rock: [3, 7].map(s => boulder(1, 0.72, 1, s)), poo: [1, 2, 3].map(s => dropping(s)), ball: dropping(9, true) };
  const inst = (parent, g, m, list, cast = true) => { const o = new THREE.InstancedMesh(g, m, Math.max(1, list.length)); o.count = list.length; list.forEach(([x, y, z, ry, s, sy = s, tilt = 0], i) => { O.position.set(x, y, z); O.rotation.set(tilt, ry, 0, 'YXZ'); O.scale.set(s, sy, s); O.updateMatrix(); o.setMatrixAt(i, O.matrix); }); o.castShadow = cast; o.receiveShadow = true; o.frustumCulled = false; parent.add(o); return o; };
  const add = (parent, g, m, x = 0, y = 0, z = 0, ry = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.y = ry; o.castShadow = o.receiveShadow = true; o.frustumCulled = false; parent.add(o); return o; };
  const additive = (fs, un = {}) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { ...U, ...un }, vertexShader: 'varying vec2 u; varying vec3 w; void main(){ u = uv; vec4 q = modelMatrix * vec4(position, 1.); w = q.xyz; gl_Position = projectionMatrix * viewMatrix * q; }', fragmentShader: AIR + 'varying vec2 u; varying vec3 w;' + fs });
  const beamM = (col, k) => additive('uniform vec3 col; uniform float k; void main(){ float e = 1. - abs(u.x * 2. - 1.); float n = nz(vec2(u.x * 2.5 + uT * .05, u.y * 2. - uT * .12)).r; gl_FragColor = vec4(col * k * e * e * (3. - 2. * e) * smoothstep(0., .22, u.y) * smoothstep(1., .75, u.y) * (.45 + 1.1 * n), 1.); }', { col: { value: new THREE.Color(...col) }, k: { value: k } });
  const beam = (parent, a, b, wa, wb, m) => { const d = V3(...b).sub(V3(...a)), s = V3(-d.y, d.x, 0).normalize(), p = [], uv = [], idx = [], N = 8; for (let j = 0; j <= N; j++) { const k = j / N, w = lerp(wa, wb, k); for (let i = 0; i <= 6; i++) { const e = i / 6 * 2 - 1; p.push(a[0] + d.x * k + s.x * w * e, a[1] + d.y * k + s.y * w * e, a[2] + d.z * k); uv.push(i / 6, 1 - k); if (j < N && i < 6) { const o = j * 7 + i; idx.push(o, o + 1, o + 7, o + 7, o + 1, o + 8); } } } const g = raw(p, idx); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 5; parent.add(o); return o; };
  const mistM = additive('void main(){ vec2 p = w.xy * vec2(.16, .5); float a = nz(p + vec2(uT * .10, w.z)).r, b = nz(p * 2.1 + vec2(-uT * .13, w.z * 1.7)).g; float n = smoothstep(.36, .85, a * .65 + b * .45); vec2 e = smoothstep(vec2(0.), vec2(.25, .35), u) * smoothstep(vec2(1.), vec2(.75, .35), u); gl_FragColor = vec4(mix(vec3(.16,.27,.34), vec3(.30,.24,.19), uWarm) * n * e.x * e.y * .55, 1.); }');
  const flyM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: U, vertexShader: `attribute vec3 iO; attribute vec4 iR; varying vec2 u; varying float k; uniform float uT; void main(){ u = uv * 2. - 1.; vec3 p = iO + vec3(sin(uT * .5 * iR.x + iR.y), .5 * sin(uT * .7 * iR.x + iR.z), cos(uT * .4 * iR.x + iR.w)) * .45; k = .25 + .75 * pow(.5 + .5 * sin(uT * 1.5 * iR.x + iR.w * 3.), 2.); vec4 q = viewMatrix * vec4(p, 1.); q.xy += position.xy * .17; gl_Position = projectionMatrix * q; }`,
    fragmentShader: 'varying vec2 u; varying float k; void main(){ float r = length(u); gl_FragColor = vec4((vec3(2.6,2.3,.75) * smoothstep(.20, .04, r) + vec3(.42,.34,.08) * pow(max(1. - r, 0.), 2.5)) * k, 1.); }' });

  // one patch of forest. keep(x, z, r) says where things may grow
  function forest(seed, keep, { trees = [], n = 46, grass = 620, ferns = 40, rocks = 26, flies = 34, mist = [[-9, 1.0], [-15, 1.6], [-24, 2.6]] } = {}) {
    const g = new THREE.Group(), r = rng(seed), gy = (x, z) => { const d = Math.hypot(x, z * 0.8); return smooth(5, 26, d) * (fb2(x * 0.09 + seed, z * 0.09 + 30) - 0.35) * 5 * (z < 2 ? 1 : 0.2); };
    { const NX = 90, NZ = 100, pos = [], idx = []; for (let j = 0; j <= NZ; j++) { const z = 14 - (Math.exp(j / NZ * 3) - 1) * 84 / (Math.exp(3) - 1); for (let i = 0; i <= NX; i++) { const u = i / NX * 2 - 1, x = Math.sinh(u * 2.4) / Math.sinh(2.4) * 42; pos.push(x, gy(x, z), z); } } for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + NX + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); } const m = add(g, setQ(raw(pos, idx), () => [0, 0]), M.ground); m.castShadow = false; m.renderOrder = 8; }
    const T = [[], [], []], S = []; trees.forEach(([x, z, s], i) => T[i % 3].push([x, gy(x, z), z, r() * TAU, s, 1]));
    for (let i = 0; i < n; i++) { let x, z, k = 0; do { z = -7 - 42 * Math.pow(r(), 0.8); x = (r() * 2 - 1) * (4 + (15 - z) * 0.42); } while (!keep(x, z, 1.2) && ++k < 20); const s = 0.6 + 0.75 * r(); T[i % 3].push([x, gy(x, z), z, r() * TAU, s, 0.85 + 0.35 * r()]); for (let q = 0; q < 5; q++) S.push([x + (r() - 0.5) * 6, 7 + r() * 8, z + (r() - 0.5) * 4, r() * TAU, 1.6 + r() * 1.6]); }
    T.forEach((l, i) => { l.sort((a, b) => b[2] - a[2]); const near = l.filter(q => q[2] > -7), far = l.filter(q => q[2] <= -7); if (near.length) inst(g, G.trunk[i], M.bark, near).renderOrder = 3; inst(g, G.trunk[i], M.bark, far, false).renderOrder = 4; }); /* near to far; distant trunks never reach the shadow map */ inst(g, G.spray, M.leaf, S, false);
    const pick = (near, far, w) => { for (let k = 0; k < 40; k++) { const d = near + (far - near) * Math.pow(r(), 1.5), z = 7 - d, x = (r() * 2 - 1) * (2.2 + (15 - z) * w); if (keep(x, z, 0.5)) return [x, z]; } return null; };
    const gl = [[], []]; for (let i = 0; i < grass; i++) { const p = pick(0, 26, 0.24); if (p) gl[i & 1].push([p[0], gy(...p), p[1], r() * TAU, 0.55 + 0.75 * r(), 0.45 + 0.7 * r()]); } gl.forEach((l, i) => inst(g, G.grass[i], M.plant, l, false));
    const fl = []; for (let i = 0; i < ferns; i++) { const p = pick(6.5, 26, 0.24); if (p && keep(p[0], p[1], 1.2)) fl.push([p[0], gy(...p) - 0.03, p[1], r() * TAU, 0.8 + 0.7 * r()]); } inst(g, G.fern, M.plant, fl);
    const rl = [[], []]; for (let i = 0; i < rocks; i++) { const p = pick(8, 34, 0.26), s = 0.2 + 0.9 * r() ** 2; if (p && keep(p[0], p[1], s + 0.5)) rl[i & 1].push([p[0], gy(...p) + s * 0.1, p[1], r() * TAU, s * 1.2, s]); } rl.forEach((l, i) => inst(g, G.rock[i], M.rock, l));
    const ll = []; for (let i = 0; i < 420; i++) { const z = 6 - 14 * r(), x = (r() * 2 - 1) * 4.5; if (keep.den && z < BUR.z + 0.4) continue; ll.push([x, gy(x, z) + 0.004, z, r() * TAU, 0.45 + 0.45 * r(), 0.6, (r() - 0.5) * 0.4]); } inst(g, G.leaf, M.plant, ll, false);
    for (const [z, y] of mist) { const m = new THREE.Mesh(new THREE.PlaneGeometry(26 - z, 3.6 + y * 1.6), mistM); m.position.set(0, y + 0.3, z); m.renderOrder = 4; g.add(m); }
    { const q = new THREE.InstancedBufferGeometry(), b = new THREE.PlaneGeometry(1, 1), o = [], R = []; q.index = b.index; q.attributes.position = b.attributes.position; q.attributes.uv = b.attributes.uv; for (let i = 0; i < flies; i++) { const z = 3 - 15 * r(); o.push((r() * 2 - 1) * (1.6 + (15 - z) * 0.14), 0.3 + 2.6 * r() * r(), z); R.push(0.6 + 0.8 * r(), r() * TAU, r() * TAU, r() * TAU); } q.setAttribute('iO', new THREE.InstancedBufferAttribute(new Float32Array(o), 3)); q.setAttribute('iR', new THREE.InstancedBufferAttribute(new Float32Array(R), 4)); q.instanceCount = flies; const m = new THREE.Mesh(q, flyM); m.frustumCulled = false; m.renderOrder = 6; g.add(m); }
    scene.add(g); g.visible = false; return g;
  }
  const away = list => (x, z, r) => list.every(([a, b, c, sx = 1]) => Math.hypot((x - a) * sx, z - b) > c + r);
  // cubes standing on a flat top: [x, layer, z, turn] in cube sizes
  const cubes = (parent, x, y, z, s, list) => { const L = [[], [], []]; list.forEach(([a, l, b, ry], i) => L[i % 3].push([x + a * s, y + (l + 0.5) * s * 0.985, z + b * s, ry, s])); L.forEach((l, i) => l.length && inst(parent, G.poo[i], M.poo, l)); };
  const lgR = new THREE.Raycaster(), topOf = (o, x, z) => { o.updateMatrixWorld(true); lgR.set(V3(x, 9, z), V3(0, -1, 0)); const h = lgR.intersectObject(o)[0]; return h ? h.point.y : 0; };

  // ---------- 1 hook ----------
  const S1 = forest(21, away([[0, 0.6, 1.4], [0, -1.6, 1.6], [0, 8, 3.2, 0.7]]), { trees: [[-2.6, -5.5, 1.1], [2.9, -7.5, 1.0], [-4.6, -10, 1.2], [1.2, -14, 0.9]], grass: 520 });
  add(S1, boulder(1.35, 0.62, 0.78, 4, 0.42), M.rock, 0, 0.12, 0.35); // top at y = 0.54
  cubes(S1, 0, 0.54, 0.45, 0.205, [[-1.08, 0, 0.1, 0.12], [0.0, 0, 0.16, -0.1], [1.07, 0, 0.05, 0.2], [-0.52, 1, 0.1, -0.16], [0.55, 1, 0.1, 0.1], [0.04, 2, 0.1, 0.42], [2.9, 0, 0.6, 0.7], [-3.0, 0, 0.2, -0.5]]);
  const shaft = beamM([0.50, 0.72, 0.95], 0.30); beam(S1, [-2.3, 7, -1.4], [0.1, 0.3, 0.2], 0.55, 1.15, shaft); beam(S1, [-3.2, 7.4, -3], [-1.2, 0, -2], 0.25, 0.5, shaft);

  // ---------- 2 burrow ----------
  const path = new THREE.CubicBezierCurve3(V3(BUR.x, 0, -1.4), V3(BUR.x + 0.12, 0, -0.7), V3(-0.38, 0, 0.04), V3(0.36, 0, 0.34)); path.arcLengthDivisions = 400; const LEN = path.getLength();
  const T0 = 3.5, T1 = 6.6, RA = 0.45, RB = 0.6, VM = LEN / (T1 - T0 - RA / 2 - RB / 2), ramp = (x, r) => { const k = clamp(x / r); return r * (k * k * k - k * k * k * k / 2); }; // distance under a smoothstep speed ramp
  const run = t => { const D = T1 - T0, a = clamp(t - T0, 0, D); let d = a < RA ? ramp(a, RA) : a - RA / 2; if (a > D - RB) d = D - RA / 2 - RB / 2 - ramp(D - a, RB); return d * VM; };
  const vel = t => (t <= T0 || t >= T1 ? 0 : smooth(0, RA, t - T0) * smooth(0, RB, T1 - t));
  const bankY = (x, z) => { const front = BUR.z + 0.42 + 0.25 * (fb2(x * 0.6 + 24, 2) - 0.5) - 0.05 * (x - BUR.x) ** 2, k = smooth(front + 0.15, front - 1.25, z), side = smooth(5.6, 1.4, x - BUR.x) * smooth(-7, -2, x - BUR.x); return -0.05 + (2.75 * side + 0.35) * k * (1 + 0.24 * (fb2(x * 1.1 + 20, z * 1.1 + 25) - 0.5)) * smooth(-14, -7, z) + 0.12 * k * (fb2(x * 3.3 + 50, z * 3.3 + 60) - 0.5); };
  const keep2 = (x, z, r) => away([[0, 0.4, 2.2], [-1, -1, 1.5], [0, 9.4, 2.7, 0.6]])(x, z, r) && !(z < BUR.z + 0.9 && z > -13 && x < 5.5 && x > -9); keep2.den = true;
  const S2 = forest(33, keep2, { trees: [[3.3, -3.9, 0.9], [-4.4, -12.6, 1.3], [1.4, -14, 1.0], [6, -9, 1.1]], mist: [[-14, 3.4], [-20, 2.4], [-28, 3]] });
  { const N = 150, pos = [], idx = [], X0 = -8, X1 = 5.5; for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const x = lerp(X0, X1, i / N), v = j / N, z = v < 0.7 ? lerp(BUR.z + 0.95, BUR.z - 2.2, v / 0.7) : lerp(BUR.z - 2.2, -14, (v - 0.7) / 0.3); pos.push(x, bankY(x, z), z); } for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, b = a + N + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); } add(S2, setQ(raw(pos, idx), (x, y, z) => [z > BUR.z - 2.2 ? 1 : 0, 0]), M.bank).castShadow = false; }
  { const pos = [], idx = [], q = [], N = 40, D = 14, faceZ = (x, y) => { for (let z = BUR.z + 0.95; z > BUR.z - 2; z -= 0.01) if (bankY(x, z) >= y) return z + 0.03; return BUR.z - 1.2; };
    for (let i = 0; i <= N; i++) { const a = i / N * PI, x = BUR.x + 1.05 * BUR.w * Math.cos(a), y = 1.05 * BUR.h * Math.sin(a), zf = faceZ(x, y); for (let j = 0; j <= D; j++) { const z = lerp(zf, BUR.z - 3.6, j / D); pos.push(x, y * (1 - 0.1 * j / D), z); q.push(i / N, Math.max(BUR.z + 0.4 - z, 0)); if (i < N && j < D) { const o = i * (D + 1) + j; idx.push(o, o + 1, o + D + 1, o + D + 1, o + 1, o + D + 2); } } }
    add(S2, raw(pos, idx, q), M.tunnel).castShadow = false; add(S2, setQ(new THREE.PlaneGeometry(3, 4), () => [0, 9]), M.tunnel, BUR.x, 1, BUR.z - 3.5).castShadow = false;
    const r = rng(8), gl = [], fl = []; for (let i = 0; i < 60; i++) { const a = (0.12 + 0.76 * i / 59) * PI, k = 1.12 + 0.22 * r(), x = BUR.x + k * BUR.w * Math.cos(a), y = k * BUR.h * Math.sin(a); gl.push([x, y - 0.03, faceZ(x, y) - 0.05, r() * TAU, 0.45 + 0.4 * r(), 0.4 + 0.3 * r(), 0.5]); }
    for (let i = 0; i < 300; i++) { const x = -5 + 10 * r(), z = BUR.z - 0.4 - 4 * r(), y = bankY(x, z); if (Math.hypot((x - BUR.x) / BUR.w, y / BUR.h) < 1.25 && z > BUR.z - 2) continue; gl.push([x, y - 0.03, z, r() * TAU, 0.6 + 0.6 * r(), 0.6 + 0.6 * r()]); }
    for (const [x, d] of [[-2.7, 0.4], [0.9, 0.4], [1.9, 1.0], [-0.6, 1.8], [-3.6, 1.2], [2.9, 0.4]]) fl.push([x, bankY(x, BUR.z - d) - 0.05, BUR.z - d, r() * TAU, 0.9 + 0.4 * r()]);
    inst(S2, G.grass[0], M.plant, gl, false); inst(S2, G.fern, M.plant, fl); inst(S2, G.rock[0], M.rock, [[BUR.x - 1.5, 0.12, BUR.z + 0.65, 1, 0.42, 0.42], [BUR.x + 1.55, 0.08, BUR.z + 0.6, 2.2, 0.34, 0.34], [BUR.x - 1.35, 0.05, BUR.z + 1.25, 0.4, 0.2, 0.2], [2.4, 0.15, BUR.z + 0.5, 2, 0.6, 0.55]]); }
  // the trail: each cube leaves the rump at its own moment, drops, hops once and settles
  const DS = 0.24, trail = []; { const r = rng(77), N = 7, [c0, c1] = TL.cues.drop; for (let i = 0; i < N; i++) { const t0 = c0 + (c1 - c0) * i / N, /* same moments as the pops in mix.py */ u = Math.min(1, run(t0) / LEN), p = path.getPointAt(u), d = path.getTangentAt(u),  a = V3(p.x - d.x * 1.40, 0.55, p.z - d.z * 1.40), q0 = [[-1.30, -1.1], [-1.66, -0.86], [-1.30, -0.70], [-1.74, -0.42], [-1.34, -0.30], [-1.98, -0.02], [-1.52, 0.10]][i], e = V3(q0[0], 0, q0[1]); // a loose trail that bends out to the left, so every cube stays in view
    for (let k = 0; k < 80; k++) for (const q of trail) { const v = e.clone().sub(q.e), l = v.length(); if (l < DS * 1.4) { if (l < 1e-3) v.set(-d.x, 0, -d.z); e.addScaledVector(v.normalize(), DS * 1.4 - l + 0.002); } } trail.push({ t0, a, e, ry: r() * TAU, sp: (r() - 0.5) * 5, rx: (r() - 0.5) * 3 }); } }
  const trailM = trail.map((q, i) => add(S2, G.poo[i % 3], M.poo));

  // ---------- 3 scent rocks ----------
  const SL = { x: 2.0, y: 0.42, z: 1.6, a: rad(-19), ry: -0.16 };
  const S3 = forest(57, away([[-0.6, 0.2, 2.1, 0.8], [2.0, 1.6, 1.35], [0.5, 9.2, 3.0, 0.6]]), { trees: [[-3.4, -4.6, 1.1], [3.2, -6, 1.2], [-1.4, -10, 0.9], [5, -10, 1.0]] });
  const NR = { x: 0.62, z: 0.12, top: 0.27 };
  add(S3, boulder(0.52, 0.42, 0.44, 5, 0.25), M.rock, NR.x, 0.02, NR.z); cubes(S3, NR.x + 0.04, NR.top, NR.z, 0.17, [[-0.6, 0, 0.3, 0.2], [0.55, 0, 0.2, -0.3], [0.0, 0, -0.85, 0.5], [0.05, 1, 0.1, 0.1]]);
  add(S3, boulder(0.95, 0.85, 0.7, 6, 0.62), M.rock, 2.1, 0.05, -1.9, 0.4); cubes(S3, 2.0, 0.67, -1.8, 0.21, [[-0.6, 0, 0.3, 0.3], [0.6, 0, 0.1, -0.2], [0, 1, 0.2, 0.5], [0.2, 0, -1.0, 0.1]]);
  add(S3, boulder(0.8, 0.6, 0.62, 8, 0.45), M.rock, -2.2, 0.03, -2.5, 1.1); cubes(S3, -2.15, 0.48, -2.45, 0.2, [[-0.55, 0, 0.3, 0.1], [0.6, 0, 0.2, 0.5], [0.1, 1, 0.2, -0.3]]);
  { const o = add(S3, logGeo(0.32, 4.2, 9), M.log, -0.1, -0.03, -2.9, 0.16); for (const x of [0.0, 0.24, 0.5]) { const z = -2.9 - x * 0.16; cubes(S3, x, topOf(o, x, z) - 0.015, z, 0.19, [[0, 0, 0, x * 3]]); } }
  const slope = new THREE.Group(); slope.position.set(SL.x, SL.y, SL.z); slope.rotation.set(0, SL.ry, SL.a, 'YXZ'); S3.add(slope); add(slope, boulder(1.12, 0.72, 0.62, 12, 0.18, 0.62), M.rock, 0, -0.18, 0); // the flat top is the group's y = 0 plane
  const CS = 0.29, cube3 = add(slope, G.poo[1], M.poo), ball = add(slope, G.ball, M.poo); cube3.scale.setScalar(CS); ball.scale.setScalar(CS);

  // ---------- 4 award ----------
  const ST = { x: -0.5, y: 0.74, z: 0 }, S4 = forest(91, away([[0, 0, 2.6], [0, 7, 3.2, 0.6]]), { trees: [[-2.85, -1.7, 0.85], [3.05, -1.9, 0.85], [-4.8, -7, 1.1], [4.7, -8, 1.0], [0.6, -13, 0.9]], grass: 560, flies: 40 });
  add(S4, stumpGeo(0.95, ST.y, 5), M.log, ST.x, 0, ST.z); add(S4, stumpGeo(0.5, 0.74, 7), M.log, 1.22, 0, 0.25);
  const troph = new THREE.Group(); troph.position.set(1.22, 0.735, 0.25); troph.scale.setScalar(1.35); S4.add(troph);
  { const gold = new THREE.MeshStandardMaterial({ color: new THREE.Color(1.0, 0.60, 0.16), metalness: 1, roughness: 0.24, envMap, envMapIntensity: 0.9 }), wood = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.055, 0.022, 0.014), roughness: 0.3, envMap, envMapIntensity: 0.5 }), lat = (p, m) => add(troph, new THREE.LatheGeometry(p.map(q => new THREE.Vector2(...q)), 48), m);
    lat([[0, 0], [0.27, 0], [0.28, 0.02], [0.28, 0.12], [0.26, 0.145], [0.23, 0.155], [0.23, 0.20], [0.21, 0.215], [0, 0.215]], wood); lat([[0.17, 0.215], [0.175, 0.235], [0.10, 0.26], [0.055, 0.31], [0.05, 0.36], [0.085, 0.385], [0.085, 0.405], [0.055, 0.425], [0.07, 0.46], [0.16, 0.50], [0.17, 0.52], [0, 0.52]], gold);
    let b = new THREE.BoxGeometry(1, 1, 1, 24, 24, 24); b.deleteAttribute('uv'); b.deleteAttribute('normal'); b = mergeVertices(b); const p = b.attributes.position, v = V3(), c = V3(), rr = 0.13; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); c.set(clamp(v.x, -0.5 + rr, 0.5 - rr), clamp(v.y, -0.5 + rr, 0.5 - rr), clamp(v.z, -0.5 + rr, 0.5 - rr)); v.sub(c).normalize().multiplyScalar(rr).add(c); v.multiplyScalar(1 + 0.025 * (fb2(v.x * 4 + 9, v.y * 4 + v.z * 3 + 9) - 0.5)); p.setXYZ(i, v.x, v.y, v.z); } b.computeVertexNormals();
    add(troph, b, gold, 0, 0.76, 0, 0.55).scale.setScalar(0.48); add(troph, new THREE.CylinderGeometry(0.285, 0.285, 0.07, 24, 1, true, -0.45, 0.9), gold, 0, 0.07, 0).castShadow = false; }
  { // string lights, footlights, a red carpet and a very small audience
    const bulbs = [], wires = [], str = (a, b, sag, n) => { const A = V3(...a), B = V3(...b), f = k => { const p = A.clone().lerp(B, k); p.y -= sag * 4 * k * (1 - k); return p; }; wires.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 24 }, (_, i) => f(i / 23))), 60, 0.012, 5)); for (let i = 1; i < n; i++) { const p = f(i / n); bulbs.push([p.x, p.y - 0.07, p.z]); } };
    str([-2.65, 4.5, -1.5], [2.85, 4.4, -1.7], 0.8, 15); str([-2.7, 3.7, -1.6], [2.9, 3.8, -1.8], 0.55, 14); str([-2.65, 4.5, -1.5], [-3.8, 4.1, 3.5], 0.5, 9); str([2.85, 4.4, -1.7], [3.9, 4.1, 3.5], 0.5, 9);
    add(S4, mergeGeometries(wires.map(g => { g.deleteAttribute('uv'); setQ(g, () => [0, 0]); return paint(g, [0.02, 0.02, 0.02]); })), M.cloth).castShadow = false;
    for (let i = 0; i < 9; i++) { const a = (i / 8 - 0.5) * 2.5; bulbs.push([Math.sin(a) * 2.3, 0.16, Math.cos(a) * 1.75]); }
    const bm = new THREE.ShaderMaterial({ uniforms: U, vertexShader: 'varying vec3 n; varying float s; uniform float uT; void main(){ s = .82 + .18 * sin(uT * 1.6 + instanceMatrix[3].x * 5.); n = normalMatrix * mat3(instanceMatrix) * normal; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec3 n; varying float s; void main(){ float f = normalize(n).z; gl_FragColor = vec4(mix(vec3(1.5,.55,.12), vec3(5.2,3.2,1.25), f * f) * s, 1.); }' }); inst(S4, new THREE.SphereGeometry(0.062, 14, 10), bm, bulbs.map(b => [...b, 0, 1]), false).receiveShadow = false;
    const gm = additive('void main(){ float r = length(u * 2. - 1.); gl_FragColor = vec4(vec3(.95,.48,.14) * pow(max(1. - r, 0.), 3.) * .42, 1.); }'), hm = new THREE.Mesh(mergeGeometries(bulbs.map(b => new THREE.PlaneGeometry(0.9, 0.9).translate(...b))), gm); hm.renderOrder = 5; hm.frustumCulled = false; S4.add(hm);
    const cp = new THREE.PlaneGeometry(1.0, 11, 12, 90); cp.rotateX(-PI / 2); { const p = cp.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setXYZ(i, x + 0.05 * Math.sin(z * 1.3), 0.03 + 0.035 * fb2(x * 3 + 9, z * 1.6 + 9), z); } } cp.computeVertexNormals(); cp.deleteAttribute('uv'); setQ(cp, (x, y, z, i) => [i % 13 / 12 - 0.5, 1]); paint(cp, [1, 1, 1]); add(S4, cp, M.cloth, 0.1, 0, 6.3, 0.03).castShadow = false;
    for (const [x, z, ry, sd] of [[-1.75, 1.95, 0.35, 4], [1.85, 2.05, -0.3, 5]]) { const o = add(S4, logGeo(0.17, 1.5, sd), M.log, x, -0.02, z, ry); for (const a of [-0.42, -0.12, 0.2]) { const p = V3(a, 0, 0).applyAxisAngle(V3(0, 1, 0), ry).add(o.position); cubes(S4, p.x, topOf(o, p.x, p.z) - 0.012, p.z, 0.18, [[0, 0, 0, a * 2 + ry]]); } }
  }
  const sb = beamM([1.0, 0.72, 0.38], 0.22); beam(S4, [-3.3, 6.6, -0.6], [-0.45, 0.6, -0.5], 0.12, 1.15, sb); beam(S4, [3.4, 6.6, -0.6], [1.05, 0.5, -0.5], 0.12, 0.95, sb);

  // soft contact shadows under the cubes that move
  const blobM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, vertexShader: 'varying vec2 u; void main(){ u = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 u; void main(){ gl_FragColor = vec4(.004, .005, .006, .78 * smoothstep(1., .35, length(u))); }' }), blobG = new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2);
  const blob = (parent, s, y) => { const o = new THREE.Mesh(blobG, blobM); o.scale.setScalar(s); o.position.y = y; o.renderOrder = 1; parent.add(o); return o; };
  const cubeB = blob(slope, CS * 1.75, 0.006), ballB = blob(slope, CS * 1.25, 0.006), trailB = trail.map(q => { const o = blob(S2, DS * 1.8, 0.012); o.position.x = q.e.x; o.position.z = q.e.z; return o; });

  // ---------- light per shot: key, rim, fill, haze glow, warmth, pool of light, dimming outside it, haze ----------
  const A = [0.36, 0.52, 0.80], B = [0.16, 0.13, 0.09], LOOK = [
    { k: [0.78, 0.89, 1.0], kp: 4.6, kd: [-4.5, 8, 5.5], r: [1.0, 0.60, 0.28], rp: 4.0, rd: [5, 3.2, -5], a: A, b: B, f: 1.35, g: [-0.32, 0.14, -1], w: 0.1, p: [0, 0.5, -0.2, 2.3], d: 0.34, h: 0.038 },
    { k: [0.76, 0.88, 1.0], kp: 4.2, kd: [-3.5, 8, 6.5], r: [1.0, 0.60, 0.28], rp: 3.6, rd: [6, 3.5, -4], a: A, b: B, f: 1.35, g: [0.30, 0.12, -1], w: 0.1, p: [-0.3, 0.3, 0, 3.6], d: 0.35, h: 0.036 },
    { k: [0.76, 0.88, 1.0], kp: 4.3, kd: [-5, 8, 5], r: [1.0, 0.62, 0.30], rp: 3.8, rd: [5, 3.4, -5], a: A, b: B, f: 1.35, g: [-0.12, 0.12, -1], w: 0.15, p: [0.2, 0.3, 0.4, 4.0], d: 0.36, h: 0.036 },
    { k: [1.0, 0.80, 0.54], kp: 4.6, kd: [-4, 8, 7], r: [0.50, 0.72, 1.0], rp: 4.2, rd: [4, 4.5, -5], a: [0.42, 0.50, 0.72], b: [0.26, 0.17, 0.09], f: 1.15, g: [0.0, 0.05, -1], w: 0.42, p: [0.1, 0.4, 0.3, 3.3], d: 0.30, h: 0.040 }];
  // the target point sits at screen pixel (sx, sy)
  const aim = (dist, el, az, x, y, z, sx, sy, t) => { const e = rad(el + 0.25 * Math.sin(t * 0.7)), a = rad(az + 0.4 * Math.sin(t * 0.5 + 1)); camera.position.set(x + dist * Math.cos(e) * Math.sin(a), y + dist * Math.sin(e), z + dist * Math.cos(e) * Math.cos(a)); camera.lookAt(x, y, z); camera.setViewOffset(W, H, W / 2 - sx, H / 2 - sy, W, H); camera.updateProjectionMatrix(); camera.updateMatrixWorld(); };

  function update(t) {
    const i = t < 3.45 ? 0 : t < 12 ? 1 : t < 23.2 ? 2 : 3, L = LOOK[i]; U.uT.value = t; [S1, S2, S3, S4].forEach((g, j) => { g.visible = i === j; });
    key.color.setRGB(...L.k); key.intensity = L.kp; key.target.position.set(L.p[0], 0.4, L.p[2]); key.position.set(...L.kd).multiplyScalar(1.6).add(key.target.position); key.target.updateMatrixWorld(); rim.color.setRGB(...L.r); rim.intensity = L.rp; rim.position.set(...L.rd); fill.color.setRGB(...L.a); fill.groundColor.setRGB(...L.b); fill.intensity = L.f * 1.6;
    U.uGlow.value.set(...L.g).normalize(); U.uWarm.value = L.w; U.uPool.value.set(...L.p); U.uDim.value = L.d; U.uFog.value = L.h; U.uBur.value = i === 1 ? 1 : 0;
    Object.assign(spot, { x: 0, y: 0, z: 0, yaw: 0, scale: 1, walk: 0, phase: 0, sniff: 0, wiggle: 0, sit: 0, visible: true });
    if (i === 0) {
      const k = esin(prog(t, -0.6, 3.9)); Object.assign(spot, { x: 0.02, y: 0.34, z: -1.75, /* stands on a rise hidden by the boulder */ yaw: 0.05 * Math.sin(t * 0.8), sniff: 0.12 * Math.sin(PI * prog(t, 1.9, 3)) }); aim(lerp(11.4, 9.4, k), lerp(13, 11.5, k), lerp(-5, 3, k), 0, 0.80, 0.4, 540, 1055, t);
    } else if (i === 1) {
      const s = run(t), u = clamp(s / LEN), p = path.getPointAt(u), d = path.getTangentAt(u), stop = smooth(6.45, 6.75, t) * (1 - smooth(7.0, 7.35, t)); Object.assign(spot, { x: p.x, z: p.z, yaw: Math.atan2(d.x, d.z), walk: vel(t), phase: s, wiggle: 0.75 * stop });
      const k = esin(prog(t, 3.3, 7.5)); aim(lerp(16.8, 15.3, k), lerp(9, 13, k), lerp(4, -5, k), lerp(-0.55, -0.14, k), 0.8, 0, 540, 985, t);
      trail.forEach((q, n) => { const o = trailM[n], a = t - q.t0; o.visible = a > 0; trailB[n].visible = a > 0.12; trailB[n].scale.setScalar(DS * 1.8 * esin(prog(a, 0.12, 0.36)) + 1e-4); if (!o.visible) return; const k = clamp(a / 0.16), g = DS / 2, h = prog(a, 0.16, 0.38), xz = esin(clamp(a / 0.38)); o.position.set(lerp(q.a.x, q.e.x, xz), a < 0.16 ? lerp(q.a.y, g, k * k) : g + 0.4 * h * (1 - h), lerp(q.a.z, q.e.z, xz)); o.rotation.set(q.rx * (1 - xz), q.ry + q.sp * (1 - xz), 0); o.scale.setScalar(DS * lerp(0.25, 1, esin(clamp(a / 0.13)))); });
    } else if (i === 2) {
      const s = 0.45 * esin(prog(t, 16.6, 17.9)), v = Math.sin(PI * prog(t, 16.6, 17.9)), tp = prog(t, 20.4, 21.6), turn = esin(tp), yaw = lerp(1.38, 1.02, turn), fw = 0.28 * turn;
      Object.assign(spot, { x: -1.42 + s * Math.sin(1.38) + fw * Math.sin(yaw), z: -0.08 + s * Math.cos(1.38) + fw * Math.cos(yaw), yaw, walk: Math.max(v, 0.6 * Math.sin(PI * tp)), phase: s + 0.4 * turn, sniff: esin(prog(t, 17.75, 18.25)) * (1 - esin(prog(t, 20.1, 20.6))) });
      const k = eio(prog(t, 20.45, 21.35)), d = esin(prog(t, 16.6, 20.6)); aim(lerp(lerp(15.6, 14.4, d), 10.9 - 0.3 * prog(t, 21, 23.4), k), lerp(10, 13, k), lerp(lerp(-5, 2, d), 3, k), lerp(-0.1, SL.x, k), lerp(0.75, SL.y + 0.12, k), lerp(0, SL.z, k), lerp(540, 650, k), lerp(980, 960, k), t);
      // both let go together: the round one rolls off the low edge into the grass, the flat one only slips a little
      const a = Math.max(0, t - 20.95), R = CS * 0.48, x0 = 0.10, edge = 0.98, c = 0.45, ae = Math.sqrt((edge - x0) / c), dt = a - ae; cube3.position.set(-0.52 + 0.07 * esin(prog(t, 20.95, 21.6)), CS * 0.492, 0.1); cube3.rotation.set(0, 0.22, 0);
      const bx = dt < 0 ? x0 + c * a * a : edge + 2 * c * ae * dt; let by = dt < 0 ? R : R - 2.6 * dt * dt; const wy = SL.y + bx * Math.sin(SL.a) + by * Math.cos(SL.a); if (wy < R) by += (R - wy) / Math.cos(SL.a);
      cubeB.position.x = cube3.position.x; cubeB.position.z = 0.1; ballB.position.x = bx; ballB.position.z = 0.1; ballB.visible = dt < 0; ballB.scale.setScalar(CS * 1.25 * smooth(0, -0.12, dt) + 1e-4);
      ball.position.set(bx, by, 0.1); ball.rotation.set(0.3, 0, -(bx - x0) / R);
    } else {
      Object.assign(spot, { x: ST.x, y: ST.y - 0.01, z: ST.z, yaw: 0.14, sit: 1 }); const k = esin(prog(t, 23, 30.6)); aim(lerp(18.6, 16.6, k), lerp(8, 6, k), lerp(-6, 4, k), 0.2, 1.5, 0, 540, 985, t);
    }
  }
  update(0);
  return { scene, camera, spot, update };
}
