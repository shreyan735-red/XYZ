// "On Venus, one day is longer than one year" - 3D choreography. window.render(t) draws the frame at t seconds.
import { THREE, TL, C, W, H, PI, TAU, YR, DY, NOISE, clamp, lerp, prog, eio, eout, esin, eback, env, dLap, dSpin, dRace, dParty, hudCamera, hx, hy } from './core.js';
import { makeStage } from './stage.js';
import { captions, note } from './captions.js';
import { makeVenus, makeEarth, makeSun, makeSpace } from './planets.js';
import { makeSurface } from './surface.js';
import { makeText, makeHeadline, makeCounter, makeDial, makeBar, makeArrow, makeCheck, makeBracket, makeConfetti, makeZs, hudLights } from './props.js';
import outfit from './outfit-latin-700-normal.woff2';

const ORBIT = 7.6;                       // Venus's orbit radius; the Sun sits at the origin
const HOME = new THREE.Vector3(0, 0, ORBIT); // Venus's start mark, nearest the camera
const pop = (t, a, b, inD = 0.35, outD = 0.28) => (t < a || t > b ? 0 : Math.max(0, eback(prog(t, a, a + inD))) * (1 - eio(prog(t, b - outD, b))));

// camera shots: [move start, move end, target x, z, distance, elevation deg, azimuth deg, target screen y]
const SHOTS = [
  [0, 0, 0, ORBIT, 14.2, 10, -10, 1000],
  [0, 3.2, 0, ORBIT, 12.9, 14, 4, 1000],
  [3.2, 4.3, 0, 0, 68, 47, 0, 985],
  [4.3, 8.35, 0, 0, 66, 50, 7, 985],
  [8.35, 9.5, 0, ORBIT, 16.6, 25, 0, 985],
  [9.5, 13.9, 0, ORBIT, 15.8, 29, -5, 985],
  [13.9, 14.85, -2, ORBIT, 28.2, 40, 0, 850],
  [14.85, 19.2, -2, ORBIT, 27.4, 37, 3, 850],
  [19.2, 20.2, -1.55, ORBIT, 22, 15, 0, 925],
  [20.2, 21.9, -1.55, ORBIT, 21.4, 12, -4, 925],
  [21.85, 22.3, 0, ORBIT, 3.3, 4, -4, 960],
  [25.05, 25.05, 0, ORBIT, 3.3, 8, 12, 985],
  [25.05, 25.8, 0, ORBIT, 17.2, 17, 2, 985],
  [25.8, 30, 0, ORBIT, 15.9, 21, -6, 985],
];
function shot(t) {
  let p = SHOTS[0].slice(2);
  for (const [a, b, ...q] of SHOTS) {
    if (t < a) break;
    const drift = b - a > 1.5, k = b === a ? 1 : (drift ? esin : eio)(prog(t, a, b));
    p = p.map((v, i) => (i === 2 ? Math.exp(lerp(Math.log(v), Math.log(q[i]), k)) : lerp(v, q[i], k)));
  }
  return p;
}

