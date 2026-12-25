// Chapter 1, "The job": the drive, the house at dusk, the key, the door. The last ordinary air in the film.
import { THREE, at, end, said, clamp, lerp, prog, eio, esin, eout, PI, TAU } from './core.js';
import { runChapter } from './film.js';
import { makeHouse, GRADE, mix3 } from './house.js';
import { makeExterior } from './exterior.js';
import { relight } from './interior.js';
import { makeCase, makeSlateKey } from './props.js';
import { FRONT_DOOR, WINDOWS, Y1 } from './plan.js';
import cues from './cues.json';

const Q = cues.chapters[1], STOP = Q.vanStops[0], OFF = Q.engineOff[0], SEEN = Q.houseSeen[0], CASE = Q.caseOut[0], SLATE = Q.slate[0], KEY = Q.key[0], LATCH = Q.latch[0], OPEN = Q.doorOpens[0], SHUT = Q.doorCloses[0];
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// The rooms are lit by a very strong hemisphere light; things outside must not see it. Props out there get the dusk sky instead.
function outdoors(root, sky = 0) {
  const lit = (sky ? `{ vec3 wn = normalize((vec4(geometryNormal, 0.) * viewMatrix).xyz); irradiance += ${(sky * PI).toFixed(3)} * mix(vec3(.17, .17, .16), vec3(.78, .85, .96), wn.y * .5 + .5); }` : '');
  const seen = new Set(); root.traverse(q => { for (const m of q.material ? [q.material].flat() : []) {
    if (seen.has(m) || !(m.isMeshLambertMaterial || m.isMeshStandardMaterial)) continue; seen.add(m); const old = m.onBeforeCompile, key = m.customProgramCacheKey.bind(m), k0 = key();
    m.onBeforeCompile = (s, r) => { old.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin).replace(/irradiance \+= (getHemisphereLightIrradiance|lfE)\([^;]*;/, lit); }; m.customProgramCacheKey = () => `${k0}|out${sky}`; m.needsUpdate = true;
  } });
  return root;
}
const own = root => { root.traverse(q => { if (q.isMesh) q.material = Array.isArray(q.material) ? q.material.map(m => cl(m)) : cl(q.material); }); return root; }, cl = m => { const c = m.clone(); c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = m.customProgramCacheKey; c.userData = {}; return c; };

