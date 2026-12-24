// The dressed farmhouse, assembled the same way for every chapter that plays inside it.
import { THREE, W, H, clamp } from './core.js';
import { makeInterior, makeLights, makeTorch, relight } from './interior.js';
import { dressHouse, makeMirrors, makeScanner } from './props.js';
import { makeIt } from './it.js';
import { IT_AT, SCANS } from './plan.js';
import { sway } from './film.js';

export const GRADE = { // one grade per light, so the chapters match when they are joined
  dusk: { exposure: 1.45, bloom: 0.14, grain: 0.03, vig: 0.45, sat: 0.9 }, night: { exposure: 2.3, bloom: 0.15, grain: 0.04, vig: 0.5, sat: 0.88 }, torch: { exposure: 1.5, bloom: 0.17, grain: 0.035, vig: 0.5, sat: 0.92 },
  day: { exposure: 1.4, bloom: 0.16, grain: 0.025, vig: 0.35, sat: 0.82 }, dots: { bloom: 0.22, grain: 0.02, vig: 0.42, sat: 1 },
};
export function makeHouse(stage, { mirrors = true, scanner = true, figure = true } = {}) {
  const scene = new THREE.Scene(); scene.name = 'house'; const inn = makeInterior({ envMap: stage.envMap }); scene.add(inn.group);
  const furniture = dressHouse({ which: null }); scene.add(furniture.group); relight(furniture.group);
  const lights = {}; for (const k of ['dusk', 'night', 'day']) { lights[k] = makeLights(k); lights[k].group.visible = false; scene.add(lights[k].group); }
  const torch = makeTorch(); torch.group.visible = false; scene.add(torch.group);
  const mir = mirrors ? makeMirrors({ renderer: stage.renderer }) : null; if (mir) { scene.add(mir.group); relight(mir.group); }
  const sc = scanner ? makeScanner() : null; if (sc) { scene.add(sc.group); relight(sc.group); sc.group.visible = false; }
  const it = figure ? makeIt({ envMap: stage.envMap }) : null; if (it) { scene.add(it.group); relight(it.group); it.group.visible = false; }
  const cam = new THREE.PerspectiveCamera(40, W / H, 0.03, 600);
  const api = { scene, inn, furniture, chair: furniture.chair, lights, torch, mirrors: mir, scanner: sc, it, cam,
    /** kind: 'dusk' | 'night' | 'day' | null; k dims it. Call every frame, together with torchOff() or torch.set(...). */
    light(kind, t = 0, k = 1) { for (const n in lights) { const L = lights[n]; L.group.visible = n === kind; if (n === kind) { L.update(t); L.light.intensity = k; } } return api; },
    torchOff() { torch.group.visible = false; return api; },
    placeIt(name) { if (!it) return api; const q = name && IT_AT[name]; it.group.visible = !!q; if (q) { it.pose(q.pose); it.group.position.set(...q.p); it.group.rotation.y = q.yaw; } return api; }, // null hides it
    placeScanner(name) { const q = name && SCANS[name]; sc.group.visible = !!q; if (q) sc.group.position.set(...q.p); return api; },
    /** camera with a little handheld life: position, target, lens (vertical degrees), time, amount of sway */
    aim(p, q, fov = 40, t = 0, s = 0.6, roll = 0) { const w = sway(t, s); cam.fov = fov; cam.position.set(p[0] + w[0], p[1] + w[1], p[2] + w[2]); cam.up.set(0, 1, 0); cam.lookAt(q[0], q[1], q[2]); if (roll) cam.rotateZ(roll); cam.updateProjectionMatrix(); return cam; } };
  return api;
}
export const mix3 = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
