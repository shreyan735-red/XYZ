// Chapter 0, the cold open: everything is laser dots, except one look at the scanner itself.
import { THREE, W, H, at, end, said, lerp, prog, eio, esin } from './core.js';
import { runChapter, title, sway } from './film.js';
import { loadScans, makeCloud, makeHouseCloud, scanInfo, scanEye } from './scan.js';
import { makeInterior, makeLights, relight } from './interior.js';
import { makeScanner, dressHouse } from './props.js';
import { SCANS } from './plan.js';
import cues from './cues.json';

const Q = cues.chapters[0], BEEP = Q.beeps[0], TITLE = Q.titleHit[0], GONE = Q.titleGone[0];
const mix3 = (a, b, k) => a.map((v, i) => lerp(v, b[i], k));
runChapter(0, async stage => {
  await loadScans(['back', 'escape', 'house']);
  const cam = new THREE.PerspectiveCamera(46, W / H, 0.03, 200), aim = (p, q, fov = 46, t = 0, s = 0.5) => { const w = sway(t, s); cam.fov = fov; cam.position.set(p[0] + w[0], p[1] + w[1], p[2] + w[2]); cam.lookAt(...q); cam.updateProjectionMatrix(); return cam; };
  const world = c => { const s = new THREE.Scene(); s.add(c.object); return s; };
  const back = makeCloud('back', { size: 0.0085, glow: 1.05 }), backS = world(back), esc = makeCloud('escape', { itGain: 0 }), escS = world(esc), house = makeHouseCloud(), houseS = world(house);
  const room = new THREE.Scene(), inn = makeInterior({ envMap: stage.envMap }), lights = makeLights('night'), sc = makeScanner(), up = dressHouse({ which: 'up' }); sc.group.position.set(...SCANS.back.p); room.add(inn.group, lights.group, sc.group, up.group); relight(sc.group); relight(up.group);
  const it = scanInfo('back').itBox[1], ic = it.getCenter(new THREE.Vector3()), eye = scanEye('back');
  const black = new THREE.Scene(); black.background = new THREE.Color(0);
  const dots = { bloom: 0.22, vig: 0.42, grain: 0.02, sat: 1 };
  return [
    { name: 'paint', t0: 0, look: dots, draw: (t, u, k) => { // one dot, then the room arrives stripe by stripe; the corner stays behind us
      back.set({ sweep: t < 0.3 ? 0 : lerp(0.525, 0.9, Math.pow(prog(t, 0.3, at('0.1') - 0.4), 1.12)), itGain: 0 }); return [[backS, aim(mix3([2.05, 4.25, 0.25], [2.35, 4.2, -0.2], k), [3.7, 3.55, -4.9], 52, t)]]; } },
    { name: 'scanner', t0: at('0.1') - 0.05, look: { exposure: 3.4, bloom: 0.14, grain: 0.045 }, draw: (t, u, k) => { lights.update(t); sc.set(t, true); sc.laser(t, 1); return [[room, aim(mix3([4.35, 3.72, -0.05], [4.15, 3.86, -0.3], eio(k)), [2.95, 3.98, -1.25], 40, t)]]; } },
    { name: 'smear', t0: said('0.1', 'If you walk'), look: dots, draw: (t, u, k) => { esc.set({ itGain: 0, smear: 1.5, cross: lerp(0.05, 1, esin(prog(u, 0.6, 6.6))) }); return [[escS, aim(mix3([3.3, 1.62, 0.55], [2.5, 1.55, 0.35], k), [-1.0, 1.1, 0.1], 44, t)]]; } },
    { name: 'smear close', t0: at('0.2') - 0.04, look: dots, draw: (t, u, k) => { esc.set({ itGain: 0, smear: 2.2, cross: 1, size: 0.007 }); return [[escS, aim(mix3([1.35, 1.35, 0.4], [-0.05, 1.18, 0.12], eio(k)), [-1.05, lerp(1.2, 1.12, k), lerp(-0.05, 0.05, k)], 44, t)]]; } },
    { name: 'house', t0: at('0.3') - 0.9, in: 1.2, look: dots, draw: (t, u, k) => { // turns in the dark; when the back bedroom is named we begin to drift towards it
      const a = -0.75 - u * 0.045, d = eio(prog(t, Q.corner[0] - 0.4, at('0.4') + 1)), r = lerp(15.5, 10, d); house.set({ itGain: 0 }); const c = mix3([0, 2.5, -0.6], [2.2, 3.4, -1.6], d); return [[houseS, aim([c[0] + Math.sin(a) * -r, c[1] + lerp(5.2, 2.6, d), c[2] + Math.cos(a) * -r], c, 36, t, 0.3)]]; } },
    { name: 'corner', t0: at('0.4') - 0.5, look: dots, draw: (t, u, k) => { back.set({ itGain: 0.7 }); return [[backS, aim([3.3 - 0.08 * k, 3.95, -2.35], [ic.x + 1.68, 3.72, ic.z - 0.1], 42, t, 0.25)]]; } },
    { name: 'turning away', t0: at('0.5') - 0.7, look: dots, draw: (t, u, k) => { // from where the scanner stood: the corner slides out of the frame
      const a = lerp(Math.atan2(ic.x - eye.x, ic.z - eye.z) + 0.66, Math.atan2(1, -2.4), eio(prog(t, at('0.5') + 0.2, BEEP + 1.5))); back.set({ itGain: 0.7 }); return [[backS, aim([eye.x, eye.y, eye.z], [eye.x + Math.sin(a), eye.y - 0.1, eye.z + Math.cos(a)], 50, t, 0.2)]]; } },
    { name: 'title', t0: BEEP - 0.02, look: dots, draw: t => ({ passes: [[black, cam]], over: ctx => title(ctx, 'LOW FOLD', H / 2 - 6, 104, prog(t, TITLE, TITLE + 1.4) * (1 - prog(t, GONE - 1.2, GONE)), 0.5 + 0.05 * prog(t, TITLE, GONE)) }) },
  ];
});
