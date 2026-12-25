// "You just made history": why a shuffled deck is new. window.render(t) draws the frame at t seconds.
import { THREE, TL, C, W, H, PI, TAU, clamp, lerp, prog, eio, eout, esin, env, eback, rng, keyed, cue } from './core.js';
import { makeFrame, makeLine, pop, sc } from './frame.js';
import { makeConfetti, makeText, textWidth } from './props.js';
import { makeCards, pose, planar, blend, nearer, riffle, arch, TH, CW } from './cards.js';
import { makeBackdrop, makeTable, makeEarth, makeAtoms, makeHeroAtoms, makeBang, makeField } from './world.js';
const Q = TL.cues;
// a diagonal sheet of card-back diamonds; opens in the same direction as it closed
const WIPE = `void main(){ vec2 q = (u - .5) * vec2(.5625, 1.); float d = (q.x * .8 + q.y) * .55 + .5; q = mat2(.7071, -.7071, .7071, .7071) * q * 9.; vec2 id = floor(q), f = abs(fract(q) - .5); vec2 c = (id + .5) / 9.; c = mat2(.7071, .7071, -.7071, .7071) * c; float dc = (c.x * .8 + c.y) * .55 + .5;
  float k = t < .4 ? smoothstep(0., .34, t - .06 + .0) * 1.6 - dc * .6 : 1.6 - smoothstep(.0, .34, t - .42) * 1.6 - (1. - dc) * .6; k = clamp(k, 0., 1.); float e = max(f.x, f.y), m = smoothstep(.0, -.02, e - .505 * k);
  vec3 col = mix(vec3(.62, .02, .055), vec3(.36, .008, .035), smoothstep(-.4, .5, q.y * .06)); float ln = smoothstep(.03, .015, abs(e - .40 * k)); col = mix(col, vec3(1., .62, .16), ln * .9); float dt = f.x + f.y; col = mix(col, vec3(1., .66, .2), smoothstep(.13, .11, dt));
  gl_FragColor = vec4(col, m); }`;
