// The tablet's screen: a plain, unbranded survey app, drawn at 1600 x 1000 as a pure function of a state object, over a live view of a scan cloud.
//   const T = makeTabletScreen(stage.renderer);            T.texture goes on the tablet: props makeTablet().setScreen(T.texture)
//   T.update(state, scene, cam)                            every frame, before stage.draw; scene and cam (both optional) are the cloud in the view area
//   stage.draw([T.fullFrame({ zoom, x, y })], t, look)     the tablet's screen fills the frame (no tablet around it)
import { THREE, W, H, clamp, prog, esin, lerp } from './core.js';
import { ROOMS, DOORWAYS, DOORWAY, WINDOWS, FRONT_DOOR, STAIRS, MIRRORS, mirrorNormal, X0, X1, Z0, Z1, WALL, OUTER } from './plan.js';
export const TW = 1600, TH = 1000, BAR = 72, PANEL = 372, FOOT = 92;
const F = (px, w = 400) => (w >= 700 ? `700 ${px}px Outfit, "Helvetica Neue", Arial, "Liberation Sans", sans-serif` : `${w} ${px}px "Helvetica Neue", Arial, "Liberation Sans", sans-serif`);
const UI = { bar: '#12171D', panel: '#0E1318', rule: '#232B34', text: '#DCE4EA', dim: '#7F8D99', faint: '#4B5763', acc: '#8CC7E6', scan: '#E8705A', warn: '#F0533F', row: '#1A232C', mark: '#F4C56A' };
const names = [['Hall', 4], ['Kitchen', 4], ['Parlour', 4], ['Stairs', 1], ['Front bedroom', 4], ['Back bedroom', 3], ['Bathroom', 2], ['Landing', 3], ['Stairs', 3], ['Hall', 1], ['Parlour', 3]];
export const POSITIONS = names.flatMap(([n, k]) => Array(k).fill(n)).map((name, i) => ({ n: i + 1, name })); // 6 kitchen, 19 back bedroom, 24 landing, 27 stairs, 31 and 32 parlour
/** where the 3D view sits on the screen: [x, y, w, h] */
export const viewRect = (s = {}) => [s.panel === false ? 0 : PANEL, BAR, TW - (s.panel === false ? 0 : PANEL), TH - BAR - (s.footer === false ? 0 : FOOT)];
/** a world point seen by the cloud camera, in screen pixels (for measure.a / measure.b / tap) */
export function toScreen(p, cam, s = {}) { const [x, y, w, h] = viewRect(s); cam.updateMatrixWorld(); const v = (p.isVector3 ? p.clone() : new THREE.Vector3(...p)).project(cam); return [x + (v.x + 1) / 2 * w, y + (1 - v.y) / 2 * h]; }

const rr = (c, x, y, w, h, r) => { c.beginPath(); c.roundRect(x, y, w, h, r); };
const text = (c, s, x, y, font, color, align = 'left') => { c.font = font; c.fillStyle = color; c.textAlign = align; c.textBaseline = 'middle'; c.fillText(s, x, y); };
function battery(c, x, y, pct) { const low = pct <= 15, col = low ? UI.warn : UI.text; c.strokeStyle = low ? UI.warn : UI.dim; c.lineWidth = 2.5; rr(c, x, y - 13, 52, 26, 6); c.stroke(); c.fillStyle = c.strokeStyle; rr(c, x + 54, y - 6, 5, 12, 2); c.fill(); c.fillStyle = col; rr(c, x + 5, y - 8, Math.max(3, 42 * clamp(pct / 100)), 16, 3); c.fill(); text(c, `${Math.round(pct)}%`, x - 14, y + 1, F(27, low ? 700 : 400), col, 'right'); }

