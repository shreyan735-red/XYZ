// 3D lettering, gauges and small props. HUD items use screen px (1 unit = 1 px at z = 0); dials and arrows use world units.
import { THREE, C, PI, TAU, clamp, lerp, prog, eio, eout, eback, rng, hx, hy } from './core.js';
import opentype from 'opentype.js';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import fontBytes from './unbounded-latin-800-normal.woff';

const font = opentype.parse(fontBytes.buffer.slice(fontBytes.byteOffset, fontBytes.byteOffset + fontBytes.byteLength));
const EM = font.unitsPerEm;

// ---------- colour: find the linear HDR value that stage.js's ACES curve turns into a given sRGB colour ----------
const acesIn = [[0.59719, 0.35458, 0.04823], [0.076, 0.90834, 0.01566], [0.0284, 0.13383, 0.83777]];
const acesOut = [[1.60475, -0.53108, -0.07367], [-0.10208, 1.10813, -0.00605], [-0.00327, -0.07276, 1.07602]];
const mul = (m, v) => m.map(r => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
const aces = v => mul(acesOut, mul(acesIn, v).map(x => (x * (x + 0.0245786) - 0.000090537) / (x * (0.983729 * x + 0.432951) + 0.238081)));
const hdrCache = {};
export function hdrFor(hex) {
  if (hdrCache[hex]) return hdrCache[hex].clone();
  const c = new THREE.Color(hex), want = [c.r, c.g, c.b].map(x => clamp(x * 0.95, 0.004, 0.84));
  let x = want.slice();
  for (let i = 0; i < 200; i++) { const o = aces(x); x = x.map((v, j) => clamp(v * Math.pow(want[j] / Math.max(o[j], 1e-4), 0.6), 0.0005, 9)); }
  return (hdrCache[hex] = new THREE.Color(x[0], x[1], x[2])).clone();
}

// ---------- glyphs ----------
const glyphCache = new Map();
const advance = ch => font.charToGlyph(ch).advanceWidth / EM;
function kern(a, b) { try { return font.getKerningValue(font.charToGlyph(a), font.charToGlyph(b)) / EM || 0; } catch { return 0; } }
export const textWidth = (str, size) => [...str].reduce((w, ch, i, a) => w + advance(ch) + (i ? kern(a[i - 1], ch) : 0), 0) * size;

function glyphShapes(ch) {
  // contours -> shapes with holes, by nesting depth (independent of the font's winding direction)
  const cs = []; let p = null;
  for (const c of font.charToGlyph(ch).getPath(0, 0, 1).commands) {
    if (c.type === 'M') { p = new THREE.Path(); p.moveTo(c.x, -c.y); cs.push(p); }
    else if (c.type === 'L') p.lineTo(c.x, -c.y);
    else if (c.type === 'Q') p.quadraticCurveTo(c.x1, -c.y1, c.x, -c.y);
    else if (c.type === 'C') p.bezierCurveTo(c.x1, -c.y1, c.x2, -c.y2, c.x, -c.y);
  }
  const items = cs.filter(q => q.curves.length > 1).map(path => { const pts = path.getPoints(10); return { path, pts, area: Math.abs(THREE.ShapeUtils.area(pts)) }; });
  const inside = (pt, poly) => { let r = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a.y > pt.y) !== (b.y > pt.y) && pt.x < (b.x - a.x) * (pt.y - a.y) / (b.y - a.y) + a.x) r = !r; } return r; };
  items.forEach(q => { q.up = items.filter(o => o !== q && o.area > q.area && inside(q.pts[0], o.pts)).sort((a, b) => a.area - b.area); });
  const shapes = new Map();
  items.filter(q => q.up.length % 2 === 0).forEach(q => { const s = new THREE.Shape(); s.curves = q.path.curves; shapes.set(q, s); });
  items.filter(q => q.up.length % 2 === 1).forEach(q => { const h = shapes.get(q.up[0]); if (h) h.holes.push(q.path); });
  return [...shapes.values()];
}
// unit-size extruded glyph, split into front faces and walls+bevels so each gets its own material
function glyph(ch, ratio, bevel) {
  const key = `${ch}|${ratio.toFixed(3)}|${bevel}`; if (glyphCache.has(key)) return glyphCache.get(key);
  let res = null; const shapes = glyphShapes(ch);
  if (shapes.length) {
    const g = new THREE.ExtrudeGeometry(shapes, { depth: Math.max(0.001, ratio - 2 * bevel), bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel * 0.55, bevelSegments: 3, curveSegments: 7 });
    g.translate(0, 0, bevel - ratio); // front face at z = 0, body extends away from the viewer
    const part = mi => { const ps = []; for (const gr of g.groups) if (gr.materialIndex === mi) ps.push(g.attributes.position.array.slice(gr.start * 3, (gr.start + gr.count) * 3)); const n = ps.reduce((a, q) => a + q.length, 0), out = new Float32Array(n); let o = 0; ps.forEach(q => { out.set(q, o); o += q.length; }); const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.BufferAttribute(out, 3)); return b; };
    const cap = part(0), wall = toCreasedNormals(part(1), 0.75); cap.computeVertexNormals();
    res = { cap: [cap.attributes.position.array, cap.attributes.normal.array], wall: [wall.attributes.position.array, wall.attributes.normal.array] };
  }
  glyphCache.set(key, res); return res;
}
const textGeoCache = new Map();
function textGeometry(str, ratio, bevel) {
  const key = `${str}|${ratio.toFixed(3)}|${bevel}`; if (textGeoCache.has(key)) return textGeoCache.get(key);
  const chars = [...str], width = textWidth(str, 1), P = { cap: [], wall: [] }; let x = -width / 2;
  chars.forEach((ch, i) => { if (i) x += kern(chars[i - 1], ch); const g = glyph(ch, ratio, bevel); if (g) for (const k of ['cap', 'wall']) P[k].push([g[k], x]); x += advance(ch); });
  const count = k => P[k].reduce((n, [g]) => n + g[0].length, 0), nc = count('cap'), nw = count('wall');
  const pos = new Float32Array(nc + nw), nor = new Float32Array(nc + nw); let o = 0;
  for (const k of ['cap', 'wall']) for (const [g, dx] of P[k]) { for (let i = 0; i < g[0].length; i += 3) { pos[o + i] = g[0][i] + dx; pos[o + i + 1] = g[0][i + 1] - CAP / 2; pos[o + i + 2] = g[0][i + 2]; } nor.set(g[1], o); o += g[0].length; }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.addGroup(0, nc / 3, 0); geo.addGroup(nc / 3, nw / 3, 1);
  const r = { geo, width }; textGeoCache.set(key, r); return r;
}
const CAP = (() => { const b = font.charToGlyph('H').getBoundingBox(); return b.y2 / EM; })(); // cap height, for optical centring

