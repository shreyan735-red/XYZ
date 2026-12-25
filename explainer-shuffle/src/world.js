// Places and particles: backdrop, card table, Earth and its atoms, big bang, endless field of orders. Everything is a pure function of t.
import { THREE, C, NOISE, PI, TAU, W, H, clamp, lerp, prog, eout, rng } from './core.js';
import { LAND } from './space_data.js';
const FULL = 'varying vec2 u; void main(){ u = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }';
export const quad = (m, order = -10) => { const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); q.frustumCulled = false; q.renderOrder = order; return q; };
const S = () => window.SCALE || 1;

// soft gradient sky with a glow, light rays, bokeh and stars, all mixable
export function makeBackdrop() {
  const U = { t: { value: 0 }, lo: { value: new THREE.Color() }, hi: { value: new THREE.Color() }, gc: { value: new THREE.Color() }, g: { value: new THREE.Vector4(0.5, 0.5, 0.4, 1) }, k: { value: new THREE.Vector4() } }; // k = rays, bokeh, stars, nebula
  const m = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: U, vertexShader: FULL, fragmentShader: `varying vec2 u; uniform float t; uniform vec3 lo, hi, gc; uniform vec4 g, k; ${NOISE}
    float fb3(vec3 p){ return .56 * vnoise(p) + .28 * vnoise(p * 2.03 + 17.1) + .14 * vnoise(p * 4.1 + 5.); }
    void main(){ vec2 q = (u - .5) * vec2(.5625, 1.), d = q - (g.xy - .5) * vec2(.5625, 1.); float r = length(d), a = atan(d.y, d.x); vec3 c = mix(lo, hi, smoothstep(0., 1., u.y));
      if (k.w > 0.) { float n = fb3(vec3(q * 3.2, t * .05)), n2 = fb3(vec3(q * 5. + n * 2., 4. + t * .04)); c += k.w * (hi * 1.6 * smoothstep(.42, .8, n2) + gc * .22 * smoothstep(.5, .85, n) * exp(-r * 1.4)); }
      float glow = exp(-r * r / (g.z * g.z)); c += gc * g.w * glow;
      if (k.x > 0.) { float w = vnoise(vec3(cos(a) * 5., sin(a) * 5., t * .25)) * .6 + vnoise(vec3(cos(a) * 13., sin(a) * 13., 3. - t * .3)) * .4; c += gc * k.x * smoothstep(.42, .85, w) * exp(-r * 2.6) * smoothstep(.02, .2, r); }
      if (k.y > 0.) for (int i = 0; i < 3; i++) { float fi = float(i), z = 5. + 3. * fi; vec2 p = q * z + vec2(fi * 3.7 + .12 * sin(t * .4 + fi), t * (.10 + .05 * fi)), id = floor(p), f = fract(p) - .5; float h = h31(vec3(id, fi)), h2 = h31(vec3(id, fi + 9.)); f -= (vec2(h, h2) - .5) * .5; float R = .06 + .16 * h2, l = length(f);
        c += gc * k.y * step(.62, h) * smoothstep(R, R * .8, l) * (.4 + .6 * smoothstep(R * .5, R, l)) * (.55 + .45 * sin(t * 1.3 + h * 40.)); }
      if (k.z > 0.) for (int i = 0; i < 2; i++) { float fi = float(i), z = 22. + 24. * fi; vec2 p = q * z + fi * 7., id = floor(p), f = fract(p) - .5; float h = h31(vec3(id, fi + 2.)), h2 = h31(vec3(id, fi + 5.)); f -= (vec2(h, h2) - .5) * .6; c += k.z * mix(vec3(1., .85, .65), vec3(.65, .8, 1.), h2) * step(.66, h) * (exp(-dot(f, f) * mix(1500., 420., h2 * h2 * h2)) * 1.5 + .10 * exp(-dot(f, f) * 60.) * step(.8, h2)) * (.7 + .5 * sin(t * 2.5 + h * 50.)) * (.35 + .65 * h2); }
      gl_FragColor = vec4(c, 1.); }` });
  const q = quad(m); const A = {}, col = new THREE.Color();
  return { mesh: q, U, set(t, a, b = a, x = 0) { U.t.value = t; for (const n of ['lo', 'hi', 'gc']) U[n].value.set(a[n]).lerp(col.set(b[n]), x); U.g.value.set(...a.g.map((v, i) => lerp(v, b.g[i], x))); U.k.value.set(...a.k.map((v, i) => lerp(v, b.k[i], x))); } };
}

