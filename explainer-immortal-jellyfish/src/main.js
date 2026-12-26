// "The jellyfish that turns back into a baby" - 3D choreography. window.render(t) draws the frame at t seconds.
import { THREE, TL, C, PI, TAU, clamp, lerp, prog, eio, esin, eout, eback, env, cue, rng, hx, hy, W, H } from './core.js';
import { makeFrame, makeLine, pop, project } from './frame.js';
import { makeSea } from './sea.js';
import { makeJelly, makeColony, makeClock, makeBurst, BUDS } from './jelly.js';
import { makeFinger, makeFish } from './critters.js';
import { makeDay } from './day.js';
// wipe: a rising curtain of bubbles in bright water
const WIPE = `float foam(float x, float o){ return .055 * abs(sin(x * 13. + o)) + .040 * abs(sin(x * 23. - o * 2.)) + .02 * sin(x * 5. + o); }
void main(){ vec2 q = vec2(u.x, u.y * 1.7778); float k = t - .4, up = (k + .20) / .165 * 1.38 - .22 + foam(u.x, k * 9.), lo = (k - .025) / .165 * 1.38 - .22 - foam(u.x, 2. - k * 9.);
  float cov = smoothstep(up + .002, up - .002, u.y) * smoothstep(lo - .002, lo + .002, u.y), e = min(abs(u.y - up), abs(u.y - lo)); vec3 c = mix(vec3(.01,.30,.55), vec3(.05,.62,.80), u.y * .5 + .6 * fbm(vec3(q * 3. - vec2(0., k * 5.), k))); c += vec3(.8,1.,1.) * (exp(-e * 90.) + .35 * exp(-e * 18.));
  for (int i = 0; i < 3; i++) { float f = float(i), s = 9. - f * 2.4; vec2 p = q * s + vec2(f * 3.7, -k * (12. + f * 4.)), id = floor(p), g = fract(p) - .5; float h = h31(vec3(id, f)), R = .10 + .22 * h; g += (vec2(fract(h * 13.7), fract(h * 7.3)) - .5) * (.96 - 2. * R); float d = length(g); c += vec3(.5,.75,.8) * (smoothstep(R, R - .02, d) * smoothstep(R - .10, R, d) + .8 * smoothstep(.05, .02, length(g - vec2(-.35, .4) * R))); }
  gl_FragColor = vec4(c, cov); }`;
