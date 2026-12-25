// Chapter 5, the notebook: the flask rolls to the chair, the pages by torchlight, the lines of sight, the scanner in the parlour, and then the beeps.
import { THREE, W, H, at, end, said, clamp, lerp, prog, eio, esin, eout, env, PI } from './core.js';
import { runChapter } from './film.js';
import { makeHouse, GRADE, mix3 } from './house.js';
import { relight } from './interior.js';
import { makeFlask, makeCase, Kit, K } from './props.js';
import { makeNotebook, strokeText } from './notebook.js';
import { loadScans, makeHouseCloud } from './scan.js';
import { ROOMS, MIRRORS, SEAT_EYE, IT_AT, SCANS, Y0, Y1 } from './plan.js';
import cues from './cues.json';

const Q = cues.chapters[5], V = (x, y, z) => new THREE.Vector3(x, y, z), BEEP = Q.beeps[0], STOP = Q.whirr[0][1];
const [DRAW0, DRAW1] = Q.sightLines[0], TURN = Q.pageTurn, CHAIR = [0.2, 0, -0.6];

// ---------- depth of field: the scene goes to its own picture with depth, a half-size disc blur, then one quad for the stage ----------
function makeDof(stage) {
  const S = window.SCALE || 1, w = Math.round(W * S), h = Math.round(H * S), R = stage.renderer, o = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
  const full = new THREE.WebGLRenderTarget(w, h, { ...o, samples: 4, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) }), half = [0, 1].map(() => new THREE.WebGLRenderTarget(w >> 1, h >> 1, { ...o, depthBuffer: false }));
  const u = { s: { value: full.texture }, d: { value: full.depthTexture }, b: { value: null }, px: { value: new THREE.Vector2(1 / w, 1 / h) }, nf: { value: new THREE.Vector2() }, F: { value: 1 }, A: { value: 8 }, M: { value: V(20, 20, 0) } };
  const vs = 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }', head = `uniform sampler2D s, d, b; uniform vec2 px, nf; uniform float F, A; uniform vec3 M; varying vec2 v;
    float coc(vec2 q){ float z = texture2D(d, q).x * 2. - 1.; z = 2. * nf.x * nf.y / (nf.y + nf.x - z * (nf.y - nf.x)); return clamp(A * (z - F) / z, -M.x, M.y); }`; // signed radius in 1080p pixels: < 0 in front of the focus
  const mat = f => new THREE.ShaderMaterial({ uniforms: u, vertexShader: vs, fragmentShader: head + f, depthTest: false, depthWrite: false });
  const mDown = mat(`void main(){ vec3 c = vec3(0.); float w = 0., m = 0., a = 1e3; for (int i = 0; i < 4; i++) { vec2 q = v + (vec2(i & 1, i >> 1) - .5) * px; float k = coc(q); vec3 e = min(texture2D(s, q).rgb, vec3(12.)); float g = .02 + abs(k); c += e * g; w += g; if (k < a) a = k; m += k * .25; } gl_FragColor = vec4(c / w, a < -1. ? a : m); }`);
  const mBlur = mat(`void main(){ vec4 o = texture2D(b, v); float r0 = max(abs(o.a), 0.), R = ${'max(r0, M.x * M.z)'}; vec3 c = o.rgb; float w = 1., near = step(o.a, 0.) * r0; vec2 asp = px * ${(h / 1080).toFixed(5)};
    if (R > .6) for (int i = 1; i <= 26; i++) { float f = sqrt(float(i) / 26.), a = float(i) * 2.399963; vec4 e = texture2D(b, v + vec2(cos(a), sin(a)) * f * R * asp); float er = abs(e.a); if (e.a > o.a) er = min(er, r0); float k = smoothstep(f * R - 1.2, f * R + .6, er); c += e.rgb * k; w += k; if (e.a < 0.) near = max(near, k * er); } gl_FragColor = vec4(c / w, near); }`);
  const mOut = mat(`void main(){ vec3 c = texture2D(s, v).rgb; vec4 e = texture2D(b, v); float k = max(abs(coc(v)), e.a); gl_FragColor = vec4(mix(c, e.rgb, smoothstep(.7, 2.6, k)), 1.); }`);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mDown), qs = new THREE.Scene(), qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); quad.frustumCulled = false; qs.add(quad);
  const out = new THREE.Mesh(quad.geometry, mOut), os = new THREE.Scene(); out.frustumCulled = false; os.add(out);
  let last = null; return (scene, cam, { key = null, focus = 1, amount = 10, near = 22, far = 22, spread = 0 } = {}) => { // amount: blur radius of something infinitely far away, in 1080p pixels; spread 0..1: let things in front bleed over sharp ones
    if (key && key === last) return [os, qc]; last = key; // a frame in which nothing moves is drawn once
    R.setRenderTarget(full); R.setClearColor(0, 1); R.clear(true, true, true); R.render(scene, cam);
    u.nf.value.set(cam.near, cam.far); u.F.value = focus; u.A.value = amount; u.M.value.set(near, far, spread);
    quad.material = mDown; R.setRenderTarget(half[0]); R.render(qs, qc); u.b.value = half[0].texture; quad.material = mBlur; R.setRenderTarget(half[1]); R.render(qs, qc); u.b.value = half[1].texture;
    return [os, qc];
  };
}

// ---------- lines of sight ----------
function sightLines() {
  const M = Object.fromEntries(MIRRORS.map(m => [m.id, m])), seg = [], S = SEAT_EYE, add = (a, b, t0, d, g) => seg.push([a, b, t0, d, g]);
  const t = k => lerp(DRAW0, DRAW1, k), T = {}; // when the line reaches each mirror
  const hop = (from, id, k, d = 1.5) => { const a = from ? M[from].p : S; const t0 = from ? Math.max(t(k), T[from]) : t(k); add(a, M[id].p, t0, d, 1); T[id] = t0 + d; };
  hop(null, 'kitchenDoor', 0); hop(null, 'parlourDoor', 0.05); hop(null, 'frontDoorL', 0.12); hop(null, 'frontDoorR', 0.17); hop(null, 'overDoor', 0.22);
  hop('kitchenDoor', 'kitchen', 0.3, 1.7); hop('parlourDoor', 'parlour', 0.33, 1.7); hop('frontDoorL', 'stairs', 0.38, 1.7); hop('stairs', 'stairTop', 0.5, 1.2);
  hop('stairTop', 'backDoor', 0.57, 1.3); hop('stairTop', 'bathDoor', 0.59, 1.3); hop('stairTop', 'frontDoorUp', 0.61, 1.3); hop('backDoor', 'backRoom', 0.66, 1.2); hop('frontDoorUp', 'frontRoom', 0.68, 1.4);
  const fan = (id, room, k, d = 1.6) => { const [x0, x1, z0, z1, y] = ROOMS[room], p = M[id].p; [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].forEach(([x, z], i) => { const c = [x + (x === x0 ? 0.05 : -0.05), y + 0.03, z + (z === z0 ? 0.05 : -0.05)]; if (Math.hypot(c[0] - p[0], c[2] - p[2]) > 0.8) add(p, c, Math.max(t(k), T[id]) + i * 0.22, d, 0.55); }); };
  fan('kitchen', 'kitchen', 0.5); fan('parlour', 'parlour', 0.54); fan('stairTop', 'landing', 0.7); fan('backRoom', 'back', 0.76); fan('bathDoor', 'bath', 0.79); fan('frontRoom', 'front', 0.83); fan('overDoor', 'hall', 0.44);
  const n = seg.length, P = new Float32Array(n * 12), D = new Float32Array(n * 12), X = new Float32Array(n * 16), ix = [];
  seg.forEach(([a, b, t0, d, g], i) => { for (let j = 0; j < 4; j++) { const e = j >> 1; P.set(e ? b : a, (i * 4 + j) * 3); D.set([b[0] - a[0], b[1] - a[1], b[2] - a[2]], (i * 4 + j) * 3); X.set([j & 1 ? 1 : -1, t0 + e * d, g, e], (i * 4 + j) * 4); } const o = i * 4; ix.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); });
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('aD', new THREE.BufferAttribute(D, 3)); geo.setAttribute('aX', new THREE.BufferAttribute(X, 4)); geo.setIndex(ix);
  const u = { uT: { value: 0 }, uK: { value: 1 }, uW: { value: 3.2 }, uC: { value: new THREE.Color('#E6EEF2') } };
  const mat = new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: `attribute vec3 aD; attribute vec4 aX; uniform float uW; varying vec4 v; void main(){ v = aX; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.), q = projectionMatrix * modelViewMatrix * vec4(position + aD * .01, 1.); vec2 d = (q.xy / q.w - p.xy / p.w) * vec2(16. / 9., 1.); d = normalize(d + 1e-7); p.xy += vec2(-d.y, d.x) * vec2(9. / 16., 1.) * aX.x * uW / 540. * p.w; gl_Position = p; }`,
    fragmentShader: `uniform float uT, uK; uniform vec3 uC; varying vec4 v; void main(){ if (v.y > uT) discard; float a = exp(-v.x * v.x * 5.), h = exp(-(uT - v.y) * 2.6); gl_FragColor = vec4(uC * a * v.z * uK * (.34 + 1.5 * h), 1.); }` });
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = 20; mesh.name = 'sightLines';
  return { mesh, set(T0, k = 1, width = 3.2) { u.uT.value = T0; u.uK.value = k; u.uW.value = width; mesh.visible = k > 0; } };
}

// ---------- a turning leaf ----------
function makeLeaf(front, back, pw, ph, h) { // front: material seen while it lies on the right; back: seen when it lies on the left
  const N = 26, group = new THREE.Group(), geo = [0, 1].map(b => { const g = new THREE.BufferGeometry(), ix = []; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((N + 1) * 6), 3)); const uv = []; for (let i = 0; i <= N; i++) { const u = i / N; for (const e of [0, 1]) uv.push(b ? 1 - u : u, e ? 0 : 1); if (i < N) { const a = i * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } } g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2)); g.setIndex(ix); return g; });
  front.side = THREE.FrontSide; back.side = THREE.BackSide; geo.forEach((g, b) => { const m = new THREE.Mesh(g, b ? back : front); m.castShadow = !b; m.receiveShadow = true; m.frustumCulled = false; group.add(m); });
  return { group, set(k) { // 0: flat on the right, 1: flat on the left
    group.visible = k > 0.002 && k < 0.998; if (!group.visible) return; const th = k * PI, lift = Math.sin(th); let x = 0, y = h; const ds = pw / N;
    for (let i = 0; i <= N; i++) { const q = i / N, a = clamp(th + 1.25 * lift * (q - 0.45) * (k < 0.5 ? 1 : 0.7), 0, PI); if (i) { x += Math.cos(a) * ds; y += Math.sin(a) * ds; } for (const g of geo) for (const e of [0, 1]) g.attributes.position.setXYZ(i * 2 + e, x, Math.max(y, h) + 0.0012, (e ? 1 : -1) * ph / 2); }
    for (const g of geo) { g.attributes.position.needsUpdate = true; g.computeVertexNormals(); } } };
}
// the date at the top of the copied page, in the same pen: drawn on a skin over the page
function dateSkin(page) {
  const s = 12, c = document.createElement('canvas'); c.width = 148 * s; c.height = 210 * s; const x = c.getContext('2d'); x.strokeStyle = x.fillStyle = '#fff'; x.lineCap = x.lineJoin = 'round';
  for (const st of strokeText('Nov. 12th, 1994', { size: 2.5, seed: 77 })) for (let j = 1; j < st.length; j++) { x.lineWidth = st[j].w * 0.5 * s; x.beginPath(); x.moveTo((92 + st[j - 1].x) * s, (27.2 - st[j - 1].y) * s); x.lineTo((92 + st[j].x) * s, (27.2 - st[j].y) * s); x.stroke(); }
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.045, 0.045, 0.08), roughness: 0.6, transparent: true, alphaMap: t, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, opacity: 0.95, depthWrite: false }); m.customProgramCacheKey = () => 'ch5-date';
  const k = new THREE.Mesh(page.geometry, m); k.name = 'date'; k.receiveShadow = true; k.renderOrder = 2; page.parent.add(k);
}

runChapter(5, async stage => {
  await loadScans(['house']);
  const h = makeHouse(stage), { scene, inn, chair, it, cam, torch, scanner, mirrors } = h, dof = makeDof(stage);
  for (const s of ['downstairs', 'upstairs']) if (!h.furniture[s === 'downstairs' ? 'down' : 'up']) throw new Error(s);
  const add = o => { scene.add(o); relight(o); return o; };
  // ----- the flask and its way to the chair leg
  const flask = makeFlask(); add(flask.group);
  { const pad = new THREE.Mesh(new THREE.CircleGeometry(0.0388, 48).rotateX(PI / 2), new THREE.MeshStandardMaterial({ color: '#0b0b0c', roughness: 0.95, metalness: 0 })); pad.position.y = -0.0008; flask.inner.add(pad); } // dark rubber base: bare steel glared like a lamp in the torch beam
  const LEG = V(0.2 - 0.192, 0, -0.6 + 0.186), START = V(-2.16, 0, 0.3), dir = LEG.clone().sub(START).setY(0).normalize(), GOAL = LEG.clone().addScaledVector(dir, -(flask.radius + 0.0165)), LEN = GOAL.distanceTo(START), HEAD = Math.atan2(dir.x, dir.z) + PI / 2, [R0, R1] = Q.flaskRoll[0], HIT = Q.flaskStops[0];
  const run = t => { // metres rolled: a slide after the fall, then slower and slower, and it still has a little speed left when it meets the leg
    if (t < R0) return 0.16 * eout(prog(t, 0.55, R0 + 0.9)) * 1.0; const a = 0.16 * eout(prog(R0, 0.55, R0 + 0.9)), k = prog(t, R0, HIT); return a + (LEN - a) * (1 - Math.pow(1 - k, 1.75) * 0.93 - 0.07 * (1 - k)) + 0.012 * Math.sin(k * 21) * k * (1 - k) * 2; };
  const flaskP = t => START.clone().addScaledVector(dir, run(t));
  function putFlask(t) { const FALL = 0.55, s = run(t), p = START.clone().addScaledVector(dir, s); let y = 0, tilt = 0;
    if (t < FALL) { const q = prog(t, 0.16, FALL); y = 0.75 * (1 - q * q); tilt = (1 - q) * 1.1; p.addScaledVector(dir, -0.2 * (1 - q)); } else { let a = FALL, d = 0.31, g = 0.085; for (let i = 0; i < 4; i++) { if (t < a + d) { const q = (t - a) / d; y = g * 4 * q * (1 - q); tilt = 0.32 * g / 0.085 * Math.sin(q * PI) * (i % 2 ? -1 : 1); break; } a += d; d *= 0.62; g *= 0.4; } }
    flask.lay([p.x, y, p.z], HEAD + 0.22 * (1 - prog(s, 0.1, LEN * 0.8)) * Math.sin(1 + s * 1.6), s / flask.radius); flask.group.rotation.x = tilt; }
  const cs = makeCase(); cs.group.position.set(-0.62, 0, 2.5); cs.group.rotation.y = 0.42; add(cs.group); // where chapter 2 put it down
  // ----- the book on the seat, open at one place or another
  const books = {}, B = new THREE.Group(); B.position.set(0.2, 0.49, -0.585); B.rotation.y = 0.07; scene.add(B);
  for (const n of ['log', 'first', 'end']) { books[n] = makeNotebook({ page: n }); books[n].group.visible = false; B.add(books[n].group); } dateSkin(books.first.right.getObjectByName('pageRight') || books.first.group.getObjectByName('pageRight'));
  const spare = (p, side) => makeNotebook({ page: p }).group.getObjectByName(side).material, [pw, ph] = books.log.size;
  const leaves = { on: makeLeaf(spare('end', 'pageLeft'), spare('end', 'pageLeft'), pw, ph, 0.0125), back: makeLeaf(spare('first', 'pageRight'), spare('last', 'pageLeft'), pw, ph, 0.0185), on2: makeLeaf(spare('log', 'pageLeft'), spare('log', 'pageLeft'), pw, ph, 0.0125), on3: makeLeaf(spare('log', 'pageLeft'), spare('last', 'pageLeft'), pw, ph, 0.0125) };
  for (const k in leaves) { leaves[k].set(0); B.add(leaves[k].group); } relight(B);
  const pt = (n, xmm, ymm) => { const p = V((xmm - 0) / 1000, 0.012, ymm / 1000 - ph / 2); const L = books[n].current; p.y = L.pageCenter.y; return p; }, W3 = v => B.localToWorld(v.clone());
  const row = i => 21 + (i + 1) * 6.6 - 1.2; // height of a written line on the page, in mm
  // ----- a torch that lies on the boards
  const tk = new Kit(501), MTL = { c: new THREE.Color('#17181a'), r: 0.42, m: 0.7, k: K.metal, w: 0.5 }, RIM = { c: new THREE.Color('#6d7073'), r: 0.3, m: 1, k: K.metal, w: 0.4 };
  tk.lathe([[1e-4, 0], [0.013, 0], [0.0145, 0.002], [0.0145, 0.1], [0.0155, 0.104], [0.0155, 0.112], [0.021, 0.128], [0.0215, 0.146], [0.0195, 0.1465], [0.0185, 0.142]], MTL, [0, 0, 0], { seg: 40 }).lathe([[0.0212, 0.1405], [0.0222, 0.142], [0.0222, 0.146], [0.0205, 0.148], [0.0195, 0.146]], RIM, [0, 0, 0], { seg: 40 });
  const tBody = new THREE.Group(), lamp = new THREE.Mesh(new THREE.CircleGeometry(0.0185, 28), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 7.6, 5.2), side: THREE.DoubleSide })); const tm = tk.build('torchBody'); tm.castShadow = false; tBody.add(tm); lamp.rotation.x = -PI / 2; lamp.position.y = 0.143; tBody.add(lamp); add(tBody);
  const LAMP = V(0.6, 0.0225, 1.2), LAY = V(0.02, 0, -1).normalize(); tBody.position.copy(LAMP).addScaledVector(LAY, -0.143); tBody.quaternion.setFromUnitVectors(V(0, 1, 0), LAY); tBody.visible = false;
  // ----- the dust house and the lines
  const lines = sightLines(); scene.add(lines.mesh); const dust = makeHouseCloud({ size: 0.011, glow: 0.8 }), dustS = new THREE.Scene(), lines2 = sightLines(); dustS.add(dust.object, lines2.mesh);

  // ----- one switchboard, so that every frame sets everything
  function world({ t, night = 1, itOn = null, book = null, scan = null, up = false, ceil = true, furn = true, rooms = true, mirrorsOn = true, mirrorTurn = 1, lineK = 0, prop = false, notebook = false, prepass = true }) {
    h.light('night', t, night).torchOff().placeIt(itOn).placeScanner(scan); inn.group.visible = rooms; inn.upstairs.visible = up; inn.ceilings.down.visible = ceil; h.furniture.up.visible = up; h.furniture.down.children.forEach(o => { if (o !== chair.group) o.visible = furn; }); for (const p of inn.prepass) p.visible = prepass;
    mirrors.group.visible = mirrorsOn; if (mirrorTurn !== world.m) { mirrors.turnAll(mirrorTurn); world.m = mirrorTurn; } cs.group.visible = rooms && furn; chair.setNotebook(notebook); chair.group.visible = true; flask.group.visible = true; putFlask(t);
    for (const n in books) books[n].group.visible = n === book; for (const k in leaves) leaves[k].set(0); lines.set(t, lineK); tBody.visible = prop; scanner.laserMesh.visible = false; torch.light.angle = 0.62; return world; }
  const view = (p, q, fov, near = 0.03, far = 40, roll = 0) => { cam.fov = fov; cam.near = near; cam.far = far; cam.position.set(...(p.toArray ? p.toArray() : p)); cam.up.set(0, 1, 0); cam.lookAt(...(q.toArray ? q.toArray() : q)); if (roll) cam.rotateZ(roll); cam.updateProjectionMatrix(); cam.updateMatrixWorld(true); return cam; };
  const drift = (t, a, s = 0) => V((Math.sin(t * 0.53 + s) + 0.4 * Math.sin(t * 1.27 + s * 2)) * a, (Math.sin(t * 0.71 + s * 1.7) + 0.35 * Math.sin(t * 1.61 + s)) * a * 0.8, Math.sin(t * 0.43 + s * 0.6) * a * 0.7);
  /** close on the page: look at (x, y) mm on the right page of book n, from off = [right, up, towards the reader] metres; lit = [x, y] mm where the torch points, from = direction the light comes from, dist = how far away it is held, ang = width of its cone, lux = brightness of the spot */
  function page(t, n, [x, y], off, { fov = 26, lit = [x, y], from = [-0.2, 0.13, 0.12], lux = 1, dist = 0.45, ang = 0.34, night = 0.8, sway = 0.0005, blur = 26, focus = null, rooms = false, roll = 0, opt = {}, glow = 0.35 } = {}) {
    world({ t, night, book: n, rooms, furn: rooms, mirrorsOn: false, ...opt }); const a = pt(n, x, y), q = W3(a), p = W3(a.clone().add(V(...off))).add(drift(t, sway, 1)); view(p, q, fov, 0.02, 30, roll);
    const l = pt(n, lit[0], lit[1]), w = drift(t, sway * 1.6, 7); const d = V(...from).normalize(); torch.light.angle = ang; torch.set(W3(l.clone().addScaledVector(d, dist)).add(w), W3(l).add(w), lux * 0.021 * Math.pow(dist, 1.7) / d.y, t); torch.glow.intensity *= glow; torch.beam.visible = false; torch.group.children.forEach(o => { if (o.isPoints) o.visible = false; });
    const F = focus ? W3(pt(n, focus[0], focus[1])) : q, f = F.clone().sub(p).dot(V(0, 0, -1).applyQuaternion(cam.quaternion)); return { f, pass: (o = {}) => [dof(scene, cam, { focus: f, amount: blur, near: 26, far: 30, ...o })] }; }
  const step = (t, stops) => { let v = stops[0][1]; for (let i = 1; i < stops.length; i++) v = lerp(v, stops[i][1], eio(prog(t, stops[i][0] - (stops[i][2] ?? 0.9), stops[i][0] + 0.12))); return v; }; // [arrival time, value, seconds it takes]
  const T = GRADE.torch, E = (exposure, o = {}) => ({ ...T, exposure, ...o }), beamOn = () => { torch.beam.visible = true; torch.group.children.forEach(o => { if (o.isPoints) o.visible = true; }); };
  const E3 = at('5.3'), E4 = at('5.4'), E5 = at('5.5'), DZ = at('5.6'), S6 = at('5.7'), KT = Q.kitchenLine[0];

  return [
    { name: 'flask', t0: 0, in: 0.25, look: E(1.9), draw: (t, u, k) => { // low behind it, over the flags, over the threshold, to the chair
      world({ t, itOn: 'parlourDoor', night: 1, notebook: true }); beamOn(); const f = flaskP(t), g = flaskP(Math.max(0, t - 0.9)), e = eio(prog(t, 5.5, 10));
      const p = [lerp(g.x - 1.02, g.x - 0.86, e), lerp(0.24, 0.15, eio(prog(t, 1, 6))), lerp(0.42, 0.16, eio(prog(t, 1.2, 7)))]; const c = h.aim(p, [f.x + 0.55, lerp(0.16, 0.3, e), f.z + lerp(0.02, 0.17, e)], 42, t, 0.35); c.near = 0.05; c.far = 40; c.updateProjectionMatrix();
      const tp = [lerp(-2.7, -1.75, eio(prog(t, 2, 9))), 1.35, lerp(0.75, 0.42, eio(prog(t, 2, 9)))]; torch.set(tp, [f.x + 0.12, 0, f.z], 0.34, t); return { passes: [dof(scene, c, { focus: Math.hypot(f.x - p[0], f.z - p[2]), amount: 18, near: 12, far: 18 })] }; } },
    { name: 'under the seat', t0: Q.notebookSeen[0] - 0.12, look: E(1.7), draw: (t, u, k) => { // bending down
      world({ t, notebook: true, night: 1 }); beamOn(); const e = eio(prog(u, 0, 2.6)), p = V(...mix3([0.02, 0.4, 0.42], [0.12, 0.085, 0.1], e)).add(drift(t, 0.003)), q = V(...mix3([0.06, 0.12, -0.5], [0.175, 0.31, -0.6], e)); view(p, q, 40, 0.04, 30);
      torch.set(mix3([-0.3, 0.55, 0.45], [-0.26, 0.13, 0.22], e), mix3([0.0, 0.05, -0.42], [0.2, 0.38, -0.56], e), 0.042, t); return { passes: [dof(scene, cam, { focus: lerp(p.distanceTo(flaskP(t)), p.distanceTo(V(0.2, 0.39, -0.55)), e), amount: 13, near: 16, far: 16 })] }; } },
    { name: 'string', t0: at('5.1') - 0.35, look: E(1.6), draw: (t, u, k) => { // straight up at it: string, knot, pencil
      world({ t, notebook: true, night: 1, furn: false, mirrorsOn: false }); const e = eio(prog(t, at('5.1') + 1.2, Q.untie[0] + 0.5)), q = V(...mix3([0.2, 0.39, -0.6], [0.205, 0.385, -0.6], e)), p = V(...mix3([0.06, 0.15, -0.395], [0.155, 0.225, -0.5], e)).add(drift(t, 0.0012)); view(p, q, 38, 0.02, 20, 0.05);
      torch.set([-0.02 + 0.02 * k, 0.265, -0.44], [0.2, 0.385, -0.6], 0.0125, t); torch.glow.intensity *= 0.3; return { passes: [dof(scene, cam, { focus: p.distanceTo(V(0.2, 0.383, -0.6)), amount: 20, near: 20, far: 24 })] }; } },
    { name: 'a list', t0: TURN[0] - 0.06, look: E(1.55), draw: (t, u, k) => { // the leaf goes over; times down one side, rooms down the other
      const c = step(t, [[0, 33], [said('5.2', 'Rooms') + 0.35, 74, 1.5]]), P = page(t, 'log', [lerp(52, c, eio(prog(t, 20.6, 21.9))), 92 + 10 * k], mix3([-0.035, 0.2, 0.17], [-0.02, 0.135, 0.12], eio(prog(u, 0.4, 3))), { fov: 36, lit: [c + 6, 88 + 12 * k], from: [-0.24, 0.17, -0.1], dist: 0.5, ang: 0.5, blur: 30, rooms: true, night: 0.8 }); leaves.on.set(eio(prog(t, TURN[0] - 0.12, TURN[0] + 0.62))); return { passes: P.pass() }; } },
    { name: 'entries', t0: E3 - 0.62, look: E(1.55), draw: (t, u, k) => { // each line reached as it is read
      const r = step(t, [[0, 8], [E4, 9, 0.8], [E5, 10, 0.8]]), x = step(t, [[E3, 58], [said('5.3', 'Landing') + 0.1, 66, 0.8]]), lx = l => 0; void lx;
      const word = [[E3, 38], [said('5.3', 'Landing'), 60, 0.5], [E4, 38, 0.8], [said('5.4', 'Landing'), 60, 0.5], [E5, 38, 0.8], [said('5.5', 'Landing'), 60, 0.5], [said('5.5', 'Still') + 0.1, 78, 0.5]];
      return { passes: page(t, 'log', [x - 4 * k, row(r) + 0.4], [-0.018 + 0.012 * k, 0.074, 0.078], { fov: 28, lit: [step(t, word), row(r)], from: [-0.2, 0.095, -0.025], ang: 0.26, lux: 1.1, blur: 34, night: 0.7 }).pass() }; } },
    { name: 'dozed', t0: DZ - 0.42, look: E(1.55), draw: (t, u, k) => // the light sinks, as a head does
      ({ passes: page(t, 'log', [62 + 2 * k, row(11) + 0.3], [0.075, 0.05, 0.075], { fov: 25, lit: [62, row(11) + 1.5 * esin(prog(t, DZ + 0.5, S6 - 0.4))], from: [0.2, 0.07, -0.06], lux: 1 - 0.6 * esin(prog(t, DZ + 0.5, S6 - 0.3)), blur: 42, night: 0.7, roll: -0.05 }).pass() }) },
    { name: 'six past three', t0: S6 - 0.2, look: E(1.55), draw: (t, u, k) =>
      ({ passes: page(t, 'log', [45, row(12) + 0.2], [-0.004, 0.105, 0.062], { fov: 25, lit: [40, row(12)], from: [-0.17, 0.09, -0.02], ang: 0.28, blur: 34, night: 0.6, sway: 0.00015 }).pass() }) },
    { name: 'Kitchen.', t0: KT - 0.04, look: E(1.6), draw: () => // the blow: nothing moves at all
      ({ passes: page(40, 'log', [66, row(12) + 0.1], [0, 0.08, 0.03], { fov: 24, lit: [66, row(12)], from: [-0.16, 0.09, -0.015], ang: 0.23, lux: 1.15, blur: 30, night: 0.5, sway: 0 }).pass({ key: 'kitchen' }) }) },
    { name: 'one minute', t0: at('5.8') - 0.4, look: E(1.55), draw: (t, u, k) => { // back up the page, and then over the top of it: the stairs
      const s = said('5.8', 'and it had come') - 0.3, e = eio(prog(t, s, s + 1.7)), y = step(t, [[0, row(12)], [said('5.8', 'One minute'), row(10.4), 0.9], [said('5.8', "She'd closed"), row(11), 0.8]]);
      const a = W3(pt('log', 60, y)), off = V(0.012, 0.062, 0.135), P = page(t, 'log', [60, y], [0.012, 0.062, 0.135], { fov: 30, lit: [58, y], from: [-0.17, 0.09, -0.03], lux: 1 - e, rooms: true, night: 1, opt: { furn: false, up: true, mirrorsOn: true } }), p = cam.position.clone();
      const q = a.clone().lerp(V(-0.42, 1.12, -2.3), e * 0.93), p2 = p.clone().lerp(V(-0.42, 0.86, -0.3), e); view(p2, a.clone().sub(p).normalize().lerp(V(-0.86, 1.36, -2.6).sub(p2).normalize(), e).add(p2), lerp(30, 28, e), 0.02, 30); void off; void q;
      return { passes: P.pass({ focus: 1 / lerp(1 / P.f, 1 / 2.6, e), amount: 34 / (1 + 1.2 * e), near: 26, far: 26 }), look: { exposure: lerp(1.55, 4.6, e) } }; } },
    { name: 'the front', t0: TURN[1] - 0.12, look: E(1.6), draw: (t, u, k) => { // the first page: older ink, browned paper, the date
      const d = eio(prog(t, said('5.9', 'and the date') - 1.1, said('5.9', 'and the date') + 0.9)), P = page(t, 'first', mix3([66, 78, 0], [112, 27, 0], d).slice(0, 2), mix3([0.06, 0.2, 0.19], [0.035, 0.075, 0.095], d), { fov: 34, lit: mix3([70, 66, 0], [112, 27, 0], d).slice(0, 2), from: mix3([0.26, 0.17, -0.08], [0.17, 0.075, -0.04], d), ang: lerp(0.5, 0.34, d), blur: 30, rooms: true, night: 0.8 }); leaves.back.set(1 - lerp(0.35, 1, eio(prog(t, TURN[1] - 0.12, TURN[1] + 0.5)))); return { passes: P.pass() }; } },
    { name: 'Tom', t0: at('5.9', 0) + 7.5 - 0.42, look: E(1.55), draw: (t, u, k) => { // read along the lines
      const a = said('5.9', '"Tom'), b = said('5.9', 'photograph'), c = said('5.9', 'I have never'), d = said('5.9', 'so relieved'), r = step(t, [[0, 2], [b + 0.05, 4, 0.7], [c + 0.75, 6, 0.8], [d + 0.35, 8, 0.7]]), x = step(t, [[0, 40], [b - 0.1, 78, b - a - 0.3], [b + 0.05, 46, 0.5], [c + 0.1, 92, 0.9], [c + 0.75, 42, 0.6], [d, 86, 0.9], [d + 0.35, 42, 0.5]]);
      return { passes: page(t, 'first', [lerp(62, x, 0.35), row(r) + 1], [0.03 - 0.03 * k, 0.1, 0.1], { fov: 32, lit: [x, row(r)], from: [0.17, 0.085, -0.03], ang: 0.38, blur: 32, night: 0.7 }).pass() }; } },
    { name: 'who Tom was', t0: at('5.10') - 0.4, look: E(1.7), draw: (t, u, k) => // the book on the chair in the dark house
      ({ passes: page(t, 'first', [20, 90], mix3([-0.3, 0.2, 0.4], [-0.24, 0.17, 0.36], esin(k)), { fov: 34, lit: [40, 84], from: [0.2, 0.26, 0.12], dist: 0.6, ang: 0.62, lux: 1.3, blur: 15, rooms: true, night: 1.1, sway: 0.0015, glow: 0.8 }).pass() }) },
    { name: 'relieved', t0: at('5.11') - 0.45, look: E(1.55), draw: (t, u, k) =>
      ({ passes: page(t, 'first', [42, row(8) + 0.4], [-0.045 + 0.004 * k, 0.05, 0.07], { fov: 24, lit: [42, row(8)], from: [-0.16, 0.07, -0.04], ang: 0.28, blur: 40, night: 0.6, sway: 0.0002, roll: 0.04 }).pass() }) },
    { name: 'to the end', t0: TURN[2] - 0.12, look: E(1.65), draw: (t, u, k) => { // leaf after leaf
      const P = page(t, 'log', [20, 100], [0.12 - 0.02 * k, 0.17, 0.25], { fov: 34, lit: [30, 95], from: [-0.24, 0.24, 0.02], dist: 0.6, ang: 0.6, lux: 0.9, blur: 20, rooms: true, night: 1, sway: 0.001 }); leaves.on2.set(Math.max(0.003, eio(prog(t, TURN[2] - 0.1, TURN[2] + 0.6)))); leaves.on.set(eio(prog(t, TURN[2] + 0.42, TURN[2] + 1.15))); leaves.on3.set(eio(prog(t, TURN[2] + 0.95, TURN[2] + 1.75))); return { passes: P.pass() }; } },
    // (the leaf is kept above 0 so that it lies there from the first frame: hidden, it let the page below flash up)
    { name: 'the end', t0: TURN[3] - 0.1, look: E(1.6), draw: (t, u, k) => { // bigger writing
      const P = page(t, 'end', [74, 92], mix3([-0.05, 0.215, 0.15], [-0.02, 0.17, 0.12], esin(k)), { fov: 38, lit: [66, lerp(70, 104, esin(prog(u, 1, 5)))], from: [-0.26, 0.17, -0.08], dist: 0.55, ang: 0.52, blur: 28, rooms: true, night: 0.8 }); leaves.on.set(Math.max(0.003, eio(prog(t, TURN[3] - 0.1, TURN[3] + 0.62)))); return { passes: P.pass() }; } },
    { name: 'it does not move', t0: at('5.13') - 0.4, look: E(1.55), draw: (t, u, k) => {
      const a = at('5.13'), b = said('5.13', 'That is all'), r = step(t, [[0, 3], [a + 1.45, 6, 0.7], [b, 9, 0.8]]), x = step(t, [[a, 40], [a + 1.3, 96, 1.2], [a + 1.45, 40, 0.5], [a + 2.4, 72, 0.8], [b, 36, 0.8], [b + 1.4, 88, 1.3]]);
      return { passes: page(t, 'end', [lerp(66, x, 0.25), row(r) + 1.5], [-0.05 + 0.03 * k, 0.1, 0.115], { fov: 33, lit: [x, row(r)], from: [-0.18, 0.09, -0.03], ang: 0.4, blur: 34, night: 0.7 }).pass() }; } },
    { name: 'put them back', t0: said('5.13', 'If you have') - 0.4, look: E(1.55), draw: (t, u, k) => {
      const b = said('5.13', 'If you have'), r = step(t, [[0, 12], [b + 1.25, 15, 0.7]]), x = step(t, [[b, 38], [b + 1.15, 92, 1.1], [b + 1.3, 40, 0.5], [end('5.13') - 0.2, 88, 1]]);
      return { passes: page(t, 'end', [70, row(r) - 1], [0.07 - 0.015 * k, 0.062, 0.1], { fov: 32, lit: [x, row(r)], from: [0.17, 0.075, -0.03], ang: 0.4, blur: 38, night: 0.7, roll: -0.03 }).pass() }; } },

    { name: 'the chair from above', t0: DRAW0 - 0.35, look: E(2.0, { vig: 0.55 }), draw: (t, u, k) => { // the lid is off the house
      world({ t, night: 1.25, ceil: false, mirrorTurn: 0, lineK: 0.55, book: 'end' }); const e = eio(prog(u, 0, 5.6)), y = lerp(3.3, 6.6, e); view([0.2, y, -0.2 + 1.3 * e], [0.2 - 0.15 * e, 0.3, -0.45 + 0.35 * e], 44, 0.1, 40, 0.16 - 0.12 * e); torch.set([0.75, 1.25, 0.6], [0.2, 0.42, -0.55], 0.09, t); torch.beam.visible = false; return [[scene, cam]]; } },
    { name: 'no doors', t0: at('5.15') - 0.35, look: E(2.0, { vig: 0.55 }), draw: (t, u, k) => { // the whole ground floor
      world({ t, night: 1.25, ceil: false, mirrorTurn: 0, lineK: 0.6, book: 'end' }); const e = esin(k), a = 0.26 - 0.2 * e; view([Math.sin(a) * 5.6, lerp(9.9, 10.9, e), Math.cos(a) * 5.6 - 0.4], [0, 0.0, -0.1], 48, 0.5, 40); torch.set([0.75, 1.25, 0.6], [0.2, 0.42, -0.55], 0.09, t); torch.beam.visible = false; return [[scene, cam]]; } },
    { name: 'every corner', t0: said('5.15', "She'd put a mirror") - 0.3, look: GRADE.dots, draw: (t, u, k) => { // both floors, as light
      lines2.set(t, 1.0, 3); dust.set({ itGain: 0, glow: 0.36 }); const a = 0.62 - 0.02 * u; view([Math.sin(a) * 14, 8.6 - 0.05 * u, Math.cos(a) * 14 - 0.6], [0, 1.95, -0.6], 38, 0.2, 80); return [[dustS, cam]]; } },
    { name: 'held it still', t0: said('5.15', 'for thirty-one') - 0.3, look: E(2.0, { vig: 0.6 }), draw: (t, u, k) => { // down to the chair again, every line drawn
      world({ t, night: 1.15, ceil: false, mirrorTurn: 0, lineK: 0.42 * (1 - 0.75 * esin(prog(t, DRAW1 + 0.2, DRAW1 + 1.6))), book: 'end' }); const e = esin(k); view([0.2, lerp(6.4, 5.1, e), -0.5 + 0.02], [0.2, 0, -0.52], 42, 0.1, 40, PI * 0.02); torch.set([0.75, 1.25, 0.6], [0.2, 0.42, -0.55], 0.09, t); torch.beam.visible = false; return [[scene, cam]]; } },

    { name: 'the scanner was looking', t0: at('5.16') - 0.35, look: { ...GRADE.night, exposure: 3.3 }, draw: (t, u, k) => { // across the hall and through the parlour doorway; what fills the edge of the frame is not the door frame
      world({ t, itOn: 'parlourDoor', scan: 'slow', night: 1 }); scan(t); const p = V(-0.1 - 0.04 * k, 1.36, -0.59).add(drift(t, 0.002)); view(p, [3.2, 1.22, 0.17], 17.5, 0.05, 30); return { passes: [dof(scene, cam, { focus: 3.35, amount: 24, near: 26, far: 14, spread: 0.6 })] }; } },
    { name: 'I was holding it', t0: at('5.17') - 0.3, look: { ...GRADE.night, exposure: 4.2 }, draw: (t, u, k) => { // along the hall wall: the red line comes out of the doorway and goes by
      world({ t, itOn: 'parlourDoor', scan: 'slow', night: 1 }); scan(t); h.aim([0.62, 1.34, 2.55 - 0.18 * esin(k)], [0.42, 1.02, -0.6], 44, t, 0.4); return [[scene, cam]]; } },
    { name: 'letting it go', t0: said('5.17', 'And every time') - 0.3, look: { ...GRADE.night, exposure: 3.4 }, draw: (t, u, k) => { // the head, turning
      world({ t, scan: 'slow', night: 1, mirrorsOn: false }); scan(t); const p = V(4.02 - 0.03 * k, 1.5, -0.2).add(drift(t, 0.001)); view(p, [3.2, 1.4, 0.36], 21, 0.05, 30); return { passes: [dof(scene, cam, { focus: 0.93, amount: 16, near: 16, far: 18 })] }; } },
    { name: 'running now', t0: at('5.18') - 0.5, look: E(2.5), draw: (t, u, k) => { // the torch lies on the boards
      hall(t); view(V(0.42, 0.34 + 0.03 * esin(k), 2.55 - 0.1 * esin(k)), [0.05, 0.55, -0.6], 40, 0.05, 30); return { passes: [dof(scene, cam, { focus: 2.9, amount: 7, near: 10, far: 10 })] }; } },
    { name: 'silence', t0: Q.everythingElseDrops[0][1] - 0.2, look: E(2.8), draw: t => { // nothing moves
      hall(Math.min(t, STOP + 0.4)); view([0.36, 1.25, 3.05], [0.1, 0.82, -0.9], 45, 0.05, 30); return [dof(scene, cam, { key: t > STOP + 0.4 ? 'silence' : null, focus: 3.4, amount: 0 })]; } },
  ];
  function scan(t) { const PH0 = -PI / 2 - scanner.angle(134.35, [0, STOP]); scanner.group.rotation.y = PH0; scanner.set(t, [0, STOP]); scanner.laser(t, t < STOP ? 1.1 : 0, { running: [0, STOP] }); }
  function hall(t) { world({ t, scan: 'slow', night: 1, prop: true, book: 'end' }); scan(t); torch.set(LAMP, LAMP.clone().add(LAY).setY(0.0), 0.16, 60); torch.glow.intensity *= 0.1; torch.beam.visible = true; torch.group.children.forEach(o => { if (o.isPoints) o.visible = false; }); }
});