const SKY = {
  table: { lo: '#04352F', hi: '#0A5A55', gc: '#FFB13B', g: [0.5, 0.56, 0.3, 0.75], k: [0.75, 0.1, 0, 0] },
  space: { lo: '#0A0A38', hi: '#1B1160', gc: '#4C6BFF', g: [0.5, 0.49, 0.36, 0.55], k: [0.25, 0, 1.1, 0.55] },
  digits: { lo: '#120A44', hi: '#2A1280', gc: '#FF5CA0', g: [0.5, 0.48, 0.42, 0.5], k: [0.5, 0.1, 0, 0.4] },
  bang: { lo: '#120628', hi: '#2A0E50', gc: '#FFB45A', g: [0.5, 0.49, 0.3, 0.9], k: [1.1, 0, 0.8, 0.9] },
};
const SHUF = (() => { const a = Array.from({ length: 52 }, (_, i) => i), r = rng(52); for (let i = 51; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; })();
const PERM = (() => { const a = Array.from({ length: 52 }, (_, i) => i), r = rng(8067); for (let i = 51; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; })();
const KH = SHUF.indexOf(25); // king of hearts tops the finished deck
const BS = 0.66; // card size inside the burst
const eu = new THREE.Euler(), WY = 7, D52 = '80658175170943878571660636856403766975289505440883277824000000000000';
const R0 = rng(99), RN = Array.from({ length: 60 }, () => [R0(), R0(), R0(), R0(), R0()]);

// ---------- formations of the 52 cards ----------
function burst(o, i, u) { // a slow golden explosion above the table; u = seconds since the first frame
  const [a, b, c, d, e] = RN[i], z = i / 51, an = i * 2.399963 + u * 0.22, r = (0.42 + 0.98 * Math.pow((i * 0.618) % 1, 0.6)) * (1 + 0.08 * u) * (1 - 0.15 * z), y = Math.sin(an) * r * 0.56;
  o.p.set(Math.cos(an) * r, 1.12 + y, -2.2 + 3.6 * z); o.q.setFromEuler(eu.set(-y * 0.7 + (b - 0.5) * 0.9 + u * (b - 0.5), Math.cos(an) * 0.5 + (c - 0.5) * 0.9 + u * (c - 0.5) + (i % 5 < 2 ? PI : 0), (d - 0.5) * 2.4 + u * (d - 0.5) * 1.6, 'YXZ')); o.b = (e - 0.5) * 1.3; return o;
}
const wheelA = (n, t) => PI / 2 - (n / 52) * TAU + 0.16 * (t - 4);
function wheel(o, n, t, r = 2.15) { const a = wheelA(n, t); o.p.set(Math.cos(a) * r, WY + Math.sin(a) * r, 0); o.q.setFromEuler(eu.set(0, 0, a - PI / 2)); qt.setFromAxisAngle(AX.set(0, 1, 0), 0.13); o.q.multiply(qt); o.b = 0; return o; }
const qt = new THREE.Quaternion(), AX = new THREE.Vector3(), A = pose(), B = pose(), O = pose(), P2 = pose();
const flatDeck = (o, l) => planar(o, 0, l * TH + TH / 2, 0, 1, 0, 0, -1, 0);
function tornado(o, i, u) { const a = i * 0.62 + u * 6, r = 0.75 + 0.3 * Math.sin(i); o.p.set(Math.cos(a) * r, 0.3 + (51 - i) * 0.035 + u * 6.8, Math.sin(a) * r); o.q.setFromEuler(eu.set(-0.3, PI / 2 - i * 0.62 - u * 1.5, 0.5)); o.b = 0.5; return o; }
// one full table shuffle: packets -> riffle -> bridge -> squared deck. T: [riffle0, riffle1, bridge0, bridge1, square0, square1]
function shuffle(o, i, t, T) {
  const s = i % 2, j = i >> 1, f = T[0] + (T[1] - T[0] - 0.14) * (j + 0.5 * s) / 26, held = 1 - Math.pow(prog(t, f, f + 0.14), 1.6), xs = lerp(0.7, 0.46, eio(prog(t, T[1] - 0.12, T[2] + 0.12))) * (1 - eio(prog(t, T[4], T[5])));
  if (t < T[2]) return riffle(o, j, s, held, xs);
  const up = eio(prog(t, T[2], lerp(T[2], T[3], 0.38))), dn = lerp(T[2], T[3], 0.42) + (T[3] - T[2]) * 0.4 * i / 52, bow = 1.45 * up * (1 - Math.pow(prog(t, dn, dn + (T[3] - T[2]) * 0.2), 1.7)); return arch(o, i, s, bow, xs);
}

let draw;
async function init() {
  const f = await makeFrame({ wipe: WIPE }), { envMap, label, hud, put } = f;
  // ===== world 1: table, wheel of cards, Earth =====
  const w1 = new THREE.Scene(), cam = new THREE.PerspectiveCamera(36, W / H, 0.05, 80), sky1 = makeBackdrop(), table = makeTable({ envMap }), cards = makeCards({ count: 52, envMap }), earth = makeEarth(), atoms = makeAtoms(), hero = makeHeroAtoms(12, envMap);
  w1.add(sky1.mesh, table.group, cards.mesh, hero.group); const ball = new THREE.Group(); ball.position.set(0, WY, 0); ball.add(earth.group, atoms.points); w1.add(ball);
  const key = new THREE.DirectionalLight('#FFE2B0', 2.7); key.position.set(-2.4, 5.5, 3.6); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); Object.assign(key.shadow.camera, { left: -2.6, right: 2.6, top: 2.8, bottom: -2.6, near: 1, far: 12 }); key.shadow.bias = -0.0012; key.shadow.normalBias = 0.012; key.shadow.radius = 5; w1.add(key);
  const rim = new THREE.DirectionalLight('#FFB347', 1.9); rim.position.set(2.5, 3, -4); const fill = new THREE.DirectionalLight('#8FE8E0', 0.75); fill.position.set(3, 1.5, 4); w1.add(rim, fill, new THREE.AmbientLight('#FFF2DD', 0.5));

  // ===== world 2: the number =====
  const w2 = new THREE.Scene(), cam2 = new THREE.PerspectiveCamera(42, W / H, 0.05, 80), sky2 = makeBackdrop(); w2.environment = envMap; w2.environmentIntensity = 0.5; w2.add(sky2.mesh);
  const SZ = 1.12, cx = i => (i % 10) - 4.5, cy = i => (3 - Math.floor(i / 10)) * 1.28, dig = [...D52].map((ch, i) => { const o = makeText(ch, { size: SZ, depth: SZ * 0.32, color: i ? C.cream : C.gold }), g = new THREE.Group(); g.add(o); g.userData.o = o; w2.add(g); return g; });
  const goldM = makeText('8', { size: 1, color: C.gold }).userData.mesh.material, creamM = makeText('0', { size: 1, color: C.cream }).userData.mesh.material;
  const l2 = new THREE.DirectionalLight('#FFF0D8', 2.2); l2.position.set(-3, 5, 7); const l3 = new THREE.DirectionalLight('#FF7AC0', 1.6); l3.position.set(5, -3, 3); w2.add(l2, l3);

  // ===== world 3: a globe of shuffling decks, then the big bang =====
  const w3 = new THREE.Scene(), cam3 = new THREE.PerspectiveCamera(36, W / H, 0.05, 80), sky3 = makeBackdrop(), earth3 = makeEarth(), ND = 230, NC = 8, decks = makeCards({ count: ND * NC, envMap, detail: 5, corner: 1, shadow: false }), bang = makeBang(), fly = makeCards({ count: 40, envMap, shadow: false });
  const glob = new THREE.Group(); glob.add(earth3.group, decks.mesh); w3.add(sky3.mesh, glob, bang.group, fly.mesh); fly.mesh.renderOrder = 5;
  const k3 = key.clone(); k3.castShadow = false; k3.position.set(-3, 4, 5); w3.add(k3, new THREE.AmbientLight('#DCE6FF', 1.1));
  const DK = Array.from({ length: ND }, (_, i) => { const y = 1 - 2 * (i + 0.5) / ND, a = i * 2.399963, n = new THREE.Vector3(Math.sqrt(1 - y * y) * Math.cos(a), y, Math.sqrt(1 - y * y) * Math.sin(a)), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n); qt.setFromAxisAngle(AX.set(0, 1, 0), (RN[i % 60][0] - 0.5) * 1.6 + a * 0.3); q.multiply(qt); return new THREE.Matrix4().compose(n.multiplyScalar(1.004), q, new THREE.Vector3(1, 1, 1).multiplyScalar(0.135)); });
  const field = makeField(), m4 = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1), v0 = new THREE.Vector3();

  const conf = makeConfetti({ count: 130, origin: [540, 1230], seed: 4 }); hud.add(conf.group);
  const scale1 = label('NOT TO SCALE', 40, C.cream, 540, 1384), fact = label('52 FACTORIAL', 52, C.gold, 540, 1392), those = label('ALL THOSE SHUFFLES', 44, C.gold, 540, 1180), scale2 = label('NOT TO SCALE', 40, C.cream, 540, 1384), sure = label('ALMOST CERTAINLY', 46, C.cream, 540, 1384);
  const ptr = makeLine(C.gold, 6, 1.1); hud.add(ptr);
  const T1 = [...Q.riffle, ...Q.bridge, ...Q.square], T2 = [...Q.riffle2, ...Q.bridge2, ...Q.square2], cp = [], hp = [];

  function cardsHook(t) {
    const wv = a => 0.24 * eio(prog(t, 4.05, 4.45)) * Math.pow(0.5 + 0.5 * Math.cos(a / 52 * TAU * 2 - t * 5), 6); // a wave running round the wheel
    for (let i = 0; i < 52; i++) {
      let glow = 0, size = 1; const g0 = Q.gather[0] - 0.05 + 0.2 * ((i * 0.618) % 1);
      if (t < Q.riffle[0]) { burst(A, i, 0.6); shuffle(B, i, 0.6, T1); const h = nearer(A, B); burst(A, i, t); shuffle(B, i, t, T1); const k = eio(prog(t, g0, g0 + 0.5)); blend(O, A, B, k, -0.05, h); size = lerp(BS, 1, k); }
      else if (t < 4.6) {
        shuffle(A, i, t, T1); const up = 51 - i, e0 = Q.erupt[0] + up * 0.007, u = Math.max(0, t - e0);
        glow = 0.9 * env(t, 2.72, 2.92, 3.1, 3.7) + 1.5 * wv(i);
        if (t < e0) blend(O, A, A, 0); else { tornado(B, up, u); blend(P2, A, B, eout(prog(t, e0, e0 + 0.35)), 0, 0); wheel(B, i, t, 2.15 + wv(i)); blend(O, P2, B, eio(prog(t, 3.4 + 0.005 * i, 3.85 + 0.005 * i)), 0, 0); }
      } else {
        const a0 = Q.swap[0] + 0.28 * RN[i][0], k = eio(prog(t, a0, a0 + 0.5)); const ear = env(t, 5.9, 6.3, 7.4, 8), n1 = i, n2 = PERM[i], out = 16 * Math.pow(prog(t, 7.1 + 0.25 * RN[i][1], 8.35), 1.6);
        wheel(A, n1, t, 2.15 + wv(n1)); wheel(B, n2, t, 2.15 + wv(n2) + 0.02 * ear + out * 0.05); blend(O, A, B, k); O.p.z += Math.sin(PI * k) * (1.2 + 3.2 * RN[i][2]); if (k > 0 && k < 1) { qt.setFromAxisAngle(AX.set(0, 1, 0), TAU * k); O.q.multiply(qt); } O.p.z -= out; O.b = Math.sin(PI * k) * 0.8; glow = 0.35 * Math.sin(PI * k) + 0.25 * wv(n2) * 6 * (1 - ear);
        qt.setFromAxisAngle(AX.set(0, 1, 0), out * 0.5 * (RN[i][3] - 0.5)); O.q.multiply(qt);
      }
      cards.set(i, O, SHUF[i], size, glow, 1 + 0.3 * prog(t, 3.5, 4));
    }
    cards.commit();
  }
  // the finished deck: standing, slowly turning, a card's height tall
  const DP = new THREE.Vector3(0, 1.12, 0.6), dq = new THREE.Quaternion(), N = new THREE.Vector3();
  function cardsDeck(t) {
    const rise = eio(prog(t, 20.88, 21.35)), yaw = 0.62 * Math.sin((t - 22.9) * 1.35) - 0.12, bob = 0.05 * Math.sin(t * 2.2), S2 = 1 + 0.5 * eio(prog(t, 22.6, 23)) * (1 - eio(prog(t, 25.3, 25.6)));
    dq.setFromEuler(eu.set(-0.10 + 0.04 * Math.sin(t * 1.7), yaw, 0.06 * Math.sin(t * 1.1)));
    for (let i = 0; i < 52; i++) {
      let glow = 0, s = 1; shuffle(A, i, t, T2);
      if (t > 20.85) {
        const l = (i - 25.5) * TH; N.set(0, 0, 1).applyQuaternion(dq); B.p.copy(DP).addScaledVector(N, l * S2); B.p.y += bob; B.q.copy(dq); B.b = 0; s = lerp(1, S2, rise);
        // its one order, laid out as a rising spiral, then back: the turn is mixed as an angle, so no card ever flips over
        const he = eio(prog(t, 21.05 + i * 0.008, 21.5 + i * 0.008)) * (1 - eio(prog(t, 22.42 + (51 - i) * 0.004, 22.78 + (51 - i) * 0.004))), h = 1 - (i % 2);
        if (he > 0) { const a = i * 0.363 + (t - 21) * 1.3, w = i * 0.363 - TAU * Math.round((i * 0.363) / TAU) + (t - 21) * 1.3 + 0.25; v0.set(Math.sin(a) * 1.12, 0.36 + i * 0.029, Math.cos(a) * 1.12); B.p.lerp(v0, he); B.q.setFromEuler(eu.set((-0.10 + 0.04 * Math.sin(t * 1.7)) * (1 - he), lerp(yaw, w, he), 0.06 * Math.sin(t * 1.1) * (1 - he))); s = lerp(s, 0.52, he); }
        blend(O, A, B, eio(prog(t, 20.85 + (51 - i) * 0.004, 21.12 + (51 - i) * 0.004)), 0.25, h); glow = 0.25 * rise + 1.0 * env(t, 22.6, 22.9, 23.1, 23.9) + 0.12 * (0.5 + 0.5 * Math.sin(t * 3 - i * 0.2)) * rise;
        // halo: single cards leave the back of the deck, circle it and come home
        if (i < 14 && t > 23.3) { const k = eio(prog(t, 23.4 + i * 0.03, 23.95 + i * 0.03)) * (1 - eio(prog(t, 25.0, 25.4))), a = i / 14 * TAU + (t - 23.4) * 1.5; B.p.set(Math.cos(a) * 1.15, 1.12 + Math.sin(a) * 1.02 * 0.45 + bob, 0.35 + Math.sin(a) * -0.95); B.q.setFromEuler(eu.set(0.3 * Math.sin(a), Math.sin(a + t) * 0.9, 0.4 * Math.cos(a))); B.b = 0.5; P2.p.copy(O.p); P2.q.copy(O.q); P2.b = O.b; blend(O, P2, B, k, 0, h); s = lerp(s, 0.5, k); }
        if (t > Q.burst[0]) { const k = eout(prog(t, 25.42 + 0.06 * RN[i][0], 25.95)); burst(B, i, t - 26); P2.p.copy(O.p); P2.q.copy(O.q); P2.b = O.b; blend(O, P2, B, k, 0, h); s = lerp(s, BS, k); glow *= 1 - k; }
      } else blend(O, A, A, 0);
      cards.set(i, O, SHUF[((i - 51) * 23 + KH + 520 * 23) % 52], s, glow);
    }
    cards.commit();
  }

  function world1(t) {
    const late = t > 19; if (late) cardsDeck(t); else cardsHook(t);
    const x = late ? 0 : eio(prog(t, 3.35, 4.0)); sky1.set(t, SKY.table, SKY.space, x); sky1.U.g.value.w *= 1 - 0.35 * Math.sin(PI * x); sky1.U.k.value.x *= 1 - 0.6 * Math.sin(PI * x); if (late || t < 3.3) sky1.U.g.value.w += 0.9 * (late ? prog(t, 25.45, 26) : 1 - prog(t, 0.4, 1.1)); if (late || t < 3.3) sky1.U.g.value.w += late ? 0.55 * env(t, 22.6, 22.95, 23.2, 24.2) : 0.5 * env(t, 2.75, 2.95, 3.05, 3.4);
    table.group.visible = t < 4.1 || late; const sh = late ? 22.72 : 2.86, e = prog(t, sh, sh + 0.9); table.U.ring.value = 0.3 + 4 * eout(e); table.U.ringK.value = e > 0 && e < 1 ? (1 - e) * 1.2 : 0;
    const k = late ? 0 : cue(t, 'atoms', a => a), es = late ? 0 : eback(cue(t, 'earth', a => a)); ball.visible = es > 0.001; if (ball.visible) { ball.scale.setScalar(1.28 * es); ball.rotation.set(0.35, 0.5 + (t - 5.8) * 0.55, 0); earth.U.k.value = k; earth.U.t.value = t; earth.group.visible = k < 1; earth.ball.visible = k < 1; atoms.set(t, k, Math.pow(prog(t, 7.05, 8.4), 1.3) * 0.62, 0.05); }
    hero.group.visible = !late && t > 7; if (hero.group.visible) hero.set(t, Array.from({ length: 12 }, (_, i) => { const a = i * 2.4 + 0.4, u = prog(t, 7.02 + i * 0.03, 8.3), r = 0.9 + 2.3 * Math.sqrt((i + 0.5) / 12) * eout(u); return { x: Math.cos(a) * r * 0.85, y: WY - 0.25 + 1.35 * Math.tanh(Math.sin(a) * r * 0.62), z: 1.2 + 2.5 * u + (i % 3), s: (0.24 + 0.16 * (i % 3)) * eback(prog(t, 7.02 + i * 0.03, 7.4 + i * 0.03)), a: i }; }));
    if (late) keyed(t, [[19.2, 0.5, 2.5, 6.6, 0, 0.75, 0], [20.0, -0.2, 1.9, 7.5, 0, 0.7, 0], [20.6, -0.3, 1.7, 6.6, 0, 0.72, 0], [21.5, -0.7, 1.95, 8.6, 0, 1.02, 0], [22.3, -0.4, 1.8, 8.4, 0, 1.02, 0], [22.9, 0, 1.45, 7.0, 0, 1.02, 0], [24.4, 0.5, 1.6, 7.2, 0, 1.0, 0], [25.4, 0.2, 2.0, 7.4, 0, 0.98, 0], [26, 0, 2.2, 7.7, 0, 1.0, 0]], cp);
    else keyed(t, [[-0.5, 0, 2.3, 7.9, 0, 1.0, 0], [0.5, 0.05, 2.1, 7.5, 0, 0.98, 0], [1.3, 0.35, 2.0, 7.7, 0, 0.62, 0], [2.3, -0.5, 1.45, 6.3, 0, 0.6, 0], [2.95, -0.2, 1.7, 5.4, 0, 0.55, 0], [3.3, 0, 2.2, 7.0, 0, 1.2, 0], [3.6, 0, 4.8, 14.5, 0, 4.4, 0], [4.0, 0, WY + 0.2, 20.2, 0, WY - 0.1, 0], [5.2, 0.9, WY + 0.1, 19.4, 0, WY - 0.12, 0], [6.2, -0.7, WY + 0.2, 20.2, 0, WY - 0.2, 0], [7.1, 0, WY, 19.8, 0, WY - 0.2, 0], [8.3, 0.6, WY, 16.5, 0, WY - 0.2, 0]], cp);
    cam.position.set(cp[0], cp[1], cp[2]); cam.lookAt(cp[3], cp[4], cp[5]); return [w1, cam];
  }

  function world2(t) {
    sky2.set(t, SKY.digits); const land = Q.eight[1], e = prog(t, Q.eight[0], land); // the 8 tumbles in, then the rest of the number stands behind and beside it
    dig.forEach((g, i) => { const fl = lerp(9.35, 10.5, i / 68), on = i === 0 ? 1 : eback(prog(t, 9.2 + i * 0.004, 9.5 + i * 0.004)); g.visible = on > 0.001; g.position.set(cx(i), cy(i), 0); g.scale.setScalar(Math.max(on, 0.001)); g.rotation.set(0, 0, 0);
      if (i) { const hop = Math.exp(-Math.pow((t - fl - 0.05) / 0.09, 2)); g.position.z = 0.35 * hop; const m = g.userData.o.userData.mesh, lit = t > fl && t < 11.05 + 0; m.material = t > fl && t < fl + 0.28 ? goldM : creamM; g.rotation.x = 0.12 * Math.sin(t * 2 + i); }
      else { const u = 1 - eout(e); g.position.z = -26 * u; g.position.y += 3 * u; g.rotation.set(u * 7, u * 5, 0); g.scale.setScalar(1 + 0.12 * Math.sin(PI * prog(t, land, land + 0.3))); } });
    const X0 = cx(0), Y0 = cy(0);
    keyed(t, [[8.0, X0, Y0 - 0.1, 3.9, X0, Y0 + 0.02, 0], [8.95, X0 + 0.1, Y0 - 0.15, 3.1, X0, Y0 + 0.02, 0], [9.45, X0 - 0.5, Y0 + 0.1, 2.6, X0 + 0.15, Y0, 0], [9.75, X0 - 0.2, Y0 + 0.15, 1.75, X0 + 2.6, Y0 - 0.2, 0], [10.0, 2.6, Y0 - 0.6, 2.6, 4.2, Y0 - 1.6, 0], [10.2, 3.4, -0.6, 3.6, 1.4, -1.0, 0], [10.36, 0.2, -3.2, 5.5, -0.8, -2.0, 0], [10.66, 0.2, -0.2, 24.2, 0, -0.12, 0], [11.95, -0.8, 0.1, 23.8, 0, -0.12, 0]], cp);
    cam2.position.set(cp[0], cp[1], cp[2]); cam2.up.set(0.0, 1, 0); cam2.lookAt(cp[3], cp[4], cp[5]); return [w2, cam2];
  }

  const loc = Array.from({ length: NC }, () => new THREE.Matrix4());
  function world3(t) {
    const rw = cue(t, 'rewind', a => a * a * a), ba = prog(t, 14.9, 15.95), bg = eio(prog(t, 14.5, 15.0)); sky3.set(t, SKY.space, SKY.bang, bg); sky3.U.g.value.w += 2.2 * env(t, 14.86, 14.98, 15.0, 15.4);
    glob.visible = rw < 0.999; if (glob.visible) {
      const s = Math.max(0.001, 1 - rw); glob.scale.setScalar(s); glob.rotation.set(0.3, 0.2 + (t - 11.5) * 0.35 - 6 * rw, 0); earth3.U.t.value = t; earth3.U.k.value = 0;
      const phases = 6, tab = []; for (let p = 0; p < phases; p++) { const u = ((t + 0.27 + p * 0.03) % 1 + 1) % 1, row = []; for (let i = 0; i < NC; i++) { const sd = i % 2, j = i >> 1, held = eio(prog(u, 0, 0.16)) * (1 - prog(u, 0.28 + 0.07 * j + 0.035 * sd, 0.38 + 0.07 * j + 0.035 * sd)), xs = 0.68 * eio(prog(u, 0, 0.2)) * (1 - eio(prog(u, 0.68, 0.86))); riffle(O, j, sd, held, xs, 4); O.p.y *= 4; O.p.y += 0.03 + 0.12 * Math.sin(PI * prog(u, 0.0, 0.2)); row.push([new THREE.Matrix4().compose(O.p, O.q, one), O.b]); } tab.push(row); }
      DK.forEach((M, d) => { const k = eback(prog(t, 11.55 + 0.9 * (0.5 - 0.5 * M.elements[13]) , 12.0 + 0.9 * (0.5 - 0.5 * M.elements[13]))); for (let i = 0; i < NC; i++) { const [l, b] = tab[d % phases][i]; m4.multiplyMatrices(M, l); if (k < 1) m4.multiply(loc[0].makeScale(k + 1e-4, k + 1e-4, k + 1e-4)); decks.setMat(d * NC + i, m4, (d * 7 + i * 5) % 52, b, 0.12); } }); decks.commit();
    }
    bang.set(t, 0.05 + 8 * eout(ba) + 1.2 * prog(t, 15.4, 16.1), Math.min(1, prog(t, 14.9, 15.0))); fly.mesh.visible = t > 14.93;
    if (fly.mesh.visible) { for (let i = 0; i < 40; i++) { const [a, b, c, d, e] = RN[i], an = i * 2.4, r = 0.35 + 0.65 * Math.sqrt((i + 0.5) / 40), k = eout(ba); O.p.set(Math.cos(an) * r * 2.0 * k, Math.sin(an) * r * 2.9 * k, k * (a - 0.2) * 5.5); O.q.setFromEuler(eu.set(b * 6 + t * (b + 0.5) * 2, c * 6 + t * (c + 0.5) * 2, d * 6)); O.b = (e - 0.5) * 1.6; fly.set(i, O, SHUF[i], 0.42 * k, 0.3); } fly.commit(); }
    keyed(t, [[11.4, 0.1, 0.95, 3.0, 0, 0.62, 0], [12.2, 0, 0.8, 4.6, 0, 0.45, 0], [12.9, 0, 0.5, 8.9, 0, -0.06, 0], [14.4, 0, 0.35, 8.6, 0, -0.06, 0], [15.0, 0, 0, 9.5, 0, 0, 0], [16.2, 0, 0, 7.5, 0, 0, 0]], cp); cam3.position.set(cp[0], cp[1], cp[2]); cam3.lookAt(cp[3], cp[4], cp[5]); return [w3, cam3];
  }

  function world4(t) { keyed(t, [[15.4, Math.log(3.2), 0.5], [17.35, Math.log(9), 0.2], [18.05, Math.log(700), 0.05], [18.4, Math.log(1100), 0], [19.0, Math.log(9e4), -0.15], [19.9, Math.log(2.6e5), -0.25]], hp); field.set(t, Math.exp(hp[0]), 0.4 + 4.4 * eio(prog(t, 15.75, 17.3)), hp[1]); return [field.scene, field.camera]; }

  draw = t => {
    const w = t < 8.2 ? world1(t) : t < 11.75 ? world2(t) : t < 15.85 ? world3(t) : t < 19.45 ? world4(t) : world1(t);
    sc(scale1, Math.max(pop(t, 6.0, 8.1), pop(t, 12.4, 14.6))); sc(fact, pop(t, 8.75, 9.5)); sc(scale2, pop(t, 17.0, 19.35)); sc(those, pop(t, 17.95, 19.35)); ptr.userData.set(540, 1140, 540, 1040, eio(prog(t, 18.05, 18.3)) * (1 - prog(t, 19.05, 19.3))); sc(sure, pop(t, 21.2, 23.4)); conf.update(t - 22.8);
    const low = Math.max(env(t, 5.9, 6.1, 7.9, 8.1), env(t, 12.3, 12.5, 14.4, 14.6), env(t, 16.9, 17.1, 19.2, 19.4), env(t, 21.1, 21.3, 23.2, 23.4));
    f.draw(w, t, { sh: [0.34 + 0.4 * env(t, 7.2, 7.5, 8.0, 8.2) + 0.2 * env(t, 14.9, 15.1, 15.6, 15.85) + 0.3 * env(t, 10.7, 10.9, 11.5, 11.75), 0.4 * Math.max(env(t, 17.1, 17.4, 19.1, 19.4), 0), 0.55 * low] });
  };
  draw(0);
}
window.ready = init();
window.render = t => draw(t);