// felt table with a gold rim; ring = travelling shock ring radius, ringK = strength
export function makeTable({ envMap }) {
  const g = new THREE.Group(), U = { ring: { value: 0 }, ringK: { value: 0 }, warm: { value: 1 } }, m = new THREE.MeshStandardMaterial({ color: C.felt, roughness: 0.95, envMap, envMapIntensity: 0.25 });
  m.onBeforeCompile = s => { Object.assign(s.uniforms, U); s.vertexShader = 'varying vec3 vW;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = position;');
    s.fragmentShader = `varying vec3 vW; uniform float ring, ringK, warm; ${NOISE}\n` + s.fragmentShader.replace('#include <map_fragment>', `float r = length(vW.xz), a = atan(vW.z, vW.x); float fz = .82 + .3 * vnoise(vW * 70.) + .12 * vnoise(vW * 9.); diffuseColor.rgb *= fz * mix(1.35, .5, smoothstep(.4, 3.6, r));`)
      .replace('#include <emissivemap_fragment>', `float orn = smoothstep(.022, .010, abs(r - 2.75)) + smoothstep(.012, .004, abs(r - 2.62)) + smoothstep(.03, .015, abs(r - 2.95 - .07 * cos(a * 24.))); totalEmissiveRadiance += vec3(.9, .52, .12) * .42 * min(orn, 1.) + vec3(.05, .22, .12) * exp(-r * r * .35) * warm;
        float e = r - ring; totalEmissiveRadiance += ringK * vec3(2.2, 1.15, .28) * (exp(-e * e * 60.) + .35 * exp(-max(-e, 0.) * 2.2) * step(e, 0.));`); };
  m.customProgramCacheKey = () => 'felt'; const top = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 3.5, 0.1, 96), m); top.position.y = -0.05; top.receiveShadow = true;
  const gold = new THREE.MeshStandardMaterial({ color: '#E8A93A', metalness: 0.95, roughness: 0.25, envMap, envMapIntensity: 1.3 }), rim = new THREE.Mesh(new THREE.TorusGeometry(3.52, 0.075, 16, 128), gold); rim.rotation.x = PI / 2; rim.position.y = -0.03; const wood = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 3.1, 0.6, 96, 1, true), new THREE.MeshStandardMaterial({ color: '#5A1F22', roughness: 0.4, envMap })); wood.position.y = -0.36;
  g.add(top, rim, wood); return { group: g, U };
}

