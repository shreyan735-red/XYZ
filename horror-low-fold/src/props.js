// LOW FOLD props: hero objects, the 14 mirrors with true reflections, and the house furniture. Every item is built at the origin facing +z.
// One patched material draws everything here: each vertex carries colour, part-space position (for grain and wear) and [roughness, metalness, kind, wear].
import { THREE, NOISE, rng, clamp, lerp, esin, PI, TAU } from './core.js';
import { ROOMS, WALL, X0, X1, Z0, Z1, Y0, Y1, DOORWAY, DOORWAYS, WINDOWS, FURNITURE, MIRRORS, SEAT_EYE, SCANNER_H, mirrorNormal } from './plan.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { strokeText } from './notebook.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
// ---------- the prop material ----------
export const K = { plain: 0, wood: 1, metal: 2, cloth: 3, enamel: 4, paint: 5, rust: 6, cushion: 7, ticking: 8, slate: 9, chrome: 10 };
export function propMaterial({ dust = 0.5 } = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 });
  m.userData.u = { uDust: { value: dust } };
  m.customProgramCacheKey = () => 'lf-prop-7';
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, m.userData.u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aP; attribute vec4 aM; varying vec3 vP; varying vec4 vM; varying float vUp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = aP; vM = aM; vUp = normalize(mat3(modelMatrix) * objectNormal).y;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vP; varying vec4 vM; varying float vUp; uniform float uDust; float gR, gMe, fw;
      ${NOISE}
      const mat3 RT = mat3(.36, .48, -.8, -.8, .6, 0., .48, .64, .6);
      float nz(vec3 p, float f){ return mix(.5, vnoise(RT * p * f), clamp(1.6 - fw * f * 1.6, 0., 1.)); }
      float patchy(vec3 p, float f){ vec3 q = RT * p * f; q += (vec3(vnoise(q * 1.7 + 4.), vnoise(q * 1.7 + 14.), vnoise(q * 1.7 + 24.)) - .5) * 1.1; return vnoise(q) * .5 + vnoise(RT * q * 2.3 + 3.) * .3 + vnoise(q.zxy * 5.1) * .2; } // lattice-free blotches, about .2 to .8
      float nz3(vec3 p, vec3 f){ return mix(.5, vnoise(p * f), clamp(1.6 - fw * max(f.x, f.z) * 1.6, 0., 1.)); }
      float hgt(vec3 p, float k){ // surface relief in metres
        if (k < .5) return nz(p, 700.) * .00005 + nz(p, 60.) * .0001;
        if (k < 1.5) return nz3(p, vec3(420., 14., 420.)) * .00016 + nz3(p, vec3(90., 5., 90.)) * .00028;
        if (k < 2.5) return nz(p, 40.) * .00006 + nz3(p, vec3(900., 40., 900.)) * .000015;
        if (k < 3.5) return nz(p, 900.) * .00024 + nz(p, 26.) * .0014;
        if (k < 4.5) return nz(p, 30.) * .00012;
        if (k < 5.5) return nz3(p, vec3(520., 22., 520.)) * .00009 + nz(p, 34.) * .00035 + 0.;
        if (k < 6.5) return nz(p, 330.) * .00025 + nz(p, 60.) * .0007;
        if (k < 7.5) return nz(p, 800.) * .00012 + nz(p, 34.) * .0016;
        if (k < 8.5) return nz(p, 700.) * .00012 + nz(p, 11.) * .004;
        if (k < 9.5) return nz3(p, vec3(60., 300., 60.)) * .0012 + nz(p, 240.) * .0003;
        return nz(p, 90.) * .00003; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      vec3 px = dFdx(vP), py = dFdy(vP); fw = max(length(px), length(py)) * .7; float k = floor(vM.z + .5), w = vM.w; vec3 b = diffuseColor.rgb; gR = vM.x; gMe = vM.y;
      vec3 bp = RT * vP * 5. + 3.; float big = vnoise(bp) * .53 + vnoise(bp * 2.03 + 17.1) * .28 + vnoise(bp * 4.1 + 5.) * .16, mid = nz(vP, 38.);
      if (k < .5) { b *= .84 + .32 * mid; gR += (big - .5) * .3; b = mix(b, b * 1.45 + .02, w * smoothstep(.5, .8, patchy(vP, 40.)) * .7); }
      else if (k < 1.5) { float warp = nz3(vP, vec3(9., 1.6, 9.)); float ring = .5 + .5 * sin((vP.x * 1.1 + vP.z * .8) * 210. + warp * 26.); ring = mix(.5, ring, clamp(1.4 - fw * 90., 0., 1.));
        float fine = nz3(vP, vec3(380., 9., 380.)); b *= .62 + .34 * ring * .7 + .5 * fine; b *= .74 + .5 * big; b = mix(b, b * .9 + vec3(.115, .08, .048) * (.7 + .5 * fine), w); b *= 1. - .34 * smoothstep(.40, .75, patchy(vP * vec3(1., .3, 1.) + 5., 9.)) * (1. - w); gR = mix(gR + (fine - .5) * .22, .36, w); }
      else if (k < 2.5) { float sm = smoothstep(.35, .7, big); gR += (mid - .5) * .14 + sm * .14; b *= .82 + .3 * mid; float tar = smoothstep(.45, .72, patchy(vP, 24.)) * w; b = mix(b, vec3(.10, .065, .04), tar * .85); gMe *= 1. - .7 * tar; gR += tar * .3; }
      else if (k < 3.5) { b *= .74 + .5 * big; b *= .8 + .4 * nz(vP, 640.); b = mix(b, b * 1.35 + .03, w * .7); gR = mix(gR, .62, w * .6); }
      else if (k < 4.5) { float gr = smoothstep(.40, .74, patchy(vP * vec3(1., .5, 1.) + 21., 6.) * .7 + big * .3); b = mix(b, b * vec3(.55, .45, .31), gr * (.25 + w * .75)); float chip = smoothstep(.775, .79, patchy(vP + 2., 24.) + (w - .5) * .07 + (big - .5) * .14); b = mix(b, vec3(.060, .038, .026) * (.6 + .8 * mid), chip); b *= 1. - .25 * smoothstep(.72, .775, patchy(vP + 2., 24.)) * w; gR = mix(gR + gr * .3, .85, chip); float run = nz3(vP, vec3(46., 3., 46.)); b *= mix(1., .62 + .5 * run, w * .6); }
      else if (k < 5.5) { float c = patchy(vP + 7.7, 24.) + (w - .5) * .22 + (big - .5) * .5; float chip = smoothstep(.70, .715, c); b *= 1. - .3 * smoothstep(.67, .70, c) * (1. - chip); b *= .8 + .36 * big; b = mix(b, b * vec3(.55, .47, .36), smoothstep(.42, .72, patchy(vP * vec3(1., .45, 1.) + 11., 5.)) * .55); float fine = nz3(vP, vec3(380., 9., 380.)); b = mix(b, vec3(.19, .125, .075) * (.5 + fine), chip); gR = mix(gR + (mid - .5) * .2, .85, chip); }
      else if (k < 6.5) { float ru = smoothstep(.56 - w * .22, .80 - w * .16, patchy(vP, 42.)); b = mix(b * (.75 + .5 * mid), mix(vec3(.050, .024, .013), vec3(.105, .052, .026), nz(vP, 210.)), ru); gMe *= 1. - ru; gR = mix(gR, .95, ru); }
      else if (k < 7.5) { vec2 q = vP.xz * 62.; vec2 gq = abs(fract(q) - .5); vec2 st = smoothstep(vec2(.23), vec2(.27), gq); float aa = clamp(1.5 - fw * 90., 0., 1.); st = mix(vec2(.5), st, aa); b = mix(b, vec3(.40, .335, .235), (st.x + st.y) * .33); b *= .8 + .35 * nz(vP, 700.); b *= .66 + .6 * big; float sh = smoothstep(.17, .05, length(vP.xz * vec2(1., 1.1))); b = mix(b, b * .72 + vec3(.012, .009, .006), sh * w); gR = mix(gR, .34, sh * w); }
      else if (k < 8.5) { float q = abs(fract(vP.x * 17.) - .5); float st = smoothstep(.40, .425, q) + smoothstep(.02, .0, abs(q - .33)) * .8; st *= clamp(1.4 - fw * 60., 0., 1.); b = mix(b, vec3(.09, .105, .15), clamp(st, 0., 1.) * .75); b *= .7 + .55 * big; float stain = smoothstep(.56, .6, nz(vP + 1., 4.2)) * (.55 + .45 * smoothstep(.62, .595, nz(vP + 1., 4.2))); b = mix(b, b * vec3(.62, .46, .28), stain * .75); }
      else if (k < 9.5) { b *= .62 + .7 * nz3(vP, vec3(40., 200., 40.)) * .5 + .4 * big; float li = smoothstep(.56, .62, patchy(vP, 26.)); b = mix(b, vec3(.24, .25, .19), li * w); gR = mix(gR, .95, li); }
      else { float pit = smoothstep(.62, .70, patchy(vP, 90.) + w * .07); b = mix(b * (.9 + .15 * mid), vec3(.13, .085, .05), pit); gMe *= 1. - .8 * pit; gR += pit * .6 + (mid - .5) * .08; }
      float du = uDust * smoothstep(.45, .95, vUp) * (.45 + .75 * big) * (k > 6.5 && k < 7.5 ? .25 : 1.); b = mix(b, vec3(.235, .22, .195), clamp(du, 0., .8) * .62); gR = mix(gR, .95, clamp(du, 0., 1.) * .7); gMe *= 1. - clamp(du, 0., 1.) * .6;
      diffuseColor.rgb = max(b, 0.);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(gR, .07, 1.);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = clamp(gMe, 0., 1.);')
      .replace('#include <normal_fragment_maps>', `{ float h0 = hgt(vP, k); vec2 dh = clamp(vec2(hgt(vP + px, k) - h0, hgt(vP + py, k) - h0), -.004, .004); vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1); normal = normalize(abs(det) * normal - sign(det) * (dh.x * r1 + dh.y * r2)); }`);
  };
  return m;
}
let _shared; const sharedMat = () => (_shared = _shared || propMaterial());

