// "This sugar cube weighs about as much as a mountain" - choreography. window.render(t) draws the frame at t seconds.
import { TL, C, prog, eout, esin, env, clamp, lerp } from './core.js';
import { makeFrame, makeNumber, makeLine, pop, sc, project } from './frame.js';
import { makeBalance, makeScale } from './earth.js';
import { makeInside, makeNova, makePulsar } from './space.js';
import { makeCity } from './city.js';
import { makeKitchen } from './kitchen.js';
import { V3 } from './kit.js';
// starlight streaming past; bright enough that a change of scene never reads as a black gap
const WIPE = `void main(){ vec2 q = (u - .5) * vec2(.5625, 1.); float r = length(q) + 1e-3; vec2 d = q / r; float z = log(r) * 1.6 - t * 3.4;
  float s = pow(vnoise(vec3(d * 15., z * .8)), 4.) * 2.6 + pow(vnoise(vec3(d * 34. + 9., z * 1.5)), 6.) * 4.; float n = vnoise(vec3(d * 2.4, z * .5 + 3.));
  vec3 c = mix(vec3(.035, .06, .30), vec3(.20, .10, .52), n) + mix(vec3(.25, .65, 1.5), vec3(1.4, .8, .35), step(.62, vnoise(vec3(d * 6. + 4., 1.)))) * s * smoothstep(.02, .35, r) + vec3(.45, .75, 1.3) * exp(-r * 7.);
  gl_FragColor = vec4(c, smoothstep(0., 1., a * 2.3 - 1.1 * r - .35 * n)); }`;
let draw;
async function init() {
  const f = await makeFrame({ wipe: WIPE }), { envMap, put, label, hud } = f, S = TL.scenes, W = { balance: makeBalance({ envMap }), inside: makeInside({ envMap }), nova: makeNova(), city: makeCity(), scale: makeScale({ envMap }), pulsar: makePulsar(), kitchen: makeKitchen({ envMap }) };
  const wide = label('ABOUT 20 KM WIDE', 50, C.gold, 540, 1362), slow = label('SLOWED DOWN', 44, C.cream, 540, 1330);
  const about = label('ABOUT', 58, C.cream, 540, 285), tons = label('TONS', 92, C.gold, 540, 540), bil = label('1 BILLION', 122, C.gold, 540, 410), mil = makeNumber({ size: 122, color: C.gold, slots: 3, unit: 'MILLION', unitSize: 0.62 }); put(mil.group, 540, 410);
  const fast = label('FASTEST KNOWN', 54, C.cream, 540, 285), n716 = makeNumber({ size: 200, color: C.gold, slots: 3 }); put(n716.group, 540, 425); const every = label('TIMES EVERY SECOND', 54, C.ice, 540, 562);
  const lines = [0, 1].map(() => { const l = makeLine(C.gold, 7, 1.1); hud.add(l); return l; });
  draw = t => {
    const key = Object.keys(S).find(k => t < S[k][1]) || 'kitchen', w = W[key]; w.update(t);
    // two uprights join the ball's edges to the edges of the city
    const lk = esin(prog(t, ...TL.cues.width)), on = key === 'city' && lk > 0 && t < 10.98; lines.forEach(l => { l.visible = false; });
    if (on) { const c = W.city; [-1, 1].forEach((s, i) => { const a = project(V3(c.ball.x, c.ball.y, 0).addScaledVector(V3(1, 0, 0), s * c.R), c.camera), b = project(V3(s * c.R, 0, 0), c.camera), x = (a[0] + b[0]) / 2; lines[i].userData.set(x, a[1], x, b[1] + 18, lk); lines[i].scale.x *= 1; }); }
    sc(wide, pop(t, 10.1, 11.0)); sc(about, pop(t, 12.72, 14.55)); const cn = prog(t, ...TL.cues.count), v = 999 * cn * cn; mil.set(v); sc(mil.group, t < 13.5 ? pop(t, 12.72, 20) : 0); sc(bil, t >= 13.5 ? (1 + 0.16 * Math.sin(Math.PI * prog(t, 13.5, 13.85))) * pop(t, 13.0, 14.55) : 0); sc(tons, pop(t, 13.5, 14.55));
    sc(slow, pop(t, 15.45, 20.4)); sc(fast, pop(t, 16.31, 20.4)); sc(n716.group, pop(t, 17.3, 20.4) * (1 + 0.1 * Math.sin(Math.PI * prog(t, 19.0, 19.3)))); n716.set(716 * eout(prog(t, ...TL.cues.spin))); sc(every, pop(t, 19.12, 20.4));
    f.draw([w.scene, w.camera], t, { bloom: 0.2, sh: [key === 'scale' ? 0.42 : key === 'inside' ? 0.62 : key === 'kitchen' ? 0.62 : key === 'balance' ? 0.3 : 0.5, 0.62 * Math.max(env(t, 12.6, 12.9, 14.4, 14.6), env(t, 16.3, 16.6, 20.2, 20.44)), 0.72 * Math.max(env(t, 10.05, 10.3, 10.85, 11.05), env(t, 15.4, 15.7, 20.2, 20.44))], notes: [[key === 'kitchen' ? 'Not to scale, star slowed down' : 'Not to scale', 1590, 42, Math.max(env(t, -1, -0.5, 2.2, 2.4), env(t, 7.15, 7.35, 8.6, 8.8), env(t, 20.7, 20.9, 22.1, 22.3))]] });
  };
  draw(0);
}
window.ready = init();
window.render = t => draw(t);
