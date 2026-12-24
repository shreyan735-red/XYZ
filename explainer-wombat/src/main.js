// "This animal poops cubes" - 3D choreography. window.render(t) draws the frame at t seconds.
import { TL, C, prog, eout, env } from './core.js';
import { makeFrame, makeNumber, pop, sc } from './frame.js';
import { makeConfetti } from './props.js';
import { makeWombat } from './wombat.js';
import { makeBush } from './bush.js';
import { makeGut } from './gut.js';
const WIPE = `void main(){ vec2 q = (u - .5) * vec2(.5625, 1.); float r = length(q); vec3 p = vec3(q * (3.4 - t * 1.6), t * 1.2); float n = fbm(p + fbm(p * 1.9 + t) * 1.7);
  vec3 lc = vec3(0.); float leaf = 0.;
  for (int k = 0; k < 3; k++) { float fk = float(k), z = 7. + 5. * fk, an = .5 + fk * 1.1; mat2 R = mat2(cos(an), -sin(an), sin(an), cos(an)); vec2 g = R * (q + .10 * (n - .5)) * z + vec2(t * (2.2 + fk), fk * 7.3), id = floor(g);
    float h = h31(vec3(id, 3. + fk)), h2 = h31(vec3(id, 11. + fk)), s = h * 6.28 + t * (h2 - .5) * 5.; vec2 l = fract(g) - .5 - (vec2(h, h2) - .5) * .5; l = mat2(cos(s), -sin(s), sin(s), cos(s)) * l;
    float x = clamp(l.x / .30, -1., 1.), m = smoothstep(.02, -.01, abs(l.y - .05 * x * x) - .075 * (1. - x * x)) * step(.42, h2) * (1. - .22 * fk); vec3 col = mix(vec3(.13, .20, .05), vec3(.42, .19, .04), h) * (.7 + .5 * smoothstep(-.05, .06, l.y)); lc = mix(lc, col, m * (1. - leaf)); leaf = max(leaf, m); }
  vec3 c = mix(vec3(.012, .016, .014), vec3(.075, .070, .035), smoothstep(.3, .75, n)); c = mix(c, lc, leaf * .9);
  gl_FragColor = vec4(c, smoothstep(0., 1., a * 2.2 - .8 * n - .45 * r + leaf * .25 * a)); }`;
// expressions: [from, mood, blend-in start, blend-out end]
const MOODS = [[0, 'wow', -9, 99], [3.45, 'awake', 3.45, 99], [16.8, 'awake', 16.8, 99], [20.7, 'wow', 20.7, 22.6], [22.7, 'awake', 22.7, 99], [23.2, 'proud', 23.2, 99], [26.5, 'happy', 26.5, 99]];
let draw;
async function init() {
  const f = await makeFrame({ wipe: WIPE }), { envMap, put, label, hud } = f, wom = makeWombat({ envMap }), bush = makeBush({ envMap }), gut = makeGut({ envMap }); bush.scene.add(wom.group);
  const n = makeNumber({ size: 136, color: C.gold, slots: 3 }); put(n.group, 540, 520); const up = label('UP TO', 40, C.cream, 540, 422), night = label('A NIGHT', 40, C.cream, 540, 618);
  const stiff = label('STIFF', 50, C.day, 285, 1318), soft = label('STRETCHY', 50, C.year, 780, 1318), phys = label('PHYSICS, 2019', 42, C.cream, 540, 1330), conf = makeConfetti({ count: 150, origin: [540, 1000], seed: 9 }); hud.add(conf.group);
  draw = t => {
    const inGut = t >= 7.35 && t < 16.8;
    if (inGut) gut.update(t); else {
      bush.update(t); const s = bush.spot, m = MOODS.filter(q => t >= q[0]).pop(); wom.group.visible = s.visible !== false; wom.group.position.set(s.x, s.y, s.z); wom.group.rotation.y = s.yaw; wom.group.scale.setScalar(s.scale);
      wom.setMood(m[1], t, { from: m[2], to: m[3] }); wom.update(t, { walk: s.walk, phase: s.phase, sniff: s.sniff, wiggle: s.wiggle, sit: s.sit, look: { x: 0.25 * Math.sin(t * 0.8), y: 0.1 * Math.sin(t * 1.1) } });
    }
    sc(n.group, pop(t, 5.15, 7.25) * (1 + 0.12 * Math.sin(Math.PI * prog(t, 6.15, 6.5)))); n.set(100 * eout(prog(t, ...TL.cues.count))); sc(up, pop(t, 5.1, 7.25)); sc(night, pop(t, 6.3, 7.25));
    sc(stiff, pop(t, 10.69, 12.6)); sc(soft, pop(t, 11.79, 12.6)); sc(phys, pop(t, 25.2, 26.62)); conf.update(t - 25.3);
    const w = inGut ? gut : bush; f.draw([w.scene, w.camera], t, { sh: [0.3, 0.34 * env(t, 5, 5.3, 7.1, 7.35), 0.42 * Math.max(env(t, 10.6, 10.9, 12.4, 12.6), env(t, 25.1, 25.4, 26.4, 26.62))] });
  };
  draw(0);
}
window.ready = init();
window.render = t => draw(t);