// ---------- geometry kit ----------
const col = c => new THREE.Color(c);
const MT = (c, r, m, k, w = 0.3) => ({ c: col(c), r, m, k, w });
export class Kit {
  constructor(seed = 1) { this.g = []; this.r = rng(seed); this.st = [new THREE.Matrix4()]; }
  push(p = [0, 0, 0], yaw = 0, rx = 0, rz = 0, s = 1) { this.st.push(this.st.at(-1).clone().multiply(new THREE.Matrix4().compose(V(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, yaw, rz, 'YXZ')), V(s, s, s)))); return this; }
  pop() { this.st.pop(); return this; }
  add(geo, m, { p = [0, 0, 0], r = [0, 0, 0], q = null, s = [1, 1, 1], grain = 'y', wf = null, off = true } = {}) {
    const n = geo.attributes.position.count, P = geo.attributes.position, aP = new Float32Array(n * 3), aM = new Float32Array(n * 4), C = new Float32Array(n * 3), o = off ? [this.r() * 9, this.r() * 9, this.r() * 9] : [0, 0, 0], sh = off ? 0.9 + this.r() * 0.2 : 1;
    if (!geo.index) { const ix = new Uint32Array(n); for (let i = 0; i < n; i++) ix[i] = i; geo.setIndex(new THREE.BufferAttribute(ix, 1)); }
    for (let i = 0; i < n; i++) {
      const x = P.getX(i) * s[0], y = P.getY(i) * s[1], z = P.getZ(i) * s[2], a = grain === 'x' ? [y, x, z] : grain === 'z' ? [x, z, y] : [x, y, z];
      for (let j = 0; j < 3; j++) aP[i * 3 + j] = a[j] + o[j];
      aM[i * 4] = m.r; aM[i * 4 + 1] = m.m; aM[i * 4 + 2] = m.k; aM[i * 4 + 3] = wf ? wf(x, y, z) : m.w; C[i * 3] = m.c.r * sh; C[i * 3 + 1] = m.c.g * sh; C[i * 3 + 2] = m.c.b * sh;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', P.clone()); g.setAttribute('normal', geo.attributes.normal.clone()); g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.setAttribute('aP', new THREE.BufferAttribute(aP, 3)); g.setAttribute('aM', new THREE.BufferAttribute(aM, 4)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(geo.index.array), 1));
    g.applyMatrix4(this.st.at(-1).clone().multiply(new THREE.Matrix4().compose(V(...p), q || new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), V(...s)))); this.g.push(g); return this;
  }
  box(w, h, d, m, p, o = {}) { return this.add(new RoundedBoxGeometry(w, h, d, 2, Math.min(o.rad ?? 0.004, w / 2.01, h / 2.01, d / 2.01)), m, { p, grain: w >= h && w >= d ? 'x' : d >= h ? 'z' : 'y', ...o }); }
  cyl(r0, r1, h, m, p, o = {}) { return this.add(new THREE.CylinderGeometry(r1, r0, h, o.seg || 24, 1, !!o.open), m, { p, ...o }); }
  lathe(pts, m, p, o = {}) { return this.add(new THREE.LatheGeometry(pts.map(q => new THREE.Vector2(...q)), o.seg || 36), m, { p, ...o }); }
  between(a, b, pts, m, o = {}) { // a turned part: pts = [radius, 0..1 along a->b]
    const A = V(...a), d = V(...b).sub(A), L = d.length(), cat = new THREE.SplineCurve(pts.map(q => new THREE.Vector2(q[0], q[1] * L))).getPoints(o.n || pts.length * 4).map(q => [Math.max(q.x, 1e-4), q.y]);
    return this.lathe([[1e-4, 0], ...cat, [1e-4, L]], m, a, { seg: 18, q: new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()), ...o });
  }
  rod(a, b, r, m, o = {}) { return this.between(a, b, [[r * 0.98, 0.001], [r, 0.03], [r, 0.5], [r, 0.97], [r * 0.98, 0.999]], m, { n: 6, ...o }); }
  tube(pts, r, m, o = {}) { return this.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(q => V(...q)), !!o.closed), o.n || pts.length * 8, r, o.seg || 10, !!o.closed), m, o); }
  pill(w, h, d, e, m, p, o = {}) { return this.add(pill(w, h, d, e, o), m, { p, grain: 'z', ...o }); }
  build(name, mat = sharedMat()) { const mesh = new THREE.Mesh(mergeGeometries(this.g), mat); mesh.name = name; mesh.castShadow = mesh.receiveShadow = true; this.g = []; return mesh; }
}
const sgp = (x, e) => Math.sign(x) * Math.pow(Math.abs(x), e);
// soft box: e = [horizontal squareness, vertical squareness] (small = squarer); f(x, z) lifts the top
function pill(w, h, d, [e1, e2], { nu = 56, nv = 22, top = null, bottom = null } = {}) {
  const pos = [], ix = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i < nu; i++) { const a = (i / nu) * TAU, b = (j / nv - 0.5) * PI, cb = sgp(Math.cos(b), e2), x = (w / 2) * cb * sgp(Math.cos(a), e1), z = (d / 2) * cb * sgp(Math.sin(a), e1); let y = (h / 2) * sgp(Math.sin(b), e2); if (y > 0 && top) y += top(x, z) * (y / (h / 2)); if (y < 0 && bottom) y += bottom(x, z) * (-y / (h / 2)); pos.push(x, y, z); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * nu + i, b = j * nu + ((i + 1) % nu); ix.push(a, a + nu, b, b, a + nu, b + nu); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setIndex(ix); g.computeVertexNormals(); return g;
}
// ---------- palette of materials ----------
const M = {
  elm: MT('#5c4029', 0.62, 0, K.wood, 0.1), dark: MT('#3f2a1b', 0.6, 0, K.wood, 0.05), pine: MT('#9a7650', 0.7, 0, K.wood, 0.1), ply: MT('#6d5237', 0.92, 0, K.wood, 0),
  steel: MT('#a9adb0', 0.32, 1, K.metal, 0.1), tin: MT('#7d7f80', 0.5, 1, K.metal, 0.6), brass: MT('#8e6b34', 0.42, 1, K.metal, 0.9), chrome: MT('#b9bdbf', 0.16, 1, K.chrome, 0.7), iron: MT('#34322f', 0.66, 0.45, K.rust, 0.35), rusty: MT('#3e3630', 0.75, 0.4, K.rust, 0.9), strap: MT('#55565a', 0.5, 0.7, K.rust, 0.3),
  cream: MT('#a0957b', 0.55, 0, K.paint, 0.35), green: MT('#53564a', 0.55, 0, K.paint, 0.4), white: MT('#b9b6aa', 0.2, 0, K.enamel, 0.35), string: MT('#a28f6c', 0.95, 0, K.cloth, 0.2), rubber: MT('#191a1b', 0.82, 0, K.plain, 0), grey: MT('#4b4f52', 0.58, 0.1, K.plain, 0.05), dkgrey: MT('#2b2d2f', 0.6, 0.05, K.plain, 0.05), black: MT('#0f0f10', 0.5, 0, K.plain, 0.02),
};

// ---------- 1. the chair ----------
function chairInto(k, { cushion = true, worn = true, wood = M.elm } = {}) {
  const w = worn ? 1 : 0.25, SEAT = 0.445, rail = (x, y, z) => 0.1;
  k.pill(0.42, 0.036, 0.41, [0.42, 0.35], wood, [0, SEAT - 0.018, 0], { nv: 14, top: (x, z) => -0.007 * Math.exp(-(x * x * 40 + (z + 0.02) ** 2 * 45)), wf: (x, y, z) => clamp((Math.hypot(x, z) - 0.15) * 12) * 0.85 * w });
  const leg = [[0.012, 0], [0.014, 0.02], [0.017, 0.12], [0.0215, 0.3], [0.017, 0.36], [0.0225, 0.39], [0.0175, 0.42], [0.023, 0.52], [0.0225, 0.66], [0.016, 0.76], [0.021, 0.79], [0.016, 0.82], [0.0165, 1]];
  const foot = (x, z) => [x * 1.24, 0, z * 1.24 + (z < 0 ? -0.012 : 0)], top = (x, z) => [x, SEAT - 0.03, z], mix = (x, z, q) => { const a = foot(x, z), b = top(x, z); return a.map((v, i) => lerp(v, b[i], q)); };
  for (const x of [-0.155, 0.155]) for (const z of [-0.15, 0.15]) k.between(foot(x, z), top(x, z), leg, wood, { wf: (a, y) => (y < 0.1 ? 0.55 : y > 0.18 && y < 0.24 ? 0.35 : 0.08) * w });
  const str = [[0.009, 0], [0.011, 0.1], [0.0155, 0.42], [0.0165, 0.5], [0.0155, 0.58], [0.011, 0.9], [0.009, 1]];
  for (const x of [-0.155, 0.155]) k.between(mix(x, -0.15, 0.36), mix(x, 0.15, 0.36), str, wood);
  k.between(mix(-0.155, 0, 0.36), mix(0.155, 0, 0.36), str, wood); k.between(mix(-0.155, 0.15, 0.52), mix(0.155, 0.15, 0.52), str, wood, { wf: (x, y) => clamp(1 - Math.abs(y - 0.18) * 7) * w }); // heels have polished the front rail
  // back: two turned posts, five spindles, a bowed crest rail
  const crest = x => [x, 0.885 + 0.012 * (1 - (x / 0.2) ** 2), -0.262 + 0.03 * (x / 0.2) ** 2 - 0.02];
  for (const x of [-0.17, 0.17]) k.between([x, SEAT - 0.012, -0.168], [x * 1.09, 0.862, crest(x)[2]], [[0.013, 0], [0.0165, 0.1], [0.013, 0.17], [0.018, 0.22], [0.018, 0.5], [0.0145, 0.6], [0.0175, 0.64], [0.0125, 0.94], [0.011, 1]], wood);
  for (let i = -2; i <= 2; i++) k.between([i * 0.056, SEAT - 0.01, -0.174], [i * 0.062, 0.862, crest(i * 0.062)[2]], [[0.007, 0], [0.0085, 0.2], [0.011, 0.45], [0.0085, 0.75], [0.007, 1]], wood);
  const N = 26, pr = [], ring = 18; // crest rail: rounded section swept along a bow
  const g = new THREE.BufferGeometry(), pos = [], ix = [];
  for (let i = 0; i <= N; i++) { const u = i / N * 2 - 1, x = u * 0.222, c = crest(clamp(x, -0.222, 0.222)), e = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 9)), 0.5), hh = (0.034 + 0.007 * (1 - u * u)) * Math.max(e, 0.02), dd = 0.0125 * Math.max(e, 0.02); for (let j = 0; j < ring; j++) { const a = (j / ring) * TAU; pos.push(x, c[1] + hh * sgp(Math.sin(a), 0.7), c[2] + dd * sgp(Math.cos(a), 0.75)); } }
  for (let i = 0; i < N; i++) for (let j = 0; j < ring; j++) { const a = i * ring + j, b = i * ring + ((j + 1) % ring); ix.push(a, a + ring, b, b, a + ring, b + ring); }
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setIndex(ix); g.computeVertexNormals(); k.add(g, wood, { grain: 'x', wf: (x, y) => clamp((y - 0.87) * 26) * clamp(1.25 - Math.abs(x) * 4) * w + clamp((Math.abs(x) - 0.13) * 9) * 0.7 * w });
  if (cushion) {
    const cu = MT('#5a2f2a', 0.74, 0, K.cushion, 1);
    k.pill(0.375, 0.05, 0.365, [0.45, 0.8], cu, [0, SEAT + 0.021, 0.008], { nu: 72, nv: 24, off: false, grain: 'y', top: (x, z) => -0.017 * Math.exp(-((x * x) * 55 + (z + 0.01) ** 2 * 60)) + 0.0025 * Math.sin(x * 60 + 2 * Math.sin(z * 40)) * clamp((Math.hypot(x, z) - 0.1) * 12), bottom: () => 0.012 });
    const pipe = []; for (let i = 0; i < 40; i++) { const a = (i / 40) * TAU; pipe.push([0.187 * sgp(Math.cos(a), 0.45), SEAT + 0.021, 0.008 + 0.182 * sgp(Math.sin(a), 0.45)]); } k.tube(pipe, 0.0042, MT('#46231f', 0.8, 0, K.cloth, 0.5), { closed: true, n: 160, seg: 8 });
    const tie = MT('#4a2724', 0.9, 0, K.cloth, 0.3); // ties round the back posts, with loose ends
    for (const s of [-1, 1]) { const x = s * 0.172; k.tube([[s * 0.15, SEAT + 0.022, -0.16], [x - s * 0.006, SEAT + 0.03, -0.158], [x + s * 0.02, SEAT + 0.034, -0.17], [x, SEAT + 0.034, -0.194], [x - s * 0.021, SEAT + 0.034, -0.172], [x + s * 0.004, SEAT + 0.032, -0.147]], 0.0042, tie, { n: 40 });
      k.pill(0.016, 0.015, 0.014, [0.9, 0.9], tie, [x + s * 0.004, SEAT + 0.033, -0.146], { nu: 14, nv: 8 }); k.tube([[x + s * 0.004, SEAT + 0.032, -0.144], [x + s * 0.02, SEAT + 0.012, -0.138], [x + s * 0.031, SEAT - 0.04, -0.142], [x + s * 0.03, SEAT - 0.09, -0.146]], 0.0036, tie); k.tube([[x + s * 0.004, SEAT + 0.032, -0.144], [x + s * 0.03, SEAT + 0.02, -0.15], [x + s * 0.044, SEAT - 0.02, -0.158], [x + s * 0.045, SEAT - 0.055, -0.16]], 0.0036, tie); }
  }
}
export function makeChair({ notebook = true, cushion = true } = {}) {
  const group = new THREE.Group(); group.name = 'chair'; const k = new Kit(11); chairInto(k, { cushion }); const body = k.build('chairBody'); group.add(body);
  const S = M.string, y = 0.409, cloth = MT('#23272b', 0.78, 0, K.cloth, 0.35), n = new Kit(12); // the book hangs flat under the seat, spine to the left, a cross of string round it, pencil through the knot
  n.box(0.156, 0.0025, 0.216, cloth, [0, y - 0.0015, 0.0], { rad: 0.001 }).box(0.156, 0.0025, 0.216, cloth, [0, y - 0.0205, 0], { rad: 0.001 }).box(0.148, 0.0165, 0.206, MT('#b5a988', 0.95, 0, K.cloth, 0), [0.002, y - 0.011, 0]).box(0.006, 0.0215, 0.216, MT('#3a1d1c', 0.8, 0, K.cloth, 0.6), [-0.077, y - 0.011, 0], { rad: 0.003 });
  const b = y - 0.0225; n.tube([[0, b, 0], [0, b - 0.0004, 0.104], [0, y - 0.011, 0.1105], [0, y + 0.002, 0.1115], [0, y + 0.006, 0.135]], 0.0013, S, { n: 60 }); n.tube([[0, b, 0], [0, b - 0.0004, -0.104], [0, y - 0.011, -0.1105], [0, y + 0.002, -0.1115], [0, y + 0.006, -0.135]], 0.0013, S, { n: 60 });
  for (const s of [-1, 1]) n.tube([[0, b, 0], [s * 0.076, b - 0.0004, 0.002], [s * 0.082, y - 0.011, 0.003], [s * 0.083, y, 0.003], [s * 0.11, y + 0.007, 0.004]], 0.0013, S, { n: 60 });
  n.pill(0.014, 0.012, 0.012, [0.9, 0.9], S, [0, b - 0.005, 0], { nu: 16, nv: 10 }); n.tube([[0, b - 0.005, 0], [0.012, b - 0.004, 0.012], [0.02, b - 0.011, 0.004], [0.008, b - 0.012, -0.006], [0, b - 0.006, 0]], 0.0012, S, { n: 40 }); n.tube([[0, b - 0.006, 0], [-0.008, b - 0.016, 0.01], [-0.011, b - 0.034, 0.014]], 0.0012, S); n.tube([[0, b - 0.006, 0], [0.009, b - 0.02, -0.008], [0.008, b - 0.045, -0.013]], 0.0012, S);
  const pa = [-0.058, b - 0.005, 0.034], pb = [0.066, b - 0.0065, -0.037], pq = q => pa.map((v, i) => lerp(v, pb[i], q)), hex = MT('#7a2b22', 0.45, 0, K.paint, 0.38); // a stub of red pencil
  n.between(pq(0), pq(0.86), [[0.0034, 0], [0.0036, 0.02], [0.0036, 0.98], [0.0035, 1]], hex, { seg: 6 }).between(pq(0.86), pq(0.965), [[0.0035, 0], [0.0012, 1]], M.pine).between(pq(0.96), pq(1), [[0.0012, 0], [0.0003, 1]], M.black);
  const nb = n.build('chairNotebook'); group.add(nb);
  const l = new Kit(13); l.tube([[0, 0.412, 0.13], [0.004, 0.38, 0.12], [0.012, 0.335, 0.125], [0.006, 0.29, 0.12]], 0.0013, S, { n: 30 }).tube([[0, 0.412, -0.13], [-0.006, 0.37, -0.122], [0.002, 0.32, -0.118]], 0.0013, S, { n: 30 }); const loose = l.build('chairLooseString'); group.add(loose);
  const setNotebook = v => { nb.visible = !!v; loose.visible = !v; }; setNotebook(notebook);
  return { group, body, notebook: nb, setNotebook, seatY: 0.46, backTop: [0, 0.93, -0.28] };
}

