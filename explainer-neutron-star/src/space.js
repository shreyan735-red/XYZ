// Scenes in space: inside the cube, the star that swells and explodes, and the pulsar.
import { THREE, TL, NOISE, PI, TAU, clamp, lerp, prog, eio, eout, esin, rng } from './core.js';
import { V3, backdrop, glow, starfield, neutronStar, aim } from './kit.js';
const NEB = (a, b) => `vec2 p = q * 1.5; float n = fbm(vec3(p + 1.3 * vnoise(vec3(p * 1.4, 4. + uT * .02)), 1. + uT * .015)), m = vnoise(vec3(p * 1.1 + 7., 2.)); c = vec3(.012, .016, .06) + ${a} * smoothstep(.36, .80, n) + ${b} * smoothstep(.45, .85, n * .55 + m * .5); c *= 1. - .55 * smoothstep(.45, .7, q.y) * smoothstep(.95, .75, q.y);`;

// packed glowing balls of nuclear matter; the camera flies through a lane between them
export function makeInside({ envMap }) {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 0.5625, 0.05, 60); scene.fog = new THREE.Fog('#2f8dff', 4, 24); scene.background = new THREE.Color('#2f8dff').multiplyScalar(1.3); scene.environment = envMap; scene.environmentIntensity = 0.6;
  const r = rng(3), mat = new THREE.MeshStandardMaterial({ roughness: 0.18, envMap, envMapIntensity: 0.7 }); mat.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n{ float f = 1. - abs(dot(normalize(vNormal), normalize(vViewPosition))); totalEmissiveRadiance += diffuseColor.rgb * (.22 + .5 * f * f) + vec3(.1, .5, 1.3) * f * f * f; }'); }; mat.customProgramCacheKey = () => 'nucleon';
  const list = []; for (let z = 0; z < 34; z++) for (let i = -5; i <= 5; i++) for (let j = -8; j <= 8; j++) { const x = (i + (z + j) % 2 * 0.5) * 0.98, y = j * 0.86, d = Math.hypot(x, y * 0.9); if (d < 1.75 || d > 6.4) continue; if (z < 14 && d > 4.6 && z > 4) continue; list.push([x, y, -z * 0.9, r(), r(), r()]); }
  const im = new THREE.InstancedMesh(new THREE.SphereGeometry(0.56, 26, 18), mat, list.length), o = new THREE.Object3D(), cs = ['#1450F0', '#2F9BFF', '#5FC8FF', '#5A35E8'].map(c => new THREE.Color(c)); list.forEach((l, i) => im.setColorAt(i, cs[Math.floor(l[3] * 4)])); im.frustumCulled = false; scene.add(im);
  const key = new THREE.DirectionalLight('#ffffff', 2.4); key.position.set(-3, 6, 5); scene.add(key); const core = glow('#dff0ff', 15, 1.5, { pow: 1.8, rays: 0.5 }); scene.add(core);
  function update(t) {
    const z = lerp(3.2, -11.5, Math.pow(prog(t, 2.8, 4.75), 0.9)), roll = 0.5 * (t - 3.8), sq = 1 - 0.10 * esin(prog(t, 3.2, 4.4));
    list.forEach((l, i) => { const w = 0.05; o.position.set(l[0] * sq + w * Math.sin(t * 9 + l[4] * 40), l[1] * sq + w * Math.sin(t * 10 + l[5] * 40), l[2] + w * Math.sin(t * 8 + l[3] * 40)); o.updateMatrix(); im.setMatrixAt(i, o.matrix); }); im.instanceMatrix.needsUpdate = true;
    core.position.set(0, 0, z - 17); core.userData.u.uT.value = t; aim(camera, V3(0.35 * Math.sin(t * 1.7), 0.3 * Math.cos(t * 1.3), z), V3(0, 0, z - 8), 66, 930, 540, roll);
  }
  return { scene, camera, update };
}