// ---------- Earth ----------
let MAP = null;
function landMap() {
  if (MAP) return MAP; const w = 2048, h = 1024, cv = document.createElement('canvas'); cv.width = w; cv.height = h; const c = cv.getContext('2d', { willReadFrequently: true }); c.fillStyle = '#000'; c.fillRect(0, 0, w, h); const path = new Path2D();
  for (const ring of LAND) { ring.forEach(([x, y], i) => path[i ? 'lineTo' : 'moveTo']((x + 180) / 360 * w, (90 - y) / 180 * h)); path.closePath(); }
  c.globalCompositeOperation = 'lighter'; c.fillStyle = '#f00'; c.fill(path); c.filter = 'blur(12px)'; c.fillStyle = '#0f0'; c.fill(path); c.filter = 'none';
  const tex = new THREE.CanvasTexture(cv); tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.wrapS = THREE.RepeatWrapping; const d = c.getImageData(0, 0, w, h).data;
  return (MAP = { tex, land: v => d[(Math.min(h - 1, Math.floor((0.5 - Math.asin(v.y) / PI) * h)) * w + Math.floor((Math.atan2(v.x, v.z) / TAU + 0.5) * w) % w) * 4] > 127 });
}
const EDGE = 'float cut(vec3 q){ return .12 + .76 * vnoise(q * 2.6 + 3.) + .12 * (vnoise(q * 11.) - .5) ; }';
export function makeEarth() {
  const group = new THREE.Group(), U = { map: { value: landMap().tex }, k: { value: 0 }, t: { value: 0 }, sun: { value: new THREE.Vector3(-0.55, 0.55, 0.75).normalize() } };
  const vs = 'varying vec3 vP, vN, vV; void main(){ vP = position; vN = normalize(mat3(modelMatrix) * position); vec4 w = modelMatrix * vec4(position, 1.); vV = cameraPosition - w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';
  const m = new THREE.ShaderMaterial({ uniforms: U, vertexShader: vs, fragmentShader: `varying vec3 vP, vN, vV; uniform sampler2D map; uniform float k, t; uniform vec3 sun; ${NOISE} ${EDGE}
    void main(){ vec3 q = normalize(vP), n = normalize(vN), v = normalize(vV); float e = k > 0. ? cut(q) - k * 1.15 : 1.; if (e < 0.) discard;
      vec2 c = vec2(atan(q.x, q.z) / 6.2831853 + .5, asin(clamp(q.y, -1., 1.)) / 3.1415927 + .5); vec2 g = texture2D(map, c).rg; float land = smoothstep(.35, .65, g.r), n1 = fbm(q * 5.), n2 = fbm(q * 17. + n1), lat = abs(q.y) + (n1 - .5) * .2;
      vec3 sea = mix(vec3(.006, .075, .36), vec3(.02, .36, .62), smoothstep(.02, .5, g.g) + (n1 - .5) * .3); vec3 gr = mix(vec3(.03, .22, .045), vec3(.17, .46, .08), n2 * 1.2); float dry = smoothstep(.14, .32, lat) * smoothstep(.62, .44, lat) * smoothstep(.42, .58, n1); gr = mix(gr, vec3(.72, .47, .17), dry * .85); gr = mix(gr, vec3(.85, .92, 1.), smoothstep(.82, .92, lat));
      vec3 a = mix(sea, gr, land); a = mix(a, vec3(.9, .95, 1.), smoothstep(.93, .97, lat)); float cl = fbm(q * vec3(3.2, 6.5, 3.2) + fbm(q * 2.6 + t * .03) * 2.4 + t * .02); cl = smoothstep(.53, .72, cl); 
      float d = dot(n, sun), li = smoothstep(-.25, 1., d); vec3 col = a * (li * 1.75 + .10); vec3 h = normalize(sun + v); col += (1. - land) * (1. - cl) * vec3(1., .92, .75) * pow(max(dot(n, h), 0.), 60.) * .8; col = mix(col, vec3(1., 1.02, 1.08) * (li * 1.25 + .10), cl * .85);
      float f = 1. - max(dot(n, v), 0.); col += vec3(.16, .52, 1.3) * pow(f, 2.6) * (.35 + 1.1 * li); if (k > 0.) col += vec3(.5, 1.8, 2.4) * smoothstep(.10, 0., e); gl_FragColor = vec4(col, 1.); }` });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), m); group.add(ball);
  const am = new THREE.ShaderMaterial({ uniforms: { k: U.k, sun: U.sun }, transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending, vertexShader: vs, fragmentShader: 'varying vec3 vP, vN, vV; uniform float k; uniform vec3 sun; void main(){ float f = max(-dot(normalize(vN), normalize(vV)), 0.); gl_FragColor = vec4(vec3(.12, .45, 1.15) * pow(f * 1.9, 3.2) * (.4 + .8 * smoothstep(-.5, 1., dot(normalize(vN), sun))) * (1. - clamp(k * 1.6, 0., 1.)), 1.); }' });
  const air = new THREE.Mesh(new THREE.SphereGeometry(1.16, 64, 48), am); group.add(air); return { group, ball, U };
}
const DOT = 'varying vec3 vC; varying float vA; void main(){ vec2 p = gl_PointCoord * 2. - 1.; float r = dot(p, p); if (r > 1. || vA < .004) discard; float b = sqrt(1. - r), hl = exp(-dot(p - vec2(-.35, -.35), p - vec2(-.35, -.35)) * 9.); gl_FragColor = vec4((vC * (.25 + 1.0 * b * b) + vec3(.8) * hl) * vA, smoothstep(1., .75, r) * min(vA, 1.)); }';
export function makeAtoms(count = 5200) { // the globe as a cloud of tiny balls
  const r = rng(71), P = [], K = [], D = [], v = new THREE.Vector3(), L = landMap().land, c = new THREE.Color();
  for (let i = 0; i < count; i++) { const y = 1 - 2 * (i + 0.5) / count, a = i * 2.399963; v.set(Math.sqrt(1 - y * y) * Math.cos(a), y, Math.sqrt(1 - y * y) * Math.sin(a)); P.push(v.x, v.y, v.z); const l = L(v), pole = Math.abs(y) > 0.93; c.set(pole ? '#E8F6FF' : l ? (r() < 0.35 ? '#FFC83D' : '#5BE36A') : r() < 0.4 ? '#39E0F0' : '#2F86FF'); K.push(c.r, c.g, c.b); D.push(r(), r(), r(), 0.6 + 1.1 * Math.pow(r(), 3)); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('col', new THREE.Float32BufferAttribute(K, 3)); g.setAttribute('d', new THREE.Float32BufferAttribute(D, 4));
  const U = { k: { value: 0 }, x: { value: 0 }, t: { value: 0 }, px: { value: 1 } };
  const m = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: true, vertexShader: `attribute vec3 col; attribute vec4 d; uniform float k, x, t, px; varying vec3 vC; varying float vA; ${NOISE} ${EDGE}
      void main(){ vec3 q = position; float a = smoothstep(0., .12, k * 1.15 - cut(q) + .05), o = x * (.35 + 1.5 * d.x * d.x); float an = x * (.7 + .8 * d.y), cs = cos(an), sn = sin(an); vec3 p = q * (1.005 + .02 * a + o * 1.5) + .06 * x * sin(t * 2. + d.xyz * 40.); p = vec3(cs * p.x + sn * p.z, p.y, cs * p.z - sn * p.x);
        vC = col * 1.5; vA = a; vec4 v = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * v; gl_PointSize = a * d.w * (1. + 1.0 * x) * px / -v.z; }`, fragmentShader: DOT });
  const o = new THREE.Points(g, m); o.frustumCulled = false; return { points: o, set(t, k, x, size = 0.05) { o.visible = k > 0; U.k.value = k; U.x.value = x; U.t.value = t; U.px.value = size * 1920 * S() * 1.54; } };
}
// a few large atoms: nucleus and three electron orbits (a symbol, not to scale)
export function makeHeroAtoms(n = 12, envMap) {
  const g = new THREE.Group(), ringM = new THREE.MeshBasicMaterial({ color: new THREE.Color('#3FE4FF').multiplyScalar(1.5) }), core = new THREE.MeshStandardMaterial({ color: C.gold, emissive: '#FF9A1F', emissiveIntensity: 0.9, roughness: 0.3, envMap }), el = new THREE.MeshBasicMaterial({ color: new THREE.Color('#FFFFFF').multiplyScalar(2) });
  const R = new THREE.InstancedMesh(new THREE.TorusGeometry(1, 0.022, 6, 56), ringM, n * 3), N = new THREE.InstancedMesh(new THREE.SphereGeometry(0.17, 18, 14), core, n * 4), E = new THREE.InstancedMesh(new THREE.SphereGeometry(0.075, 12, 8), el, n * 3); for (const m of [R, N, E]) { m.frustumCulled = false; g.add(m); }
  const o = new THREE.Object3D(), M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  return { group: g, set(t, items) { // items: {x, y, z, s, a}
    items.forEach((it, i) => { q.setFromEuler(e.set(t * 0.6 + it.a, t * 0.9 + it.a * 2, 0)); const base = new THREE.Matrix4().compose(new THREE.Vector3(it.x, it.y, it.z), q, new THREE.Vector3().setScalar(Math.max(1e-4, it.s)));
      for (let k = 0; k < 3; k++) { o.position.set(0, 0, 0); o.scale.set(1, 0.42, 1); o.scale.set(1, 1, 1); o.rotation.set(1.15, 0, k * PI / 3 * 2, 'ZXY'); o.updateMatrix(); M.multiplyMatrices(base, o.matrix); R.setMatrixAt(i * 3 + k, M); const a = t * 6 + k * 2 + it.a; const p = new THREE.Vector3(Math.cos(a), Math.sin(a), 0).applyMatrix4(o.matrix); o.position.copy(p); o.updateMatrix(); M.multiplyMatrices(base, o.matrix); E.setMatrixAt(i * 3 + k, M); }
      for (let k = 0; k < 4; k++) { const a = k * 1.571; o.position.set(0.11 * Math.cos(a), 0.11 * Math.sin(a), k % 2 ? 0.1 : -0.1); o.rotation.set(0, 0, 0); o.updateMatrix(); M.multiplyMatrices(base, o.matrix); N.setMatrixAt(i * 4 + k, M); } }); R.instanceMatrix.needsUpdate = N.instanceMatrix.needsUpdate = E.instanceMatrix.needsUpdate = true; } };
}

