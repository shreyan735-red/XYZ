// "The Eiffel Tower gets taller every summer" - 3D choreography. window.render(t) draws the frame at t seconds.
import { THREE, C, prog, eio, esin, eout, env, season, lean } from './core.js';
import { makeFrame, makeLine, pop, sc, project } from './frame.js';
import { makeTower, makeIron } from './tower.js';
import { makeParis } from './paris.js';
const WIPE = `void main(){ vec2 q = (u - .5) * vec2(.5625, 1.); float r = length(q); vec3 p = vec3(q * (3.4 - t * 1.6), t * 1.2); float n = fbm(p + fbm(p * 1.9 + t) * 1.7);
  vec3 c = mix(vec3(.10, .15, .27), vec3(.42, .50, .62), smoothstep(.3, .72, n)); c += vec3(.30, .24, .16) * smoothstep(.6, .85, n);
  gl_FragColor = vec4(c, smoothstep(0., 1., a * 2.2 - .8 * n - .45 * r)); }`;
const TIP = 33, STRETCH = 0.04; // tower height in scene units and the exaggerated summer stretch
let draw;
async function init() {
  const f = await makeFrame({ wipe: WIPE }), { envMap, put, label, hud } = f, tower = makeTower({ envMap }), iron = makeIron({ envMap }), paris = makeParis({ envMap }); paris.scene.add(tower.group);
  const line = (c, th) => { const l = makeLine(c, th); hud.add(l); return l; }, cold = line(C.year, 7), warm = line(C.day, 7), rise = line(C.gold, 7), plumb = Array.from({ length: 22 }, () => line(C.cream, 4));
  const wl = label('WINTER', 36, C.year, 860, 0), sl = label('SUMMER', 36, C.day, 860, 0), p = new THREE.Vector3();
  draw = t => {
    const inIron = t >= 3 && t < 8.4;
    if (inIron) { iron.update(t); f.draw([iron.scene, iron.camera], t, { sh: [0.34 + 0.34 * env(t, 3.9, 4.3, 5.5, 5.9), 0, 0] }); return; }
    paris.update(t); const s = season(t), d = paris.sunDir, k = lean(t), g = t >= 23.4 ? 0.5 : s; tower.update(t, { grow: g, lean: k, dir: Math.atan2(-d.z, -d.x), heat: Math.max(k, 0.4 * s), snow: 1 - s });
    // growth marker: the winter height stays put as a blue line while the summer line rises with the tip
    paris.camera.updateMatrixWorld(); const a = eio(prog(t, 11.0, 11.5)) * (1 - eio(prog(t, 12.85, 13.15))), [x0, y0] = project(p.set(0, TIP, 0), paris.camera), y1 = project(p.set(0, TIP * (1 + STRETCH * g), 0), paris.camera)[1];
    cold.userData.set(x0 + 24, y0, 965, y0, a); warm.userData.set(x0 + 24, y1, 965, y1, a * eout(prog(t, 11.3, 11.8))); rise.userData.set(690, y0, 690, y1, a * eout(prog(t, 11.6, 12.1)));
    sc(wl, pop(t, 11.15, 13.1)); wl.position.y = 960 - y0 + 32; sc(sl, pop(t, 11.5, 13.1)); sl.position.y = 960 - y1 + 38;
    // dashed plumb line shows where the straight tower would stand
    const q = env(t, 13.9, 14.5, 18.1, 18.4), [bx, by] = project(p.set(0, 0.5, 0), paris.camera), [tx, ty] = project(p.set(0, TIP * (1 + STRETCH * g) + 0.6, 0), paris.camera);
    plumb.forEach((l, i) => { const u = i / 22, w = u + 0.026; l.userData.set(bx + (tx - bx) * u, by + (ty - by) * u, bx + (tx - bx) * w, by + (ty - by) * w, q * eout(prog(q, u * 0.5, u * 0.5 + 0.5))); });
    f.draw([paris.scene, paris.camera], t, { sh: [0.3, 0, 0], notes: [['Growth and lean exaggerated', 1372, 34, 0.9 * Math.max(env(t, 9.9, 10.3, 12.8, 13.1), env(t, 13.7, 14.1, 18.1, 18.4))]] });
  };
  draw(0);
}
window.ready = init();
window.render = t => draw(t);
