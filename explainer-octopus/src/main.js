// "This animal has three hearts and blue blood" - 3D choreography. window.render(t) draws the frame at t seconds.
import { THREE, TL, C, W, H, PI, NOISE, clamp, lerp, prog, eio, eout, esin, eback, env, hudCamera, hx, hy } from './core.js';
import { makeStage } from './stage.js';
import { captions, note } from './captions.js';
import { makeText, makeHeadline, makeCounter, hudLights } from './props.js';
import outfit from './outfit-latin-700-normal.woff2';
import { makeOctopus } from './octopus.js';
import { makeSea } from './sea.js';
import { makeVessel } from './vessel.js';
const pop = (t, a, b, inD = 0.35, outD = 0.28) => (t < a || t > b ? 0 : Math.max(0, eback(prog(t, a, a + inD))) * (1 - eio(prog(t, b - outD, b))));
const mix = (t, keys) => { let v = keys[0].slice(2); for (const [a, b, ...q] of keys) { if (t < a) break; const k = b === a ? 1 : (b - a > 1.6 ? esin : eio)(prog(t, a, b)); v = v.map((x, i) => lerp(x, q[i], k)); } return v; };
// camera: [move start, move end, distance, elevation deg, azimuth deg, target x, target y, target screen y]
const CAM = [
  [0, 0, 19, -5, -10, 0, 0, 990], [0, 3.6, 14, 0, 6, 0, 0.1, 1000], [3.6, 4.6, 10.6, 4, 4, 0, 0.9, 1010], [4.6, 8.3, 9.8, 6, -7, 0, 0.9, 1020],
  [12.7, 12.7, 16.5, 12, -10, 0, 0, 1040], [12.7, 17.6, 17.5, 6, 8, 0, -0.2, 1040], [17.6, 17.6, 17.2, 9, -8, 0, -0.6, 1130], [17.6, 22.5, 16, 7, 7, 0, -0.6, 1130],
  [22.5, 22.5, 15, 2, -4, 0, 0, 1010], [22.5, 25.9, 15.6, 2, 6, 0, 0, 1020], [25.9, 30, 15.4, 1, -2, 0, 0, 1050],
];
// octopus: [move start, move end, x, y, z, yaw deg, pitch deg, roll deg]
const BODY = [
  [0, 0, 0, -0.5, -4, 24, 0, 0], [0, 3.3, 0, 0, 0, -8, 0, 0], [3.6, 8.3, 0, 0, 0, 14, 0, 0], [12.7, 12.7, 0, 0.1, 0, -18, 0, 0], [12.7, 17.6, 0, 0, 0, 14, 6, 0],
  [17.6, 17.6, 0, 0.3, 0, -8, 4, 0], [17.6, 22.5, 0, 0.3, 0, 8, 4, 0], [22.5, 22.5, 0, 0, 0, 10, 0, 0], [22.7, 23.3, 0, -0.2, 0, 26, 0, 34], [23.3, 25.4, 0, 0.1, 0, 32, 0, 42], [25.5, 26.7, 0, 0, 0, -6, 0, 0], [26.7, 30, 0, 0, 0, 6, 0, 0],
];

