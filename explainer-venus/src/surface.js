// The surface of Venus: the Sun rises over the WEST horizon (screen left) and sets in the EAST (screen right).
// World: camera near the origin looking down -z, y up, ground around y = 0. Everything is a function of t only.
import { THREE, TL, C, W, H, PI, TAU, clamp, lerp, prog, esin, eback, rng } from './core.js';
import { parse } from 'opentype.js';
import FONT from './unbounded-latin-800-normal.woff';

const FOV = 50, F = H / 2 / Math.tan(FOV * PI / 360);      // focal length in screen px
const HORIZON = 1165, PITCH = Math.atan((HORIZON - H / 2) / F), CAM_H = 0.87;
let ENV = null;
const LANDER_Z = -13.4, SIGN_Z = -8.9;
// screen px -> world direction, for the resting camera
const dirAt = (px, py) => new THREE.Vector3(px - W / 2, H / 2 - py, -F).normalize().applyAxisAngle(new THREE.Vector3(1, 0, 0), PITCH);
const sunPx = p => [W / 2 - 332 * Math.cos(PI * p), HORIZON + 62 - 462 * Math.sin(PI * p)];

// ---------- value noise on the CPU, for the terrain mesh ----------
const h2 = (x, y) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function n2(x, y) { const i = Math.floor(x), j = Math.floor(y); let a = x - i, b = y - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); return lerp(lerp(h2(i, j), h2(i + 1, j), a), lerp(h2(i, j + 1), h2(i + 1, j + 1), a), b); }
function fb2(x, y, o = 5) { let s = 0, a = 0.5; for (let i = 0; i < o; i++) { s += a * n2(x, y); x = x * 2.03 + 11.3; y = y * 2.03 + 5.7; a *= 0.5; } return s; }
const ridged = (x, y) => { let s = 0, a = 0.5; for (let i = 0; i < 4; i++) { const v = 1 - Math.abs(2 * n2(x, y) - 1); s += a * v * v; x = x * 2.1 + 3.1; y = y * 2.1 + 9.2; a *= 0.5; } return s; };
const smooth = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
function groundY(x, z) {
  const d = -z, side = Math.abs(x) / (2.6 + d * 0.12);
  const stage = 1 - smooth(0.7, 1.5, side) * 0.9;                       // calm floor where the lander and signs stand
  const near = (fb2(x * 0.55 + 4, z * 0.55, 5) - 0.47) * lerp(0.6, 0.15, stage) * lerp(0.12, 1, smooth(3.5, 9, d));
  const mid = smooth(17, 34, d) * (ridged(x * 0.06 + 2.3, z * 0.085 + 1.7) - 0.36) * 2.6;
  const far = smooth(40, 85, d) * (ridged(x * 0.022 + 7.3, z * 0.03) - 0.3) * 6;
  return near + mid + far;
}

