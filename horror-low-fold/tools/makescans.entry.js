// Runs in the page: builds the house, then plays laser scanner. See makescans.cjs. File layout is documented in src/scan.js (decode).
import { THREE, rng, clamp } from '../src/core.js';
import * as PLAN from '../src/plan.js';
import { MeshBVH } from 'three-mesh-bvh';
import * as INT from 'maybe:interior';
import * as PROPS from 'maybe:props';
import * as IT from 'maybe:it';
const { ROOMS, DOORWAY, DOORWAYS, FRONT_DOOR, STAIRS, WINDOWS, FURNITURE, MIRRORS, mirrorNormal, SCANS, SCANNER_H, IT_AT, X0, X1, Z0, Z1, Y0, Y1, CEIL0, CEIL1, EAVES, RIDGE, RIDGE_Z, WALL, OUTER } = PLAN;
const V = (x, y, z) => new THREE.Vector3(x, y, z), box = (x0, x1, y0, y1, z0, z1) => { const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0); g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); return g; };

// ---------- plain geometry from the plan (used until the real modules exist, and always for the outside of the house) ----------
const parts = []; const add = (g, refl = 0.8, xf) => { if (xf) g.applyMatrix4(xf); parts.push([g, refl]); };
function wall(axis, c0, c1, a0, a1, y0, y1, holes, refl) { // slab between c0..c1 on its normal axis, with rectangular holes [a0, a1, y0, y1]
  const A = [...new Set([a0, a1, ...holes.flatMap(h => [h[0], h[1]])])].filter(a => a >= a0 && a <= a1).sort((p, q) => p - q), B = [...new Set([y0, y1, ...holes.flatMap(h => [h[2], h[3]])])].filter(y => y >= y0 && y <= y1).sort((p, q) => p - q);
  for (let i = 0; i < A.length - 1; i++) for (let j = 0; j < B.length - 1; j++) { const a = (A[i] + A[i + 1]) / 2, y = (B[j] + B[j + 1]) / 2; if (holes.some(h => a > h[0] && a < h[1] && y > h[2] && y < h[3])) continue; add(axis === 'x' ? box(c0, c1, B[j], B[j + 1], A[i], A[i + 1]) : box(A[i], A[i + 1], B[j], B[j + 1], c0, c1), refl); }
}
const at = (p, yaw) => new THREE.Matrix4().makeRotationY(yaw).setPosition(...p), F = FURNITURE;
function outside() {
  const win = side => WINDOWS.filter(w => w.wall === side).map(w => [w.x - w.w / 2, w.x + w.w / 2, w.y, w.y + w.h]), d = FRONT_DOOR, O = OUTER;
  const s = 0.03; // outer skin only: the inner faces come from the interior
  wall('z', Z1 + s, Z1 + O, X0 - O, X1 + O, -0.1, EAVES, [...win('front'), [d.x - d.w / 2, d.x + d.w / 2, -0.1, d.h]], 0.62); wall('z', Z0 - O, Z0 - s, X0 - O, X1 + O, -0.1, EAVES, win('back'), 0.62);
  wall('x', X0 - O, X0 - s, Z0 - O, Z1 + O, -0.1, EAVES, [], 0.62); wall('x', X1 + s, X1 + O, Z0 - O, Z1 + O, -0.1, EAVES, [], 0.62);
  for (const x of [X0 - O, X1 + s]) { const sh = new THREE.Shape([new THREE.Vector2(-(Z1 + O), EAVES), new THREE.Vector2(-(Z0 - O), EAVES), new THREE.Vector2(-RIDGE_Z, RIDGE)]), g = new THREE.ExtrudeGeometry(sh, { depth: O - s, bevelEnabled: false }); g.rotateY(Math.PI / 2); g.translate(x, 0, 0); add(g, 0.62); }
  for (const [ze, dir] of [[Z1 + O + 0.25, 1], [Z0 - O - 0.25, -1]]) { const run = Math.abs(ze - RIDGE_Z), h = RIDGE - EAVES + 0.12, len = Math.hypot(run, h), rows = 26; for (let i = 0; i < rows; i++) { const g = box(X0 - O - 0.12, X1 + O + 0.12, 0, 0.02, 0, len / rows + 0.05); g.rotateX(0.045); g.translate(0, 0.02, i * len / rows); g.applyMatrix4(new THREE.Matrix4().makeRotationX(Math.atan2(h, run))); if (dir < 0) g.scale(1, 1, -1); g.translate(0, RIDGE + 0.1, RIDGE_Z); add(g, 0.5); } }
  for (const x of [X0 + 0.1, X1 - 0.1]) { add(box(x - 0.45, x + 0.45, RIDGE - 0.7, RIDGE + 1.05, RIDGE_Z - 0.32, RIDGE_Z + 0.32), 0.6); add(box(x - 0.5, x + 0.5, RIDGE + 1.05, RIDGE + 1.17, RIDGE_Z - 0.37, RIDGE_Z + 0.37), 0.6); for (const o of [-0.22, 0.2]) { const g = new THREE.CylinderGeometry(0.1, 0.13, 0.4, 14, 1, true); g.translate(x + o, RIDGE + 1.36, RIDGE_Z); add(g, 0.75); } }
}
function insideBoxes() {
  const e = 0.03, hw = WALL / 2, win = side => WINDOWS.filter(w => w.wall === side).map(w => [w.x - w.w / 2, w.x + w.w / 2, w.y, w.y + w.h]), d = FRONT_DOOR, dw = DOORWAY.w / 2, hole = k => { const q = DOORWAYS[k]; return [q.c - dw, q.c + dw, q.y, q.y + DOORWAY.h]; };
  add(box(X0, X1, -0.05, 0, Z0, Z1), 0.6); add(box(X0, X1, CEIL1, CEIL1 + 0.05, Z0, Z1), 0.9);
  const s = STAIRS; for (const [a, b, c, f] of [[X0, s.x0, Z0, Z1], [s.x1, X1, Z0, Z1], [s.x0, s.x1, s.z0, Z1], [s.x0, s.x1, Z0, s.z1]]) { add(box(a, b, CEIL0, CEIL0 + 0.02, c, f), 0.9); add(box(a, b, CEIL0 + 0.02, Y1, c, f), 0.6); }
  wall('z', Z1, Z1 + e, X0, X1, 0, CEIL1, [...win('front'), [d.x - d.w / 2, d.x + d.w / 2, 0, d.h]], 0.85); wall('z', Z0 - e, Z0, X0, X1, 0, CEIL1, win('back'), 0.85); wall('x', X0 - e, X0, Z0, Z1, 0, CEIL1, [], 0.85); wall('x', X1, X1 + e, Z0, Z1, 0, CEIL1, [], 0.85);
  wall('x', -1.1 - hw, -1.1 + hw, Z0, Z1, 0, CEIL0, [hole('kitchen')], 0.85); wall('x', 1.1 - hw, 1.1 + hw, Z0, Z1, 0, CEIL0, [hole('parlour')], 0.85);
  wall('x', -1.1 - hw, -1.1 + hw, Z0, 0.6, Y1, CEIL1, [hole('bath')], 0.85); wall('x', 1.1 - hw, 1.1 + hw, Z0, 0.6, Y1, CEIL1, [hole('back')], 0.85); wall('z', 0.6 - hw, 0.6 + hw, X0, X1, Y1, CEIL1, [hole('front')], 0.85);
  add(box(-d.w / 2, d.w / 2, 0, d.h, Z1 + 0.05, Z1 + 0.1), 0.55);
  for (let i = 0; i < s.steps; i++) add(box(s.x0, s.x1, i * s.rise, (i + 1) * s.rise, s.z0 - (i + 1) * s.run, s.z0 - i * s.run), 0.6);
  for (let i = 0; i < 14; i++) { const z = s.z0 - i * s.run; if (i < 13) add(box(s.x1 - 0.02, s.x1 + 0.02, (i + 1) * s.rise, (i + 1) * s.rise + 0.85, z - 0.12, z - 0.08), 0.8); add(box(s.x1 - 0.015, s.x1 + 0.015, Y1, Y1 + 0.85, z - 0.1, z - 0.07), 0.8); }
  add(box(s.x1 - 0.03, s.x1 + 0.03, Y1 + 0.85, Y1 + 0.9, s.z1, s.z0), 0.8);
  for (const w of WINDOWS) { const z = w.wall === 'front' ? Z1 + 0.2 : Z0 - 0.2; add(box(w.x - 0.015, w.x + 0.015, w.y, w.y + w.h, z - 0.02, z + 0.02), 0.95); add(box(w.x - w.w / 2, w.x + w.w / 2, w.y + w.h / 2 - 0.02, w.y + w.h / 2 + 0.02, z - 0.02, z + 0.02), 0.95); }
}
function furnitureBoxes() {
  const legs = (m, x, z, h, t = 0.02, r = 0.7) => { for (const a of [-1, 1]) for (const b of [-1, 1]) add(box(a * x - t, a * x + t, 0, h, b * z - t, b * z + t), r, m); };
  const chair = m => { legs(m, 0.19, 0.19, 0.45); add(box(-0.21, 0.21, 0.44, 0.48, -0.21, 0.21), 0.7, m); for (const x of [-0.19, 0.19]) add(box(x - 0.018, x + 0.018, 0.48, 0.95, -0.21, -0.17), 0.7, m); for (const y of [0.62, 0.76, 0.9]) add(box(-0.19, 0.19, y - 0.03, y + 0.03, -0.2, -0.18), 0.7, m); };
  chair(at(F.chair.p, F.chair.yaw)); chair(at(F.tableChair.p, F.tableChair.yaw)); let m = at(F.table.p, 0); legs(m, 0.68, 0.38, 0.72, 0.035); add(box(-0.75, 0.75, 0.71, 0.75, -0.45, 0.45), 0.7, m);
  m = at(F.sink.p, 0); add(box(-0.6, 0.6, 0, 0.88, -0.3, 0.3), 0.9, m); m = at(F.range.p, F.range.yaw); add(box(-0.5, 0.5, 0, 0.9, -0.3, 0.3), 0.35, m); m = at(F.dresser.p, F.dresser.yaw); add(box(-0.6, 0.6, 0, 0.85, -0.25, 0.25), 0.65, m); add(box(-0.6, 0.6, 0.85, 1.95, -0.25, -0.05), 0.65, m);
  m = at(F.fireplace.p, F.fireplace.yaw); add(box(-0.75, -0.45, 0, 1.15, 0, 0.35), 0.8, m); add(box(0.45, 0.75, 0, 1.15, 0, 0.35), 0.8, m); add(box(-0.8, 0.8, 1.1, 1.18, 0, 0.42), 0.8, m); add(box(-0.45, 0.45, 0.85, 1.1, 0, 0.3), 0.5, m);
  m = at(F.armchair.p, F.armchair.yaw); add(box(-0.4, 0.4, 0.12, 0.45, -0.4, 0.4), 0.55, m); add(box(-0.4, 0.4, 0.45, 1.0, -0.42, -0.25), 0.55, m); for (const x of [-0.45, 0.33]) add(box(x, x + 0.12, 0.12, 0.65, -0.4, 0.4), 0.55, m);
  for (const [q, w, l] of [[F.bed, 0.7, 1], [F.bedFront, 0.7, 1]]) { m = at(q.p, q.yaw); legs(m, w, l, 0.6); add(box(-w, w, 0.3, 0.34, -l, -l + 0.04), 0.7, m); add(box(-w, w, 0.3, 0.34, l - 0.04, l), 0.7, m); for (const x of [-w, w]) add(box(x - 0.02, x + 0.02, 0.29, 0.35, -l, l), 0.7, m); for (let i = 0; i < 14; i++) add(box(-w, w, 0.31, 0.33, -l + 0.1 + i * 0.14, -l + 0.17 + i * 0.14), 0.6, m); for (let i = 0; i < 9; i++) add(box(-w + i * w / 4 - 0.01, -w + i * w / 4 + 0.01, 0.34, 1.05, -l, -l + 0.02), 0.75, m); add(box(-w, w, 1.04, 1.08, -l - 0.01, -l + 0.03), 0.75, m); }
  m = at(F.drawers.p, F.drawers.yaw); add(box(-0.45, 0.45, 0.06, 0.95, -0.25, 0.22), 0.65, m); for (const y of [0.1, 0.38, 0.66]) add(box(-0.42, 0.42, y, y + 0.25, 0.22, 0.24), 0.72, m); m = at(F.bathtub.p, 0); for (const b of [[-0.35, 0.35, 0.1, 0.16, -0.8, 0.8], [-0.38, -0.33, 0.1, 0.58, -0.8, 0.8], [0.33, 0.38, 0.1, 0.58, -0.8, 0.8], [-0.38, 0.38, 0.1, 0.58, -0.84, -0.79], [-0.38, 0.38, 0.1, 0.58, 0.79, 0.84]]) add(box(...b), 0.95, m);
}
function mirrorBoxes() { for (const m of MIRRORS) { const n = mirrorNormal(m), g = box(-m.s[0] / 2 - 0.025, m.s[0] / 2 + 0.025, -m.s[1] / 2 - 0.025, m.s[1] / 2 + 0.025, -0.03, -0.004); const M = new THREE.Matrix4().lookAt(V(0, 0, 0), n.clone().negate(), V(0, 1, 0)).setPosition(...m.p); add(g, 0.7, M); } }
function itBoxes(pose) { // stand-in: tall, thin, bent at the neck
  const l = [], cap = (a, b, r) => { const d = b.clone().sub(a), g = new THREE.CapsuleGeometry(r, d.length(), 6, 16); g.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize())).setPosition(...a.clone().add(b).multiplyScalar(0.5).toArray())); l.push(g); };
  cap(V(0, 1.05, 0), V(0, 1.95, 0), 0.13); for (const s of [-1, 1]) { cap(V(s * 0.09, 0.05, 0), V(s * 0.08, 1.05, 0), 0.065); cap(V(s * 0.2, 1.88, 0), V(s * 0.24, 1.2, 0.02), 0.04); cap(V(s * 0.24, 1.2, 0.02), V(s * 0.23, 0.55, 0.06), 0.032); for (let i = 0; i < 4; i++) cap(V(s * 0.23, 0.55, 0.03 + i * 0.022), V(s * 0.23, 0.36, 0.03 + i * 0.026), 0.009); }
  cap(V(0, 2.0, 0.02), V(0, 2.08, 0.16), 0.055); cap(V(0, 2.06, 0.2), V(0, 1.96, 0.3), 0.1); return l;
}

