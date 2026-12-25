// Parts shared by the scenes: backdrops, glows, stars, the sugar cube, the neutron star with its beams and field lines.
import { THREE, NOISE, PI, TAU, W, H, clamp, lerp, rng } from './core.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
export { mergeGeometries, RoundedBoxGeometry };
export const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const col = (h, k = 1) => new THREE.Color(h).multiplyScalar(k);
const add = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };

// full-screen backdrop; the shader gets q (x -0.56..0.56, y -1..1, up) and uT
export function backdrop(body, uniforms = {}, head = '') {
  const m = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { uT: { value: 0 }, ...uniforms }, vertexShader: 'varying vec2 q; void main(){ q = position.xy * vec2(.5625, 1.); gl_Position = vec4(position.xy, 1., 1.); }',
    fragmentShader: `varying vec2 q; uniform float uT; ${NOISE}\n${head}\nvoid main(){ vec3 c = vec3(0.); ${body}\n gl_FragColor = vec4(c, 1.); }` });
  const o = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); o.frustumCulled = false; o.renderOrder = -20; o.userData.u = m.uniforms; return o;
}
export const RIDGE = `float ridge(float x, float s){ float a = .5, r = 0.; for (int i = 0; i < 5; i++) { r += a * abs(2. * vnoise(vec3(x, s, 1.5)) - 1.); x = x * 2.1 + 3.7; a *= .48; } return 1. - r; }`;

// camera-facing glow. k: brightness, rays: strength of soft streaks
export function glow(color, size, k = 1, { pow = 2.2, rays = 0, depthTest = true } = {}) {
  const m = new THREE.ShaderMaterial({ ...add, depthTest, uniforms: { c: { value: new THREE.Color(color) }, k: { value: k }, p: { value: pow }, rays: { value: rays }, uT: { value: 0 }, off: { value: 0 } },
    vertexShader: 'varying vec2 u; uniform float off; void main(){ u = position.xy * 2.; vec4 c = modelViewMatrix * vec4(0., 0., 0., 1.); float s = length(modelMatrix[0].xyz); c.z += off * s; c.xy += position.xy * s; gl_Position = projectionMatrix * c; }',
    fragmentShader: `varying vec2 u; uniform vec3 c; uniform float k, p, rays, uT; ${NOISE}
      void main(){ float r = length(u); if (r > 1.) discard; float f = 1. - r, a = pow(f, p) * .6 + .4 * f * f * exp(-r * 9.) * 2.; if (rays > 0.) { vec2 d = u / max(r, 1e-3); float n = vnoise(vec3(d * 5., uT * .35)) * .6 + vnoise(vec3(d * 13., uT * .5 + 4.)) * .4; a *= 1. + rays * (smoothstep(.35, .8, n) * 2. - .6) * smoothstep(.05, .4, r); } gl_FragColor = vec4(c * max(a, 0.) * k, 1.); }` });
  const o = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m); o.scale.setScalar(size); o.frustumCulled = false; o.renderOrder = 5; o.userData.u = m.uniforms; return o;
}