// tileable fbm baked once into a texture (8 cells per tile): far cheaper per pixel than evaluating noise in the shader
function noiseTexture() {
  const N = 512, d = new Float32Array(N * N * 4), wrap = (i, p) => ((i % p) + p) % p;
  const pn = (x, y, per, s) => { const i = Math.floor(x), j = Math.floor(y); let a = x - i, b = y - j; a = a * a * a * (a * (a * 6 - 15) + 10); b = b * b * b * (b * (b * 6 - 15) + 10); const i0 = wrap(i, per) + s, i1 = wrap(i + 1, per) + s, j0 = wrap(j, per), j1 = wrap(j + 1, per); return lerp(lerp(h2(i0, j0), h2(i1, j0), a), lerp(h2(i0, j1), h2(i1, j1), a), b); };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) for (let c = 0; c < 2; c++) { let s = 0, a = 0.5, per = 8; for (let o = 0; o < 5; o++) { s += a * pn(x / N * per, y / N * per, per, 1000 * (c * 7 + o + 1)); a *= 0.5; per *= 2; } d[(y * N + x) * 4 + c] = s; }
  const at = (x, y) => d[(((y + N) % N) * N + ((x + N) % N)) * 4], k = N / 8 / 2;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const o = (y * N + x) * 4; d[o + 2] = (at(x + 1, y) - at(x - 1, y)) * k; d[o + 3] = (at(x, y + 1) - at(x, y - 1)) * k; }
  return dataTexture(d, N, 1);
}
function dataTexture(d, N, aniso) {
  const h = new Uint16Array(d.length); for (let i = 0; i < d.length; i++) h[i] = THREE.DataUtils.toHalfFloat(d[i]);
  const t = new THREE.DataTexture(h, N, N, THREE.RGBAFormat, THREE.HalfFloatType); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true; return t;
}
// cracked slabs, tileable every 9 cells. R, G = height gradient, B = distance to the crack, A = slab id
function slabTexture() {
  const N = 1024, P = 9, d = new Float32Array(N * N * 4), hgt = new Float32Array(N * N), w = i => ((i % P) + P) % P;
  const px = [], py = []; for (let j = 0; j < P; j++) for (let i = 0; i < P; i++) { px.push(0.1 + 0.8 * h2(i + 31, j + 5)); py.push(0.1 + 0.8 * h2(i + 77, j + 19)); }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N * P, v = y / N * P, ci = Math.floor(u), cj = Math.floor(v); let md = 9, mx = 0, my = 0, mi = 0, mj = 0, b = 9;
    for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) { const q = w(j) * P + w(i), rx = i + px[q] - u, ry = j + py[q] - v, dd = rx * rx + ry * ry; if (dd < md) { md = dd; mx = rx; my = ry; mi = i; mj = j; } }
    for (let j = mj - 2; j <= mj + 2; j++) for (let i = mi - 2; i <= mi + 2; i++) { const q = w(j) * P + w(i), ex = i + px[q] - u - mx, ey = j + py[q] - v - my, l = Math.sqrt(ex * ex + ey * ey); if (l > 1e-4) b = Math.min(b, (0.5 * (2 * mx + ex) * ex + 0.5 * (2 * my + ey) * ey) / l); }
    const o = (y * N + x) * 4, a = h2(w(mi) + 201, w(mj) + 3) - 0.5, c = h2(w(mi) + 401, w(mj) + 9) - 0.5; d[o + 2] = b; d[o + 3] = h2(w(mi) + 91, w(mj) + 63);
    hgt[y * N + x] = -(mx * a + my * c) * 0.15 * smooth(0, 0.055, b) - 0.05 * (1 - smooth(0, 0.055, b));
  }
  const at = (x, y) => hgt[((y + N) % N) * N + ((x + N) % N)], k = N / P / 2;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const o = (y * N + x) * 4; d[o] = (at(x + 1, y) - at(x - 1, y)) * k; d[o + 1] = (at(x, y + 1) - at(x, y - 1)) * k; }
  return dataTexture(d, N, 2);
}

// ---------- sky + haze shared by every material ----------
const U = { uN: { value: null }, uS: { value: null }, uSun: { value: new THREE.Vector3(0, 0.1, -1) }, uT: { value: 0 }, uDay: { value: 1 } };
const SKY = /* glsl */`
uniform vec3 uSun; uniform float uT, uDay; uniform sampler2D uN;
float tf(vec2 p){ return texture2D(uN, p * .125).r; } float tg(vec2 p){ return texture2D(uN, p * .125).g; }
vec3 skyGlow(vec3 d, float tight){                                          // tight = 0 for ground haze: the Sun must not shine through hills
  float e = max(d.y, 0.);
  vec3 c = mix(vec3(1.02,.40,.115), vec3(.72,.215,.075), smoothstep(0., .075, e));
  c = mix(c, vec3(.34,.072,.052), smoothstep(.06, .17, e));
  c = mix(c, vec3(.125,.026,.062), smoothstep(.15, .27, e));
  c = mix(c, vec3(.062,.018,.070), smoothstep(.26, .46, e));
  c *= mix(vec3(.74,.60,.80), vec3(1.), uDay);
  float a = max(dot(d, uSun), 0.), up = smoothstep(.315, .17, d.y);
  c += up * (vec3(.62,.22,.055) * pow(a, 34.) * .62 + tight * (vec3(1.,.44,.12) * pow(a, 230.) * .85 + vec3(1.,.62,.26) * pow(a, 1500.) * 1.1));
  return c;
}
vec3 skyBase(vec3 d){ return skyGlow(d, 1.); }
vec3 hazeCol(vec3 d){ return skyGlow(normalize(vec3(d.x, max(d.y, 0.) * .6 + .012, d.z)), .12); }
vec3 addHaze(vec3 col, vec3 wp, float k){
  vec3 v = wp - cameraPosition; float dist = length(v);
  float low = exp(-max(wp.y, 0.) * .55);                                  // mist pools in the low ground
  float f = 1. - exp(-pow(dist * k * (.55 + .6 * low), 1.35));
  return mix(col, hazeCol(v / dist) * .94, clamp(f, 0., 1.));
}
`;
// patch a standard/physical material: world position, haze, and optional extra fragment code
function hazy(mat, { head = '', color = '', normal = '', rough = '', k = 0.026 } = {}) {
  // every patched material shares this function's source, so three needs an explicit key to keep the programs apart
  mat.customProgramCacheKey = () => [head, color, normal, rough, k].join('|');
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, mat.userData.uniforms || {});
    s.vertexShader = 'varying vec3 vWP;\n' + s.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      vec4 wp4 = vec4(transformed, 1.);
      #ifdef USE_INSTANCING
        wp4 = instanceMatrix * wp4;
      #endif
      vWP = (modelMatrix * wp4).xyz;`);
    s.fragmentShader = 'varying vec3 vWP;\n' + SKY + head + '\n' + s.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + color)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + rough)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + normal)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>\n gl_FragColor.rgb = addHaze(gl_FragColor.rgb, vWP, ${k.toFixed(4)});`);
  };
  return mat;
}
const BUMP = /* glsl */`
vec3 bumpN(vec3 N, vec3 vp, float h){ vec3 a = dFdx(-vp), b = dFdy(-vp), r1 = cross(b, N), r2 = cross(N, a); float det = dot(a, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2); return normalize(abs(det) * N - g); }
`;
const ROCKY = 'uniform sampler2D uS; vec2 gGrad; float gDust;';

function groundMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0 });
  return hazy(m, {
    head: ROCKY,
    color: /* glsl */`
      vec3 wp = vWP; float gd = length(wp - cameraPosition);
      vec2 q = wp.xz + .30 * vec2(tf(wp.xz * .8), tg(wp.xz * .8));
      vec4 s1 = texture2D(uS, q * vec2(.62, .74) / 9.), s2 = texture2D(uS, (q.yx * 2.1 + 5.) / 9.);
      vec4 nf = texture2D(uN, wp.xz * 5.5 * .125), nh = texture2D(uN, wp.zx * 21. * .125);
      float soft = tf(wp.xz * .55 + 3.), fine = .6 * nf.r + .4 * nh.g;
      gDust = smoothstep(.40, .66, soft + .12 * (fine - .5));
      float f2 = smoothstep(13., 5., gd), c1 = smoothstep(.0, .034, s1.z), c2 = smoothstep(.0, .045, s2.z), crack = c1 * mix(1., c2, .8 * f2);
      vec3 basalt = mix(vec3(.060,.030,.024), vec3(.135,.052,.030), s1.w) * (.72 + .6 * fine);
      vec3 rust = mix(vec3(.205,.066,.024), vec3(.40,.155,.046), smoothstep(.3, .75, fine * .6 + s2.w * .4));
      vec3 g = mix(basalt, rust, .25 + .5 * fract(s1.w * 7.3) * smoothstep(.35,.6,soft));
      g = mix(g, vec3(.43,.185,.062) * (.75 + .5 * fine), gDust * .82);
      g *= mix(.16, 1., mix(crack, 1., gDust * .72));
      diffuseColor.rgb = g;
      gGrad = (s1.xy * vec2(.62, .74) * .85 + s2.yx * 2.1 * .30 * f2) * (1. - gDust * .6) + nf.ba * 5.5 * .014 + nh.ab * 21. * .0042 * f2;
    `,
    rough: 'roughnessFactor = mix(.80, 1., gDust);',
    normal: 'normal = normalize(normal - (viewMatrix * vec4(gGrad.x, 0., gGrad.y, 0.)).xyz);',
    k: 0.019,
  });
}
function buildGround() {
  const NX = 190, NZ = 230, pos = new Float32Array((NX + 1) * (NZ + 1) * 3), idx = [];
  for (let j = 0; j <= NZ; j++) {
    const z = -1.1 * Math.pow(130 / 1.1, j / NZ) + 0.6, half = 3 + -z * 0.52;
    for (let i = 0; i <= NX; i++) { const x = (i / NX * 2 - 1) * half, o = (j * (NX + 1) + i) * 3; pos[o] = x; pos[o + 1] = groundY(x, z); pos[o + 2] = z; }
  }
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + NX + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, groundMaterial()); m.receiveShadow = true; m.castShadow = false; m.frustumCulled = false; return m;
}