let draw;
async function init() {
  document.fonts.add(await new FontFace('Outfit', outfit, { weight: '700' }).load());
  const stage = makeStage(), { renderer, envMap } = stage;

  // ---------- space ----------
  const space = new THREE.Scene(); space.environment = envMap; space.environmentIntensity = 0.28;
  const cam = new THREE.PerspectiveCamera(30, W / H, 0.1, 3000);
  const sky = makeSpace(), sun = makeSun(), venus = makeVenus({ envMap }), earth = makeEarth({ envMap });
  venus.group.position.copy(HOME); space.add(sky.group, sun.group, venus.group, earth.group);
  const key = new THREE.DirectionalLight(0xfff0dc, 3.2), rim = new THREE.DirectionalLight(0xff7ab0, 2.2), fill = new THREE.HemisphereLight(0x8f86ff, 0x3a1430, 0.45);
  key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02; key.shadow.radius = 5;
  Object.assign(key.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 40 });
  const sunLight = new THREE.PointLight(0xffd9a0, 0, 0, 0); space.add(key, key.target, rim, rim.target, fill, sunLight);

  const lapRing = makeDial({ R: ORBIT, tube: 0.075, color: C.year }); space.add(lapRing.group);
  const dayDial = makeDial({ R: 1.5, tube: 0.035, color: C.day }); dayDial.group.position.copy(HOME); space.add(dayDial.group);
  // race: a small Sun-and-orbit rig to the left of Venus
  const rig = new THREE.Group(); rig.position.set(-4, 0, ORBIT); space.add(rig);
  const rigSun = makeSun(), rigVenus = makeVenus({ envMap }), rigDial = makeDial({ R: 1.5, tube: 0.035, color: C.year });
  rigSun.group.scale.setScalar(0.5); rigVenus.group.scale.setScalar(0.27); rig.add(rigSun.group, rigVenus.group, rigDial.group);
  const rigLight = new THREE.PointLight(0xffc27a, 0, 4, 1.2); rig.add(rigLight);
  const arrowE = makeArrow({ R: 1.34, tube: 0.045, color: C.year, sweep: 2.3, dir: 1 }), arrowV = makeArrow({ R: 1.34, tube: 0.045, color: C.day, sweep: 2.3, dir: -1 });
  earth.group.position.set(-3.1, 0, ORBIT); arrowE.group.position.copy(earth.group.position); arrowV.group.position.copy(HOME); space.add(arrowE.group, arrowV.group);

  const surface = makeSurface({ envMap });

  // ---------- cloud dive: a full-screen veil that hides the hop between space and surface ----------
  const veilS = new THREE.Scene(), veilC = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const veil = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { a: { value: 0 }, t: { value: 0 } },
    vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `varying vec2 u; uniform float a, t; ${NOISE}
      void main(){ vec2 q = (u - .5) * vec2(.5625, 1.); float z = 3. / (1. + t * 1.6); vec3 p = vec3(q * z * 2.2, t * .9); float n = fbm(p + fbm(p * 1.7) * 1.6);
        vec3 c = mix(vec3(.30, .075, .05), vec3(.98, .50, .16), smoothstep(.25, .75, n)); gl_FragColor = vec4(c, smoothstep(0., 1., a * 1.75 - .75 * n)); }` });
  veilS.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), veil));

  // ---------- HUD ----------
  const hud = new THREE.Scene(), hc = hudCamera(); hud.environment = envMap; hud.environmentIntensity = 0.35; hudLights(hud);
  const heads = TL.headlines.map(h => { const o = makeHeadline(h); hud.add(o.group); return o; });
  const put = (o, x, y, z = 0) => { o.position.set(hx(x), hy(y), z); hud.add(o); return o; };
  const label = (s, size, color, x, y) => put(makeText(s, { size, depth: size * 0.28, color }), x, y);
  const cLap = makeCounter({ color: C.year, size: 136 }), cSpin = makeCounter({ color: C.day, size: 136 }); put(cLap.group, 540, 468); put(cSpin.group, 540, 468);
  const ed = label('EARTH DAYS', 38, C.cream, 540, 566);
  const l1y = label('1 YEAR', 42, C.year, 285, 1052), l1d = label('1 DAY', 42, C.day, 795, 1052);
  const barY = makeBar({ width: 860, height: 56, color: C.year }), barD = makeBar({ width: 860, height: 56, color: C.day }); put(barY.group, 540, 1140); put(barD.group, 540, 1220);
  const x0 = barD.xAt(YR / DY), x1 = barD.xAt(1), bracket = put(makeBracket(x1 - x0), 540 + (x0 + x1) / 2, 1278), plus = label('+18 DAYS', 44, C.gold, 838, 1335);
  const check = put(makeCheck(), 425, 742, 40);
  const lE = label('EARTH', 44, C.year, 290, 1205), lV = label('VENUS', 44, C.day, 790, 1205);
  const pct = label('SPIN: 93% DONE', 40, C.day, 540, 1335);
  const confetti = makeConfetti({ count: 170, origin: [540, 900], seed: 21 }); hud.add(confetti.group);
  const zs = makeZs(); hud.add(zs.group);

  const tgt = new THREE.Vector3(), tmp = new THREE.Vector3();
  draw = t => {
    // ----- camera -----
    const [tx, tz, dist, el, az, sy] = shot(t), e = (el + 0.5 * Math.sin(t * 0.9)) * PI / 180, a = (az + 0.7 * Math.sin(t * 0.6)) * PI / 180;
    tgt.set(tx, 0, tz); cam.position.set(tx + dist * Math.cos(e) * Math.sin(a), dist * Math.sin(e), tz + dist * Math.cos(e) * Math.cos(a)); cam.lookAt(tgt);
    cam.near = dist * 0.02; cam.far = 3000; cam.setViewOffset(W, H, 0, 960 - sy, W, H); cam.updateProjectionMatrix();

    // ----- Venus -----
    const lapOn = t >= 3.4 && t < 8.7, th = -PI / 2 + TAU * (lapOn ? dLap(t) / YR : 0); // anticlockwise from above, starting nearest the camera
    venus.group.position.set(ORBIT * Math.cos(th), 0, -ORBIT * Math.sin(th));
    let spin;
    if (t < 4) spin = -0.12 * Math.sin(t * 1.5) * (1 - prog(t, 3, 4));
    else if (t < 8.6) spin = TAU * dLap(t) / DY;            // it also turns a little during the lap
    else if (t < 9.6) spin = lerp(TAU * YR / DY, TAU, eio(prog(t, 8.6, 9.5)));
    else if (t < 14.9) spin = TAU * dSpin(t) / DY;
    else if (t < 19.9) spin = TAU * dRace(t) / DY;
    else if (t < 25) { const u = Math.max(0, t - 20.1); spin = 1.7 * u * prog(u, 0, 0.6); }
    else spin = TAU * dParty(t) / DY;
    venus.spin.rotation.y = -spin;                          // negative = clockwise from above = backwards
    const small = eio(prog(t, 3.3, 4.2)) - eio(prog(t, 8.45, 9.35)), race = eio(prog(t, 13.95, 14.8)) - eio(prog(t, 19.2, 20.1));
    const intro = 0.94 + 0.06 * eback(prog(t, 0, 0.6)), hop = t > 25.7 ? 0.05 * Math.abs(Math.sin((t - 25.85) * 5.2)) * (1 - prog(t, 28.6, 29.4)) : 0;
    venus.group.scale.setScalar(intro * (1 + 0.12 * small - 0.16 * race)); venus.group.position.y = hop * 2;
    const [mood, from, to] = t >= 25.8 ? ['happy', 25.8, 99] : t >= 14.4 ? ['awake', 14.4, 25.8] : t >= 9.3 ? ['asleep', 9.3, 14.4] : ['awake', -9, 9.3];
    venus.setMood(mood, t, { from, to });
    venus.setHat(prog(t, TL.party, TL.party + 0.4)); venus.setFlag(t < 25); venus.update(t);

    // ----- Sun, rings, rig -----
    const ig = t < 5 ? eback(prog(t, 3.45, 4.3)) : 1 - eio(prog(t, 8.35, 9.1)); sun.group.visible = ig > 0.001 && t < 9.2; sun.group.scale.setScalar(Math.max(0.001, 1.75 * ig)); sun.update(t);
    sunLight.intensity = 3.4 * clamp(ig) * (t < 9.2 ? 1 : 0);
    const lr = eout(prog(t, 3.75, 4.5)) * (1 - eio(prog(t, 8.4, 8.85))); lapRing.group.visible = lr > 0.001; lapRing.group.scale.setScalar(Math.max(0.001, lr)); lapRing.set(dLap(t) / YR, true); lapRing.update(t);
    const p1 = pop(t, 9.2, 19.6, 0.55, 0.4), p2 = pop(t, 25.3, 99, 0.5), dd = p1 + p2; dayDial.group.visible = dd > 0.001; dayDial.group.scale.setScalar(Math.max(0.001, dd));
    dayDial.set((t < 14.2 ? dSpin(t) * (1 - eio(prog(t, 13.85, 14.2))) : t < 20 ? dRace(t) : dParty(t)) / DY, false); dayDial.update(t);
    const rg = pop(t, 14.35, 19.6, 0.5, 0.35); rig.visible = rg > 0.001; rig.scale.setScalar(Math.max(0.001, rg)); rigSun.update(t); rigLight.intensity = 9 * rg;
    const yd = Math.min(dRace(t), YR), rt = -PI / 2 + TAU * yd / YR; rigVenus.group.position.set(1.5 * Math.cos(rt), 0, -1.5 * Math.sin(rt)); rigVenus.spin.rotation.y = -TAU * yd / DY; rigVenus.setMood('awake', t); rigVenus.update(t); rigDial.set(yd / YR, true); rigDial.update(t);

    // ----- Earth beside Venus -----
    const en = eio(prog(t, 19.3, 20.25)); earth.group.visible = t > 19.3 && t < 22.5; earth.group.position.x = lerp(-9, -3.1, en); earth.spin.rotation.y = 1.7 * Math.max(0, t - 19.4); earth.update(t);
    for (const ar of [arrowE, arrowV]) { ar.group.visible = t > 20.35 && t < 22.3; ar.set(eout(prog(t, 20.4, 21.2)) * (1 - prog(t, 21.85, 22.05))); ar.update(t); }

    // ----- lights -----
    const lit = 1 - 0.72 * small; tmp.copy(tgt); if (lapOn) tmp.lerp(venus.group.position, 1);
    key.target.position.copy(tmp); key.position.copy(tmp).add(new THREE.Vector3(-7.5, 7, 7.5)); key.intensity = 3.4 * lit;
    rim.target.position.copy(tmp); rim.position.copy(tmp).add(new THREE.Vector3(7, 3, -7)); rim.intensity = (1.6 * lit + 0.3) * (1 - 0.6 * env(t, 19.3, 20.2, 21.9, 22.3));
    sky.group.position.copy(cam.position).multiplyScalar(0.94); sky.update(t, esin(prog(t, 7, 21))); // travels with the camera, slight parallax

    // ----- HUD -----
    heads.forEach(h => h.update(t));
    const sc = (o, k) => { o.visible = k > 0.001; o.scale.setScalar(Math.max(0.001, k)); };
    const bump = (e0) => 1 + 0.12 * Math.sin(PI * prog(t, e0, e0 + 0.35));
    sc(cLap.group, pop(t, 4.0, 8.65) * bump(TL.lap[1])); cLap.set(Math.floor(dLap(t) + 1e-6)); sc(cSpin.group, pop(t, 9.5, 14.15) * bump(TL.spin[1])); cSpin.set(Math.floor(dSpin(t) + 1e-6));
    sc(ed, pop(t, 4.1, 8.65) + pop(t, 9.6, 14.15));
    const d = dRace(t); [[l1y, 14.7], [l1d, 14.8], [barY.group, 14.65], [barD.group, 14.75]].forEach(([o, s]) => sc(o, pop(t, s, 19.45)));
    if (t > 14 && t < 20) { barY.set(yd / DY, `${Math.floor(yd + 1e-6)} DAYS`); barD.set(d / DY, `${Math.floor(d + 1e-6)} DAYS`); }
    sc(check, pop(t, TL.race[1], 19.4)); sc(bracket, pop(t, 17.72, 19.4)); sc(plus, pop(t, 17.8, 19.4));
    check.rotation.y = (1 - eout(prog(t, TL.race[1], TL.race[1] + 0.7))) * TAU;
    sc(lE, pop(t, 20.35, 22.1)); sc(lV, pop(t, 20.45, 22.1)); sc(pct, pop(t, 26.6, 99));
    confetti.group.visible = t >= TL.party; if (t >= TL.party) confetti.update(t - TL.party);
    zs.update(t, env(t, 9.7, 10.1, 13.6, 13.95)); zs.group.visible = t > 9.6 && t < 14;

    // ----- compose -----
    const down = t > 22.25 && t < 25.12;
    if (down) surface.update(t);
    const va = Math.max(env(t, 21.86, 22.23, 22.28, 22.68), env(t, 24.82, 25.1, 25.14, 25.56));
    veil.uniforms.a.value = va; veil.uniforms.t.value = t < 24 ? t - 21.9 : 25.9 - t;
    const passes = [down ? [surface.scene, surface.camera] : [space, cam]]; if (va > 0.001) passes.push([veilS, veilC]); passes.push([hud, hc]);
    const ctx = stage.draw(passes, t, { bloom: 0.15 + 0.12 * env(t, 3.5, 3.9, 4.1, 4.8), exposure: 1, fade: 1 - 0.4 * prog(t, 29.7, 30) });
    note(ctx, 'Sidereal day = one full turn', 540, 1352, 42, env(t, 10.1, 10.5, 13.7, 14.0) * 0.9);
    captions(ctx, t);
  };
  draw(0);
}
window.ready = init();
window.render = t => draw(t);
