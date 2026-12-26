// "It punches so fast, the water boils" - 3D choreography. window.render(t) draws the frame at t seconds.
import { THREE, TL, C, PI, TAU, clamp, lerp, prog, eio, esin, eout, eback, env, cue, rng, hx, hy, W, H } from './core.js';
import { makeFrame, makeLine, makeNumber, pop, project, sc } from './frame.js';
import { makeSea, V3, smooth } from './sea.js';
import { makeShrimp } from './shrimp.js';
import { makeCrab, makeSnail, makeHand, makeStars } from './critters.js';
import { makeBubbles, makeLines, makeRing, makeGlint, makePane, makeRoom } from './fx.js';
// wipe: a rising curtain of bubbles in bright water
const WIPE = `float foam(float x, float o){ return .055 * abs(sin(x * 13. + o)) + .040 * abs(sin(x * 23. - o * 2.)) + .02 * sin(x * 5. + o); }
void main(){ vec2 q = vec2(u.x, u.y * 1.7778); float k = t - .4, up = (k + .20) / .165 * 1.38 - .22 + foam(u.x, k * 9.), lo = (k - .025) / .165 * 1.38 - .22 - foam(u.x, 2. - k * 9.);
  float cov = smoothstep(up + .002, up - .002, u.y) * smoothstep(lo - .002, lo + .002, u.y), e = min(abs(u.y - up), abs(u.y - lo)); vec3 c = mix(vec3(.01,.30,.55), vec3(.05,.62,.80), u.y * .5 + .6 * fbm(vec3(q * 3. - vec2(0., k * 5.), k))); c += vec3(.8,1.,1.) * (exp(-e * 90.) + .35 * exp(-e * 18.));
  for (int i = 0; i < 3; i++) { float f = float(i), s = 9. - f * 2.4; vec2 p = q * s + vec2(f * 3.7, -k * (12. + f * 4.)), id = floor(p), g = fract(p) - .5; float h = h31(vec3(id, f)), R = .10 + .22 * h; g += (vec2(fract(h * 13.7), fract(h * 7.3)) - .5) * (.96 - 2. * R); float d = length(g); c += vec3(.5,.75,.8) * (smoothstep(R, R - .02, d) * smoothstep(R - .10, R, d) + .8 * smoothstep(.05, .02, length(g - vec2(-.35, .4) * R))); }
  gl_FragColor = vec4(c, cov); }`;