// an ordinary star: boiling surface; 'open' makes the outer layers see-through so the core shows
export function hotStar() {
  const U = { uT: { value: 0 }, open: { value: 0 }, hot: { value: 0 }, k: { value: 1 }, sq: { value: 0 } };
  const m = new THREE.ShaderMaterial({ transparent: true, uniforms: U, vertexShader: 'varying vec3 p, n, v; void main(){ p = position; n = normalMatrix * normal; vec4 e = modelViewMatrix * vec4(position, 1.); v = -e.xyz; gl_Position = projectionMatrix * e; }',
    fragmentShader: `varying vec3 p, n, v; uniform float uT, open, hot, k, sq; ${NOISE}
      void main(){ float mu = clamp(dot(normalize(n), normalize(v)), 0., 1.); vec3 s = p * (3.2 + sq * 2.); float w = vnoise(s + vec3(0., uT * .5, 0.)), a = fbm(s * 1.7 + w * 2.2 + uT * .22), g = vnoise(s * 6. + a * 4. + uT * .8);
        float f = a * .8 + g * .28; vec3 c = mix(vec3(.62, .045, .004), vec3(1.55, .34, .02), smoothstep(.28, .52, f)); c = mix(c, vec3(2.4, 1.05, .16), smoothstep(.50, .72, f)); c = mix(c, c.bgr * vec3(.6, 1.3, 1.6) + vec3(.1, .5, 1.1), hot);
        c *= .45 + .75 * pow(mu, .6); c += mix(vec3(1.5, .38, .03), vec3(.3, .8, 1.9), hot) * pow(1. - mu, 3.) * .9; float al = 1. - open * smoothstep(.12, .85, mu) * (.82 + .3 * (a - .5)); gl_FragColor = vec4(c * k, clamp(al, 0., 1.)); }` });
  const o = new THREE.Mesh(new THREE.SphereGeometry(1, 128, 80), m); o.userData.u = U; return o;
}