// ---------- 2. mirrors ----------
function outline(kind, i, w, h, N = 112) { // counter-clockwise, centred, fills w x h
  const P = [];
  for (let j = 0; j < N; j++) { const a = (j / N) * TAU, c = Math.cos(a), s = Math.sin(a); let x, y;
    if (kind === 'shaving') { x = c; y = s; } else if (kind === 'wing') { x = sgp(c, 0.42); y = sgp(s, 0.42); x *= 1 - 0.1 * (0.5 - y / 2); y *= 0.93 + 0.07 * x; } else if (kind === 'bathroom') { x = sgp(c, 0.1); y = sgp(s, 0.1); }
    else if (kind === 'mantel') { x = sgp(c, y > 0 ? 0.3 : 0.12); y = sgp(s, 0.16); if (s > 0) { x = sgp(c, 0.34); y = sgp(s, 0.34); } else { x = sgp(c, 0.1); y = sgp(s, 0.1); } }
    else if (i % 3 === 0) { if (s > 0) { x = sgp(c, 0.62); y = sgp(s, 0.7); } else { x = sgp(c, 0.12); y = sgp(s, 0.12); } } else if (i % 3 === 1) { x = sgp(c, 0.72); y = sgp(s, 0.72); } else { x = sgp(c, 0.22); y = sgp(s, 0.22); }
    P.push(new THREE.Vector2(x * w / 2, y * h / 2)); }
  return P;
}
function sweep(P, prof) { // prof: [outward, z] list; closed loop round P
  const n = P.length, m = prof.length, pos = [], ix = [];
  for (let i = 0; i < n; i++) { const a = P[(i + n - 1) % n], b = P[(i + 1) % n], tx = b.x - a.x, ty = b.y - a.y, L = Math.hypot(tx, ty) || 1; for (const [o, z] of prof) pos.push(P[i].x + (ty / L) * o, P[i].y - (tx / L) * o, z); }
  for (let i = 0; i < n; i++) for (let j = 0; j < m - 1; j++) { const a = i * m + j, b = ((i + 1) % n) * m + j; ix.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setIndex(ix); g.computeVertexNormals(); return g;
}
function disc(P, z, w, h, back = false, rings = 6) {
  const n = P.length, pos = [0, 0, z], uv = [0.5, 0.5], e = [0], ix = [], nor = [0, 0, back ? -1 : 1];
  for (let r = 1; r <= rings; r++) for (const p of P) { const q = r / rings; pos.push(p.x * q, p.y * q, z); uv.push(p.x * q / w + 0.5, p.y * q / h + 0.5); e.push(q); nor.push(0, 0, back ? -1 : 1); }
  const f = (a, b, c) => (back ? ix.push(a, c, b) : ix.push(a, b, c));
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; f(0, 1 + i, 1 + j); for (let r = 0; r < rings - 1; r++) { const a = 1 + r * n + i, b = 1 + r * n + j; f(a, a + n, b); f(b, a + n, b + n); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nor), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2)); g.setAttribute('aE', new THREE.BufferAttribute(new Float32Array(e), 1)); g.setIndex(ix); return g;
}
const BLACK = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); BLACK.needsUpdate = true;
function glassMaterial(m, i) {
  const mat = new THREE.MeshStandardMaterial({ color: '#000000', roughness: 0.14, metalness: 0, envMapIntensity: 0.25 });
  mat.userData.u = { uRefl: { value: BLACK }, uHas: { value: 0 }, uS: { value: new THREE.Vector3(m.s[0], m.s[1], i * 3.7) }, uGain: { value: 0.86 }, uFox: { value: 0.35 + ((i * 7) % 10) * 0.045 }, uDust: { value: 0.5 } };
  mat.customProgramCacheKey = () => 'lf-glass-2';
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, mat.userData.u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aE; varying float vE; varying vec2 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvE = aE; vG = uv;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying float vE; varying vec2 vG; uniform sampler2D uRefl; uniform float uHas, uGain, uFox, uDust; uniform vec3 uS; float gFx, gFilm; ${NOISE}`)
      .replace('#include <color_fragment>', `vec3 q = vec3(vG * uS.xy, uS.z); float edge = (1. - vE) * min(uS.x, uS.y) * .5; float n1 = fbm(q * 28.), n2 = vnoise(q * 190.), n3 = vnoise(q * 420.);
        float creep = smoothstep(.030 * uFox + .004, .0, edge - .030 * uFox * n1 - .003 * n2); // silver lost along the edge
        vec3 sq = vec3(mat2(.8, .6, -.6, .8) * q.xy, q.z); sq.xy += (vec2(vnoise(sq * 60.), vnoise(sq * 60. + 9.)) - .5) * .02; float n4 = vnoise(sq * 75.) * .62 + vnoise(sq * 210.) * .38; float spots = smoothstep(.76, .86, n4 + (n1 - .5) * .35 + .07 * (uFox - .5) + .09 * smoothstep(.05, .0, edge)) * .8;
        gFx = clamp(creep + spots * (.4 + .6 * uFox), 0., 1.); gFilm = uDust * (.35 + .9 * n1) * (.7 + .3 * n3) * (1. + .8 * smoothstep(.35, .0, vG.y));
        diffuseColor.rgb = mix(vec3(.028, .027, .025) * gFilm * 2., vec3(.026, .019, .013) * (.6 + n2), gFx);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(.12 + .1 * gFilm, .7, gFx);')
      .replace('#include <emissivemap_fragment>', `{ vec2 g = vec2(1. - vG.x, vG.y) + (vec2(vnoise(q * 9.), vnoise(q * 9. + 40.)) - .5) * .0035; vec3 rf = texture2D(uRefl, g).rgb * uHas; rf = mix(rf, vec3(dot(rf, vec3(.3, .6, .1))), .12) * vec3(.90, .96, .91) * uGain; float bev = smoothstep(.0105, .0095, edge) * smoothstep(.0085, .0095, edge); totalEmissiveRadiance = rf * (1. - gFx * .93) * (1. - .10 * gFilm) * (1. + bev * .5) + vec3(.0016, .0018, .0019) * (1. - uHas); }`);
  };
  return mat;
}
function wallOf(m) { // nearest wall face of the room the mirror is in: { n: unit normal into the room, d: distance to it }
  let best = null;
  for (const id in ROOMS) { const [x0, x1, z0, z1, y0, y1] = ROOMS[id], [x, y, z] = m.p; if (y < y0 || y > y1 + 0.21 || x < x0 || x > x1 || z < z0 || z > z1) continue; const f = (v, o) => (Math.abs(v - o) < 1e-6 ? 0 : WALL / 2);
    for (const [n, d] of [[[1, 0, 0], x - x0 - f(x0, X0)], [[-1, 0, 0], x1 - f(x1, X1) - x], [[0, 0, 1], z - z0 - f(z0, Z0)], [[0, 0, -1], z1 - f(z1, Z1) - z]]) if (!best || d < best.d) best = { n: V(...n), d }; }
  return best;
}
export function makeMirrors({ renderer } = {}) {
  const group = new THREE.Group(); group.name = 'mirrors'; const br = new Kit(31), list = [], byId = {};
  MIRRORS.forEach((m, i) => {
    const [w, h] = m.s, wall = wallOf(m), k = new Kit(40 + i), P = outline(m.kind, i, w, h), g = new THREE.Group(); g.name = 'mirror_' + m.id;
    let wood = [M.dark, M.elm, MT('#4a3222', 0.4, 0, K.wood, 0.15)][i % 3], fw = 0.014;
    if (m.kind === 'shaving') { k.add(sweep(P, [[-0.004, 0.0015], [-0.002, 0.005], [0.002, 0.0066], [0.006, 0.005], [0.008, 0], [0.007, -0.006], [0.002, -0.0095], [-0.02, -0.0105]]), M.chrome); fw = 0.008; }
    else if (m.kind === 'bathroom') { k.add(sweep(P, [[-0.001, 0.0002], [0.0004, -0.0004], [0.0004, -0.0055], [-0.004, -0.006]]), MT('#5d6f68', 0.1, 0.2, K.plain, 0)); for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.box(0.02, 0.026, 0.004, M.chrome, [x * (w * 0.32), y * (h / 2 - 0.006), 0.0025], { rad: 0.0018 }).cyl(0.0035, 0.003, 0.003, M.tin, [x * (w * 0.32), y * (h / 2 + 0.004), 0.005], { r: [PI / 2, 0, 0], seg: 12 }).box(0.02, 0.02, 0.012, M.chrome, [x * (w * 0.32), y * (h / 2 + 0.002), -0.004], { rad: 0.002 }); fw = 0.004; }
    else if (m.kind === 'wing') { const bl = MT('#17181a', 0.72, 0, K.plain, 0.5); k.add(sweep(P, [[-0.004, 0.001], [-0.002, 0.007], [0.006, 0.01], [0.013, 0.005], [0.016, -0.008], [0.012, -0.03], [-0.01, -0.052], [-0.05, -0.064], [-0.09, -0.067]]), bl); k.box(w * 0.6, h * 0.5, 0.012, bl, [0, 0, -0.06], { rad: 0.006 }); k.tube([[w * 0.2, -h * 0.3, -0.045], [w * 0.28, -h * 0.5, -0.05], [w * 0.1, -h * 0.62, -0.03], [0, -h * 0.6, -0.012]], 0.011, bl); fw = 0.015; }
    else if (m.kind === 'mantel') { const gi = MT('#7c6234', 0.46, 0.75, K.metal, 1); k.add(sweep(P, [[-0.004, 0.002], [-0.002, 0.008], [0.003, 0.009], [0.006, 0.006], [0.01, 0.008], [0.016, 0.017], [0.024, 0.02], [0.031, 0.016], [0.034, 0.009], [0.04, 0.008], [0.042, 0], [0.042, -0.014], [0.03, -0.016]]), gi); fw = 0.042; if (h > w) for (const s of [-1, 1]) k.pill(0.05, 0.05, 0.016, [0.7, 0.7], gi, [s * (w / 2 - 0.02), h / 2 + 0.008, 0.012], { nu: 20, nv: 10 }); }
    else { k.add(sweep(P, [[-0.004, 0.0015], [-0.002, 0.006], [0.004, 0.0095], [0.011, 0.012], [0.018, 0.0105], [0.023, 0.005], [0.0235, -0.008], [0.02, -0.0135], [-0.002, -0.014]]), wood, { grain: i % 2 ? 'x' : 'y', wf: (x, y) => (y < 0 ? 0.35 : 0.1) }); fw = 0.0235; }
    // the back: thin board, brads, a batten and a scrap of label
    const bz = m.kind === 'wing' ? -0.067 : -0.0115; if (m.kind !== 'wing') { k.add(disc(P, bz, w, h, true, 2), M.ply); k.box(w * 0.72, 0.028, 0.009, M.pine, [0, -h * 0.05, bz - 0.0045], { rad: 0.002 }); for (const s of [-1, 1]) k.cyl(0.0042, 0.0036, 0.003, M.brass, [s * w * 0.3, -h * 0.05, bz - 0.0098], { r: [PI / 2, 0, 0], seg: 14 }); k.box(w * 0.3, h * 0.12, 0.0006, MT('#a69a7c', 0.95, 0, K.cloth, 0), [w * 0.06, h * 0.2, bz - 0.0004], { rad: 0.0002, r: [0, 0, 0.06] }); for (let a = 0; a < 8; a++) { const p = P[Math.floor((a + 0.5) / 8 * P.length)]; k.box(0.003, 0.012, 0.002, M.tin, [p.x * 0.94, p.y * 0.95, bz - 0.001], { rad: 0.0008, r: [0, 0, Math.atan2(p.y, p.x) - PI / 2] }); } }
    const H = h / 2 + fw; for (const s of h > 0.38 ? [-1, 1] : [-1]) k.cyl(0.004, 0.004, 0.034, M.strap, [0, s * (H + 0.012), -0.004], { seg: 12 }).cyl(0.008, 0.008, 0.005, M.tin, [0, s * (H + 0.004), -0.004], { seg: 6 }); // pins it turns on
    const frame = k.build('mirrorFrame_' + m.id), glass = new THREE.Mesh(disc(P, 0, w, h), glassMaterial(m, i)); glass.name = 'mirrorGlass_' + m.id; glass.receiveShadow = true; g.add(frame, glass); group.add(g);
    const wn = wall.n, half = w / 2 + fw, base = V(...m.p).addScaledVector(wn, -wall.d), dep = m.kind === 'wing' ? 0.075 : 0.022;
    const stand = nrm => Math.max(0.03, half * Math.sqrt(Math.max(0, 1 - nrm.dot(wn) ** 2 / Math.max(1e-6, nrm.x ** 2 + nrm.z ** 2))) + 0.014 + (nrm.dot(wn) > 0 ? dep * 0.9 : 0.012));
    const n0 = mirrorNormal(m), P0 = V(...m.p); for (let it = 0; it < 3; it++) { P0.copy(base).addScaledVector(wn, Math.max(wall.d, stand(n0))); const a = V(...(m.from || SEAT_EYE)).sub(P0).normalize(), b = V(...m.to).sub(P0).normalize(); n0.copy(a.add(b).normalize()); } // clear of the wall, then aimed again from where it really is
    const yaw0 = Math.atan2(n0.x, n0.z), pit0 = -Math.asin(n0.y), yw = Math.atan2(-wn.x, -wn.z); let dy = yw - yaw0; dy = ((dy + PI) % TAU + TAU) % TAU - PI;
    const nn = V(0, 0, 0), item = { id: m.id, i, plan: m, group: g, glass, frame, wall: wn.clone(), size: m.s, normal: V(0, 0, 0), k: -1, rt: null,
      turn(q) { q = clamp(q); const e = esin(q); g.rotation.set(pit0 * (1 - e), yaw0 + dy * e, 0, 'YXZ'); nn.set(0, 0, 1).applyEuler(g.rotation); item.normal.copy(nn); item.k = q; const d = stand(nn); g.position.copy(base).addScaledVector(wn, q === 0 ? Math.max(wall.d, d) : lerp(Math.max(wall.d, d), d, e)); g.position.y = m.p[1]; g.updateMatrixWorld(true); return item; } };
    item.turn(0); list.push(item); byId[m.id] = item;
    // bracket: a rusty strap screwed to the frame of the doorway, an arm out under the glass
    const arm = Math.max(half + 0.03, wall.d + 0.03), tan = V(wn.z, 0, -wn.x), s = i % 2 ? 1 : -1, W2 = (d, y, t) => { const q = base.clone().addScaledVector(wn, d).addScaledVector(tan, t); return [q.x, m.p[1] + y, q.z]; }, yawW = Math.atan2(wn.x, wn.z), st = i % 3 ? M.rusty : M.strap;
    for (const v of h > 0.38 ? [-1, 1] : [-1]) { const y = v * (H + 0.018); br.push(W2(0.0022, y + v * 0.03, 0), yawW, 0, 0.03 * s); br.box(0.026, 0.105, 0.004, st, [0, 0, 0], { rad: 0.0014 }); for (const u of [-0.038, 0.036]) br.cyl(0.0055, 0.0045, 0.0032, M.brass, [0, u, 0.003], { r: [PI / 2, 0, 0], seg: 16 }).box(0.0085, 0.0014, 0.0012, M.black, [0, u, 0.0048], { rad: 0.0004, r: [0, 0, u * 40 + i] }); br.pop();
      br.push(W2(arm / 2, y, 0), yawW, 0.02 * s, 0); br.box(0.02, 0.0034, arm, st, [0, 0, 0], { rad: 0.0012 }); br.pop(); br.rod(W2(0.004, y + v * 0.06, 0), W2(arm * 0.55, y + v * 0.002, 0), 0.0032, st); }
  });
  const brackets = br.build('mirrorBrackets'); group.add(brackets);

  // ----- reflections: the eye is mirrored in the glass and looks out through it, with the glass itself as the film plane. So the picture fits the glass exactly and needs no clipping plane.
  const cam = new THREE.PerspectiveCamera(), r = V(), u = V(), n = V(), c = V(), e = V(), d1 = V(), basis = new THREE.Matrix4(), scratch = {};
  const target = (w, h) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  const dims = (it, size) => { const [w, h] = it.size, s = size / Math.max(w, h); return [Math.max(16, Math.round(w * s)), Math.max(16, Math.round(h * s))]; };
  function shoot(scene, eye, it, rt, depth, far) { // false if the eye is behind the glass
    it.group.updateWorldMatrix(true, false); it.group.matrixWorld.extractBasis(r, u, n); r.normalize(); u.normalize(); n.normalize(); c.setFromMatrixPosition(it.group.matrixWorld);
    const d = d1.copy(eye).sub(c).dot(n); if (d < 0.01) return false;
    const ve = eye.clone().addScaledVector(n, -2 * d), R = r.clone(), U = u.clone(), N = n.clone(), Cn = c.clone(), swaps = [];
    if (depth > 0) for (const o of list) { if (o === it) continue; const oc = o.group.getWorldPosition(V()), to = oc.clone().sub(ve), z = to.dot(N); if (z < d + 0.05 || to.dot(o.normal) > -0.02) continue; const hx = to.dot(R) * d / z - Cn.clone().sub(ve).dot(R), hy = to.dot(U) * d / z - Cn.clone().sub(ve).dot(U), pad = Math.max(...o.size) * d / z; if (Math.abs(hx) > it.size[0] / 2 + pad || Math.abs(hy) > it.size[1] / 2 + pad) continue;
      const key = depth + o.id, [w, h] = dims(o, 256), t = (scratch[key] = scratch[key] || target(w, h)), un = o.glass.material.userData.u, old = [un.uRefl.value, un.uHas.value]; if (shoot(scene, ve, o, t, depth - 1, far)) { swaps.push([un, old]); un.uRefl.value = t.texture; un.uHas.value = 1; } }
    const near = d + 0.004, f = near / d, cv = Cn.clone().sub(ve), cx = -cv.dot(R), cy = cv.dot(U), [w, h] = it.size;
    cam.position.copy(ve); cam.quaternion.setFromRotationMatrix(basis.makeBasis(R.clone().negate(), U, N.clone().negate())); cam.near = near; cam.far = far; cam.updateMatrixWorld(true);
    cam.projectionMatrix.makePerspective((cx - w / 2) * f, (cx + w / 2) * f, (cy + h / 2) * f, (cy - h / 2) * f, near, far); cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    const vis = it.group.visible; it.group.visible = false; renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 1); renderer.clear(true, true, true); renderer.render(scene, cam); it.group.visible = vis;
    for (const [un, [a, b]] of swaps) { un.uRefl.value = a; un.uHas.value = b; } return true;
  }
  const show = it => { const un = it.glass.material.userData.u; un.uRefl.value = it.rt.texture; un.uHas.value = 1; };
  function run(scene, eye, ids, size, { bounces = 1, far = 60 } = {}) {
    const R0 = renderer.getRenderTarget(), au = renderer.shadowMap.autoUpdate, done = []; scene.updateMatrixWorld(true);
    for (const id of ids) { const it = byId[id]; if (!it) throw new Error('no mirror ' + id); const [w, h] = dims(it, size); if (!it.rt || it.rt.width !== w || it.rt.height !== h) { it.rt?.dispose(); it.rt = target(w, h); it.rt.texture.name = 'refl_' + id; } if (shoot(scene, eye, it, it.rt, bounces, far)) { done.push(it); renderer.shadowMap.autoUpdate = false; } }
    renderer.shadowMap.autoUpdate = au; renderer.setRenderTarget(R0); done.forEach(show); return done.map(o => o.id);
  }
  return { group, list, byId, brackets,
    bake(scene, eye = SEAT_EYE, ids = null, size = 512, opt = {}) { e.set(...(eye.isVector3 ? eye.toArray() : eye)); return run(scene, e.clone(), ids || list.map(o => o.id), size, opt); }, // one-off; all pictures are shot before any is shown
    liveReflection(scene, camera, id, { size = 640, bounces = 0, far = 60 } = {}) { camera.updateMatrixWorld(true); return run(scene, V().setFromMatrixPosition(camera.matrixWorld), [id], size, { bounces, far }).length > 0; },
    clear(ids) { for (const o of list) if (!ids || ids.includes(o.id)) o.glass.material.userData.u.uHas.value = 0; },
    turnAll(k) { list.forEach((o, i) => o.turn(typeof k === 'function' ? k(i, o.id) : k)); } };
}