// ---------- triangles -> BVH ----------
function soup(list) { // [[geometry, refl]] -> { bvh, refl per triangle }
  let n = 0; const g2 = list.map(([g, r]) => { const h = g.index ? g.toNonIndexed() : g; n += h.attributes.position.count; return [h, r]; });
  const pos = new Float32Array(n * 3), refl = new Float32Array(n / 3); let o = 0; for (const [h, r] of g2) { const a = h.attributes.position, c = h.attributes.color; for (let i = 0; i < a.count; i++) { pos[(o + i) * 3] = a.getX(i); pos[(o + i) * 3 + 1] = a.getY(i); pos[(o + i) * 3 + 2] = a.getZ(i); } if (c) for (let i = 0; i < a.count; i += 3) refl[(o + i) / 3] = reflOf(c.getX(i), c.getY(i), c.getZ(i)); else refl.fill(r, o / 3, (o + a.count) / 3); o += a.count; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); return { bvh: new MeshBVH(g, { indirect: true, targetLeafSize: 6 }), refl, tris: n / 3 };
}
const reflOf = (r, g, b) => clamp(0.34 + 0.66 * Math.pow(0.25 * r + 0.65 * g + 0.1 * b, 0.45), 0.3, 1), SURF = { floor: 0.62, boards: 0.62, ceiling: 0.95, ceil: 0.95, paint: 0.85, stone: 0.6, door: 0.5, stairs: 0.6, wood: 0.65, trim: 0.55, wall: 0.85, tile: 0.7 };
const seeThrough = m => !m || m.visible === false || m.isShaderMaterial && m.transparent || m.blending === THREE.AdditiveBlending || (m.transparent && m.opacity < 0.95) || m.transmission > 0 || /glass|dust|glow|beam|halo/i.test(m.name || '');
function meshes(root, out, skip) {
  root.updateMatrixWorld(true);
  const walk = o => { if ((!o.visible && o !== root) || (skip && skip(o))) return; if (o.isMesh && o.geometry?.attributes.position && !seeThrough(Array.isArray(o.material) ? o.material[0] : o.material)) {
    const m = Array.isArray(o.material) ? o.material[0] : o.material, c = m.color || { r: 0.5, g: 0.5, b: 0.5 }, refl = o.userData.surface ? SURF[o.userData.surface] ?? 0.82 : reflOf(c.r, c.g, c.b), I = new THREE.Matrix4();
    for (let i = 0; i < (o.isInstancedMesh ? o.count : 1); i++) { let g = o.geometry; g = new THREE.BufferGeometry().setAttribute('position', g.attributes.position.clone()).setIndex(g.index); if (o.geometry.attributes.color) g.setAttribute('color', o.geometry.attributes.color); if (o.isInstancedMesh) { o.getMatrixAt(i, I); g.applyMatrix4(I.premultiply(o.matrixWorld)); } else g.applyMatrix4(o.matrixWorld); out.push([g, refl]); }
  } o.children.forEach(walk); }; walk(root);
}

