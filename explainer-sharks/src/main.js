// "Sharks are older than trees" - 3D choreography. window.render(t) draws the frame at t seconds.
import { THREE, TL, C, W, H, PI, NOISE, clamp, lerp, prog, eio, eout, esin, eback, env, mya, hudCamera, hx, hy } from './core.js';
import { makeStage } from './stage.js';
import { captions, note } from './captions.js';
import { makeShark } from './shark.js';
import { makeOcean } from './ocean.js';
import { makeLand } from './land.js';
import { makeDiorama } from './diorama.js';
import { makeText, makeHeadline, makeCounter, hudLights } from './props.js';
import outfit from './outfit-latin-700-normal.woff2';

const pop = (t, a, b, inD = 0.35, outD = 0.28) => (t < a || t > b ? 0 : Math.max(0, eback(prog(t, a, a + inD))) * (1 - eio(prog(t, b - outD, b))));
const mix = (t, keys) => { let v = keys[0].slice(2); for (const [a, b, ...q] of keys) { if (t < a) break; const k = b === a ? 1 : (b - a > 1.6 ? esin : eio)(prog(t, a, b)); v = v.map((x, i) => lerp(x, q[i], k)); } return v; };

// underwater camera: [move start, move end, distance, elevation deg, azimuth deg, target x, target y, target screen y]
const CAM = [
  [0, 0, 19, -7, -6, 0, 0, 960], [0, 3.3, 15.5, -4, 3, 0, 0, 960],
  [3.3, 4.5, 18.5, 5, -8, 0, 0, 960], [4.5, 8.0, 17.4, 8, 8, 0, 0, 960], [8.0, 8.5, 15, -10, 8, 0, 3.5, 960],
  [17.5, 17.5, 15, 14, -14, 0, 1.6, 960], [17.5, 18.5, 18.5, 4, -10, 0, 0, 900], [18.5, 23.4, 17.2, 0, 10, 0, 0, 900], [23.4, 24, 9, 0, 10, 0, 0, 940],
];
// shark: [move start, move end, x, y, z, yaw deg, pitch deg, roll deg]; yaw -90 faces the camera, 0 faces right
const SWIM = [
  [0, 0, -1.6, -0.6, -20, -74, 2, 0], [0, 3.3, 0.1, -0.1, 1.5, -84, 0, -4],
  [3.3, 4.5, 0, 0, 0, -32, 0, 10], [4.5, 7.8, -0.15, 0.1, 0, -26, 0, -3], [7.75, 8.5, 1, 6, 0, -30, 48, 0],
  [17.45, 17.45, -1.8, 5.5, 0, -24, -40, 0], [17.45, 18.6, 0, 0, 0, -26, 0, 6], [18.6, 21.6, 0.1, 0.1, 0, -30, 0, -3], [21.6, 22.3, 0.1, -0.5, 0.2, -40, -8, 8], [22.3, 23.3, 0, 0.1, 0.4, -46, 3, 0], [23.4, 24, 0.4, 0.2, 2, -60, 0, 0],
];

