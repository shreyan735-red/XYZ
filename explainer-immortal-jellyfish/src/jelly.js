// Turritopsis dohrnii: a glassy bell taller than it looks, a bright red four-lobed stomach, fine white tentacles. Plus blob, polyp colony, clock ring.
import { THREE, C, PI, TAU, clamp, lerp, prog, eio, eout, eback, esin, rng } from './core.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { underwater } from './sea.js';
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const pulse = x => { x -= Math.floor(x); const s = k => k * k * (3 - 2 * k); return x < 0.3 ? s(x / 0.3) : 1 - s((x - 0.3) / 0.7); };

// ---------- shared body motion, in units where the relaxed bell has radius 1 ----------
const BODY = /* glsl */`uniform float uPh, uAmp, uM, uT;
float pulse(float x){ x = fract(x); return x < .3 ? smoothstep(0., 1., x / .3) : 1. - smoothstep(0., 1., (x - .3) / .7); }
vec3 bellP(float s, float a, float k){
  float r, y; if (s < .6) { float q = s / .6 * 1.5708; r = pow(sin(q), .95); y = cos(q) * mix(1.14, .66, k); } else { float q = (s - .6) / .4; r = 1. + .03 * sin(q * 3.1416) - .04 * q * q; y = -.80 * q; }
  r *= mix(1., .86, k * (1. - smoothstep(.80, 1., s)));
  float c = pulse(uPh - s * .09); r *= 1. - uAmp * c * smoothstep(.05, 1., s); r += uAmp * .30 * (1. - c) * smoothstep(.80, 1., s); y *= 1. + uAmp * .30 * c;
  r *= 1. + .008 * cos(a * 16.) * smoothstep(.6, 1., s) * (1. - uM);
  vec3 p = vec3(r * cos(a), y, r * sin(a));
  float th = s * 3.1416, b = .40 * (1. + .035 * sin(3. * a + th * 3. + uT * 1.3) + .05 * sin(2. * a - th * 3. - uT)) * mix(1., .72, k); vec3 q = vec3(sin(th) * cos(a), cos(th) * .86, sin(th) * sin(a)) * b;
  return mix(p, q, uM); }
`;
const PRE = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };
function shellGeo(nu = 64, nv = 44) { const P = [], I = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) P.push(0.002 + 0.998 * j / nv, i / nu * TAU, 0); for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + nu + 1; I.push(a, b, a + 1, b, b + 1, a + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); return g; }
const SHELL = shellGeo(), SMALL = shellGeo(32, 22);
const shellVS = BODY + /* glsl */`uniform float uK; varying vec3 vN, vV; varying vec2 vS; void main(){ float s = position.x, a = position.y; vec3 p = bellP(s, a, uK), pa = bellP(s, a + .01, uK) - p, ps = bellP(min(s + .01, 1.), a, uK) - bellP(s - .001, a, uK);
  vS = vec2(s, a); vN = normalize(normalMatrix * cross(pa, ps) + 1e-6); vec4 m = modelViewMatrix * vec4(p, 1.); vV = -m.xyz; gl_Position = projectionMatrix * m; }`;
