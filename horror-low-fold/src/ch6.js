// Chapter 6, "The parlour": the board, the scan of the doorway, the way past it, the front door, and the lit hall getting smaller.
import { THREE, W, H, at, said, clamp, lerp, prog, eio, esin, eout, PI } from './core.js';
import { runChapter, sway } from './film.js';
import { makeHouse, GRADE, mix3 } from './house.js';
import { makeExterior } from './exterior.js';
import { relight } from './interior.js';
import { makeTablet, makeFlask, makeCase } from './props.js';
import { makeNotebook } from './notebook.js';
import { makeTabletScreen, TW, TH } from './tablet.js';
import { loadScans, makeCloud } from './scan.js';
import { WINDOWS } from './plan.js';
import cues from './cues.json';

const Q = cues.chapters[6], V = (x, y, z) => new THREE.Vector3(x, y, z);
const BOARD = Q.board[0], START = Q.pressStart[0], TURNED = Q.mirrorTurnedBack[0], OPEN = Q.frontDoorOpens[0], DIES = Q.whirrDies[0], TORCH = Q.torchTurns[0], HEAD = Q.headlights[0], REV = Q.reverse[0][0];
const SWEEP = [[25.0, 0], [28.6, 0.2], [Q.stripeFireplace[0] - 0.25, 0.465], [Q.stripeFireplace[0] + 0.75, 0.6], [Q.stripeWindow[0] - 0.05, 0.695], [Q.stripeWall[0] - 0.1, 0.765], [Q.stripeDoorway[0] - 0.15, 0.905], [Q.stripeDoorway[0] + 2.0, 1]]; // what the head has seen, so that each thing arrives when it is named
const track = (t, K) => { if (t <= K[0][0]) return K[0][1]; for (let i = 1; i < K.length; i++) if (t < K[i][0]) return lerp(K[i - 1][1], K[i][1], (t - K[i - 1][0]) / (K[i][0] - K[i - 1][0])); return K[K.length - 1][1]; };

// The rooms are lit by a very strong hemisphere light; things outside must not see it.
function outdoors(root) {
  const seen = new Set(); root.traverse(q => { for (const m of q.material ? [q.material].flat() : []) {
    if (seen.has(m) || !(m.isMeshLambertMaterial || m.isMeshStandardMaterial)) continue; seen.add(m); const old = m.onBeforeCompile, k0 = m.customProgramCacheKey();
    m.onBeforeCompile = (s, r) => { old.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin).replace(/irradiance \+= (getHemisphereLightIrradiance|lfE)\([^;]*;/, ''); }; m.customProgramCacheKey = () => `${k0}|out0`; m.needsUpdate = true;
  } });
}