// ---------- surface detail the laser would pick up as brightness ----------
const H3 = (x, y, z) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const sm = f => f * f * (3 - 2 * f), L = (a, b, k) => a + (b - a) * k;
const vn = (x, y, z) => { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), a = sm(x - i), b = sm(y - j), c = sm(z - k); return L(L(L(H3(i, j, k), H3(i + 1, j, k), a), L(H3(i, j + 1, k), H3(i + 1, j + 1, k), a), b), L(L(H3(i, j, k + 1), H3(i + 1, j, k + 1), a), L(H3(i, j + 1, k + 1), H3(i + 1, j + 1, k + 1), a), b), c); };
const fb = (x, y, z) => vn(x, y, z) * 0.55 + vn(x * 2.1 + 9, y * 2.1, z * 2.1) * 0.28 + vn(x * 4.7, y * 4.7 + 5, z * 4.7) * 0.17;
function detail(x, y, z, ny) {
  if (ny > 0.8) { const b = Math.floor(z / 0.145), f = z / 0.145 - b, seam = Math.min(f, 1 - f) < 0.07 ? 0.3 : 1; return seam * (0.7 + 0.45 * H3(b, 3, y > 1 ? 1 : 0)) * (0.75 + 0.5 * vn(x * 2.2, b, z * 30)); }
  const damp = fb(x * 1.3, y * 1.3, z * 1.3), stain = (0.72 + 0.42 * sm(clamp((damp - 0.25) / 0.4))) * (0.86 + 0.28 * vn(x * 14, y * 14, z * 14)); if (ny < -0.8) return stain;
  const s = (Math.abs(x) > 4.7 || Math.abs(Math.abs(x) - 1.1) < 0.1 ? z : x) / 0.105, st = Math.abs(s - Math.floor(s) - 0.5) < 0.2 ? 0.86 : 1.06; return stain * st;
}