const shellFS = /* glsl */`uniform float uK, uDim, uM, uT, uTeeth, uA, uSick; varying vec3 vN, vV; varying vec2 vS; void main(){
  vec3 V = normalize(vV), N = normalize(vN); float d = dot(N, V); if (d < 0.) { N = -N; d = -d; } float f = 1. - d, fr = pow(f, 2.3), s = vS.x, a = vS.y;
  vec3 rim = mix(vec3(.55, 1.15, 1.35), vec3(1.25, 1.35, 1.45), fr); rim = mix(rim, vec3(1.3, .95, 1.25), .35 * smoothstep(.3, .8, f) * (.5 + .5 * sin(a * 2. + s * 5. + uT * .5)));
  float wall = smoothstep(.02, .12, s), rib = .5 + .5 * sin(a * 40.), al = mix(.05, .03, uK) + .72 * fr;
  vec3 col = rim * (.035 + 1.5 * fr) * (1. - .5 * uK);
  col += vec3(.7, 1., 1.1) * .030 * rib * wall * (1. - uK); 
  if (uK > .5) { float q = abs(fract(a / 1.5708) - .5) * 1.5708, l = exp(-pow(q / .030, 2.)) * smoothstep(.16, .3, s); col += vec3(1.1, .95, 1.) * l * .42 * (1. - uM); al += l * .2 * (1. - uM); }   // four radial canals
  float ed = smoothstep(.945, .99, s) * (1. - uM) * (1. - uM); col += vec3(.95, 1.15, 1.2) * ed * .55; al += ed * .25;
  vec2 q = vec2((fract(a / 6.2832 * uTeeth) - .5) * 6.2832 / uTeeth, (s - .962) * 1.9); float eye = smoothstep(.028, .014, length(q) * min(1., uTeeth / 60. + .35)) * (1. - uM) * (1. - uK); col = mix(col, vec3(1.7, .20, .06), eye); al = mix(al, .95, eye);  // red eyespots on the rim
  vec3 h = normalize(vec3(-.45, .75, .5) + V), h2 = normalize(vec3(.6, .35, .6) + V); float sp = pow(max(dot(N, h), 0.), 140.) * 2.6 + pow(max(dot(N, h), 0.), 24.) * .14 + pow(max(dot(N, h2), 0.), 60.) * .5; col += vec3(1., 1.05, 1.1) * sp * (1. - .6 * uK);
  vec3 bl = mix(vec3(1.5, .20, .07), vec3(1.9, 1.05, .45), smoothstep(.15, .85, f)) * (.75 + .35 * dot(N, normalize(vec3(-.4, .8, .4)))) + vec3(1., .9, .8) * sp * .6; col = mix(col, bl * mix(.55, .8, d), uM * (1. - .5 * uK)); al = mix(al, .62, uM * (1. - .4 * uK));
  col = mix(col, vec3(dot(col, vec3(.33))) * vec3(.72, .85, .62), uSick * .75); col *= uDim; gl_FragColor = vec4(col, clamp(al, 0., 1.)) * uA; }`;