// ---------- big bang: one point becomes sparks and spiral galaxies ----------
export function makeBang() {
  const g = new THREE.Group(), r = rng(1380), n = 3600, P = [], K = [], D = [], c = new THREE.Color(), cols = ['#FFD27A', '#FF8A4D', '#FF5FA8', '#8E7BFF', '#57C8FF', '#FFFFFF'];
  const dir = () => { const y = r() * 2 - 1, a = r() * TAU, s = Math.sqrt(1 - y * y); return [s * Math.cos(a), y, s * Math.sin(a)]; };
  for (let i = 0; i < n; i++) { P.push(...dir()); c.set(cols[Math.floor(r() * 6)]); K.push(c.r, c.g, c.b); D.push(0.15 + 0.85 * Math.cbrt(r()), r(), r(), 0.5 + 1.6 * Math.pow(r(), 5)); }
  const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G.setAttribute('col', new THREE.Float32BufferAttribute(K, 3)); G.setAttribute('d', new THREE.Float32BufferAttribute(D, 4));
  const U = { R: { value: 0 }, a: { value: 0 }, t: { value: 0 }, px: { value: 1 }, spin: { value: 0 } };
  const m = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, vertexShader: 'attribute vec3 col; attribute vec4 d; uniform float R, a, t, px; varying vec3 vC; varying float vA; void main(){ vec3 p = position * d.x * R; vC = col * 1.4; vec4 v = modelViewMatrix * vec4(p, 1.); vA = a * (.6 + .4 * sin(t * 5. + d.y * 40.)) * smoothstep(-.5, -2., v.z); gl_Position = projectionMatrix * v; gl_PointSize = min(d.w * px / -v.z, px * .05); }',
    fragmentShader: 'varying vec3 vC; varying float vA; void main(){ vec2 p = gl_PointCoord * 2. - 1.; float r = dot(p, p); gl_FragColor = vec4(vC * vA * (exp(-r * 5.) + .8 * exp(-r * 30.)) * step(r, 1.), 1.); }' }); const pts = new THREE.Points(G, m); pts.frustumCulled = false; pts.renderOrder = 2; g.add(pts);
  const ng = 34, q = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: 'varying vec2 q; varying vec3 vC; varying float vS; void main(){ q = position.xy; vC = instanceColor; vS = instanceMatrix[3][0] * 7.; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }'.replace('varying vec2 q;', 'varying vec2 q; attribute vec3 instanceColorX;').replace('instanceColor;', 'instanceColorX;'),
    fragmentShader: 'varying vec2 q; varying vec3 vC; varying float vS; uniform float a, t; void main(){ float r = length(q), an = atan(q.y, q.x); float arm = pow(.5 + .5 * cos(2. * an + 7.5 * log(r + .06) - t * 1.6 + vS), 2.2); vec3 c = mix(vC, vec3(1.), .25) * arm * exp(-r * 3.4) * 1.9 + vec3(1.5, 1.2, .8) * exp(-r * r * 60.) * 1.4 + vC * exp(-r * 4.) * .35; gl_FragColor = vec4(c * a * smoothstep(1., .7, r), 1.); }' }), ng);
  const gc = new Float32Array(ng * 3), gd = []; for (let i = 0; i < ng; i++) { const a = i * 2.399963, rr = 0.25 + 0.75 * Math.sqrt((i + 0.6) / ng); gd.push([Math.cos(a) * rr * 0.62, Math.sin(a) * rr, (r() - 0.5) * 0.9, 0.5 + 0.75 * r(), r() * TAU, (r() - 0.5) * 1.9]); c.set(cols[1 + (i % 4)]); gc.set([c.r, c.g, c.b], i * 3); } q.geometry.setAttribute('instanceColorX', new THREE.InstancedBufferAttribute(gc, 3)); q.frustumCulled = false; q.renderOrder = 3; g.add(q);
  const o = new THREE.Object3D();
  return { group: g, set(t, R, a) { g.visible = a > 0; U.R.value = R; U.a.value = a; U.t.value = t; U.px.value = 0.11 * 1920 * S() * 1.5; gd.forEach(([x, y, z, s, an, tilt], i) => { o.position.set(x * R, y * R, z * R); o.rotation.set(tilt, tilt * 0.7, an + t * 0.5); o.scale.setScalar(s * Math.min(1, R * 0.16) + 1e-4); o.updateMatrix(); q.setMatrixAt(i, o.matrix); }); q.instanceMatrix.needsUpdate = true; } };
}

