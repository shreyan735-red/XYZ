// "This cloud weighs as much as 100 elephants". window.render(t) draws the frame at t seconds.
import { THREE, TL, C, W, H, PI, TAU, clamp, lerp, prog, eio, eout, esin, env, eback, rng, keyed, cue } from './core.js';
import { makeFrame, makeLine, makeNumber, pop, sc, project } from './frame.js';
import { makeCloudKit, SUN } from './cloud.js';
import { makeHerd } from './elephant.js';
import { makeDrops, makeLiquid, makeHair, makeAir } from './water.js';
import { makeSky, makeSeesaw, makeCountry, makeMeadow, sunLight, fillLights } from './world.js';
const Q = TL.cues, DUR = TL.duration;
// a rush of soft white cloud: puffs close in from the edges, then blow outward from the middle
const WIPE = `void main(){ vec2 p = (u - .5) * vec2(.5625, 1.); float r = length(p) * 1.7, n = fbm(vec3(p * 5.5 / (1. + t * 1.4), t * .9)); n = n * 1.05 + .25 * vnoise(vec3(p * 22. / (1. + t * 1.4), t)); float c = t < .39 ? smoothstep(0., .34, t - .06) : 1.;
  float d = t < .39 ? r - 1.25 + c * 1.48 + (n - .55) * 1.1 : r + (n - .55) * 1.1 + .28 - smoothstep(-.03, .30, t - .41) * 2.2; float m = smoothstep(0., .35, d); vec3 q = mix(vec3(.28, .58, 1.25), vec3(1.75, 1.8, 1.95), smoothstep(.25, .72, n + .15 * u.y)); gl_FragColor = vec4(q, m * step(.001, a)); }`;