const S = TL.scenes, Q = TL.cues, D = TL.duration, camera = f => new THREE.PerspectiveCamera(f, 9 / 16, 0.05, 400);
let draw;
async function init() {
  const f = await makeFrame({ wipe: WIPE }), { envMap, hud } = f, sea = makeSea({ envMap }), X = sea.scene, b = sea.seat;
  const star = makeShrimp({ envMap }), crab = makeCrab({ envMap }), snail = makeSnail({ envMap }), hand = makeHand(envMap), stars = makeStars(5), B = makeBubbles(420), LN = makeLines(90), rings = [makeRing(), makeRing()], glint = makeGlint(), pane = makePane(), room = makeRoom(envMap);
  const cast = [star.group, crab.group, snail.group, hand, stars.mesh, ...rings.map(r => r.mesh), glint.mesh]; X.add(...cast, B.mesh, LN.mesh);
  const ripples = []; const hide = () => { cast.forEach(o => { o.visible = false; }); B.begin(); LN.begin(); ripples.length = 0; };
  const put = (g, x, y, z, ry = 0, s = 1) => { g.visible = true; g.position.set(x, y, z); g.rotation.set(0, ry, 0); g.scale.setScalar(s); return g; };
  const done = cam => { B.commit(cam); LN.commit(); return [X, cam]; };
  // free bubbles drifting up all the time
  const r0 = rng(77), BB = Array.from({ length: 46 }, () => [r0(), r0(), r0(), r0()]);
  const drift = (t, cy, z0 = -5, z1 = 1, k = 1) => BB.forEach(([p, q, c, d], i) => { const h = 9, y = ((q * h + t * (.5 + .7 * d)) % h) - h / 2 + cy, s = p < .5 ? -1 : 1; B.add(b.x + s * lerp(.9, 3.6, Math.abs(p * 2 - 1)) + .1 * Math.sin(t * 2 + i), y, b.z + lerp(z0, z1, c), (.016 + .05 * d * d) * k, 0, .8); });
  // cavitation: a cloud of bubbles thrown out from c. age in seconds, R spread, n how many, back: bias against the punch direction
  const seeds = Array.from({ length: 150 }, (_, i) => { const r = rng(900 + i), y = 1 - 2 * (i + .5) / 150, q = Math.sqrt(1 - y * y), a = i * 2.39996; return { d: V3(q * Math.cos(a), y, q * Math.sin(a)), s: .25 + Math.pow(r(), 2.2), v: .35 + .75 * r(), p: r() * TAU, l: r() }; });
  function burst(c, age, { R = .5, n = 90, size = .05, life = 2, rate = 7, glow = .6, dir = null, back = .35, up = .25, r0 = .12, o = 0 } = {}) {
    if (age <= 0 || age > life * 1.3) return; const e = 1 - Math.exp(-age * rate); for (let i = 0; i < n; i++) { const s = seeds[(i + o) % 150], L = life * (.65 + .6 * s.l), k = clamp(age / L); if (k >= 1) continue; const p = s.d.clone(); if (dir) p.addScaledVector(dir, -back).normalize(); const q = r0 + R * s.v * e; B.add(c.x + p.x * q + .03 * Math.sin(age * 6 + s.p), c.y + p.y * q + up * age * (.5 + s.l), c.z + p.z * q, size * s.s * (1 - Math.pow(k, 3)) * eout(clamp(age * 9)), glow * (1 - k), 1 - k * k); } }
  const rays = (c, k, R, i, n = 26, col = [.6, 1.3, 1.5]) => { if (k <= 0 || k >= 1) return; for (let j = 0; j < n; j++) { const s = seeds[j * 5 % 150], d = s.d, a = R * (.25 + 1.0 * eout(k)) * (.7 + .6 * s.l), z = R * (.18 + 1.1 * eout(clamp(k * 1.35 - .25))) * (.7 + .6 * s.l); LN.add(c.clone().addScaledVector(d, Math.min(z, a * .98)), c.clone().addScaledVector(d, a), .010 * R * 2, col, i * (1 - k)); } };
  const px = (v, cam) => { cam.updateMatrixWorld(); cam.updateProjectionMatrix(); return project(v.clone(), cam); }, pxR = (v, R, cam) => { const d = v.clone().applyMatrix4(cam.matrixWorldInverse).z; return R / -d * H / 2 / Math.tan(cam.fov * PI / 360); };
  const shock = (i, c, R, a, cam, amp = 26) => { rings[i].set(c, R / .88, a); if (a > .003) { const p = px(c, cam); ripples.push([p[0], p[1], pxR(c, R, cam), amp * Math.min(1, a * 1.4)]); } };
  // light trailing behind a moving club
  const trail = (c, d, len, i, w = .15) => { if (i <= .01) return; for (let j = 0; j < 16; j++) { const s = seeds[j * 7 % 150], o = s.d.clone().addScaledVector(d, -s.d.dot(d)).multiplyScalar(w), e = c.clone().add(o).addScaledVector(d, -.05), a = e.clone().addScaledVector(d, -len * (.45 + .9 * s.l)); LN.add(a, e, .012 + .016 * s.l, [[.4, 1.2, 1.5], [1.3, 1.1, .8], [.7, 1.2, 1.4]][j % 3], i); } };

  const cH = camera(46), cB = camera(38), cS = camera(36), cN = camera(34), cM = camera(30), cX = camera(38), cE = camera(42);
  // ---------- 0: the punch towards us. T runs from -2.9 (follow ending) to 3.5 ----------
  const LUNGE = .32, UP = -.11, fistOut = (T, a, z) => { const k = prog(T, a, z); return k * k * (3 - 2 * k); };
  function front(t, T, { tank = false } = {}) {
    hide(); const q = Math.sin(TAU * t / D * 3), dz = tank ? 0 : .10 * esin(prog(T, 0, 1.2)) * (1 - esin(prog(T, 1.2, 1.5))); const az = .10 * q + .17 * esin(prog(T, 1.7, 3.6)) + .36 * esin(1 - prog(T, -2.7, -.75)), dc = 2.62 + dz + .35 * esin(prog(T, 1.7, 3.4)) - .10 * esin(1 - prog(T, -2.7, -.75)); cH.position.set(b.x + Math.sin(az) * dc, b.y + .92 + .03 * Math.sin(TAU * t / D * 5), b.z + Math.cos(az) * dc); cH.lookAt(b.x + .03 * q, b.y + .95, b.z);
    sea.update(T, { k: .55, showReef: true, f: V3(b.x, b.y + .5, b.z), swimT: 4 * Math.sin(TAU * t / D) }); const J = env(T, -2.05, -1.93, -1.85, -1.6) + env(T, -1.42, -1.30, -1.22, -.97) * 0, J2 = env(T, -1.55, -1.43, -1.35, -1.1);
    const kR = T < .5 ? lerp(-1, 1, fistOut(T, -.26, -.12)) - 2.0 * eio(prog(T, ...Q.back1)) : -1 + .8 * esin(prog(T, 1.6, 2.6)), kL = T < 0 ? 0 : lerp(lerp(0, -1, eio(prog(T, .55, .95))), 1, fistOut(T, ...Q.hit2)), rest = 1 - prog(T, -.62, -.36), k0 = T < -.3 ? lerp(-1, 0, rest) : kR;
    const imp = env(T, -.12, -.09, -.05, .25) + env(T, 1.42, 1.46, 1.5, 1.9);
    star.set({ t: T, tilt: .12 * J, roll: .10 * Math.sin(T * 3.1) * env(T, -2.8, -2.4, -1, -.5), rear: .30 + .05 * esin(clamp(-kL)) - .06 * imp, bend: 1.45, arch: -.55, droop: .9, fan: 1.1 + .15 * Math.sin(t * 3), R: { k: k0 + .5 * J2, up: k0 > 0 ? UP * k0 : -.06 * esin(clamp(kL)), side: .02 }, L: { k: kL + .5 * J, up: kL > 0 ? UP * kL : -.06 * esin(clamp(k0)), side: -.02 }, eyes: T < -.6 ? 1.2 : lerp(1.2, .7, prog(T, -.6, 0)) + .4 * prog(T, 2.2, 3.2), look: 0, H: .56 }); put(star.group, b.x, b.y, b.z - .62 + LUNGE * Math.max(clamp(k0), clamp(kL)), -PI / 2);
    drift(T, b.y + 1.2, -4, .2);
    const hits = [[1, -.12, T], [0, 1.42, T]]; hits.forEach(([i, t0, x], j) => { const age = x - t0; if (age <= -.12) return; const c = star.club(i, .02), d = star.dir(i); if (age <= 0) { trail(c, d, .9, .8 * (1 + age / .12)); return; } const hold = 1 - eio(prog(age, j ? 1.5 : .55, j ? 2.0 : .8)); if (j === 0 && T > .42) c.copy(P1); burst(c, age * .8 + .05, { R: j ? .66 : .62, n: 100, size: .062, life: 2.0, dir: d, back: .55, r0: .20, glow: .9, o: j * 40 }); const kk = age / 1.0; if (kk < 1) { shock(j, c, .20 + .75 * eout(kk), .95 * Math.pow(1 - kk, 1.4), cH, 30); rays(c, clamp(age / .8), .55, .9); } });
    // "the water boils": bubbles pour up from around the club
    const bo = smooth(2.0, 3.0, T); if (bo > 0) for (let i = 0; i < 150; i++) { const s = seeds[i], ph = (T * (.65 + .5 * s.l) + s.p) % 1, a = s.p * 5, w = .25 + 1.0 * s.v * ph; if (s.l > bo * 1.15) continue; B.add(b.x + Math.cos(a) * w * .8, b.y - .10 + 2.0 * ph, b.z + .75 + Math.sin(a) * w * .55, .060 * s.s * Math.sin(PI * clamp(ph * 1.05)) * (.5 + ph), .5, .95); }
    return done(cH);
  }
  const P1 = V3(); star.set({ t: 0, rear: .24, bend: 1.45, arch: -.55, H: .56, R: { k: 1, up: UP, side: .02 } }); put(star.group, b.x, b.y, b.z - .62 + LUNGE, -PI / 2); P1.copy(star.club(1, .02));
  // ---------- 1a: beauty shot, turning ----------
  function beauty(t) {
    hide(); const k = prog(t, 3.35, 5.95), a = lerp(.62, -.30, esin(k)), d = lerp(3.55, 4.25, k); cB.position.set(b.x + Math.sin(a) * d, b.y + lerp(.72, 1.25, k), b.z + Math.cos(a) * d); cB.lookAt(b.x + .10, b.y + .72, b.z);
    sea.update(t, { k: .8, showReef: true, f: V3(b.x, b.y + .4, b.z), swimT: t - 4.5 }); star.set({ t: t * 1.1, rear: .30, bend: .9 + .25 * Math.sin(t * 1.4), arch: -.35, droop: .45, walk: .8, eyes: 1.25, L: { k: -.2 + .25 * Math.sin(t * 3) }, R: { k: .1 + .25 * Math.sin(t * 3 + 2) }, H: .54, fan: 1.15 }); put(star.group, b.x - .35, b.y, b.z - .35, -.75); drift(t, b.y + 1); return done(cB);
  }
  // ---------- 1b: in an open hand ----------
  const hq = new THREE.Quaternion(), hq2 = new THREE.Quaternion(), HX = V3(1, 0, 0), UPV = V3(0, 1, 0);
  function inHand(t) {
    hide(); const k = prog(t, 5.5, 7.3), y = .10 - .16 * Math.pow(1 - eout(prog(t, 5.5, 6.2)), 2) + .03 * Math.sin(t * 2.2), rx = -.42 + .10 * Math.sin(t * 1.5); cN.position.set(.25 * Math.sin(t * .9 - 5.6), 0, 7.9 - .5 * k); cN.lookAt(0, 0, 0); sea.update(t, { k: 0 });
    hand.visible = true; hand.position.set(.16, y - .42, -.25); hand.rotation.set(rx, .06 * Math.sin(t * 1.2), 0); star.set({ t, rear: .12, bend: .18 * Math.sin(t * 1.7), wave: 1.3, eyes: 1.2, droop: .3, L: { k: .1 + .2 * Math.sin(t * 4) }, R: { k: .1 + .2 * Math.sin(t * 4 + 2) }, H: .40 }); put(star.group, .10, y - .42, .12, 0, .80); hq.setFromAxisAngle(HX, PI / 2 + rx); hq2.setFromAxisAngle(UPV, 1.32 + .04 * Math.sin(t * 1.3)); star.group.quaternion.copy(hq).multiply(hq2); star.group.updateMatrixWorld(true);
    BB.forEach(([p, q, c, d], i) => { const Y = ((q * 7 + t * (.5 + .7 * d)) % 7) - 3.5; B.add((p < .5 ? -1 : 1) * (1.1 + 1.2 * c) + .1 * Math.sin(t * 2 + i), Y, -2 + 1.5 * d, .02 + .05 * d * d); }); return done(cN);
  }
  const ends = () => [star.group.localToWorld(V3(1.20, .3, 0)), star.group.localToWorld(V3(-2.55, .3, 0))];
  // ---------- 2: cock, launch, 80 km/h ----------
  function speed(t) {
    hide(); const ck = eio(prog(t, 7.1, 7.5)), L1 = fistOut(t, ...Q.launch), bk = eio(prog(t, 8.55, 8.95)), L2 = fistOut(t, ...Q.strike2), sw = eio(prog(t, 8.7, 9.4)), a = lerp(.10 + .16 * prog(t, 7, 8.7), 1.02, sw), sh = .012 * Math.sin(t * 90) * env(t, 7.35, 7.5, 7.58, 7.62), tx = lerp(.62 + .26 * L1 * (1 - bk), 1.10, sw), d = lerp(5.1 - .25 * prog(t, 7, 8.7), 3.7, sw);
    const gx = b.x - .55; cS.position.set(gx + tx + Math.sin(a) * d, b.y + lerp(.92, .80, sw), b.z + Math.cos(a) * d); cS.lookAt(gx + tx, b.y + lerp(.76, .92, sw), b.z);
    sea.update(t, { k: .75, showReef: true, f: V3(b.x, b.y + .5, b.z), swimT: t - 8.5 }); const k = lerp(lerp(lerp(0, -1, ck), 1, L1), -1, bk); star.set({ t, rear: .24 + .10 * ck * (1 - L1) - .04 * L1, bend: .5, arch: -.3, droop: .7, eyes: .6, R: { k: lerp(k, 0, eio(prog(t, 9.0, 9.4))) + sh, up: .12 * clamp(k) }, L: { k: lerp(-.8 * eio(prog(t, 8.9, 9.3)), 1, L2), up: .14 * L2 }, H: .54 }); put(star.group, gx, b.y, b.z, 0);
    drift(t, b.y + 1); const c = star.club(1, .02), dr = star.dir(1), v1 = env(t, 7.62, 7.72, 7.9, 8.5); trail(c, dr, 1.1 * L1, 1.0 * v1, .14); if (t < 8.75) burst(c.clone().addScaledVector(dr, -.12), (t - 7.76) * .55, { R: .42, n: 80, size: .050, life: .75, dir: dr, back: 1.1, glow: .8, up: .1 }); const kk = (t - 7.86) / .9; if (kk > 0 && kk < 1) { shock(0, c, .16 + .55 * eout(kk), .8 * Math.pow(1 - kk, 1.4), cS, 22); }
    const c2 = star.club(0, .02), d2 = star.dir(0); trail(c2, d2, 1.0, env(t, 9.44, 9.5, 9.6, 9.95), .14); burst(c2, (t - 9.53) * .8, { R: .5, n: 90, size: .055, life: 1.2, dir: d2, back: .3, glow: .9, o: 30 }); const k2 = (t - 9.55) / .7; if (k2 > 0 && k2 < 1) { shock(1, c2, .16 + .7 * eout(k2), .9 * Math.pow(1 - k2, 1.4), cS, 0); rays(c2, k2, .5, .8); }
    return done(cS);
  }
  // ---------- 3: extreme slow motion at the shell ----------
  const O = V3(0, 0, 0), ms = V3(1.52, .56, .02); let C0 = V3();
  function macro(t) {
    hide(); sea.update(t, { k: .15 }); const hitA = fistOut(t, 10.14, 10.42), rb = .16 * eout(prog(t, 10.5, 12.2)) + .10 * esin(prog(t, 13.3, 15.6)), j2 = env(t, 14.43, 14.47, 14.5, 15.0), j1 = env(t, 10.42, 10.46, 10.5, 10.95), k = lerp(.35, 1, hitA) - rb * .55; star.set({ t: 3 + t * .12, wave: .4, rear: .16, droop: 1.3, R: { k, up: .10 }, L: { k: -1 }, bend: 1.2, eyes: .3, bare: true, H: .54 }); put(star.group, 0, 0, 0, 0);
    const c = star.club(1, 0), g = V3().copy(CT).add(V3(.13, .0, 0)), z = lerp(3.0, 2.72, prog(t, 10.2, 15.7)); cM.position.set(CT.x + .12 + .30 * Math.sin((t - 13) * .22) * 2, CT.y + .20, CT.z + z); cM.lookAt(CT.x + .10, CT.y + .015, CT.z);
    // the shell takes both blows
    const sx = .035 * j1 * Math.cos((t - 10.42) * 16) + .045 * j2 * Math.cos((t - 14.45) * 18) + .02 * prog(t, 10.42, 10.6); put(snail.group, CT.x + .425 + sx, CT.y + .03, CT.z - .04, 0, .43); snail.group.rotation.set(.45, .35 + .08 * j1, -.75 - .10 * j2 + .03 * Math.sin(t)); snail.set(0);
    // bubbles swell in the gap, then fall in on themselves
    const sw = eout(prog(t, ...Q.swell)), co = Math.pow(prog(t, ...Q.collapse), 2.2), al = 1 - smooth(.93, 1, co); for (let i = 0; i < 64; i++) { const s = seeds[i], bt = clamp(sw * 1.35 - .35 * s.l), rr = (.09 + .22 * s.v) * (.35 + .65 * bt) * (1 - .93 * co); const p = V3(s.d.x * .75 - .10, s.d.y * 1.05 - .08, s.d.z * .75 + .30).multiplyScalar(rr); B.add(g.x - .02 + p.x + .006 * Math.sin(t * 2.2 + s.p), g.y + p.y + .008 * Math.sin(t * 1.7 + s.p * 3), g.z + p.z, .070 * s.s * bt * (1 - .80 * co) * (1 + .06 * Math.sin(t * 5 + s.p)), .35 + 1.2 * co, al); }
    const fa = smooth(0, 1, prog(t, 13.10, 13.24)) * Math.pow(1 - prog(t, 13.3, 14.25), 1.6); glint.set(g.clone().add(V3(0, 0, .3)), .62 + .12 * prog(t, 13.1, 13.4), fa * .9);
    const a1 = prog(t, 10.42, 11.2); if (a1 > 0 && a1 < 1) shock(0, g, .06 + .42 * eout(a1), .9 * Math.pow(1 - a1, 1.3), cM, 24); const a2 = prog(t, 13.25, 15.2); if (a2 > 0 && a2 < 1) shock(1, g, .02 + .62 * Math.pow(a2, .8), .95 * (1 - Math.pow(a2, 2.2)), cM, 34); rays(g, prog(t, 14.43, 15.1), .30, 1.0, 22, [1.1, 1.0, 1.6]);
    for (let i = 0; i < 26; i++) { const s = seeds[i * 3 + 1], q = ((t * .10 + s.l) % 1); B.add(CT.x - .5 + 1.1 * s.v + .1, CT.y - 1 + 2 * q, CT.z - .5 - .6 * s.l, .010 + .020 * s.s, 0, .6); } return done(cM);
  }
  star.set({ t: 3, wave: .4, rear: .16, R: { k: 1, up: .10 }, L: { k: -1 }, bend: 1.2, H: .54 }); put(star.group, 0, 0, 0, 0); const CT = star.club(1, 0).clone();
  // ---------- 4: a miss, and still a hit ----------
  function miss(t) {
    hide(); const q = t - 15.7, z = eio(prog(t, 17.9, 18.8)); cX.position.set(b.x + .35 * Math.sin(q * .5) + .2 * z, b.y + .95, b.z + lerp(4.8, 4.1, z)); cX.lookAt(b.x + .02 + .16 * z, b.y + lerp(.62, .74, z), b.z);
    sea.update(t, { k: .8, showReef: true, f: V3(b.x, b.y + .4, b.z), swimT: t - 17.5 }); const cx = b.x + .40, cz = b.z + .62, ck = eio(prog(t, 15.95, 16.4)), L = fistOut(t, ...Q.miss), bk = eio(prog(t, 18.1, 18.8)), k = lerp(lerp(lerp(0, -1, ck), 1, L), 0, bk);
    star.set({ t, rear: .28 + .06 * ck * (1 - L), bend: -1.0, arch: -.4, droop: 1, walk: .3, R: { k: -.2 }, L: { k, up: .02 * clamp(k), side: -.10 * clamp(k) }, eyes: .7, look: -.15, H: .55 }); put(star.group, b.x - .66, b.y, b.z - .42, -.62);
    const st = eio(prog(t, ...Q.stun)), jolt = env(t, 17.60, 17.68, 17.7, 18.3); put(crab.group, cx + .10 * jolt, b.y + .01, cz + .04 * jolt, -.15 + .25 * jolt, .66); crab.set({ t, stun: st, up: .75 * (1 - st) + .1 * Math.sin(t * 5), walk: (1 - st) * .7, look: [-.22, .16] }); stars.set(t, cx + .05, b.y + .52 + .02 * Math.sin(t * 5), cz, .30, .85 * eback(prog(t, 17.8, 18.15)));
    drift(t, b.y + 1); const c = star.club(0, .02), d = star.dir(0); trail(c, d, 1.0, env(t, 16.62, 16.7, 16.8, 17.2), .13); burst(c, (t - 16.76) * .7, { R: .30, n: 64, size: .042, life: .9, dir: d, back: .4, glow: .8 });
    for (const [i, o] of [[0, 0], [1, .30]]) { const a = prog(t, 16.8 + o, 18.35 + o); if (a > 0 && a < 1) shock(i, c, .10 + 1.5 * Math.pow(a, .85), .95 * Math.pow(1 - a, .9) * (i ? .6 : 1), cX, i ? 20 : 34); } return done(cX);
  }
  // ---------- 5a: dinner. The star faces left now; first a snail shell, then a crab that walks right in ----------
  const DY = PI + .80, dpose = o => ({ rear: .22, bend: 1.0, arch: -.4, droop: 1, H: .55, ...o });
  function dinner(t) {
    hide(); const q = t - 19.5; cE.position.set(b.x - .55 - .22 * Math.sin(q * .9), b.y + .86, b.z + 4.15 - .16 * q); cE.lookAt(b.x - .30, b.y + .58, b.z);
    sea.update(t, { k: .8, showReef: true, f: V3(b.x, b.y + .4, b.z), swimT: t - 21 }); const h1 = fistOut(t, 20.32, 20.42), h2 = fistOut(t, 21.12, 21.22), kL = lerp(lerp(-1, 1, h1), -.4, eio(prog(t, 20.62, 20.92))), kR = lerp(-1, 1, h2) - 1.3 * eio(prog(t, 21.5, 21.85));
    star.set(dpose({ t, L: { k: kL, up: -.16 * clamp(kL) }, R: { k: kR, up: -.16 * clamp(kR) }, tilt: -.15, eyes: .8, walk: .3 })); put(star.group, b.x + .62, b.y, b.z - .45, DY);
    const A = P2[0], G = P2[1]; put(snail.group, A.x - .30, b.y + .36, A.z + .12, 0, .50); snail.group.rotation.set(.45, .35 + .05 * Math.sin(t * 3), -.75); snail.set(Math.max(0, t - 20.42) * .95, V3(-.45, .15, .35)); snail.group.visible = t < 21.7;
    const fl = Math.max(0, t - 21.22), e = (1 - Math.exp(-fl * 2.4)) / 2.4, wk = eout(prog(t, 20.62, 21.10)); put(crab.group, lerp(-1.75, G.x - .36, wk) - 1.2 * e, b.y + .02 + 2.0 * e - .8 * fl * fl, G.z + .22 + .9 * e, .45 + 3 * e, .60); crab.group.rotation.z = 8 * e; crab.set({ t, up: .8, walk: 1, look: [.24, .16], stun: fl > .05 ? 1 : 0, tuck: smooth(0, .2, fl) }); crab.group.visible = t > 20.6;
    drift(t, b.y + 1); [[0, 20.40], [1, 21.20]].forEach(([i, t0]) => { const x = t - t0; if (x < -.1 || x > 1.2) return; const c = P2[i].clone(); if (x < 0) { trail(star.club(i, .02), star.dir(i), .9, .9, .13); return; } burst(c, x * .9 + .02, { R: .50, n: 80, size: .050, life: 1.1, glow: .8, o: i * 50 }); if (x < .7) { shock(i, c, .15 + .75 * eout(x / .7), .9 * Math.pow(1 - x / .7, 1.4), cE, 28); rays(c, x / .7, .55, .9, 24, i ? [1.4, 1.0, .5] : [.8, 1.3, 1.4]); } }); return done(cE);
  }
  const P2 = [0, 1].map(i => { star.set(dpose({ t: 20, [i ? 'R' : 'L']: { k: 1, up: -.16 } })); put(star.group, b.x + .62, b.y, b.z - .45, DY); return star.club(i, .02).clone(); });
  // ---------- 5b: the tank. The camera stands outside, against the pane ----------
  function tank(t) {
    const z = eio(prog(t, 22.32, 22.84)), k = lerp(lerp(0, -1, eio(prog(t, 22.35, 22.7))), 1, fistOut(t, ...Q.tank)), jl = env(t, 22.88, 22.91, 22.94, 23.3); hide(); cH.position.set(b.x + .10 * Math.sin(t * 1.3) + .012 * jl * Math.sin(t * 80), b.y + .88 + .012 * jl * Math.cos(t * 70), b.z + lerp(5.0, 2.62, z)); cH.lookAt(b.x, b.y + lerp(.78, .95, z), b.z);
    sea.update(t, { k: .8, showReef: true, f: V3(b.x, b.y + .5, b.z), swimT: t - 23 }); star.set({ t, rear: .30 - .05 * jl, bend: 1.45, arch: -.55, droop: .9, L: { k: k - .5 * eio(prog(t, 23.3, 23.7)) + .5 * fistOut(t, 23.9, 24.0), up: UP * clamp(k), side: -.02 }, R: { k: -.2 }, eyes: .8, H: .56 }); put(star.group, b.x, b.y, b.z - .62 + LUNGE * clamp(k), -PI / 2);
    drift(t, b.y + 1.2, -4, .2); const c = star.club(0, .10); if (t > 22.8 && t < 22.9) trail(c, star.dir(0), .9, .8); burst(CK, (t - 22.88) * .8, { R: .55, n: 70, size: .045, life: 1.0, glow: .7 }); const a = (t - 22.88) / .7; if (a > 0 && a < 1) shock(0, CK, .15 + .8 * eout(a), .8 * Math.pow(1 - a, 1.4), cH, 22); room.set(lerp(1, 2.75, z)); return done(cH);
  }
  star.set({ t: 22.9, rear: .27, bend: 1.45, arch: -.55, H: .56, L: { k: 1, up: UP, side: -.02 } }); put(star.group, b.x, b.y, b.z - .62 + LUNGE, -PI / 2); const CK = star.club(0, .10).clone(), CP = (() => { cH.position.set(b.x, b.y + .88, b.z + 2.62); cH.lookAt(b.x, b.y + .95, b.z); return px(CK, cH); })();

  // ---------- iris: only a growing circle of the new world shows; foam: a ragged, frothing rim for the bursting tank ----------
  const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), iu = { uC: { value: new THREE.Vector2() }, uR: { value: 0 }, uF: { value: 0 }, uT: { value: 0 }, uCol: { value: V3() } }, VS = 'varying vec2 q; void main(){ q = position.xy * vec2(540., 960.); gl_Position = vec4(position.xy, Z, 1.); }', HEAD = 'uniform vec2 uC; uniform float uR, uF, uT; uniform vec3 uCol; varying vec2 q; float rad(){ vec2 d = q - uC; float a = atan(d.y, d.x); return length(d) - uF * (60. * sin(a * 5. + uT * 9.) + 42. * sin(a * 11. - uT * 13.) + 26. * abs(sin(a * 19. + uT * 7.))); }', mask = new THREE.Scene(), ring = new THREE.Scene();
  mask.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: iu, colorWrite: false, depthFunc: THREE.AlwaysDepth, vertexShader: VS.replace('Z', '-1.'), fragmentShader: HEAD + 'void main(){ if (rad() < uR) discard; gl_FragColor = vec4(0.); }' })));
  ring.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: iu, vertexShader: VS.replace('Z', '0.'), fragmentShader: HEAD + 'void main(){ float e = rad() - uR, d = abs(e), w = mix(13., 60., uF); gl_FragColor = vec4(uCol * (1. + uF * .35 * sin(q.x * .06) * sin(q.y * .07 + uT * 9.)), smoothstep(w, w * .7, d) * mix(1., .85, uF) + .5 * exp(-d * mix(.03, .012, uF))); }' }))); [mask, ring].forEach(s => { s.children[0].frustumCulled = false; });
  const iris = (B_, k, x, y, col, foam = 0, t = 0) => { iu.uC.value.set(hx(x), hy(y)); iu.uR.value = 1500 * k * k * (.35 + .65 * k); iu.uF.value = foam; iu.uT.value = t; iu.uCol.value.set(...col); return [[mask, flat], [B_[0], B_[1], { keep: true, pre: B_[2] }], [ring, flat]]; };
  const edge = makeLine('#ffffff', 10, .9); hud.add(edge); const bra = Array.from({ length: 3 }, () => { const l = makeLine(C.gold, 7, .9); hud.add(l); return l; });
  const num = makeNumber({ size: 200, color: C.gold, slots: 2, unit: 'KM/H', unitSize: .55 }); f.put(num.group, 540, 420); const upto = f.label('UP TO', 78, C.cream, 540, 272), uw = f.label('UNDERWATER', 84, C.aqua, 540, 570), hit1 = f.label('HIT 1', 84, C.cream, 600, 1290), hit2 = f.label('HIT 2', 84, C.hot, 880, 1290);

  draw = t => {
    let w, under = [], tags = [], sh = [.40, 0, 0]; edge.visible = false; bra.forEach(l => { l.visible = false; });
    const run = fn => { const a = fn(t); a[0].updateMatrixWorld(); a[1].updateMatrixWorld(); return a; }, T = t > 20 ? t - D : t, hk = tt => front(tt, tt > 20 ? tt - D : tt);
    const slide = (ca, fa, cb, fb, k) => { w = [X, ca, { dy: k, pre: () => run(fa) }]; under = [[X, cb, { dy: k - 1, pre: () => run(fb) }]]; const y = H * (1 - k); edge.userData.set(-20, y, W + 20, y); edge.visible = k > .005 && k < .995; };
    if (t < S.hook[1]) w = run(hk);
    else if (t < S.hand[0]) w = run(beauty);
    else if (t < S.beauty[1]) slide(cB, beauty, cN, inHand, cue(t, 'push'));
    else if (t < S.speed[0]) w = run(inHand);
    else if (t < S.hand[1]) { w = [X, cN, { pre: () => run(inHand) }]; under = iris([X, cS, () => run(speed)], prog(t, ...Q.iris1), 600, 930, [.5, 1.3, 1.5]); }
    else if (t < S.speed[1]) w = run(speed);
    else if (t < S.macro[1]) w = run(macro);
    else if (t < S.dinner[0]) w = run(miss);
    else if (t < S.miss[1]) { w = [X, cX, { pre: () => run(miss) }]; under = iris([X, cE, () => run(dinner)], prog(t, ...Q.iris2), 640, 1000, [1.6, 1.15, .35]); }
    else if (t < S.tank[0]) w = run(dinner);
    else if (t < S.dinner[1]) { slide(cE, dinner, cH, tank, cue(t, 'push2')); under.push([...room.pass, { dy: cue(t, 'push2') - 1, pre: () => { room.set(1 + 1.75 * eio(prog(t, 22.32, 22.84))); } }]); }
    else if (t < S.follow[0]) { w = run(tank); if (t < 22.85) under = [room.pass]; }
    else if (t < S.tank[1]) { w = [X, cH, { pre: () => run(tank) }]; under = iris([X, cH, () => run(hk)], prog(t, ...Q.iris3), CP[0], CP[1], [1.0, 1.7, 1.85], 1, t); }
    else w = run(hk);
    if (t > 22.88 && t < 25.2) { pane.set(CP, 2300 * eout(prog(t, 22.89, 23.7)) * .55 + 700 * prog(t, 23.1, 23.95), Math.max(0, t - Q.burst[0]), 1 - prog(t, 24.75, 25.15), prog(t, 24.42, 24.6)); under.push(pane.pass); }
    // lettering and labels
    const kn = pop(t, 7.42, 9.32 + .85, .3, .22); sc(num.group, kn); num.group.rotation.x = .18; num.set(80 * eout(prog(t, 7.5, 8.05))); sc(upto, pop(t, 7.36, 10.15, .3, .22)); sc(uw, pop(t, 9.0, 10.14, .28, .2)); if (kn > 0) sh = [.3, .42, 0];
    sc(hit1, pop(t, 10.5, 15.62, .3, .22) * (1 + .12 * env(t, 10.8, 10.9, 10.9, 11.1))); sc(hit2, pop(t, 14.45, 15.62, .3, .22));
    if (t > 6.0 && t < 7.0) { const [a, z] = ends().map(v => px(v, cN)), k = eout(prog(t, 6.02, 6.4)) * (1 - eio(prog(t, 6.75, 6.93))), L = Math.hypot(z[0] - a[0], z[1] - a[1]), nx = (z[1] - a[1]) / L, ny = -(z[0] - a[0]) / L, o = -265, A = [a[0] + nx * o, a[1] + ny * o], Z = [z[0] + nx * o, z[1] + ny * o], m = [(A[0] + Z[0]) / 2, (A[1] + Z[1]) / 2], P = [lerp(m[0], A[0], k), lerp(m[1], A[1], k)], R = [lerp(m[0], Z[0], k), lerp(m[1], Z[1], k)]; if (k > .02) { bra[0].userData.set(P[0], P[1], R[0], R[1]); [[P, 1], [R, 2]].forEach(([p, i]) => bra[i].userData.set(p[0] - nx * 26, p[1] - ny * 26, p[0] + nx * 26, p[1] + ny * 26)); } }
    tags.push(['up to about 18 cm', 250, 598, 44, pop(t, 6.1, 6.95), C.gold], ['slow motion', 540, 1392, 34, pop(t, 1.2, 3.3)], ['slow motion', 540, 1392, 34, pop(t, 7.7, 10.1)], ['slow motion, magnified', 540, 1392, 34, pop(t, 10.3, 15.6)], ['a real case from 1998', 540, 1392, 34, pop(t, 22.5, 23.95)]);
    f.draw(w, t, { sh, bloom: .14, tags, under, ripples });
  };
  draw(0);
}
window.ready = init();
window.render = t => draw(t);