const matCache = new Map();
function textMats(color, glow) {
  const key = `${color}|${glow}`; if (matCache.has(key)) return matCache.get(key);
  const x = hdrFor(color), base = new THREE.Color(color);
  const dark = base.r + base.g + base.b < 0.3;
  const face = new THREE.MeshPhysicalMaterial({ color: base.clone().multiplyScalar(0.5), emissive: x.clone(), emissiveIntensity: dark ? 0.3 : (base.b > 0.6 && base.r > 0.8 ? 0.52 : 0.64) * glow, roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.22 });
  if (!dark) face.onBeforeCompile = q => {
    q.vertexShader = 'varying float vGy;\n' + q.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\nvGy = position.y / ${CAP.toFixed(4)} + .5;`);
    q.fragmentShader = 'varying float vGy;\n' + q.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nfloat gg = smoothstep(-.05, 1.05, vGy); totalEmissiveRadiance *= mix(.66, 1.12, gg); diffuseColor.rgb *= mix(.75, 1.1, gg);');
  };
  const deep = base.clone(); const hsl = {}; deep.getHSL(hsl); if (!dark) deep.setHSL(hsl.h, Math.min(1, hsl.s * 1.05), hsl.l * 0.36);
  const wall = new THREE.MeshPhysicalMaterial({ color: deep, emissive: deep, emissiveIntensity: 0.06 * glow, roughness: 0.3, metalness: 0.1, clearcoat: 0.8, clearcoatRoughness: 0.15 });
  const r = [face, wall]; matCache.set(key, r); return r;
}
export function makeText(str, { size = 100, depth = size * 0.42, color = C.cream, glow = 1, bevel = 0.03 } = {}) {
  const { geo, width } = textGeometry(str, depth / size, bevel), m = new THREE.Mesh(geo, textMats(color, glow));
  m.scale.setScalar(size); const g = new THREE.Group(); g.add(m); g.userData.width = width * size; g.userData.mesh = m; return g;
}

// ---------- headlines ----------
export function makeHeadline(spec) {
  let size = spec.size; const GAP = 0.36;
  const lineW = s => spec.lines.map(l => l.reduce((q, w) => q + textWidth(w[0], s), 0) + s * GAP * (l.length - 1));
  const widest = Math.max(...lineW(size)); if (widest > 920) size *= 920 / widest;
  const lh = size * 1.13, n = spec.lines.length, group = new THREE.Group(), sway = new THREE.Group();
  group.position.set(0, hy(spec.y + (n - 1) * lh / 2), 0); group.add(sway);
  let idx = 0;
  const lines = spec.lines.map((l, li) => l.map(([w, t0, col]) => {
    const m = makeText(w, { size, color: col ? C[col] : C.cream }); sway.add(m);
    return { m, t0, w: m.userData.width, y: ((n - 1) / 2 - li) * lh, i: idx++ };
  }));
  const total = idx, first = Math.min(...lines.flat().map(w => w.t0));
  function update(t) {
    group.visible = t >= first && (!spec.out || t < spec.out[1]); if (!group.visible) return;
    sway.rotation.set(0.2 + 0.03 * Math.sin(t * 1.3), 0.12 * Math.sin(t * 0.95 + spec.y), 0);
    for (const l of lines) {
      const gap = size * GAP, seen = l.map(w => eio(prog(t, w.t0 - 0.12, w.t0 + 0.22)));
      let x = -(l.reduce((q, w, i) => q + seen[i] * (w.w + (i ? gap : 0)), 0) || l[0].w) / 2;
      l.forEach(w => {
        const cx = x + w.w / 2; x += w.w + gap;
        const p = prog(t, w.t0, w.t0 + 0.36); w.m.visible = p > 0; if (p <= 0) return;
        const k = eback(p), s = clamp(0.35 + 0.65 * k, 0.01, 1.2);
        let rx = -1.75 * (1 - k), y = w.y - size * 0.7 * (1 - eout(p)), z = -260 * (1 - eout(p)), sc = s * eout(prog(p, 0, 0.35));
        if (spec.out) { // exit: words tip back and drop away one after another
          const d = spec.out[1] - spec.out[0], st = spec.out[0] + (total > 1 ? d * 0.4 * w.i / (total - 1) : 0), q = prog(t, st, st + d * 0.6), e = q * q * (2.2 * q - 1.2);
          rx += 1.5 * e; y += size * 0.75 * e; z -= 420 * e; sc *= 1 - eio(prog(q, 0.35, 1));
        }
        w.m.visible = sc > 0.004; w.m.position.set(cx, y, z); w.m.rotation.set(rx, 0.05 * Math.sin(t * 1.6 + w.i * 0.9), 0); w.m.scale.setScalar(Math.max(0.001, sc));
      });
    }
  }
  return { group, update, size };
}

// ---------- counter ----------
export function makeCounter({ color = C.cream, size = 136, slots = 3 } = {}) {
  const group = new THREE.Group(), D = '0123456789', cw = Math.max(...[...D].map(d => textWidth(d, size)));
  const cells = Array.from({ length: slots }, () => { const g = new THREE.Group(); [...D].forEach(d => { const m = makeText(d, { size, color }); m.visible = false; g.add(m); }); group.add(g); return g; });
  group.rotation.x = 0.18;
  function set(n) {
    const s = String(Math.max(0, Math.floor(n + 1e-6))).slice(-slots);
    cells.forEach((g, i) => { const on = i < s.length; g.visible = on; if (!on) return; g.position.x = (i - (s.length - 1) / 2) * cw; g.children.forEach((m, d) => { m.visible = d === +s[i]; }); });
  }
  set(0); return { group, set, cellWidth: cw };
}

// ---------- world-space gauges ----------
const glowMat = (color, k, o = {}) => new THREE.MeshPhysicalMaterial({ color: new THREE.Color(color).multiplyScalar(0.5), emissive: hdrFor(color), emissiveIntensity: k, roughness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.2, ...o });
class ArcCurve extends THREE.Curve { // +z start, positive angle = toward +x (anticlockwise from above)
  constructor(R, a0, a1) { super(); this.R = R; this.a0 = a0; this.a1 = a1; }
  getPoint(u, v = new THREE.Vector3()) { const a = lerp(this.a0, this.a1, u); return v.set(this.R * Math.sin(a), 0, this.R * Math.cos(a)); }
}
export function makeDial({ R = 1.5, tube = 0.035, color = C.day, ticks = 48 } = {}) {
  const group = new THREE.Group(), SEG = 288, RAD = 12;
  const track = new THREE.Mesh(new THREE.TorusGeometry(R, tube * 0.72, 12, 200), new THREE.MeshPhysicalMaterial({ color: '#cbb8ff', emissive: '#8f7bd0', emissiveIntensity: 0.16, transparent: true, opacity: 0.34, roughness: 0.12, clearcoat: 1, depthWrite: false }));
  track.rotation.x = PI / 2; group.add(track);
  const side = new THREE.Group(); group.add(side); // mirrored for clockwise
  const mat = glowMat(color, 0.95), fill = new THREE.Mesh(new THREE.TubeGeometry(new ArcCurve(R, 0, TAU), SEG, tube, RAD, false), mat); side.add(fill);
  const headMat = glowMat(color, 1.9), head = new THREE.Mesh(new THREE.SphereGeometry(tube * 1.75, 24, 16), headMat); side.add(head);
  const tail = new THREE.Mesh(new THREE.SphereGeometry(tube, 16, 12), mat); tail.position.set(0, 0, R); side.add(tail);
  const mark = new THREE.Mesh(new THREE.SphereGeometry(tube * 1.5, 24, 16), glowMat(C.cream, 0.75)); mark.position.set(0, 0, R); mark.scale.y = 0.8; group.add(mark);
  // graduation ticks just inside the ring; they light up as the head passes
  const tm = new THREE.InstancedMesh(new THREE.BoxGeometry(tube * 0.32, tube * 0.32, tube * 1.9), new THREE.MeshBasicMaterial({ color: 0xffffff }), ticks), o = new THREE.Object3D();
  for (let i = 0; i < ticks; i++) { const a = TAU * i / ticks, big = i % 12 === 0 ? 1.7 : 1; o.position.set(Math.sin(a) * (R - tube * 3.6), 0, Math.cos(a) * (R - tube * 3.6)); o.rotation.y = a; o.scale.set(big * 0.9, 1, big); o.updateMatrix(); tm.setMatrixAt(i, o.matrix); }
  const dim = new THREE.Color(0.10, 0.08, 0.18), lit = hdrFor(color).multiplyScalar(0.9); side.add(tm);
  let P = 0;
  function set(p, ccw = false) {
    P = clamp(p); side.scale.x = ccw ? 1 : -1;
    fill.geometry.setDrawRange(0, Math.floor(P * SEG + 1e-6) * RAD * 6); fill.visible = P > 1 / SEG; tail.visible = P > 0.0005;
    const a = TAU * P; head.position.set(R * Math.sin(a), 0, R * Math.cos(a)); head.visible = P > 0.0005 && P < 0.9995;
    for (let i = 0; i < ticks; i++) tm.setColorAt(i, i / ticks <= P + 1e-6 && P > 0.0005 ? lit : dim); tm.instanceColor.needsUpdate = true;
  }
  function update(t) { headMat.emissiveIntensity = 1.9 + 0.4 * Math.sin(t * 7); head.scale.setScalar(1 + 0.08 * Math.sin(t * 7)); }
  set(0); return { group, set, update };
}
export function makeArrow({ R = 1.5, tube = 0.045, color = C.year, sweep = 2.2, dir = 1 } = {}) {
  const group = new THREE.Group(), SEG = 120, RAD = 12, a0 = -sweep * 0.66, side = new THREE.Group(); group.add(side); side.scale.x = dir;
  const mat = glowMat(color, 0.75), body = new THREE.Mesh(new THREE.TubeGeometry(new ArcCurve(R, a0, a0 + sweep), SEG, tube, RAD, false), mat);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(tube, 16, 12), mat); cap.position.set(R * Math.sin(a0), 0, R * Math.cos(a0));
  const cone = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [2.7, 0], [3.0, 0.14], [2.95, 0.5], [0.26, 6.4], [0, 6.6]].map(([x, y]) => new THREE.Vector2(x * tube, y * tube)), 32), mat), head = new THREE.Group();
  cone.rotation.z = -PI / 2; head.add(cone); side.add(body, cap, head); // cone points along +x at angle 0
  function set(k) {
    k = clamp(k); group.visible = k > 0.002; body.geometry.setDrawRange(0, Math.floor(k * SEG) * RAD * 6);
    const a = a0 + sweep * Math.floor(k * SEG) / SEG; head.position.set(R * Math.sin(a), 0, R * Math.cos(a)); head.rotation.y = a + 2 * tube / R; head.scale.setScalar(eback(prog(k, 0, 0.25)));
  }
  function update(t) { mat.emissiveIntensity = 0.75 + 0.14 * Math.sin(t * 5); }
  set(1); return { group, set, update };
}

// ---------- HUD bars ----------
export function makeBar({ width = 860, height = 54, color = C.year } = {}) {
  const group = new THREE.Group(), r = height / 2, ri = r * 0.8, pad = r - ri, x0 = -width / 2 + pad, full = width - 2 * pad;
  const shell = new THREE.CapsuleGeometry(r, width - height, 12, 40), glassMat = o => new THREE.MeshPhysicalMaterial({ color: '#b9a6f0', emissive: '#5a45a0', emissiveIntensity: 0.12, transparent: true, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.05, depthWrite: false, ...o });
  const back = new THREE.Mesh(shell, glassMat({ side: THREE.BackSide, opacity: 0.22 })), front = new THREE.Mesh(shell, glassMat({ opacity: 0.07 }));
  back.rotation.z = front.rotation.z = PI / 2; back.renderOrder = 1; front.renderOrder = 3; group.add(back, front);
  const streak = new THREE.Mesh(new THREE.CapsuleGeometry(1.5, width - height * 1.5, 4, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 1, 1), transparent: true, opacity: 0.4, depthWrite: false }));
  streak.rotation.z = PI / 2; streak.position.set(0, r * 0.66, r * 0.8); streak.renderOrder = 4; group.add(streak);
  const mat = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(color).multiplyScalar(0.42), emissive: hdrFor(color), emissiveIntensity: 0.52, roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.15 });
  const cyl = new THREE.Mesh(new THREE.CylinderGeometry(ri, ri, 1, 48, 1, true), mat); cyl.rotation.z = PI / 2;
  const sph = new THREE.SphereGeometry(ri, 40, 24), a = new THREE.Mesh(sph, mat), b = new THREE.Mesh(sph, mat); group.add(cyl, a, b);
  const lab = new THREE.Group(); group.add(lab); const LS = height * 0.52, cw = Math.max(...[...'0123456789'].map(d => textWidth(d, LS))), opt = { size: LS, depth: 7, color: C.ink, bevel: 0.012 };
  const slots = [0, 1, 2].map(() => { const g = new THREE.Group(); [...'0123456789'].forEach(d => g.add(makeText(d, opt))); lab.add(g); return g; });
  const words = {}; lab.position.z = r + 8; lab.traverse(m => { m.renderOrder = 4; });
  const xAt = f => x0 + clamp(f) * full; // HUD x of a value, relative to the bar centre
  function set(frac, label = '') {
    lab.position.y = -group.position.y * lab.position.z / 2600; // cancel the perspective shift of a label that floats in front
    const f = clamp(frac), L = f * full, s = Math.min(1, L / (2 * ri)); a.visible = b.visible = L > 0.5; cyl.visible = L > 2 * ri + 0.5;
    a.scale.setScalar(Math.max(s, 0.001)); b.scale.setScalar(Math.max(s, 0.001)); a.position.x = x0 + ri * s; b.position.x = x0 + L - ri * s;
    cyl.scale.y = Math.max(0.001, L - 2 * ri); cyl.position.x = x0 + L / 2;
    const m = /^(\d*)\s*(.*)$/.exec(label), num = m[1], word = m[2]; let x = x0 + L - ri * 0.95, W0 = 0;
    for (const k in words) words[k].visible = false;
    if (word) { const w = words[word] || (words[word] = makeText(word, opt)); w.userData.mesh.renderOrder = 4; if (!w.parent) lab.add(w); w.visible = true; W0 = w.userData.width; w.position.x = x - W0 / 2; x -= W0 + (num ? LS * 0.36 : 0); }
    slots.forEach((g, i) => { const j = num.length - 1 - i; g.visible = j >= 0; if (j < 0) return; g.position.x = x - cw * (i + 0.5); g.children.forEach((q, d) => { q.visible = d === +num[j]; }); });
    lab.visible = !!label && L > W0 + cw * num.length + LS * 0.36 + ri * 1.9;
  }
  set(0); return { group, set, xAt };
}

// ---------- small HUD props ----------
export function makeCheck() {
  const g = new THREE.Group(), R = 45, d = 9, e = 5, pts = [[0, -d], [R - e, -d]];
  for (let i = 1; i <= 6; i++) { const a = -PI / 2 + PI / 2 * i / 6; pts.push([R - e + e * Math.cos(a), -d + e + e * Math.sin(a)]); }
  for (let i = 0; i <= 6; i++) { const a = PI / 2 * i / 6; pts.push([R - e + e * Math.cos(a), d - e + e * Math.sin(a)]); }
  pts.push([R - 9, d], [R - 11, d - 3], [0, d - 3]);
  const coin = new THREE.Mesh(new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), 64), new THREE.MeshPhysicalMaterial({ color: new THREE.Color(C.year).multiplyScalar(0.45), emissive: hdrFor(C.year), emissiveIntensity: 0.5, roughness: 0.28, clearcoat: 0.7, clearcoatRoughness: 0.1 }));
  coin.rotation.x = PI / 2; g.add(coin);
  const w = 5.5, P = [[-20, 1], [-6, -13], [20, 14]], n = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [-(b[1] - a[1]) / l * w, (b[0] - a[0]) / l * w]; }, n1 = n(P[0], P[1]), n2 = n(P[1], P[2]);
  const mid = s => { const dx = n1[0] + n2[0], dy = n1[1] + n2[1], k = 2 * w * w / (dx * dx + dy * dy); return [P[1][0] + s * dx * k, P[1][1] + s * dy * k]; };
  const sh = new THREE.Shape([[P[0][0] + n1[0], P[0][1] + n1[1]], mid(1), [P[2][0] + n2[0], P[2][1] + n2[1]], [P[2][0] - n2[0], P[2][1] - n2[1]], mid(-1), [P[0][0] - n1[0], P[0][1] - n1[1]]].map(p => new THREE.Vector2(...p)));
  const tick = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 5, bevelEnabled: true, bevelThickness: 2, bevelSize: 2, bevelSegments: 3 }), new THREE.MeshPhysicalMaterial({ color: C.ink, roughness: 0.35, clearcoat: 0.6 }));
  tick.position.z = d - 3; g.add(tick); return g;
}
export function makeBracket(width = 64) {
  const h = 20, k = 7, s = new THREE.Shape(), a = width / 2; // open side up
  s.moveTo(-a - k / 2, h); s.lineTo(-a - k / 2, 0); s.lineTo(a + k / 2, 0); s.lineTo(a + k / 2, h); s.lineTo(a - k / 2, h); s.lineTo(a - k / 2, k); s.lineTo(-a + k / 2, k); s.lineTo(-a + k / 2, h); s.closePath();
  const m = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 8, bevelEnabled: true, bevelThickness: 1.6, bevelSize: 1.2, bevelSegments: 2 }), new THREE.MeshPhysicalMaterial({ color: C.gold, emissive: hdrFor(C.gold), emissiveIntensity: 0.55, roughness: 0.25, clearcoat: 1 }));
  m.position.y = -h / 2; const g = new THREE.Group(); g.add(m); return g;
}
export function makeConfetti({ count = 150, origin = [540, 985], seed = 21 } = {}) {
  const group = new THREE.Group(), r = rng(seed), K = 1.7, G = 620; group.position.set(hx(origin[0]), hy(origin[1]), 0);
  const cols = [C.gold, C.year, C.day, C.cream].map(c => new THREE.Color(c)), ribbon = new THREE.TorusGeometry(9, 2.2, 6, 14, 4.4);
  const geos = [new THREE.BoxGeometry(15, 22, 2.4), new THREE.CylinderGeometry(8.5, 8.5, 2.6, 20), ribbon];
  const mat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.2, side: THREE.DoubleSide });
  mat.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * .55;'); };
  const per = [0, 1, 2].map(k => Math.floor(count / 3) + (k < count % 3 ? 1 : 0)), o = new THREE.Object3D(), bits = [];
  const sets = geos.map((g, k) => { const m = new THREE.InstancedMesh(g, mat, per[k]); m.frustumCulled = false; group.add(m);
    bits.push(Array.from({ length: per[k] }, (_, i) => { const a = (r() - 0.5) * 3.1, v = 520 + r() * 900; m.setColorAt(i, cols[Math.floor(r() * 4)]); return { vx: Math.sin(a) * v, vy: Math.cos(a) * v * 0.92 + 60, vz: (r() - 0.35) * 760, r: [r() * TAU, r() * TAU, r() * TAU], w: [(r() - 0.5) * 16, (r() - 0.5) * 16, (r() - 0.5) * 10], s: 0.75 + r() * 0.75, end: 2.3 + r() * 1.05, wob: r() * TAU }; })); return m; });
  const at = (b, u) => { const d = (1 - Math.exp(-K * u)) / K, fall = G / K * (u - d); return [b.vx * d + 14 * Math.sin(u * 5 + b.wob) * Math.min(1, u), b.vy * d - fall, b.vz * d]; };
  function update(u) {
    group.visible = u > 0 && u < 3.4; if (!group.visible) return;
    sets.forEach((m, k) => { bits[k].forEach((b, i) => { const [x, y, z] = at(b, u); o.position.set(x, y, z); o.rotation.set(b.r[0] + b.w[0] * u, b.r[1] + b.w[1] * u, b.r[2] + b.w[2] * u); o.scale.setScalar(Math.max(1e-4, b.s * eout(prog(u, 0, 0.12)) * (1 - eio(prog(u, b.end - 0.6, b.end))))); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }); m.instanceMatrix.needsUpdate = true; });
  }
  update(0); return { group, update, peaks: () => bits.flat().map(b => { let top = -1e9, dwell = 0; for (let u = 0; u < b.end; u += 1 / 60) { const y = at(b, u)[1]; top = Math.max(top, y); if (origin[1] - y > 250 && origin[1] - y < 480) dwell += 1 / 60; } return [origin[1] - top, dwell]; }) };
}
export function makeZs() {
  const group = new THREE.Group(), zs = [0, 1, 2].map(() => { const m = makeText('Z', { size: 58, color: C.cream }); group.add(m); return m; });
  function update(t, alpha = 1) {
    group.visible = alpha > 0.001; if (!group.visible) return;
    zs.forEach((m, i) => { const k = (((t * 0.42 + i / 3) % 1) + 1) % 1, s = alpha * (0.45 + 0.75 * k) * eout(prog(k, 0, 0.2)) * (1 - eio(prog(k, 0.78, 1))); m.position.set(hx(800 + 110 * k + 10 * Math.sin(k * 8 + i)), hy(735 - 150 * k), 40 * k); m.rotation.set(0.15, -0.45 + 0.5 * Math.sin(t * 1.7 + i * 2), 0.22 * Math.sin(t * 1.3 + i)); m.scale.setScalar(Math.max(0.001, s)); m.visible = s > 0.01; });
  }
  update(0, 0); return { group, update };
}
export function hudLights(scene) {
  const add = (c, i, x, y, z) => { const l = new THREE.DirectionalLight(c, i); l.position.set(x, y, z); scene.add(l); return l; };
  return { key: add('#fff1dc', 2.1, -0.7, 1.1, 1.6), fill: add('#9fb4ff', 0.7, 1.4, 0.1, 1.2), under: add('#ff9ec4', 0.9, 0.3, -1.6, 0.7), rim: add('#ffffff', 1.4, 0.4, 1.4, -0.9) };
}
