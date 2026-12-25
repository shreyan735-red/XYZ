// "The biggest desert has almost no sand" - 3D choreography. window.render(t) draws the frame at t seconds.
import { THREE, TL, C, PI, clamp, lerp, prog, eio, esin, eout, eback, env, cue, hx, hy } from './core.js';
import { makeFrame, makeLine, pop, sc, project } from './frame.js';
import { hdrFor } from './props.js';
import { U, V3, getMaps, makeSky, makeTerrain, makeGrains, makePuffs, makeSea, makeBergs, makeCut, camera } from './land.js';
import { makeThermo, makeGauge, makeCloud, makeFall, makeDrops, makePenguin } from './gauges.js';
import { makeGlobe, makeMaps } from './geo.js';
// wipe: a bright gust of blowing snow
const WIPE = `void main(){ vec2 q = (u - .5) * vec2(.5625, 1.); float s = q.x * 1.0 + q.y * .35; float n = fbm(vec3(q.x * 2.2 - t * 5., q.y * 5. + t, t * 1.4)), m = fbm(vec3(q.x * 3.5 - t * 11., q.y * 17., 4. + t)); float d = .62 * n + .38 * m;
  vec3 c = mix(vec3(.05,.24,.62), vec3(.70,.92,1.10), smoothstep(.28, .66, d)); gl_FragColor = vec4(c, smoothstep(0., 1., a * 2.3 - .75 * (1. - d) - .5 * abs(s))); }`;