// ---------- the scanner ----------
const gauss = r => { const a = r() + r() + r() + r() - 2; return a * 0.9; };
let HOUSE, glass; // set in build(): the BVH with mirrors up / turned, and the glass quads
const ray = new THREE.Ray(), hitOut = { d: 0, refl: 0, cos: 0, ny: 0, it: false, n: V(0, 0, 0) };
function cast(o, d, S, itS, far = 40) {
  ray.origin.copy(o); ray.direction.copy(d); const h = S.bvh.raycastFirst(ray, THREE.DoubleSide, 0.02, far), i = itS ? itS.bvh.raycastFirst(ray, THREE.DoubleSide, 0.02, far) : null, q = i && (!h || i.distance < h.distance) ? i : h; if (!q) return null;
  hitOut.d = q.distance; hitOut.it = q === i; hitOut.refl = q === i ? 0.95 : S.refl[q.faceIndex]; hitOut.cos = Math.abs(q.face.normal.dot(d)); hitOut.ny = q.face.normal.y * -Math.sign(q.face.normal.dot(d)); hitOut.n.copy(q.face.normal); return hitOut;
}
const mirrorsAt = () => MIRRORS.map(m => { const n = mirrorNormal(m), M = new THREE.Matrix4().lookAt(V(0, 0, 0), n.clone().negate(), V(0, 1, 0)); return { id: m.id, p: V(...m.p), n, x: V(1, 0, 0).applyMatrix4(M), y: V(0, 1, 0).applyMatrix4(M), w: m.s[0] / 2, h: m.s[1] / 2 }; });
function hitGlass(o, d, max) { let best = null; for (const m of glass) { const k = d.dot(m.n); if (k > -1e-3) continue; const t = (m.p.x - o.x) * m.n.x + (m.p.y - o.y) * m.n.y + (m.p.z - o.z) * m.n.z, u = t / k; if (u < 0.05 || u > max || (best && u > best.t)) continue; const qx = o.x + d.x * u - m.p.x, qy = o.y + d.y * u - m.p.y, qz = o.z + d.z * u - m.p.z; if (Math.abs(qx * m.x.x + qy * m.x.y + qz * m.x.z) < m.w && Math.abs(qx * m.y.x + qy * m.y.y + qz * m.y.z) < m.h) best = { t: u, m }; } return best; }
const FALSE_SPOT = { p: [-0.3, Y0, 1.09], yaw: Math.atan2(-4.68 + 0.3, -4.3 - 1.09) }; // where mirror 'kitchen' really sees IT: in the hall beyond the kitchen doorway
const F_FALSE = 1, F_IT = 2, F_MAN = 4, F_OUT = 8, F_FINE = 128, ITID = { corner: 1, window: 2, stairs: 3, falseRoom: 4, parlourDoor: 5 };
const bright = (h, r, x, y, z) => (h.it ? 0.2 + 0.74 * Math.pow(h.cos, 1.15) : h.refl * detail(x, y, z, h.ny) * (0.3 + 0.7 * Math.pow(h.cos, 0.6)) / (1 + r * r / 90));
const o2 = V(0, 0, 0), d2 = V(0, 0, 0);
// one laser shot; returns the measured point { x, y, z, r, i, f } (r: total path) or null
const shot = { x: 0, y: 0, z: 0, r: 0, i: 0, f: 0, n: 0 };
// a normal in one byte: octahedral, 15 x 15 steps (the sign does not matter: it only dims surfaces seen edge-on)
const oct = (x, y, z) => { const k = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1; x /= k; y /= k; z /= k; if (y < 0) { x = -x; z = -z; } return Math.round((x + z + 1) * 7) * 15 + Math.round((x - z + 1) * 7); };
function fire(o, d, S, { itS = null, itBounce = null, itId = 0, mirrors = false, man = null }) {
  let h = cast(o, d, S, itS), r = h ? h.d : 40, f = 0; const g = mirrors ? hitGlass(o, d, r + 0.05) : null;
  if (g) { o2.copy(o).addScaledVector(d, g.t); d2.copy(d).addScaledVector(g.m.n, -2 * d.dot(g.m.n)); h = cast(o2, d2, S, itBounce); if (!h) return null; r = g.t + h.d; f = F_FALSE; shot.i = bright(h, r, o2.x + d2.x * h.d, o2.y + d2.y * h.d, o2.z + d2.z * h.d) * 0.85; const m = h.n, k = 2 * m.dot(g.m.n); shot.n = oct(m.x - k * g.m.n.x, m.y - k * g.m.n.y, m.z - k * g.m.n.z); }
  else if (man) { const q = man(o, d, r); if (q) { shot.r = q.r; shot.i = q.i; shot.f = F_MAN; shot.n = oct(1, 0, 0); shot.x = o.x + d.x * q.r; shot.y = o.y + d.y * q.r; shot.z = o.z + d.z * q.r; return shot; } }
  if (!h) return null;
  if (h.it) f |= F_IT | (itId << 4); shot.r = r; shot.f = f; shot.x = o.x + d.x * r; shot.y = o.y + d.y * r; shot.z = o.z + d.z * r; if (!g) { shot.i = bright(h, r, shot.x, shot.y, shot.z); shot.n = oct(h.n.x, h.n.y, h.n.z); }
  if (!f && (shot.x < X0 - 0.5 || shot.x > X1 + 0.5 || shot.z < Z0 - 0.5 || shot.z > Z1 + 0.5)) shot.f |= F_OUT;
  return shot;
}
const EL0 = -64 * Math.PI / 180, EL1 = Math.PI / 2, NAZ = 1360, NEL = 580;
export function scanFile(name, o, S, opt) {
  const { az0 = 0, extra = [] } = opt, r = rng(name.length * 977 + 5), range = new Uint16Array(NAZ * NEL), inten = new Uint8Array(NAZ * NEL), flag = new Uint8Array(NAZ * NEL), norm = new Uint8Array(NAZ * NEL), d = V(0, 0, 0), da = 2 * Math.PI / NAZ, de = (EL1 - EL0) / NEL; let n = 0, nit = 0, nf = 0;
  for (let a = 0; a < NAZ; a++) for (let e = 0; e < NEL; e++) { const k = a * NEL + e, az = az0 - (a + 0.5 + (H3(k, 1, 7) - 0.5) * 0.7) * da, el = EL0 + (e + 0.5 + (H3(k, 2, 7) - 0.5) * 0.7) * de; // the same tiny jitter is applied again when decoding
    if (H3(k, 3, 7) > Math.cos(el) * 1.15) continue; // lines crowd together towards the zenith: thin them
    d.set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)); const q = fire(o, d, S, opt); if (!q || q.r > 15.9) continue; if (q.r < 1.7 && !(q.f & F_IT) && H3(k, 4, 7) > Math.pow(q.r / 1.7, 1.4)) continue;
    if ((q.f & F_OUT) && H3(k, 5, 7) < (q.r - 4) / 9) continue;
    range[k] = clamp(Math.round((q.r + gauss(r) * (q.f & F_MAN ? 0.004 : 0.0016)) * 4096), 1, 65535); inten[k] = clamp(q.i * (0.86 + 0.28 * r()) * 255, 3, 255); flag[k] = q.f; norm[k] = q.n; n++; if (q.f & F_IT) nit++; if (q.f & F_FALSE) nf++; }
  return { name, o, az0, range, inten, flag, norm, extra, n, nit, nf };
}
function packScan(s) {
  const E = s.extra, b = new ArrayBuffer(64 + s.range.length * 5 + E.length * 11), dv = new DataView(b), cells = s.range.length; const p = 64 + cells * 5;
  [0x3146534c, NAZ, NEL, E.length].forEach((v, i) => dv.setUint32(i * 4, v, true)); [s.az0, EL0, EL1, s.o.x, s.o.y, s.o.z].forEach((v, i) => dv.setFloat32(16 + i * 4, v, true));
  new Uint16Array(b, 64, cells).set(s.range); new Uint8Array(b, 64 + cells * 2, cells).set(s.inten); new Uint8Array(b, 64 + cells * 3, cells).set(s.flag); new Uint8Array(b, 64 + cells * 4, cells).set(s.norm);
  packExtra(dv, p, E, s.o); return b;
}
function packExtra(dv, p, E, o) { const n = E.length, w = (f, off, fn) => E.forEach((e, i) => fn(p + off * n + i * f, e)); // columns: xyz i16, sweep u16, inten u8, flag u8
  w(6, 0, (q, e) => { for (let j = 0; j < 3; j++) dv.setInt16(q + j * 2, clamp(Math.round((e[j] - [o.x, o.y, o.z][j]) * 2000), -32767, 32767), true); }); w(2, 6, (q, e) => dv.setUint16(q, clamp(e[3]) * 65535, true)); w(1, 8, (q, e) => dv.setUint8(q, clamp(e[4] * 255, 3, 255))); w(1, 9, (q, e) => dv.setUint8(q, e[5])); w(1, 10, (q, e) => dv.setUint8(q, e[6] || 0)); }
