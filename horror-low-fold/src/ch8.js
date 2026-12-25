// Chapter 8, "Whoever looked last": Low Fold by daylight, the last line, the narrator's confession in the dark, what was missed, and the empty chair.
import { THREE, W, H, NOISE, PI, at, end, said, clamp, lerp, prog, eio, esin, rng } from './core.js';
import { runChapter, sway } from './film.js';
import { makeHouse, GRADE, mix3 } from './house.js';
import { relight } from './interior.js';
import { makeExterior } from './exterior.js';
import { makeNotebook } from './notebook.js';
import { makeTablet, makeFlask, makeMug } from './props.js';
import { makeTabletScreen } from './tablet.js';
import { makeFlat, makeRoad } from './flat.js';
import { WINDOWS, Y1 } from './plan.js';
import cues from './cues.json';

const Q = cues.chapters[8], BLACK = Q.black[0], YOU = Q.iDontKnowYou[0], V = (x, y, z) => new THREE.Vector3(x, y, z);

// from chapter 1: things out of doors must not see the strong hemisphere light that stands for the baked light of the rooms
function outdoors(root, sky = 0) {
  const lit = (sky ? `{ vec3 wn = normalize((vec4(geometryNormal, 0.) * viewMatrix).xyz); irradiance += ${(sky * PI).toFixed(3)} * mix(vec3(.17, .17, .16), vec3(.78, .85, .96), wn.y * .5 + .5); }` : '');
  const seen = new Set(); root.traverse(q => { for (const m of q.material ? [q.material].flat() : []) {
    if (seen.has(m) || !(m.isMeshLambertMaterial || m.isMeshStandardMaterial)) continue; seen.add(m); const old = m.onBeforeCompile, key = m.customProgramCacheKey.bind(m), k0 = key();
    m.onBeforeCompile = (s, r) => { old.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin).replace(/irradiance \+= (getHemisphereLightIrradiance|lfE)\([^;]*;/, lit); }; m.customProgramCacheKey = () => `${k0}|out${sky}`; m.needsUpdate = true;
  } });
  return root;
}
const cl = m => { const c = m.clone(); c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = m.customProgramCacheKey; c.userData = {}; return c; };