// ---------- endless field: blocks of cards inside blocks of blocks; h = camera height in cards, cover = lit radius in cards ----------
export function makeField() {
  const U = { t: { value: 0 }, h: { value: 3 }, cover: { value: 1 }, yaw: { value: 0 }, px: { value: 1 / 1920 } };
  const m = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: U, vertexShader: FULL, fragmentShader: `varying vec2 u; uniform float t, h, cover, yaw, px; ${NOISE}
    float hh(vec2 p){ p = mod(p, 4096.); vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    float box(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
    void main(){ vec2 s = (u - vec2(.5, .47)) * vec2(.5625, 1.) * .84; float pt = .80, cp = cos(pt), sp = sin(pt); vec3 rd = normalize(vec3(s.x, s.y * cp - sp, s.y * sp + cp)); // speck sits at s = 0
      vec3 sky = mix(vec3(.10, .035, .30), vec3(.012, .012, .07), smoothstep(-.02, .28, rd.y)); vec3 col = sky; float D = h * cp / sp;
      { float a = rd.x * 6.; sky += vec3(.10, .05, .26) * fbm(vec3(rd.x * 4., rd.y * 7., t * .1)) * smoothstep(.35, 0., rd.y); vec2 q = vec2(rd.x, rd.y) * 60., id = floor(q), f = fract(q) - .5; float n = hh(id + 40.); sky += vec3(.7, .75, 1.) * step(.86, n) * exp(-dot(f, f) * 50.) * step(.02, rd.y); }
      col = sky;
      if (rd.y < -.004) { float d = -h / rd.y; vec2 p = rd.xz * d - vec2(0., D); float cy = cos(yaw), sy = sin(yaw); p = mat2(cy, -sy, sy, cy) * p; float fp = d * px * .84 / sqrt(-rd.y);
        vec3 c = vec3(.105, .075, .42); float sz = 1., lit = 0.;
        for (int L = 0; L < 9; L++) { vec2 cs = vec2(sz, sz * 1.36), g = p / cs + .5, id = floor(g), f = (fract(g) - .5) * cs; float vis = smoothstep(.22, .05, fp / sz); if (vis > 0.) { float r = hh(id + float(L) * 17.), b = box(f, cs * (L == 0 ? .44 : .478), sz * (L == 0 ? .07 : .03)), m = smoothstep(fp, -fp, b);
              float shade = (.68 + .85 * r * r + (r > .93 ? .5 : 0.)); float rim = smoothstep(-.05 * sz - fp, -.02 * sz, b) * m; c *= mix(1., mix(.16, shade, m), vis); c += vis * rim * vec3(.07, .05, .26) * (.6 + .4 * f.y / cs.y);
              if (L == 0) { float in1 = smoothstep(fp, -fp, abs(box(f, cs * .37, .04)) - .012), dm = smoothstep(.02 + fp, .0, abs(abs(f.x) + abs(f.y) - .2) - .02); c += vis * (in1 + dm) * vec3(.16, .13, .42) * m; vec2 ip = id * cs; float dist = length(ip) + (hh(id + 5.) - .5) * 1.6; lit = smoothstep(.5, -.5, dist - cover); float pt2 = in1 + dm; c = mix(c, (vec3(1.5, .72, .10) * (.7 + .5 * r) + vec3(1.1, .9, .5) * pt2) * mix(.12, 1., m), lit * vis); } }
          sz *= 7.; }
        float gl = length(p) / max(cover, .001); c += vec3(1.3, .62, .1) * .34 * exp(-max(gl - 1., 0.) * 1.8) * smoothstep(.6, 1.2, gl); c += vec3(1.6, .8, .15) * smoothstep(1.2, .8, gl) * smoothstep(.05, .3, fp);
        c *= 1.6; c = mix(sky + vec3(.10, .05, .30), c, exp(-max(d / h - 1., 0.) * .16)); col = c; }
      float rr = length(s), app = cover / h, tiny = smoothstep(.25, .02, app); float pulse = 1. + .25 * sin(t * 7.);
      col += tiny * (vec3(2.6, 1.7, .6) * exp(-rr * rr * 26000.) + vec3(1.2, .55, .1) * .5 * exp(-rr * 38.) * pulse); col += tiny * vec3(1.1, .58, .14) * exp(-abs(s.x) * 190.) * smoothstep(-.002, .004, s.y) * exp(-s.y * 7.) * 1.2;
      gl_FragColor = vec4(col, 1.); }` });
  const s = new THREE.Scene(); s.add(quad(m)); return { scene: s, camera: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), set(t, h, cover, yaw) { U.t.value = t; U.h.value = h; U.cover.value = cover; U.yaw.value = yaw; U.px.value = 1 / (1920 * S()); } };
}