const save = async (name, buf) => { const u = new Uint8Array(buf); let s = ''; const parts = []; for (let i = 0; i < u.length; i += 24576) parts.push(btoa(String.fromCharCode.apply(null, u.subarray(i, i + 24576)))); await window.saveBin(name, parts.join('')); };
const sweepOf = (az0, x, z) => { let k = (az0 - Math.atan2(z, x)) / (2 * Math.PI); return k - Math.floor(k); };

// a second, finer pass over IT ("detail scan"): every edge measured many times over
function finePass(o, S, itS, itId, az0, max) {
  const P = itS.bvh.geometry.attributes.position; let a0 = 1e9, a1 = -1e9, e0 = 1e9, e1 = -1e9; const c = itS.bvh.getBoundingBox(new THREE.Box3()).getCenter(V(0, 0, 0)), ac = Math.atan2(c.z - o.z, c.x - o.x);
  for (let i = 0; i < P.count; i++) { const x = P.getX(i) - o.x, y = P.getY(i) - o.y, z = P.getZ(i) - o.z; let a = Math.atan2(z, x) - ac; a -= Math.round(a / (2 * Math.PI)) * 2 * Math.PI; const e = Math.atan2(y, Math.hypot(x, z)); a0 = Math.min(a0, a); a1 = Math.max(a1, a); e0 = Math.min(e0, e); e1 = Math.max(e1, e); }
  const out = [], r = rng(77), step = Math.sqrt((a1 - a0) * (e1 - e0) * 0.6 / max), d = V(0, 0, 0);
  for (let a = a0; a < a1; a += step) for (let e = e0; e < e1; e += step) { const az = ac + a + (r() - 0.5) * step * 0.6, el = e + (r() - 0.5) * step * 0.6; d.set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)); const q = fire(o, d, S, { itS, itId }); if (!q || !(q.f & F_IT)) continue; const k = 1 + gauss(r) * 0.0009 / q.r; out.push([o.x + (q.x - o.x) * k, o.y + (q.y - o.y) * k, o.z + (q.z - o.z) * k, sweepOf(az0, d.x, d.z), q.i * (0.88 + 0.24 * r()), q.f | F_FINE, q.n]); }
  const bb = itS.bvh.getBoundingBox(new THREE.Box3()), ys = out.map(q => q[1]).sort((p, q) => p - q), n10 = Array.from({ length: 10 }, (_, i) => out.filter(q => Math.min(9, Math.floor((q[1] - bb.min.y) / (bb.max.y - bb.min.y) * 10)) === i).length);
  console.log(`  IT ${bb.min.y.toFixed(2)}..${bb.max.y.toFixed(2)} m, measured ${ys[0]?.toFixed(2)}..${ys.at(-1)?.toFixed(2)} m; dots per tenth of its height, feet to head: ${n10.join(' ')}`);
  return out;
}
const HALL_EYES = [], KITCHEN_EYES = []; for (const z of [-3.6, -2.7, -1.2, -0.3, 1.6, 2.8]) for (const x of [-3.9, -2.9, -2, -1.5]) KITCHEN_EYES.push(V(x, SCANNER_H, z)); for (const z of [-4.2, -3, -1.9, -0.7, 0.35, 1.2, 2.1, 3]) for (const x of [-0.65, 0, 0.65]) if (!(x < -0.5 && z < -0.9 && z > -4)) HALL_EYES.push(V(x, SCANNER_H, z)); for (const z of [-4.2, -2.6, -1]) HALL_EYES.push(V(0.5, Y1 + SCANNER_H, z));
// the rooms behind the glass, measured from several tripod positions: they all fall into the same reversed space
function mirrorPass(origins, S, { az0, main, max, ids, itB = null, itId = 0, itMax = 0, far = 11 }) {
  const out = [], its = [], r = rng(991), d = V(0, 0, 0), p = V(0, 0, 0), vox = new Set();
  for (const o of origins) for (const m of glass) { if (ids && !ids.includes(m.id)) continue; const dist = o.distanceTo(m.p); if (m.p.clone().sub(o).dot(m.n) > -0.1 || dist > 6) continue;
    const one = itB && o === main && m.id === 'kitchen', N = one ? 620 : 150, st = 2 * Math.max(m.w, m.h) / N;
    for (let u = -m.w; u < m.w; u += st) for (let v = -m.h; v < m.h; v += st) { p.copy(m.p).addScaledVector(m.x, u + (r() - 0.5) * st).addScaledVector(m.y, v + (r() - 0.5) * st); d.copy(p).sub(o); const L0 = d.length(); d.multiplyScalar(1 / L0); if (d.dot(m.n) > -0.05) continue;
      const h0 = cast(o, d, S, null); if (h0 && h0.d < L0 - 0.045) continue; o2.copy(p); d2.copy(d).addScaledVector(m.n, -2 * d.dot(m.n)); const h = cast(o2, d2, S, one ? itB : null, far); if (!h) continue; const L1 = L0 + h.d, X = o2.x + d2.x * h.d, Y = o2.y + d2.y * h.d, Z = o2.z + d2.z * h.d; if (X < X0 - 0.4 || X > X1 + 0.4 || Z < Z0 - 0.4 || Z > Z1 + 0.4) continue;
      const it = h.it, i = bright(h, L1, X, Y, Z) * 0.9, q = [o.x + d.x * L1 + gauss(r) * 0.0015, o.y + d.y * L1 + gauss(r) * 0.0015, o.z + d.z * L1 + gauss(r) * 0.0015, sweepOf(az0, p.x - main.x, p.z - main.z), i * (0.86 + 0.28 * r()), F_FALSE | (it ? F_IT | F_FINE | (itId << 4) : 0), 0]; { const w = h.n, k = 2 * w.dot(m.n); q[6] = oct(w.x - k * m.n.x, w.y - k * m.n.y, w.z - k * m.n.z); }
      if (it) { its.push(q); continue; } const key = `${m.id}${Math.floor(q[0] / 0.018)},${Math.floor(q[1] / 0.018)},${Math.floor(q[2] / 0.018)}`; if (vox.has(key)) continue; vox.add(key); out.push(q); } }
  const thin = (l, n) => { const k = n / l.length; return k >= 1 ? l : l.filter((_, i) => H3(i, 5, 5) < k); }; console.log(`  mirrors: ${out.length} false points, ${its.length} of IT`); return [...thin(out, max), ...thin(its, itMax)];
}
// the person in the escape scan: he moved with the turning head, so each height was measured at a different moment: only drawn-out grey streaks are left
// the 'ghost' scan: somebody crosses the parlour itself, east to west, while the head turns the same way. Rays that meet a streak stop there, so the wall behind gets a broken shadow
const GZ = -1.45, GX0 = 1.35, GX1 = 4.25; // his path
function ghost(o, d, wallR) {
  if (d.z > -0.1) return null; const y0 = o.y + d.y * (GZ - o.z) / d.z; if (y0 < 0.02 || y0 > 1.74) return null; const b = Math.floor(y0 / 0.0105), h = k => H3(b, k, 97), body = y0 > 1.45 ? 0.3 : y0 > 0.8 ? 0.64 : 0.42; if (h(0) > body) return null;
  const z = GZ + (h(1) - 0.5) * 0.34, R = (z - o.z) / d.z, x = o.x + d.x * R, a = GX0 + 1.5 * h(2) * h(3), e = GX1 - 1.4 * h(4) * h(5); if (R > wallR - 0.02 || x < a || x > e) return null; const k = (x - a) / (e - a), gap = vn(x * 2.3 + h(6) * 90, b * 3.1, 5); if (gap < 0.36) return null;
  return { r: R + (vn(x * 1.3 + 70, b, 3) - 0.5) * 0.22, i: (0.12 + 0.46 * h(7) * h(8)) * sm(clamp((gap - 0.36) * 5)) * sm(clamp(Math.min(k, 1 - k) * 4)) + 0.05 };
}
function ghostPass(o, S, az0) { const out = [], d = V(0, 0, 0), r = rng(13), P = NAZ * 2.4; for (let a = 0; a < P; a++) { const az = a / P * 2 * Math.PI; if (Math.sin(az) > -0.5) continue; for (let e = 0; e < 1400; e++) { const el = -0.65 + e / 1400 * 0.85; d.set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)); const h = cast(o, d, S, null), q = ghost(o, d, h ? h.d : 40); if (!q || r() > 0.4) continue; out.push([o.x + d.x * q.r, o.y + d.y * q.r + gauss(r) * 0.0015, o.z + d.z * q.r, sweepOf(az0, d.x, d.z), q.i * (0.8 + 0.4 * r()), F_MAN, oct(0, 0, 1)]); } } console.log(`  streaks: ${out.length}`); return out; }
function streakPass(o, S, itS, az0) { const out = [], d = V(0, 0, 0), r = rng(12), P = NAZ * 2.6; for (let a = 0; a < P; a++) { const az = a / P * 2 * Math.PI; if (Math.cos(az) > -0.8) continue; for (let e = 0; e < 1500; e++) { const el = -0.6 + e / 1500 * 0.9; d.set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)); const h = cast(o, d, S, itS), q = streaks(o, d, h ? h.d : 40); if (!q || r() > 0.45) continue; out.push([o.x + d.x * q.r, o.y + d.y * q.r + gauss(r) * 0.0015, o.z + d.z * q.r, sweepOf(az0, d.x, d.z), q.i * (0.8 + 0.4 * r()), F_MAN, oct(1, 0, 0)]); } } console.log(`  streaks: ${out.length}`); return out; }
function streaks(o, d, wallR) {
  if (d.x > -0.1) return null; const y0 = o.y + d.y * (-0.9 - o.x) / d.x; if (y0 < 0.03 || y0 > 1.78) return null; const b = Math.floor(y0 / 0.011), h = k => H3(b, k, 41); if (h(0) > 0.7 - 0.25 * sm(clamp((y0 - 1.3) / 0.45))) return null;
  const x = -0.9 + (h(1) - 0.5) * 0.3, R = (x - o.x) / d.x, z = o.z + d.z * R, z0 = -1.75 + 1.5 * h(2) * h(3), z1 = 1.9 - 1.5 * h(4) * h(5); if (R > wallR - 0.02 || z < z0 || z > z1) return null; const k = (z - z0) / (z1 - z0), gap = vn(z * 2.6 + h(6) * 90, b * 3.1, 2); if (gap < 0.34) return null;
  return { r: R + (vn(z * 1.4 + 40, b, 8) - 0.5) * 0.2, i: (0.1 + 0.42 * h(7) * h(8)) * sm(clamp((gap - 0.34) * 5)) * sm(clamp(Math.min(k, 1 - k) * 4)) + 0.05 };
}