// ---------- the viewer's own door: a plain bedroom at night, light under the door ----------
function makeOwnDoor() {
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(34, W / H, 0.05, 30);
  const mat = (color, roughness, amp, scale, bump = 0.4) => { const m = new THREE.MeshStandardMaterial({ color, roughness }); m.customProgramCacheKey = () => `own${amp}|${scale}|${bump}`; m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(position, 1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vW; ${NOISE}`).replace('#include <color_fragment>', `#include <color_fragment>\nvec3 sp = vW * vec3(${scale}); float nn = fbm(sp); diffuseColor.rgb *= 1. + ${amp.toFixed(2)} * (nn - .5) + ${(amp * 0.6).toFixed(2)} * (fbm(vW * 1.7) - .5);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n{ vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition); float hx = dFdx(nn), hy = dFdy(nn); vec3 r1 = cross(dy, normal), r2 = cross(normal, dx); float dt = dot(dx, r1); vec3 g = sign(dt) * (hx * r1 + hy * r2); normal = normalize(abs(dt) * normal - ${(bump * 0.01).toFixed(4)} * g); }`); }; return m; };
  const wall = mat('#8d9197', 0.95, 0.12, '60.', 0.12), paint = mat('#c9c7c0', 0.5, 0.1, '46., 5., 46.', 0.1), carpet = mat('#5d5a58', 1, 0.7, '240.', 0.5), metal = new THREE.MeshStandardMaterial({ color: '#a9a39a', roughness: 0.32, metalness: 0.85 });
  const add = (g, m, x, y, z, sh = true) => { const q = new THREE.Mesh(g, m); q.position.set(x, y, z); q.castShadow = sh; q.receiveShadow = true; scene.add(q); return q; }, box = (w, h, d, m, x, y, z, sh) => add(new THREE.BoxGeometry(w, h, d), m, x, y, z, sh);
  const DW = 0.78, DH = 2.0; // the wall is z = 0, with the door set in it
  box(3, 2.5, 0.1, wall, -DW / 2 - 1.5 - 0.01, 1.25, -0.05); box(3, 2.5, 0.1, wall, DW / 2 + 1.5 + 0.01, 1.25, -0.05); box(DW + 0.02, 0.5, 0.1, wall, 0, DH + 0.262, -0.05); box(0.1, 2.5, 6, wall, -2.1, 1.25, 3); box(8, 0.05, 8, wall, 0, 2.5, 3.5, false); box(8, 0.05, 8, carpet, 0, -0.025, 3.5);
  for (const s of [-1, 1]) { box(0.07, DH + 0.07, 0.022, paint, s * (DW / 2 + 0.04), (DH + 0.07) / 2, 0.011); box(0.018, DH + 0.05, 0.034, paint, s * (DW / 2 + 0.067), (DH + 0.05) / 2, 0.014); } box(DW + 0.15, 0.07, 0.022, paint, 0, DH + 0.04, 0.011); box(DW + 0.15, 0.018, 0.034, paint, 0, DH + 0.067, 0.014);
  for (const [w, x] of [[1.55, -DW / 2 - 0.08 - 0.775], [2.4, DW / 2 + 0.08 + 1.2]]) { box(w, 0.1, 0.016, paint, x, 0.05, 0.008); box(w, 0.012, 0.01, paint, x, 0.106, 0.005); } box(0.016, 0.1, 5, paint, -2.042, 0.05, 2.5);
  const y0 = 0.011, D = 0.038, zf = -0.012, st = 0.105, zc = zf - D / 2; // stiles, rails and four sunk panels
  for (const s of [-1, 1]) box(st, DH - y0 - 0.004, D, paint, s * (DW / 2 - 0.003 - st / 2), (DH + y0) / 2, zc); box(0.1, DH - 0.3, D, paint, 0, DH / 2 + 0.05, zc); for (const [y, h] of [[0.11 + y0, 0.22], [0.92, 0.2], [DH - 0.06, 0.112]]) box(DW - 0.01, h, D - 0.0004, paint, 0, y, zc);
  const mould = (x, y, w, h) => { const s = new THREE.Shape(); s.moveTo(-w / 2, -h / 2); s.lineTo(w / 2, -h / 2); s.lineTo(w / 2, h / 2); s.lineTo(-w / 2, h / 2); s.closePath(); const b = 0.014, p = new THREE.Path(); p.moveTo(-w / 2 + b, -h / 2 + b); p.lineTo(-w / 2 + b, h / 2 - b); p.lineTo(w / 2 - b, h / 2 - b); p.lineTo(w / 2 - b, -h / 2 + b); p.closePath(); s.holes.push(p); add(new THREE.ExtrudeGeometry(s, { depth: 0.004, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.005, bevelSegments: 3 }), paint, x, y, zf - 0.016); };
  for (const s of [-1, 1]) { const x = s * (0.05 + (DW / 2 - 0.108 - 0.05) / 2), w = DW / 2 - 0.108 - 0.05; box(w, 1.7, 0.012, paint, x, 1.0, zf - 0.02); mould(x, 0.526, w, 0.588); mould(x, 1.451, w, 0.862); }
  const hx = DW / 2 - 0.062; add(new THREE.CylinderGeometry(0.026, 0.026, 0.008, 40).rotateX(PI / 2), metal, hx, 0.99, zf + 0.004); add(new THREE.CylinderGeometry(0.0095, 0.0095, 0.05, 24).rotateX(PI / 2), metal, hx, 0.99, zf + 0.03); { const g = new THREE.CapsuleGeometry(0.0095, 0.105, 8, 20).rotateZ(PI / 2); add(g, metal, hx - 0.05, 0.99, zf + 0.054); }
  box(0.086, 0.086, 0.009, new THREE.MeshStandardMaterial({ color: '#d4d3ce', roughness: 0.35 }), DW / 2 + 0.24, 1.12, 0.0045); box(0.022, 0.034, 0.006, new THREE.MeshStandardMaterial({ color: '#dddcd8', roughness: 0.3 }), DW / 2 + 0.24, 1.12, 0.011);
  scene.add(new THREE.HemisphereLight('#6d83a6', '#3a3a3e', 0.3));
  const moon = new THREE.SpotLight('#9db6d8', 9, 12, 0.42, 0.25, 1.4); moon.position.set(2.9, 2.15, 4.4); moon.target.position.set(-0.2, 0.95, 0); moon.castShadow = true; moon.shadow.mapSize.set(1024, 1024); moon.shadow.bias = -0.0006; moon.shadow.camera.near = 0.3; scene.add(moon, moon.target);
  { const f = new THREE.Group(), k = new THREE.MeshBasicMaterial({ color: 0 }), b = (w, h, x, y) => { const q = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.02), k); q.position.set(x, y, 0); q.castShadow = true; f.add(q); }; b(0.022, 1.6, 0, 0); b(1.6, 0.022, 0, 0.12); b(1, 3, -0.98, 0); b(1, 3, 0.98, 0); b(3, 1, 0, 1.12); b(3, 1, 0, -1.12); f.position.copy(moon.position).lerp(moon.target.position, 0.3); f.lookAt(moon.position); f.scale.setScalar(0.72); scene.add(f); } // our window
  const crack = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 0.95, 0.5) }); const cq = new THREE.Mesh(new THREE.PlaneGeometry(DW - 0.006, y0 + 0.004), crack); cq.position.set(0, (y0 + 0.004) / 2, zf - 0.004); scene.add(cq); // the light left on outside
  { const g = (w, d) => new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: `varying vec2 v; ${NOISE} void main(){ float d = 1. - v.y, e = smoothstep(0., .2 + .25 * d, v.x) * smoothstep(0., .2 + .25 * d, 1. - v.x); gl_FragColor = vec4(vec3(1., .6, .28) * .11 * e * pow(1. - d, 3.) * (.6 + .8 * vnoise(vec3(v * vec2(420., 200.), 1.))), 1.); }` }));
    const f = g(DW + 0.3, 0.5); f.rotation.x = -PI / 2; f.position.set(0, 0.002, 0.24); scene.add(f); } // its spill on the carpet
  return { scene, cam };
}

