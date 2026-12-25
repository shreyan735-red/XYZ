// Chapter 4, "The coat stand": the kitchen table by tablet light, the house as dust, and the first full look at IT, made of dots.
import { THREE, W, H, NOISE, at, end, said, lerp, prog, eio, esin, rng } from './core.js';
import { runChapter, sway } from './film.js';
import { makeHouse, GRADE, mix3 } from './house.js';
import { relight } from './interior.js';
import { makeTablet, makeFlask, makeMug } from './props.js';
import { loadScans, makeCloud, makeHouseCloud, scanInfo, scanEye } from './scan.js';
import { makeTabletScreen, toScreen, TW, TH } from './tablet.js';
import cues from './cues.json';

const Q = cues.chapters[4], SNAP = Q.scanSnap, LIFT = Q.roofLift[0], D = GRADE.dots;
const NIGHT = { ...GRADE.night, exposure: 3.0 }, TOP = 0.75; // table top

runChapter(4, async stage => {
  const DATA = await loadScans(['house', 'back', 'kitchen', 'landing', 'stairs', 'ghost']);

  // ---------- IT, cut out of the four scans it was found in, each turned so that the scanner that saw it is where we are ----------
  { // the kitchen saw it in a mirror, which cut off its head: there it is the reversed picture of the corner scan
    const src = [['back', 1, -1], ['back', 1, 1], ['landing', 2, 1], ['stairs', 3, 1]], out = [], r = rng(44), v = new THREE.Vector3();
    src.forEach(([name, id, flip], i) => { const d = DATA[name], eye = scanEye(name), idx = []; let y0 = -1e9, cx = 0, cz = 0; for (let k = 0; k < d.n; k++) { const f = d.a[k * 4 + 1]; if ((f & 2) && ((f >> 4) & 7) === id && (f & 128)) idx.push(k); }
      const keep = Math.min(1, 26000 / idx.length); for (const k of idx) { cx += d.pos[k * 3]; cz += d.pos[k * 3 + 2]; y0 = Math.max(y0, d.pos[k * 3 + 1]); } cx /= idx.length; cz /= idx.length;
      const phi = Math.atan2(eye.x - cx, eye.z - cz), c = Math.cos(phi), s = Math.sin(phi), rot = (x, z) => [x * c - z * s, x * s + z * c];
      const gain = Math.min(1.6, Math.sqrt(26000 / Math.min(26000, idx.length)));
      for (const k of idx) { if (r() > keep) continue; const [x, z] = rot(d.pos[k * 3] - cx, d.pos[k * 3 + 2] - cz), [nx, nz] = rot(d.nr[k * 4], d.nr[k * 4 + 2]); out.push([x * flip + (i - 1.5) * 1.08, d.pos[k * 3 + 1] - y0 + 2.2, z, d.a[k * 4], Math.min(255, 150 * gain), nx * flip, d.nr[k * 4 + 1], nz, d.a[k * 4 + 2]]); }
    });
    const n = out.length, pos = new Float32Array(n * 3), a = new Uint8Array(n * 4), nr = new Int8Array(n * 4); out.forEach((o, i) => { pos.set(o.slice(0, 3), i * 3); a.set([o[3], 2 | 16 | 128, o[8], o[4]], i * 4); nr.set([o[5], o[6], o[7], 0], i * 4); });
    DATA.four = { n, pos, a, nr, s: new Uint16Array(n), origin: [0, 1.45, 4], az0: 1, itBox: {} }; }

  // ---------- the house cloud, lighter: only what this chapter shows, and an evenly thinned copy for the views from outside ----------
  const pick = (d, keep) => { const idx = []; for (let k = 0; k < d.n; k++) if (keep(d.a[k * 4 + 1], k)) idx.push(k); const n = idx.length, pos = new Float32Array(n * 3), a = new Uint8Array(n * 4), nr = new Int8Array(n * 4), s = new Uint16Array(n);
    for (let i = 0; i < n; i++) { const k = idx[i]; for (let q = 0; q < 3; q++) pos[i * 3 + q] = d.pos[k * 3 + q]; for (let q = 0; q < 4; q++) { a[i * 4 + q] = d.a[k * 4 + q]; nr[i * 4 + q] = d.nr[k * 4 + q]; } s[i] = d.s[k]; } return { ...d, n, pos, a, nr, s }; };
  const THIN = 0.6; { const r = rng(7); DATA.walls = pick(DATA.house, f => !(f & 3)); DATA.house = pick(DATA.house, f => !(f & 1) && ((f & 2) ? ((f >> 4) & 7) === 1 : r() < THIN)); }

  // ---------- the clouds ----------
  const cam = new THREE.PerspectiveCamera(46, W / H, 0.03, 200), tcam = new THREE.PerspectiveCamera(46, 1.47, 0.03, 200);
  const aimC = (c, p, q, fov = 46, t = 0, s = 0.4, roll = 0) => { const w = sway(t, s); c.fov = fov; c.position.set(p[0] + w[0], p[1] + w[1], p[2] + w[2]); c.up.set(0, 1, 0); c.lookAt(...q); if (roll) c.rotateZ(roll); c.updateProjectionMatrix(); return c; };
  const aim = (...a) => aimC(cam, ...a), world = c => { const s = new THREE.Scene(); s.add(c.object); return s; };
  const house = makeHouseCloud({ glow: 1.5 * Math.pow(THIN, -0.75) }), houseS = world(house), dust = (o, lift = 0) => { house.set({ itGain: 0, ...o }); house.lift(lift); }, walls = makeCloud('walls', { size: 0.011, glow: 1.5 }), wallsS = world(walls), back = makeCloud('back'), backS = world(back), ghost = makeCloud('ghost'), ghostS = world(ghost), kit = makeCloud('kitchen'), kitS = world(kit), land = makeCloud('landing'), landS = world(land), stair = makeCloud('stairs'), stairS = world(stair), four = makeCloud('four'), fourS = world(four);

  // ---------- the real house ----------
  const h = makeHouse(stage), S = h.scene; h.mirrors.turnAll(1); h.scanner.group.visible = false;
  const T = makeTabletScreen(stage.renderer), tab = makeTablet(), flask = makeFlask(), mug = makeMug(), desk = new THREE.Group(); desk.name = 'desk';
  const tilt = 0.5; tab.group.rotation.set(tilt, -Math.PI / 2 + 0.1, 0, 'YXZ'); tab.group.position.set(-3.28, TOP + 0.0925 * Math.sin(tilt) + 0.002, 0.26);
  const strut = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.085, 0.006), new THREE.MeshStandardMaterial({ color: '#15171a', roughness: 0.6 })); strut.position.set(-3.205, TOP + 0.036, 0.255); strut.rotation.set(-0.25, -Math.PI / 2 + 0.1, 0, 'YXZ');
  flask.stand([-2.78, TOP, 0.56], 0.4); mug.group.position.set(-3.3, TOP, -0.03); mug.group.rotation.y = 2.4;
  tab.screen.material = new THREE.MeshBasicMaterial({ map: T.texture, toneMapped: false }); // its own light only: no hot reflection of the lamp that stands for its glow
  tab.group.getObjectByName('tabletBody').geometry.attributes.color.array.forEach((v, i, a) => { a[i] = v * 0.4; }); // the lamp is outside the screen, so it lights the case more than a real screen would
  tab.light.position.set(0, 0.34, 0.02); tab.light.distance = 7; tab.light.decay = 1.7;
  const steam = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 0.26), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: { value: 0 } }, vertexShader: 'varying vec2 u; void main(){ u = uv; vec4 c = modelViewMatrix * vec4(0., 0., 0., 1.); vec3 up = normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz), si = normalize(cross(up, -c.xyz)); c.xyz += si * -position.x + up * position.y; gl_Position = projectionMatrix * c; }',
    fragmentShader: `uniform float t; varying vec2 u; ${NOISE} void main(){ vec2 p = u; p.x += (vnoise(vec3(0., p.y * 3. - t * .5, 1.)) - .5) * .5 * p.y; float w = mix(.17, .42, p.y), x = (p.x - .5) / w, a = exp(-x * x * 4.) * smoothstep(0., .12, p.y) * pow(1. - p.y, 1.5); float n = vnoise(vec3(p.x * 7., p.y * 5. - t * .85, t * .12)), m = vnoise(vec3(p.x * 15., p.y * 9. - t * 1.2, 4.)); a *= smoothstep(.3, .85, n * .75 + m * .3); gl_FragColor = vec4(vec3(.62, .8, 1.) * a * .05, 1.); }` })); steam.position.set(-3.3, TOP + 0.2, -0.03); steam.renderOrder = 7; desk.add(steam);
  desk.add(tab.group, strut, flask.group, mug.group); S.add(desk); relight(desk);
  const show = up => { h.inn.upstairs.visible = up; h.furniture.up.visible = up; h.furniture.down.visible = !up; desk.visible = !up; for (const m of h.mirrors.list) m.group.visible = up ? ['backDoor', 'bathDoor', 'backRoom'].includes(m.id) : ['kitchenDoor', 'parlourDoor'].includes(m.id); };

  // ---------- the tablet's screen: drawn again only when its content changes ----------
  let key = ''; const screen = (st, sc, prep, id = '') => { const k = JSON.stringify(st) + id; if (k !== key) { key = k; prep && prep(); T.update(st, sc, tcam); } };
  const bat = t => Math.round(lerp(19, 16, prog(t, 0, 151)));
  const POS = (n, name, t) => ({ title: `Position ${n}  ${name}`, selected: n, count: 31, done: 30, battery: bat(t), clock: '20:10' });

  const table = (t, p, q, fov, sw = 0.5, room = 0.52) => { show(false); h.light('night', t, room).torchOff().placeIt('parlourDoor').placeScanner('slow'); steam.material.uniforms.t.value = t; h.scanner.set(t * 0.4, true); h.scanner.laser(t * 0.4, 0.2); return [[S, h.aim(p, q, fov, t, sw)]]; };
  const lit = (t, k = 1) => { tab.screen.material.color.setScalar(0.85 * k); tab.light.color.set('#9cc0ff'); tab.light.intensity = 0.95 * k * (1 + 0.012 * Math.sin(t * 2.1)); };
  const checking = t => { const st = { ...POS(8, 'Kitchen', t), clock: '20:10' }; screen(st, kitS, () => { kit.set({ itGain: 0, noFalse: 1 }); aimC(tcam, [-2.0, 1.9, 2.4], [-3.6, 1.0, -2.6], 58); }, 'chk'); };
  const orbit = (a, r, y, c) => [c[0] + Math.sin(a) * r, c[1] + y, c[2] + Math.cos(a) * r];
  const CORNER = { p: [4.35, 4.2, -1.3], q: [1.7, 3.68, -0.02], fov: 56 };
  const IT0 = [1.5, 2.6, 0.18], from = (phi, d, y, side = 0) => [IT0[0] + Math.sin(phi) * d + Math.cos(phi) * side, IT0[1] + y, IT0[2] + Math.cos(phi) * d - Math.sin(phi) * side]; // a point seen from IT: direction (2.2 = where the scanner stood), distance, height above its floor

  const snap = (i, cloud, sc, n, name, cams, opt = {}) => ({ name: `position ${n}`, t0: SNAP[i], look: D, draw: (t, u, k) => {
    const st = { ...POS(n, name, t), clock: `20:${16 + (i >> 1)}` }; cloud.set({ itGain: 0.62, ...opt }); const [a, b, f0, f1] = cams, e = esin(k); aimC(tcam, mix3(a[0], b[0], e), mix3(a[1], b[1], e), lerp(f0, f1, e), 0, 0); T.update(st, sc, tcam); key = '';
    return { passes: [T.fullFrame({ zoom: lerp(0.9, 0.94, e), x: TW / 2 + lerp(0, 30, e), y: TH / 2 })], look: { vig: 0.3 } }; } });

  return [
    { name: 'table', t0: 0, in: 1.0, look: NIGHT, draw: (t, u, k) => { checking(t); lit(t); return table(t, mix3([-4.45, 1.42, 0.98], [-4.3, 1.36, 0.9], esin(k)), mix3([-2.6, 0.98, 0.2], [-2.6, 0.95, 0.2], k), 46); } },
    { name: 'across the table', t0: said('4.0', 'The parlour had') - 0.25, look: NIGHT, draw: (t, u, k) => { checking(t); lit(t); return table(t, mix3([-4.15, 1.14, -0.52], [-4.0, 1.1, -0.47], esin(k)), mix3([-2.4, 0.87, 0.4], [-2.4, 0.86, 0.36], k), 42, 0.35, 0.44); } },
    { name: 'tablet', t0: said('4.0', "I sat down") - 0.25, look: NIGHT, draw: (t, u, k) => {
      if (t < Q.tabletStart[0] + 0.3) checking(t);
      else { const b = Math.floor(prog(t, Q.tabletStart[0] + 0.3, 24.8) * 24) / 24; screen({ title: 'All positions', selected: 31, count: 31, done: 30, battery: bat(t), clock: '20:10', tick: b }, houseS, () => { dust({ sweep: Math.max(0.02, b), lead: 0 }); aimC(tcam, [9.5, 9, 12.5], [0, 2.4, -0.6], 40); }); }
      lit(t); return table(t, mix3([-4.3, 1.42, 0.5], [-3.95, 1.2, 0.36], eio(k)), mix3([-2.9, 0.93, 0.2], [-2.9, 0.79, 0.24], eio(k)), 46, 0.4); } },

    { name: 'dust', t0: at('4.1') - 0.35, in: 0.5, look: D, draw: (t, u, k) => { const e = eio(prog(u, 0, 6.5)), a = -0.95 + u * 0.06; dust(); const c = mix3([-0.8, 4.3, 2.4], [0, 2.35, -0.6], e); return [[houseS, aim(orbit(a, lerp(3.6, 17.5, e), lerp(1.5, 5.0, e), c), c, 38, t, 0.3)]]; } },
    { name: 'through the walls', t0: said('4.1', 'You can walk') - 0.2, look: D, draw: (t, u, k) => { walls.set({ fadeNear: 0.35 }); const x = lerp(-3.6, 2.4, k); return [[wallsS, aim([x, 1.5, 0.75], [x + 3, 1.42, 0.35], 58, t, 0.2)]]; } },
    { name: 'roof', t0: at('4.2') - 0.35, look: D, draw: (t, u, k) => {
      const l = esin(prog(t, LIFT[0], LIFT[1])), d = eio(prog(t, LIFT[0] + 1.6, 45.2)), a = 0.62 + u * 0.05; dust({ itGain: lerp(0.12, 0.75, esin(prog(t, 40.2, 42.2))), outside: lerp(0.5, 0.25, l) }, l * 4.2);
      const c = mix3([0, 2.8, -0.6], [1.9, 3.6, -0.7], d); return [[houseS, aim(orbit(a, lerp(14, 7.2, d), lerp(7.5, 4.7, d), c), c, 38, t, 0.3)]]; } },

    { name: 'the real room', t0: at('4.3') - 0.45, look: { ...GRADE.torch, exposure: 1.9 }, draw: (t, u, k) => { // bed, drawers, and the empty corner: it ends exactly where the scan begins
      show(true); const a = eio(prog(t, said('4.3', 'and a chest') - 1.4, said('4.3', 'and a chest') + 0.6)), b = eio(prog(t, 54.0, 55.6)), L = mix3(mix3([3.1, 3.1, -4.2], [1.5, 3.4, -3.7], a), CORNER.q, b), w = esin(prog(t, 47.4, 51.6)), tq = mix3(mix3(mix3([2.1, 3.9, -4.9], [3.3, 3.15, -3.2], w), [1.45, 3.25, -3.6], a), [1.35, 3.6, 0.3], b);
      h.light('night', t, 0.8).placeIt(null).placeScanner(null); h.torch.set([4.5, 3.75, -0.95], [tq[0] + Math.sin(t * 0.9) * 0.05, tq[1] + Math.sin(t * 1.3) * 0.04, tq[2]], 1, t); return [[S, h.aim(CORNER.p, L, CORNER.fov, t, 0.4 * (1 - b))]]; } },

    { name: 'zoom in', t0: at('4.4') - 0.4, look: D, draw: (t, u, k) => { const e = eio(prog(t, Q.zoomIn[0][0], Q.zoomIn[0][1])), s = esin(prog(t, 58.8, 64)), up = eio(prog(t, said('4.5', 'It went') - 0.2, 64.0)); back.set({ itGain: 1, size: lerp(0.0095, 0.0085, e) });
      const p = mix3(mix3(CORNER.p, [3.5, 3.72, -1.15], e), [3.3, 3.72, -1.1], s), q = mix3(mix3(CORNER.q, [1.62, 3.45, 0.02], e), [1.58, 4.0, 0.08], up); return [[backS, aim(p, q, lerp(CORNER.fov, 48, e), t, 0.25 * e)]]; } },
    { name: 'measure', t0: said('4.5', 'The software') - 0.25, look: { ...D, vig: 0.25 }, draw: (t, u, k) => {
      const a0 = Q.clickFloor[0], b0 = Q.clickTop[0], m = Q.measured[0], mk = t < a0 ? 0 : t < a0 + 0.35 ? lerp(0.001, 0.12, prog(t, a0, a0 + 0.2)) : t < b0 ? lerp(0.35, 0.8, prog(t, a0 + 0.35, b0)) : t < m ? lerp(0.8, 0.86, prog(t, b0, b0 + 0.12)) : lerp(0.86, 1, prog(t, m, m + 0.22));
      aimC(tcam, [3.85, 3.72, -1.75], [1.75, 3.7, -0.1], 50, 0, 0); back.set({ itGain: 0.62 }); const A = toScreen([1.52, 2.6, 0.17], tcam), B = toScreen([1.5, 4.79, 0.18], tcam), tap = t >= b0 ? { p: B, k: prog(t, b0, b0 + 0.5) } : { p: A, k: prog(t, a0, a0 + 0.5) };
      const st = { ...POS(19, 'Back bedroom', t), clock: '20:13', measure: { a: A, b: B, k: mk }, tap }; screen(st, backS, null, 'm'); const z = eio(prog(t, 70.3, 74.6));
      return [T.fullFrame({ zoom: lerp(0.9, 1.22, z), x: lerp(TW / 2, (B[0] + A[0]) / 2 + 60, z), y: lerp(TH / 2, B[1] + 225, z) })]; } },
    { name: 'the neck', t0: at('4.7') - 0.45, look: D, draw: (t, u, k) => { back.set({ itGain: 1.05, size: 0.0085 }); return [[backS, aim(from(2.95, 1.45 - 0.16 * esin(k), 1.72), from(0, 0, 1.9), 40, t, 0.12)]]; } },

    { name: 'ghost', t0: at('4.8') - 0.4, look: D, draw: (t, u, k) => { ghost.set({ smear: 1.2, cross: esin(prog(t, 81.6, 85.4)) }); return [[ghostS, aim(mix3([3.5, 1.6, 2.7], [3.35, 1.55, 2.3], k), [2.6, 0.95, -1.5], 46, t, 0.4)]]; } },
    { name: 'falls apart', t0: said('4.8', "But I've") - 0.2, look: D, draw: (t, u, k) => { const e = eio(prog(t, 86.6, 92.9)); ghost.set({ smear: lerp(1.3, 1.0, e), cross: 1 }); return [[ghostS, aim(mix3([3.0, 1.4, 1.1], [2.35, 1.08, -1.12], e), mix3([2.45, 1.0, -1.5], [2.0, 0.98, -1.9], e), 46, t, 0.4)]]; } },
    { name: 'clearer', t0: at('4.9') - 0.4, look: D, draw: (t, u, k) => { const e = eio(prog(t, Q.zoomIn[1][0], Q.zoomIn[1][1])); back.set({ itGain: lerp(0.26, 1, e * e), itSize: lerp(2.4, 1, e), size: lerp(0.0105, 0.0085, e) }); return [[backS, aim(mix3([4.5, 4.1, -2.1], from(2.45, 1.5, 1.55), e), mix3([1.7, 3.7, 0], from(0, 0, 1.62), e), 46, t, 0.2)]]; } },
    { name: 'the arm', t0: at('4.10') - 0.2, look: D, draw: (t, u, k) => { const e = eio(prog(t, 97.0, 100.6)); back.set({ itGain: 1 }); return [[backS, aim(from(2.2, lerp(1.35, 1.05, e), lerp(1.55, 0.62, e), 0.42), from(2.2, 0, lerp(1.5, 0.42, e), 0.12), 40, t, 0.15)]]; } },
    { name: 'the hand', t0: said('4.10', 'It had hands') - 0.15, look: D, draw: (t, u, k) => { const e = esin(k); back.set({ itGain: 1, itSize: 0.9 }); return [[backS, aim(from(2.2, lerp(0.82, 0.62, e), 0.54, 0.36), from(2.2, 0, lerp(0.47, 0.44, e), 0.19), 36, t, 0.1)]]; } },
    { name: 'three minutes', t0: at('4.11') - 0.25, look: D, draw: (t, u, k) => { back.set({ itGain: 1 }); return [[backS, aim(from(2.2, lerp(2.75, 2.45, esin(prog(u, 0, 5.6))), 1.4, 0), from(0, 0, 1.2), 50, t, 0)]]; } },

    { name: 'back at the table', t0: at('4.12') - 0.4, look: NIGHT, draw: (t, u, k) => { screen({ ...POS(1, 'Hall', t), clock: '20:16' }, null, null); lit(t, 1.6); return table(t, mix3([-3.5, 1.05, 0.85], [-3.46, 1.04, 0.83], k), [-1.9, 1.02, 0.12], 40, 0.3); } },
    snap(0, kit, kitS, 6, 'Kitchen', [[[-2.4, 1.6, -1.4], [-4.7, 1.55, -4.4]], [[-3.0, 1.6, -2.2], [-4.75, 1.55, -4.5]], 56, 44]),
    snap(1, back, backS, 19, 'Back bedroom', [[[4.5, 4.2, -3.6], [1.9, 3.6, -0.4]], [[4.1, 4.1, -3.0], [1.7, 3.6, -0.1]], 52, 46]),
    snap(2, land, landS, 24, 'Landing', [[[0.5, 4.15, 0.5], [0.35, 3.7, -4.6]], [[0.47, 4.12, 0.1], [0.32, 3.72, -4.6]], 68, 54]),
    snap(3, stair, stairS, 27, 'Stairs', [[[0.1, 1.6, 0.9], [-0.6, 2.2, -2.6]], [[0.0, 1.6, 0.5], [-0.6, 2.25, -2.6]], 56, 50]),
    { name: 'four, from the side', t0: at('4.17') - 0.4, look: D, draw: (t, u, k) => { four.set({ glow: 2.3 }); return [[fourS, aim(mix3([4.9, 1.7, 2.6], [4.5, 1.65, 3.0], esin(k)), [0.2, 1.1, 0], 36, t, 0.15)]]; } },
    { name: 'four, turned to us', t0: at('4.18') - 0.35, look: D, draw: (t, u, k) => { four.set({ glow: 2.3 }); return [[fourS, aim([0, 1.45, lerp(5.5, 4.75, esin(prog(t, at('4.18') - 0.35, Q.turnedToScanner[0] + 0.6)))], [0, 1.02, 0], 36, t, 0)]]; } },
  ];
});