runChapter(6, async stage => {
  await loadScans(['escape']);
  const h = makeHouse(stage, { scanner: false }), { scene, inn, it, cam, torch, mirrors } = h, ext = makeExterior({ envMap: stage.envMap }), { van, lane } = ext;
  outdoors(ext.group); { const g = ext.group.getObjectByName('fields').material; g.polygonOffset = true; g.polygonOffsetFactor = 4; g.polygonOffsetUnits = 16; }
  scene.add(ext.group); ext.setTime('night'); mirrors.turnAll(1); inn.upstairs.visible = false; h.furniture.up.visible = false; h.chair.setNotebook(false);
  const add = o => { scene.add(o); relight(o); return o; };
  // ---------- what chapter 5 left in the hall ----------
  const flask = makeFlask(); add(flask.group); { const pad = new THREE.Mesh(new THREE.CircleGeometry(0.0388, 48).rotateX(PI / 2), new THREE.MeshStandardMaterial({ color: '#0b0b0c', roughness: 0.95, metalness: 0 })); pad.position.y = -0.0008; flask.inner.add(pad); }
  { const leg = V(0.008, 0, -0.414), d = leg.clone().sub(V(-2.16, 0, 0.3)).normalize(), g = leg.addScaledVector(d, -(flask.radius + 0.0165)); flask.lay([g.x, 0, g.z], Math.atan2(d.x, d.z) + PI / 2, 2.3 / flask.radius); }
  const cs = makeCase(); cs.group.position.set(-0.62, 0, 2.5); cs.group.rotation.y = 0.42; add(cs.group);
  { const g = new THREE.PlaneGeometry(3, 2.4), m = new THREE.MeshBasicMaterial({ color: '#010203', side: THREE.DoubleSide }), q = new THREE.Mesh(g, m); q.position.set(1.34, 1.2, 0.1); q.rotation.y = PI / 2; q.name = 'blackDoorway'; scene.add(q); } // nothing can be seen in there
  const book = makeNotebook({ page: 'end' }); book.group.position.set(0.2, 0.49, -0.585); book.group.rotation.y = 0.07; add(book.group);
  const inHall = new Set(['kitchenDoor', 'parlourDoor', 'frontDoorL', 'frontDoorR', 'overDoor']); mirrors.list.forEach(m => { m.group.visible = inHall.has(m.id); });
  const kitchen = h.furniture.down.children.filter(o => o !== h.chair.group);

  // ---------- the tablet, held in front of us; its screen is a live view of the scan ----------
  const T = makeTabletScreen(stage.renderer), tab = makeTablet(), tcam = new THREE.PerspectiveCamera(50, 1.4, 0.03, 200), esc = makeCloud('escape', { sweepFrom: 0.09 }), escS = new THREE.Scene(); escS.add(esc.object); add(tab.group);
  tab.screen.material = new THREE.MeshBasicMaterial({ map: T.texture, toneMapped: false }); tab.group.getObjectByName('tabletBody').geometry.attributes.color.array.forEach((v, i, a) => { a[i] = v * 0.4; }); tab.light.distance = 6; tab.light.decay = 1.7; tab.light.position.set(0, 0.3, 0.02);
  const bat = t => (t < 40 ? 5 : 4), state = (t, o = {}) => ({ title: 'Position 32  Parlour', selected: 32, count: 32, done: 31, battery: bat(t), clock: t < 60 ? '20:41' : '20:42', scanning: { k: Math.floor(Math.max(0, t - START) / 1.8) / 100, label: 'Scanning', left: `${Math.max(1, Math.ceil(3 - (t - START) / 60))} min left` }, ...o });
  const look3 = (c, p, q, fov, t = 0, s = 0) => { const w = sway(t, s); c.fov = fov; c.position.set(p[0] + w[0], p[1] + w[1], p[2] + w[2]); c.up.set(0, 1, 0); c.lookAt(...q); c.updateProjectionMatrix(); return c; };
  const cross = t => track(t, [[Q.smear[0][0], 0.27], [Q.smear[0][1] - 0.6, 0.72], [Q.smear[0][1] + 0.8, 0.9]]);
  function screen(t, p, q, fov, o = {}, c = {}) { look3(tcam, p, q, fov); if (t < START + 0.3) { T.update(state(t, { scanning: undefined, selected: 31, count: 31 }), null, null); return; } esc.set({ sweep: track(t, SWEEP), smear: t < Q.smear[0][0] ? 0 : 3, cross: cross(t), itGain: 0.9, ...c }); T.update(state(t, o), escS, tcam); }
  const CLEAR = { p: [3.15, 1.42, 1.0], q: [1.2, 1.1, 0.12], fov: 58 }, small = t => screen(t, CLEAR.p, CLEAR.q, CLEAR.fov);
  const M = new THREE.Quaternion(), EU = new THREE.Euler();
  function hold(x, y, d, tilt = 0.25, k = 1, roll = 0) { cam.updateMatrixWorld(true); tab.group.visible = true; tab.group.position.set(x, y, -d).applyMatrix4(cam.matrixWorld); tab.group.quaternion.copy(cam.quaternion).multiply(M.setFromEuler(EU.set(PI / 2 - tilt, 0, roll, 'ZXY'))); tab.screen.material.color.setScalar(0.85); tab.light.color.set('#9cc0ff'); tab.light.intensity = 0.16 * k; }

  // ---------- one switchboard: every frame sets everything ----------
  const yard = new Set(ext.group.children.filter(o => o.isMesh || o.isGroup || o.isObject3D && !o.isLight && o !== ext.sun.target)); const blind = new THREE.Group(); for (const w of WINDOWS.filter(q => q.wall === 'front')) { const q = new THREE.Mesh(new THREE.PlaneGeometry(w.w + 0.1, w.h + 0.1), new THREE.MeshBasicMaterial({ color: '#020304' })); q.position.set(w.x, w.y + w.h / 2, 4.03); blind.add(q); } scene.add(blind); let mk = -1; const pane = Object.values(inn.parts).filter(m => /:glass$/.test(m.name));
  function world(t, { out = false, night = 1, itOn = null, door = 0, mirror = 1, s = 17, head = 0, far = false, dark = 0.35, rim = 1, q = 1, only = null } = {}) {
    ext.group.visible = out; blind.visible = out && !only; scene.fog = out ? ext.fog : null; h.light('night', t, night).torchOff().placeIt(itOn); it.setLook({ dark, rim }); inn.setDoor(door); inn.setDust(t, 0); tab.group.visible = false; tab.light.intensity = 0; torch.light.angle = 0.62;
    if (mirror !== mk) { mirrors.byId.frontDoorL.turn(mirror); mk = mirror; } mirrors.clear(); cam.near = out ? 0.1 : 0.03; cam.far = out ? 2500 : 60; inn.group.visible = true; kitchen.forEach(o => { o.visible = false; }); mirrors.group.visible = !far; flask.group.visible = cs.group.visible = true;
    if (out) { ext.group.children.forEach(o => { if (!yard.has(o)) return; o.visible = only === 'house' ? o === ext.house : true; }); van.body.visible = !far; van.headlight.angle = 0.52; ext.van.place(s, true); van.setLights(head, 0); ext.update(t); ext.setWindows(true); ext.setQuality(q); if (!head) ext.sun.castShadow = false; } pane.forEach(m => { m.visible = !out; });
  }
  // ---------- a picture kept from frame to frame: a still scene seen from a fixed eye is drawn once, a little wide, and the lens moves over it ----------
  const S0 = window.SCALE || 1, kept = {}; const plate = (() => { const u = { s: { value: null }, z: { value: 1 }, o: { value: new THREE.Vector2() } }, q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: u, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: 'uniform sampler2D s; uniform float z; uniform vec2 o; varying vec2 v; void main(){ gl_FragColor = vec4(texture2D(s, .5 + (v - .5) * z + o).rgb, 1.); }' })), sc = new THREE.Scene(); q.frustumCulled = false; sc.add(q); return { u, pass: [[sc, new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)]] }; })();
  // key: same key, same picture (null: draw anew); wide: lens of the picture; fov: lens of this frame; size: pixels of the picture against the frame
  function still(key, wide, fov, t, { size = 1.06, sw = 0.5 } = {}) {
    const k = kept[size] || (kept[size] = { key: null, rt: new THREE.WebGLRenderTarget(Math.round(W * S0 * size), Math.round(H * S0 * size), { type: THREE.HalfFloatType, samples: 4, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }) });
    if (!key || key !== k.key) { cam.fov = wide; cam.updateProjectionMatrix(); const R = stage.renderer; R.setRenderTarget(k.rt); R.setClearColor(0, 1); R.clear(true, true, true); R.render(scene, cam); R.setRenderTarget(null); k.key = key; }
    const T1 = a => Math.tan(a * PI / 360), z = T1(fov) / T1(wide), m = (1 - z) / 2, w = sway(t, sw * 0.25 / T1(wide)); plate.u.s.value = k.rt.texture; plate.u.z.value = z; plate.u.o.value.set(clamp(w[0] * 0.6, -m, m), clamp(w[1], -m, m)); return plate.pass;
  }
  const half = () => still(null, cam.fov, cam.fov, 0, { size: 0.7, sw: 0 }); // the drive down the lane: many twigs, all moving
  const f = V(0, 0, 0), r = V(0, 0, 0);
  function light(target, k = 1, t = 0, side = 0.16) { cam.updateMatrixWorld(true); cam.getWorldDirection(f); r.set(-f.z, 0, f.x).normalize(); torch.set([cam.position.x + r.x * side + f.x * 0.25, cam.position.y - 0.22, cam.position.z + r.z * side + f.z * 0.25], target, k, t); }
  const wob = (t, a) => V((Math.sin(t * 0.9) + 0.4 * Math.sin(t * 2.3)) * a, (Math.sin(t * 1.1 + 1) + 0.4 * Math.sin(t * 1.9)) * a * 0.6, 0), beamAt = (q, t, a = 0.05) => { const w = wob(t, a); return [q[0] + w.x, q[1] + w.y, q[2]]; };
  const pass = [[scene, cam]], E = GRADE.torch, X = (e, o = {}) => ({ ...E, exposure: e, ...o }), full = o => [T.fullFrame(o)];
  const DOOR = V(0, 1.15, 3.8);
  // from the driver's seat, looking at the front door
  const cab = (fov, t, side = 0) => { van.driverView(cam, V(side, 1.2, 3.8)); cam.fov = fov; cam.updateProjectionMatrix(); return pass; };
  const LP = (s, x = 0, y = 0) => { const p = lane.point(s), a = lane.heading(s); return [p.x + x * Math.cos(a), p.y + y, p.z - x * Math.sin(a)]; };

  return [
    { name: 'hall', t0: 0, in: 0.5, look: X(1.9), draw: (t, u, k) => { world(t); h.aim(mix3([0.44, 1.52, -2.55], [0.46, 1.52, -2.2], esin(k)), [0.05, 1.12, 3.8], 46, t, 0.7); light(beamAt([0.02, lerp(0.8, 1.1, esin(prog(t, 1, 4.5))), 3.8], t, 0.07), 1, t); return pass; } },
    { name: 'one board', t0: at('6.1') - 0.4, look: X(2.0), draw: (t, u, k) => { // low over the boards; at the sound the light stops moving
      world(t); const q = Math.min(t, BOARD); h.aim(mix3([-0.3, 0.42, -0.2], [-0.28, 0.42, -0.08], esin(prog(q, at('6.1') - 0.4, BOARD))), [0.42, 0.3, 2.6], 46, q, 0.6); light(beamAt([0.3, 0, 2.1], q * 1.3, 0.09), 0.55, q); return pass; } },
    { name: 'just inside', t0: at('6.2') - 0.4, look: X(1.9), draw: (t, u, k) => { world(t); h.aim([0.3, 1.52, -0.96], [-0.02, 1.25, 3.8], 51, 0, 0); light([-0.05, 1.05, 3.8], 0.85, 60); return still('inside', 51, lerp(50, 48.6, k), t, { sw: 0.4 }); } },
    { name: 'tablet in hand', t0: at('6.3') - 0.35, look: X(1.8), draw: (t, u, k) => { world(t); h.aim([0.1, 1.5, -0.95], [0, lerp(1.08, 0.96, esin(k)), 3.6], 46, t, 0.4); hold(0.02, -0.085, 0.43, 0.3); small(t); light(beamAt([-0.15, 0.95, 3.8], t, 0.02), 0.75, t, 0.3); return pass; } },
    { name: 'stripes', t0: 25.1, look: { ...GRADE.dots, vig: 0.3 }, draw: (t, u, k) => { const e = esin(prog(t, 36.2, 40.6)); screen(t, mix3([4.3, 2.1, 3.35], [4.0, 1.9, 2.3], e), mix3([2.3, 0.85, -1.3], [1.7, 1.0, -0.3], e), lerp(60, 54, e)); return full({ zoom: 0.92 }); } },
    { name: 'in the doorway', t0: at('6.5') - 0.35, look: { ...GRADE.dots, vig: 0.35 }, draw: (t, u, k) => { const e = esin(k); screen(t, mix3([3.35, 1.4, 1.1], [3.05, 1.38, 0.95], e), [1.2, 1.1, 0.12], 56, { panel: false }); return full({ zoom: 0.95 }); } },
    { name: 'did not turn', t0: said('6.6', "I hadn't") - 0.25, look: X(1.9), draw: (t, u, k) => { world(t); h.aim([0.42, 1.52, -0.72], [0.1, 1.0, 3.8], 50, t, 0.12); hold(-0.03, -0.09, 0.45, 0.28); small(t); light(beamAt([-0.1, 0.95, 3.8], t, 0.012), 0.75, t, 0.3); return pass; } },
    { name: 'battery', t0: at('6.7') - 0.35, look: { ...GRADE.dots, vig: 0.4 }, draw: (t, u, k) => { small(t); const e = esin(k); return full({ zoom: lerp(1.9, 2.25, e), x: lerp(1160, 1210, e), y: lerp(258, 222, e) }); } },
    { name: 'three minutes', t0: at('6.8') - 0.4, look: X(1.9), draw: (t, u, k) => { world(t); h.aim([-0.2, 1.52, -0.8], [0.0, 1.15, 3.8], 35, 0, 0); light([0, 1.1, 3.8], 0.95, 60); return still('three', 35, lerp(34, 33, k), t); } },
    { name: 'sideways', t0: at('6.9') - 0.35, look: X(1.9), draw: (t, u, k) => { world(t); const z = lerp(-1.0, -0.62, esin(k)); h.aim([-0.82, 1.48, z], [-0.42, 0.98, z + 2.6], 44, t, 0.8); hold(0.06, -0.07, 0.44, 0.28); small(t); light(beamAt([-0.1, 0.35, 3.8], t, 0.04), 0.8, t, -0.25); return pass; } },
    { name: 'the gap', t0: said('6.9', 'On the screen') - 0.25, look: { ...GRADE.dots, vig: 0.35 }, draw: (t, u, k) => { screen(t, mix3([1.55, 4.7, 1.3], [1.4, 4.4, 1.2], esin(k)), [0.25, 0.7, 0.1], 46, { panel: false }, { yMax: 2.25, glow: 1.7 }); return full({ zoom: 0.98 }); } },
    { name: 'past it', t0: at('6.10') - 0.35, look: { ...GRADE.dots, vig: 0.35 }, draw: (t, u, k) => { screen(t, mix3([3.25, 1.42, 0.5], [3.05, 1.4, 0.46], esin(k)), [1.0, 1.1, 0.08], 56, { panel: false }); return full({ zoom: 0.95 }); } },
    { name: 'the wall', t0: at('6.11') - 0.35, look: X(2.0), draw: (t, u, k) => { world(t); const z = lerp(0.35, 1.9, prog(u, -0.6, 8.4)); h.aim([-0.6, 1.38 + 0.012 * Math.sin(u * 4.2), z], [-1.1, 0.95, z + 0.72], 50, t, 1.2); light([-0.86, 0, z + 1.05], 0.5, t); return pass; } },
    { name: 'mirror', t0: at('6.12') - 0.35, look: X(1.9), draw: (t, u, k) => { // it comes back round and has the hall in it again
      world(t, { mirror: 1 - eio(prog(t, TURNED - 1.15, TURNED)) }); h.aim(mix3([-0.4, 1.56, 2.28], [-0.45, 1.58, 2.36], esin(k)), [-0.93, 1.6, 3.2], 36, t, 0.5); { const w = wob(t, 0.02); torch.set([0.62, 1.3 + w.y, 2.55], [-0.93 + w.x, 1.56 + w.y, 3.2], 0.42, t); } torch.beam.visible = false; if (t > TURNED - 0.9) mirrors.liveReflection(scene, cam, 'frontDoorL', { size: 420 }); return pass; } },
    { name: 'door opens', t0: Q.latch[0] - 0.25, look: X(2.0), draw: (t, u, k) => { world(t, { out: true, mirror: 0, door: 0.03 * prog(t, Q.latch[0], Q.latch[0] + 0.12) + 0.97 * eio(prog(t, OPEN - 0.1, OPEN + 1.15)) }); h.aim([0.02, 1.52, lerp(2.0, 2.2, esin(k))], [0.12, 1.3, 6], 48, t, 0.8); light(beamAt([-0.1, 0.9, 3.8], t, 0.03), 0.6 * (1 - 0.55 * prog(t, OPEN + 0.2, OPEN + 1.15)), t); return pass; } },
    { name: 'the whirring stopped', t0: said('6.13', 'And behind') - 0.05, look: { ...GRADE.dots, vig: 0.35 }, draw: (t, u, k) => { const d = prog(t, DIES, DIES + 0.12); screen(t, CLEAR.p, CLEAR.q, CLEAR.fov, { off: d }); return full({ zoom: 0.92 }); } },
    { name: 'dead', t0: at('6.14') - 0.4, look: X(2.4), draw: (t, u, k) => { world(t, { out: true, mirror: 0, door: 1 }); inn.group.visible = false; T.update({ off: 1 }); h.aim([0.1, 1.52, 5.0], [-0.6, 0.62, 9.5], 47, 0, 0); hold(0.0, -0.07, 0.45, 0.3, 0.3); light([0.0, 0, 7.2], 0.3, 60, 0.35); return still('dead', 47, lerp(46, 44, esin(k)), t); } },
    { name: 'the torch on it', t0: at('6.15') - 0.35, look: X(2.1), draw: (t, u, k) => { world(t, { out: true, only: 'house', night: 0.2, mirror: 0, door: 1, itOn: 'chair' }); h.aim([-0.06, 1.55, 5.0], [0.12, 1.02, -0.6], 35, 0, 0); const e = eio(prog(t, TORCH - 0.55, TORCH + 0.75)); light(mix3([-0.45, 0.0, 3.0], [0.16, 0.5, -0.45], e), 0.95, 60); return still(e >= 1 ? 'on it' : e <= 0 ? 'before' : null, 35, 34, t, { sw: 0.35 }); } },
    { name: 'one hand', t0: Q.behindChair[0] - 0.15, look: X(2.1), draw: (t, u, k) => { world(t, { out: true, only: 'house', night: 0.2, mirror: 0, door: 1, itOn: 'chair' }); h.aim([-0.06, 1.55, 5.0], [0.17, 1.24, -0.8], 21.4, 0, 0); light([0.16, 0.5, -0.45], 0.95, 60); return still('hand', 21.4, lerp(20.8, 19, esin(k)), t, { size: 1.12, sw: 0.15 }); } },
    { name: 'the only one', t0: at('6.17') - 0.35, look: X(2.1), draw: (t, u, k) => { world(t, { out: true, only: 'house', night: 0.24, mirror: 0, door: 1, itOn: 'chair' }); h.aim([-0.42, 1.5, 5.78], [0.26, 1.18, 3.0], 43, 0, 0); light([0.22, 0.6, 1.0], 0.95, 60); return still('only', 43, lerp(40.5, 42.2, esin(k)), t, { sw: 0.4 }); } },
    { name: 'backwards', t0: at('6.18') - 0.3, look: X(2.2), draw: (t, u, k) => { world(t, { night: 0.24, out: true, mirror: 0, door: 1, itOn: 'chair' }); const z = lerp(6.2, 12.6, prog(t, Q.walkBack[0][0] - 1.2, Q.walkBack[0][1] + 0.4)); h.aim([-0.15 + 0.05 * Math.sin(u * 2.6), 1.55 + 0.018 * Math.sin(u * 5.2), z], [0.05, 1.5, 0], 44, t, 1); light([0.1, 0.8, 0], 1, t); return still(null, 44, 44, 0, { size: 0.8, sw: 0 }); } },
    { name: 'headlights', t0: said('6.18', 'I got in') - 0.1, look: X(2.2), draw: (t, u, k) => { const on = prog(t, HEAD, HEAD + 0.09); world(t, { out: true, night: 0.3, mirror: 0, door: 1, itOn: 'chair', head: on }); cab(41, 0); return still(on >= 1 ? 'lit' : on <= 0 ? 'dark' : null, 41, lerp(40, 30, esin(prog(t, HEAD - 0.6, REV - 0.1))), t, { size: 1.25, sw: 0.12 }); } },
    { name: 'reversing', t0: REV - 0.1, look: X(2.2), draw: (t, u, k) => { const s = 17 + 0.5 * 3.4 * u * u; world(t, { night: 0.3, out: true, mirror: 0, door: 1, itOn: 'chair', head: 1, s }); cab(30, t); return still(null, 30, 30, 0, { size: 0.8, sw: 0 }); } },
    { name: 'the length of the lane', t0: said('6.19', 'four hundred') - 0.15, look: X(2.2), draw: (t, u, k) => { const s = 92 + 8.5 * u; world(t, { night: 0.3, out: true, mirror: 0, door: 1, itOn: 'chair', head: 1, s, q: 0.45 }); h.aim(LP(s + 16, 1.1, 4.3), [0, 1.0, 20], 28, t, 0.8); return half(); } },
    { name: 'smaller', t0: said('6.19', 'It never moved') - 0.25, look: X(2.2), draw: (t, u, k) => { const s = 122 + 9 * u; world(t, { night: 0.3, out: true, far: true, mirror: 0, door: 1, itOn: 'chair', head: 1, s, q: 0.45 }); cab(7, t); return half(); } },
    { name: 'the bend', t0: at('6.20') - 0.3, out: 2.2, look: X(2.2), draw: (t, u, k) => { const s = track(t, [[at('6.20') - 0.3, 322], [Q.houseHidden[0][0], 337], [Q.houseHidden[0][1], 350], [Q.houseHidden[0][1] + 3, 361]]); world(t, { night: 0.3, out: true, far: true, mirror: 0, door: 1, head: 1, s, q: 0.45 }); { const g = van.group, d = V(0, 1.15, 3.8), L = van.headlight; g.worldToLocal(d); L.target.position.copy(d); const n = lerp(0.2, 0.05, esin(prog(t, at('6.20') - 0.3, Q.houseHidden[0][0] + 1.4))); L.angle = n; L.shadow.focus = Math.min(1, 0.045 / n); L.intensity *= 1.6; } // the beam closes on the house, so the hedge that takes it away stays dark
      cab(6, t); return half(); } },
  ];
});
