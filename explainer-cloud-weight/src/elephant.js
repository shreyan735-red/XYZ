// A cute elephant from a smooth distance field (surface nets), instanced into a herd of exactly 100.
import { THREE, clamp, rng, PI } from './core.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
const smin = (a, b, k) => { const h = clamp(.5 + .5 * (b - a) / k); return b + (a - b) * h - k * h * (1 - h); };
const cap = (x, y, z, a, b, r0, r1) => { const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], h = clamp(((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / (dx * dx + dy * dy + dz * dz)); return Math.hypot(x - a[0] - dx * h, y - a[1] - dy * h, z - a[2] - dz * h) - r0 - (r1 - r0) * h; };
const ell = (x, y, z, a, b, c) => { const k = Math.hypot(x / a, y / b, z / c), g = Math.hypot(x / a / a, y / b / b, z / c / c); return k * (k - 1) / Math.max(g, 1e-6); };
const TR = [[0, .90, .70], [0, .70, .88], [0, .50, .95], [0, .37, 1.04], [0, .38, 1.17], [0, .50, 1.23]], RR = [.15, .12, .10, .085, .075, .07];
function ears(ax, y, z) { const c = Math.cos(.55), s = Math.sin(.55), X = ax - .43, Y = y - .98, Z = z - .44; return ell(X * c + Z * s, Y + X * .1, -X * s + Z * c, .27, .29, .055); }
function sdf(x, y, z) {
  const ax = Math.abs(x); let d = ell(x, y - .66, z + .02, .41, .39, .52);
  d = smin(d, cap(ax, y, z, [.21, .10, .27], [.20, .5, .24], .135, .14), .07); d = smin(d, cap(ax, y, z, [.21, .10, -.30], [.20, .5, -.27], .135, .15), .07);
  d = smin(d, ell(x, y - .99, z - .52, .30, .30, .28), .1); for (let i = 0; i < 5; i++) d = smin(d, cap(x, y, z, TR[i], TR[i + 1], RR[i], RR[i + 1]), .05);
  d = smin(d, ears(ax, y, z), .035); d = smin(d, cap(x, y, z, [0, .78, -.5], [0, .45, -.62], .035, .03), .03); return Math.max(d, .015 - y);
}
function nets() {
  const h = .046, x0 = -.782, y0 = -.06, z0 = -.74, nx = 35, ny = 31, nz = 46, V = new Float32Array(nx * ny * nz), id = (i, j, k) => i + nx * (j + ny * k), vi = new Int32Array(V.length).fill(-1), P = [], I = [];
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) V[id(i, j, k)] = sdf(x0 + i * h, y0 + j * h, z0 + k * h);
  const E = [[0,1],[2,3],[4,5],[6,7],[0,2],[1,3],[4,6],[5,7],[0,4],[1,5],[2,6],[3,7]];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) { const c = [0,1,2,3,4,5,6,7].map(q => V[id(i + (q & 1), j + (q >> 1 & 1), k + (q >> 2))]); let n = 0, sx = 0, sy = 0, sz = 0;
    for (const [a, b] of E) if ((c[a] < 0) !== (c[b] < 0)) { const u = c[a] / (c[a] - c[b]); n++; sx += (a & 1) + ((b & 1) - (a & 1)) * u; sy += (a >> 1 & 1) + ((b >> 1 & 1) - (a >> 1 & 1)) * u; sz += (a >> 2) + ((b >> 2) - (a >> 2)) * u; }
    if (n) { vi[id(i, j, k)] = P.length / 3; P.push(x0 + (i + sx / n) * h, y0 + (j + sy / n) * h, z0 + (k + sz / n) * h); } }
  const st = [1, nx, nx * ny]; for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const o = id(i, j, k); for (let a = 0; a < 3; a++) { const q = o + st[a]; if ((V[o] < 0) === (V[q] < 0)) continue; const u = st[(a + 1) % 3], v = st[(a + 2) % 3], A = vi[o - u - v], B = vi[o - v], C = vi[o], D = vi[o - u]; if (V[o] < 0) I.push(A, B, C, A, C, D); else I.push(A, C, B, A, D, C); } }
  const N = new Float32Array(P.length), Q = new Float32Array(P.length), g1 = new THREE.Color('#9DB3D6'), g2 = new THREE.Color('#D3E2F6'), pk = new THREE.Color('#FFA0B4'), nail = new THREE.Color('#F4E9D8'), c = new THREE.Color(), e = .01;
  for (let i = 0; i < P.length; i += 3) { const [x, y, z] = [P[i], P[i + 1], P[i + 2]]; let a = sdf(x + e, y, z) - sdf(x - e, y, z), b = sdf(x, y + e, z) - sdf(x, y - e, z), d = sdf(x, y, z + e) - sdf(x, y, z - e); const l = Math.hypot(a, b, d) || 1; N[i] = a / l; N[i + 1] = b / l; N[i + 2] = d / l;
    c.lerpColors(g1, g2, clamp(y * .75)); const ax = Math.abs(x); if (ears(ax, y, z) < .012 && d / l > .25) c.lerp(pk, clamp((.21 - Math.hypot(ax - .47, y - .97)) * 14) * .9);
    if (y < .09 && d / l > .35 && z < .6) c.lerp(nail, .8); if (y > .8 && z > .5 && ax < .24 && ax > .1 && y < .93) c.lerp(pk, .25); c.toArray(Q, i); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(N, 3)); geo.setAttribute('color', new THREE.BufferAttribute(Q, 3)); geo.setIndex(I); return geo;
}
export function makeHerd(envMap, count = 100) {
  const part = (g, col) => { const n = g.attributes.position.count, a = new Float32Array(n * 3), c = new THREE.Color(col); for (let i = 0; i < n; i++) c.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g; }, L = [nets()];
  for (const s of [-1, 1]) { L.push(part(new THREE.SphereGeometry(.052, 12, 9).scale(1, 1.2, .8).translate(s * .155, 1.05, .765), '#0A0610')); L.push(part(new THREE.SphereGeometry(.019, 7, 5).translate(s * .155 - .018, 1.078, .808), '#ffffff')); L.push(part(new THREE.ConeGeometry(.04, .22, 9).rotateX(2.2).translate(s * .15, .80, .86), '#FFF4DC')); }
  const geo = mergeGeometries(L), mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5 }), mesh = new THREE.InstancedMesh(geo, mat, count); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
  const slots = [], R = rng(5); [[5, 8], [4, 8], [3, 7], [1, 7]].forEach(([w, n], l) => { for (let k = 0; k < n; k++) for (let i = 0; i < w; i++) slots.push([(i - (w - 1) / 2) * .92 + (R() - .5) * .1, l * 1.03, (n - 1 - k) * .93 - 3.2 - l * .3 + (R() - .5) * .12, R(), R()]); });
  const o = new THREE.Object3D(), c = new THREE.Color(); slots.forEach((s, i) => mesh.setColorAt(i, c.setHSL(.6 + .05 * (s[3] - .5), .25, .80 + .16 * s[4])));
  // hop 0..1: joyful bouncing
  function update(t, hop = 0) { slots.forEach((s, i) => { const ph = s[3] * 6.28, b = Math.abs(Math.sin(t * 6.2 + ph)), q = 1 + .035 * Math.sin(t * 3.4 + ph) + hop * .05 * (b - .5); o.position.set(s[0], s[1] + hop * .13 * b, s[2]); o.rotation.set(-.05 * hop * b, .16 * (s[4] - .5) + .1 * Math.sin(t * 2.1 + ph), .05 * Math.sin(t * 2.7 + ph)); o.scale.set(1 / Math.sqrt(q), q, 1 / Math.sqrt(q)); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); }); mesh.instanceMatrix.needsUpdate = true; }
  return { mesh, update };
}