// ---------- geometry sources ----------
const itSoup = async key => { const q = IT_AT[key] || key; const M = at(q.p, q.yaw); let gs = null; try { if (IT.itGeometry) gs = IT.itGeometry(q.pose); } catch (e) { console.log('it.js failed, using the stand-in:', e.message); } gs = gs ? [].concat(gs.geometry || gs) : itBoxes(q.pose); return soup(gs.map(g => { const h = (g.isBufferGeometry ? g : g.geometry).clone(); h.applyMatrix4(M); return [h, 0.95]; })); };
async function build() {
  const base = [], up = [], down = []; let real = [];
  if (INT.makeInterior) { const I = INT.makeInterior({}); I.setDoor(0); I.solids.forEach(m => meshes(m, base)); real.push(`interior (${I.solids.map(m => m.userData.surface).join(' ')})`); } else { insideBoxes(); base.push(...parts.splice(0)); }
  if (PROPS.dressHouse) { PROPS.dressHouse({ notebook: false }).solids.forEach(m => meshes(m, base)); real.push('furniture'); } else { furnitureBoxes(); base.push(...parts.splice(0)); }
  if (PROPS.makeMirrors) { const M = PROPS.makeMirrors({}), noGlass = o => /^mirrorGlass/.test(o.name), quads = () => M.list.map(m => { const w = m.group.matrixWorld, x = V(0, 0, 0), y = V(0, 0, 0), n = V(0, 0, 0); w.extractBasis(x, y, n); return { id: m.id, p: V(0, 0, 0).setFromMatrixPosition(w), n: n.normalize(), x: x.normalize(), y: y.normalize(), w: m.size[0] / 2, h: m.size[1] / 2 }; });
    M.turnAll(0); M.group.updateMatrixWorld(true); glass = quads(); meshes(M.group, up, noGlass); M.turnAll(1); M.group.updateMatrixWorld(true); meshes(M.group, down); real.push('mirrors'); }
  else { glass = mirrorsAt(); mirrorBoxes(); up.push(...parts); down.push(...parts.splice(0)); }
  outside(); add(box(-14, 14, -0.12, -0.1, -16, 14), 0.42); const out = parts.splice(0); console.log('real modules:', real.join(', ') || 'none');
  return { up: soup([...base, ...up]), down: soup([...base, ...down]), all: soup([...base, ...down, ...out]) };
}
window.ready = (async () => {
  const T0 = performance.now(), log = s => console.log(`${((performance.now() - T0) / 1000).toFixed(1)}s ${s}`), G = await build(); log(`house: ${G.up.tris} triangles`);
  const want = window.NAMES.length ? window.NAMES : [...Object.keys(SCANS), 'escape', 'ghost', 'house'], eye = p => V(p[0], p[1] + SCANNER_H, p[2]);
  const AZ = { hall: 0.2, kitchen: 2.0, parlour: 0.4, front: 1.0, back: null, landing: 2.0, stairs: 2.3, slow: null, escape: null, ghost: 0.4 }; // null: start next to IT, which then arrives first. Chapters are timed to this order: use set({ sweepFrom }) in scan.js to start elsewhere
  for (const name of want) {
    if (name === 'house') continue; const sc = name === 'ghost' ? { p: SCANS.parlour.p, it: null } : SCANS[name === 'escape' ? 'slow' : name], o = eye(sc.p), key = name === 'escape' ? 'parlourDoor' : sc.it, up = name === 'hall' || name === 'kitchen', S = up ? G.up : G.down;
    const spot = key === 'falseRoom' ? { ...IT_AT.falseRoom, ...FALSE_SPOT } : key && IT_AT[key], itS = spot ? await itSoup(spot) : null, id = ITID[key] || 0;
    let az0 = AZ[name]; if (az0 == null) az0 = Math.atan2(spot.p[2] - o.z, spot.p[0] - o.x) + (name === 'back' ? 0.3 : 0.27);
    const opt = { az0, mirrors: up, itS: up ? null : itS, itBounce: up ? itS : null, itId: id, man: name === 'escape' ? streaks : name === 'ghost' ? ghost : null };
    if (itS && !up) opt.extra = finePass(o, S, itS, id, az0, 110000);
    if (name === 'escape') opt.extra.push(...streakPass(o, S, itS, az0));
    if (name === 'ghost') opt.extra = ghostPass(o, S, az0);
    if (name === 'hall') opt.extra = mirrorPass([o, ...HALL_EYES], S, { az0, main: o, max: 260000 });
    if (name === 'kitchen') opt.extra = mirrorPass([o, ...KITCHEN_EYES], S, { az0, main: o, max: 170000, itB: itS, itId: id, itMax: 60000, far: 14 });
    const s = scanFile(name, o, S, opt); s.extra = opt.extra || []; log(`${name}: ${s.n} points, ${s.nit} of IT, ${s.nf} false, ${s.extra.length} extra`); await save(name, packScan(s));
  }
  if (want.includes('house')) await house(G, log, eye);
})();
// all positions put together: evenly thinned (one dot per small cube), the outside measured from around the house and from a mast, the loft from inside
async function house(G, log, eye) {
  const O = V(0, 2.5, -0.6), all = [], d = V(0, 0, 0), vox = new Set(), r = rng(31), CELL = 0.0235;
  const P = [[0.35, 0, 1.6], [0.5, 0, -2.6], [-3, 0, -2.2], [-2.2, 0, 2.2], [-3.9, 0, -3.9], [3, 0, 0.9], [2.6, 0, -3.6], [3.4, 0, 2.9], [0.5, Y1, -0.3], [0.45, Y1, -3.6], [3.1, Y1, -1], [2.2, Y1, -4.2], [0.6, Y1, 2.2], [-3.9, Y1, 2.9], [3.8, Y1, 2.9], [-2.4, Y1, -1], [-2.9, Y1, -3.9]].map(eye).map(o => [o, false]);
  P.push([V(-2.2, 5.6, -0.6), false], [V(2.2, 5.6, -0.6), false]); for (const [x, y, z] of [[0, 1.5, 9.5], [-9.5, 1.5, 6.5], [9.5, 1.5, 6.5], [-10.5, 1.5, -1], [10.5, 1.5, -1], [0, 1.5, -11], [-8, 1.5, -9.5], [8, 1.5, -9.5], [5, 11.5, 9], [-5, 11.5, 9], [5, 11.5, -10], [-5, 11.5, -10]]) P.push([V(x, y, z), true]);
  const NA = 1500, NE = 640;
  P.forEach(([o, outer], pi) => { for (let a = 0; a < NA; a++) for (let e = 0; e < NE; e++) { const el = -1.35 + (e + r()) / NE * (1.35 + Math.PI / 2); if (r() > Math.cos(el) * 1.1) continue; const az = (a + r()) / NA * 2 * Math.PI; d.set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az));
    const q = fire(o, d, G.all, {}); if (!q || q.r > 24) continue; const outs = q.f & F_OUT ? F_OUT : 0; if (outs && q.y < 0.25 && Math.max(Math.abs(q.x) - 5.25, Math.abs(q.z + 0.6) - 4.85) > 0.3 + 3.2 * H3(all.length, 1, 1) * H3(all.length, 2, 1)) continue; if (outs && !outer) continue;
    const key = ((Math.floor(q.x / CELL) + 1024) * 4194304 + (Math.floor(q.y / CELL) + 256) * 2048 + Math.floor(q.z / CELL) + 1024); if (vox.has(key)) continue; vox.add(key); all.push([q.x + gauss(r) * 0.002, q.y + gauss(r) * 0.002, q.z + gauss(r) * 0.002, (pi + a / NA) / P.length, q.i * (0.86 + 0.28 * r()) * (outs ? 1.5 : 1), 0, q.n]); } });
  log(`house: ${all.length} points before trimming`); const keep = 1120000 / all.length, pts = keep < 1 ? all.filter((_, i) => H3(i, 7, 7) < keep) : all;
  for (const [k, max] of [['corner', 60000], ['window', 22000], ['stairs', 22000], ['parlourDoor', 22000]]) { const n = Object.keys(SCANS).find(s => SCANS[s].it === k), o = eye(SCANS[n].p), it = await itSoup(k); for (const e of finePass(o, G.down, it, ITID[k], 0, max)) { e[3] = 0.4; pts.push(e); } }
  const hall = mirrorPass(HALL_EYES, G.up, { az0: 0, main: eye([0.35, 0, 1.6]), max: 170000 }), kit = await itSoup({ ...IT_AT.falseRoom, ...FALSE_SPOT }), ke = eye(SCANS.kitchen.p), kf = mirrorPass([ke, ...KITCHEN_EYES], G.up, { az0: 0, main: ke, max: 80000, itB: kit, itId: ITID.falseRoom, itMax: 20000, far: 14 });
  const E = [...pts, ...hall, ...kf].filter(e => Math.max(Math.abs(e[0] - O.x), Math.abs(e[1] - O.y), Math.abs(e[2] - O.z)) < 16.3); const b = new ArrayBuffer(64 + E.length * 11), dv = new DataView(b); [0x3146534c, 0, 0, E.length].forEach((v, i) => dv.setUint32(i * 4, v, true)); [0, 0, 0, O.x, O.y, O.z].forEach((v, i) => dv.setFloat32(16 + i * 4, v, true)); packExtra(dv, 64, E, O); log(`house: ${E.length} points`); await save('house', b);
}