// ---------- 3. the scanner ----------
function castPlan(o, d) { // ray against the bare rooms of plan.js, through doorways; null when it leaves by a window
  let room = Object.values(ROOMS).find(([x0, x1, z0, z1, y0, y1]) => o.x >= x0 && o.x <= x1 && o.z >= z0 && o.z <= z1 && o.y >= y0 && o.y <= y1), at = o.clone(); if (!room) return null;
  for (let hop = 0; hop < 4; hop++) {
    const [x0, x1, z0, z1, y0, y1] = room, f = (v, e) => (Math.abs(v - e) < 1e-6 ? 0 : WALL / 2); let t = 1e9, ax = '', sg = 1;
    for (const [k, lo, hi] of [['x', x0 + f(x0, X0), x1 - f(x1, X1)], ['y', y0, y1], ['z', z0 + f(z0, Z0), z1 - f(z1, Z1)]]) if (Math.abs(d[k]) > 1e-6) { const q = ((d[k] > 0 ? hi : lo) - at[k]) / d[k]; if (q >= -1e-6 && q < t) { t = q; ax = k; sg = Math.sign(d[k]); } }
    const p = at.clone().addScaledVector(d, Math.max(t, 0)); if (ax === 'y') return { p, n: V(0, -sg, 0) };
    const dw = Object.values(DOORWAYS).find(w => w.axis === ax && Math.abs(w[ax] - p[ax]) < 0.1 && Math.abs((ax === 'x' ? p.z : p.x) - w.c) < DOORWAY.w / 2 && p.y > w.y && p.y < w.y + DOORWAY.h);
    if (dw) { at = p.addScaledVector(d, (WALL + 0.01) / Math.max(0.05, Math.abs(d[ax]))); const nx = Object.values(ROOMS).find(([a, b, c, e, g, h]) => at.x >= a && at.x <= b && at.z >= c && at.z <= e && at.y >= g && at.y <= h); if (!nx || nx === room) return null; room = nx; continue; }
    if (ax === 'z' && WINDOWS.some(w => Math.abs((w.wall === 'front' ? Z1 : Z0) - p.z) < 0.02 && Math.abs(p.x - w.x) < w.w / 2 && p.y > w.y && p.y < w.y + w.h)) return null;
    return { p, n: V(ax === 'x' ? -sg : 0, 0, ax === 'z' ? -sg : 0) };
  }
  return null;
}
export const HEAD_PERIOD = 8; // seconds for one turn of the head
export function makeScanner() {
  const group = new THREE.Group(); group.name = 'scanner'; const T = new Kit(51), top = SCANNER_H - 0.235;
  // tripod: two-stage legs with clamps, a flat head and a centre bolt
  const alu = MT('#8d9194', 0.42, 0.9, K.metal, 0.05);
  for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU + PI / 6, u = [Math.sin(a), Math.cos(a)], s = [u[1], -u[0]], L = (r, y, t = 0) => [u[0] * r + s[0] * t, y, u[1] * r + s[1] * t], R0 = 0.062, R1 = 0.47, at = q => [lerp(R0, R1, q), lerp(top - 0.03, 0.02, q)];
    for (const t of [-0.019, 0.019]) { const p = at(0), q = at(0.57); T.rod(L(p[0], p[1], t), L(q[0], q[1], t), 0.0115, M.dkgrey); }
    const p = at(0.34), q = at(0.975); T.rod(L(p[0], p[1]), L(q[0], q[1]), 0.0105, alu);
    const c = at(0.565), yaw = Math.atan2(u[0], u[1]), tilt = -Math.atan2(R1 - R0, top - 0.05); T.push(L(c[0], c[1]), yaw, tilt); T.box(0.07, 0.05, 0.036, M.grey, [0, 0, 0], { rad: 0.008 }).cyl(0.012, 0.012, 0.03, M.rubber, [0.045, 0, 0.004], { r: [0, 0, PI / 2] }).box(0.012, 0.045, 0.012, M.rubber, [0.062, 0.008, 0.004], { rad: 0.004 }); T.pop();
    const h = at(0.0); T.push(L(h[0], h[1] + 0.012), yaw, tilt * 0.4); T.box(0.062, 0.05, 0.034, M.dkgrey, [0, 0, 0], { rad: 0.007 }).cyl(0.009, 0.009, 0.07, M.steel, [0, 0.004, 0], { r: [0, 0, PI / 2] }); T.pop();
    T.push(L(...at(0.985)), yaw, tilt); T.cyl(0.019, 0.016, 0.05, M.rubber, [0, 0.01, 0]).cyl(0.004, 0.012, 0.034, M.steel, [0, -0.026, 0]); T.pop(); }
  T.lathe([[1e-4, top - 0.03], [0.07, top - 0.03], [0.083, top - 0.024], [0.085, top - 0.012], [0.083, top - 0.004], [1e-4, top - 0.004]], M.grey, [0, 0, 0], { seg: 48 }).cyl(0.013, 0.013, 0.09, M.steel, [0, top - 0.07, 0]).cyl(0.02, 0.02, 0.03, M.rubber, [0, top - 0.105, 0]);
  T.lathe([[1e-4, top - 0.004], [0.062, top - 0.004], [0.066, top + 0.001], [0.066, top + 0.018], [0.058, top + 0.022], [0.058, top + 0.03], [1e-4, top + 0.03]], M.black, [0, 0, 0], { seg: 48 }); for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU; T.cyl(0.011, 0.011, 0.016, M.dkgrey, [Math.sin(a) * 0.068, top + 0.009, Math.cos(a) * 0.068]); }
  const tripod = T.build('scannerTripod'); group.add(tripod);
  // head: a grey yoke that turns, a glass drum between its cheeks
  const head = new THREE.Group(); head.name = 'scannerHead'; head.position.y = top + 0.03; group.add(head); const h = new Kit(52), y = SCANNER_H - top - 0.03, body = MT('#686c6f', 0.62, 0.05, K.plain, 0.03);
  h.pill(0.172, 0.085, 0.128, [0.42, 0.4], body, [0, 0.044, 0], { nu: 80 }).lathe([[1e-4, 0], [0.058, 0], [0.06, 0.004], [0.06, 0.012], [1e-4, 0.012]], M.black, [0, -0.002, 0], { seg: 48 });
  for (const s of [-1, 1]) h.pill(0.046, 0.262, 0.116, [0.5, 0.36], body, [s * 0.0635, 0.151, 0], { nu: 56, nv: 40 }).box(0.0022, 0.1, 0.05, M.dkgrey, [s * 0.0865, 0.16, 0], { rad: 0.001 }).cyl(0.026, 0.026, 0.004, M.black, [s * 0.039, y, 0], { r: [0, 0, PI / 2], seg: 40 });
  h.pill(0.172, 0.036, 0.112, [0.42, 0.5], body, [0, 0.276, 0], { nu: 72 }).box(0.09, 0.01, 0.022, M.dkgrey, [0, 0.297, 0], { rad: 0.004 }).box(0.058, 0.004, 0.0015, M.black, [0, 0.032, 0.0635], { rad: 0.0006 }).box(0.05, 0.026, 0.002, M.black, [0, 0.056, 0.0634], { rad: 0.0009 });
  const hm = h.build('scannerHeadBody'); head.add(hm);
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.041, 0.041, 0.078, 48, 1, false), new THREE.MeshPhysicalMaterial({ color: '#0b0d10', roughness: 0.05, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 2.5, transparent: true, opacity: 0.55 })); glass.name = 'scannerGlass'; glass.rotation.z = PI / 2; glass.position.y = y; head.add(glass);
  const d = new Kit(53); d.cyl(0.03, 0.03, 0.07, M.black, [0, 0, 0], { r: [0, 0, PI / 2], seg: 32 }).box(0.03, 0.052, 0.0025, MT('#d5dade', 0.08, 1, K.chrome, 0), [0, 0, 0.0], { r: [0, 0.8, 0], rad: 0.001 }).cyl(0.022, 0.022, 0.03, M.steel, [0.026, 0, 0], { r: [0, 0, PI / 2], seg: 32 }); const drum = d.build('scannerDrum'); drum.position.y = y; head.add(drum);
  const lens = new THREE.Mesh(new THREE.SphereGeometry(0.0055, 16, 12), new THREE.MeshBasicMaterial({ color: 0 })); lens.position.set(0, y, 0.0385); head.add(lens);
  const led = new THREE.Mesh(new RoundedBoxGeometry(0.05, 0.0032, 0.0022, 2, 0.0009), new THREE.MeshBasicMaterial({ color: 0 })); led.name = 'scannerLight'; led.position.set(0, 0.0325, 0.0645); head.add(led);
  // laser line on the walls
  const N = 132, lp = new Float32Array(N * 4 * 3), la = new Float32Array(N * 4 * 2), li = []; for (let f = 0; f < 2; f++) for (let i = 0; i < N; i++) { const a = (f * N + i) * 2; la[a * 2] = -1; la[a * 2 + 2] = 1; if (i < N - 1) li.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(lp, 3)); lg.setAttribute('aS', new THREE.BufferAttribute(la, 2)); lg.setIndex(li);
  const lm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, uniforms: { uK: { value: 0 }, uT: { value: 0 } }, vertexShader: 'attribute vec2 aS; varying vec2 v; varying vec3 w; void main(){ v = aS; vec4 p = modelMatrix * vec4(position, 1.); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
    fragmentShader: `varying vec2 v; varying vec3 w; uniform float uK, uT; ${NOISE} void main(){ float s = vnoise(w * 260. + uT) * .5 + .7, a = v.x * v.x, c = exp(-a * 90.) * 2.6 + exp(-a * 7.) * .16 * (1. - a); gl_FragColor = vec4(vec3(1., .035, .02) * c * s * v.y * uK, 1.); }` });
  const laserMesh = new THREE.Mesh(lg, lm); laserMesh.name = 'scannerLaser'; laserMesh.frustumCulled = false; laserMesh.visible = false; laserMesh.castShadow = false; group.add(laserMesh);
  const ang = (t, run) => { const [a, b] = Array.isArray(run) ? run : run ? [0, 1e9] : [0, 0]; return (clamp(t, a, b) - a) * TAU / HEAD_PERIOD; };
  const isOn = (t, run) => (Array.isArray(run) ? t >= run[0] && t < run[1] : !!run);
  const api = { group, head, lens, led, tripod, laserMesh, headY: SCANNER_H, angle: ang,
    // running: true / false, or [start, stop] in the same clock as t: the head then turns only between them and stays where it stopped. battery 0..1 (under 0.15 the light blinks red)
    set(t, running = true, battery = 1) {
      const on = isOn(t, running), a = ang(t, running); head.rotation.y = a; drum.rotation.x = a * 41; lens.material.color.setRGB(on ? 5 : 0.02, on ? 0.12 : 0.002, on ? 0.06 : 0.002);
      const c = led.material.color, pulse = 0.55 + 0.45 * Math.sin(t * TAU / 2.4); if (battery < 0.15) { const b = (((t % 1.1) + 1.1) % 1.1) < 0.55 ? 1 : 0.06; c.setRGB(4 * b, 0.12 * b, 0.06 * b); } else if (on) c.setRGB(0.5 * pulse, 1.6 * pulse, 3.2 * pulse); else c.setRGB(0.25, 1.7, 0.55); return api; },
    // k = brightness. Follows the bare rooms of plan.js from where the scanner stands; pass cast(origin, dir) -> {p, n} | null to hit real geometry
    laser(t, k = 1, { running = true, cast = castPlan, width = 1 } = {}) {
      laserMesh.visible = k > 0.001; if (!laserMesh.visible) return api; lm.uniforms.uK.value = k; lm.uniforms.uT.value = Math.floor(t * 24) * 1.7; group.updateMatrixWorld(true);
      const o = group.localToWorld(V(0, SCANNER_H, 0)), a = ang(t, running) + group.rotation.y, inv = group.matrixWorld.clone().invert();
      for (let f = 0; f < 2; f++) { const az = a + f * PI, h = V(Math.sin(az), 0, Math.cos(az)), sd = V(h.z, 0, -h.x); let last = null; const row = [];
        for (let i = 0; i < N; i++) { const el = lerp(-1.02, PI / 2 - 0.02, i / (N - 1)), dir = h.clone().multiplyScalar(Math.cos(el)).setY(Math.sin(el)); row.push(cast(o, dir)); }
        for (let i = 0; i < N; i++) { const q = row[i], pr = row[i - 1], nx = row[i + 1], A = (f * N + i) * 2, ok = q && (!pr || q.p.distanceTo(pr.p) < 0.6) && (!nx || q.p.distanceTo(nx.p) < 0.6) && pr !== null && nx !== null; const P = q ? q.p.clone().addScaledVector(q.n, 0.004) : last || o.clone(), w = q ? (0.011 + 0.0042 * q.p.distanceTo(o)) * width : 0; last = P; const tn = q ? V().crossVectors(q.n, V(0, 1, 0)) : sd; if (tn.lengthSq() < 0.1) tn.copy(sd); tn.normalize(); if (q && tn.dot(sd) < 0) tn.negate();
          for (const s of [0, 1]) { const v = P.clone().addScaledVector(tn, (s ? 1 : -1) * w).applyMatrix4(inv); lp.set([v.x, v.y, v.z], (A + s) * 3); la[(A + s) * 2 + 1] = ok ? 1 : 0; } } }
      lg.attributes.position.needsUpdate = lg.attributes.aS.needsUpdate = true; return api; } };
  return api.set(0, false);
}