// tentacles: soft round ribbons that always face the viewer
function tentGeo(n, seg, seed) { const r = rng(seed), P = [], S = [], I = []; for (let i = 0; i < n; i++) { const b = P.length / 3, a = (i + 0.5) / n * TAU, l = r(), w = r(); for (let j = 0; j <= seg; j++) for (const k of [-1, 1]) { P.push(j / seg, a, k); S.push(l, w); } for (let j = 0; j < seg; j++) { const q = b + j * 2; I.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('s2', new THREE.Float32BufferAttribute(S, 2)); g.setIndex(I); return g; }
const tentVS = BODY + /* glsl */`uniform float uLen, uSpread, uPull, uW, uTrail; attribute vec2 s2; varying float vU, vK;
  vec3 tp(float u){ float a = position.y, lag = u * .42; vec3 b = bellP(1., a, 0.); vec2 dir = vec2(cos(a), sin(a)); float L = uLen * (.55 + .75 * s2.x) * (1. - .93 * uPull), c = pulse(uPh - .09 - lag);
    float arch = uSpread * (.55 + .7 * s2.y) * sin(min(u * 2.1, 2.2)) * (1. - .8 * c * uAmp * 4.) * (1. - uPull * .8); float o = arch + (.10 * sin(u * 7. - uT * 1.7 + a * 3. + s2.x * 9.) * u);
    vec3 p = b; p.xz += dir * o * min(1., L); p.xz += vec2(-dir.y, dir.x) * .12 * sin(u * 5.5 - uT * 1.3 + s2.y * 17.) * u * min(1., L); p.y += .10 * sin(u * 3.1416) * uSpread * min(1., L) - L * (u - .10 * sin(u * 3.14)) * (1. + .10 * c); p.x += uTrail * u * u * L; return p; }
  void main(){ float u = position.x; vU = u; vK = position.z; vec4 m = modelViewMatrix * vec4(tp(u), 1.), n = modelViewMatrix * vec4(tp(u + .02), 1.); vec2 d = normalize(n.xy / n.z - m.xy / m.z + 1e-7); d = -d; float sc = length(modelMatrix[0].xyz), w = uW * (1. - .55 * u) * (1. + .5 * smoothstep(.06, .0, u)) * sc; m.xy += vec2(-d.y, d.x) * w * vK; gl_Position = projectionMatrix * m; }`;
const tentFS = /* glsl */`uniform float uDim, uA, uSick, uM; varying float vU, vK; void main(){ float e = sqrt(max(0., 1. - vK * vK)); vec3 c = mix(vec3(.95, 1.10, 1.15), vec3(1.25, 1.3, 1.35), e); c = mix(vec3(1.5, .55, .35), c, smoothstep(.0, .07, vU)); c *= .85 + .35 * sin(vU * 60.) * .3; float a = (.35 + .6 * e) * mix(1., .55, vU) * uA * (1. - smoothstep(.6, 1., uM)); c = mix(c, vec3(.55, .62, .48), uSick * .8); gl_FragColor = vec4(c * uDim * a, a); }`;
// stomach: four fat lobes under the top of the bell, tapering to a frilled mouth
function stomachGeo(nu = 64, nv = 40) { const P = [], I = [], S = V3(); for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const v = j / nv, a = i / nu * TAU, lobe = Math.pow(Math.abs(Math.cos(2 * a)), 0.7), top = Math.pow(Math.sin(PI * Math.min(1, v * 0.90 + 0.01)), 0.62), neck = lerp(1, 0.40, esin(prog(v, 0.28, 0.82))), lip = 1 + 0.75 * Math.pow(prog(v, 0.78, 0.98), 2) * (0.6 + 0.6 * lobe), r = 0.50 * top * neck * lip * (0.56 + 0.50 * lobe * (1 - 0.5 * prog(v, 0.5, 0.8))); P.push(Math.cos(a) * r, 0.50 - 0.98 * v + 0.16 * (lobe - 0.5) * Math.pow(Math.sin(PI * Math.min(1, v * 1.5)), 1.0), Math.sin(a) * r); } for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + nu + 1; I.push(a, a + 1, b, b, a + 1, b + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return g; }
const STOM = stomachGeo(), STOMS = stomachGeo(28, 18);
const stomVS = 'varying vec3 vN, vV, vP; void main(){ vP = position; vN = normalize(normalMatrix * normal); vec4 m = modelViewMatrix * vec4(position, 1.); vV = -m.xyz; gl_Position = projectionMatrix * m; }';
const stomFS = /* glsl */`uniform float uDim, uT, uSick, uGlow; varying vec3 vN, vV, vP; void main(){ vec3 V = normalize(vV), N = normalize(vN); float d = abs(dot(N, V)), k = .5 + .5 * dot(N, normalize(vec3(-.4, .8, .45)));
  vec3 c = mix(vec3(.50, .004, .012), vec3(1.9, .035, .03), k); c += vec3(1.5, .16, .06) * pow(1. - d, 2.5) * .8; c += vec3(1., .75, .7) * pow(max(dot(N, normalize(normalize(vec3(-.45, .75, .5)) + V)), 0.), 50.) * 1.2; c *= .92 + .10 * sin(vP.y * 40. + sin(atan(vP.z, vP.x) * 8.)); c *= uGlow;
  c = mix(c, vec3(.42, .24, .18), uSick * .8); gl_FragColor = vec4(c * mix(uDim, 1., .35), 1.); }`;
const haloVS = 'varying vec2 u; void main(){ u = uv * 2. - 1.; vec4 m = modelViewMatrix * vec4(0., 0., 0., 1.); float s = length(modelMatrix[0].xyz); m.xy += position.xy * s; m.xyz *= 1. + 1.2 * s / length(m.xyz); gl_Position = projectionMatrix * m; }';
const GEO = {}; const tg = (n, seg) => (GEO[n] = GEO[n] || tentGeo(n, seg, 40 + n));

export function makeJelly({ n = 90, small = false } = {}) {
  const u = { uPh: { value: 0 }, uAmp: { value: 0.2 }, uM: { value: 0 }, uT: { value: 0 }, uDim: { value: 1 }, uA: { value: 1 }, uSick: { value: 0 }, uTeeth: { value: n }, uLen: { value: 1.5 }, uSpread: { value: 0.5 }, uPull: { value: 0 }, uW: { value: small ? 0.028 : 0.0125 }, uTrail: { value: 0 }, uGlow: { value: 1 }, uHalo: { value: 1 } };
  const group = new THREE.Group(), geo = small ? SMALL : SHELL, add = (g, m, o) => { const x = new THREE.Mesh(g, m); x.frustumCulled = false; x.renderOrder = o; group.add(x); return x; };
  const shell = (k, side, o) => add(geo, new THREE.ShaderMaterial({ ...PRE, side, uniforms: { ...u, uK: { value: k } }, vertexShader: shellVS, fragmentShader: shellFS }), o);
  add(new THREE.PlaneGeometry(5.6, 5.6), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: u, vertexShader: haloVS, fragmentShader: 'uniform float uHalo, uDim, uM; varying vec2 u; void main(){ float r = length(u); float g = pow(max(0., 1. - r), 2.2); gl_FragColor = vec4(mix(vec3(.06, .50, .72), vec3(.50, .20, .05), uM) * g * uHalo * uDim, 1.); }' }), 9);
  shell(0, THREE.BackSide, 10); shell(1, THREE.DoubleSide, 11); const st = add(small ? STOMS : STOM, new THREE.ShaderMaterial({ uniforms: u, vertexShader: stomVS, fragmentShader: stomFS, side: THREE.DoubleSide }), 0);
  const te = add(tg(n, small ? 16 : 30), new THREE.ShaderMaterial({ ...PRE, side: THREE.DoubleSide, uniforms: u, vertexShader: tentVS, fragmentShader: tentFS }), 12); shell(0, THREE.FrontSide, 13);
  // ph: pulse phase; morph 0 adult .. 1 blob; pull 0 long tentacles .. 1 drawn in
  function set({ t, ph = t / 1.25, amp = 0.2, morph = 0, dim = 1, a = 1, sick = 0, len = 1.6, spread = 0.5, pull = 0, trail = 0, glow = 1, halo = 1 }) {
    const c = pulse(ph - 0.03); u.uPh.value = ph; u.uAmp.value = amp * (1 - morph); u.uM.value = morph; u.uT.value = t; u.uDim.value = dim; u.uA.value = a; u.uSick.value = sick; u.uLen.value = len; u.uSpread.value = spread; u.uPull.value = pull; u.uTrail.value = trail; u.uGlow.value = glow * (1 + 0.18 * c); u.uHalo.value = halo * (0.85 + 0.35 * c);
    const k = lerp(1 + 0.05 * c, 0.42, morph); st.scale.set(k * (1 - 0.3 * amp * c), k * (1 + 0.5 * amp * c), k * (1 - 0.3 * amp * c)); st.position.y = lerp(0.08, 0, morph); te.visible = morph < 0.98; st.visible = a > 0.4;
  }
  set({ t: 0 }); return { group, set };
}