let draw;
async function init() {
  document.fonts.add(await new FontFace('Outfit', outfit, { weight: '700' }).load());
  const stage = makeStage(), { envMap } = stage;
  const ocean = makeOcean({ envMap }), land = makeLand({ envMap }), shark = makeShark({ envMap });
  ocean.scene.add(shark.group);
  const dio = makeDiorama({ envMap, shark: makeShark({ envMap }) }), cam = new THREE.PerspectiveCamera(32, W / H, 0.1, 400);

  // ---------- water wipe between shots: foam and bubbles sweep through the frame ----------
  const veilS = new THREE.Scene(), veilC = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const veil = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { a: { value: 0 }, t: { value: 0 }, dir: { value: 1 } },
    vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `varying vec2 u; uniform float a, t, dir; ${NOISE}
      float bub(vec2 p, float s, float k){ p = p * s + vec2(0., -dir * t * k); vec2 i = floor(p), f = fract(p) - .5; float h = h31(vec3(i, s)); vec2 o = (vec2(h, fract(h * 17.3)) - .5) * .3; float r = .10 + .18 * fract(h * 7.7), d = length(f - o);
        return smoothstep(.05, 0., abs(d - r)) * .7 + smoothstep(r, 0., d) * .12 + smoothstep(.06, 0., length(f - o - vec2(-r, r) * .4)); }
      void main(){ vec2 q = (u - .5) * vec2(.5625, 1.); vec3 p = vec3(q * 4.2 + vec2(0., -dir * t * 2.6), t * 1.3); float n = fbm(p + fbm(p * 1.8) * 1.4);
        vec3 c = mix(vec3(.01, .10, .17), vec3(.08, .46, .54), smoothstep(.25, .7, n)); c += vec3(.55, .85, .88) * smoothstep(.6, .8, n) * .55;
        c += vec3(.5, .8, .85) * (bub(q, 7., 3.4) + bub(q + 3., 13., 5.) * .6 + bub(q + 9., 24., 7.) * .35);
        gl_FragColor = vec4(c, smoothstep(0., 1., a * 1.75 - .75 * n)); }` });
  veilS.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), veil));

  // ---------- soft shade behind the lettering so it reads over bright water ----------
  const shadeS = new THREE.Scene(), shade = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { k: { value: new THREE.Vector3() } },
    vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `varying vec2 u; uniform vec3 k; float band(float y, float a, float b, float s){ return smoothstep(a - s, a + s, y) * (1. - smoothstep(b - s, b + s, y)); }
      void main(){ float y = (1. - u.y) * 1920., e = 1. - .45 * smoothstep(.25, .55, abs(u.x - .5)); gl_FragColor = vec4(.004, .02, .04, max(max(k.x * band(y, 250., 490., 120.), k.y * band(y, 250., 610., 120.)), k.z * band(y, 1275., 1385., 60.)) * e); }` });
  shadeS.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), shade));

  // ---------- HUD ----------
  const hud = new THREE.Scene(), hc = hudCamera(); hud.environment = envMap; hud.environmentIntensity = 0.35; hudLights(hud);
  const heads = TL.headlines.map(h => { const o = makeHeadline(h); hud.add(o.group); return o; });
  const put = (o, x, y, z = 0) => { o.position.set(hx(x), hy(y), z); hud.add(o); return o; };
  const label = (s, size, color, x, y) => put(makeText(s, { size, depth: size * 0.28, color }), x, y);
  const cBack = makeCounter({ color: C.year, size: 136 }), cFwd = makeCounter({ color: C.leaf, size: 136 }); put(cBack.group, 540, 468); put(cFwd.group, 540, 468);
  const ago = label('MILLION YEARS AGO', 38, C.cream, 540, 566), plus = label('+60 MILLION YEARS', 46, C.gold, 540, 1330);
  const ex = TL.extinctions.map((e, i) => ({ ...e, o: label(String(e.ma), 54, i === 4 ? C.gold : C.day, 156 + i * 192, 1290) })), exL = label('MILLION YEARS AGO', 34, C.cream, 540, 1365);
  const sc = (o, k) => { o.visible = k > 0.001; o.scale.setScalar(Math.max(0.001, k)); };

  draw = t => {
    const set = t < 8.35 ? 'ocean' : t < 17.75 ? 'land' : t < 23.85 ? 'ocean' : 'dio';
    let world;
    if (set === 'ocean') {
      const [dist, el, az, tx, ty, sy] = mix(t, CAM), e = (el + 0.6 * Math.sin(t * 0.8)) * PI / 180, a = (az + 0.8 * Math.sin(t * 0.55)) * PI / 180;
      cam.position.set(tx + dist * Math.cos(e) * Math.sin(a), ty + dist * Math.sin(e), dist * Math.cos(e) * Math.cos(a)); cam.lookAt(tx, ty, 0);
      const hit = t > 21.95 ? Math.exp(-(t - 21.95) * 3.2) * Math.min(1, (t - 21.95) * 12) : 0; // asteroid shock
      cam.position.x += 0.22 * hit * Math.sin(t * 47); cam.position.y += 0.18 * hit * Math.sin(t * 39 + 1);
      cam.setViewOffset(W, H, 0, 960 - sy, W, H); cam.updateProjectionMatrix();
      const [x, y, z, yaw, pitch, roll] = mix(t, SWIM);
      shark.group.position.set(x, y + 0.12 * Math.sin(t * 1.4), z); shark.group.rotation.set(roll * PI / 180, yaw * PI / 180, pitch * PI / 180, 'YZX');
      const wow = t > 21.9 && t < 23.1; shark.setMood(wow ? 'wow' : 'awake', t, wow ? { from: 21.9, to: 23.1 } : t < 20 ? { from: -9, to: 21.9 } : { from: t < 22 ? 17 : 23.1, to: t < 22 ? 21.9 : 99 });
      shark.update(t, { swim: 1 + 0.35 * env(t, 7.7, 8, 8.4, 8.6), turn: 0.5 * env(t, 3.3, 3.8, 4, 4.7), jaw: 0.5 * env(t, 2.5, 2.9, 3.3, 3.7) });
      ocean.focus?.copy(shark.group.position); ocean.update(t); world = [ocean.scene, cam];
    } else if (set === 'land') { land.update(t); world = [land.scene, land.camera]; } else { dio.update(t); world = [dio.scene, dio.camera]; }

    heads.forEach(h => h.update(t));
    const n = Math.round(mya(t)), bump = e0 => 1 + 0.12 * Math.sin(PI * prog(t, e0, e0 + 0.35));
    sc(cBack.group, pop(t, 5.2, 8.25) * bump(TL.rollBack[1])); cBack.set(n); sc(cFwd.group, pop(t, 14.95, 17.7) * bump(TL.rollFwd[1])); cFwd.set(n);
    sc(ago, pop(t, 5.35, 8.25) + pop(t, 15.05, 17.7)); sc(plus, pop(t, 16.3, 17.65));
    ex.forEach(e => sc(e.o, pop(t, e.t - 0.05, 23.75) * (1 + 0.25 * env(t, e.t, e.t + 0.1, e.t + 0.15, e.t + 0.4)))); sc(exL, pop(t, 19.3, 23.75));

    const wipes = [[8.02, 8.32, 8.4, 8.78, 1], [17.45, 17.72, 17.8, 18.2, -1], [23.55, 23.82, 23.9, 24.35, 1]], w = wipes.find(q => t > q[0] && t < q[3]);
    const va = w ? env(t, w[0], w[1], w[2], w[3]) : 0; veil.uniforms.a.value = va; veil.uniforms.t.value = w ? t - w[0] : 0; veil.uniforms.dir.value = w ? w[4] : 1;
    shade.uniforms.k.value.set(Math.max(0.3 * env(t, -1, -0.5, 3.2, 3.6), 0.42 * env(t, 18.4, 18.9, 23.5, 23.8)), Math.max(0.5 * env(t, 3.6, 4.2, 8, 8.3), 0.3 * env(t, 14.3, 14.8, 17.4, 17.7)), Math.max(0.5 * env(t, 5.6, 6, 7.8, 8.05), 0.55 * env(t, 19.1, 19.4, 23.5, 23.8)));
    const passes = [world, [shadeS, veilC]]; if (va > 0.001) passes.push([veilS, veilC]); passes.push([hud, hc]);
    const ctx = stage.draw(passes, t, { bloom: 0.15, exposure: 1, fade: 1 - 0.4 * prog(t, 29.7, 30) });
    note(ctx, 'Based on fossil scales. Early sharks looked different.', 540, 1340, 38, env(t, 5.6, 6, 7.8, 8.05) * 0.9);
    captions(ctx, t);
  };
  draw(0);
}
window.ready = init();
window.render = t => draw(t);