// ---------- 4. small hero props ----------
export function makeTablet() { // flat on its back, screen up (+y), top edge towards -z; screen 0.232 x 0.145
  const group = new THREE.Group(); group.name = 'tablet'; const k = new Kit(61), W = 0.232, D = 0.145;
  k.box(W + 0.042, 0.014, D + 0.042, M.dkgrey, [0, 0.008, 0], { rad: 0.0065, wf: () => 0.1 }); for (const x of [-1, 1]) for (const z of [-1, 1]) k.pill(0.05, 0.021, 0.05, [0.5, 0.5], M.rubber, [x * (W / 2 + 0.006), 0.009, z * (D / 2 + 0.006)], { nu: 32, nv: 12 });
  k.box(W + 0.02, 0.002, D + 0.02, M.black, [0, 0.0146, 0], { rad: 0.0009 }); for (let i = 0; i < 4; i++) k.box(0.012, 0.0022, 0.005, M.grey, [-0.03 + i * 0.02, 0.0152, D / 2 + 0.0145], { rad: 0.001 }); k.cyl(0.0032, 0.0032, 0.001, M.black, [0, 0.0156, -D / 2 - 0.013]);
  group.add(k.build('tabletBody'));
  const mat = new THREE.MeshStandardMaterial({ color: '#020304', roughness: 0.16, metalness: 0, emissive: '#ffffff', emissiveIntensity: 0, envMapIntensity: 0.8 }), screen = new THREE.Mesh(new THREE.PlaneGeometry(W, D), mat); screen.name = 'tabletScreen'; screen.rotation.x = -PI / 2; screen.position.y = 0.0161; group.add(screen);
  const light = new THREE.PointLight('#9fc3ff', 0, 3.2, 2); light.name = 'tabletLight'; light.position.set(0, 0.11, 0); group.add(light);
  return { group, screen, light, size: [W, D], setScreen(tex, brightness = 1, color = '#9fc3ff') { if (mat.emissiveMap !== tex) { mat.emissiveMap = tex || null; mat.needsUpdate = true; } mat.emissive.set(tex ? '#ffffff' : color); mat.emissiveIntensity = brightness * (tex ? 1.6 : 0.35); light.color.set(color); light.intensity = brightness * 0.16; } };
}
export function makeFlask() { // stands on its base; lid is the cup
  const group = new THREE.Group(); group.name = 'flask'; const inner = new THREE.Group(); group.add(inner); const R = 0.041, k = new Kit(62), st = MT('#8f9497', 0.27, 1, K.metal, 0.12);
  k.lathe([[1e-4, 0.002], [0.034, 0.002], [0.0385, 0], [0.0402, 0.002], [R, 0.006], [R, 0.024], [0.0402, 0.0255], [0.0402, 0.027], [R, 0.0285], [R, 0.18], [0.0408, 0.188], [0.0385, 0.2], [0.034, 0.211], [0.031, 0.216], [0.0305, 0.221], [1e-4, 0.221]], st, [0, 0, 0], { seg: 64 }).lathe([[1e-4, 0.219], [0.027, 0.219], [0.0285, 0.222], [0.0285, 0.236], [0.026, 0.242], [0.012, 0.244], [1e-4, 0.244]], M.black, [0, 0, 0], { seg: 48 });
  k.lathe([[0.0302, 0.2195], [0.0312, 0.2215], [0.0302, 0.2235], [0.0312, 0.2255], [0.0302, 0.2275]], st, [0, 0, 0], { seg: 48 }); inner.add(k.build('flaskBody'));
  const lid = new THREE.Group(), l = new Kit(63); l.lathe([[1e-4, 0.058], [0.026, 0.058], [0.0315, 0.0555], [0.0345, 0.05], [0.0368, 0.036], [0.038, 0.004], [0.0385, 0.0005], [0.0378, 0], [0.0362, 0.001], [0.0355, 0.034], [0.033, 0.047], [0.028, 0.0525], [1e-4, 0.0535]], st, [0, 0, 0], { seg: 64 }).lathe([[0.0374, 0.016], [0.0384, 0.0165], [0.0384, 0.0195], [0.0372, 0.02]], M.black, [0, 0, 0], { seg: 64 }); lid.add(l.build('flaskLid')); lid.position.y = 0.207; inner.add(lid);
  return { group, inner, lid, radius: R, length: 0.265, setLid(on) { lid.visible = !!on; }, // lay it on a floor point, axis along heading (0 = +z), roll = angle turned = distance / radius
    lay(p, heading = 0, roll = 0) { group.position.set(p[0], p[1] + R, p[2]); group.rotation.set(0, heading, 0, 'YXZ'); inner.rotation.set(PI / 2, roll, 0, 'XYZ'); inner.position.set(0, 0, -0.13); }, stand(p, yaw = 0) { group.position.set(...p); group.rotation.set(0, yaw, 0); inner.rotation.set(0, 0, 0); inner.position.set(0, 0, 0); } };
}
export function makeMug({ tea = true } = {}) {
  const group = new THREE.Group(); group.name = 'mug'; const k = new Kit(64), c = MT('#b9b3a2', 0.22, 0, K.enamel, 0.12);
  k.lathe([[1e-4, 0.003], [0.026, 0.003], [0.028, 0], [0.032, 0.002], [0.0385, 0.011], [0.0405, 0.03], [0.0405, 0.086], [0.0412, 0.0925], [0.0402, 0.0945], [0.0385, 0.0935], [0.0372, 0.086], [0.0368, 0.02], [0.031, 0.008], [1e-4, 0.007]], c, [0, 0, 0], { seg: 64 }).tube([[0.039, 0.077, 0], [0.055, 0.079, 0], [0.066, 0.066, 0], [0.066, 0.043, 0], [0.056, 0.027, 0], [0.039, 0.024, 0]], 0.0052, c, { n: 48, seg: 14 });
  for (const y of [0.0765, 0.0815]) k.lathe([[0.0407, y - 0.0012], [0.0411, y], [0.0407, y + 0.0012]], MT('#2f4a66', 0.25, 0, K.enamel, 0.2), [0, 0, 0], { seg: 64 }); group.add(k.build('mugBody'));
  if (tea) { const t = new THREE.Mesh(new THREE.CircleGeometry(0.0372, 48), new THREE.MeshStandardMaterial({ color: '#3a1d0c', roughness: 0.07 })); t.rotation.x = -PI / 2; t.position.y = 0.074; t.name = 'tea'; group.add(t); }
  return { group, height: 0.0945 };
}
export function makeScrewdriver() { // lies along z, tip at +z
  const group = new THREE.Group(); group.name = 'screwdriver'; const k = new Kit(65), hd = MT('#6e2015', 0.34, 0, K.plain, 0.2); k.push([0, 0.0145, -0.115], 0, PI / 2);
  k.lathe([[1e-4, 0], [0.009, 0.0005], [0.0125, 0.005], [0.0145, 0.02], [0.0135, 0.05], [0.0135, 0.085], [0.0105, 0.095], [0.0125, 0.103], [0.0085, 0.109], [1e-4, 0.11]], hd, [0, 0, 0], { seg: 40 }); for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; k.box(0.005, 0.06, 0.0025, M.black, [Math.sin(a) * 0.0128, 0.055, Math.cos(a) * 0.0128], { r: [0, a, 0], rad: 0.001 }); }
  k.cyl(0.0033, 0.0033, 0.112, M.steel, [0, 0.165, 0], { seg: 20 }).box(0.0072, 0.016, 0.0014, M.steel, [0, 0.224, 0], { rad: 0.0005 }).pop(); group.add(k.build('screwdriverBody')); return { group };
}
export function makeCase() { // hard equipment case, front with latches at +z
  const group = new THREE.Group(); group.name = 'case'; const k = new Kit(66), b = MT('#25282a', 0.7, 0, K.plain, 0.45), W = 0.52, H = 0.23, D = 0.4;
  k.box(W, H * 0.6, D, b, [0, H * 0.3 + 0.006, 0], { rad: 0.022 }).box(W, H * 0.4, D, b, [0, H * 0.8 + 0.008, 0], { rad: 0.022 }).box(W + 0.012, 0.014, D + 0.012, b, [0, H * 0.6 + 0.001, 0], { rad: 0.005 }).box(W + 0.012, 0.012, D + 0.012, b, [0, H * 0.6 + 0.016, 0], { rad: 0.005 });
  for (const x of [-0.2, -0.07, 0.07, 0.2]) k.box(0.022, H * 0.5, 0.012, b, [x, H * 0.27, D / 2 + 0.003], { rad: 0.004 }).box(0.022, 0.012, D * 0.86, b, [x, H + 0.009, 0], { rad: 0.004 }); for (const x of [-0.135, 0.135]) k.box(0.056, 0.068, 0.014, M.black, [x, H * 0.62, D / 2 + 0.013], { rad: 0.004 }).box(0.05, 0.012, 0.012, M.grey, [x, H * 0.76, D / 2 + 0.017], { rad: 0.003 });
  k.tube([[-0.075, H * 0.46, D / 2 + 0.004], [-0.07, H * 0.44, D / 2 + 0.038], [0, H * 0.44, D / 2 + 0.043], [0.07, H * 0.44, D / 2 + 0.038], [0.075, H * 0.46, D / 2 + 0.004]], 0.0105, M.rubber, { n: 40 }); for (const x of [-1, 1]) for (const z of [-1, 1]) k.box(0.04, 0.012, 0.04, M.rubber, [x * 0.21, 0.006, z * 0.15], { rad: 0.004 });
  k.box(0.09, 0.0012, 0.05, MT('#8d8d84', 0.6, 0, K.plain, 0.6), [0.1, H + 0.0088, -0.02], { rad: 0.0004 }); group.add(k.build('caseBody')); return { group, size: [W, H, D] };
}
export function makeSlateKey() { // an iron key lying on the ground under a roofing slate; slate(k) lifts and slides the slate off
  const group = new THREE.Group(); group.name = 'slateKey'; const s = new Kit(67), S = MT('#3b4148', 0.62, 0, K.slate, 0.14), R = rng(5), sh = new THREE.Shape(), pts = [];
  for (const [x0, y0, x1, y1] of [[-0.125, -0.2, 0.125, -0.2], [0.125, -0.2, 0.125, 0.2], [0.125, 0.2, -0.125, 0.2], [-0.125, 0.2, -0.125, -0.2]]) for (let i = 0; i < 22; i++) pts.push([lerp(x0, x1, i / 22) + (R() - 0.5) * 0.005, lerp(y0, y1, i / 22) + (R() - 0.5) * 0.005]); pts.forEach((p, i) => (i ? sh.lineTo(...p) : sh.moveTo(...p)));
  s.add(new THREE.ExtrudeGeometry(sh, { depth: 0.006, bevelEnabled: true, bevelSize: 0.0016, bevelThickness: 0.0014, bevelSegments: 2 }), S, { r: [-PI / 2, 0, 0], p: [0, 0.0014, 0] }); const slate = new THREE.Group(); slate.add(s.build('slateMesh')); group.add(slate);
  const k = new Kit(68), I = MT('#3a3632', 0.5, 0.85, K.rust, 0.45), ring = []; for (let i = 0; i < 28; i++) { const a = (i / 28) * TAU; ring.push([Math.cos(a) * 0.0135, 0.0038, -0.036 + Math.sin(a) * 0.0165]); } k.tube(ring, 0.0028, I, { closed: true, n: 80, seg: 10 }); k.between([0, 0.0038, -0.02], [0, 0.0038, 0.052], [[0.0048, 0], [0.0032, 0.05], [0.0048, 0.1], [0.0032, 0.15], [0.0031, 0.9], [0.0035, 1]], I);
  k.box(0.015, 0.003, 0.005, I, [0.009, 0.0038, 0.036], { rad: 0.0008 }).box(0.017, 0.003, 0.004, I, [0.01, 0.0038, 0.0465], { rad: 0.0008 }).box(0.007, 0.003, 0.018, I, [0.006, 0.0038, 0.041], { rad: 0.0008 }); const key = new THREE.Group(); key.name = 'key'; key.add(k.build('keyMesh')); group.add(key);
  const api = { group, slate, key, lift(q) { q = clamp(q); slate.position.set(0.24 * q, 0.008 + 0.07 * Math.sin(q * PI) * (1 - q * 0.3), 0.03 * q); slate.rotation.set(0.02, 0.12 * q, 0.35 * Math.sin(q * PI) + 0.015); } }; api.lift(0); return api;
}