runChapter(8, async stage => {
  const R = stage.renderer, S0 = window.SCALE || 1, h = makeHouse(stage), { scene, inn, it, cam } = h, M = h.mirrors;
  const add = o => { scene.add(o); relight(o); return o; };

  // ---------- outside, only for the upstairs window, just as in chapter 1 ----------
  const ext = makeExterior({ envMap: stage.envMap }); outdoors(ext.group); { const g = ext.group.getObjectByName('fields').material; g.polygonOffset = true; g.polygonOffsetFactor = 4; g.polygonOffsetUnits = 16; } scene.add(ext.group);
  const panes = Object.values(inn.parts).filter(m => /:glass$/.test(m.name)), glass = ext.group.getObjectByName('windowGlass');
  const doorIn = inn.frontDoor.children.filter(m => m.isMesh && m.material.isMeshStandardMaterial), matIn = doorIn.map(m => m.material), matOut = matIn.map((m, i) => { const c = cl(m), old = c.onBeforeCompile, k0 = m.customProgramCacheKey(), stone = /stone/.test(doorIn[i].name); c.onBeforeCompile = (a, b) => { old.call(c, a, b); a.fragmentShader = a.fragmentShader.replace('#include <opaque_fragment>', `{ vec3 wn = normalize((vec4(normal, 0.) * viewMatrix).xyz); outgoingLight += diffuseColor.rgb * mix(vec3(.17, .17, .16), vec3(.78, .85, .96), wn.y * .5 + .5) * 2.4; ${stone ? 'outgoingLight = dot(outgoingLight, vec3(.33)) * vec3(1., .95, .88);' : ''} }\n#include <opaque_fragment>`); }; c.customProgramCacheKey = () => `${k0}|sky${stone}`; return c; });
  const linings = new THREE.Group(); { const m = new THREE.MeshLambertMaterial({ color: '#9a978c' }); m.fog = false; for (const w of WINDOWS.filter(q => q.wall === 'front')) for (const [x, y, a, b] of [[-w.w / 2 - 0.02, 0, 0.1, w.h + 0.14], [w.w / 2 + 0.02, 0, 0.1, w.h + 0.14], [0, w.h / 2 + 0.02, w.w, 0.1], [0, -w.h / 2 - 0.03, w.w, 0.08]]) { const q = new THREE.Mesh(new THREE.BoxGeometry(a, b, 0.03), m); q.position.set(w.x + x, w.y + w.h / 2 + y, 4.05); linings.add(q); } outdoors(linings, 0.7); scene.add(linings); }

  // ---------- the kitchen table of chapter 4 ----------
  const T = makeTabletScreen(R), tab = makeTablet(), flask = makeFlask(), mug = makeMug(), desk = new THREE.Group(), TOP = 0.75, tilt = 0.5;
  tab.group.rotation.set(tilt, -PI / 2 + 0.1, 0, 'YXZ'); tab.group.position.set(-3.28, TOP + 0.0925 * Math.sin(tilt) + 0.002, 0.26); flask.stand([-2.78, TOP, 0.56], 0.4); mug.group.position.set(-3.3, TOP, -0.03); mug.group.rotation.y = 2.4;
  const strut = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.085, 0.006), new THREE.MeshStandardMaterial({ color: '#15171a', roughness: 0.6 })); strut.position.set(-3.205, TOP + 0.036, 0.255); strut.rotation.set(-0.25, -PI / 2 + 0.1, 0, 'YXZ');
  tab.screen.material = new THREE.MeshBasicMaterial({ map: T.texture, toneMapped: false }); tab.group.getObjectByName('tabletBody').geometry.attributes.color.array.forEach((v, i, a) => { a[i] = v * 0.4; }); tab.light.position.set(0, 0.34, 0.02); tab.light.distance = 7; tab.light.decay = 1.7; tab.light.color.set('#9cc0ff'); desk.add(tab.group, strut, flask.group, mug.group); add(desk); let drawn = false;

  // ---------- the notebook, at its last page ----------
  const book = makeNotebook({ page: 'last' }), LN = book.current.lines; book.group.position.set(0.2, 0.49, -0.585); book.group.rotation.y = 0.07; add(book.group);
  const PEN = [[at('8.1') - 0.05, 0], [said('8.1', 'looked last'), 1], [said('8.1', 'it to anyone'), 2], [said('8.1', 'The girl'), 3], [said('8.1', 'I have decided'), 4], [end('8.1') - 0.15, 5]], pen = t => { for (let i = 1; i < PEN.length; i++) if (t < PEN[i][0]) return PEN[i - 1][1] + prog(t, PEN[i - 1][0], PEN[i][0]); return 5; };

  // ---------- mirrors ----------
  const base = {}; for (const o of M.list) base[o.id] = o.group.position.clone();
  function aimGlass(id, eye, to, off = 0) { const o = M.byId[id], c = o.group.position.copy(base[id]).addScaledVector(o.wall, off), n = V(...eye).sub(c).normalize().add(V(...to).sub(c).normalize()).normalize(); o.group.rotation.set(-Math.asin(n.y), Math.atan2(n.x, n.z), 0, 'YXZ'); o.group.updateMatrixWorld(true); o.normal.copy(n); }
  const rts = {}, reflect = (id, c, size, gain) => { const o = M.byId[id]; o.glass.material.userData.u.uGain.value = gain; o.rt = rts[id] || null; M.liveReflection(scene, c, id, { size, bounces: 0 }); rts[id] = o.rt; };
  M.turnAll(1); const HALL = ['kitchenDoor', 'parlourDoor', 'frontDoorL', 'frontDoorR', 'overDoor'];

  // ---------- one switchboard: every shot sets everything ----------
  it.material.emissive = new THREE.Color('#77736b');
  function world(t, { light = 'day', k = 1, up = false, down = true, mirrors = HALL, itOn = null, scan = null, out = false, dust = 0, page = false, table = false, rooms = true, emit = 0, dark = 0.35, rim = 1 } = {}) {
    ext.group.visible = linings.visible = out; scene.fog = out ? ext.fog : null; cam.near = out ? 1 : 0.03; cam.far = out ? 2500 : 60; panes.forEach(m => { m.visible = !out; }); doorIn.forEach((m, i) => { m.material = (out ? matOut : matIn)[i]; });
    if (out) { ext.van.place(17, true); ext.van.setLights(0, 0); ext.update(t, { rain: 0 }); ext.setWindows(false); glass.visible = true; ext.setQuality(0.6); ext.farm.visible = false; }
    h.light(light, t, k).torchOff().placeIt(itOn).placeScanner(scan); it.setLook({ dark, rim }); it.material.emissiveIntensity = emit; h.torch.beam.visible = false; h.torch.light.angle = 0.62;
    inn.group.visible = rooms; inn.upstairs.visible = up; h.furniture.up.visible = up; h.furniture.down.visible = down; h.furniture.down.children.forEach(o => { if (o !== h.chair.group) o.visible = table || out; }); h.chair.group.visible = down; h.chair.setNotebook(!page); inn.setDoor(0); inn.setDust(t, dust);
    M.group.visible = !!mirrors; M.brackets.visible = !!mirrors; M.list.forEach(o => { o.group.visible = !!mirrors && mirrors.includes(o.id); }); M.clear(); book.group.visible = page; desk.visible = table; tab.light.intensity = table ? 0.95 : 0; if (h.scanner) h.scanner.laserMesh.visible = false;
  }
  const pass = [[scene, cam]], go = (p, q, fov, t, s = 0.3) => { h.aim(p, q, fov, t, s); return pass; };

  // ---------- a picture that does not change is drawn once ----------
  const plate = q => new THREE.WebGLRenderTarget(Math.round(W * S0 * q), Math.round(H * S0 * q), { type: THREE.HalfFloatType, samples: 4 }), wide = plate(1.1), exact = plate(1), pu = { s: { value: null }, z: { value: 1 } }; let kept = '';
  const pq = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: pu, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: 'uniform sampler2D s; uniform float z; varying vec2 v; void main(){ gl_FragColor = vec4(texture2D(s, .5 + (v - .5) * z).rgb, 1.); }' })), ps = new THREE.Scene(), pc = new THREE.Camera(); pq.frustumCulled = false; ps.add(pq);
  const still = (key, make, z = 1, rt = wide) => { pu.s.value = rt.texture; if (key !== kept) { const [s, c] = make()[0]; R.setRenderTarget(rt); R.setClearColor(0, 1); R.clear(true, true, true); R.render(s, c); R.setRenderTarget(null); kept = key; } pu.z.value = z; return [[ps, pc]]; };

  // ---------- the flat, the road, the door ----------
  const F = makeFlat({ envMap: stage.envMap }), RD = makeRoad({ envMap: stage.envMap }), own = makeOwnDoor(), c7 = new THREE.PerspectiveCamera(40, W / H, 0.03, 900);
  const aim7 = (p, q, fov) => { c7.fov = fov; c7.far = Math.abs(q[2]) > 15 ? 900 : 40; c7.position.set(...p); c7.lookAt(...q); c7.updateProjectionMatrix(); return c7; };
  const black = new THREE.Scene(); black.background = new THREE.Color(0);

  const DAY = { ...GRADE.day, exposure: 1.95, sat: 0.74, tint: [0.94, 1, 1.1] }, NIGHT7 = { exposure: 1.55, bloom: 0.15, grain: 0.035, vig: 0.45, sat: 0.88 };
  const HA = [[0.62, 1.34, -3.35], [0.52, 1.26, -2.55]], HQ = [-0.06, 0.98, 0.6], BEHIND = [0.62, 1.8, -4.45]; // IT stands behind us, where only that one glass can see it
  const T0 = { p: [-4.45, 1.42, 0.98], q: [-2.6, 0.98, 0.2] }, T1 = { p: [-2.95, 1.42, 0.3], q: [1.1, 1.32, 0.1] };
  const LAST0 = [0.2, 1.12, 3.0], LAST1 = [0.2, 0.98, 2.25], LQ0 = [0.2, 0.86, -0.6], LQ1 = [0.2, 0.7, -0.6], STOPS = at('8.13') - 0.1;
  const chairEnd = t => { world(t, { up: true, dust: 0 }); inn.setDust(t, 1.2); const e = esin(prog(t, at('8.12') - 0.4, STOPS)); return go(mix3(LAST0, LAST1, e), mix3(LQ0, LQ1, e), 36, 0, 0); };

  return [
    { name: 'the hall', t0: 0, in: 2.2, look: DAY, draw: (t, u, k) => {
      world(t, { dust: 1.2, itOn: 'chair' }); it.pose('stand'); it.group.position.set(BEHIND[0], 0, BEHIND[2]); it.group.rotation.y = 0; aimGlass('frontDoorL', mix3(...HA, 0.5), BEHIND, 0.03); const p = go(mix3(...HA, esin(k)), HQ, 43, t, 0.3); reflect('frontDoorL', cam, 320, 1.0); return p; } },
    { name: 'the last page', t0: at('8.1') - 0.45, look: { ...DAY, exposure: 1.5 }, draw: (t, u, k) => {
      world(t, { page: true, mirrors: null }); book.current.revealUpTo(pen(t)); const y = lerp(LN[1].pos.z, LN[3].pos.z, esin(prog(t, at('8.1') + 0.5, end('8.1')))), w = v => book.group.localToWorld(v), q = w(V(0.072, LN[2].pos.y, y)), e = esin(k), p = w(V(lerp(0.045, 0.058, e), 0.15 - 0.025 * e, y + lerp(0.095, 0.08, e)));
      const l = w(V(-0.35, 0.42, -0.28)); h.torch.set([l.x, l.y, l.z], [q.x, q.y, q.z], 0.012, 0); h.torch.light.color.set('#dfe7f2'); h.torch.light.angle = 0.9; return go(p.toArray(), q.toArray(), 38, t, 0.06); } },
    { name: 'the seat', t0: at('8.2') - 0.4, look: DAY, draw: (t, u, k) => { world(t, { dust: 0.8, mirrors: null }); return go(mix3([0.95, 1.12, 0.62], [0.82, 1.06, 0.5], esin(k)), [0.18, 0.55, -0.6], 34, t); } },
    { name: 'any day', t0: at('8.3') - 0.3, look: DAY, draw: (t, u, k) => { world(t, { dust: 1.2 }); aimGlass('frontDoorL', [0.7, 1.1, -1.6], [-3, 1.2, 0.2], 0.03); const p = go(mix3([0.78, 0.98, -1.75], [0.72, 0.96, -1.5], esin(k)), [-0.12, 1.0, 2.4], 44, t); reflect('frontDoorL', cam, 256, 1.0); return p; } },
    { name: 'no doors', t0: said('8.3', 'And she took') - 0.3, look: DAY, draw: (t, u, k) => { world(t, { mirrors: null, dust: 0.6 }); return go(mix3([-0.62, 1.42, -0.95], [-0.55, 1.42, -0.82], esin(k)), [1.35, 1.24, 0.3], 44, t); } },
    { name: 'that chair', t0: said('8.3', 'and she sat') - 0.3, out: 1.4, look: DAY, draw: (t, u, k) => { world(t, { up: true, dust: 1.5 }); return go(mix3([0.72, 0.74, 1.75], [0.5, 0.72, 0.95], esin(k)), mix3([0.12, 0.72, -0.6], [0.16, 0.66, -0.6], k), 34, t); } },
    { name: 'the small light', t0: at('8.5') - 0.6, in: 0.8, out: 0.35, look: { ...GRADE.night, exposure: 1.9, bloom: 0.2, vig: 0.6 }, draw: (t, u, k) => { // the head comes round to us, and stays
      world(t, { light: 'night', k: 0.5, mirrors: null, down: false, scan: 'hall' }); h.scanner.set(t, true); h.scanner.head.rotation.y = -1.15 * (1 - esin(prog(t, at('8.5') + 1, YOU + 0.5))); return go(mix3([0.44, 1.47, 3.0], [0.39, 1.46, 2.45], esin(prog(t, at('8.5') - 0.6, YOU + 0.9))), [0.35, 1.38, 1.6], 30, t, 0.15); } },

    { name: 'the upstairs window', t0: at('8.8') - 0.35, in: 0.35, look: { ...GRADE.dusk, exposure: 1.65 }, draw: (t, u, k) => {
      world(t, { light: 'dusk', k: 0.4, out: true, up: true, itOn: 'upstairsWindow', emit: 0.05, dark: 0.2, rim: 1.2, mirrors: null }); it.group.position.set(-3.06, Y1, 3.1); const e = eio(prog(t, at('8.8') + 0.4, Q.recallWindow[0] + 0.9)); return go(mix3([0, 2.0, 16.6], [-2.75, 2.35, 9.3], e), mix3([0, 3.35, 0], [-3.0, 3.8, 4], e), lerp(42, 17, e), t, 0.25); } },
    { name: 'the mirror on the stairs', t0: Q.recallStairsMirror[0] - 0.12, look: { ...GRADE.dusk, exposure: 2.3 }, draw: (t, u, k) => {
      world(t, { light: 'dusk', k: 0.95, up: true, mirrors: ['stairs'], itOn: 'stairTop' }); const e = [-0.2, 2.12, -1.8], q = base.stairs; aimGlass('stairs', e, [-0.24, 4.02, -4.3], 0.05); const p = go(mix3(e, [-0.3, 2.2, -1.93], esin(k)), mix3(mix3([q.x, q.y, q.z], [-1.04, 2.72, -2.42], 0.6), [q.x, q.y, q.z], esin(k)), lerp(29, 23, esin(k)), t, 0.15); reflect('stairs', cam, 640, 1.15); return p; } },
    { name: 'the doorway', t0: Q.recallKitchenDoorway[0] - 0.12, look: GRADE.night, draw: (t, u, k) => {
      world(t, { light: 'night', k: lerp(0.55, 1, esin(prog(t, Q.recallKitchenDoorway[0] + 0.5, Q.recallKitchenDoorway[0] + 3.4))), table: true, mirrors: ['kitchenDoor', 'parlourDoor'], itOn: 'parlourDoor', scan: 'slow', dark: 0.75 }); if (!drawn) { drawn = true; T.update({ title: 'Position 8  Kitchen', selected: 8, count: 31, done: 30, battery: 19, clock: '20:10' }, null, null); }
      tab.screen.material.color.setScalar(0.85); h.scanner.set(t * 0.4, true); h.scanner.laser(t * 0.4, 0.2); const e = eio(prog(t, Q.recallKitchenDoorway[0] + 0.3, said('8.8', 'I put it') + 1.6)); go(mix3(T0.p, T1.p, e), mix3(T0.q, T1.q, e), lerp(46, 27, e), t, 0.4); return { passes: pass, look: { exposure: lerp(2.6, 3.7, e) } }; } },

    { name: 'nobody in the hallway', t0: at('8.9') - 0.3, look: NIGHT7, draw: (t, u, k) => still('flat', () => { F.set({ doorsOff: 4, mirrors: 7, chair: true, mess: 1, frontDoor: 1, light: 'night', light2: null, lightK: 0 }); return [[F.scene, aim7([-0.05, 1.42, 0.5], [0.02, 1.16, -5], 40)]]; }, lerp(1, 0.91, esin(k))) },
    { name: 'the road', t0: Q.itWalks[0] - 0.4, look: { exposure: 1.7, vig: 0.42, sat: 0.92 }, draw: (t, u, k) => { RD.update(t); return [[RD.scene, aim7([-0.35, 1.42, -6 - 0.8 * k], [0.75, 2.4, -40], 24)]]; } },
    { name: 'your door', t0: at('8.11') - 0.35, look: { exposure: 1.5, bloom: 0.18, vig: 0.5, grain: 0.04, sat: 0.9 }, draw: (t, u, k) => { const c = own.cam; c.fov = 42; c.position.set(-0.45, 1.1, 3.55); c.lookAt(0.12, 0.86, 0); c.updateProjectionMatrix(); return still('own', () => [[own.scene, c]], lerp(1, 0.94, esin(k))); } },

    { name: 'the empty chair', t0: at('8.12') - 0.4, look: DAY, draw: t => (t >= STOPS ? still('end', () => chairEnd(STOPS), 1, exact) : chairEnd(t)) }, // from "I did" nothing moves any more
    { name: 'black', t0: BLACK, look: { bloom: 0, grain: 0, fade: 0 }, draw: () => [[black, cam]] },
  ];
});
