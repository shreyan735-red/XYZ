// Chapter 3, "Two beeps": the routine, the false rooms behind the mirrors, fourteen mirrors turned to the wall, then torchlight.
import { THREE, at, said, lerp, prog, eio, esin, rng } from './core.js';
import { runChapter } from './film.js';
import { makeHouse, GRADE, mix3 } from './house.js';
import { loadScans, makeCloud, scanInfo, scanEye } from './scan.js';
import { makeTabletScreen } from './tablet.js';
import { makeTablet, makeScrewdriver, makeCase } from './props.js';
import { relight } from './interior.js';
import { MIRRORS, SCANS, CEIL0 } from './plan.js';
import cues from './cues.json';

const Q = cues.chapters[3], TURN = Q.mirrorScrape, BOARD = Q.board, IDS = MIRRORS.map(m => m.id);
const run = t => Q.whirr.find(([a, b]) => t >= a && t < b) || [...Q.whirr].reverse().find(w => t >= w[1]) || Q.whirr[0]; // the head keeps the angle at which the whirr left it
const whirring = t => Q.whirr.some(([a, b]) => t >= a && t < b);
const add = (a, b) => a.map((v, i) => v + b[i]);

runChapter(3, async stage => {
  await loadScans(['hall', 'kitchen']);
  const h = makeHouse(stage), { scene, inn, furniture, mirrors, scanner, torch, chair } = h;
  // the tablet on the kitchen table, the screwdriver beside it
  const T = makeTabletScreen(stage.renderer), tab = makeTablet(), drv = makeScrewdriver(), drvG = drv.group || drv; tab.group.position.set(-3.02, 0.752, 0.36); tab.group.rotation.y = -Math.PI / 2 + 0.1; tab.setScreen(T.texture, 1); tab.screen.material.roughness = 0.95; tab.screen.material.envMapIntensity = 0.2; /* its own lamp must not flare on it */ scene.add(tab.group, drvG); relight(tab.group); relight(drvG);
  const cs = makeCase(); cs.group.position.set(-0.62, 0, 2.5); cs.group.rotation.y = 0.42; scene.add(cs.group); relight(cs.group); // where chapter 2 put it down
  // the last of the daylight, as blue as chapter 2 left it and going on from there
  const L = h.lights.dusk.light, blue = new THREE.Color('#7f95b8'), tmp = new THREE.Color(), late = t => lerp(0.8, 0.66, prog(t, 0, 76));
  const tint = b => { for (const c of [L.color, L.groundColor]) { tmp.copy(blue).multiplyScalar((c.r + c.g + c.b) / (blue.r + blue.g + blue.b)); c.lerp(tmp, b); } };
  // scans
  const cHall = makeCloud('hall'), cKit = makeCloud('kitchen'), dots = new THREE.Scene(); dots.add(cHall.object, cKit.object);
  const itc = scanInfo('kitchen').itBox[4].getCenter(new THREE.Vector3()), kEye = scanEye('kitchen');
  // dust shaken out of a ceiling board: a pure function of the seconds since the board spoke
  const N = 420, r = rng(31), dp = new Float32Array(N * 3), ds = new Float32Array(N * 4); for (let i = 0; i < N; i++) { dp.set([(r() - 0.5) * 0.035, 0, (r() - 0.5) * 0.9 * Math.pow(r(), 0.4)], i * 3); ds.set([r(), r(), r(), r()], i * 4); }
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dp, 3)); dg.setAttribute('a', new THREE.BufferAttribute(ds, 4));
  const dU = { u: { value: -1 }, px: { value: 1080 * (window.SCALE || 1) }, k: { value: 1 } }, fall = new THREE.Points(dg, new THREE.ShaderMaterial({ uniforms: dU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec4 a; uniform float u, px; varying float vA; void main(){ float t = u - pow(a.x, 2.2) * 1.5; vec3 p = position; float v = mix(.16, .85, pow(a.y, 2.5)); p.y -= v * (t - .25 * (1. - exp(-t * 4.))); p.x += .05 * sin(t * .9 + a.z * 40.) * t * .5 + (a.w - .5) * .10 * t; p.z += (a.z - .5) * .09 * t;
      vec4 q = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * q; float d = mix(.0008, .0022, a.w * a.w) * px * projectionMatrix[1][1] / -q.z * .5; gl_PointSize = max(d, 1.6) + 1.; vA = (t > 0. ? 1. : 0.) * smoothstep(0., .1, t) * exp(-max(t, 0.) * .42) * min(1., d / 1.6) * (.4 + .6 * a.z); if (u < 0.) gl_Position = vec4(2., 2., 2., 1.); }`,
    fragmentShader: 'uniform float k; varying float vA; void main(){ vec2 q = gl_PointCoord * 2. - 1.; gl_FragColor = vec4(vec3(1., .86, .68) * k * vA * exp(-dot(q, q) * 2.5), 1.); }' })); fall.frustumCulled = false; fall.renderOrder = 7; scene.add(fall);

  // ---- one description per interior shot; everything is set again on every frame ----
  // cam(k, t) -> [position, target, lens, sway]; light [kind, strength or strength(t)]; torch(k, t) -> [from, to, strength]; scan: name or position; up: does it see the upper floor
  // glass: mirrors photographed once per shot from the middle of the camera's path (default: all that face it); live: mirrors photographed on every frame, because they turn
  let baked = '', shown = [];
  const room = (name, t0, o) => ({ name, t0, in: o.in, out: o.out, draw: (t, u, k) => {
    const [kind, f] = o.light || ['dusk'], lk = typeof f === 'function' ? f(t) : f ?? 1; h.light(kind, t, kind === 'dusk' ? lk * late(t) : lk); if (kind === 'dusk') tint(lerp(0.42, 0.7, prog(t, 0, TURN[13])));
    const tr = o.torch && o.torch(k, t), lit = tr && tr[2] > 0; if (lit) torch.set(tr[0], tr[1], tr[2], t); else h.torchOff();
    h.placeIt(o.it || null);
    const sp = typeof o.scan === 'function' ? o.scan(t) : o.scan; h.placeScanner(null); if (sp) { const w = run(t); scanner.group.visible = true; scanner.group.position.set(...(typeof sp === 'string' ? SCANS[sp].p : sp)); scanner.set(t, w); scanner.laser(t, whirring(t) ? o.laser ?? 1 : 0, { running: w }); }
    inn.upstairs.visible = !!o.up; furniture.up.visible = !!o.up && !!o.furn; furniture.down.visible = o.down !== false; chair.group.visible = cs.group.visible = o.down !== false; tab.group.visible = !!o.tablet; drvG.visible = !!o.driver; if (o.driver) o.driver(drvG);
    inn.setDust(t, o.dust ?? 0); dU.u.value = o.fall ? t - o.fall[0] : -1; if (o.fall) { fall.position.set(...o.fall[1]); dU.k.value = o.fall[2] ?? 1; }
    if (o.before) o.before(t, u, k);
    mirrors.turnAll(i => prog(t, TURN[i] - 0.02, TURN[i] + (i < 5 ? 0.5 : 0.42))); mirrors.clear();
    const view = (kk, tt) => { const c = o.cam(kk, tt); return h.aim(c[0], c[1], c[2], tt, c[3] ?? 0.5, c[4] || 0); };
    if (o.live) { const c = view(k, t); c.updateMatrixWorld(true); mirrors.bake(scene, c.position.clone(), o.live, o.size || 512, { bounces: 0 }); baked = ''; }
    else if (t < TURN[0]) {
      if (baked !== name) { const c = view(0.5, 0); c.updateMatrixWorld(true); const fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse)), eye = c.position.clone();
        shown = o.glass || mirrors.list.filter(m => (o.up || m.plan.p[1] < 2.7) && m.normal.dot(eye.clone().sub(m.group.position)) > 0.01 && fr.intersectsSphere(new THREE.Sphere(m.group.position, 0.7))).map(m => m.id); mirrors.bake(scene, eye, shown, o.size || 384, { bounces: 1 }); baked = name; }
      for (const id of shown) mirrors.byId[id].glass.material.userData.u.uHas.value = 1;
    }
    return { passes: [[scene, view(k, t)]], look: { ...GRADE[lit ? 'torch' : kind], ...(typeof o.look === 'function' ? o.look(t) : o.look || {}) } };
  } });
  const push = (a, b, q, r2, f0, f1 = f0, s = 0.5, e = esin) => k => [mix3(a, b, e(k)), mix3(q, r2, e(k)), lerp(f0, f1, e(k)), s];

  const plan = (zoom, pan, found) => ({ mode: 'plan', clock: '16:52', battery: 74, count: 8, selected: 8, found, plan: { falseRooms: 1, zoom, pan } });
  const cloud = (name, t0, state, cam, look = {}) => ({ name, t0, look: { ...GRADE.dots, ...look }, draw: (t, u, k) => { const s = state(t, u, k); cHall.object.visible = !!s.hall; if (s.hall) cHall.set(s.hall); cKit.set(s.kit); const c = cam(k, t); return [[dots, h.aim(c[0], c[1], c[2], t, c[3] ?? 0.3)]]; } });

  // the fourteen turns: the daylight goes with them
  const dying = t => lerp(1, 0.2, Math.pow(prog(t, TURN[0], TURN[13]), 1.3)) * lerp(1, 0.3, esin(prog(t, TURN[13] + 0.15, TURN[13] + 0.85)));
  const face = (id, dist, side = 0.25, lift = 0.03, fov = 34) => { const m = mirrors.byId[id]; m.turn(0); const p = m.group.position.toArray(), n = m.normal.toArray(), s = [n[2], 0, -n[0]], e = p.map((v, i) => v + n[i] * dist + s[i] * side); e[1] += lift; return () => [e, p, fov, 0.15]; };
  const one = (i, dist, side, lift, fov, o = {}) => room('turn ' + IDS[i], TURN[i] - 0.09, { light: ['dusk', dying], cam: face(IDS[i], dist, side, lift, fov), live: [IDS[i]], size: 400, up: true, furn: true, look: { exposure: 3.1 }, ...o });

  const glassOf = (id, dist, dx = 0, dy = 0) => { const m = mirrors.byId[id]; m.turn(0); const p = m.group.position.toArray(), n = m.normal.toArray(); return [[p[0] + n[0] * dist + dx, p[1] + n[1] * dist + dy, p[2] + n[2] * dist], p]; };
  const kit = glassOf('kitchen', 1.15, 0.1), frontL = glassOf('frontDoorL', 1)[1], see = (id, q, d) => { const m = mirrors.byId[id], n = m.normal, v = new THREE.Vector3(...q).sub(m.group.position).normalize(); return n.clone().multiplyScalar(2 * n.dot(v)).sub(v).multiplyScalar(d).add(m.group.position).toArray(); }, chairEye = see('frontDoorL', [0.16, 0.95, -0.6], 1.25);
  const stairView = { p: [-0.3, 1.34, 1.12], q: [-0.24, 1.76, -2.6] }, hallTorch = () => [[0.02, 1.12, 1.2], [0.0, 0.62, -1.0], 0.42];
  return [
    // ---- the scanner at work ----
    room('scanner, hall', 0, { in: 1.8, look: { exposure: 2.3 }, scan: 'hall', up: true, dust: 0.5, cam: push([-0.42, 1.36, 3.5], [-0.34, 1.38, 3.22], [0.2, 1.18, 0], [0.22, 1.2, 0], 50) }),
    room('scanner head', at('3.0', 2.3), { look: { exposure: 1.9 }, scan: 'hall', laser: 1.2, cam: push([-0.1, 1.5, 2.3], [-0.02, 1.47, 2.2], [0.24, 1.4, 1.6], [0.27, 1.41, 1.6], 30, 27) }),
    room('safe to go in', at('3.1', -0.4), { look: { exposure: 1.65 }, scan: 'hall', cam: push([-2.15, 1.52, -0.72], [-1.8, 1.52, -0.42], [0.3, 1.2, 1.6], [0.33, 1.22, 1.6], 42, 42, 0.8) }),
    room('kitchen', at('3.2', -0.35), { scan: 'kitchen', cam: k => [mix3([-1.75, 1.5, -0.45], [-1.42, 1.52, -0.12], esin(prog(k, 0.6, 1))), [-3.05, 1.2, -2.2], 44, 0.7] }),
    room('stairs', said('3.2', 'Three minutes') - 0.15, { look: { exposure: 1.75 }, scan: 'stairs', up: true, cam: push([0.72, 1.5, 1.45], [0.76, 1.5, 1.55], [-0.38, 1.25, -0.5], [-0.38, 1.25, -0.5], 44) }),
    room('landing', said('3.2', 'Go in') - 0.1, { look: { exposure: 1.6 }, scan: 'landing', up: true, furn: true, down: false, cam: push([-0.32, 4.1, -2.55], [-0.35, 4.1, -2.62], [0.45, 3.8, -0.3], [0.45, 3.8, -0.3], 44) }),
    room('forty goes', said('3.2', 'A house') - 0.1, { scan: t => (t < said('3.2', 'about forty') + 0.35 ? [3.25, 0, -1.2] : [2.4, 0, -2.7]), cam: push([1.45, 1.5, 0.35], [1.45, 1.5, 0.35], [3.1, 1.12, -0.95], [3.1, 1.12, -0.95], 62, 62, 0) }),
    room('stop noticing', said('3.2', 'After a while') - 0.12, { scan: [-1.95, 0, 0.36], light: ['dusk', 0.85], look: { exposure: 2.3 }, cam: push([1.0, 1.05, -1.3], [0.98, 1.05, -1.26], [-0.9, 0.98, -0.2], [-0.9, 0.98, -0.2], 48) }),
    // ---- too many rooms ----
    room('tablet', at('3.3', -0.12), { tablet: true, light: ['dusk', 0.72], before: () => T.update(plan(1.75, [0, 0])), cam: push([-3.95, 1.36, 0.42], [-3.42, 1.22, 0.375], [-2.6, 0.72, 0.3], [-3.02, 0.75, 0.36], 40, 30, 0.6, eio) }),
    { name: 'plan', t0: said('3.3', 'the plan was') - 0.25, look: { exposure: 1, bloom: 0.12, grain: 0.02, vig: 0.25, sat: 1 }, draw: (t, u, k) => { const z = eio(prog(t, Q.tooManyRooms[0] - 0.35, Q.tooManyRooms[0] + 2)); T.update(plan(lerp(1.9, 0.92, z), [lerp(0, 25, z), lerp(-10, 6, z)], t > Q.tooManyRooms[0] ? '7 rooms' : undefined)); return [T.fullFrame({ zoom: lerp(0.9, 0.93, esin(k)) })]; } },
    room('mirror', at('3.5', -0.3), { light: ['dusk', 0.85], glass: ['kitchen'], size: 1100, cam: k => [kit[0], add(kit[1], [0.06, 0, 0]), lerp(40, 34, esin(k)), 0.1] }),
    cloud('from above', said('3.5', 'It goes in') - 0.1, t => { const f = esin(prog(t, said('3.5', 'so the scanner'), said('3.5', 'behind the glass') - 0.6)); return { hall: { yMax: 2.3, falseGain: 3 * f, noFalse: 1 - f, itGain: 0, glow: 0.9 }, kit: { yMax: 2.3, falseGain: 3.4 * f, noFalse: 1 - f, itGain: 0 } }; }, k => [mix3([1.4, 11.0, 5.4], [-0.8, 14.2, 4.4], eio(prog(k, 0, 0.85))), mix3([-1.9, 0.9, -0.4], [-4.1, 0.9, -4.1], eio(prog(k, 0, 0.85))), 46]),
    cloud('a room that is not there', said('3.5', 'It draws you') - 0.12, t => { const f = 1 - esin(prog(t, said('3.5', 'You fix it') + 0.3, at('3.6', -0.35))); return { hall: { yMax: 2.3, falseGain: 3 * f, noFalse: 1 - f, itGain: 0, glow: 0.8 }, kit: { yMax: 2.3, falseGain: 3.6 * f, noFalse: 1 - f, itGain: 0 } }; }, k => [mix3([-2.2, 5.0, 0.2], [-3.2, 4.3, -0.6], esin(k)), mix3([-6.2, 0.9, -5.7], [-6.6, 0.9, -6.2], esin(k)), 46]),
    cloud('coat stand', at('3.6', -0.3), () => ({ hall: null, kit: { falseGain: 2.6, itGain: 0.1, glow: 0.9, fadeNear: 0.9 } }), k => { const d = eio(k); return [mix3([kEye.x, kEye.y, kEye.z], [itc.x, 1.45, itc.z], lerp(0.02, 0.345, d)), [itc.x + 0.9, 1.3, itc.z + 0.2], lerp(46, 48, d), 0.2]; }),
    // ---- turning the mirrors ----
    room('the glass', at('3.7', -0.7), { light: ['dusk', 0.8], glass: ['frontDoorL'], size: 1100, look: { exposure: 3.3 }, cam: k => [chairEye, add(frontL, [lerp(0.09, 0.03, esin(k)), 0, 0]), lerp(33, 24, esin(k)), 0.1] }),
    room('screwdriver', at('3.8', -0.22), { tablet: true, before: () => T.update(plan(0.92, [25, 6], '7 rooms')), light: ['dusk', 0.72], look: { exposure: 1.9 }, driver: g => { g.position.set(-2.93, 0.766, 0.13); g.rotation.set(0, 1.25, 0); }, cam: push([-3.36, 0.98, 0.1], [-3.3, 0.96, 0.08], [-2.9, 0.77, 0.16], [-2.9, 0.77, 0.15], 34, 32) }),
    room('turn, hall', TURN[0] - 0.42, { light: ['dusk', dying], live: IDS.slice(0, 5), size: 300, look: { exposure: 2.8 }, cam: () => [[0.12, 1.5, -0.95], [0.0, 1.56, 3], 50, 0.2] }),
    one(5, 0, 0, 0, 30, { cam: () => [[-0.52, 2.12, -1.72], [-0.97, 2.75, -2.7], 34, 0.15], live: ['stairs', 'stairTop'] }), one(6, 0.85, 0.1, 0, 32, { down: false }), one(7, 0.85, 0.12, 0, 30, { down: false }), one(8, 1.0, 0.15, 0, 38, { down: false }), one(9, 0.8, -0.12, 0, 30, { down: false }), one(10, 0.8, 0.1, 0, 32, { down: false }), one(11, 1.0, -0.1, 0, 38, { down: false }), one(12, 1.2, 0.15, 0, 42), one(13, 1.25, 0.2, 0, 42, { up: false, look: { exposure: 4.2 } }),
    // ---- by torch ----
    room('it got dark', at('3.9', -0.25), { in: 0.5, light: ['night', 1], look: t => (t < Q.torchOn[0] ? { exposure: 3.2 } : {}), scan: 'parlour', laser: 1.2, torch: (k, t) => [[-0.35, 1.25, -0.75], mix3([0.6, 0.3, 1.2], [1.35, 1.2, 0.7], esin(prog(t, Q.torchOn[0] + 0.3, Q.torchOn[0] + 1.7))), 0.8 * prog(t, Q.torchOn[0], Q.torchOn[0] + 0.06)], cam: push([-0.62, 1.5, -1.0], [-0.55, 1.5, -0.85], [1.3, 1.25, 0.75], [1.35, 1.22, 0.75], 52, 50, 0.7) }),
    room('parlour', at('3.9') + 5.85, { light: ['night', 1], scan: 'parlour', torch: () => [[1.6, 1.3, -0.5], [3.1, 1.1, 1.0], 0.7], cam: push([1.75, 1.5, -0.62], [1.72, 1.5, -0.66], [3.0, 1.22, 0.9], [3.0, 1.22, 0.9], 44) }),
    room('stairs by torch', said('3.9', 'Stairs') - 0.12, { light: ['night', 1], scan: 'stairs', up: true, torch: () => [[0.5, 1.3, 1.35], [-0.4, 1.1, -0.6], 0.7], cam: push([0.74, 1.5, 1.45], [0.76, 1.5, 1.5], [-0.38, 1.25, -0.5], [-0.38, 1.25, -0.5], 44) }),
    room('front bedroom', said('3.9', 'Front bedroom') - 0.12, { light: ['night', 1], scan: 'front', up: true, furn: true, down: false, torch: () => [[1.9, 3.9, 1.2], [0.5, 3.7, 2.4], 0.7], cam: push([2.15, 4.1, 1.05], [2.2, 4.1, 1.0], [0.6, 3.82, 2.2], [0.6, 3.82, 2.2], 44) }),
    room('leaving it to run', at('3.10', -0.12), { light: ['night', 1], scan: 'back', up: true, furn: true, down: false, torch: k => [[-0.2, 3.9, -0.85], [2.4, 3.6, -0.9], 0.6 * (1 - 0.5 * k)], cam: push([0.05, 4.1, -0.78], [-0.45, 4.1, -0.7], [3.0, 3.75, -1.0], [3.0, 3.75, -1.0], 44, 44, 0.8) }),
    room('beside the chair', said('3.10', 'I waited') - 0.15, { light: ['night', 1], up: true, it: 'stairTop', look: { exposure: 1.9 }, torch: hallTorch, cam: push(stairView.p, add(stairView.p, [0, 0.01, -0.07]), stairView.q, stairView.q, 54, 53, 0.5) }),
    room('nothing there', at('3.11', -0.25), { light: ['night', 1], up: true, look: { exposure: 1.9 }, torch: hallTorch, cam: push(add(stairView.p, [0, 0.01, -0.07]), add(stairView.p, [0, 0.01, -0.13]), [-0.4, 2.2, -2.6], [-0.4, 2.2, -2.6], 34, 32.5, 0.4) }),
    room('one board', BOARD[0] - 0.62, { light: ['night', 1], fall: [BOARD[0], [0.3, CEIL0 - 0.004, 0.85], 2.6], torch: (k, t) => [[-0.1, 1.2, -0.3], mix3([0.0, 2.3, 1.7], [0.42, 2.38, 1.05], eio(prog(t, BOARD[0] + 0.35, BOARD[0] + 1.5))), 0.5], cam: push([-0.28, 1.28, -0.35], [-0.24, 1.3, -0.22], [0.3, 2.3, 1.15], [0.34, 2.32, 1.1], 50, 47, 0.5) }),
    room('listening', at('3.13', -0.28), { light: ['night', 1], torch: () => [[-0.45, 1.25, 0.9], [0.3, 0.4, -0.75], 0.5], cam: push([-0.62, 1.2, 0.75], [-0.6, 1.19, 0.7], [0.3, 0.62, -0.65], [0.3, 0.62, -0.65], 40) }),
    room('up there', Q.whirr[4][0] - 0.1, { light: ['night', 1], scan: 'back', laser: 1.3, look: { exposure: 3.1 }, up: true, furn: true, down: false, cam: push([-0.72, 4.0, 0.12], [-0.6, 4.0, 0.06], [2.4, 3.7, -0.85], [2.5, 3.7, -0.85], 42, 40, 0.3) }),
    room('and then the board', at('3.14', -0.22), { light: ['night', 1], up: true, look: { exposure: 1.9 }, fall: [BOARD[1], [0.12, CEIL0 - 0.004, -0.35], 0.6], torch: hallTorch, cam: () => [stairView.p, stairView.q, 54, 0.12] }),
  ];
});