const S = TL.scenes, mv = (a, b, k) => a.map((x, i) => lerp(x, b[i], k));
let draw;
async function init() {
  const f = await makeFrame({ wipe: WIPE }), { envMap, put, label, hud } = f, M = getMaps(), scene = () => { const s = new THREE.Scene(); s.environment = envMap; s.environmentIntensity = 0.55; const k = new THREE.DirectionalLight('#fff0d8', 3.0); k.position.set(-4, 4, 3.2); const l = new THREE.DirectionalLight('#9fd0ff', 0.9); l.position.set(3, 2, 4); s.add(k, l); return s; };
  // --- worlds ---
  const A = scene(), ca = camera(46), grA = makeGrains({ count: 700, box: [18, 5, 16], center: [0, 2.2, -4], size: 0.022, stretch: 0.32, color: [1.9, 1.15, 0.5] }), gust = makeGrains({ count: 1500, box: [16, 8, 14], center: [0, 3, -3], size: 0.03, stretch: 0.55, color: [1.9, 1.1, 0.45], seed: 8 }), snA = makeGrains({ count: 420, box: [16, 7, 14], center: [0, 3, -3], size: 0.03, stretch: 0.1, color: [1.6, 1.8, 2], seed: 9 }), puff = makePuffs(8);
  A.add(makeSky(), makeTerrain(M.dune, M.ice), puff, grA, gust, snA);
  const G = makeGlobe();
  const B = scene(), cb = camera(46), th = makeThermo(), g1 = makeGauge('#ff9a2e'), g2 = makeGauge('#2f9dff'), c1 = makeCloud(), c2 = makeCloud('#f4faff'), grB = makeGrains({ count: 300, box: [14, 3, 12], center: [0, 1.2, -3], size: 0.018, stretch: 0.25, color: [1.9, 1.15, 0.5], seed: 4 });
  const rain = makeFall([[-0.16, 0.1, 7.84, 0.36], [0.14, 0.05, 7.98, 0.36], [0, 0.12, 8.12, 0.36]], false, 2.25, 0.32, 0.17), snow = makeFall([[0.12, 0.1, 8.30, 0.75], [-0.14, 0.08, 8.42, 0.8], [0.02, 0.12, 8.60, 0.72]], true, 2.25, 0.34, 0.16);
  const sn2 = makeFall([[-0.98, 0.1, 10.5, 0.8], [-1.14, 0.08, 10.72, 0.8], [-0.86, 0.12, 10.95, 0.8], [-1.02, 0.1, 11.9, 0.9]], true, 2.12, 0.34, 0.15), rn2 = makeFall([[0.92, 0.1, 10.62, 0.36], [1.08, 0.08, 10.9, 0.36], [1.0, 0.1, 12.1, 0.36]], false, 2.12, 0.34, 0.15);
  B.add(makeSky(), makeTerrain(M.duneF, M.iceF), th.group, g1.group, g2.group, c1, c2, rain.group, snow.group, sn2.group, rn2.group, grB);
  const P = makeMaps();
  const D = scene(), cd = camera(46), zc = -2, cut = makeCut(M.iceF.at, zc, 9.5), snD = makeGrains({ count: 260, box: [22, 6, 8], center: [0, 3, 0], size: 0.05, stretch: 0.2, color: [1.6, 1.8, 2], seed: 14 }); D.add(makeSky(), makeTerrain(M.iceF, M.iceF, { cols: 170, rows: 260 }), cut, snD);
  const E = scene(), ce = camera(52), snE = makeGrains({ count: 700, box: [14, 7, 14], center: [0, 3, 0], size: 0.03, stretch: 0.25, color: [1.7, 1.9, 2.1], seed: 19 }); E.add(makeSky(), makeTerrain(M.crev, M.crev), snE);
  const F = scene(), cf = camera(44), sea = makeSea(), bergs = makeBergs([[7.5, -21, 2.3, 2.1], [2.2, -38, 3.4, 3.4], [16, -46, 5, 4.6], [4.4, -13.5, 0.8, 0.6], [11, -30, 1.4, 1.0]]), snF = makeGrains({ count: 220, box: [12, 6, 12], center: [0, 3, -2], size: 0.026, stretch: 0.06, color: [1.6, 1.8, 2], seed: 24 }); F.add(makeSky(), makeTerrain(M.coast, M.coast), sea, bergs, snF);
  const pens = Array.from({ length: 5 }, () => { const p = makePenguin(); F.add(p.group); return p; }), splash = makeGrains({ count: 1, box: [1, 1, 1] });
  const spl = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshStandardMaterial({ color: '#eaf8ff', emissive: '#8fd4ff', emissiveIntensity: 0.6 }), 46); spl.frustumCulled = false; F.add(spl); void splash;
  // --- HUD ---
  const bar = r => { const m = new THREE.Mesh(new THREE.CapsuleGeometry(17, 300, 8, 20), new THREE.MeshPhysicalMaterial({ color: '#ff2a1e', emissive: hdrFor('#ff3a26'), emissiveIntensity: 0.65, roughness: 0.3 })); m.rotation.z = r; return m; }, X = new THREE.Group(), b1 = bar(0.8), b2 = bar(-0.8); X.add(b1, b2); hud.add(X);
  const line = makeLine(C.gold, 8, 0.9); hud.add(line);
  const drops = makeDrops(10); put(drops.group, 540, 1240);
  const o3 = new THREE.Object3D(), bl = (i, x, z, r, h) => U.uBl.value[i].set(x, z, r, h), noBl = () => U.uBl.value.forEach(b => b.set(0, 0, 0, 0));
  const reset = t => { U.uT.value = t; U.uFr.value = 999; U.uSk.value = 0.25; U.uRag.value = 1; U.uW.value = 1.1; U.uDp.value = 1; U.uSkyI.value = 1; U.uSplit.value = 0; U.uCut.value = 99; noBl(); };

  // 0-3.0: golden dunes, then the wind takes the sand and leaves ice
  function dunes(t) {
    const k = eio(prog(t, ...TL.cues.whisk)), w = env(t, 1.45, 1.95, 2.6, 3.05); { const u = 2 * prog(t, ...TL.cues.whisk) - 1; U.uFr.value = 34 * Math.sign(u) * Math.pow(Math.abs(u), 1.9); } U.uSkyI.value = k;
    const z = 7.2 - t * 0.75 - 1.2 * k; ca.position.set(-1.5 + 0.42 * t, 2.55 + 0.10 * t, z); ca.lookAt(0.55 - 0.1 * t, 2.35, -10); ca.rotation.z += 0.012 * Math.sin(t * 9) * w;
    puff.userData.u.uA.value = env(t, 1.6, 1.85, 2.7, 2.95); puff.userData.u.uWarm.value = 1 - 0.35 * k;
    const p = t + 1.4 * eio(prog(t, 1.5, 2.6)); for (const g of [grA, gust]) { g.userData.u.uP.value = p; g.userData.u.uVel.value.set(7, 0.5, 0.6); } grA.userData.u.uA.value = 0.8 * (1 - k); grA.userData.u.uLow.value = 1; gust.userData.u.uA.value = 0.9 * w; snA.userData.u.uP.value = p; snA.userData.u.uVel.value.set(2.6, -0.8, 0.3); snA.userData.u.uA.value = prog(t, 2.3, 2.8);
    return [A, ca];
  }
  // 3.0-5.4: not the Sahara, Antarctica
  function globe(t) {
    const k = cue(t, 'spin'), d = cue(t, 'dive', x => x * x); G.face(lerp(16 + 3 * (t - 3), -87, k), lerp(4 + 5 * (t - 3), 28 + 14 * (t - 4.2), k)); const dist = lerp(lerp(5.5, 5.05, prog(t, 3, 4.1)), 1.9, d); G.camera.position.set(0, lerp(0.16, 0, d), dist); G.camera.lookAt(0, lerp(0.16, 0, d), 0); G.camera.updateMatrixWorld();
    G.u.uS.value = env(t, 3.35, 3.55, 4.0, 4.2); G.u.uA.value = env(t, 4.4, 4.6, 5.0, 5.4);
    const [px, py] = project(G.at(23, 12), G.camera); X.position.set(hx(px), hy(py), 40); return [G.scene, G.camera];
  }
  // 5.4-13: thermometer out, rain gauge in; then two gauges side by side
  function gauges(t) {
    const fz = cue(t, 'freeze', esin), sp = cue(t, 'freeze'); U.uFr.value = lerp(-60, 0, Math.pow(fz, 0.35)); if (fz <= 0) U.uFr.value = -999; U.uSk.value = 0; U.uRag.value = 0.05; U.uW.value = 0.10; U.uSkyI.value = 0; U.uSplit.value = sp;
    const pull = eio(prog(t, 9.4, 10.2)); cb.position.set(0.16 * Math.sin(t * 0.9) * (1 - pull), 1.95, lerp(8.6 - 0.35 * (t - 5.4) / 4, 8.35 - 0.12 * (t - 10), pull)); cb.lookAt(0, 1.12, 0);
    const he = cue(t, 'heat', esin), pk = prog(t, ...TL.cues.push), gx = lerp(-3.1, 0, eout(pk)), tx = Math.max(0, gx + 0.98), fall = eio(prog(t, 7.10, 7.62)), out = Math.pow(prog(t, 7.12, 7.95), 1.5) * 3.6, sk = env(t, 6.02, 6.12, 6.6, 6.85);
    th.group.visible = t < 8.0; th.group.scale.setScalar(0.74 * eback(prog(t, 5.3, 5.75))); th.set(0.12 + 0.78 * he + 0.06 * Math.sin(t * 9) * he); th.group.position.set(tx + out + 0.05 * Math.sin(t * 46) * sk, 0, 0); th.group.rotation.set(0, 0.28 * Math.sin(t * 1.4) * (1 - fall), -1.25 * fall - 0.05 * Math.sin(t * 23) * sk);
    const sl = eio(prog(t, 9.45, 9.95)), bn = 1 + 0.10 * Math.sin(PI * prog(t, 12.25, 12.6)), by = 1 + 0.10 * Math.sin(PI * prog(t, 11.62, 11.95)), s1 = lerp(0.62, 0.57, sl); g1.group.visible = t > 7; g1.group.position.set(gx + 0.99 * sl, 0, 0); g1.group.scale.setScalar(s1 * bn * by); g1.group.rotation.y = 0.25 * Math.sin(t * 0.9) - 0.5 * (1 - eout(pk));
    const lv = 0.06 * prog(t, 8.15, 8.55) + 0.13 * prog(t, 8.95, 9.3), rg = Math.max(env(t, 8.64, 8.95, 9.2, 9.4), prog(t, 11.5, 11.8)); g1.set(lv, rg);
    const r2 = prog(t, ...TL.cues.rise), e2 = eback(r2); g2.group.visible = r2 > 0; g2.group.position.set(-0.99, 0, 0); g2.group.scale.set(0.57 * by, 0.57 * by * Math.max(0.01, e2), 0.57 * by); g2.group.rotation.y = 0.25 * Math.sin(t * 0.9 + 0.5); g2.set(0.10 * prog(t, 10.4, 10.8) + 0.09 * prog(t, 11.1, 11.6), prog(t, 11.5, 11.8));
    const cin = eout(prog(t, 7.45, 7.85)), cs = 0.44; c1.visible = t > 7.4; c1.position.set(lerp(3.2, 0, cin) + 0.99 * sl + 0.04 * Math.sin(t * 2), 2.36 - 0.10 * sl, 0); c1.scale.setScalar(cs * lerp(1, 0.9, sl)); const c2k = eback(prog(t, 10.1, 10.5)); c2.visible = t > 10.1; c2.position.set(-0.99 + 0.04 * Math.sin(t * 2 + 1), 2.26, 0); c2.scale.setScalar(Math.max(0.01, 0.40 * c2k));
    rain.update(t); snow.update(t); sn2.update(t); rn2.update(t); grB.userData.u.uP.value = t; grB.userData.u.uVel.value.set(3.2, 0.2, 0.2); grB.userData.u.uLow.value = 1; grB.userData.u.uA.value = 0.7 * (1 - sp);
    if (t < 8.0) bl(0, th.group.position.x, 0, 0.42, 1.9 * (1 - fall)); if (t > 7) bl(1, g1.group.position.x, 0, 0.5, 2.0); if (r2 > 0) bl(2, -0.99, 0, 0.46, 1.9 * r2);
    return [B, cb];
  }
  // 13-15.8: the same map scale for both
  function maps(t) {
    const a = eback(prog(t, 12.8, 13.35)), b = eback(prog(t, 13.05, 13.6)), o = cue(t, 'over'), hop = Math.sin(PI * prog(t, ...TL.cues.over)); P.tilt.rotation.set(-0.42 + 0.05 * Math.sin(t * 1.2), 0.10 * Math.sin((t - 13) * 1.1 - 0.6), 0); P.camera.position.set(0, 0, lerp(19.4, 18.4, prog(t, 13, 15.8))); P.camera.lookAt(0, 0, 0);
    const ap = [0, lerp(1.12, 0.25, o), 0], sp = [lerp(-0.05, 0.12, o), lerp(-2.35, 0.15, o), lerp(0, 0.44, o) + 1.1 * hop]; const pu = 1 + 0.06 * Math.sin(PI * prog(t, 13.6, 14.0)); P.ant.position.set(...ap); P.ant.scale.setScalar(Math.max(0.01, a * pu * 1)); P.ant.rotation.z = 0.5 * (1 - a) + 0.02 * Math.sin(t); P.sah.position.set(...sp); P.sah.scale.setScalar(Math.max(0.01, b * 1)); P.sah.rotation.z = -0.5 * (1 - b) - 0.30 * o;
    P.ant.userData.u.uGl.value = env(t, 13.55, 13.7, 13.9, 14.3) + 0.5 * env(t, 15.15, 15.3, 15.5, 15.8); P.sah.userData.u.uGl.value = env(t, 14.6, 14.75, 15.0, 15.4) * 0.7;
    for (const q of [P.ant, P.sah]) { const s = q.userData.shadow, h = q.position.z; s.position.set(q.position.x + 0.22 + 0.25 * h, q.position.y - 0.20 - 0.22 * h, -0.45); s.scale.copy(q.scale); s.rotation.copy(q.rotation); s.material.uniforms.a.value = 0.5 / (1 + h); }
    P.sah.userData.shadow.visible = o < 0.5; return [P.scene, P.camera];
  }
  // 15.8-18.2: how thick that ice is
  function sheet(t) {
    U.uCut.value = zc; U.uDp.value = 1.7; const k = cue(t, 'descend'), q = t - 15.6; cd.position.set(-2.6 + 1.5 * q, lerp(2.6, 1.2, k), lerp(11, 30, k)); cd.lookAt(-0.6 + 0.25 * q, lerp(0.4, -4.6, k), zc); cut.userData.u.uLit.value = prog(t, 16.4, 17.8); snD.userData.u.uP.value = t; snD.userData.u.uVel.value.set(5, -0.4, 0); snD.userData.u.uA.value = 0.8; return [D, cd];
  }
  function fly(t) {
    const k = prog(t, 17.8, 19.9), z = lerp(8, -17, k); ce.position.set(0.6 + 1.6 * Math.sin(k * 3.0), 2.5 - 0.9 * Math.sin(k * PI) + 0.5 * k, z); ce.lookAt(1.2 * Math.sin(k * 3 + 0.8), 1.7, z - 14); ce.rotation.z += -0.13 * Math.cos(k * 4.2); snE.userData.u.uC.value.set(ce.position.x, 3, z - 6); snE.userData.u.uP.value = t; snE.userData.u.uVel.value.set(1.5, -0.5, 11); snE.userData.u.uA.value = 0.9; return [E, ce];
  }
  // 19.6-end: the coast
  const gy = (x, z) => M.coast.at(x, z), SPOT = [[-0.12, -1.3, 1.12, 0.05], [-1.28, -2.5, 0.95, 0.25], [1.12, -2.3, 1.0, -0.2], [-0.72, -4.4, 0.9, 0.1]];
  function coast(t) {
    U.uDp.value = 1.9; cf.position.set(lerp(-1.6, 0.25, eout(prog(t, 19.4, 22.4))) + 0.06 * Math.sin(t), 2.55 + 0.05 * Math.sin(t * 0.8), lerp(6.6, 5.6, eout(prog(t, 19.4, 24.4)))); cf.lookAt(0.1, 1.36, -2.6); bergs.userData.update(t);
    SPOT.forEach(([x, z, s, yaw], i) => {
      const p = pens[i], a = 19.45 + 0.08 * i, b = 20.95 + 0.17 * i, k = prog(t, a, b), e = lerp(k, eout(k), 0.6), X0 = x - 4.2 - 0.3 * i, px = lerp(X0, x, e), pz = z + 0.35 * (1 - e), arr = eio(prog(t, b - 0.3, b + 0.15)), pt = Math.max(0, t - 22.13 - 0.11 * i), beat = 0.62, u = (pt % beat) / beat, on = pt > 0 ? Math.min(1, pt * 5) : 0, look = 0.35 * Math.sin(t * 1.3 + i * 2) * arr * (1 - on);
      let lie = 0, y = gy(px, pz) - 0.02; if (i === 2) { lie = 1 - eio(prog(t, 20.75, 21.15)); }
      const hop = on * Math.max(0, Math.sin(PI * Math.min(1, u / 0.7))) * 0.42; p.pose({ walk: (1 - arr) * (lie > 0 ? 0 : 1), phase: (t - a) * 4.6 + i * 0.3, flap: on, t: t + i * 0.13, squash: on * Math.max(0, u - 0.7) / 0.3 * 0.8, lie }); p.group.position.set(px, y + hop + 0.40 * s * lie, pz); p.group.rotation.order = 'YXZ'; p.group.rotation.y = lerp(PI / 2, yaw, arr) + look; p.group.scale.setScalar(s); bl(i, px, pz, 0.40 * s, 0.9 * s);
    });
    { // the fifth one shoots out of the sea and lands on the ice
      const p = pens[4], k = prog(t, ...TL.cues.leap), x = lerp(3.7, 0.72, k), z = lerp(-9.0, -4.5, k), y1 = gy(0.72, -4.5), y = lerp(-1.1, y1, k) + 3.1 * k * (1 - k) * 1.6, on = Math.max(0, Math.min(1, (t - 22.35) * 5)), u = ((Math.max(0, t - 22.35)) % 0.62) / 0.62; p.group.visible = t > TL.cues.leap[0]; p.pose({ flap: Math.max(on, 1 - prog(t, 21.9, 22.1)), t, squash: Math.sin(PI * prog(t, 21.85, 22.1)), lie: 0 }); p.group.position.set(x, y + on * Math.max(0, Math.sin(PI * Math.min(1, u / 0.7))) * 0.4, z); p.group.rotation.order = 'YXZ'; p.group.rotation.set(0, -0.35, 0.5 * (1 - k) - 0.0); p.group.scale.setScalar(0.95); if (k > 0) bl(4, x, z, 0.36 * k, 0.8 * k);
      const st = t - TL.cues.leap[0] - 0.04; for (let i = 0; i < 46; i++) { const a = i * 2.399, v = 0.5 + 0.9 * ((i * 0.618) % 1), s = Math.max(0, st), yy = 0.05 + (2.6 + 2.2 * ((i * 0.37) % 1)) * s - 4.9 * s * s; o3.position.set(3.6 + Math.cos(a) * v * s * 1.5, yy, -8.9 + Math.sin(a) * v * s * 1.5); o3.scale.setScalar(st > 0 && yy > -0.1 ? 0.045 + 0.05 * ((i * 0.77) % 1) : 0.0001); o3.updateMatrix(); spl.setMatrixAt(i, o3.matrix); } spl.instanceMatrix.needsUpdate = true; spl.visible = st > 0 && st < 1.4; }
    snF.userData.u.uP.value = t; snF.userData.u.uVel.value.set(0.8, -0.7, 0.2); snF.userData.u.uA.value = 0.8; return [F, cf];
  }
  const W = [[S.dunes, dunes], [S.globe, globe], [S.gauges, gauges], [S.maps, maps], [S.cut, sheet], [S.fly, fly], [S.coast, coast]];
  draw = t => {
    reset(t); const w = (W.find(([s]) => t < s[1]) || W[W.length - 1])[1](t); w[0].updateMatrixWorld(); w[1].updateMatrixWorld(); // labels are pinned to this frame's positions
    const xk = t > 3.6 && t < 4.3; X.visible = xk; if (xk) { const k1 = eout(prog(t, 3.62, 3.76)), k2 = eout(prog(t, 3.76, 3.92)), o = 1 - eio(prog(t, 4.05, 4.25)); b1.scale.set(1, Math.max(0.01, k1), 1); b1.visible = k1 > 0.02; b2.scale.set(1, Math.max(0.01, k2), 1); b2.visible = k2 > 0.02; X.scale.setScalar(Math.max(0.01, o * 0.95)); }
    const lk = prog(t, ...TL.cues.level); line.visible = false; if (lk > 0 && t < 12.9) { const a = project(V3(-0.99 - 0.42, 0.57 * (0.29 + 0.19), 0.1), cb), b = project(V3(0.99 + 0.42, 0.57 * (0.29 + 0.19), 0.1), cb); line.userData.set(a[0] - 40, a[1], b[0] + 40, b[1], eout(lk) * (1 - eio(prog(t, 12.65, 12.88)))); }
    drops.group.visible = t > 16.2 && t < 18.2; drops.update(prog(t, 16.3, 16.9) * (1 - eio(prog(t, 17.95, 18.15))), 7.02 * prog(t, 16.6, 17.75), t);
    const bump = (a, b, k) => 1 + k * Math.sin(PI * prog(t, a, b)), m1 = t > 12.96 && t < 15.76 ? project(P.ant.localToWorld(V3(0.2, 0.0, 0.4)), P.camera) : [540, 0], m2 = t > 12.96 && t < 15.76 ? project(P.sah.localToWorld(V3(0, 0, 0.4)), P.camera) : [540, 0];
    f.draw(w, t, { sh: [0.42, 0, 0], bloom: 0.10, tags: [
      ['INLAND ANTARCTICA', 285, 1346, 40, pop(t, 9.99, 12.88), C.ice], ['SAHARA', 797, 1346, 40, pop(t, 9.85, 12.88) * bump(12.25, 12.6, 0.18), C.gold], ['levels not to scale', 540, 1403, 28, pop(t, 10.5, 12.85)],
      ['ANTARCTICA', m1[0], m1[1], 48, pop(t, 13.15, 14.75), C.ice], ['SAHARA', m2[0], m2[1], 48, pop(t, 13.35, 15.7) * bump(14.62, 15.0, 0.12), C.gold], ['ANTARCTICA', 640, 1238, 48, pop(t, 15.12, 15.7), C.ice], ['same map scale', 540, 1392, 34, pop(t, 13.5, 15.68)],
      ['ABOUT 70%', 540, 1346, 64, pop(t, 16.62, 18.15) * bump(17.6, 17.9, 0.14), C.gold]] });
  };
  draw(0);
}
window.ready = init();
window.render = t => draw(t);