// ---------- 5. furniture ----------
const B = {
  table(k) { const [w, h, d] = FURNITURE.table.size, L = MT('#7d694d', 0.66, 0, K.wood, 0.3), P = M.cream; const n = 5; for (let i = 0; i < n; i++) k.box(w, 0.026, d / n - 0.0015, L, [0, h - 0.013, (i + 0.5) * d / n - d / 2], { rad: 0.003, wf: (x, y, z) => clamp(0.65 - Math.hypot(x / w, 0) * 0.7) });
    for (const s of [-1, 1]) { k.box(w - 0.18, 0.1, 0.022, P, [0, h - 0.078, s * (d / 2 - 0.07)]); k.box(0.022, 0.1, d - 0.18, P, [s * (w / 2 - 0.09), h - 0.078, 0]); for (const z of [-1, 1]) { const x = s * (w / 2 - 0.09), Z = z * (d / 2 - 0.08); k.box(0.066, 0.13, 0.066, P, [x, h - 0.09, Z]); k.between([x, 0, Z], [x, h - 0.15, Z], [[0.018, 0], [0.025, 0.03], [0.021, 0.08], [0.024, 0.2], [0.033, 0.7], [0.031, 0.86], [0.02, 0.9], [0.033, 0.935], [0.024, 0.965], [0.032, 1]], P); } }
    k.cyl(0.011, 0.014, 0.018, M.pine, [0.15, h - 0.09, d / 2 - 0.05], { r: [PI / 2, 0, 0] }); },
  tableChair(k) { chairInto(k, { cushion: false, worn: false, wood: MT('#5c4630', 0.62, 0, K.wood, 0.1) }); },
  sink(k) { const G = M.green, w = 1.45, W = M.white; // Belfast sink between a cupboard and a wooden draining board
    k.box(0.43, 0.74, 0.5, G, [-0.507, 0.45, -0.02]).box(0.43, 0.74, 0.5, G, [0.507, 0.45, -0.02]).box(1.4, 0.08, 0.44, M.dark, [0, 0.04, -0.03]); for (const s of [-1, 1]) { const x = s * 0.507; k.box(0.39, 0.62, 0.02, G, [x, 0.45, 0.24]); k.box(0.27, 0.48, 0.008, G, [x, 0.45, 0.248], { rad: 0.003 }).cyl(0.012, 0.016, 0.02, M.brass, [x - s * 0.165, 0.5, 0.26], { r: [PI / 2, 0, 0] }); }
    const y = 0.86, D = 0.52, PN = MT('#6f5c45', 0.8, 0, K.wood, 0.1); k.box(0.56, 0.26, 0.022, W, [0, y - 0.13, D / 2 + 0.01], { rad: 0.01 }).box(0.56, 0.26, 0.022, W, [0, y - 0.13, -D / 2 + 0.03], { rad: 0.01 }).box(0.022, 0.26, D - 0.04, W, [-0.269, y - 0.13, 0.015], { rad: 0.01 }).box(0.022, 0.26, D - 0.04, W, [0.269, y - 0.13, 0.015], { rad: 0.01 }).box(0.53, 0.02, D - 0.04, W, [0, y - 0.245, 0.015]).cyl(0.03, 0.03, 0.004, M.brass, [0.05, y - 0.234, 0.0]);
    for (const s of [-1, 1]) for (let i = 0; i < 9; i++) k.box(0.445, 0.022, 0.056, PN, [s * 0.5, y + 0.006 - (i % 2) * 0.004, -0.235 + i * 0.058], { rad: 0.004 });
    k.box(w, 0.13, 0.018, W, [0, y + 0.09, -0.272], { rad: 0.003 });
    for (const s of [-1, 1]) { const x = s * 0.09; k.tube([[x, y + 0.1, -0.262], [x, y + 0.1, -0.21], [x * 0.95, y + 0.104, -0.13], [x * 0.9, y + 0.095, -0.098], [x * 0.9, y + 0.065, -0.092]], 0.0115, M.brass, { n: 40, seg: 14 }).cyl(0.02, 0.02, 0.008, M.brass, [x, y + 0.1, -0.26], { r: [PI / 2, 0, 0] }).cyl(0.01, 0.013, 0.05, M.brass, [x, y + 0.13, -0.195]).cyl(0.016, 0.016, 0.012, M.brass, [x, y + 0.112, -0.195]); for (const a of [0, PI / 2]) k.rod([x - Math.cos(a) * 0.032, y + 0.158, -0.195 - Math.sin(a) * 0.032], [x + Math.cos(a) * 0.032, y + 0.158, -0.195 + Math.sin(a) * 0.032], 0.0052, M.brass); }
    k.box(0.08, 0.022, 0.05, MT('#9c9a7a', 0.6, 0, K.plain, 0.2), [0.42, y + 0.028, -0.2], { rad: 0.009 }); },
  range(k) { const I = MT('#262524', 0.5, 0.4, K.rust, 0.2), E = MT('#8b8165', 0.28, 0, K.enamel, 0.6); k.box(1.0, 0.06, 0.6, I, [0, 0.03, 0]).box(0.98, 0.76, 0.58, E, [0, 0.44, -0.01], { rad: 0.02 }).box(1.04, 0.045, 0.66, I, [0, 0.845, 0.01], { rad: 0.012 });
    for (const [x, y, w, h] of [[-0.24, 0.55, 0.42, 0.4], [0.25, 0.66, 0.4, 0.2], [0.25, 0.42, 0.4, 0.2], [-0.24, 0.2, 0.42, 0.2], [0.25, 0.2, 0.4, 0.14]]) k.box(w, h, 0.028, E, [x, y, 0.29], { rad: 0.012 }).box(w * 0.86, h * 0.84, 0.01, E, [x, y, 0.305], { rad: 0.005 }).rod([x - w * 0.36, y + h * 0.34, 0.335], [x + w * 0.36, y + h * 0.34, 0.335], 0.008, M.chrome).cyl(0.007, 0.007, 0.03, M.tin, [x + w * 0.33, y + h * 0.34, 0.32], { r: [PI / 2, 0, 0] }).cyl(0.007, 0.007, 0.03, M.tin, [x - w * 0.33, y + h * 0.34, 0.32], { r: [PI / 2, 0, 0] });
    for (const x of [-0.26, 0.26]) k.lathe([[1e-4, 0.03], [0.05, 0.034], [0.15, 0.028], [0.17, 0.012], [0.172, 0]], M.tin, [x, 0.868, 0.02], { seg: 48 }).tube([[x - 0.05, 0.9, 0.12], [x - 0.04, 0.925, 0.15], [x + 0.04, 0.925, 0.15], [x + 0.05, 0.9, 0.12]], 0.006, M.chrome); k.rod([-0.5, 0.79, 0.37], [0.5, 0.79, 0.37], 0.011, M.chrome); for (const x of [-0.47, 0.47]) k.cyl(0.009, 0.009, 0.07, M.tin, [x, 0.79, 0.34], { r: [PI / 2, 0, 0] });
    k.cyl(0.07, 0.07, 1.54, I, [-0.3, 1.63, -0.2], { seg: 32 }).cyl(0.085, 0.085, 0.05, I, [-0.3, 0.9, -0.2], { seg: 32 }); // flue pipe; a kettle left on the plate
    k.lathe([[1e-4, 0], [0.085, 0], [0.095, 0.01], [0.093, 0.06], [0.07, 0.1], [0.045, 0.112], [0.043, 0.118], [0.012, 0.126], [0.012, 0.136], [1e-4, 0.14]], MT('#33474a', 0.3, 0.1, K.enamel, 0.8), [0.26, 0.897, 0.0], { seg: 48 }).tube([[0.19, 0.975, 0], [0.2, 1.06, 0], [0.26, 1.085, 0], [0.32, 1.06, 0], [0.33, 0.975, 0]], 0.006, I).tube([[0.33, 0.93, 0.02], [0.375, 0.965, 0.03], [0.39, 1.0, 0.035]], 0.011, MT('#33474a', 0.3, 0.1, K.enamel, 0.8)); },
  dresser(k) { const D = MT('#4b3523', 0.55, 0, K.wood, 0.1), w = 1.3, d = 0.44; k.box(w, 0.8, d - 0.04, D, [0, 0.44, 0]).box(w + 0.05, 0.03, d + 0.02, D, [0, 0.86, 0.005], { wf: () => 0.35 }).box(w, 0.06, d - 0.06, M.dark, [0, 0.03, 0]);
    for (let i = 0; i < 3; i++) { const x = (i - 1) * 0.42; k.box(0.395, 0.14, 0.02, D, [x, 0.745, d / 2 - 0.012]).cyl(0.012, 0.017, 0.022, M.brass, [x, 0.745, d / 2 + 0.008], { r: [PI / 2, 0, 0] }).box(0.395, 0.54, 0.018, D, [x, 0.375, d / 2 - 0.014]).box(0.27, 0.4, 0.008, D, [x, 0.375, d / 2 - 0.002], { rad: 0.003 }).cyl(0.01, 0.014, 0.02, M.brass, [x + 0.16, 0.42, d / 2 + 0.004], { r: [PI / 2, 0, 0] }); }
    for (const s of [-1, 1]) k.box(0.024, 1.14, 0.22, D, [s * (w / 2 - 0.02), 1.445, -0.1]); k.box(w + 0.05, 0.04, 0.27, D, [0, 2.03, -0.09]).box(w - 0.02, 1.14, 0.012, D, [0, 1.445, -0.205]); const R = rng(9), pl = MT('#a8a493', 0.22, 0, K.enamel, 0.35), pb = MT('#8c98a0', 0.22, 0, K.enamel, 0.3);
    for (const y of [1.2, 1.5, 1.78]) { k.box(w - 0.05, 0.02, 0.2, D, [0, y, -0.1]); for (let i = 0; i < 6; i++) if (R() > 0.28) { const x = -0.5 + i * 0.2, r = 0.075 + R() * 0.02; k.lathe([[1e-4, 0.004], [r * 0.6, 0.002], [r * 0.68, 0.008], [r, 0.017], [r * 0.995, 0.021], [r * 0.7, 0.013], [r * 0.6, 0.009], [1e-4, 0.009]], R() > 0.5 ? pl : pb, [x, y + 0.01 + r, -0.165], { r: [PI / 2 - 0.2, 0, 0], seg: 36 }); } }
    for (const x of [-0.45, -0.2, 0.34]) k.lathe([[1e-4, 0], [0.045, 0], [0.05, 0.01], [0.05, 0.12], [0.04, 0.135], [0.041, 0.145], [1e-4, 0.15]], x > 0 ? M.tin : pl, [x, 0.876, -0.05], { seg: 36 }); },
  armchair(k) { const C = MT('#4d4a37', 0.95, 0, K.cloth, 0.2), W = M.dark; k.pill(0.6, 0.2, 0.62, [0.3, 0.42], C, [0, 0.36, 0.04], { nv: 26, top: (x, z) => -0.035 * Math.exp(-(x * x * 14 + (z - 0.02) ** 2 * 12)), wf: (x, y, z) => clamp(1 - Math.hypot(x, z) * 3) }); k.box(0.72, 0.18, 0.7, C, [0, 0.22, 0], { rad: 0.05 });
    k.push([0, 0.62, -0.31], 0, -0.2); k.pill(0.68, 0.86, 0.2, [0.5, 0.42], C, [0, 0.05, 0], { nv: 44, grain: 'y', wf: (x, y, z) => clamp(y * 2.2 - 0.3) * clamp(1.2 - Math.abs(x) * 4) }); for (const s of [-1, 1]) k.pill(0.13, 0.44, 0.24, [0.6, 0.5], C, [s * 0.31, 0.2, 0.09], { nv: 24 }); k.pop();
    for (const s of [-1, 1]) { k.pill(0.17, 0.44, 0.7, [0.45, 0.45], C, [s * 0.36, 0.38, 0.03], { nv: 30, wf: (x, y, z) => clamp((y - 0.12) * 9) * clamp(0.6 + z * 2.5) }); k.pill(0.2, 0.13, 0.7, [0.45, 0.8], C, [s * 0.36, 0.585, 0.04], { nv: 20, wf: (x, y, z) => clamp(y * 14) * clamp(0.5 + z * 2) }); for (const z of [-0.28, 0.3]) k.between([s * 0.3, 0, z], [s * 0.3, 0.15, z], [[0.012, 0], [0.016, 0.1], [0.024, 0.6], [0.02, 0.8], [0.026, 1]], W); } },
  bed(k, { mattress = true } = {}) { const I = MT('#33312e', 0.5, 0.4, K.rust, 0.4), w = 0.98, L = 1.92; // head at -z
    for (const [z, h] of [[-L / 2, 1.16], [L / 2, 0.86]]) { for (const s of [-1, 1]) { const x = s * w / 2; k.rod([x, 0.05, z], [x, h - 0.06, z], 0.0165, I, { seg: 20 }); k.lathe([[1e-4, 0], [0.018, 0.002], [0.012, 0.012], [0.026, 0.03], [0.026, 0.045], [0.012, 0.062], [1e-4, 0.066]], M.brass, [x, h - 0.064, z], { seg: 28 }).cyl(0.018, 0.02, 0.05, M.tin, [x, 0.026, z]).cyl(0.022, 0.022, 0.03, I, [x, 0.34, z]); }
      const bow = []; for (let i = 0; i <= 12; i++) { const u = i / 6 - 1; bow.push([u * w / 2, h - 0.1 + 0.07 * (1 - u * u), z]); } k.tube(bow, 0.012, I, { n: 48, seg: 12 }); k.rod([-w / 2, 0.42, z], [w / 2, 0.42, z], 0.01, I); k.rod([-w / 2, h * 0.68, z], [w / 2, h * 0.68, z], 0.008, I); for (let i = 1; i < 8; i++) { const u = i / 4 - 1; k.rod([u * w / 2, 0.42, z], [u * w / 2, h - 0.1 + 0.07 * (1 - u * u), z], 0.0062, I, { seg: 10 }).lathe([[0.006, 0], [0.012, 0.01], [0.013, 0.02], [0.006, 0.032]], I, [u * w / 2, h * 0.68 - 0.016, z], { seg: 12 }); } }
    for (const s of [-1, 1]) k.box(0.034, 0.034, L - 0.02, I, [s * (w / 2 - 0.01), 0.335, 0]).box(0.004, 0.05, L - 0.02, I, [s * (w / 2 + 0.006), 0.34, 0]); for (let i = 0; i < 9; i++) k.box(w - 0.03, 0.004, 0.03, M.rusty, [0, 0.352, -0.84 + i * 0.21]); for (let i = 0; i < 6; i++) k.box(0.022, 0.003, L - 0.05, M.rusty, [-0.4 + i * 0.16, 0.356, 0]);
    if (mattress) { const T = MT('#a09a88', 0.95, 0, K.ticking, 0.2), sag = (x, z) => -0.045 * Math.exp(-(x * x * 9 + z * z * 2.2)) + 0.007 * Math.cos(z * 24) * Math.cos(x * 24); k.pill(w - 0.03, 0.15, L - 0.05, [0.16, 0.42], T, [0, 0.43, 0], { nu: 160, nv: 34, off: false, grain: 'y', top: sag, bottom: (x, z) => -0.015 * Math.exp(-(x * x * 8 + z * z * 3)) }); const edge = y => { const q = []; for (let i = 0; i < 64; i++) { const a = (i / 64) * TAU, c = 0.99; q.push([(w - 0.03) / 2 * c * sgp(Math.cos(a), 0.16), y, (L - 0.05) / 2 * c * sgp(Math.sin(a), 0.16)]); } return q; }; for (const y of [0.392, 0.468]) k.tube(edge(y), 0.0045, T, { closed: true, n: 260, seg: 7 }); } },
  drawers(k) { const D = MT('#54391f', 0.42, 0, K.wood, 0.12), w = 0.92, d = 0.45; k.box(w - 0.02, 0.86, d - 0.03, D, [0, 0.53, -0.01]).box(w + 0.04, 0.026, d + 0.02, D, [0, 0.972, 0], { rad: 0.008, wf: () => 0.3 }).box(w, 0.08, d - 0.01, D, [0, 0.075, 0]); for (const s of [-1, 1]) for (const z of [-0.18, 0.18]) k.between([s * 0.41, 0, z], [s * 0.41, 0.05, z], [[0.022, 0], [0.034, 0.5], [0.028, 1]], D);
    const dr = (x, y, W, H, o = 0) => { k.box(W, H, 0.022, D, [x, y, d / 2 - 0.02 + o], { rad: 0.006 }); for (const s of W > 0.6 ? [-1, 1] : [0]) k.lathe([[1e-4, 0], [0.02, 0], [0.022, 0.003], [0.008, 0.008], [0.01, 0.016], [0.019, 0.022], [0.018, 0.031], [1e-4, 0.035]], D, [x + s * W * 0.3, y, d / 2 - 0.01 + o], { r: [PI / 2, 0, 0], seg: 28 }); }; dr(-0.222, 0.87, 0.43, 0.15); dr(0.222, 0.87, 0.43, 0.15, 0.03); dr(0, 0.68, 0.875, 0.195); dr(0, 0.46, 0.875, 0.215, 0.006); dr(0, 0.23, 0.875, 0.215); },
  bedFront(k) { B.bed(k, { mattress: false }); },
  bathtub(k) { const E = M.white, w = 0.72, L = 1.62, n = 88, m = 30, pos = [], ix = []; // roll-top bath, long axis z, taps at -z
    const prof = []; for (let i = 0; i <= 13; i++) { const u = i / 13; prof.push([Math.pow(u, 0.42) * 0.9 - 0.02, 0.16 + 0.43 * Math.pow(u, 2.6), 1]); } prof.push([0.93, 0.605], [0.965, 0.618], [1.0, 0.612], [1.012, 0.598], [0.995, 0.585], [0.955, 0.58]); for (let i = 0; i <= 10; i++) { const u = 1 - i / 10; prof.push([(Math.pow(u, 0.42) * 0.9 - 0.02) * 1.045 + 0.005, 0.135 + 0.445 * Math.pow(u, 2.6)]); }
    prof.forEach(([s, y]) => { s = Math.max(s, 0.001); for (let i = 0; i < n; i++) { const a = (i / n) * TAU, sl = Math.sin(a) > 0 ? 1 - 0.1 * (1 - (y - 0.13) / 0.49) * Math.sin(a) : 1; pos.push((w / 2) * s * sgp(Math.cos(a), 0.78), y, (L / 2) * s * sl * sgp(Math.sin(a), 0.78)); } }); for (let j = 0; j < prof.length - 1; j++) for (let i = 0; i < n; i++) { const a = j * n + i, b = j * n + ((i + 1) % n); ix.push(a, b, a + n, b, b + n, a + n); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setIndex(ix); g.computeVertexNormals(); k.add(g, E, { wf: (x, y, z) => clamp(0.85 - y * 0.9) + (z < -0.4 ? 0.2 : 0) });
    for (const x of [-1, 1]) for (const z of [-0.42, 0.36]) k.tube([[x * 0.15, 0.22, z], [x * 0.235, 0.17, z], [x * 0.25, 0.08, z], [x * 0.3, 0.015, z]], 0.024, M.iron, { n: 24 }).pill(0.08, 0.035, 0.07, [0.7, 0.7], M.iron, [x * 0.3, 0.017, z], { nu: 20, nv: 10 }); for (const x of [-0.08, 0.08]) k.tube([[x, 0.5, -0.86], [x, 0.7, -0.86], [x, 0.735, -0.83], [x, 0.735, -0.75], [x, 0.71, -0.73]], 0.011, M.brass, { n: 40 }).rod([x - 0.03, 0.775, -0.86], [x + 0.03, 0.775, -0.86], 0.006, M.brass).cyl(0.009, 0.011, 0.06, M.brass, [x, 0.75, -0.86]).rod([x, 0, -0.86], [x, 0.52, -0.86], 0.009, M.tin); k.cyl(0.022, 0.022, 0.004, M.brass, [0, 0.163, -0.48]); },
  basin(k) { const E = M.white, y = 0.8; k.pill(0.56, 0.2, 0.42, [0.5, 0.45], E, [0, y - 0.1, 0], { nu: 72, nv: 34, top: (x, z) => { const r = Math.hypot(x / 0.215, (z - 0.035) / 0.145); return -0.125 * (1 - Math.min(1, r) ** 4); }, wf: () => 0.5 }).box(0.56, 0.09, 0.02, E, [0, y + 0.03, -0.2], { rad: 0.008 }); k.lathe([[0.1, 0], [0.09, 0.03], [0.062, 0.1], [0.055, 0.35], [0.07, 0.56], [0.12, 0.66]], E, [0, 0, -0.04], { seg: 36 });
    for (const x of [-0.17, 0.17]) k.cyl(0.011, 0.014, 0.05, M.brass, [x, y + 0.02, -0.15]).tube([[x, y + 0.03, -0.15], [x, y + 0.045, -0.11], [x * 0.9, y + 0.025, -0.075]], 0.009, M.brass).rod([x - 0.024, y + 0.052, -0.15], [x + 0.024, y + 0.052, -0.15], 0.0052, M.brass); },
};
export const BASIN = { p: [-3.0, Y1, -4.76], yaw: 0 }; // under the bathroom window
export function dressHouse({ which = null, notebook = true, mat = sharedMat() } = {}) { // which: null for all, 'down', 'up', or a list of FURNITURE names (plus 'basin')
  const group = new THREE.Group(); group.name = 'furniture'; const items = {}, solids = [], all = { ...FURNITURE, basin: BASIN }, want = n => which === null || (Array.isArray(which) ? which.includes(n) : which === (all[n].p[1] > 1 ? 'up' : 'down'));
  for (const [name, y] of [['downstairs', Y0], ['upstairs', Y1]]) { const g = new THREE.Group(); g.name = name; group.add(g); const k = new Kit(y ? 90 : 80);
    for (const n in B) { const f = all[n]; if (f.p[1] !== y || !want(n)) continue; const from = k.g.length; k.push(f.p, f.yaw); B[n](k); k.pop(); const box = new THREE.Box3(); for (const q of k.g.slice(from)) { q.computeBoundingBox(); box.union(q.boundingBox); } items[n] = { name: n, p: V(...f.p), yaw: f.yaw, box, floor: name }; }
    if (k.g.length) { const m = k.build('furniture_' + name, mat); g.add(m); solids.push(m); } group[name] = g; }
  let chair = null; if (want('chair')) { chair = makeChair({ notebook }); chair.group.position.set(...FURNITURE.chair.p); chair.group.rotation.y = FURNITURE.chair.yaw; group.downstairs.add(chair.group); solids.push(chair.body); const box = new THREE.Box3().setFromObject(chair.body); items.chair = { name: 'chair', p: V(...FURNITURE.chair.p), yaw: 0, box, floor: 'downstairs' }; }
  group.updateMatrixWorld(true); return { group, down: group.downstairs, up: group.upstairs, chair, items, solids };
}

// ---------- 6. eleven doors in the barn ----------
export function makeDoorStack() { // leans back on a wall at z = -0.55; nearest door at the front. About 2.9 wide, 2.05 high
  const group = new THREE.Group(); group.name = 'doorStack'; const k = new Kit(71), R = rng(72), H = 1.98, W = 0.76, T = 0.035, cols = ['#6d6856', '#4f5a50', '#7d7664', '#4c3c2d', '#5d666b', '#5c5545', '#756c58', '#3f4a48', '#6b5f4b', '#4a3b2c', '#5a6158'], num = [];
  const cv = document.createElement('canvas'); cv.width = 1536; cv.height = 1024; const cx = cv.getContext('2d'); cx.clearRect(0, 0, 1536, 1024); const cell = i => [(i % 4) * 384, Math.floor(i / 4) * 341];
  const order = [7, 3, 10, 1, 5, 11, 2, 8, 4, 9, 6]; const gp = [], gu = [], gi = [], gn = [];
  for (let i = 0; i < 11; i++) { // 0 = furthest back
    const lean = 0.1 + 0.012 * (10 - i) * 0.4 + (R() - 0.5) * 0.012, x = -0.98 + i * 0.186 + (R() - 0.5) * 0.05, z = -0.30 + i * (T + 0.017), wide = W * (0.94 + R() * 0.1), hi = H * (0.965 + R() * 0.05), rz = (R() - 0.5) * 0.022, yaw = (R() - 0.5) * 0.03, c = i % 4 === 3 ? MT(cols[i], 0.68, 0, K.wood, 0.05) : MT(cols[i], 0.58, 0, K.paint, 0.3 + R() * 0.25); k.push([x, 0, z], yaw, -lean, rz);
    const st = 0.1, rl = [[0.1, 0.2], [0.92, 0.17], [hi - 0.055, 0.11]]; for (const s of [-1, 1]) k.box(st, hi, T, c, [s * (wide / 2 - st / 2), hi / 2, 0], { rad: 0.003 }); for (const [y, h] of rl) k.box(wide - 2 * st + 0.002, h, T - 0.0006, c, [0, y, 0], { rad: 0.002, grain: 'x' }); k.box(0.085, hi - 0.2, T - 0.001, c, [0, hi / 2, 0], { rad: 0.002 });
    for (const s of [-1, 1]) for (const [a, b] of [[0.2, 0.835], [1.005, hi - 0.11]]) { const pw = wide / 2 - st - 0.0425, px = s * (0.0425 + pw / 2); k.box(pw, b - a, 0.012, c, [px, (a + b) / 2, 0], { rad: 0.002 }); const e = 0.014; k.box(pw, e, e, c, [px, a + e / 2, 0.009], { rad: 0.005 }).box(pw, e, e, c, [px, b - e / 2, 0.009], { rad: 0.005 }).box(e, b - a, e, c, [px - pw / 2 + e / 2, (a + b) / 2, 0.009], { rad: 0.005 }).box(e, b - a, e, c, [px + pw / 2 - e / 2, (a + b) / 2, 0.009], { rad: 0.005 }); }
    const ks = i % 3 ? 1 : -1; k.lathe([[1e-4, 0], [0.026, 0], [0.027, 0.004], [0.01, 0.009], [0.01, 0.026], [0.024, 0.036], [0.027, 0.047], [0.021, 0.057], [1e-4, 0.06]], i % 2 ? M.brass : M.black, [ks * (wide / 2 - 0.05), 0.95, T / 2], { r: [PI / 2, 0, 0], seg: 28 }).box(0.03, 0.09, 0.003, M.iron, [ks * (wide / 2 - 0.05), 0.86, T / 2 + 0.001], { rad: 0.001 }); for (const y of [0.25, hi - 0.25]) k.box(0.028, 0.09, 0.004, M.rusty, [-ks * (wide / 2 - 0.006), y, T / 2 + 0.0005], { rad: 0.001 });
    const mtx = k.st.at(-1); // chalk number on the free (left) strip of each door: clear of the door in front
    const n = order[i], [ax, ay] = cell(i), sw = n > 9 ? 0.2 : 0.13, sh = 0.16, X = i === 10 ? 0 : -wide / 2 + 0.015 + sw / 2 - (n > 9 ? 0.014 : 0), Y = i === 10 ? 0.93 : 1.52 - (i % 3) * 0.05; cx.save(); cx.beginPath(); cx.rect(ax, ay, 384, 341); cx.clip(); const segs = strokeText(String(n), { size: 132, seed: 300 + n, slant: 0.08, tremor: 0.03 }), xs = segs.flat().map(q => q.x), x0 = Math.min(...xs), x1 = Math.max(...xs), ox = ax + 192 - (x0 + x1) / 2, oy = ay + 275; const Q = rng(500 + n);
    for (const s of segs) for (let j = 1; j < s.length; j++) { const L = Math.hypot(s[j].x - s[j - 1].x, s[j].y - s[j - 1].y), m = Math.ceil(L * 5); for (let q = 0; q < m; q++) { const u = q / m, a = Q() * TAU, r = Math.sqrt(Q()) * 13; cx.fillStyle = `rgba(226,222,208,${0.1 + 0.75 * Q() * Q()})`; const d = 1 + Q() * 3; cx.fillRect(ox + lerp(s[j - 1].x, s[j].x, u) + Math.cos(a) * r, oy - lerp(s[j - 1].y, s[j].y, u) + Math.sin(a) * r, d, d); } } for (let q = 0; q < 900; q++) { cx.fillStyle = `rgba(214,210,196,${0.05 * Q()})`; cx.fillRect(ax + 60 + Q() * 264, ay + 90 + Q() * 220, 2 + Q() * 16, 2 + Q() * 4); } cx.restore();
    const b0 = gp.length / 3, z1 = T / 2 + 0.0016; for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { const q = V(X + (u - 0.5) * sw * (n > 9 ? 1.25 : 1.4), Y + (v - 0.5) * sh, z1).applyMatrix4(mtx), nn = V(0, 0, 1).transformDirection(mtx); gp.push(q.x, q.y, q.z); gn.push(nn.x, nn.y, nn.z); gu.push((ax + u * 384) / 1536, 1 - (ay + (1 - v) * 341) / 1024); } gi.push(b0, b0 + 1, b0 + 2, b0, b0 + 2, b0 + 3); num.push({ n, at: V(X, Y, z1).applyMatrix4(mtx) }); k.pop(); }
  const doors = k.build('oldDoors'); group.add(doors);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(gn, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(gu, 2)); g.setIndex(gi); const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4;
  const chalk = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tx, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); chalk.name = 'chalkNumbers'; chalk.receiveShadow = true; group.add(chalk);
  return { group, numbers: num, solids: [doors] };
}