// ---------- floor plan ----------
const reflect = (m, P) => { const n = mirrorNormal(m), l = Math.hypot(n.x, n.z), nx = n.x / l, nz = n.z / l; return P.map(([x, z]) => { const d = (x - m.p[0]) * nx + (z - m.p[2]) * nz; return [x - 2 * d * nx, z - 2 * d * nz]; }); };
const rect = ([a, b, c, d]) => [[a, c], [b, c], [b, d], [a, d]], mirror = id => MIRRORS.find(m => m.id === id);
const FALSE = [['overDoor', 'hall'], ['kitchen', 'hall'], ['parlour', 'parlour'], ['kitchen', 'kitchen']]; // mirror, and the room it repeats
const area = P => Math.abs(P.reduce((s, p, i) => { const q = P[(i + 1) % P.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
function drawPlan(c, [vx, vy, vw, vh], { falseRooms = 0, zoom = 1, k = 1, pan = [0, 0], labels = 1 } = {}) {
  const sc = 33 * zoom, ox = vx + vw * 0.5 + pan[0], oy = vy + vh * 0.56 + pan[1], Q = ([x, z]) => [ox + x * sc, oy + (z + 0.6) * sc], trace = P => { P.forEach((p, i) => (i ? c.lineTo(...Q(p)) : c.moveTo(...Q(p)))); c.closePath(); }, path = P => { c.beginPath(); trace(P); };
  const inner = r => { const [a, b, z0, z1] = ROOMS[r], h = WALL / 2; return rect([a + (a === X0 ? 0 : h), b - (b === X1 ? 0 : h), z0, z1]); }, O = OUTER, HOLE = '#0F151B';
  c.save(); c.beginPath(); c.rect(vx, vy, vw, vh); c.clip(); c.fillStyle = '#0C1015'; c.fillRect(vx, vy, vw, vh);
  c.strokeStyle = 'rgba(140,170,195,0.07)'; c.lineWidth = 1; c.beginPath(); for (let i = -30; i <= 30; i++) { const [gx, gy] = Q([i, i - 0.6]); c.moveTo(gx, vy); c.lineTo(gx, vy + vh); c.moveTo(vx, gy); c.lineTo(vx + vw, gy); } c.stroke();
  const label = (P, a, b, col, q) => { const n = P.length, [px, py] = Q([P.reduce((s, p) => s + p[0], 0) / n, P.reduce((s, p) => s + p[1], 0) / n]); c.globalAlpha = q; text(c, a, px, py - 14, F(23), col, 'center'); text(c, b, px, py + 14, F(21), UI.dim, 'center'); c.globalAlpha = 1; };
  FALSE.forEach(([id, room], i) => { const q = prog(falseRooms, i / FALSE.length, (i + 1) / FALSE.length); if (q <= 0) return; const P = reflect(mirror(id), rect(ROOMS[room])), z = ROOMS[room]; c.globalAlpha = q * k; path(P); c.fillStyle = 'rgba(150,195,225,0.09)'; c.fill(); c.strokeStyle = '#A9C6D9'; c.lineWidth = Math.max(3, WALL * sc); c.stroke();
    for (const d of Object.values(DOORWAYS)) if (d.y === 0 && d.axis === 'x' && (d.x === z[0] || d.x === z[1])) { const [a, b] = reflect(mirror(id), [[d.x, d.c - DOORWAY.w / 2], [d.x, d.c + DOORWAY.w / 2]]); c.strokeStyle = '#0C1015'; c.lineWidth = WALL * sc + 3; c.beginPath(); c.moveTo(...Q(a)); c.lineTo(...Q(b)); c.stroke(); } // its doorways, reversed with it
    if (q > 0.6 && labels) label(P, `Room ${i + 4}`, `${area(P).toFixed(1)} m²`, UI.acc, (q - 0.6) * 2.5 * k); });
  c.globalAlpha = k; c.fillStyle = '#D5DEE5'; c.beginPath(); trace(rect([X0 - O, X1 + O, Z0 - O, Z1 + O])); c.fill(); c.fillStyle = HOLE; for (const r of ['kitchen', 'hall', 'parlour']) { path(inner(r)); c.fill(); }
  for (const d of [DOORWAYS.kitchen, DOORWAYS.parlour]) { path(rect([d.x - WALL / 2 - 0.02, d.x + WALL / 2 + 0.02, d.c - DOORWAY.w / 2, d.c + DOORWAY.w / 2])); c.fill(); }
  for (const w of WINDOWS) if (w.y < 2) { const a = w.wall === 'front' ? Z1 : Z0 - O; path(rect([w.x - w.w / 2, w.x + w.w / 2, a - 0.02, a + O + 0.02])); c.fillStyle = HOLE; c.fill(); c.strokeStyle = '#8FA3B2'; c.lineWidth = 1.5; for (const e of [0.12, 0.22, 0.32]) { c.beginPath(); c.moveTo(...Q([w.x - w.w / 2, a + e])); c.lineTo(...Q([w.x + w.w / 2, a + e])); c.stroke(); } }
  const f = FRONT_DOOR; path(rect([f.x - f.w / 2, f.x + f.w / 2, Z1 - 0.02, Z1 + O + 0.02])); c.fillStyle = HOLE; c.fill(); c.strokeStyle = '#8FA3B2'; c.lineWidth = 2; { const [px, py] = Q([f.x + f.w / 2, Z1]); c.beginPath(); c.moveTo(px, py); c.lineTo(px, py - f.w * sc); c.arc(px, py, f.w * sc, -Math.PI / 2, -Math.PI, true); c.stroke(); }
  const s = STAIRS; c.strokeStyle = '#77889A'; c.lineWidth = 1.5; c.beginPath(); for (let i = 0; i <= s.steps; i++) { const z = s.z0 - i * s.run; c.moveTo(...Q([s.x0 + 0.06, z])); c.lineTo(...Q([s.x1, z])); } c.moveTo(...Q([s.x1, s.z0])); c.lineTo(...Q([s.x1, s.z1])); c.stroke();
  if (labels) { for (const [r, n] of [['kitchen', 'Kitchen'], ['parlour', 'Parlour']]) label(rect(ROOMS[r]), n, `${area(rect(ROOMS[r])).toFixed(1)} m²`, UI.text, k); const [hx, hy] = Q([0.45, 1.9]); c.globalAlpha = k; text(c, 'Hall', hx - 12, hy, F(23), UI.text, 'center'); }
  c.restore();
}

/** Pure function of state; ctx is TW x TH px. Everything is optional:
 *  mode 'cloud' | 'plan'; clock '20:12'; battery 64; panel, footer (false hides them); positions (default POSITIONS), count (rows listed), done (how many are finished), selected (number), scroll (rows; by default the selected one stays in view)
 *  title (over the view, e.g. 'Position 24  Landing'); points '512,346'; scanning { k: 0..1, label, left }; plan { falseRooms: 0..1, zoom, pan, k }; found '7 rooms'
 *  measure { a: [x, y], b: [x, y], k: 0..1 (first point, line, second point, label), label: '2.20 m' }; tap { p: [x, y], k: 0..1 }; off 0..1 (the screen dying) */
export function drawScreen(c, s = {}) {
  const [vx, vy, vw, vh] = viewRect(s), mode = s.mode || 'cloud', list = s.positions || POSITIONS, sel = s.selected ?? null, scan = s.scanning; c.clearRect(0, 0, TW, TH);
  if (mode === 'plan') drawPlan(c, [vx, vy, vw, vh], s.plan);
  if (s.title) { c.save(); c.shadowColor = 'rgba(0,0,0,0.8)'; c.shadowBlur = 10; const m = s.title.match(/^(Position \d+)\s+(.*)$/); if (m) { text(c, m[1], vx + 34, vy + 46, F(34, 700), UI.text); const w = c.measureText(m[1]).width; text(c, m[2], vx + 54 + w, vy + 46, F(32), UI.acc); } else text(c, s.title, vx + 34, vy + 46, F(34, 700), UI.text); if (s.points) text(c, `${s.points} points`, vx + 34, vy + 86, F(23), UI.dim); c.restore(); }
  if (s.found) { c.font = F(27, 700); const w = c.measureText(s.found).width + 56; c.fillStyle = 'rgba(20,28,36,0.92)'; rr(c, vx + vw - w - 28, vy + 24, w, 54, 10); c.fill(); c.strokeStyle = UI.mark; c.lineWidth = 2; c.stroke(); text(c, s.found, vx + vw - 28 - w / 2, vy + 52, F(27, 700), UI.mark, 'center'); }
  if (s.measure) { const { a, b, k = 1, label = '2.20 m' } = s.measure, k1 = prog(k, 0, 0.12), k2 = esin(prog(k, 0.35, 0.8)), k3 = prog(k, 0.86, 1), p = [lerp(a[0], b[0], k2), lerp(a[1], b[1], k2)]; c.save(); c.shadowColor = 'rgba(0,0,0,0.9)'; c.shadowBlur = 8; c.strokeStyle = UI.mark; c.lineWidth = 3.5;
    const pin = ([x, y], q) => { if (q <= 0) return; const r = 15 + 26 * (1 - esin(q)); c.globalAlpha = q; c.beginPath(); c.arc(x, y, r, 0, 7); c.stroke(); c.fillStyle = UI.mark; c.beginPath(); c.arc(x, y, 4.5, 0, 7); c.fill(); c.beginPath(); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { c.moveTo(x + dx * (r + 3), y + dy * (r + 3)); c.lineTo(x + dx * (r + 13), y + dy * (r + 13)); } c.stroke(); c.globalAlpha = 1; };
    if (k2 > 0) { c.setLineDash([12, 8]); c.beginPath(); c.moveTo(...a); c.lineTo(...p); c.stroke(); c.setLineDash([]); } pin(a, k1); pin(b, prog(k, 0.8, 0.92));
    if (k3 > 0) { const mx = (a[0] + b[0]) / 2 + 34, my = (a[1] + b[1]) / 2; c.globalAlpha = k3; c.font = F(46, 700); const w = c.measureText(label).width + 48; c.fillStyle = 'rgba(12,16,21,0.94)'; rr(c, mx, my - 39, w, 78, 12); c.fill(); c.shadowBlur = 0; c.lineWidth = 2.5; c.stroke(); text(c, label, mx + 24, my + 2, F(46, 700), UI.mark); } c.restore(); }
  if (s.tap && s.tap.k > 0 && s.tap.k < 1) { c.globalAlpha = 0.55 * (1 - s.tap.k); c.fillStyle = '#EAF4FA'; c.beginPath(); c.arc(...s.tap.p, 16 + 40 * esin(s.tap.k), 0, 7); c.fill(); c.globalAlpha = 1; }
  // left panel: positions
  if (s.panel !== false) { c.fillStyle = UI.panel; c.fillRect(0, BAR, PANEL, TH - BAR); c.fillStyle = UI.rule; c.fillRect(PANEL - 2, BAR, 2, TH - BAR); const n = s.count ?? list.length, rh = 62, top = BAR + 74, rows = Math.floor((TH - top) / rh), cur = sel ?? (scan ? n : 1), sc = s.scroll ?? clamp(cur - 1 - rows * 0.55, 0, Math.max(0, n - rows)); c.save(); c.beginPath(); c.rect(0, top - 6, PANEL - 2, TH - top + 6); c.clip();
    for (let i = Math.floor(sc); i < Math.min(n, sc + rows + 1); i++) { const p = list[i], y = top + (i - sc) * rh + rh / 2, run = scan && p.n === cur, on = p.n === sel || run, done = p.n <= (s.done ?? n) && !run; if (on) { c.fillStyle = UI.row; c.fillRect(0, y - rh / 2, PANEL - 2, rh); c.fillStyle = run ? UI.scan : UI.acc; c.fillRect(0, y - rh / 2, 6, rh); }
      text(c, String(p.n), 62, y, F(26, 700), on ? UI.text : UI.dim, 'right'); text(c, p.name, 82, y, F(27), done || on ? UI.text : UI.faint); if (run) { c.fillStyle = UI.scan; c.beginPath(); c.arc(PANEL - 38, y, 8, 0, 7); c.fill(); } else if (done) { c.strokeStyle = on ? UI.acc : UI.faint; c.lineWidth = 3; c.beginPath(); c.moveTo(PANEL - 48, y); c.lineTo(PANEL - 40, y + 8); c.lineTo(PANEL - 26, y - 8); c.stroke(); } }
    c.restore(); text(c, 'Positions', 28, BAR + 38, F(28, 700), UI.text); text(c, `${s.done ?? n}`, PANEL - 28, BAR + 38, F(26), UI.dim, 'right'); }
  // footer: tools, or the running scan
  if (s.footer !== false) { const y = TH - FOOT, x = vx; c.fillStyle = UI.bar; c.fillRect(x, y, TW - x, FOOT); c.fillStyle = UI.rule; c.fillRect(x, y, TW - x, 2);
    if (scan) { const k = clamp(scan.k); c.fillStyle = UI.scan; c.beginPath(); c.arc(x + 40, y + 36, 9, 0, 7); c.fill(); text(c, scan.label || 'Scanning', x + 64, y + 37, F(28, 700), UI.text); text(c, `${Math.floor(k * 100)}%`, TW - 34, y + 37, F(28, 700), UI.text, 'right'); if (scan.left) text(c, scan.left, TW - 130, y + 37, F(25), UI.dim, 'right'); c.fillStyle = UI.rule; rr(c, x + 32, y + 66, TW - x - 66, 10, 5); c.fill(); c.fillStyle = UI.scan; rr(c, x + 32, y + 66, Math.max(10, (TW - x - 66) * k), 10, 5); c.fill(); }
    else { const act = s.measure ? 2 : mode === 'plan' ? 1 : 0, w = Math.min(230, (TW - x) / 4); ['Cloud', 'Plan', 'Measure', 'Section'].forEach((n, i) => { const cx = x + 30 + w * (i + 0.5), on = i === act; if (on) { c.fillStyle = UI.row; rr(c, cx - w / 2 + 8, y + 16, w - 16, FOOT - 32, 12); c.fill(); } text(c, n, cx, y + FOOT / 2 + 1, F(27, on ? 700 : 400), on ? UI.acc : UI.dim, 'center'); }); } }
  // top bar
  c.fillStyle = UI.bar; c.fillRect(0, 0, TW, BAR); c.fillStyle = UI.rule; c.fillRect(0, BAR - 2, TW, 2); c.strokeStyle = UI.dim; c.lineWidth = 3.5; c.lineCap = 'round'; c.beginPath(); c.moveTo(42, 26); c.lineTo(32, 36); c.lineTo(42, 46); c.stroke(); c.lineCap = 'butt'; text(c, s.project || 'Low Fold', 66, 37, F(30, 700), UI.text); text(c, s.clock || '20:10', TW / 2, 37, F(27), UI.dim, 'center'); battery(c, TW - 92, 36, s.battery ?? 61);
  if (s.off > 0) { c.fillStyle = `rgba(2,3,4,${clamp(s.off)})`; c.fillRect(0, 0, TW, TH); }
}

export function makeTabletScreen(renderer, { size = 1 } = {}) {
  const w = Math.round(TW * size), h = Math.round(TH * size), cv = document.createElement('canvas'); cv.width = w; cv.height = h; const c = cv.getContext('2d'), ui = new THREE.CanvasTexture(cv); ui.generateMipmaps = false; ui.minFilter = THREE.LinearFilter;
  const mk = (a, b, o) => new THREE.WebGLRenderTarget(a, b, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, ...o }), out = mk(w, h, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); out.texture.anisotropy = 4; let view = null, key = '';
  const U = { ui: { value: ui }, cl: { value: null }, R: { value: new THREE.Vector4() }, has: { value: 0 }, off: { value: 0 }, gain: { value: 1 } };
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: U, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: `uniform sampler2D ui, cl; uniform vec4 R; uniform float has, off, gain; varying vec2 u;
    void main(){ vec4 q = texture2D(ui, u); vec3 a = pow(q.rgb, vec3(2.2)), b = vec3(.0021, .0030, .0040); vec2 p = (u - R.xy) / R.zw; if (has > .5 && p.x > 0. && p.x < 1. && p.y > 0. && p.y < 1.) { vec3 k = texture2D(cl, p).rgb * gain; b += 1. - exp(-k); } gl_FragColor = vec4(mix(b * (1. - off), a, q.a), 1.); }` })); quad.frustumCulled = false;
  const qs = new THREE.Scene(), qc = new THREE.Camera(); qs.add(quad); const fs = new THREE.Scene(), fm = new THREE.MeshBasicMaterial({ map: out.texture, toneMapped: false }), plane = new THREE.Mesh(new THREE.PlaneGeometry(1, TH / TW), fm), fc = new THREE.OrthographicCamera(-0.5, 0.5, 0.5, -0.5, 0, 2); plane.position.z = -1; fs.add(plane); const bezel = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshBasicMaterial({ color: '#060708', toneMapped: false })); bezel.position.z = -1.5; fs.add(bezel);
  return { texture: out.texture, canvas: cv, target: out,
    aspect: (s = {}) => { const r = viewRect(s); return r[2] / r[3]; },
    update(state = {}, scene = null, cam = null, { gain = 1.15 } = {}) {
      const k = JSON.stringify(state); if (k !== key) { key = k; c.setTransform(size, 0, 0, size, 0, 0); c.globalAlpha = 1; drawScreen(c, state); ui.needsUpdate = true; } // the interface is only drawn again when something on it changed
      const old = renderer.getRenderTarget(), [x, y, vw, vh] = viewRect(state), live = scene && cam && state.mode !== 'plan'; U.has.value = live ? 1 : 0; U.off.value = clamp(state.off || 0); U.gain.value = gain;
      if (live) { const a = Math.round(vw * size), b = Math.round(vh * size); if (!view || view.width !== a || view.height !== b) { view?.dispose(); view = mk(a, b); } if (cam.isPerspectiveCamera && Math.abs(cam.aspect - vw / vh) > 1e-3) { cam.aspect = vw / vh; cam.updateProjectionMatrix(); } renderer.setRenderTarget(view); renderer.setClearColor(0, 1); renderer.clear(true, true, true); renderer.render(scene, cam); U.cl.value = view.texture; U.R.value.set(x / TW, 1 - (y + vh) / TH, vw / TW, vh / TH); }
      renderer.setRenderTarget(out); renderer.render(qs, qc); renderer.setRenderTarget(old); return out.texture;
    },
    /** a pass for stage.draw: the screen fills the 16:9 frame. zoom 0.9: its full height, dark bezel left and right; 1: full width, but the top bar and the footer lose 50 px; x, y: centre in screen pixels; roll in radians; gain: brightness */
    fullFrame({ zoom = 0.9, x = TW / 2, y = TH / 2, roll = 0, gain = 1 } = {}) { const hw = 0.5 / zoom, hh = hw * H / W; fc.left = -hw; fc.right = hw; fc.top = hh; fc.bottom = -hh; fc.position.set((x / TW - 0.5), (0.5 - y / TH) * TH / TW, 0); fc.rotation.z = roll; fc.updateProjectionMatrix(); fm.color.setScalar(gain); return [fs, fc]; } };
}