export function makeNova() {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(35, 0.5625, 0.1, 300), CU = TL.cues;
  const bg = backdrop(NEB('vec3(.10, .07, .42)', 'vec3(.26, .05, .30)')), st = starfield(1500, 8, 90, 0.9); scene.add(bg, st);
  const star = hotStar(); star.renderOrder = 2; const cor = glow('#ff7a1e', 6, 1, { pow: 2.4, rays: 0.55 }); cor.userData.u.off.value = -0.05; cor.renderOrder = 1; scene.add(cor, star);
  const core = neutronStar({ beams: false, field: false }); scene.add(core.group); core.ball.renderOrder = 1;
  const flash = glow('#ffc890', 10, 0, { pow: 1.6 }); flash.renderOrder = 9; flash.material.depthTest = false; scene.add(flash);
  // remnant shells: thin limb-bright bubbles with torn filaments
  const shells = [[1, '#ff6a2a', 3.1, 1.0], [0.8, '#ff3f9a', 7.7, 0.95], [0.6, '#39b8ff', 13.1, 1.0]].map(([s, c, seed, k]) => { const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color(c) }, k: { value: 0 }, uT: { value: 0 }, sd: { value: seed } }, vertexShader: 'varying vec3 p, n, v; void main(){ p = position; n = normalMatrix * normal; vec4 e = modelViewMatrix * vec4(position, 1.); v = -e.xyz; gl_Position = projectionMatrix * e; }',
    fragmentShader: `varying vec3 p, n, v; uniform vec3 c; uniform float k, uT, sd; ${NOISE}
      void main(){ float mu = abs(dot(normalize(n), normalize(v))), a = fbm(p * 2.6 + sd), f = 1. - abs(2. * vnoise(p * 5. + a * 5. + sd) - 1.); f = pow(f, 4.); float rim = pow(1. - mu, 1.6); float d = (f * 1.5 + .25) * smoothstep(.3, .65, a) * (.07 + 1.7 * rim) * smoothstep(0., .12, mu); gl_FragColor = vec4((c * 1.5 + vec3(.5, .4, .4) * f) * d * k, 1.); }` }); const o = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), m); o.userData = { u: m.uniforms, s, k }; o.renderOrder = 4; o.frustumCulled = false; scene.add(o); return o; });
  // debris streaking outward
  const r = rng(77), N = 1500, g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1); g.index = q.index; g.attributes.position = q.attributes.position; const d = new Float32Array(N * 4), e = new Float32Array(N * 3); for (let i = 0; i < N; i++) { const z = r() * 2 - 1, a = r() * TAU, s = Math.sqrt(1 - z * z); d.set([s * Math.cos(a), z, s * Math.sin(a), 0.25 + 0.95 * Math.pow(r(), 0.7)], i * 4); e.set([0.5 + 1.0 * r() + 1.6 * Math.pow(r(), 8), r(), r()], i * 3); }
  g.setAttribute('d', new THREE.InstancedBufferAttribute(d, 4)); g.setAttribute('e', new THREE.InstancedBufferAttribute(e, 3)); g.instanceCount = N;
  const dm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { R: { value: 0 }, st: { value: 1 }, k: { value: 0 } }, vertexShader: `attribute vec4 d; attribute vec3 e; uniform float R, st; varying vec2 u; varying vec3 c; void main(){ u = position.xy * 2.; vec3 w = d.xyz * d.w * R; vec4 a = viewMatrix * vec4(w, 1.); vec3 dir = mat3(viewMatrix) * d.xyz; vec2 x = length(dir.xy) > .02 ? normalize(dir.xy) : vec2(1., 0.); float s = .075 * e.x; a.xy += x * position.x * s * (1. + st * 9. * length(dir.xy)) + vec2(-x.y, x.x) * position.y * s; c = mix(mix(vec3(1.9, .50, .06), vec3(1.8, .14, .55), step(.45, e.y)), vec3(.25, .85, 2.), step(.78, e.y)); gl_Position = projectionMatrix * a; }`,
    fragmentShader: 'varying vec2 u; varying vec3 c; uniform float k; void main(){ float r = dot(u, u); if (r > 1.) discard; gl_FragColor = vec4(c * k * (1. - r) * (1. - r) * 1.6, 1.); }' }); const deb = new THREE.Mesh(g, dm); deb.frustumCulled = false; deb.renderOrder = 5; scene.add(deb);
  function update(t) {
    bg.userData.u.uT.value = st.userData.u.uT.value = t; const sw = eio(prog(t, 4.45, 5.75)), col = prog(t, ...CU.collapse), dt = t - CU.boom[0], b = dt > 0, e = b ? 1 - Math.exp(-2.6 * dt) : 0;
    const R = (lerp(1.2, 2.0, sw) * (1 + 0.022 * Math.sin(t * 9) * sw)) * (1 - 0.72 * col * col * col), u = star.userData.u; u.uT.value = t; u.open.value = 0.95 * esin(prog(t, 4.8, 5.25)); u.hot.value = 0.5 * col * col; u.k.value = 0.95 + 0.5 * col; star.visible = t < CU.boom[0] + 0.12; star.scale.setScalar(R); star.rotation.y = t * 0.28; star.material.opacity = 1;
    cor.scale.setScalar(R * 4.4); cor.userData.u.uT.value = t; cor.userData.u.k.value = b ? 0 : 0.95; cor.visible = !b;
    const cr = b ? 0.40 : lerp(0.95, 0.40, eio(prog(t, 4.95, 5.7))); core.update(t); core.group.scale.setScalar(cr); core.group.rotation.set(0.3, t * 1.4, 0.35); core.uK.value = 1.15 * (b ? 1 : esin(prog(t, 4.75, 5.1)) * 1); core.halo.userData.u.k.value = b ? 0.9 : 0.5 * prog(t, 4.85, 5.3);
    const f = b ? Math.min(1, dt / 0.13) * Math.exp(-5.2 * Math.max(0, dt - 0.13)) : 0.25 * col ** 3; flash.scale.setScalar(4 + 11 * Math.min(1, Math.max(0, dt) / 0.2)); flash.userData.u.k.value = 1.5 * f;
    shells.forEach(o => { const v = o.userData; o.visible = b; o.scale.setScalar(0.3 + 3.3 * v.s * e); o.rotation.set(v.s * 3, v.s * 5 + t * 0.05, 0); v.u.uT.value = t; v.u.k.value = v.k * 0.95 * Math.min(1, Math.max(0, dt) * 5) * (1 - 0.45 * prog(dt, 0.3, 1.2)); });
    deb.visible = b; dm.uniforms.R.value = 0.3 + 7.5 * e; dm.uniforms.st.value = Math.exp(-2.6 * Math.max(0, dt)); dm.uniforms.k.value = Math.min(1, 0.25 + Math.max(0, dt) * 3) * (1 - 0.35 * prog(dt, 0.4, 1.1));
    const D = lerp(14.5, 13.2, sw) - (b ? 2.6 * eio(prog(dt, 0.25, 1.15)) : 0), y = 0.25 * (t - 5.5), sk = b ? 0.10 * Math.exp(-5 * dt) * Math.sin(40 * dt) : 0; aim(camera, V3(D * Math.sin(y), 0.8 + sk, D * Math.cos(y)), V3(sk * 0.6, 0, 0), 35, 965);
  }
  return { scene, camera, update };
}