export function starfield(n, seed, R = 80, k = 1) {
  const r = rng(seed), p = new Float32Array(n * 3), d = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const z = r() * 2 - 1, a = r() * TAU, s = Math.sqrt(1 - z * z), big = Math.pow(r(), 10); p.set([s * Math.cos(a) * R, z * R, s * Math.sin(a) * R], i * 3); d.set([2.2 + 2.4 * r() + 7 * big, 0.35 + 0.6 * r() + 1.6 * big, r() * TAU], i * 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('dat', new THREE.BufferAttribute(d, 3));
  const m = new THREE.ShaderMaterial({ ...add, uniforms: { uT: { value: 0 }, S: { value: window.SCALE || 1 }, k: { value: k } },
    vertexShader: 'uniform float uT, S; attribute vec3 dat; varying float b; varying vec3 c; void main(){ b = dat.y * (.85 + .15 * sin(uT * 1.6 + dat.z)); c = mix(vec3(1., .82, .66), vec3(.68, .84, 1.), fract(dat.z * 3.1)); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_PointSize = max(dat.x * S * 1.6, 1.6); }',
    fragmentShader: 'varying float b; varying vec3 c; uniform float k; void main(){ float r = length(gl_PointCoord * 2. - 1.); gl_FragColor = vec4(c * b * k * exp(-r * r * 3.5) * step(r, 1.), 1.); }' });
  const o = new THREE.Points(g, m); o.frustumCulled = false; o.renderOrder = -10; o.userData.u = m.uniforms; return o;
}

// glittering pressed sugar with an inner blue-white light. side = 1
export function sugarCube(envMap, light = 0.55) {
  const u = { uT: { value: 0 }, uL: { value: light } }, m = new THREE.MeshPhysicalMaterial({ color: '#CFE2FF', roughness: 0.42, clearcoat: 0.25, envMap, envMapIntensity: 0.55 });
  m.onBeforeCompile = s => { Object.assign(s.uniforms, u); s.vertexShader = 'varying vec3 vP;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position;');
    s.fragmentShader = `varying vec3 vP; uniform float uT, uL; ${NOISE}
      vec2 grain(vec3 p){ vec3 i = floor(p), f = p - i; float d = 9., id = 0.; for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec3 g = vec3(x, y, z), c = i + g; float h = h31(c); vec3 o = vec3(h, fract(h * 57.3), fract(h * 131.7)) * .8 + .1; float e = dot(g + o - f, g + o - f); if (e < d) { d = e; id = h; } } return vec2(sqrt(d), id); }\n` + s.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\nvec2 gr = grain(vP * 26.); diffuseColor.rgb *= .80 + .26 * (1. - gr.x);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n{ vec3 a = vec3(gr.y, fract(gr.y * 47.), fract(gr.y * 113.)) - .5; normal = normalize(normal + a * .55); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n{ float e = max(abs(vP.x), max(abs(vP.y), abs(vP.z))); vec3 a = abs(vP) * 2.; float e2 = a.x + a.y + a.z - 2. * e - min(a.x, min(a.y, a.z)); float edge = smoothstep(.80, 1., e2); float tw = smoothstep(.955, 1., gr.y) * (.6 + .4 * sin(uT * 3. + gr.y * 900.)); totalEmissiveRadiance += uL * (vec3(.05, .30, 1.05) * (.75 + .35 * (1. - gr.x)) + vec3(.75, 1.15, 1.7) * edge * edge) + uL * vec3(2.2, 2.6, 3.2) * tw * (1. - gr.x); }`); };
  m.customProgramCacheKey = () => 'sugar'; const o = new THREE.Mesh(new RoundedBoxGeometry(1, 1, 1, 5, 0.07), m); o.castShadow = true; o.receiveShadow = true; o.userData.u = u; return o;
}

// ---------- the neutron star: hot swirling ball, bright magnetic poles, beams, dipole field lines. radius 1, magnetic axis +y ----------
export function neutronStar({ beams = true, field = true, beamLen = 16, detail = 96 } = {}) {
  const group = new THREE.Group(), U = { uT: { value: 0 }, uK: { value: 1 } };
  const ball = new THREE.Mesh(new THREE.SphereGeometry(1, detail, detail / 2 | 0), new THREE.ShaderMaterial({ uniforms: U, vertexShader: 'varying vec3 p, n, v; void main(){ p = position; n = normalMatrix * normal; vec4 e = modelViewMatrix * vec4(position, 1.); v = -e.xyz; gl_Position = projectionMatrix * e; }',
    fragmentShader: `varying vec3 p, n, v; uniform float uT, uK; ${NOISE}
      void main(){ float mu = clamp(dot(normalize(n), normalize(v)), 0., 1.); vec3 q = p * 2.6; float w = vnoise(q + uT * .25), f = vnoise(q * vec3(1.2, 3.4, 1.2) + 2.6 * w + uT * .18) * .65 + vnoise(q * 5. + 3. * w) * .35;
        float vein = 1. - abs(2. * vnoise(p * 4.2 + 1.8 * w + 7.) - 1.); vein = pow(vein, 9.);
        vec3 c = mix(vec3(.035, .16, .85), vec3(.22, .72, 1.9), smoothstep(.25, .75, f)); c += vec3(.7, 1.3, 2.0) * vein * .9; c += vec3(1.5, 2.2, 3.) * smoothstep(.80, .97, abs(p.y));
        c *= .62 + .5 * mu; c += vec3(.35, .85, 1.9) * pow(1. - mu, 2.6) * 1.4; gl_FragColor = vec4(c * uK, 1.); }` }));
  group.add(ball); const halo = glow('#4aa8ff', 7, 0.75, { pow: 3 }); halo.userData.u.off.value = -0.02; group.add(halo);
  let bm = null, fl = null;
  if (beams) {
    const g = new THREE.CylinderGeometry(1, 0.14, 1, 72, 24, true); g.translate(0, 0.5, 0); bm = new THREE.Group();
    const mat = new THREE.ShaderMaterial({ ...add, side: THREE.DoubleSide, uniforms: { uT: U.uT, k: { value: 1 } }, vertexShader: 'varying float y; varying vec3 n, v, p; void main(){ y = position.y; p = position; n = normalMatrix * normal; vec4 e = modelViewMatrix * vec4(position, 1.); v = -e.xyz; gl_Position = projectionMatrix * e; }',
      fragmentShader: `varying float y; varying vec3 n, v, p; uniform float uT, k; ${NOISE}
        void main(){ float a = abs(dot(normalize(n), normalize(v))); a = pow(a, 2.2) * smoothstep(0., .03, y) * (pow(1. - y, 1.4) * .8 + .35 * exp(-y * 9.)); float s = vnoise(vec3(p.x * 7. / (.14 + y), y * 9. - uT * 5., p.z * 7. / (.14 + y))); gl_FragColor = vec4(mix(vec3(.10, .42, 1.5), vec3(.75, 1.25, 1.9), exp(-y * 5.)) * a * (.65 + .6 * s) * k, 1.); }` });
    for (const s of [1, -1]) { const m = new THREE.Mesh(g, mat); m.scale.set(1.9, beamLen * s, 1.9); m.position.y = 0.9 * s; m.renderOrder = 4; m.frustumCulled = false; bm.add(m); } bm.userData.k = mat.uniforms.k; group.add(bm);
  }
  if (field) {
    const parts = []; for (const [L, n, o] of [[2.6, 8, 0], [4.3, 8, 0.39]]) for (let i = 0; i < n; i++) { const a = i / n * TAU + o, t0 = Math.asin(Math.sqrt(0.98 / L)), pts = []; for (let j = 0; j <= 40; j++) { const th = lerp(t0, PI - t0, j / 40), r = L * Math.sin(th) ** 2; pts.push(V3(r * Math.sin(th) * Math.cos(a), r * Math.cos(th), r * Math.sin(th) * Math.sin(a))); } parts.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 64, 0.026, 7)); }
    const mat = new THREE.ShaderMaterial({ ...add, uniforms: { uT: U.uT, k: { value: 1 }, g: { value: 1 } }, vertexShader: 'varying vec2 u; varying vec3 n; void main(){ u = uv; n = normalMatrix * normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying vec2 u; varying vec3 n; uniform float uT, k, g; void main(){ float s = abs(u.x * 2. - 1.); if (1. - s > g) discard; float p = pow(.5 + .5 * sin(u.x * 18. - uT * 7.), 6.); gl_FragColor = vec4((vec3(.22, .50, 1.35) + vec3(.7, .9, 1.2) * p) * k * (.35 + .65 * abs(normalize(n).z)), 1.); }' });
    fl = new THREE.Mesh(mergeGeometries(parts), mat); fl.renderOrder = 3; fl.frustumCulled = false; fl.userData.u = mat.uniforms; group.add(fl);
  }
  return { group, ball, halo, beams: bm, field: fl, update(t) { U.uT.value = t; halo.userData.u.uT.value = t; }, uK: U.uK };
}
// smooth value noise for building shapes in JS
const h3 = (x, y, z) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1440662683); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export function vn(x, y, z = 0) { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), s = f => f * f * (3 - 2 * f), a = s(x - i), b = s(y - j), c = s(z - k), q = (p, r) => lerp(lerp(h3(i, j + p, k + r), h3(i + 1, j + p, k + r), a), 0, 0); return lerp(lerp(q(0, 0), q(1, 0), b), lerp(q(0, 1), q(1, 1), b), c); }
export const mesh = (g, m, p) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; if (p) o.position.set(...p); return o; };
export const lathe = (pts, m, seg = 96) => mesh(new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg), m);
export function sunLight(scene, color, k, pos, span, size = 1024) { const l = new THREE.DirectionalLight(color, k); l.position.set(...pos); l.castShadow = true; l.shadow.mapSize.set(size, size); Object.assign(l.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: 1, far: 60 }); l.shadow.bias = -0.0006; l.shadow.normalBias = 0.03; l.shadow.radius = 5; scene.add(l, l.target); return l; }
// aim a camera so that the target sits at screen height py (px from the top)
export function aim(cam, pos, tgt, fov, py = 960, px = 540, roll = 0) { cam.fov = fov; cam.aspect = W / H; cam.up.set(Math.sin(roll), Math.cos(roll), 0); cam.position.copy(pos); cam.lookAt(tgt); cam.setViewOffset(W, H, W / 2 - px, H / 2 - py, W, H); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); }