// ---------- distant volcanoes ----------
function range(z, seed, profile, k) {
  const N = 420, half = -z * 0.42, pos = [], up = [], idx = [];
  for (let i = 0; i <= N; i++) { const x = (i / N * 2 - 1) * half, y = profile(x / half, seed); pos.push(x, -4, z, x, y, z); up.push(0, y); if (i < N) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('top', new THREE.Float32BufferAttribute(up.map((v, i) => (i % 2 ? v : up[i + 1] || 0)), 1)); g.setIndex(idx);
  const m = new THREE.ShaderMaterial({ uniforms: { ...U, uK: { value: k } }, side: THREE.DoubleSide,
    vertexShader: 'attribute float top; varying float vTop; varying vec3 vP; void main(){ vTop = top; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: SKY + /* glsl */`uniform float uK; varying float vTop; varying vec3 vP;
      void main(){ vec3 v = normalize(vP - cameraPosition); float h = max(vTop, .001), dn = max(vTop - vP.y, 0.);
        float tex = tf(vec2(vP.x * .16, vP.y * .42) + uK * 40.), gul = tg(vec2(vP.x * .5 + tex * 2., vP.y * .13));
        vec3 rock = vec3(.085,.028,.026) * (.55 + 1.1 * gul);
        float a = max(dot(v, uSun), 0.); rock += vec3(1.,.36,.09) * pow(a, 90.) * smoothstep(1.6, 0., dn) * .55;  // lit crest near the Sun
        float mist = clamp(uK + (1. - uK) * exp(-max(vP.y, 0.) * .42) * .75 + .1 * (tex - .5), 0., 1.);
        gl_FragColor = vec4(mix(rock, hazeCol(v), mist), 1.); }` });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; return mesh;
}
const cone = (u, c, w, h, crater) => { const d = Math.abs(u - c) / w; if (d >= 1) return 0; const s = Math.pow(1 - d, 1.75) * h; return d < crater ? Math.min(s, Math.pow(1 - crater, 1.75) * h * (0.965 + 0.035 * Math.pow(d / crater, 2))) : s; };

// ---------- lettering ----------
const font = parse(FONT.buffer.slice(FONT.byteOffset, FONT.byteOffset + FONT.byteLength));
function wordGeometry(str, width) {
  const sp = new THREE.ShapePath();
  for (const c of font.getPath(str, 0, 0, 100).commands) {
    if (c.type === 'M') sp.moveTo(c.x, -c.y); else if (c.type === 'L') sp.lineTo(c.x, -c.y);
    else if (c.type === 'Q') sp.quadraticCurveTo(c.x1, -c.y1, c.x, -c.y); else if (c.type === 'C') sp.bezierCurveTo(c.x1, -c.y1, c.x2, -c.y2, c.x, -c.y);
    else if (sp.currentPath) sp.currentPath.closePath();
  }
  const g = new THREE.ExtrudeGeometry(sp.toShapes(false), { depth: 26, curveSegments: 10, bevelEnabled: true, bevelThickness: 2.4, bevelSize: 1.3, bevelSegments: 4 });
  g.computeBoundingBox(); const b = g.boundingBox, s = width / (b.max.x - b.min.x);
  g.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -b.max.z); g.scale(s, s, s); g.computeBoundingBox(); return g;
}
function sign(str, px) {
  const width = 238 / F * -SIGN_Z, face = hazy(new THREE.MeshPhysicalMaterial({ color: C.cream, roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.25, envMap: ENV, envMapIntensity: 0.22 }), { k: 0.012 });
  const edge = hazy(new THREE.MeshStandardMaterial({ color: '#8a4a2c', roughness: 0.6 }), { k: 0.012 });
  const m = new THREE.Mesh(wordGeometry(str, width), [face, edge]); m.castShadow = m.receiveShadow = true;
  const x = (px - W / 2) / F * -SIGN_Z; m.position.set(x, groundY(x, SIGN_Z) - 0.012, SIGN_Z); m.rotation.y = -x * 0.035; m.rotation.x = -0.05;
  const cream = new THREE.Color(C.cream), gold = new THREE.Color(C.gold), lit = new THREE.Color('#ffdfae'), hot = new THREE.Color('#ffb01f');
  return { mesh: m, set(k) { face.color.lerpColors(cream, gold, k); face.emissive.lerpColors(lit, hot, k); face.emissiveIntensity = lerp(0.62, 1.15, k); edge.emissive.set('#ff8a1e'); edge.emissiveIntensity = 0.5 * k; } };
}

// ---------- lander ----------
function lander() {
  const g = new THREE.Group(), head = new THREE.Group(), k = 0.02;
  const P = o => hazy(new THREE.MeshPhysicalMaterial({ roughness: 0.35, clearcoat: 0.7, clearcoatRoughness: 0.18, envMap: ENV, envMapIntensity: 0.32, ...o }), { k });
  const shell = P({ color: '#fff0da' }), dark = P({ color: '#2a2030', roughness: 0.5, metalness: 0.4 }), metal = P({ color: '#c9b7a6', metalness: 0.85, roughness: 0.32, clearcoat: 0 });
  const coral = P({ color: C.day }), teal = P({ color: C.year, emissive: C.year, emissiveIntensity: 0.25, side: THREE.DoubleSide }), glass = P({ color: '#0a0b16', roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 0.8 });
  const glow = c => new THREE.MeshBasicMaterial({ color: c });
  const add = (p, geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; p.add(m); return m; };
  const rod = (p, a, b, r, mat) => { const d = b.clone().sub(a), m = add(p, new THREE.CylinderGeometry(r, r * 1.15, d.length(), 14), mat); m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); return m; };
  // legs: two in front, one behind
  for (const a of [PI * 0.5 - 0.95, PI * 0.5 + 0.95, -PI * 0.5]) {
    const o = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), at = (r, y) => o.clone().multiplyScalar(r).setY(y), foot = at(0.62, 0.035);
    rod(g, at(0.62, 0.05), at(0.44, 0.44), 0.022, metal); rod(g, at(0.44, 0.42), at(0.27, 0.62), 0.036, dark); rod(g, at(0.53, 0.25), at(0.16, 0.42), 0.014, metal);
    add(g, new THREE.CylinderGeometry(0.085, 0.115, 0.05, 24), metal, foot.x, 0.028, foot.z); add(g, new THREE.SphereGeometry(0.043, 16, 12), dark, 0, 0, 0).position.copy(at(0.44, 0.43));
  }
  add(g, new THREE.CylinderGeometry(0.2, 0.14, 0.16, 32), dark, 0, 0.44, 0);
  g.add(head); head.position.y = 0.76;
  const prof = [[0, -0.27], [0.2, -0.265], [0.33, -0.22], [0.405, -0.12], [0.42, 0], [0.40, 0.12], [0.33, 0.225], [0.2, 0.285], [0, 0.3]].map(p => new THREE.Vector2(...p));
  add(head, new THREE.LatheGeometry(new THREE.SplineCurve(prof).getPoints(48), 64), shell);
  const belt = add(head, new THREE.TorusGeometry(0.415, 0.026, 14, 72), coral, 0, -0.105, 0); belt.rotation.x = PI / 2;
  for (let i = 0; i < 9; i++) { const a = i / 9 * TAU + 0.35; if (Math.sin(a) > 0.55) continue; add(head, new THREE.SphereGeometry(0.016, 10, 8), metal, 0.345 * Math.cos(a), 0.2, 0.345 * Math.sin(a)); }
  // eye-like camera
  const eye = new THREE.Group(); head.add(eye); eye.position.set(0, 0.045, 0.335);
  const barrel = add(eye, new THREE.CylinderGeometry(0.205, 0.225, 0.13, 48), dark); barrel.rotation.x = PI / 2;
  add(eye, new THREE.TorusGeometry(0.19, 0.027, 16, 56), metal, 0, 0, 0.066);
  const lens = add(eye, new THREE.SphereGeometry(0.178, 48, 32), glass, 0, 0, 0.028); lens.scale.z = 0.62;
  const iris = add(eye, new THREE.TorusGeometry(0.088, 0.014, 12, 48), glow(new THREE.Color(C.year).multiplyScalar(2.3)), 0, 0, 0.124); iris.castShadow = false;
  const g1 = add(eye, new THREE.SphereGeometry(0.03, 16, 12), glow(new THREE.Color(1.9, 1.7, 1.5)), -0.062, 0.066, 0.118); g1.scale.z = 0.3; g1.castShadow = false;
  const g2 = add(eye, new THREE.SphereGeometry(0.014, 12, 10), glow(new THREE.Color(1.3, 1.15, 1)), 0.052, -0.05, 0.124); g2.scale.z = 0.3; g2.castShadow = false;
  // antenna, dish, flag
  rod(head, new THREE.Vector3(-0.15, 0.26, 0), new THREE.Vector3(-0.21, 0.6, 0), 0.0125, metal);
  const lampMat = glow(new THREE.Color(1, 0.3, 0.2)), lamp = add(head, new THREE.SphereGeometry(0.036, 20, 14), lampMat, -0.213, 0.62, 0);
  rod(head, new THREE.Vector3(0.14, 0.27, 0), new THREE.Vector3(0.14, 0.74, 0), 0.0125, metal);
  const flagGeo = new THREE.PlaneGeometry(0.3, 0.185, 20, 8); flagGeo.translate(0.15, 0, 0); const flat = flagGeo.attributes.position.array.slice();
  const flag = add(head, flagGeo, teal, 0.15, 0.645, 0);
  return { group: g, update(t, look) {
    head.rotation.set(-0.05 - 0.05 * Math.sin(t * 2.1), look * 0.5, 0.03 * Math.sin(t * 3)); head.position.y = 0.76 + 0.008 * Math.sin(t * 4);
    const b = 0.5 + 0.5 * Math.sin(t * 9); lampMat.color.setRGB(0.5 + 4.2 * b, 0.12 + 0.7 * b, 0.08 + 0.4 * b);
    const a = flagGeo.attributes.position; for (let i = 0; i < a.count; i++) { const x = flat[i * 3], u = x / 0.3; a.setZ(i, u * 0.055 * Math.sin(t * 7 - u * 5)); a.setY(i, flat[i * 3 + 1] * (1 - 0.12 * u) - 0.012 * u * u); } a.needsUpdate = true; flagGeo.computeVertexNormals();
    lens.rotation.y = 0;
  } };
}

// ---------- scattered rocks ----------
function rocks() {
  const out = [], r = rng(77), mat = hazy(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88 }), {
    head: BUMP + 'float gR;', color: 'gR = .5 * (tf(vWP.xy * 9.) + tg(vWP.zy * 9.)); float gB = .5 * (tg(vWP.xz * 2.2) + tf(vWP.zy * 2.2)); diffuseColor.rgb = mix(vec3(.062,.03,.024), vec3(.30,.115,.042), smoothstep(.35,.7,gB)) * (.6 + .8 * gR);',
    normal: 'normal = bumpN(normal, vViewPosition, gR * .035);', k: 0.019 });
  const V = 3, per = 90, dummy = new THREE.Object3D();
  for (let v = 0; v < V; v++) {
    const g = new THREE.IcosahedronGeometry(1, 4), p = g.attributes.position, s = 13 + v * 31;
    const cuts = Array.from({ length: 9 }, () => { const a = r() * TAU, z = r() * 2 - 1, q = Math.sqrt(1 - z * z); return [new THREE.Vector3(q * Math.cos(a), z, q * Math.sin(a)), 0.52 + r() * 0.3]; });
    const q = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) { q.fromBufferAttribute(p, i); for (const [n, d] of cuts) { const k = q.dot(n) - d; if (k > 0) q.addScaledVector(n, -k * 0.93); } q.multiplyScalar(1 + 0.16 * (fb2(q.x * 2.4 + s, q.y * 2.4 + q.z * 1.7, 3) - 0.45)); p.setXYZ(i, q.x, q.y * 0.74, q.z); }
    g.computeVertexNormals();
    const m = new THREE.InstancedMesh(g, mat, per); m.castShadow = m.receiveShadow = true; m.frustumCulled = false;
    for (let i = 0; i < per; i++) {
      let x, z, sz, ok = false;
      for (let tr = 0; tr < 40 && !ok; tr++) {
        const d = 2.6 + 34 * Math.pow(r(), 1.7); z = -d; x = (r() * 2 - 1) * (0.5 + d * 0.33); sz = (0.025 + 0.13 * Math.pow(r(), 3.2)) * (0.7 + d * 0.075);
        const px = W / 2 + x / d * F, py = HORIZON + CAM_H / d * F, reach = sz / d * F;
        const inSign = d < 10.5 && py - reach * 1.6 < 1385 && py > 1240 && (px < 380 || px > 700), inLander = Math.abs(px - 540) < 150 + reach && py > 1215 && py < 1400;
        ok = !inSign && !inLander && !(py > 1400 && sz > 0.075);
      }
      dummy.position.set(x, groundY(x, z) + sz * 0.22, z); dummy.rotation.set((r() - 0.5) * 0.7, r() * TAU, (r() - 0.5) * 0.7); dummy.scale.set(sz * (0.8 + r() * 0.6), sz * (0.7 + r() * 0.6), sz * (0.8 + r() * 0.6)); if (!ok) dummy.scale.setScalar(0.0001);
      dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix);
    }
    out.push(m);
  }
  return out;
}

export function makeSurface({ envMap }) {
  const scene = new THREE.Scene(); U.uN.value = U.uN.value || noiseTexture(); U.uS.value = U.uS.value || slabTexture(); ENV = envMap; // reflections only on the lander and the signs
  const camera = new THREE.PerspectiveCamera(FOV, W / H, 0.1, 900);

  // sky dome with cloud decks and the hazy Sun
  const sky = new THREE.Mesh(new THREE.SphereGeometry(600, 48, 32), new THREE.ShaderMaterial({ uniforms: U, side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: SKY + /* glsl */`varying vec3 vD;
      float deck(vec3 d, float k, float sp, float seed){ vec2 q = d.xz / (d.y + .055); q.x += sp * uT; vec2 p = q * vec2(.9, 1.35) * k + seed; return tf(p + .8 * tg(p * .45 + 3.)); }
      void main(){
        vec3 d = normalize(vD); vec3 c = skyBase(d); float e = d.y, a = max(dot(d, uSun), 0.), ang = acos(min(a, 1.));
        float hi = smoothstep(.46, .74, deck(d, 1.05, .10, 1.)) * smoothstep(.50, .24, e) * smoothstep(.0, .06, e);
        float lo = smoothstep(.44, .70, deck(d, 1.9, -.17, 6.)) * smoothstep(.25, .10, e) * smoothstep(-.01, .03, e);
        float near = pow(a, 55.) * smoothstep(.33, .18, e), wide = pow(a, 9.);
        // cloud bodies go dusky; the side facing the Sun lights up
        c = mix(c, c * vec3(.56,.50,.60) + vec3(.62,.20,.05) * near * .55, hi * .72);
        c = mix(c, c * vec3(.60,.50,.52) + vec3(.95,.36,.10) * near * .55, lo * .70);
        c += vec3(1.,.42,.13) * (hi * (1. - hi) + lo * (1. - lo)) * (near * .85 + wide * .05) * smoothstep(.34, .2, e);
        float veil = 1. - .50 * lo - .34 * hi, dv = 1. - .74 * lo - .50 * hi;
        float disc = smoothstep(.0305, .0265, ang);
        c += (vec3(4.2,1.85,.48) * disc * mix(.62, 1., smoothstep(.031, .006, ang)) * dv + vec3(1.5,.60,.15) * exp(-ang * 26.) * .8 * veil) * mix(.62, 1., uDay) * smoothstep(-.02, .05, uSun.y + .02);
        gl_FragColor = vec4(c, 1.);
      }` }));
  sky.renderOrder = 9; sky.frustumCulled = false; scene.add(sky);

  const far = [range(-240, 1, (u, s) => 0.8 + 20 * cone(u, 0.03, 0.47, 1, 0.075) + 2.2 * fb2(u * 9 + s, 3, 5), 0.66),
    range(-150, 2, (u, s) => 0.2 + 12.5 * (cone(u, 0.63, 0.32, 1, 0.075) + cone(u, -0.70, 0.40, 0.86, 0.07)) + 2.2 * fb2(u * 13 + s * 9, 7, 5) * (0.5 + 0.5 * Math.abs(u)), 0.42),
    range(-104, 3, (u, s) => 0.2 + 3.6 * ridged(u * 3.1 + s, 4.4) + 2.2 * fb2(u * 21 + s, 1, 5), 0.22)]; far.forEach((m, i) => { m.renderOrder = 8 - i; scene.add(m); });
  const ground = buildGround(); ground.renderOrder = 3; scene.add(ground); for (const m of rocks()) scene.add(m);

  const west = sign('WEST', 228), east = sign('EAST', 866); scene.add(west.mesh, east.mesh);
  const L = lander(), LX = 0; L.group.position.set(LX, groundY(LX, LANDER_Z) - 0.01, LANDER_Z); L.group.scale.setScalar(1.03); L.group.rotation.y = -0.12; scene.add(L.group);

  // beads left behind along the Sun's path
  const NB = 25, bead = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshBasicMaterial({ color: 0xffffff }), NB), BD = 88; bead.frustumCulled = false; scene.add(bead);
  const beads = Array.from({ length: NB }, (_, i) => { const p = 0.055 + 0.89 * i / (NB - 1); return { p, at: dirAt(...sunPx(p)).multiplyScalar(BD).add(new THREE.Vector3(0, CAM_H, 0)) }; });
  const o3 = new THREE.Object3D(), bc = new THREE.Color();

  // drifting ash catching the light
  const ND = 150, dr = rng(9), dust = Array.from({ length: ND }, () => [dr(), dr(), dr(), dr()]), dp = new Float32Array(ND * 3), dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dp, 3)); dg.setAttribute('s', new THREE.BufferAttribute(new Float32Array(dust.map(q => 0.5 + q[3])), 1));
  const ash = new THREE.Points(dg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...U, uPx: { value: (window.SCALE || 1) } },
    vertexShader: 'attribute float s; uniform float uPx; varying float vA; void main(){ vec4 m = modelViewMatrix * vec4(position, 1.); gl_PointSize = clamp(26. * s * uPx / -m.z, 1.5, 9. * uPx); vA = s * smoothstep(1.2, 3., -m.z); gl_Position = projectionMatrix * m; }',
    fragmentShader: 'varying float vA; void main(){ float r = length(gl_PointCoord - .5); gl_FragColor = vec4(vec3(1.,.55,.24) * smoothstep(.5, .1, r) * .38 * vA, 1.); }' })); ash.frustumCulled = false; scene.add(ash);

  // lights: a cheated key light that swings wider than the visible Sun so the shadows sweep the ground
  const key = new THREE.DirectionalLight('#ffb066', 5); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0006; key.shadow.normalBias = 0.02; key.shadow.radius = 3.5;
  Object.assign(key.shadow.camera, { left: -7.5, right: 7.5, top: 8, bottom: -8, near: 1, far: 60 }); key.target.position.set(0, 0, -9.5); scene.add(key, key.target);
  const fill = new THREE.DirectionalLight('#ff9a78', 0.95); fill.position.set(-1.5, 2.6, 5); scene.add(fill);
  const hemi = new THREE.HemisphereLight('#ff9a52', '#4a1626', 0.75); scene.add(hemi);

  function update(t) {
    const p = esin(prog(t, ...TL.sunArc)), alt = Math.sin(PI * p), day = Math.pow(alt, 0.7);
    U.uT.value = t; U.uDay.value = day; U.uSun.value.copy(dirAt(...sunPx(p)));
    const push = prog(t, 22, 25.6);
    camera.position.set(0.055 * Math.sin((t - 23.75) * 0.9), CAM_H + 0.03 * Math.sin(t * 0.8), 0.42 - 0.72 * push);
    camera.rotation.set(PITCH, -0.002 * Math.sin((t - 23.75) * 0.9), 0.004 * Math.sin(t * 0.7));
    const az = Math.cos(PI * p); key.position.set(-az * 13, 5.4 + 3.4 * alt, -9.5 - 13.5); key.intensity = 5.4 + 1.1 * day; key.color.setRGB(1, lerp(0.42, 0.62, day), lerp(0.16, 0.32, day));
    hemi.intensity = 0.34 + 0.16 * day; fill.intensity = 0.5 + 0.16 * day;
    const glowW = (1 - prog(p, 0.30, 0.46)) * prog(t, 22.6, 22.9), glowE = prog(p, 0.56, 0.74);
    west.set(glowW); east.set(glowE); L.update(t, -0.9 * az);
    beads.forEach((b, i) => { const k = clamp((p - b.p - 0.045) / 0.05), s = k > 0 ? eback(k) * 0.29 : 0.0001; o3.position.copy(b.at); o3.scale.setScalar(s); o3.updateMatrix(); bead.setMatrixAt(i, o3.matrix); const f = 1 + 1.3 * Math.exp(-(p - b.p) * 9); bead.setColorAt(i, bc.setRGB(2.3 * f, 1.42 * f, 0.56 * f)); });
    bead.instanceMatrix.needsUpdate = true; bead.instanceColor.needsUpdate = true;
    dust.forEach(([a, b, c, e], i) => { const z = -2.2 - 13 * a, w = 1 + -z * 0.34; dp[i * 3] = (((b + t * (0.012 + 0.02 * e)) % 1) * 2 - 1) * w; dp[i * 3 + 1] = 0.05 + c * (0.7 - z * 0.12) + 0.05 * Math.sin(t * 1.3 + i); dp[i * 3 + 2] = z; }); dg.attributes.position.needsUpdate = true;
  }
  update(23.75);
  return { scene, camera, update, project(v) { camera.updateMatrixWorld(); const q = v.clone().project(camera); return [(q.x + 1) * W / 2, (1 - q.y) * H / 2]; }, parts: { west: west.mesh, east: east.mesh, lander: L.group } };
}