runChapter(1, async stage => {
  const house = makeHouse(stage, { scanner: false }), M = house.mirrors, HALL_GLASS = ['frontDoorL', 'frontDoorR', 'overDoor', 'kitchenDoor', 'parlourDoor'], { scene, inn, it } = house, ext = makeExterior({ envMap: stage.envMap }), { van, lane } = ext;
  const gap = { value: 0 }; { const m = ext.group.getObjectByName('drystone').material, old = m.onBeforeCompile; m.onBeforeCompile = (a, b) => { old.call(m, a, b); a.uniforms.uGap = gap; a.fragmentShader = a.fragmentShader.replace('void main() {', 'uniform float uGap;\nvoid main() {\n if (uGap > .5 && vWp.z < -11. && vWp.z > -34. && abs(vWp.x - 3.) < 40.) discard;'); }; } // the yard wall behind the house, lifted out when we look through to the field
  const thorns = []; ext.group.traverse(q => { if (q.name === 'hawthorn') thorns.push(q); });
  outdoors(ext.group); { const g = ext.group.getObjectByName('fields').material; g.polygonOffset = true; g.polygonOffsetFactor = 4; g.polygonOffsetUnits = 16; } // the yard and the hall floor share y = 0
  scene.add(ext.group); scene.fog = ext.fog; const cam = house.cam; cam.near = 0.1; cam.far = 2500;

  // the hill that takes the farm's light away: a shoulder of moor in the same ground material
  const hill = (() => { const n = 60, m = 40, p = [], l = [], ix = [], cx = -118, cz = 137, rx = 62, rz = 68; for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) { const u = i / n * 2 - 1, v = j / m * 2 - 1, r = Math.hypot(u, v), h = 11.5 * Math.pow(Math.max(0, 1 - r * r), 1.5) * (1 + 0.12 * Math.sin(u * 5 + v * 3) + 0.07 * Math.sin(v * 9 - u * 4)), x = cx + u * rx, z = cz + v * rz; p.push(x, ext.groundHeight(x, z) + h - 0.7, z); l.push(99, 0); if (i < n && j < m) { const a = j * (n + 1) + i; ix.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('aLane', new THREE.Float32BufferAttribute(l, 2)); g.setIndex(ix); g.computeVertexNormals(); const q = new THREE.Mesh(g, ext.group.getObjectByName('fields').material); q.name = 'shoulder'; q.renderOrder = 4; q.visible = false; scene.add(q); return q; })();

  { const l = ext.farm.userData.light; l.position.x += 18.6; l.position.z -= 2.5; l.scale.setScalar(1.35); } // its lamp, on the gable that looks at the lane
  const glass = ext.group.getObjectByName('windowGlass'), panes = Object.values(inn.parts).filter(m => /:glass$/.test(m.name)); // from outside: one set of sashes (the room's) behind one sheet of glass (the shell's)
  // the front door seen from outside is lit by the sky, not by the hall
  const doorIn = inn.frontDoor.children.filter(m => m.isMesh && m.material.isMeshStandardMaterial), matIn = doorIn.map(m => m.material), matOut = matIn.map((m, i) => { const c = cl(m), old = c.onBeforeCompile, k0 = m.customProgramCacheKey(); c.onBeforeCompile = (a, b) => { old.call(c, a, b); a.fragmentShader = a.fragmentShader.replace('#include <opaque_fragment>', `{ vec3 wn = normalize((vec4(normal, 0.) * viewMatrix).xyz); outgoingLight += diffuseColor.rgb * mix(vec3(.17, .17, .16), vec3(.78, .85, .96), wn.y * .5 + .5) * 2.4; ${/stone/.test(doorIn[i].name) ? 'outgoingLight = dot(outgoingLight, vec3(.33)) * vec3(1., .95, .88);' : ''} }\n#include <opaque_fragment>`); }; c.customProgramCacheKey = () => `${k0}|sky${/stone/.test(doorIn[i].name)}`; return c; });

  let linings; // props outside
  const box = makeCase(), sk = makeSlateKey(), lockKey = makeSlateKey(); outdoors(own(sk.slate), 0.6); for (const g of [box.group, sk.group, lockKey.group]) { own(g); g.traverse(q => { if (q.isMesh) [q.material].flat().forEach(m => { m.metalness *= 0.35; }); }); outdoors(g, 1.7); scene.add(g); }
  sk.slate.traverse(q => { if (q.isMesh) q.material.color.setRGB(0.42, 0.37, 0.32); }); box.group.traverse(q => { if (q.isMesh) q.material.color.setRGB(1, 0.93, 0.84); });
  box.group.position.set(-0.32, 0.03, 5.75); box.group.rotation.y = 0.5; sk.group.position.set(0.5, 0.035, 5.0); sk.group.rotation.y = -0.45; lockKey.slate.visible = false;
  const lock = new THREE.Group(), turn = new THREE.Group(), kg = lockKey.key; kg.position.set(0, -0.0038, 0); turn.add(kg); kg.rotation.y = 0; const flip = new THREE.Group(); flip.rotation.y = PI; flip.add(turn); lock.add(flip); scene.remove(lockKey.group);
  const plateM = outdoors(new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.022, 0.005, 40), new THREE.MeshStandardMaterial({ color: '#4a3d28', roughness: 0.55, metalness: 0.5 })), 1); plateM.rotation.x = PI / 2; const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.0065, 0.0065, 0.0056, 24), new THREE.MeshBasicMaterial({ color: 0x020202 })); hole.rotation.x = PI / 2; lock.add(plateM, hole);
  lock.position.set(-(FRONT_DOOR.w - 0.008) + 0.115, 0.915, 0.044); flip.position.z = 0.022; inn.frontDoor.add(lock);

  // the bare curtain pole in the parlour window: rings, nothing hanging
  const pole = new THREE.Group(); { const w = new THREE.MeshStandardMaterial({ color: '#2e2219', roughness: 0.6 }), b = new THREE.MeshStandardMaterial({ color: '#8a7443', roughness: 0.4, metalness: 0.6 }); const r = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.0, 20), w); r.rotation.z = PI / 2; pole.add(r); for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.026, 20, 14), w); e.position.x = s * 0.5; pole.add(e); }
    [-0.43, -0.405, -0.385, -0.33, -0.1, 0.24, 0.3, 0.36, 0.385, 0.42].forEach((x, i) => { const q = new THREE.Mesh(new THREE.TorusGeometry(0.023, 0.0028, 10, 30), b); q.rotation.y = PI / 2 + Math.sin(i * 7) * 0.25; q.position.set(x, -0.0085, 0); pole.add(q); }); pole.position.set(3, 1.9, 3.88); relight(pole); scene.add(pole); }

  // a painted lining between the stone and the sashes of the front windows
  { const m = new THREE.MeshLambertMaterial({ color: '#9a978c' }), g = new THREE.Group(); m.fog = false; for (const w of WINDOWS.filter(q => q.wall === 'front')) for (const [x, y, a, b] of [[-w.w / 2 - 0.02, 0, 0.1, w.h + 0.14], [w.w / 2 + 0.02, 0, 0.1, w.h + 0.14], [0, w.h / 2 + 0.02, w.w, 0.1], [0, -w.h / 2 - 0.03, w.w, 0.08]]) { const q = new THREE.Mesh(new THREE.BoxGeometry(a, b, 0.03), m); q.position.set(w.x + x, w.y + w.h / 2 + y, 4.05); g.add(q); } outdoors(g, 0.7); scene.add(g); linings = g; }

  // ---------- one state per frame ----------
  const rooms = [inn.group, house.furniture.group, pole, linings];
  let shadowKey = ''; stage.renderer.shadowMap.autoUpdate = false; // the shadow map is drawn again only when something that casts one has moved
  function world(t, { s = 17, facing = true, head = 0, tail = head, rain = 0, inside = false, near = true, itOn = false, door = 0, q = 1, props = '', wip = 0, shadow = null, farm = 0, field = false, dim, clip = 0.1 } = {}) {
    cam.near = clip; ext.van.place(s, facing); van.setLights(head, tail); van.setWipers(wip); ext.update(t, { rain }); ext.setWindows(false); glass.visible = !inside; panes.forEach(m => { m.visible = inside; }); doorIn.forEach((m, i) => { m.material = (inside ? matIn : matOut)[i]; }); ext.setQuality(q); if (shadow) ext.setShadowFocus(...shadow);
    { const k = [s, facing, head > 0, near, inside, itOn, door, props, wip, farm, field].join(); if (k !== shadowKey) { shadowKey = k; stage.renderer.shadowMap.needsUpdate = true; } }
    rooms.forEach(g => { g.visible = near; }); M.group.visible = near && (inside || props.includes('lock')); // the mirrors are first seen, unremarked, as the door opens and shuts
    inn.setDoor(door); inn.setDust(t, 0); house.torchOff().light('dusk', t, dim ?? (inside ? 1 : 0.4)); ext.farm.visible = !!farm; lock.visible = props.includes('lock');
    box.group.visible = props.includes('case'); sk.group.visible = props.includes('slate'); hill.visible = !!farm; thorns.forEach(q => { q.visible = !farm; }); gap.value = field ? 1 : 0; house.placeIt(itOn ? 'upstairsWindow' : null); if (itOn) { it.group.position.set(itOn === true ? -3.16 : itOn, Y1, 3.62); it.setLook({ dark: 0, rim: 1.2 }); }
  }
  it.material.emissive = new THREE.Color('#77736b'); it.material.emissiveIntensity = 0.1; // the grey of the sky on it: enough to be a curtain
  const shoot = (p, q, fov, t, sw = 0.6) => [[scene, house.aim(p.isVector3 ? p.toArray() : p, q.isVector3 ? q.toArray() : q, fov, t, sw)]];
  const L = (s, x = 0, y = 0) => { const p = lane.point(s), h = lane.heading(s); return [p.x + x * Math.cos(h), p.y + y, p.z - x * Math.sin(h)]; };
  const wipe = (t, per = 2.6) => { const k = (t % per) / 1.15; return k < 1 ? Math.sin(k * PI) : 0; };
  const OUT = { ...GRADE.dusk, exposure: 1.65 }, HALL = GRADE.dusk;

  return [
    { name: 'aerial', t0: 0, in: 2.2, look: OUT, draw: (t, u, k) => { world(t, { s: 520 - 8.5 * u, head: 0.5, tail: 0.3, near: false, clip: 2, q: 0.7 }); return shoot(mix3([-8, 34, 292], [6, 27, 300], esin(k)), mix3([120, 2, 412], [84, 3, 392], esin(k)), 36, t, 1); } },
    { name: 'lane', t0: said('1.0', 'Edith') - 0.3, look: OUT, draw: (t, u, k) => { world(t, { s: 378 - 7.4 * u, head: 0.6, tail: 0.3, near: false }); return shoot(L(309, 0.35, 0.62 + 0.1 * k), L(345, 0.2, 1.1), 30, t, 0.4); } },
    { name: 'valley', t0: said('1.0', 'The clearance') - 0.35, look: OUT, draw: (t, u, k) => { world(t, { s: 150 - 8 * u, head: 0.5, tail: 0.4, near: false, clip: 2, q: 0.7 }); return shoot([64 - 2 * k, ext.groundHeight(64, 150) + 9, 152], [0, -0.5, 139 - 12 * k], 26, t, 0.8); } },
    { name: 'behind', t0: at('1.1') - 0.4, look: OUT, draw: (t, u, k) => { const s = 236 - 8 * u; world(t, { s, head: 0.4, tail: 0.6, rain: 0.25, near: false }); return shoot(L(s + lerp(9.5, 11.5, esin(k)), 0.9, 0.95), L(s - 5, -0.25, 1.05), 38, t, 1.6); } },
    { name: 'cab', t0: at('1.2') - 0.35, look: { ...OUT, exposure: 1.7 }, draw: (t, u, k) => { world(t, { s: 474 - 8 * u, head: 0.45, rain: 0.45, near: false, wip: wipe(t) }); van.driverView(cam); cam.fov = 48; cam.updateProjectionMatrix(); return [[scene, cam]]; } },
    { name: 'side window', t0: said('1.2', 'I expect') - 0.3, look: { ...OUT, exposure: 1.7 }, draw: (t, u, k) => { const s = 146 - 5.5 * u, e = lane.point(s); world(t, { s, head: 0.45, rain: 0.3, near: false }); van.driverView(cam, V(e.x - 40, e.y + 2.0, e.z + 3 - 4 * k), [0.52, 0, 0.62]); cam.fov = 40; cam.updateProjectionMatrix(); return [[scene, cam]]; } },
    { name: 'grass', t0: at('1.4') - 0.4, look: OUT, draw: (t, u, k) => { world(t, { s: 196 - 7 * u, head: 0.4, tail: 0.6, near: false }); return shoot(L(207 - 1.2 * k, 0.12, 0.42), L(180, 0.0, 0.75), 34, t, 0.3); } },
    { name: 'farm', t0: said('1.4', 'The last light') - 0.35, look: OUT, draw: (t, u, k) => { const z = 152 - 4.2 * u; world(t, { s: 158 - 8 * u, head: 0.5, tail: 0.5, near: false, farm: 1 }); return shoot([12, ext.groundHeight(12, z) + 2.5, z], [-100, 8, z + 17], 24, t, 0.8); } },
    { name: 'house seen', t0: at('1.5') - 0.4, look: OUT, draw: (t, u, k) => { const T = STOP - 0, r = Math.max(0, T - t), s = 17 + 0.5 * 2.75 * r * r, h = 1 - prog(t, OFF, OFF + 0.12), up = esin(prog(t, at('1.5') - 0.4, SEEN + 0.6)); world(t, { s, head: 0.5 * h, tail: 0.6 * h, itOn: -3.02, clip: 1.5, q: 0.6 }); const g = ext.groundHeight(-30, 62); return shoot([-31 + 1.2 * k, g + lerp(0.9, 2.6, up), 62], [-1.2 + 0.4 * k, lerp(3.0, 3.1, up), 0], 20, t, 0.4); } },
    { name: 'front', t0: at('1.6') - 0.35, look: OUT, draw: (t, u, k) => { world(t, { itOn: true, clip: 1, q: 0.6 }); return shoot([0, 2.0, lerp(17.6, 15.9, esin(k))], [0, 3.35, 0], 42, t, 0.25); } },
    { name: 'no curtains', t0: said('1.6', 'The curtains') - 0.25, look: OUT, draw: (t, u, k) => { world(t, { field: true }); return shoot(mix3([4.15, 1.62, 6.5], [3.85, 1.6, 6.25], k), [3.0, 1.72, 4], 28, t, 0.3); } },
    { name: 'straight through', t0: said('1.6', 'You could see') - 0.25, look: OUT, draw: (t, u, k) => { world(t, { field: true }); return shoot([3.0, lerp(1.62, 1.7, eio(k)), lerp(8.0, 5.0, eio(k))], [3.0, lerp(1.5, 1.45, eio(k)), -5], lerp(27, 12.5, eio(k)), t, 0.3); } },
    { name: 'more light', t0: at('1.7') - 0.25, look: HALL, draw: (t, u, k) => { world(t, { inside: true, field: true, dim: 0.85 + 0.45 * esin(prog(t, at('1.7'), said('1.7', 'More light') + 0.6)) }); return shoot(mix3([2.2, 1.45, -3.15], [2.36, 1.45, -3.35], esin(k)), [3.02, 1.42, -5], 42, t, 0.4); } },
    { name: 'van', t0: at('1.8') - 0.4, look: OUT, draw: (t, u, k) => { world(t); return shoot(mix3([-4.4, 1.55, 25.2], [-4.6, 1.5, 24.7], k), [0.4, 1.35, 16], 40, t, 0.6); } },
    { name: 'case', t0: CASE - 0.03, look: OUT, draw: (t, u, k) => { world(t, { props: 'case slate' }); return shoot(mix3([0.95, 0.5, 6.35], [0.92, 0.48, 6.25], k), [0.12, 0.2, 5.0], 38, t, 0.3); } },
    { name: 'key', t0: SLATE, look: OUT, draw: (t, u, k) => { world(t, { props: 'slate' }); sk.lift(1); return shoot(mix3([0.62, 0.52, 5.42], [0.6, 0.46, 5.36], k), [0.55, 0.03, 5.0], 25, t, 0.3); } },
    { name: 'door', t0: said('1.8', 'And I let') - 0.3, look: OUT, draw: (t, u, k) => {
      turn.rotation.z = PI / 2 - 1.45 * eio(prog(t, KEY, KEY + 0.4)); const o = 0.02 * prog(t, LATCH, LATCH + 0.1) + 0.93 * eio(prog(t, OPEN, OPEN + 1.0)); world(t, { props: 'lock', door: o, dim: 0.35 }); const a = esin(prog(t, OPEN + 0.05, SHUT - 0.45)); return shoot(mix3([0.02 - 0.012 * u, 1.14, 4.98 - 0.03 * u], [0, 1.5, 4.0], a), mix3([-0.22, 0.99, 3.84], [0.05, 1.42, -2], a), lerp(34, 44, a), t, 0.5); } },
    { name: 'inside', t0: SHUT - 0.62, out: 0.5, look: HALL, draw: (t, u, k) => { world(t, { inside: true, door: 0.55 * (1 - Math.pow(prog(t, SHUT - 0.75, SHUT), 1.6)) }); inn.setDust(t, 0.7); M.bake(scene, [0.12, 1.5, lerp(-0.5, -0.8, k)], HALL_GLASS, 320, { bounces: 0 }); return shoot([0.12, 1.5, lerp(-0.5, -0.8, k)], [0.0, 1.35, 3.8], 40, t, 0.5); } },
  ];
});
