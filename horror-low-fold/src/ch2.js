// Chapter 2, "No doors": last daylight. The house is looked at doorway by doorway, mirror by mirror, and then from the one place where it all lines up.
import { THREE, W, H, NAR, at, said, clamp, lerp, prog, eio, esin, eout } from './core.js';
import { runChapter } from './film.js';
import { makeHouse, GRADE, mix3 } from './house.js';
import { relight } from './interior.js';
import { makeCase, makeDoorStack } from './props.js';
import { makeBarnInterior } from './exterior.js';
import { SEAT_EYE, MIRRORS } from './plan.js';
import cues from './cues.json';

const Q = cues.chapters[2], DUR = NAR[2].dur, ALIGN = Object.fromEntries(MIRRORS.map((m, i) => [m.id, Q.mirrorsAlign[i]])), TURN = 0.42; // each mirror comes to rest on its cue
const V = (...a) => new THREE.Vector3(...a);

runChapter(2, async stage => {
  const h = makeHouse(stage), M = h.mirrors, R = stage.renderer, L = h.lights.dusk.light, cs = makeCase(); cs.group.position.set(-0.62, 0, 2.5); cs.group.rotation.y = 0.42; h.scene.add(cs.group); relight(cs.group);
  h.placeScanner(null); h.placeIt(null).torchOff(); const vis = { up: h.inn.upstairs, fUp: h.furniture.up, fDown: h.furniture.down, mirrors: M.group, chair: h.chair.group };

  // ---------- the day going: weaker and bluer through the chapter ----------
  const dayK = t => lerp(1.12, 0.66, Math.pow(prog(t, 0, DUR), 1.15)) * lerp(1, 0.78, esin(prog(t, 109, DUR))), blue = new THREE.Color('#7f95b8'), tmp = new THREE.Color();
  function day(t, k = 1) { h.light('dusk', t, dayK(t) * k); const b = 0.42 * prog(t, 20, DUR); for (const c of [L.color, L.groundColor]) { const l = (c.r + c.g + c.b) / 3; tmp.copy(blue).multiplyScalar(l / ((blue.r + blue.g + blue.b) / 3)); c.lerp(tmp, b); } }

  // ---------- pictures for the glass: shot once, on first use, always in the same light and with nobody in the house ----------
  const memo = new Map(), base = {}; for (const o of M.list) base[o.id] = [o.group.rotation.x, o.group.rotation.y, o.group.position.clone()];
  function place(id, dy = 0, dp = 0) { const o = M.byId[id], g = o.group; g.position.copy(base[id][2]); g.rotation.set(base[id][0] + dp, base[id][1] + dy, 0, 'YXZ'); g.updateMatrixWorld(true); o.normal.set(0, 0, 1).applyEuler(g.rotation); return o; }
  function still(fn) { // a calm copy of the house, whatever the shot has hidden
    const old = Object.fromEntries(Object.entries(vis).map(([k, o]) => [k, o.visible])), itV = h.it.group.visible, sw = M.list.map(o => o.group.visible); for (const k in vis) vis[k].visible = true; for (const o of M.list) o.group.visible = true; h.it.group.visible = false; cs.group.visible = true; h.inn.setDust(0, 0); h.light('dusk', 0, 1);
    const r = fn(); for (const k in vis) vis[k].visible = old[k]; M.list.forEach((o, i) => { o.group.visible = sw[i]; }); h.it.group.visible = itV; return r;
  }
  const un = id => M.byId[id].glass.material.userData.u;
  function shoot(id, eye, size, bounces = 0) { const o = M.byId[id]; o.rt = null; M.bake(h.scene, eye, [id], size, { bounces }); const t = o.rt ? o.rt.texture : null; o.rt = null; return t; }
  function pic(id, eye, size = 512, dy = 0, dp = 0, bounces = 0, withIt = null) { // the true reflection in mirror `id` for this eye
    const key = [id, eye, size, dy, dp, bounces, withIt].join('|'); if (!memo.has(key)) memo.set(key, still(() => { M.clear(); place(id, dy, dp); if (withIt) withIt(); const t = shoot(id, eye, size, bounces); place(id); return t; })); return memo.get(key);
  }
  // what a hall mirror shows by way of the mirrors upstairs: a picture taken from where the last bounce looks. far: { id: aligned } are the glasses inside the picture
  const vc = new THREE.PerspectiveCamera();
  function view(v, s, size, yaw, pitch, far, rt) {
    const [w, q] = s, k = size / Math.max(w, q); rt = rt || new THREE.WebGLRenderTarget(Math.round(w * k), Math.round(q * k), { type: THREE.HalfFloatType, samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    const e = V(...v.eye), d = V(...v.to).sub(e), a = Math.atan2(d.x, d.z) + yaw, p = Math.atan2(d.y, Math.hypot(d.x, d.z)) + pitch; vc.fov = v.fov; vc.aspect = w / q; vc.near = 0.05; vc.far = 60; vc.position.copy(e); vc.lookAt(e.x + Math.sin(a) * Math.cos(p), e.y + Math.sin(p), e.z + Math.cos(a) * Math.cos(p)); vc.updateProjectionMatrix(); vc.updateMatrixWorld(true);
    M.clear(); const hid = (v.hide || []).map(i => M.byId[i].group); hid.forEach(g => { g.visible = false; });
    for (const id in far || {}) { place(id, far[id] ? 0 : 0.42, far[id] ? 0 : 0.1); const t = shoot(id, v.eye, 256); if (t) { un(id).uRefl.value = t; un(id).uHas.value = 1; un(id).uGain.value = far[id] ? 1.7 : 0.5; } }
    const r0 = R.getRenderTarget(); R.setRenderTarget(rt); R.setClearColor(0, 1); R.clear(true, true, true); R.render(h.scene, vc); R.setRenderTarget(r0); hid.forEach(g => { g.visible = true; });
    for (const id in far || {}) place(id); M.clear(); return rt.texture;
  }
  const FAR = {
    frontDoorL: { eye: [-0.52, 1.35, -0.55], to: [-0.6, 2.75, -4.4], fov: 58, far: ['stairs', 'stairTop'] }, // up the stairs, to the glass at the top
    parlourDoor: { eye: [1.35, 1.5, 0.35], to: [3.75, 0.95, -4.2], fov: 62, far: ['parlour'] }, // the parlour, with its corners
    overDoor: { eye: [0.42, 4.05, -3.3], to: [0.2, 3.72, 2.0], fov: 44, far: ['bathDoor', 'backDoor', 'frontDoorUp', 'frontRoom'] }, // round the top of the stairs: the landing, its three glasses, the front bedroom
    frontDoorR: { eye: [1.75, 4.15, 0.25], to: [3.5, 3.15, -3.2], fov: 62, far: ['backRoom'] }, // the back bedroom
  };
  const farPic = (id, on, size = 640) => { const key = ['far', id, on.join(), size].join('|'); if (!memo.has(key)) memo.set(key, still(() => view(FAR[id], M.byId[id].size, size, 0, 0, Object.fromEntries(FAR[id].far.map(f => [f, on.includes(f)]))))); return memo.get(key); };

  const show = (id, tex, gain = 0.86) => { const u = un(id); u.uRefl.value = tex; u.uHas.value = tex ? 1 : 0; u.uGain.value = gain; };
  const SHOWN = ['kitchenDoor', 'parlourDoor', 'frontDoorL', 'frontDoorR', 'overDoor'];
  const OFF = { kitchenDoor: [0.62, 0.05], parlourDoor: [-0.55, 0.04], frontDoorL: [-0.4, 0.06], frontDoorR: [0.42, -0.1], overDoor: [0.5, 0.12] }; // out of true by this much before anybody sits down
  const live = {};
  function seatGlass(t, size = 512) { // the five mirrors in front of the chair at time t: out of true, sliding, or in line
    const g = dayK(t), wake = eio(prog(t, 86.3, 91.2)); // the pictures end up brighter than the hall they hang in
    for (const id of SHOWN) {
      const a = ALIGN[id], q = eio(prog(t, a - TURN, a)), e = 1 - q + Math.sin(prog(t, a, a + 0.5) * 9) * 0.035 * (1 - prog(t, a, a + 0.5)) * (t > a ? 1 : 0), [dy, dp] = OFF[id], moving = t > a - TURN && t < a + 0.5; let tex, w = 0;
      if (FAR[id]) { const on = FAR[id].far.filter(f => t >= ALIGN[f]), last = Math.max(a, ...on.map(f => ALIGN[f])); w = q * (0.55 + 0.45 * (on.length + 1) / (FAR[id].far.length + 1)); w += 0.25 * Math.exp(-Math.max(0, t - last) * 3) * q;
        if (moving) { live[id] = live[id] || new THREE.WebGLRenderTarget(Math.round(384 * M.byId[id].size[0] / Math.max(...M.byId[id].size)), Math.round(384 * M.byId[id].size[1] / Math.max(...M.byId[id].size)), { type: THREE.HalfFloatType, samples: 4 }); tex = still(() => view(FAR[id], M.byId[id].size, 384, dy * 2.2 * e, dp * 2 * e, null, live[id])); }
        else if (t <= a) { const key = 'off' + id; if (!memo.has(key)) memo.set(key, still(() => view(FAR[id], M.byId[id].size, 384, dy * 2.2, dp * 2, null))); tex = memo.get(key); } else tex = farPic(id, on, size); }
      else { w = q * (0.75 + 0.25 * prog(t, ALIGN.kitchen - 0.1, ALIGN.kitchen + 0.2));
        tex = moving ? still(() => { M.clear(); place(id, dy * e, dp * e); const o = M.byId[id]; if (live[id]) o.rt = live[id]; M.bake(h.scene, SEAT_EYE, [id], 384, { bounces: 0 }); live[id] = o.rt; o.rt = null; return live[id].texture; }) : t <= a ? pic(id, SEAT_EYE, 384, dy, dp) : pic(id, SEAT_EYE, size); }
      memo.set('t' + id, [tex, w, dy * e, dp * e]);
    }
    M.clear(); for (const id of SHOWN) { const [tex, w, dy, dp] = memo.get('t' + id); place(id, dy, dp); show(id, tex, g * lerp(0.62, lerp(1.0, 1.75, wake), w)); }
  }
  function aimGlass(id, eye, to, off = 0) { const o = M.byId[id], c = o.group.position.copy(base[id][2]).addScaledVector(o.wall, off), n = V(...eye).sub(c).normalize().add(V(...to).sub(c).normalize()).normalize(); o.group.rotation.set(-Math.asin(n.y), Math.atan2(n.x, n.z), 0, 'YXZ'); o.group.updateMatrixWorld(true); o.normal.copy(n); } // turned so that `eye` sees `to`
  function allTrue() { for (const o of M.list) place(o.id); }

  // ---------- what each shot needs to draw ----------
  function set(o = {}) { // everything a shot does not mention is hidden or at rest
    const d = { up: false, fUp: false, fDown: true, mirrors: true, chair: true, cs: true, dust: 0, only: null, ...o }; for (const k in vis) vis[k].visible = d[k]; cs.group.visible = d.cs; h.placeIt(null); for (const q of M.list) q.group.visible = !d.only || d.only.includes(q.id); M.brackets.visible = true; allTrue(); M.clear();
  }
  const UP = { up: true, fUp: true, fDown: false, chair: false, cs: false }, HALL = ['kitchenDoor', 'parlourDoor', 'frontDoorL', 'frontDoorR', 'overDoor'];
  const G = (e, x = {}) => ({ ...GRADE.dusk, exposure: e, ...x });
  const out = (cam, look) => ({ passes: [[h.scene, cam]], look });
  const seatK = t => lerp(1, 0.7, eio(prog(t, 86.3, 90.6))) * lerp(1, 1.12, prog(t, 104, 108)); // the hall sinks while the glass fills
  const near = (id, d, side = 0, up = 0) => { const o = M.byId[id], p = o.group.position, n = o.normal; return [p.x + n.x * d + n.z * side, p.y + n.y * d + up, p.z + n.z * d - n.x * side]; };
  const pos = id => M.byId[id].group.position.toArray();
  const mirrorLive = (id, t, cam, g = 1, size = 640) => { const o = M.byId[id]; un(id).uGain.value = 0.86 * g; o.rt = live['l' + id] || null; if (o.rt && Math.max(o.rt.width, o.rt.height) !== size) o.rt = null; M.liveReflection(h.scene, cam, id, { size, bounces: 0 }); live['l' + id] = o.rt; };

  const barn = makeBarnInterior(), stack = makeDoorStack(); stack.group.position.set(-0.1, 0, 0.62); barn.scene.add(stack.group); { const s = new THREE.SpotLight('#bfc4c6', 62, 12, 0.5, 0.9, 1.6); s.position.set(2.6, 2.7, 5.2); s.target.position.set(-0.2, 1.1, 0.5); barn.scene.add(s, s.target); } // light from the open barn door behind us
  const bc = barn.camera, barnCam = (p, q, f) => { bc.fov = f; bc.position.set(...p); bc.lookAt(...q); bc.updateProjectionMatrix(); return bc; };
  const eyeS = SEAT_EYE, T = id => pos(id);

  const STAIR_TO = [-0.13, 4.0, -4.3]; // IT stands just inside the edge of what this glass shows
  return [
    { name: 'hall', t0: 0, in: 1.5, draw: (t, u, k) => { set({ up: true, cs: true }); day(t); h.inn.setDust(t, 1.6); return out(h.aim(mix3([0.12, 1.5, 3.55], [0.06, 1.46, 2.75], esin(k)), mix3([-0.05, 1.12, -2], [-0.08, 1.2, -2], k), 50, t), G(2.3)); } },
    { name: 'case', t0: said('2.0', 'I put my case') - 0.35, draw: (t, u, k) => { set({ up: true }); day(t); h.inn.setDust(t, 1.4); return out(h.aim(mix3([-0.3, 0.5, 3.6], [0.05, 0.54, 3.42], esin(k)), [-0.46, 0.4, 0], 46, t), G(2.4)); } },
    { name: 'both sides', t0: at('2.1') - 0.4, draw: (t, u, k) => { set({ up: true, cs: false }); { const x = pic('kitchen', [0, 1.5, 1.7], 256); M.clear(); allTrue(); show('kitchen', x, 0.95); } day(t); h.inn.setDust(t, 1.4); return out(h.aim(mix3([-0.3, 1.5, 1.95], [0.25, 1.5, 1.5], esin(k)), [0.0, 1.22, -1.2], 58, t), G(2.3)); } },
    { name: 'hinge', t0: at('2.2') - 0.35, draw: (t, u, k) => { set({ cs: false, chair: false }); day(t); const q = eio(prog(t, 18.4, 21.6)); return out(h.aim(mix3(mix3([2.15, 1.55, 0.62], [1.58, 1.70, 0.0], q), [1.55, 1.71, -0.03], prog(t, 21, 23)), mix3([1.1, 1.42, -0.12], [1.16, 1.725, -0.33], q), lerp(44, 26, q), t, 0.4), G(lerp(2.3, 3.0, q))); } },
    { name: 'doorways', t0: said('2.3', 'But every door') - 0.25, draw: (t, u, k) => { set({ cs: false }); day(t); return out(h.aim(mix3([-2.9, 1.5, 0.22], [-1.45, 1.46, 0.12], esin(k)), [3, 1.15, 0.05], 46, t), G(2.25)); } },
    { name: 'landing', t0: said('2.3', 'Both bedrooms') - 0.2, draw: (t, u, k) => { set({ ...UP, only: ['bathDoor', 'backDoor', 'frontDoorUp'] }); const px = ['bathDoor', 'backDoor', 'frontDoorUp'].map(id => [id, pic(id, [0.48, 4.1, -3.1], 256, 0.3, 0.1)]); allTrue(); M.clear(); for (const [id, x] of px) { place(id, 0.3, 0.1); show(id, x, 0.9); } day(t); return out(h.aim(mix3([0.5, 4.1, -3.3], [0.46, 4.1, -2.95], k), [0.12, 3.72, 1.5], 58, t), G(2.25)); } },
    { name: 'barn', t0: at('2.3') + 10.1, draw: (t, u, k) => { barn.update(t); const q = eio(clamp(k * 1.05)); return { passes: [[barn.scene, barnCam(mix3([1.2, 1.4, 5.0], [0.55, 1.35, 3.1], q), mix3([-0.05, 1.05, 0], [-0.3, 1.15, 0.3], q), 38)]], look: { exposure: 1.6 } }; } },
    { name: 'chalk', t0: said('2.3', 'The chalk was') - 0.2, draw: (t, u, k) => { barn.update(t); return { passes: [[barn.scene, barnCam(mix3([-0.15, 1.5, 1.95], [-0.32, 1.5, 1.9], k), mix3([-0.42, 1.45, 0.5], [-0.62, 1.45, 0.5], k), 30)]], look: { exposure: 1.6 } }; } },
    { name: 'front door', t0: at('2.4') - 0.3, draw: (t, u, k) => { set({ only: HALL, cs: false, chair: false, fDown: false }); const e = [0.12, 1.42, 0.9]; const px = HALL.map(id => [id, pic(id, e, 256, ...OFF[id])]); allTrue(); M.clear(); for (const [id, x] of px) { place(id, ...OFF[id]); show(id, x, 0.86 * lerp(0.7, 1.25, esin(prog(t, 42, 44)))); } day(t); return out(h.aim(mix3(e, [0.08, 1.42, 1.25], esin(k)), [0, 1.3, 3.8], 46, t), G(2.3)); } },
    { name: 'first mirror', t0: at('2.5') - 0.3, draw: (t, u, k) => { set({ only: ['kitchenDoor'], up: false }); const cam = h.aim(mix3([0.42, 1.52, 0.05], [0.12, 1.55, 0.2], esin(k)), T('kitchenDoor'), 34, t); day(t); mirrorLive('kitchenDoor', t, cam, 1.1); return out(cam, G(2.2)); } },
    { name: 'corners', t0: at('2.6') - 0.2, draw: (t, u, k) => { set({ only: HALL, cs: false }); const cam = h.aim(mix3([-0.45, 1.5, 0.4], [-0.3, 1.52, 0.75], esin(k)), [0.42, 1.62, 3.4], 40, t); const e = [-0.38, 1.51, 0.55], px = ['parlourDoor', 'frontDoorL', 'frontDoorR', 'overDoor'].map(id => [id, pic(id, e, 512, ...OFF[id])]); allTrue(); M.clear(); for (const [id, x] of px) { place(id, ...OFF[id]); show(id, x, 1.0); } day(t); return out(cam, G(2.3)); } },
    { name: 'bracket', t0: said('2.6', 'They were screwed') - 0.2, draw: (t, u, k) => { set({ only: ['parlourDoor', 'parlour', 'frontDoorR'], cs: false }); const px = ['parlour', 'frontDoorR'].map(id => [id, pic(id, [0.36, 1.46, -0.07], 256)]); M.clear(); allTrue(); for (const [id, x] of px) show(id, x, 0.95); place('parlourDoor', -0.2, 0.05); const cam = h.aim(mix3([0.38, 1.30, -0.12], [0.34, 1.62, -0.02], esin(k)), mix3([1.0, 1.36, 0.7], [1.0, 1.60, 0.72], esin(k)), 32, t); day(t); mirrorLive('parlourDoor', t, cam, 1.1); return out(cam, G(2.4)); } },
    { name: 'shaving', t0: said('2.6', 'Shaving') - 0.2, draw: (t, u, k) => { set({ ...UP, only: ['stairTop'] }); const cam = h.aim(mix3([-0.05, 4.14, -3.95], [-0.1, 4.14, -4.05], k), T('stairTop'), 30, t, 0.4); day(t); mirrorLive('stairTop', t, cam, 1.1); return out(cam, G(2.2)); } },
    { name: 'stairs mirror', t0: said('2.6', 'Dressing') - 0.15, draw: (t, u, k) => { set({ up: true, fUp: true, only: ['stairs'], cs: false }); h.placeIt('stairTop'); const e = [-0.2, 2.12, -1.8]; aimGlass('stairs', e, STAIR_TO, 0.05); const cam = h.aim(mix3(e, [-0.23, 2.14, -1.83], k), mix3(T('stairs'), [-1.04, 2.72, -2.42], 0.6), 29, t, 0.15); day(t); mirrorLive('stairs', t, cam, 1.15); return out(cam, G(2.3)); } },
    { name: 'wing mirror', t0: said('2.6', 'A wing') - 0.15, draw: (t, u, k) => { set({ ...UP, only: ['backDoor'] }); const cam = h.aim(mix3([0.3, 4.12, -0.85], [0.36, 4.13, -0.75], k), T('backDoor'), 28, t, 0.4); day(t); mirrorLive('backDoor', t, cam, 1.1); return out(cam, G(2.2)); } },
    { name: 'no face', t0: said('2.6', 'I counted') - 0.2, draw: (t, u, k) => { set({ only: ['parlour'] }); const cam = h.aim(near('parlour', lerp(1.35, 0.8, esin(k)), 0.12, 0.02), pos('parlour'), 34, t, 0.5); day(t); mirrorLive('parlour', t, cam, 1.15, 900); return out(cam, G(2.2)); } },
    { name: 'the chair', t0: at('2.7') - 0.4, draw: (t, u, k) => { set({ up: true, cs: false, only: HALL }); day(t); h.inn.setDust(t, 1.6); return out(h.aim(mix3([0.3, 1.02, 2.6], [0.27, 0.98, 2.1], esin(k)), [0.12, 0.72, -0.6], 36, t), G(2.2)); } },
    { name: 'cushion', t0: said('2.8', 'An ordinary') - 0.2, draw: (t, u, k) => { set({ cs: false, only: [] }); M.brackets.visible = false; day(t); return out(h.aim(mix3([0.98, 1.18, 0.45], [0.72, 1.08, 0.35], esin(k)), mix3([0.17, 0.62, -0.62], [0.18, 0.52, -0.6], esin(k)), 34, t, 0.5), G(2.3)); } },
    { name: 'pale boards', t0: said('2.8', 'The floorboards') - 0.2, draw: (t, u, k) => { set({ cs: false, only: [] }); M.brackets.visible = false; day(t); return out(h.aim(mix3([-0.55, 0.98, 1.0], [-0.3, 0.95, 1.05], esin(k)), [0.18, 0.18, -0.3], 38, t, 0.5), G(2.3)); } },
    { name: 'sitting down', t0: at('2.9') - 0.35, draw: (t, u, k) => {
      const s = eio(prog(t, 83.2, Q.sitDown[0] + 0.15)), y = lerp(-2.72, -0.07, s), p = lerp(-0.42, 0.1, esin(prog(t, 83.1, 85.7))), e = [lerp(0.5, eyeS[0], s), lerp(1.62, eyeS[1], eio(prog(t, 84.1, Q.sitDown[0] + 0.1))) - 0.02 * Math.exp(-Math.max(0, t - Q.sitDown[0]) * 5) * (t > Q.sitDown[0] ? 1 : 0), lerp(0.62, eyeS[2], eio(prog(t, 83.5, Q.sitDown[0])))];
      set({ up: true, chair: t < 84.6, cs: false, only: HALL }); seatGlass(t); cs.group.visible = true; day(t, seatK(t));
      return out(h.aim(e, [e[0] + Math.sin(y), e[1] + Math.tan(p), e[2] + Math.cos(y)], 60, t, lerp(0.8, 0.25, s)), G(2.6, { bloom: 0.2 })); } },
    { name: 'the house lines up', t0: 87.56, draw: (t, u, k) => { set({ up: true, chair: false, cs: false, only: HALL }); seatGlass(t, 640); cs.group.visible = true; day(t, seatK(t)); return out(h.aim(eyeS, [0.03, 1.79, 3.6], lerp(27.5, 24, esin(k)), t, 0.15), G(2.65, { bloom: 0.2 })); } },
    ...[['kitchen glass', at('2.11') - 0.3, 'kitchenDoor', [13, 9], [0.02, -0.045], [0.0, 0.06], t => [eio(prog(t, 93.6, 95.2)), eio(prog(t, 91.4, 93.6))]], ['parlour glass', said('2.11', 'I could see the parlour') - 0.25, 'parlourDoor', [17, 14], [-0.05, 0.02], [0.02, -0.01], t => { const q = esin(prog(t, 95.8, 99.2)); return [q, q]; }]].map(([name, t0, id, fov, a, b, path]) => ({ name, t0, draw: (t, u, k) => {
      set({ up: true, chair: false, cs: false, only: HALL }); seatGlass(Math.max(t, 91.3), 1024); cs.group.visible = true; day(t, 0.72); const p = T(id), q = path(t), o = mix3([...a, 0], [...b, 0], q[0]); return out(h.aim(eyeS, [p[0] + o[0], p[1] + o[1], p[2]], lerp(...fov, q[1]), t, 0.12), G(2.55, { bloom: 0.2 })); } })),
    { name: 'stairs glass, landing glass', t0: said('2.11', 'I could see up the') - 0.25, draw: (t, u, k) => { set({ up: true, chair: false, cs: false, only: HALL }); seatGlass(Math.max(t, 91.3), 1024); cs.group.visible = true; day(t, 0.72);
      const a = T('frontDoorL'), b = T('overDoor'), c = T('frontDoorR'), q1 = eio(prog(t, 100.35, 101.5)), q2 = eio(prog(t, 102.35, 103.4)), p = mix3(mix3(a, b, q1), c, q2); return out(h.aim(eyeS, p, lerp(lerp(11.5, 10, q1), 10.5, q2), t, 0.12), G(2.55, { bloom: 0.2 })); } },
    { name: 'every room at once', t0: said('2.11', 'Every room') - 0.25, draw: (t, u, k) => { set({ up: true, chair: false, cs: false, only: HALL }); seatGlass(Math.max(t, 91.3)); cs.group.visible = true; day(t, 0.72); return out(h.aim(eyeS, [eyeS[0] - 0.075, eyeS[1] + 0.14, eyeS[2] + 1], lerp(52, 55, esin(k)), t, 0.25), G(2.55, { bloom: 0.2 })); } },
    { name: 'burglars', t0: at('2.12') - 0.3, draw: (t, u, k) => { set({ up: true, chair: false, cs: false, only: HALL }); const p = pic('overDoor', [0.1, 1.45, 2.2], 256); M.clear(); allTrue(); show('frontDoorL', farPic('frontDoorL', FAR.frontDoorL.far, 640), dayK(t) * 1.25); show('overDoor', p, 0.8); day(t, 0.95); return out(h.aim(mix3([0.2, 1.46, 1.75], [0.1, 1.44, 2.05], esin(k)), mix3([-0.44, 1.32, 3.7], [-0.54, 1.34, 3.7], esin(k)), 36, t), G(3.1)); } },
    { name: 'the chair, from behind', t0: said('2.12', 'I thought it was sad') - 0.25, draw: (t, u, k) => { set({ up: true, cs: false, only: HALL }); const px = HALL.map(id => [id, FAR[id] ? farPic(id, FAR[id].far, 384) : pic(id, SEAT_EYE, 384)]); allTrue(); M.clear(); for (const [id, x] of px) show(id, x, 1.05); day(t, lerp(1, 0.62, esin(prog(t, 117, DUR)))); return out(h.aim(mix3([0.6, 1.3, -3.25], [0.55, 1.24, -2.75], esin(k)), [0.12, 0.74, 0], 43, t), G(2.95)); } },
  ];
});