// ---------- the polyp colony: a branching stalk with little flower heads ----------
const mix3 = (a, b, k) => a.map((x, i) => lerp(x, b[i], k)), rgb = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
function tubeGeo(f, rad, rings, seg, col, mv) { // static tube along f(u)
  const P = [], N = [], K = [], Q = [], I = [], T = V3(), S = V3(), B = V3(), v = V3();
  for (let i = 0; i <= rings; i++) { const x = i / rings, p = f(x), r = rad(x); T.copy(f(Math.min(1, x + 0.01))).sub(f(Math.max(0, x - 0.01))).normalize(); S.set(0.31, 0.12, 0.94); S.addScaledVector(T, -S.dot(T)).normalize(); B.crossVectors(T, S); for (let j = 0; j <= seg; j++) { const a = j / seg * TAU; v.copy(S).multiplyScalar(Math.cos(a)).addScaledVector(B, Math.sin(a)); P.push(p.x + v.x * r, p.y + v.y * r, p.z + v.z * r); N.push(v.x, v.y, v.z); K.push(...col(x)); Q.push(mv(x)); } }
  for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + seg + 1; I.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(), F = (a, n) => new THREE.Float32BufferAttribute(a, n); g.setAttribute('position', F(P, 3)); g.setAttribute('normal', F(N, 3)); g.setAttribute('color', F(K, 3)); g.setAttribute('mv', F(Q, 1)); g.setIndex(I); return g;
}
const GLOW = 'float gf = pow(1. - abs(dot(normal, normalize(vViewPosition))), 2.); outgoingLight += diffuseColor.rgb * (.30 + 1.0 * gf);';
let headG = null, headM = null, stemM = null;
function parts(envMap) {
  if (headG) return; const A = rgb('#ff8a4a'), B_ = rgb('#ffd9a8'), W = rgb('#ffffff'), g = [], r = rng(5);
  g.push(tubeGeo(u => V3(0, 0.46 * u, 0), u => 0.028 + 0.088 * Math.pow(Math.sin(PI * Math.pow(u, 0.75) * 0.98 + 0.02), 0.9), 22, 18, u => mix3(rgb('#ff5a3a'), B_, prog(u, 0.55, 1)), () => 0));
  for (let i = 0; i < 20; i++) { const ring = i % 2, a = i / 20 * TAU, y0 = ring ? 0.24 : 0.34, L = (ring ? 0.34 : 0.27) * (0.85 + 0.3 * r()), up = ring ? 0.35 : 0.85, r0 = 0.09; g.push(tubeGeo(u => { const o = r0 + L * u * (1 - 0.25 * u * up); return V3(Math.cos(a) * o, y0 + L * (up * u * 0.9 + 0.18 * u * u), Math.sin(a) * o); }, u => (0.0135 - 0.005 * u) * (u > 0.9 ? 1.5 : 1), 9, 6, u => mix3(A, W, prog(u, 0, 0.3)), u => u)); }
  headG = mergeGeometries(g);
  headM = underwater(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.35, clearcoat: 0.6, envMap, envMapIntensity: 0.4 }), { key: 'polyphead', haze: 0.5, caustics: 0.4, vert: '{ float ph = modelMatrix[3].x * 3. + modelMatrix[3].y * 2.; transformed += mv * mv * vec3(.05 * sin(uT * 2.1 + ph + position.x * 9.), .045 * sin(uT * 1.6 + ph + position.z * 9.), .05 * cos(uT * 1.9 + ph + position.y * 9.)); }', glow: GLOW });
  stemM = underwater(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.4, clearcoat: 0.5, envMap, envMapIntensity: 0.4 }), { key: 'polypstem', haze: 0.5, caustics: 0.4, glow: GLOW });
}
const BR = [[0.24, 2.7, 0.62], [0.36, 0.25, 0.72], [0.50, 3.6, 0.62], [0.62, -0.5, 0.60], [0.74, 2.5, 0.48], [0.84, 0.6, 0.40]]; // [height on the stem, direction, length]
const stem = u => V3(0.09 * Math.sin(u * 5.2), 1.95 * u, 0.05 * Math.sin(u * 4 + 1)), branch = i => { const [h, a, L] = BR[i], o = stem(h), dx = Math.cos(a) * L, dz = Math.sin(a) * L * 0.55; return u => V3(o.x + dx * Math.sin(u * 1.5), o.y + L * (0.18 * u + 0.62 * u * u), o.z + dz * Math.sin(u * 1.5)); };
export const BUDS = []; BR.forEach((b, i) => { const f = branch(i); BUDS.push({ p: f(0.52).add(V3(0.0, 0.075, 0.05)), i }); if (i % 2 === 0) BUDS.push({ p: f(0.74).add(V3(0.0, -0.075, 0.05)), i }); });
export function makeColony({ envMap }) {
  parts(envMap); const group = new THREE.Group(), RI = 26, SG = 10, curves = [{ f: stem, r: 0.05, t0: 0, t1: 0.62 }, ...BR.map(([h], i) => ({ f: branch(i), r: 0.032, t0: h * 0.62, t1: h * 0.62 + 0.30 }))];
  // the stalks are rebuilt every frame up to their current length
  const tubes = curves.map(c => { const g = tubeGeo(c.f, () => c.r, RI, SG, u => mix3(rgb('#b8431e'), rgb('#ffa85a'), u), () => 0), m = new THREE.Mesh(g, stemM); m.frustumCulled = false; m.castShadow = true; group.add(m); return { ...c, g, m }; });
  const heads = curves.map(() => { const m = new THREE.Mesh(headG, headM); m.frustumCulled = false; m.castShadow = true; group.add(m); return m; }), T = V3(), S = V3(), B = V3(), v = V3(), UP = V3(0, 1, 0);
  const budM = underwater(new THREE.MeshPhysicalMaterial({ color: '#ffd0b8', roughness: 0.15, clearcoat: 1, envMap, envMapIntensity: 0.8, transparent: true, opacity: 0.86 }), { key: 'bud', haze: 0.5, caustics: 0.3, glow: 'float gf = pow(1. - abs(dot(normal, normalize(vViewPosition))), 1.6); outgoingLight = mix(vec3(1.5, .10, .07), vec3(1.5, 1.05, .85), smoothstep(.10, .55, gf)) * (.75 + .3 * reflectedLight.directDiffuse);' }), bg = new THREE.SphereGeometry(1, 22, 16); bg.setAttribute('mv', new THREE.Float32BufferAttribute(new Float32Array(bg.attributes.position.count), 1));
  const buds = BUDS.map(b => { const m = new THREE.Mesh(bg, budM); m.position.copy(b.p); group.add(m); return m; });
  function set(g, t, bud = () => 0) {
    tubes.forEach((c, i) => {
      const kp = prog(g, c.t0, c.t1), k = i ? eout(kp) : lerp(kp, esin(kp), 0.4); c.m.visible = k > 0.01; heads[i].visible = k > 0.25; if (k <= 0.01) return; const P = c.g.attributes.position, N = c.g.attributes.normal; let q = 0;
      const f = u => { const p = c.f(u); p.x += 0.05 * Math.sin(t * 1.3 + p.y * 1.2) * p.y * 0.5; return p; };
      for (let r = 0; r <= RI; r++) { const u = r / RI * k, p = f(u); T.copy(f(u + 0.01)).sub(f(Math.max(0, u - 0.01))).normalize(); S.set(0.31, 0.12, 0.94); S.addScaledVector(T, -S.dot(T)).normalize(); B.crossVectors(T, S); const rd = c.r * (1 - 0.35 * u) * (1 + 0.09 * Math.sin(u * 60)) * Math.min(1, (1 - r / RI) * 6 + 0.55) * (i ? 1 : 1 + 0.9 * Math.exp(-u * 16)); for (let j = 0; j <= SG; j++, q++) { const a = j / SG * TAU; v.copy(S).multiplyScalar(Math.cos(a)).addScaledVector(B, Math.sin(a)); P.setXYZ(q, p.x + v.x * rd, p.y + v.y * rd, p.z + v.z * rd); N.setXYZ(q, v.x, v.y, v.z); } }
      P.needsUpdate = N.needsUpdate = true; const h = heads[i], e = eback(prog(k, 0.25, 1)); h.position.copy(f(k)); T.copy(f(k)).sub(f(k - 0.04)).normalize(); T.lerp(UP, 0.45).normalize(); h.quaternion.setFromUnitVectors(UP, T); h.scale.setScalar(Math.max(0.01, e * (i ? 1.0 : 1.25)));
    });
    buds.forEach((m, i) => { const k = bud(i); m.visible = k > 0.01; m.scale.set(k, k * 1.12, k); m.position.copy(BUDS[i].p); m.position.x += 0.05 * Math.sin(t * 1.3 + m.position.y * 1.2) * m.position.y * 0.5; });
  }
  return { group, set, buds };
}