const HOLD = { shell: [7, 0.95, 0.72, 0.12, 0.25, 18.73], jar: [1, 0.95, 0.72, 0.12, 0.25, 19.41], pebble: [5, 0.96, 0.75, 0.08, 0.15, 20.34], crab: [2, 0.96, 0.5, 0.18, 0.12, 20.6] }; // arm, point along it, scale, y, z, pulse time
const tip = new THREE.Vector3(), tmp = new THREE.Vector3();
let draw;
async function init() {
  document.fonts.add(await new FontFace('Outfit', outfit, { weight: '700' }).load());
  const stage = makeStage(), { envMap } = stage, sea = makeSea({ envMap }), vessel = makeVessel({ envMap }), octo = makeOctopus({ envMap });
  sea.scene.add(octo.group); const cam = new THREE.PerspectiveCamera(32, W / H, 0.1, 400), home = Object.fromEntries(Object.entries(sea.props).map(([k, g]) => [k, g.userData.home.clone()]));
  // ---------- soft shade behind the lettering ----------
  const shadeS = new THREE.Scene(), veilC = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), VS = 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }';
  const shade = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { k: { value: new THREE.Vector3() } }, vertexShader: VS,
    fragmentShader: `varying vec2 u; uniform vec3 k; float band(float y, float a, float b, float s){ return smoothstep(a - s, a + s, y) * (1. - smoothstep(b - s, b + s, y)); }
      void main(){ float y = (1. - u.y) * 1920., e = 1. - .45 * smoothstep(.25, .55, abs(u.x - .5)); gl_FragColor = vec4(.012, .01, .03, max(max(k.x * band(y, 250., 490., 120.), k.y * band(y, 250., 610., 120.)), k.z * band(y, 1265., 1385., 60.)) * e); }` });
  shadeS.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), shade));
  // ---------- ink cloud between scenes ----------
  const veilS = new THREE.Scene(), veil = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { a: { value: 0 }, t: { value: 0 } }, vertexShader: VS,
    fragmentShader: `varying vec2 u; uniform float a, t; ${NOISE}
      void main(){ vec2 q = (u - .5) * vec2(.5625, 1.); float r = length(q); vec3 p = vec3(q * (3.4 - t * 1.6), t * 1.2); float n = fbm(p + fbm(p * 1.9 + t) * 1.7);
        vec3 c = mix(vec3(.004, .004, .016), vec3(.05, .035, .13), smoothstep(.35, .75, n)); c += vec3(.10, .13, .34) * smoothstep(.62, .85, n);
        gl_FragColor = vec4(c, smoothstep(0., 1., a * 2.2 - .8 * n - .45 * r)); }` });
  veilS.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), veil));
  // ---------- HUD ----------
  const hud = new THREE.Scene(), hc = hudCamera(); hud.environment = envMap; hud.environmentIntensity = 0.35; hudLights(hud);
  const heads = TL.headlines.map(h => { const o = makeHeadline(h); hud.add(o.group); return o; });
  const put = (o, x, y, z = 0) => { o.position.set(hx(x), hy(y), z); hud.add(o); return o; };
  const label = (s, size, color, x, y) => put(makeText(s, { size, depth: size * 0.28, color }), x, y);
  const sc = (o, k) => { o.visible = k > 0.001; o.scale.setScalar(Math.max(0.001, k)); };
  const cN = makeCounter({ color: C.gold, size: 136 }); put(cN.group, 540, 468); const mil = label('MILLION NEURONS', 40, C.cream, 540, 566), two = label('ABOUT 2/3 IN ITS ARMS', 44, C.gold, 540, 1330);
  const l1 = label('2 GILL HEARTS', 50, C.gold, 540, 452), l2 = label('1 MAIN HEART', 50, C.gold, 540, 452), cu1 = label('COPPER', 50, C.gold, 540, 1318), cu = label('COPPER', 50, C.cream, 285, 1318), fe = label('IRON', 50, C.cream, 795, 1318), jl = label('ONLY WHILE JETTING', 42, C.cream, 540, 1330);

  draw = t => {
    const inVessel = t >= 8.3 && t < 12.7; let world;
    if (inVessel) { vessel.update(t); world = [vessel.scene, vessel.camera]; } else {
      const [dist, el, az, tx, ty, sy] = mix(t, CAM), e = (el + 0.6 * Math.sin(t * 0.8)) * PI / 180, a = (az + 0.8 * Math.sin(t * 0.55)) * PI / 180;
      cam.position.set(tx + dist * Math.cos(e) * Math.sin(a), ty + dist * Math.sin(e), dist * Math.cos(e) * Math.cos(a)); cam.lookAt(tx, ty, 0); cam.setViewOffset(W, H, 0, 960 - sy, W, H); cam.updateProjectionMatrix();
      const [x, y, z, yaw, pitch, roll] = mix(t, BODY); octo.group.position.set(x, y + 0.12 * Math.sin(t * 1.3), z); octo.group.rotation.set(pitch * PI / 180, yaw * PI / 180, roll * PI / 180, 'YXZ');
      const jet = t > 22 ? eio(prog(t, 22.75, 23.3)) * (1 - eio(prog(t, 25.4, 26.5))) : 0, reach = t >= 17.6 && t < 22.6 ? 0.8 + 0.2 * eout(prog(t, 17.6, 18.6)) : 0.8 * env(t, 14.6, 15.8, 18, 19);
      const m = t >= 28.2 ? ['happy', 28.7, 99] : t >= 26 ? ['happy', 26, 27.4] : t >= 17.6 && t < 22.5 ? ['wow', 19.3, 20.2] : ['awake', -9, 99]; octo.setMood(t >= 17.6 && t < 19.3 || t > 20.2 && t < 26 ? 'awake' : m[0], t, { from: m[1], to: m[2] });
      octo.update(t, { pose: t > 22.5 ? 'jet' : 'reach', k: t > 22.5 ? jet : reach, xray: Math.max(env(t, 3.75, 4.35, 9, 9.1), 0.85 * env(t, 23.75, 24.15, 25.7, 26.1)), neural: env(t, 12.9, 13.7, 17.55, 17.7), look: { x: 0.4 * Math.sin(t * 0.7), y: 0.15 * Math.sin(t * 0.9) } });
      // the arms scene: three arms hold their finds in their suckers and a crab rides on a fourth
      octo.group.updateMatrixWorld(true); const held = t >= 17.4 && t < 22.7;
      Object.entries(sea.props).forEach(([k, g], i) => { const h = HOLD[k]; g.position.copy(home[k]); g.scale.setScalar(1); if (!held || !h) return; octo.armPoint(h[0], h[1], tip); octo.group.localToWorld(tip); g.position.copy(tip).add(tmp.set(0, h[3], h[4])); g.scale.setScalar(h[2] * (1 + 0.14 * Math.sin(PI * prog(t, h[5], h[5] + 0.45)))); });
      sea.focus.copy(octo.group.position); sea.update(t); sea.front.visible = false; world = [sea.scene, cam];
    }
    heads.forEach(h => h.update(t));
    const n = 500 * eout(prog(t, ...TL.neurons)); sc(cN.group, pop(t, 13.2, 17.55) * (1 + 0.12 * Math.sin(PI * prog(t, 14.5, 14.85)))); cN.set(Math.round(n)); sc(mil, pop(t, 13.3, 17.55)); sc(two, pop(t, 15.5, 17.5));
    sc(l1, pop(t, 4.5, 6.2)); sc(l2, pop(t, 6.3, 8.2)); sc(cu1, pop(t, 9.36, 10.45)); sc(cu, pop(t, 10.7, 12.6)); sc(fe, pop(t, 10.92, 12.6)); sc(jl, pop(t, 24.6, 25.9));
    const c = TL.wipes.find(x => Math.abs(t - x) < 0.42), va = c ? env(t, c - 0.34, c - 0.05, c + 0.03, c + 0.4) : 0; veil.uniforms.a.value = va; veil.uniforms.t.value = c ? t - c + 0.4 : 0;
    shade.uniforms.k.value.set(0.3 * env(t, -1, -0.5, 40, 41), Math.max(0.35 * env(t, 13, 13.4, 17.3, 17.6), 0.3 * env(t, 4.3, 4.6, 8.0, 8.2)), 0.45 * Math.max(env(t, 9.2, 9.6, 12.4, 12.6), env(t, 15.4, 15.8, 17.3, 17.6), env(t, 24.5, 24.8, 25.6, 25.9)));
    const passes = [world, [shadeS, veilC]]; if (va > 0.001) passes.push([veilS, veilC]); passes.push([hud, hc]);
    const ctx = stage.draw(passes, t, { bloom: 0.16, exposure: 1, fade: 1 - 0.4 * prog(t, 29.7, 30) });
    captions(ctx, t);
  };
  window.dbg = t => { draw(t); const o = []; for (let i = 0; i < 8; i++) { octo.armPoint(i, 0.96, tip); octo.group.localToWorld(tip); const w = tip.clone(); tip.project(cam); o.push(i + ':' + [Math.round((tip.x + 1) * 540), Math.round((1 - tip.y) * 960), w.z.toFixed(1)]); } return o.join(' '); };
  draw(0);
}
window.ready = init();
window.render = t => draw(t);
