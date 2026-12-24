// "Lightning is five times hotter than the Sun's surface" - 3D choreography. window.render(t) draws the frame at t seconds.
import { TL, C, prog, eio, eout, env } from './core.js';
import { makeFrame, makeNumber, makeLine, pop, sc } from './frame.js';
import { makeStorm } from './storm.js';
import { makeSpaceScenes } from './space.js';
const WIPE = `void main(){ vec2 q = (u - .5) * vec2(.5625, 1.); float r = length(q); vec3 p = vec3(q * (3.4 - t * 1.6), t * 1.2); float n = fbm(p + fbm(p * 1.9 + t) * 1.7);
  vec3 c = mix(vec3(.006, .008, .02), vec3(.05, .065, .13), smoothstep(.3, .75, n)); c += vec3(.10, .14, .30) * smoothstep(.62, .85, n);
  gl_FragColor = vec4(c, smoothstep(0., 1., a * 2.2 - .8 * n - .45 * r)); }`;
let draw;
async function init() {
  const f = await makeFrame({ wipe: WIPE }), { envMap, put, label, hud } = f, storm = makeStorm({ envMap }), space = makeSpaceScenes({ envMap });
  const hot = makeNumber({ size: 124, color: C.gold, slots: 5, unit: '\u00b0C' }), sun = makeNumber({ size: 124, color: C.day, slots: 4, unit: '\u00b0C' }); put(hot.group, 540, 478); put(sun.group, 540, 466);
  const air = label('THE AIR AROUND IT', 40, C.cream, 540, 578), wide = label('2\u20133 CM', 60, C.gold, 800, 1000), slow = label('SLOW MOTION', 38, C.cream, 255, 1330), avg = label('WORLDWIDE, ON AVERAGE', 40, C.cream, 540, 1330);
  const marks = [0, 1, 2].map(() => { const l = makeLine(C.gold, 6); hud.add(l); return l; });
  draw = t => {
    const inSpace = (t >= 8.4 && t < 12.05) || t >= 21.75, w = inSpace ? space : storm; w.update(t);
    sc(hot.group, pop(t, 5.45, 8.35) * (1 + 0.1 * Math.sin(Math.PI * prog(t, 6.9, 7.25)))); hot.set(t > TL.heat[1] ? 30000 : Math.round((20 + 29980 * eio(prog(t, ...TL.heat))) / 10) * 10); sc(air, pop(t, 5.6, 8.35));
    sc(sun.group, pop(t, 10.1, 12.0) * (1 + 0.1 * Math.sin(Math.PI * prog(t, 11.2, 11.55)))); sun.set(Math.round(5500 * eout(prog(t, 10.2, 11.25)) / 10) * 10);
    // width marker: two ticks hug the channel, one line leads to the label
    const m = eio(prog(t, 13.8, 14.3)) * (1 - eio(prog(t, 16.2, 16.5))), X = CH; marks[0].userData.set(X - HALF, 935, X - HALF, 1065, m); marks[1].userData.set(X + HALF, 935, X + HALF, 1065, m); marks[2].userData.set(X + HALF + 10, 1000, 655, 1000, m);
    sc(wide, pop(t, 14.05, 16.5)); sc(slow, pop(t, 12.5, 15.6)); sc(avg, pop(t, 24.6, 26.6));
    f.draw([w.scene, w.camera], t, { sh: [0.32 + 0.2 * env(t, 13.4, 13.7, 16.2, 16.5), 0.36 * Math.max(env(t, 5.3, 5.7, 8.1, 8.4), env(t, 9.9, 10.2, 11.8, 12.05)), 0.42 * Math.max(env(t, 12.4, 12.7, 15.3, 15.6), env(t, 24.5, 24.8, 26.3, 26.6))] });
  };
  draw(0);
}
const CH = 540, HALF = 46; // screen x of the channel in the close-up and half of its drawn width
window.ready = init();
window.render = t => draw(t);