// ---------- the clock that runs backwards: one flat glowing disc ----------
export function makeClock() {
  const u = { uA: { value: 1 }, uH: { value: 0 }, uTk: { value: 1 }, uHd: { value: 1 }, uTail: { value: 1 } };
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 2.8), new THREE.ShaderMaterial({ ...PRE, uniforms: u, vertexShader: 'varying vec2 p; void main(){ p = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: /* glsl */`uniform float uA, uH, uTk, uHd, uTail; varying vec2 p;
    float seg(vec2 q, float a, float l, float w){ vec2 d = vec2(cos(a), sin(a)); float x = clamp(dot(q, d), -.06, l); return length(q - d * x) - w * (1. - .55 * max(x, 0.) / l); }
    void main(){ float r = length(p), a = atan(p.y, p.x), px = fwidth(r) * .8 + 1e-4; vec3 gold = vec3(1.35, .72, .10), hot = vec3(1.9, 1.35, .55); float al = 0.; vec3 c = vec3(0.);
      #define PUT(k, col) { float q = clamp(k, 0., 1.); c = mix(c, col, q); al = max(al, q); }
      PUT(smoothstep(px, -px, abs(r - 1.) - .010) * .85, gold)
      float tail = fract((uH - a) / 6.28318), w = .034 * (1. - tail * .85); PUT(smoothstep(px, -px, abs(r - 1.) - w) * smoothstep(1., .55, tail) * uTail, mix(hot, gold, min(1., tail * 1.6)))
      float n = 12., k = (fract(a / 6.28318 * n + .5) - .5) * 6.28318 / n * r, big = step(abs(fract((a / 6.28318 * n + .5) / 3.) * 3. - .5), .5); PUT(smoothstep(px, -px, max(abs(k) - (.010 + .007 * big), abs(r - .895) - (.030 + .025 * big))) * uTk, vec3(1.25, 1.05, .70))
      vec2 hd = vec2(cos(uH), sin(uH)), q = p - hd, t = vec2(-hd.y, hd.x); vec2 l = vec2(dot(q, t), dot(q, hd)); float tri = max(abs(l.y) - .105 * (1. - (l.x + .02) / .21), -l.x - .02); PUT(smoothstep(px, -px, max(tri, l.x - .2)) * uTail, hot)
      PUT(smoothstep(px, -px, seg(p, uH, .80, .020)) * uHd, gold) PUT(smoothstep(px, -px, seg(p, uH / 12. + 1.2, .54, .028)) * uHd, vec3(1.25, 1.05, .70))
      float g = exp(-abs(r - 1.) * 15.) * .28 * (.5 + uTail * smoothstep(1., .0, tail)); gl_FragColor = vec4(c * al + gold * g, al) * uA; }` }));
  m.frustumCulled = false; m.renderOrder = 8; return { mesh: m, set({ a = 1, h = 0, ticks = 1, hands = 1, tail = 1 }) { u.uA.value = a; u.uH.value = h; u.uTk.value = ticks; u.uHd.value = hands; u.uTail.value = tail; m.visible = a > 0.003; } };
}
// sparkles that burst outwards from a point; k 0..1
export function makeBurst(n = 40, seed = 3, col = [1.6, 1.25, .6]) {
  const r = rng(seed), D = [], g = new THREE.BufferGeometry(); for (let i = 0; i < n; i++) { const a = r() * TAU, z = r() * 2 - 1, q = Math.sqrt(1 - z * z), s = 0.35 + 0.65 * r(); D.push(q * Math.cos(a) * s, q * Math.sin(a) * s, z * s); } g.setAttribute('position', new THREE.Float32BufferAttribute(D, 3)); const u = { uK: { value: 0 }, uS: { value: 1 } };
  const m = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: u, vertexShader: `uniform float uK, uS; varying float vA; void main(){ float e = 1. - pow(1. - uK, 3.); vec4 m = modelViewMatrix * vec4(position * (.25 + e), 1.); vA = sin(3.1416 * min(1., uK * 1.02)); gl_PointSize = ${(window.SCALE || 1).toFixed(3)} * uS * 300. * (.35 + .65 * fract(position.x * 37.)) * vA / -m.z; gl_Position = projectionMatrix * m; }`, fragmentShader: `varying float vA; void main(){ vec2 q = abs(gl_PointCoord - .5) * 2.; float s = max(0., 1. - length(q)); float st = s * s * .6 + .10 * s / (.04 + min(q.x, q.y) * 3.); gl_FragColor = vec4(vec3(${col.join(',')}) * st * vA, 1.); }` }));
  m.frustumCulled = false; m.renderOrder = 24; return { mesh: m, set(k, s = 1) { m.visible = k > 0 && k < 1; u.uK.value = clamp(k); u.uS.value = s; } };
}