export const spinAngle = t => { const w0 = 0.32, w1 = 0.72, a = 17.35, b = 19.0, k = clamp((t - a) / (b - a)); return TAU * (w0 * (t - 15) + (w1 - w0) * (k * k * k - k * k * k * k / 2) * (b - a) + (w1 - w0) * Math.max(0, t - b)); }; // slow, then a little faster; two beams pass at most 1.5 times a second
export function makePulsar() {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(35, 0.5625, 0.1, 300), CU = TL.cues, bg = backdrop(NEB('vec3(.05, .10, .52)', 'vec3(.34, .05, .42)')), st = starfield(1700, 21, 90, 1); scene.add(bg, st);
  const tilt = new THREE.Group(); tilt.rotation.set(0.10, 0, -0.16); scene.add(tilt); const spin = new THREE.Group(); tilt.add(spin); const ns = neutronStar({ beamLen: 17 }); ns.group.rotation.z = 0.98; spin.add(ns.group);
  // wave winding outward in the plane of the equator
  const wm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { ph: { value: 0 }, k: { value: 0 }, g: { value: 0 } }, vertexShader: 'varying vec2 p; void main(){ p = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec2 p; uniform float ph, k, g; void main(){ float r = length(p), a = atan(-p.y, p.x); float w = .5 + .5 * cos(2. * (a - ph) + r * 1.25); w = pow(w, 7.); float f = smoothstep(1.6, 3.2, r) * smoothstep(g, g - 2.5, r) * smoothstep(13., 5., r); gl_FragColor = vec4((vec3(.40, .16, 1.3) * w + vec3(.30, .55, .9) * pow(w, 5.)) * f * k, 1.); }` }), wg = new THREE.RingGeometry(1.2, 13, 128, 20); wg.rotateX(-PI / 2); const wave = new THREE.Mesh(wg, wm); wave.renderOrder = 2; tilt.add(wave);
  const ring = glow('#9fd4ff', 9, 0, { pow: 1.6, rays: 0.8 }); scene.add(ring);
  function update(t) {
    bg.userData.u.uT.value = st.userData.u.uT.value = t; ns.update(t); const a = spinAngle(t), bk = eio(prog(t, ...CU.beams)), s = 1.0 * (1 + 0.12 * Math.sin(PI * prog(t, 15.15, 15.55))); spin.rotation.y = a; ns.ball.scale.setScalar(s);
    ns.beams.children.forEach((m, i) => { m.scale.y = 17 * (i ? -1 : 1) * Math.max(0.001, bk); }); ns.beams.userData.k.value = 1.15 * Math.min(1, bk * 3); ns.beams.visible = bk > 0; ns.field.userData.u.g.value = eio(prog(t, 14.7, 15.7)) * 1.01; ns.field.userData.u.k.value = 0.62;
    wm.uniforms.ph.value = a; wm.uniforms.g.value = lerp(0, 17, prog(t, 16.2, 18.4)); wm.uniforms.k.value = 0.62 * prog(t, 16.2, 16.6); const p = prog(t, 15.15, 15.9); ring.userData.u.k.value = 0.8 * Math.sin(PI * p) * (p < 1 ? 1 : 0); ring.scale.setScalar(4 + 9 * p);
    const k = eio(prog(t, 16.0, 17.2)), k2 = esin(prog(t, 18.6, 20.4)), D = lerp(lerp(17, 14.3, esin(prog(t, 14.3, 15.6))), 20, k) - 4.2 * k2, yw = -0.35 + 0.13 * (t - 14.6), el = lerp(0.13, 0.48, k) - 0.2 * k2; aim(camera, V3(D * Math.sin(yw) * Math.cos(el), D * Math.sin(el), D * Math.cos(yw) * Math.cos(el)), V3(), 35, 965, 540, 0.05 * Math.sin(t * 0.8));
  }
  return { scene, camera, update };
}