const R0 = rng(42), RN = Array.from({ length: 1500 }, () => [R0(), R0(), R0(), R0(), R0(), R0()]);
let draw;
async function init() {
  const f = await makeFrame({ wipe: WIPE }), { envMap, label, hud, put, stage } = f, S = window.SCALE || 1, kit = makeCloudKit(stage.renderer, W * S, H * S, S < 1 ? 0.8 : 0.35), cp = [];
  const look = (cam, t, K) => { keyed(t, K, cp); cam.position.set(cp[0], cp[1], cp[2]); cam.up.set(0, 1, 0); cam.lookAt(cp[3], cp[4], cp[5]); cam.updateMatrixWorld(); };
  const puffs = (scene, L, haze = '#8FD2FF') => { const hc = new THREE.Color(haze).multiplyScalar(1.5); return L.map(([x, y, z, s, h = .25]) => { const m = kit.sprite(1, '#fff', h); m.material.uniforms.hc.value = hc; m.position.set(x, y, z); m.scale.set(s * 1.5, s, 1); m.userData = { x, y }; m.renderOrder = -5; scene.add(m); return m; }); };

  // ===== 1: the seesaw =====
  const s1 = new THREE.Scene(), cam = new THREE.PerspectiveCamera(36, W / H, .1, 700), sky1 = makeSky([.003, .15, .72], [.03, .40, 1.25], '#7CD0FA', [.10, .62, 1.45]), saw = makeSeesaw(envMap), herd = makeHerd(envMap), cl1 = new THREE.Object3D(); s1.add(sky1.mesh, saw.group, sunLight(3.2, 1024, 8.5)); fillLights(s1);
  const seatR = new THREE.Group(); seatR.position.set(3.55, .17, -.3); seatR.add(herd.mesh); saw.plank.add(seatR); s1.add(cl1); const sheet1 = kit.sheet; s1.add(sheet1);
  const p1 = puffs(s1, [[-15, -13, -48, 5.5, .35], [16, -11, -52, 6, .35], [-8, -20, -40, 6, .3], [13, -21, -44, 7, .3], [-21, -5, -70, 5, .5], [23, -3, -76, 5, .5]]);
  function seesaw(t) { // t < 0: the run-in at the end of the film
    const k = prog(t, ...Q.tip), a0 = -.235, tilt = t <= Q.tip[0] ? a0 + .012 * Math.sin((t - .15) * 5) : a0 * (1 - eio(prog(t, .15, 1.15))) + .075 * Math.sin(prog(t, .72, 3.4) * PI * 3.2) * Math.pow(1 - prog(t, .72, 3.4), 1.6) * eio(prog(t, .7, 1.1));
    saw.update(t, tilt); const hop = env(t, 1.0, 1.3, 1.9, 2.4) + .9 * env(t, 2.35, 2.6, 3.4, 3.7) + .8 * env(t, -1.9, -1.6, -.9, -.4); herd.update(t, hop); const sq = 1 + .03 * Math.sin(t * 2.6) - .05 * Math.sin(PI * k); cl1.position.set(-3.45 * Math.cos(tilt) - .2 * Math.sin(tilt), -3.45 * Math.sin(tilt) + 2.56 * sq + .06, -.3); cl1.rotation.set(0, .10 * Math.sin(t * .9), tilt * .7); cl1.scale.set(3.15 / Math.sqrt(sq), 3.2 * sq, 3.0);
    look(cam, t, [[-1.9, 5.5, 5.5, 36, 0, 1.6, 0], [-.8, 2.5, 5.0, 38.2, 0, 1.0, 0], [0, 1.2, 4.7, 38, 0, .85, 0], [1.5, -3.2, 4.4, 36.5, 0, .85, 0], [2.0, -1.5, 4.4, 32, .8, 1.6, 0], [2.7, 6.6, 4.4, 23, 3.4, 2.9, 0], [3.1, 3.0, 4.2, 23, .8, 2.9, 0], [3.55, -3.0, 3.6, 15.0, -3.3, 2.9, 0]]);
    p1.forEach((m, i) => { m.position.x = m.userData.x + t * (.35 + .1 * (i % 3)); m.quaternion.copy(cam.quaternion); });
    const b = Math.max(1 - prog(t, .3, 1.6), 0) * (t < 0 ? eio(prog(t, -2.2, -1.5)) : 1); sky1.U.bow.value = 0 * b; kit.render(cam, cl1, { t }); if (sheet1.parent !== s1) s1.add(sheet1); return [s1, cam];
  }

  // ===== 2: the country =====
  const s2 = new THREE.Scene(), cam2 = new THREE.PerspectiveCamera(36, W / H, .1, 700), sky2 = makeSky(), land = makeCountry(), cl2 = new THREE.Object3D(), drops2 = makeDrops(900), blob = makeLiquid(), air = makeAir(9, 6.3, 5.0, 3, .42); s2.add(sky2.mesh, land.group, cl2, sunLight(3.0), drops2.mesh, blob.mesh, air.group); fillLights(s2); air.group.position.set(0, .2, -2);
  const p2 = puffs(s2, [[-40, 17, -130, 8, .55], [37, 19, -130, 9, .55], [-15, 12, -150, 6, .65], [18, 11, -150, 6, .65]]);
  const CY = 10.4, CS = 5.15;
  function country(t) {
    const gl = eio(prog(t, ...Q.glass)), ga = prog(t, ...Q.gather), bu = eout(prog(t, ...Q.burst)), late = t > 14, fallT = t - Q.drop[0];
    let y = CY + .12 * Math.sin(t * 1.3); if (!late) { const d = eio(prog(t, 11.12, 11.38)); y -= 2.6 * d; if (t > 11.38) y -= .55 * Math.exp(-(t - 11.38) * 5) * Math.sin((t - 11.38) * 17); }
    const sq = late || t < 11.1 ? 1 : 1 + .10 * env(t, 11.12, 11.25, 11.3, 11.4) - (t > 11.38 ? .16 * Math.exp(-(t - 11.38) * 5.5) * Math.cos((t - 11.38) * 17) * eio(prog(t, 11.38, 11.44)) : 0); const back = eback(prog(t, 10.42, 10.95)), have = t < 9.7 ? 1 : late ? 1 : back;
    cl2.position.set(0, y, -2); cl2.rotation.y = -.25 + .10 * Math.sin((t - 4) * .5); cl2.scale.set(CS * Math.max(have, .02) / Math.sqrt(sq), CS * Math.max(have, .02) * sq, CS * .95 * Math.max(have, .02)); land.U.cx.value.w = .72 * (late || t < 7.9 ? 1 : 1 - eio(ga) * (1 - bu)); const L = land.U.cx.value; L.x = -1; L.y = -1;
    const gone = !late && t > 9.7 && t < 10.42; const pre = t > 9.7 ? 1 - prog(t, 10.45, 10.7) : gl, k = t < 9.7 ? (1 - .75 * gl) * Math.pow(1 - prog(t, 8.0, 9.45), 1.3) + .0001 : 1;
    // water: thousands of drops stream from the whole cloud into one blob
    drops2.begin(); const bk = late ? 0 : Math.cbrt(eio(prog(t, 8.05, 9.35))) * (1 - prog(t, 10.42, 10.5)), BR = 2.9 * bk; blob.mesh.visible = BR > .02; if (blob.mesh.visible) { const jig = .10 + .20 * Math.exp(-Math.max(0, t - 9.4) * 3) + .5 * prog(t, 10.2, 10.45); blob.set(t, jig, 0); blob.mesh.position.set(0, CY - .1 + .1 * Math.sin(t * 2), -2); blob.mesh.scale.setScalar(BR * (1 - .14 * eio(prog(t, 10.15, 10.38)))); blob.mesh.rotation.y = t * .5; }
    if (!late && t > 7.45 && t < 11.1) for (let i = 0; i < 620; i++) { const r = RN[i], an = r[0] * TAU, z = r[1] * 2 - 1, q = Math.sqrt(1 - z * z), rad = Math.cbrt(r[2]), px = Math.cos(an) * q * rad * 4.3, py = z * rad * 3.7 - .4 + CY - .3, pz = Math.sin(an) * q * rad * 3.4 - 2; const s = .06 + .10 * r[3] * r[3];
      if (t < 10.42) { const a = 7.95 + .95 * r[4], g = Math.pow(prog(t, a, a + .5), 1.8), tw = g * 1.6, dx = px, dz = pz + 2, X = (dx * Math.cos(tw) - dz * Math.sin(tw)) * (1 - g), Z = (dx * Math.sin(tw) + dz * Math.cos(tw)) * (1 - g) - 2; if (g < 1) drops2.add(X, lerp(py, CY - .1, g), Z, s * eback(prog(t, 7.45 + .4 * r[5], 7.8 + .4 * r[5]))); }
      else { const g = eout(prog(t, 10.42, 10.9)); drops2.add(px * 1.25 * g, lerp(CY, py + (py - CY) * .25, g), (pz + 2) * 1.2 * g - 2, s * (1 - prog(t, 10.6, 11.05))); } }
    if (!late) look(cam2, t, [[3.3, 0, 9.0, 26, 0, 9.4, -2], [4.3, -2.5, 6.0, 42, 0, 9.5, -2], [5.4, 0.5, 5.6, 43.5, .45, 9.6, -2], [6.9, 2.0, 5.2, 43.5, .45, 9.6, -2], [7.9, 1.0, 5.8, 38, 0, 9.9, -2], [9.4, -2.2, 6.2, 34, 0, 10.0, -2], [10.35, -1.2, 6.0, 35, 0, 9.9, -2], [11.1, 0, 5.6, 42, 0, 8.7, -2], [11.8, .8, 5.4, 40, 0, 7.2, -2], [12.15, .6, 6.2, 33, 0, 7.4, -2], [12.55, 0, 7.4, 7, 0, 7.6, -2]]);
    else look(cam2, t, [[15.2, -3.4, 4.6, 45, 0, 9.0, -2], [16.6, -2.2, 4.0, 43.5, 0, 9.2, -2], [17.9, 1.0, 3.6, 42.5, 0, 9.4, -2], [19.4, 3.0, 3.9, 41.5, 0, 9.5, -2]]);
    // foreground droplets for the slow-sinking part
    const up = eio(prog(t, 16.75, 17.7)), W0 = env(t, 17.0, 17.6, 40, 41); air.group.visible = false; land.U.warm.value = 0;
    if (late) { air.set(t, prog(t, 16.6, 17.75)); land.U.warm.value = eio(prog(t, 16.5, 17.3)); const u = t - 15.4, T1 = Math.max(0, t - 16.75), drift = -.62 * u + 1.55 * Math.max(0, T1) * up; for (let i = 0; i < 150; i++) { const r = RN[i + 50], big = i < 16, d = big ? 9 + 5 * r[2] : 14 + 16 * r[2]; const hh = d * .65, x = (r[0] - .5) * hh * 1.15 + .25 * Math.sin(t * 1.4 + r[3] * 6) * (1 + up), yy = ((r[1] * hh + drift * (big ? 1 : .8 + .4 * r[4]) + .12 * up * Math.sin(t * 2.6 + r[5] * 6)) % hh + hh) % hh - hh / 2; const fx = Math.min(prog(yy, -hh / 2, -hh / 2 + .5), prog(-yy, -hh / 2, -hh / 2 + .5)); const v = new THREE.Vector3(x, yy, -d).applyMatrix4(cam2.matrixWorld); const el = yy / d, hz = 1 - clamp((el - .135) / .02) * clamp((.262 - el) / .02); const edge = hz * (big ? (Math.abs(x) < hh * .27 ? 0 : 1) : 1); drops2.add(v.x, v.y, v.z, (big ? .30 + .22 * r[3] : .10 + .20 * r[3]) * fx * edge, big && d < 10 ? .10 : 0, .35 * W0 * (1 - .5 * r[4])); } }
    drops2.commit(cam2); p2.forEach((m, i) => { m.position.x = m.userData.x + (t - 8) * (.5 + .2 * (i % 3)); m.quaternion.copy(cam2.quaternion); });
    if (!gone && k > .002) kit.render(cam2, cl2, { t, glass: pre, k, warm: .22 * eio(prog(t, 17, 18)) }); if (sheet1.parent !== s2) s2.add(sheet1); sheet1.visible = !gone && k > .002; return [s2, cam2];
  }

  // ===== 3: inside the cloud, then the hair =====
  const s3 = new THREE.Scene(), cam3 = new THREE.PerspectiveCamera(42, W / H, .1, 700), sky3 = makeSky([.003, .13, .66], [.01, .26, 1.0], [.06, .55, 1.5], [.01, .22, .95]), drops3 = makeDrops(1100), hair = makeHair(); s3.add(sky3.mesh, drops3.mesh, hair.mesh); const p3 = puffs(s3, [[-10, -3, -30, 6, .72], [11, 3, -34, 6, .72], [-6, -15, -28, 6, .7], [10, -13, -34, 6, .7]], '#1C7BE8');
  const HR = .95; // hair about 70 micrometres, droplet about 20: radius ratio 3.5
  function inside(t) {
    const u = t - 12.3, z0 = 9 * eout(prog(t, 12.3, 13.7)) + .5 * u, h = eio(prog(t, ...Q.hair)); cam3.position.set(0, 0, 10); cam3.lookAt(0, 0, 0); cam3.updateMatrixWorld(); drops3.begin();
    for (let i = 0; i < 1000; i++) { const r = RN[i], zz = ((r[2] * 46 + z0) % 46 + 46) % 46 - 38, d = 10 - zz; if (d < 1.2) continue; const x = (r[0] - .5) * (8 + d * .55), y = (r[1] - .5) * (12 + d * .85) - .12 * u; const sy = (y * 10 / d), hz = 1 - clamp((sy - 1.45) / .25) * clamp((3.2 - sy) / .2); const near = clamp((5.5 - d) / 5), far = clamp((d - 14) / 34), s = (.09 + .17 * r[3] * r[3]) * (1 - .3 * far); const keep = 1 - h * clamp((zz + 6) / 3); drops3.add(x + .10 * Math.sin(t * 1.5 + r[4] * 6), y + .10 * Math.sin(t * 1.9 + r[5] * 6), zz, s * keep * hz * prog(d, 1.2, 2.4), near * .7 + far * .35); }
    const hs = eback(prog(t, 13.72, 14.2)); drops3.add(-1.35 + .06 * Math.sin(t * 2), .92 + .10 * Math.sin(t * 2.2), 0, HR / 3.5 * hs);
    drops3.commit(cam3); hair.mesh.visible = h > 0; hair.mesh.position.set(lerp(26, 0, h), -.72 + .06 * Math.sin(t * 1.7), 0); hair.mesh.rotation.set(0, 0, 0); hair.mesh.rotation.order = 'ZYX'; hair.mesh.rotation.z = PI / 2 + .13 + .02 * Math.sin(t * 1.4); hair.mesh.rotation.y = t * .5; hair.mesh.scale.setScalar(HR); hair.U.sweep.value = lerp(-6, 6, prog(t, 14.1, 15.3)); cam3.position.z = 10 - .9 * prog(t, 14, 15.6); cam3.updateMatrixWorld(); p3.forEach((m, i) => { m.position.x = m.userData.x + .4 * u; }); return [s3, cam3];
  }

  // ===== 4: a million droplets make one raindrop =====
  const s4 = new THREE.Scene(), cam4 = new THREE.PerspectiveCamera(36, W / H, .1, 700), sky4 = makeSky(), mead = makeMeadow(), rain = makeLiquid(), drops4 = makeDrops(1500); s4.add(sky4.mesh, mead.group, rain.mesh, drops4.mesh, sunLight(3.0, 1024, 6)); fillLights(s4); const p4 = puffs(s4, Array.from({ length: 12 }, (_, i) => [(i % 2 ? 1 : -1) * ((i > 7 ? 19.5 : 11.5) + 2 * RN[i][0]), 21 + i * 4, -26 - 8 * RN[i][1], 3 + 1.2 * RN[i][2], .5]));
  sky4.U.br.value = .185;
  function shower(t) {
    const me = prog(t, ...Q.merge), fk = prog(t, ...Q.fall), top = 58, dy = t < Q.fall[0] ? top + .15 * Math.sin(t * 2) : lerp(top + .15 * Math.sin(42), .35, fk * fk * (1.7 - .7 * fk)), sp = prog(t, ...Q.splash); drops4.begin();
    const cy = 1.15 + 1.1 * Math.log(1 + Math.exp((dy - 1.2) / 1.1)) , cr = keyed(t, [[19, 9.6], [20.4, 9.0], [21.1, 7.6], [21.95, 8.0], [22.9, 7.4]], [])[0]; const an = .35 * Math.sin((t - 21) * .8); cam4.position.set(Math.sin(an) * cr, cy + .1 * (1 - prog(t, 21.3, 21.95)), Math.cos(an) * cr); cam4.up.set(0, 1, 0); cam4.lookAt(0, cy, 0); sky4.U.bc.value.set(-Math.sin(an), -.105, -Math.cos(an)); cam4.updateMatrixWorld();
    // each drop keeps its share of the final volume
    const rr = 1.0 * Math.cbrt(clamp(eio(prog(t, 19.35, 20.95)) * 1.0)), sg = 1 - prog(t, Q.splash[0] - .03, Q.splash[0] + .03); rain.mesh.visible = rr > .03 && sg > 0; rain.mesh.position.set(0, t < Q.fall[0] ? dy : Math.max(dy, .35), 0); rain.mesh.scale.set(rr, rr * (1 + .06 * fk * Math.sin(t * 34)) * Math.max(sg, .1), rr); rain.set(t, .16 * (1 - me) + .035 + .10 * env(t, 20.6, 20.9, 20.95, 21.4), eio(prog(t, 20.7, 21.4)));
    if (t < 21.1) for (let i = 0; i < 1250; i++) { const r = RN[i], a = 19.0 + 1.55 * r[4], g = prog(t, a, a + .55), e = g * g * (2 - g), R = 1.2 + 4.6 * Math.sqrt(r[2]), th = r[0] * TAU + (t - 19) * 1.1 + e * 2.6, ra = R * (1 - e), x = Math.cos(th) * ra, z = Math.sin(th) * ra * .8, y = (r[1] - .5) * 11 * (1 - e) + Math.sin(th * 2 + r[5] * 6) * .25; if (g < 1) { const s = (.045 + .085 * r[3] * r[3]) * (1 - .4 * e); const d = cr - z; const el = (y - .25) / d; if (d > 2) drops4.add(x, y + top, z, s * (1 - clamp((el - .115) / .03) * clamp((.27 - el) / .03)), clamp((5.4 - d) / 5)); } }
    if (t > 21.02 && t < 22) for (let i = 0; i < 70; i++) { const r = RN[i]; const y = ((r[1] * 14 - (t - 21) * 4) % 14 + 14) % 14 - 7; const x = (r[0] - .5) * 9; if (Math.abs(x) > 1.5) drops4.add(x, dy + y, -4 + 7 * r[2] * (r[3] > .3 ? .4 : 1), (.05 + .09 * r[3]) * env(t, 21.02, 21.2, 21.85, 21.97)); }
    if (sp > 0) { const q = t - Q.splash[0]; for (let i = 0; i < 90; i++) { const r = RN[i + 200], a = r[0] * TAU, v = 1.6 + 3.2 * r[1], vy = 3.0 + 3.6 * r[2], y = .2 + vy * q - 5.6 * q * q; if (y > 0) drops4.add(Math.cos(a) * (.45 + v * q), y, Math.sin(a) * (.45 + v * q), (.03 + .08 * r[3] * r[3]) * prog(q, 0, .12)); } }
    drops4.commit(cam4); mead.group.visible = cy < 40; mead.update(t, sp * 1.25, .8 * Math.exp(-Math.max(0, t - 21.97) * 5) * (t > 21.95 ? 1 : 0)); sky4.U.bow.value = eio(prog(t, 21.7, 22.15)); p4.forEach(m => m.quaternion.copy(cam4.quaternion)); return [s4, cam4];
  }

  // ===== HUD =====
  const tag = (s, size, color, x, y) => { const g = label(s, size, color, x, y), w = g.userData.width / 2 + size * .62, h = size * .86, sh = new THREE.Shape(); sh.absarc(w - h, 0, h, -PI / 2, PI / 2, false); sh.absarc(h - w, 0, h, PI / 2, PI * 1.5, false); const m = new THREE.Mesh(new THREE.ShapeGeometry(sh, 24), new THREE.MeshBasicMaterial({ color: new THREE.Color(.004, .02, .09), transparent: true, opacity: .80, depthWrite: false })); m.position.z = -size * .4; m.renderOrder = -1; g.add(m); return g; };
  const scale0 = tag('NOT TO SCALE', 40, C.cream, 540, 1372), scale1 = tag('NOT TO SCALE', 40, C.cream, 540, 1372), about = label('ABOUT', 62, C.cream, 540, 300), num = makeNumber({ size: 150, slots: 3, unit: 'TONS', unitSize: .62 }), mag = tag('MAGNIFIED', 40, C.cream, 540, 1385), t1 = label('ABOUT', 34, C.cream, 0, 0), dl = tag('0.02 MM', 46, C.year, 0, 0), hl = tag('0.07 MM', 46, C.gold, 0, 0), air1 = tag('NOT TO SCALE', 40, C.cream, 540, 1385), km1 = tag('1 KM', 66, C.gold, 540, 1250), km2 = tag('1 KM', 66, C.gold, 930, 800); put(num.group, 540, 425);
  hud.remove(t1); const lb = [0, 1].map(() => { const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(.004, .03, .12) })); m.visible = false; hud.add(m); return m; }), ln = Array.from({ length: 6 }, () => { const l = makeLine(C.gold, 9, 1.3); hud.add(l); return l; }), v = new THREE.Vector3();
  const at = (o, x, y, k) => { o.position.set((x - W / 2) * .985, (H / 2 - y) * .985, 40); sc(o, k); };
  function measure(t) { // glowing rulers pinned to the cloud's edges
    const on = t > 4.4 && t < 7.5; ln.forEach(l => { l.visible = false; }); sc(km1, 0); sc(km2, 0); lb.forEach(l => { l.visible = false; }); if (!on) return; const px = (x, y) => project(v.set(x, y, -2), cam2), o = 1 - eio(prog(t, 7.1, 7.42)), a = cue(t, 'wide') , b = cue(t, 'tall');
    const L = px(-4.95, CY - 4.45), Rr = px(4.95, CY - 4.45), B = px(5.45, CY - 3.85), T = px(5.45, CY + 5.3), yb = L[1] + 14; const seg = (l, x0, y0, x1, y1, k) => l.userData.set(x0, y0, x1, y1, k * (o > .02 ? 1 : 0)); ln.forEach((l, i) => { l.scale.y = 9 * o; });
    seg(ln[0], L[0], yb, Rr[0], yb, a); seg(ln[1], L[0], yb - 26, L[0], yb + 26, prog(t, 4.4, 4.55)); seg(ln[2], Rr[0], yb - 26, Rr[0], yb + 26, prog(t, 5.3, 5.45)); seg(ln[3], B[0], B[1], B[0], T[1], b); seg(ln[4], B[0] - 26, B[1], B[0] + 26, B[1], prog(t, 5.95, 6.1)); seg(ln[5], T[0] - 26, T[1], T[0] + 26, T[1], prog(t, 6.7, 6.85)); ln.forEach(l => { l.scale.y = 11 * Math.max(o, .01); }); [[0, 0], [3, 1]].forEach(([i, j]) => { const l = ln[i], b = lb[j]; b.visible = l.visible; b.position.copy(l.position); b.position.z = -12; b.rotation.copy(l.rotation); b.scale.set(l.scale.x + 12, 24 * Math.max(o, .01), 1); });
    at(km1, (L[0] + Rr[0]) / 2, yb + 68, pop(t, 4.75, 7.42)); at(km2, Math.min(B[0], 965), (B[1] + T[1]) / 2, pop(t, 6.3, 7.42)); }
  draw = t => {
    const E = DUR, ir = c => { const k = prog(t, c - .22, c + .22); return k > 0 && k < 1 ? { r: 1500 * k * k * (1.6 - .6 * k) + 1 } : null; }; let w, iris = null;
    if (t < 3.55) w = () => seesaw(t); else if (t < 12.45) w = () => country(t); else if (t < 15.28) w = () => inside(t);
    else if (t < 15.72) { w = () => country(t); iris = { ...ir(15.5), world: () => inside(t), x: 190, y: 730 }; if (!ir(15.5)) iris = null; }
    else if (t < 18.98) w = () => country(t); else if (t < 19.42) { w = () => shower(t); iris = { ...ir(19.2), world: () => country(t), x: 540, y: 900 }; }
    else if (t < 22.62) w = () => shower(t); else w = () => seesaw(t - E);
    if (iris && !(iris.r > 0)) iris = null;
    cam2.updateMatrixWorld();
    if (t > 3.55 && t < 7.6) { const W0 = country(t); w = () => W0; } measure(t);
    if (t >= 13 && t < 15.75) inside(t); const D1 = project(v.set(-1.35, .92, 0), cam3), H1 = project(v.set(.7, -.62, 0), cam3);
    sc(scale0, Math.max(t < 2.3 ? pop(t, -1, 2.3) : 0, pop(t, 23.0, 99))); sc(scale1, pop(t, 8.2, 10.4)); sc(about, pop(t, 8.2, 10.45)); num.set(500 * eout(cue(t, 'count', a => a))); const land1 = env(t, 9.7, 9.78, 9.8, 10.05); sc(num.group, pop(t, 8.3, 10.45) * (1 + .12 * land1));
    sc(mag, pop(t, 12.75, 15.4)); at(dl, D1[0] + 270, D1[1], pop(t, 14.05, 15.3)); at(hl, H1[0], H1[1], pop(t, 14.2, 15.3)); sc(air1, pop(t, 15.8, 18.95));
    const low = Math.max(t < 2.3 ? 1 - prog(t, 2.1, 2.3) : 0, env(t, 23, 23.2, 90, 91), env(t, 8.1, 8.3, 10.2, 10.4), env(t, 12.75, 12.9, 15.2, 15.4), env(t, 15.8, 16, 18.8, 18.95));
    f.draw(w, t, { sh: [.30, .28 * env(t, 8.1, 8.4, 10.2, 10.45), .34 * low], iris, bloom: .10 });
  };
  draw(0);
}
window.ready = init();
window.render = t => draw(t);