const S = TL.scenes, V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), camera = f => new THREE.PerspectiveCamera(f, 9 / 16, 0.05, 400);
let draw;
async function init() {
  const f = await makeFrame({ wipe: WIPE }), { envMap, hud } = f, sea = makeSea({ envMap }), X = sea.scene, day = makeDay({ envMap });
  const big = makeJelly(), two = makeJelly({ n: 60 }), three = makeJelly({ n: 60 }), yng = Array.from({ length: BUDS.length }, () => makeJelly({ n: 8, small: true })), colony = makeColony({ envMap }), clock = makeClock(), b1 = makeBurst(60, 3), b2 = makeBurst(46, 9, [.7, 1.4, 1.5]), finger = makeFinger(envMap), fish = makeFish(envMap);
  const mini = makeColony({ envMap }), tiny = makeJelly({ n: 8, small: true }), blob = makeJelly({ n: 8, small: true }), all = [big, two, three, ...yng, colony, clock, b1, b2, finger, fish, mini, tiny, blob].map(o => o.group || o.mesh || o); X.add(...all);
  // bubbles that keep rising everywhere
  const NB = 70, bm = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 16, 12), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'varying vec3 vN, vV; void main(){ vec4 m = modelViewMatrix * instanceMatrix * vec4(position, 1.); vN = normalize(mat3(modelViewMatrix) * mat3(instanceMatrix) * normal); vV = normalize(-m.xyz); gl_Position = projectionMatrix * m; }', fragmentShader: 'varying vec3 vN, vV; void main(){ float d = max(0., dot(normalize(vN), normalize(vV))), f = pow(1. - d, 2.5); float s = pow(max(0., dot(normalize(vN), normalize(vec3(-.5, .7, .6)))), 30.); gl_FragColor = vec4(vec3(.45, .95, 1.1) * f * .8 + s * 1.1 + .015, 1.); }' }), NB), o3 = new THREE.Object3D(), r = rng(77), BB = Array.from({ length: NB }, () => [r(), r(), r(), r()]); bm.frustumCulled = false; bm.renderOrder = 14; X.add(bm);
  function bubbles(t, cy, z0 = -5, z1 = 2, k = 1) { BB.forEach(([a, b, c, d], i) => { const z = lerp(z0, z1, c), hgt = 9, y = ((b * hgt + t * (0.5 + 0.7 * d)) % hgt) - hgt / 2 + cy, side = a < 0.5 ? -1 : 1; o3.position.set(side * lerp(0.75, 3.4, Math.abs(a * 2 - 1)) + 0.10 * Math.sin(t * 2 + i), y, z); o3.scale.setScalar((0.018 + 0.055 * d * d) * k); o3.updateMatrix(); bm.setMatrixAt(i, o3.matrix); }); bm.instanceMatrix.needsUpdate = true; bm.visible = true; }
  const shd = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.9), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, uniforms: { a: { value: 0 } }, vertexShader: 'varying vec2 u; void main(){ u = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'uniform float a; varying vec2 u; void main(){ float r = length(u); gl_FragColor = vec4(.02, .03, .06, a * pow(max(0., 1. - r), 1.4)); }' })); shd.rotation.x = -PI / 2; shd.renderOrder = 7; X.add(shd); all.push(shd);
  const hide = () => { all.forEach(o => { o.visible = false; }); bm.visible = false; }, on = (o, x, y, z, s = 1, rz = 0, rx = 0) => { const g = o.group || o.mesh || o; g.visible = s > 0.002; g.position.set(x, y, z); g.scale.setScalar(Math.max(0.002, s)); g.rotation.set(rx, 0, rz); return g; };
  const ca = camera(40), cs = camera(40), cr = camera(40), cf = camera(42);
  const POSE = t => { const ph = t / 1.35 + 0.02; return { ph, y: 0.10 + 0.07 * Math.sin(TAU * (ph - 0.32)), rz: 0.07 * Math.sin(TAU * t / 5.4), rx: 0.14 + 0.04 * Math.sin(TAU * t / 5.4 + 1) }; }; // 27 s = 20 pulses = 5 sways: the end meets the start
  const HAND = t => PI / 2 - 0.55 + TAU * t / 3; // anticlockwise, one turn in 3 s: also loops over 27 s

  function hero(t, { k = 1, a = 1, len = 1.25 } = {}) { const p = POSE(t); big.set({ t, ph: p.ph, amp: 0.2, len, spread: 0.62 }); on(big, 0, p.y, 0, k, p.rz, p.rx); }
  // 0-3.4: the star in a clock that runs backwards; at "back into a baby" it rewinds to a tiny polyp
  function hook(t) {
    sea.update(t, { k: 0 }); hide(); ca.position.set(0.22 * Math.sin(TAU * t / 9), 0.02, 8 - 0.10 * Math.sin(TAU * t / 27)); ca.lookAt(0, -0.02, 0); bubbles(t, 0);
    const w = cue(t, 'rewind'), gone = eio(prog(t, 2.30, 2.72)), p = POSE(t); if (gone < 0.995) { big.set({ t, ph: p.ph, amp: 0.2, len: lerp(1.25, 0.7, gone), spread: 0.62, pull: gone * 0.8, glow: 1 + gone }); on(big, 0, p.y - 0.25 * gone, 0, 1 - 0.92 * gone, p.rz + gone * 2.2, p.rx); }
    const g = eback(prog(t, 2.62, 2.98)); if (g > 0) { mini.set(1, t); on(mini, -0.02, -1.42, 0, 0.88 * Math.max(0, g), 0.03 * Math.sin(t * 5)); }
    b1.set(prog(t, 2.52, 3.35), 1.2); on(b1, 0, -0.05, 0.4, 1.5);
    clock.set({ h: HAND(t) + 2 * TAU * w, hands: 1 }); on(clock, 0, -0.16, -0.7, 1.52 * (1 + 0.05 * Math.sin(PI * w))); return [X, ca];
  }
  // 3.4-7.6: close portrait, then pull back until a whole fingertip is in the picture
  const JS = 0.215;
  function size(t) {
    sea.update(t, { k: 0 }); hide(); const k = cue(t, 'pull'), d = Math.exp(lerp(Math.log(1.62 - 0.03 * (t - 3.4)), Math.log(6.1), k)) - 0.18 * prog(t, 6.15, 7.6), jy = 0.54 + 0.02 * Math.sin(t * 2.1) - 0.05 * esin(prog(t, 6.2, 7.0)), ty = lerp(jy + 0.035, -0.12, k), side = 0.30 * (1 - k);
    cs.position.set(side * Math.sin((t - 3.4) * 0.9 - 0.9) * 0.9, ty + 0.02 * d, d); cs.lookAt(0, ty, 0);
    big.set({ t, ph: t / 1.2, amp: 0.2, len: lerp(1.3, 0.95, k), spread: 0.55, halo: lerp(0.9, 1.4, k) }); on(big, 0, jy, 0, JS * (1 + 0.12 * k), 0.10 * Math.sin(t * 1.3), 0.12); bubbles(t, -0.4, -6, -1, 0.8);
    if (k > 0.01) { on(finger, 0.02, lerp(-3.2, 0.06, eout(prog(t, 5.42, 6.2))), -0.62, 1, 0.02 * Math.sin(t * 1.4), -0.10 + 0.03 * Math.sin(t * 1.1)); }
    clock.mesh.visible = false; return [X, cs];
  }
  // 7.1-17.2: sinks to the reef, shrinks to a blob, a polyp colony grows from it and lets new jellyfish go
  const seat = sea.seat, base = V3(seat.x, seat.y, seat.z);
  const REL = i => 15.36 + 0.055 * i, WAY = BUDS.map((b, i) => { const a = i / BUDS.length * TAU + 0.5, q = rng(50 + i); return { tx: (i % 2 ? 1 : -1) * ((i % 4 < 2 ? 1.0 : 1.42) + 0.12 * q()), ty: 0.35 + 1.75 * (i + 0.5) / BUDS.length, tz: 0.3 + 0.6 * q(), s: 0.165 + 0.05 * q(), ph: q() }; });
  function floor(t) {
    hide(); const zin = eio(prog(t, 9.9, 11.0)), out = esin(prog(t, 11.75, 12.75)), sk = cue(t, 'sink', esin), sh = cue(t, 'shrink'), y0 = base.y + 4.6, yb = base.y + 0.14, jy = lerp(y0, lerp(base.y + 1.55, yb, sh), sk) + 0.05 * Math.sin(t * 2) * (1 - sh), jx = 0.35 * Math.sin((t - 7.4) * 2.0) * (1 - prog(t, 8.6, 10.2)), g = prog(t, ...TL.cues.grow);
    sea.update(t, { k: prog(t, 7.1, 8.6), showReef: true, f: V3(0, base.y + 0.8, 0), swimT: t - 9, part: 1 + 1.1 * esin(prog(t, 9.5, 11.0)) * (1 - esin(prog(t, 12.0, 13.6))) });
    const fin = eio(prog(t, 15.2, 16.2)); // close on the blob, back out for the colony
    const dist = lerp(lerp(8.0, 4.0, zin), lerp(8.5, 8.75, fin), out) - 0.10 * Math.sin((t - 11) * 0.8) - 0.16 * prog(t, 13.4, 15.2), ty = lerp(lerp(jy - 0.12, base.y + 0.36, zin), base.y + 1.40, out), sw = 0.5 * Math.sin((t - 10.5) * 0.42) * dist * 0.35;
    cr.position.set(sw, ty + lerp(0.25, 0.55, zin) * (1 - 0.4 * out), dist); cr.lookAt(0, ty, 0); bubbles(t, ty);
    const pul = Math.max(0.30 * prog(t, 7.5, 9.0), eio(prog(t, 8.9, 10.3))), wob = 1 + 0.07 * Math.sin(t * 5) * sh * (1 - g), away = eio(prog(t, 12.05, 12.65));
    if (away < 0.99) { big.set({ t, ph: 7.3 / 1.3 + (t - 7.3) / lerp(1.3, 2.6, prog(t, 7.3, 10)), amp: 0.2 * (1 - 0.7 * prog(t, 7.4, 9.2)), morph: sh, dim: lerp(1, 0.66, env(t, 7.4, 8.2, 10.0, 10.9)), sick: 0.55 * env(t, 7.5, 8.4, 9.9, 10.7), len: 1.5, spread: 0.5 * (1 - 0.6 * prog(t, 7.5, 9)), pull: pul, glow: 1 + 0.35 * sh * (1 + Math.sin(t * 5) * 0.5) }); on(big, jx * (1 - sh), jy, 0, lerp(1, 0.58, sh) * wob * (1 - away), 0.16 * Math.sin((t - 7.4) * 2.0 + 1) * (1 - sh), 0.10 * (1 - sh)); }
    if (g > 0) { const swell = i => (t > REL(i) + 0.1 ? 0 : 0.085 * eback(prog(t, 14.5 + 0.05 * i, 15.05 + 0.05 * i)) * (1 + 0.10 * Math.sin(t * 11 + i)) * (1 - prog(t, REL(i), REL(i) + 0.1))); colony.set(g, t, swell); on(colony, base.x, base.y - 0.02, base.z, 0.95); colony.group.rotation.y = 0.25 * Math.sin((t - 12) * 0.55); colony.group.updateMatrixWorld(); }
    yng.forEach((j, i) => { const t0 = REL(i), k = prog(t, t0, t0 + 1.35); if (k <= 0) { j.group.visible = false; return; } const w = WAY[i], p = colony.group.localToWorld(BUDS[i].p.clone()), e = lerp(k, eout(k), 0.75), s = w.s * lerp(0.5, 1.0, eback(prog(t, t0, t0 + 0.35))), ph = t / 0.62 + w.ph; j.set({ t: t + i, ph, amp: 0.27, len: 1.5, spread: 0.7, halo: 0.8 }); on(j, lerp(p.x, base.x + w.tx, e), lerp(p.y, base.y + w.ty, e) + 0.12 * Math.sin(PI * e) + 0.05 * Math.sin(TAU * (ph - 0.3)), lerp(p.z, base.z + w.tz, e), s, -0.5 * Math.cos(i * 2.1) * (1 - 0.5 * k) + 0.1 * Math.sin(t * 3 + i)); });
    shd.visible = t > 9; shd.position.set(0, base.y + 0.03, 0); shd.scale.setScalar(lerp(1.3, 0.75, sh)); shd.material.uniforms.a.value = 0.85 * eio(prog(t, 9.2, 10.6));
    b1.set(prog(t, 10.55, 11.45), 0.8); if (t > 10.5 && t < 11.5) on(b1, 0, yb, 0.3, 0.9); b2.set(prog(t, 15.3, 16.3), 1); if (t > 15.2 && t < 16.4) on(b2, 0, base.y + 1.2, 0.5, 1.7); if (t > 11.9 && t < 12.9) { b1.set(prog(t, 12.0, 12.8), 0.7); on(b1, 0, yb, 0.3, 0.8); }
    return [X, cr];
  }
  // 19.9-22.2: a hungry fish; one jellyfish slips away, another falls ill
  function reef(t) {
    hide(); sea.update(t, { k: 0.75, showReef: true, f: V3(0, 0, 0), swimT: t - 16 }); const q = t - 19.86; cf.position.set(0.25 * Math.sin(q * 0.9), -0.15, 7.7 - 0.12 * q); cf.lookAt(0, -0.42, 0); bubbles(t, 0);
    const k = prog(t, ...TL.cues.fish), sn = env(t, 20.30, 20.52, 20.60, 20.70), fx = t < 20.62 ? lerp(3.6, 1.32, eout(prog(t, 20.0, 20.62))) : lerp(1.32, -4.6, Math.pow(prog(t, 20.62, 21.4), 1.5)), flee = eout(prog(t, 20.56, 21.05)), fy = 0.12 + 0.10 * Math.sin(k * 6) - 0.25 * k; if (k > 0 && k < 1) { fish.set({ open: sn * 1.2, sw: t * 17 }); const g = on(fish, fx, fy, 0.35, 2.35, 0.05 * Math.sin(k * 9)); g.rotation.y = 0.16; }
    big.set({ t, ph: t / lerp(1.2, 0.8, flee), amp: 0.22, len: 1.4, spread: 0.55 * (1 - 0.5 * env(t, 20.5, 20.7, 20.9, 21.2)) }); on(big, -0.22 + 0.86 * flee, 0.12 + 0.04 * Math.sin(t * 3) + 0.22 * flee, -0.9 * flee, 0.50, -0.45 * env(t, 20.5, 20.65, 20.9, 21.4) + 0.08 * Math.sin(t * 2), 0.12);
    two.set({ t: t + 3, ph: t / 1.3 + 0.4, amp: 0.2, len: 1.4, spread: 0.5 }); on(two, 0.72, -1.42 + 0.05 * Math.sin(t * 2.2), -1.3, 0.40, 0.12 * Math.sin(t * 1.7), 0.1);
    const s = cue(t, 'sick'); three.set({ t: t + 7, ph: t / 1.4 + 0.2, amp: 0.2 * (1 - 0.8 * s), len: 1.4, spread: 0.5 * (1 - 0.7 * s), pull: 0.35 * s, sick: s, dim: 1 - 0.12 * s, halo: 1 - 0.8 * s }); on(three, -0.62 + 0.05 * Math.sin(t * 6) * s, -0.72 - 0.42 * s, 0.1, 0.46, 0.55 * s + 0.12 * Math.sin(t * 4) * s, 0.1);
    b2.set(prog(t, 20.55, 21.2), 0.9); if (t > 20.5 && t < 21.3) on(b2, -0.1, 0.1, 0.9, 0.8); return [X, cf];
  }
  // 22.2-27: the endless wheel in the backwards clock; then the star comes home to its first-frame pose
  const sta = [0, 1, 2, 3].map(() => V3());
  function wheel(t) {
    sea.update(t, { k: 0 }); hide(); ca.position.set(0.22 * Math.sin(TAU * t / 9), 0.02, 8 - 0.10 * Math.sin(TAU * t / 27)); ca.lookAt(0, -0.02, 0); bubbles(t, 0);
    const q = prog(t, ...TL.cues.spin), h = cue(t, 'home'), rot = PI / 2 + TAU * 1.0 * (0.25 * q + 0.75 * q * q * (3 - 2 * q)), R = 0.94 * (1 - h), p = POSE(t), cy = lerp(0.02, -0.16, h); // the adult starts and ends on top
    const pu = 1 + 0.10 * env(t, 22.3, 22.5, 22.5, 22.8); sta.forEach((v, i) => v.set(R * Math.cos(rot + i * PI / 2) * 0.98, cy + R * Math.sin(rot + i * PI / 2), 0)); const o = 1 - eio(prog(t, 24.35, 24.8));
    big.set({ t, ph: p.ph, amp: 0.2, len: lerp(0.9, 1.25, h), spread: 0.62 }); on(big, sta[0].x, lerp(sta[0].y + 0.10, p.y, h), 0, lerp(0.40 * pu, 1, h), p.rz * lerp(1, 1, h), p.rx);
    if (o > 0.01) {
      blob.set({ t, morph: 1, halo: 0.5, glow: 1.3 }); on(blob, sta[1].x, sta[1].y, 0.05, 0.62 * o * pu * (1 + 0.06 * Math.sin(t * 6))); mini.set(1, t); on(mini, sta[2].x, sta[2].y - 0.42 * o, 0.05, 0.42 * o * pu); tiny.set({ t, ph: t / 0.62, amp: 0.27, len: 1.2, spread: 0.7 }); on(tiny, sta[3].x, sta[3].y + 0.08, 0.05, 0.25 * o * pu, 0.12 * Math.sin(t * 3)); }
    clock.set({ h: lerp(rot + 0.90, HAND(t) + TAU * Math.round((PI / 2 + TAU + 0.90 - HAND(24.6)) / TAU), h), hands: eio(prog(t, 24.6, 25.1)), ticks: h }); on(clock, 0, cy, -0.7, lerp(0.94, 1.52, h)); b1.set(prog(t, 24.75, 25.7), 1.1); if (t > 24.7 && t < 25.8) on(b1, 0, 0, 0.4, 1.6); return [X, ca];
  }
  // ---------- iris: only a growing circle of the new world shows ----------
  const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), iu = { uC: { value: new THREE.Vector2() }, uR: { value: 0 }, uCol: { value: V3() } }, VS = 'varying vec2 q; void main(){ q = position.xy * vec2(540., 960.); gl_Position = vec4(position.xy, Z, 1.); }', mask = new THREE.Scene(), ring = new THREE.Scene();
  mask.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: iu, colorWrite: false, depthFunc: THREE.AlwaysDepth, vertexShader: VS.replace('Z', '-1.'), fragmentShader: 'uniform vec2 uC; uniform float uR; varying vec2 q; void main(){ if (length(q - uC) < uR) discard; gl_FragColor = vec4(0.); }' })));
  ring.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: iu, vertexShader: VS.replace('Z', '0.'), fragmentShader: 'uniform vec2 uC; uniform float uR; uniform vec3 uCol; varying vec2 q; void main(){ float d = abs(length(q - uC) - uR); gl_FragColor = vec4(uCol, smoothstep(13., 10., d) + .5 * exp(-d * .03)); }' }))); [mask, ring].forEach(s => { s.children[0].frustumCulled = false; });
  const iris = (B, k, x, y, col) => { iu.uC.value.set(hx(x), hy(y)); iu.uR.value = 1500 * k * k * (0.35 + 0.65 * k); iu.uCol.value.set(...col); return [[mask, flat], [B[0], B[1], { keep: true, pre: B[2] }], [ring, flat]]; };
  const edge = makeLine('#ffffff', 10, 0.9); hud.add(edge); const bra = Array.from({ length: 6 }, () => { const l = makeLine(C.cream, 6, 0.8); hud.add(l); return l; });

  draw = t => {
    let w, under = [], tags = []; edge.visible = false; bra.forEach(l => { l.visible = false; });
    const run = fn => { const a = fn(t); a[0].updateMatrixWorld(); a[1].updateMatrixWorld(); return a; };
    if (t < S.hook[1]) w = run(hook);
    else if (t < S.floor[0]) w = run(size);
    else if (t < S.size[1]) { // push: the old picture slides up while the reef water comes in from below
      const k = cue(t, 'push'); w = [X, cs, { dy: k, pre: () => run(size) }]; under = [[X, cr, { dy: k - 1, pre: () => run(floor) }]]; const y = H * (1 - k); edge.userData.set(-20, y, W + 20, y); edge.visible = k > 0.005 && k < 0.995;
    } else if (t < S.day[0]) w = run(floor);
    else if (t < S.floor[1]) { w = [X, cr, { pre: () => run(floor) }]; const d = day.update(t, S.day[0]); d[0].updateMatrixWorld(); under = iris(d, prog(t, ...TL.cues.iris1), 540, 860, [1.6, 1.1, 0.3]); }
    else if (t < S.reef[0]) { w = day.update(t, S.day[0]); w[0].updateMatrixWorld(); }
    else if (t < S.day[1]) { w = day.update(t, S.day[0]); w[0].updateMatrixWorld(); under = iris([X, cf, () => run(reef)], prog(t, ...TL.cues.iris2), 540, 980, [0.4, 1.3, 1.5]); }
    else if (t < S.reef[1]) w = run(reef);
    else w = run(wheel);
    // labels
    const pin = (v, cam) => project(v.clone(), cam);
    if (t > 6.0 && t < 7.12) { const g = big.group, s = g.scale.x, a = pin(V3(g.position.x - s, g.position.y, 0), cs), b = pin(V3(g.position.x + s, g.position.y, 0), cs), k = eout(prog(t, 6.15, 6.4)) * (1 - eio(prog(t, 6.9, 7.08))), y = a[1] - 134, m = (a[0] + b[0]) / 2, hw = (b[0] - a[0]) / 2 * k; if (k > 0.02) { bra[0].userData.set(m - hw, y, m + hw, y); bra[1].userData.set(m - hw, y - 16, m - hw, y + 16); bra[2].userData.set(m + hw, y - 16, m + hw, y + 16); } tags.push(['about 4.5 mm', 815, a[1] - 20, 44, pop(t, 6.2, 7.1), C.gold]); }
    tags.push(['magnified', 540, 1392, 34, pop(t, 0.12, 3.05)], ['magnified', 540, 1392, 34, pop(t, 3.75, 5.5)], ['magnified', 540, 1392, 34, pop(t, 7.8, 16.8)], ['just a comparison', 540, 1392, 34, pop(t, 17.3, 19.8)], ['not to scale', 540, 1392, 34, pop(t, 20.3, 22.05)]);
    if (t > 22.3 && t < 23.6) { const k = pop(t, 22.42, 23.42); ['ADULT', 'BLOB', 'POLYP', 'YOUNG'].forEach((s, i) => { const a = pin(V3(sta[i].x, sta[i].y - [0.62, 0.42, 0.60, 0.50][i], 0), ca); tags.push([s, clamp(a[0], 130, 950), a[1], 36, k, [C.aqua, C.gold, C.pink, C.leaf][i]]); }); }
    f.draw(w, t, { sh: [t > S.day[0] + 0.2 && t < S.reef[0] ? 0.34 : 0.40, 0, 0], bloom: 0.14, tags, under });
  };
  draw(0);
}
window.ready = init();
window.render = t => draw(t);
