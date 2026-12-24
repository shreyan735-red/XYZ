// Inside Low Fold: every room, stair, frame, reveal, sash and the fireplace, built from plan.js.
// Daylight is baked per vertex at load (sky seen through real openings + two bounces). The scene's HemisphereLight tints it:
//   skyColor -> light straight from the windows, groundColor -> light bounced round the rooms. Spot/point lights work as usual on top.
import { THREE, C, clamp, lerp, rng, PI, TAU } from './core.js';
import { Y0, Y1, CEIL0, CEIL1, X0, X1, Z0, Z1, OUTER, WALL, DOORWAY, DOORWAYS, FRONT_DOOR, STAIRS, WINDOWS, FURNITURE } from './plan.js';
const V3 = (x, y, z) => new THREE.Vector3(x, y, z), HW = WALL / 2, SASH = 0.165; // SASH: depth of the window frame behind the wall face (exterior.js has its own frame just outside it)
const S = STAIRS, YM = (CEIL0 + Y1) / 2, col = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
const TRIM = col('#433a31'), TRIM2 = col('#51453a'), SASHC = col('#a59f8e'), BEAM = col('#4a3b2e'), DOORC = col('#45443b'), IRON = col('#343436'), STONE = col('#7d776a');

// ---------- geometry store ----------
class Store {
  constructor() { this.b = {}; this.proxy = {}; }
  get(k) { return this.b[k] || (this.b[k] = { p: [], n: [], w: [], c: [], i: [] }); }
  // rectangle from corner o along U (length lu) and Vv (length lv); normal = U x Vv. holes: [u0, u1, v0, v1]. Cells of about g metres.
  rect(k, o, U, Vv, lu, lv, { holes = [], g = 0.24, color = [0, 0, 0, 0], w = null, colorFn = null, solid = 'wall' } = {}) {
    const B = this.get(k), N = U.clone().cross(Vv).normalize();
    const cuts = (len, hs) => { const e = [0, len]; hs.forEach(h => { if (h > 0.001 && h < len - 0.001) e.push(h); }); e.sort((a, b) => a - b); const out = [0]; for (let i = 1; i < e.length; i++) { const d = e[i] - e[i - 1]; if (d < 1e-4) continue; const n = Math.max(1, Math.round(d / g)); for (let j = 1; j <= n; j++) out.push(e[i - 1] + d * j / n); } return out; };
    const us = cuts(lu, holes.flatMap(h => [h[0], h[1]])), vs = cuts(lv, holes.flatMap(h => [h[2], h[3]])), base = B.p.length / 3, nu = us.length;
    for (const v of vs) for (const u of us) {
      B.p.push(o.x + U.x * u + Vv.x * v, o.y + U.y * u + Vv.y * v, o.z + U.z * u + Vv.z * v); B.n.push(N.x, N.y, N.z);
      B.w.push(...(w ? w(u, v) : [u, v, lu, lv])); B.c.push(...(colorFn ? colorFn(u, v) : color));
    }
    const inside = (u, v) => holes.some(h => u > h[0] && u < h[1] && v > h[2] && v < h[3]);
    for (let j = 0; j < vs.length - 1; j++) for (let i = 0; i < nu - 1; i++) {
      if (inside((us[i] + us[i + 1]) / 2, (vs[j] + vs[j + 1]) / 2)) continue;
      const a = base + j * nu + i; B.i.push(a, a + 1, a + nu + 1, a, a + nu + 1, a + nu);
    }
    if (solid) { // light geometry for the laser: only the cuts the holes need
      const P = this.proxy[solid] || (this.proxy[solid] = []), eu = [...new Set([0, lu, ...holes.flatMap(h => [h[0], h[1]])].map(x => clamp(x, 0, lu)))].sort((a, b) => a - b), ev = [...new Set([0, lv, ...holes.flatMap(h => [h[2], h[3]])].map(x => clamp(x, 0, lv)))].sort((a, b) => a - b);
      const q = (u, v) => [o.x + U.x * u + Vv.x * v, o.y + U.y * u + Vv.y * v, o.z + U.z * u + Vv.z * v];
      for (let j = 0; j < ev.length - 1; j++) for (let i = 0; i < eu.length - 1; i++) { if (inside((eu[i] + eu[i + 1]) / 2, (ev[j] + ev[j + 1]) / 2)) continue; const a = q(eu[i], ev[j]), b = q(eu[i + 1], ev[j]), c = q(eu[i + 1], ev[j + 1]), d = q(eu[i], ev[j + 1]); P.push(...a, ...b, ...c, ...a, ...c, ...d); }
    }
  }
  // box with grain running along its longest side; bev: small chamfer that catches light
  box(k, a, b, color, { bev = 0.004, g = 0.5, solid = 'trim', skip = '' } = {}) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = d.indexOf(Math.max(...d)), s = (a[0] * 7.3 + a[1] * 3.1 + a[2] * 5.7) % 9;
    const m = Math.min(...d) * 0.3, e = Math.min(bev, m);
    const face = (o, U, Vv, lu, lv, along) => this.rect(k, o, U, Vv, lu, lv, { g, color, solid, w: along ? (u, v) => [u + s, v, lu, lv] : (u, v) => [v + s, u, lv, lu] });
    const X = V3(1, 0, 0), Y = V3(0, 1, 0), Z = V3(0, 0, 1), nX = V3(-1, 0, 0), nZ = V3(0, 0, -1), [x0, y0, z0] = a, [x1, y1, z1] = b;
    if (!skip.includes('f')) face(V3(x0 + e, y0 + e, z1), X, Y, d[0] - 2 * e, d[1] - 2 * e, L === 0);
    if (!skip.includes('b')) face(V3(x1 - e, y0 + e, z0), nX, Y, d[0] - 2 * e, d[1] - 2 * e, L === 0);
    if (!skip.includes('r')) face(V3(x1, y0 + e, z1 - e), nZ, Y, d[2] - 2 * e, d[1] - 2 * e, L === 2);
    if (!skip.includes('l')) face(V3(x0, y0 + e, z0 + e), Z, Y, d[2] - 2 * e, d[1] - 2 * e, L === 2);
    if (!skip.includes('t')) face(V3(x0 + e, y1, z1 - e), X, nZ, d[0] - 2 * e, d[2] - 2 * e, L === 0);
    if (!skip.includes('d')) face(V3(x0 + e, y0, z0 + e), X, Z, d[0] - 2 * e, d[2] - 2 * e, L === 0);
    if (e > 0.0005) { // twelve chamfers
      const ch = (o, U, len, Vv) => { const l = Vv.length(); this.rect(k, o, U, Vv.clone().divideScalar(l), len, l, { g, color, solid: null, w: (u, v) => [u + s, v, len, l] }); };
      ch(V3(x0 + e, y1 - e, z1), X, d[0] - 2 * e, V3(0, e, -e)); ch(V3(x1 - e, y1 - e, z0), nX, d[0] - 2 * e, V3(0, e, e));
      ch(V3(x0 + e, y0, z1 - e), X, d[0] - 2 * e, V3(0, e, e)); ch(V3(x1 - e, y0, z0 + e), nX, d[0] - 2 * e, V3(0, e, -e));
      ch(V3(x1, y1 - e, z1 - e), nZ, d[2] - 2 * e, V3(-e, e, 0)); ch(V3(x0, y1 - e, z0 + e), Z, d[2] - 2 * e, V3(e, e, 0)); ch(V3(x0, y0 + e, z1 - e), nZ, d[2] - 2 * e, V3(e, -e, 0)); ch(V3(x1, y0 + e, z0 + e), Z, d[2] - 2 * e, V3(-e, -e, 0));
      ch(V3(x0 + e, y0 + e, z1), Y, d[1] - 2 * e, V3(-e, 0, -e)); ch(V3(x1, y0 + e, z1 - e), Y, d[1] - 2 * e, V3(-e, 0, e));
      ch(V3(x1 - e, y0 + e, z0), Y, d[1] - 2 * e, V3(e, 0, e)); ch(V3(x0, y0 + e, z0 + e), Y, d[1] - 2 * e, V3(e, 0, -e));
    }
  }
  // sweep a profile [[across, out], ...] along a -> b; mitre slopes ma, mb shift the ends by m * across
  sweep(k, a, b, across, out, prof, color, { ma = 0, mb = 0, solid = 'trim', g = 0.5 } = {}) {
    const D = b.clone().sub(a), len = D.length(); D.normalize(); const flip = across.clone().cross(out).dot(D) < 0;
    const at = (q, e) => (e ? b : a).clone().addScaledVector(across, q[0]).addScaledVector(out, q[1]).addScaledVector(D, (e ? mb : ma) * q[0]);
    const B = this.get(k), s = (a.x * 3.3 + a.y * 5.1 + a.z * 7.7) % 7, n = Math.max(1, Math.round(len / g)); let run = 0;
    for (let i = 0; i < prof.length - 1; i++) {
      const p0 = at(prof[i], 0), p1 = at(prof[i], 1), q0 = at(prof[i + 1], 0), q1 = at(prof[i + 1], 1), wd = q0.distanceTo(p0), N = D.clone().cross(q0.clone().sub(p0)).normalize(); if (flip) N.negate();
      const base = B.p.length / 3;
      for (let j = 0; j <= n; j++) for (const [c, d, r] of [[p0, p1, run], [q0, q1, run + wd]]) { const v = c.clone().lerp(d, j / n); B.p.push(v.x, v.y, v.z); B.n.push(N.x, N.y, N.z); B.w.push(len * j / n + s, r, len, 0.1); B.c.push(...color); }
      for (let j = 0; j < n; j++) { const c = base + j * 2; if (flip) B.i.push(c, c + 1, c + 3, c, c + 3, c + 2); else B.i.push(c, c + 3, c + 1, c, c + 2, c + 3); }
      // fix winding against the wanted normal
      const f = B.i.length - 6 * n, t = [0, 1, 2].map(m => V3(...B.p.slice(B.i[f + m] * 3, B.i[f + m] * 3 + 3))); if (t[1].clone().sub(t[0]).cross(t[2].clone().sub(t[0])).dot(N) < 0) for (let m = f; m < B.i.length; m += 3) { const x = B.i[m]; B.i[m] = B.i[m + 1]; B.i[m + 1] = x; }
      if (solid) (this.proxy[solid] || (this.proxy[solid] = [])).push(...p0.toArray(), ...p1.toArray(), ...q1.toArray(), ...p0.toArray(), ...q1.toArray(), ...q0.toArray());
      run += wd;
    }
  }
  // turned shape: profile [[along, radius], ...] round an axis
  lathe(k, o, axis, prof, color, { seg = 10, solid = 'trim', cap = true } = {}) {
    const B = this.get(k), A = axis.clone().normalize(), T = Math.abs(A.y) > 0.9 ? V3(1, 0, 0) : V3(0, 1, 0), P = A.clone().cross(T).normalize(), Q = A.clone().cross(P).normalize(), base = B.p.length / 3, s = (o.x * 5.3 + o.z * 9.1) % 8;
    if (cap) prof = [[prof[0][0], 0.0001], ...prof, [prof[prof.length - 1][0], 0.0001]];
    prof.forEach(([h, r], i) => {
      const a = prof[Math.max(0, i - 1)], b = prof[Math.min(prof.length - 1, i + 1)], dl = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nr = (b[0] - a[0]) / dl, na = -(b[1] - a[1]) / dl;
      for (let j = 0; j <= seg; j++) { const w = j / seg * TAU, R = P.clone().multiplyScalar(Math.cos(w)).addScaledVector(Q, Math.sin(w)), p = o.clone().addScaledVector(A, h).addScaledVector(R, r), N = R.multiplyScalar(nr).addScaledVector(A, na).normalize(); B.p.push(p.x, p.y, p.z); B.n.push(N.x, N.y, N.z); B.w.push(h + s, w * r, 1, 0.1); B.c.push(...color); }
    });
    for (let i = 0; i < prof.length - 1; i++) for (let j = 0; j < seg; j++) { const a = base + i * (seg + 1) + j, b = a + seg + 1; B.i.push(a, a + 1, b + 1, a, b + 1, b); }
    if (solid) { const r = prof.reduce((m, q) => m + q[1], 0) / prof.length * 0.8, h0 = prof[0][0], h1 = prof[prof.length - 1][0], L = this.proxy[solid] || (this.proxy[solid] = []), c = (j, h) => o.clone().addScaledVector(A, h).addScaledVector(P, r * [1, 0, -1, 0][j % 4]).addScaledVector(Q, r * [0, 1, 0, -1][j % 4]).toArray(); for (let j = 0; j < 4; j++) L.push(...c(j, h0), ...c(j + 1, h0), ...c(j + 1, h1), ...c(j, h0), ...c(j + 1, h1), ...c(j, h1)); }
  }
}

// ---------- light bake ----------
const stairTop = z => S.z0 - z; // the stair rises one for one
const BLOCK = [ // thin planes that stop light, with their openings: [axis, at, a0, a1, b0, b1, holes]; x planes use (z, y), z planes (x, y), y planes (x, z)
  ['x', -1.1, Z0, Z1, 0, YM, [DOORWAYS.kitchen]], ['x', 1.1, Z0, Z1, 0, YM, [DOORWAYS.parlour]], ['x', -1.1, Z0, 0.6, YM, 9, [DOORWAYS.bath]], ['x', 1.1, Z0, 0.6, YM, 9, [DOORWAYS.back]], ['z', 0.6, X0, X1, YM, 9, [DOORWAYS.front]],
].map(b => { b[6] = b[6].map(d => [d.c - 0.46, d.c + 0.46, d.y - 0.1, d.y + 2.02]); return b; });
function clear(ax, ay, az, bx, by, bz) {
  for (let i = 0; i < 5; i++) {
    const b = BLOCK[i], x = b[0] === 'x', p = x ? ax : az, q = x ? bx : bz; if ((p - b[1]) * (q - b[1]) >= 0) continue;
    const k = (b[1] - p) / (q - p), u = x ? az + (bz - az) * k : ax + (bx - ax) * k, v = ay + (by - ay) * k; if (u < b[2] || u > b[3] || v < b[4] || v > b[5]) continue;
    const h = b[6][0]; if (u < h[0] || u > h[1] || v < h[2] || v > h[3]) return false;
  }
  if ((ay - YM) * (by - YM) < 0) { const k = (YM - ay) / (by - ay), x = ax + (bx - ax) * k, z = az + (bz - az) * k; if (!(x > S.x0 && x < S.x1 && z > S.z1 && z < S.z0)) return false; }
  if ((ax - S.x1) * (bx - S.x1) < 0) { const k = (S.x1 - ax) / (bx - ax), y = ay + (by - ay) * k, z = az + (bz - az) * k; if (z < S.z0 && z > S.z1 && y < stairTop(z)) return false; }
  const f0 = ay - stairTop(az), f1 = by - stairTop(bz); if (f0 * f1 < 0) { const k = f0 / (f0 - f1), x = ax + (bx - ax) * k, z = az + (bz - az) * k; if (x < S.x1 && x > S.x0 && z < S.z0 && z > S.z1) return false; }
  return true;
}
const panes = []; // small emitters outside the glass: [x, y, z, area, windowIndex]; index -1 is the front door
WINDOWS.forEach((w, i) => { const s = w.wall === 'front' ? 1 : -1, z = (s > 0 ? Z1 : Z0) + s * 0.36; for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) panes.push([w.x + ((a + 0.5) / 4 - 0.5) * w.w * 0.88, w.y + (b + 0.5) / 4 * w.h, z, w.w * w.h * 0.62 / 16, i]); });
for (let a = 0; a < 4; a++) for (let b = 0; b < 7; b++) panes.push([((a + 0.5) / 4 - 0.5) * FRONT_DOOR.w, (b + 0.5) / 7 * FRONT_DOOR.h, Z1 + OUTER, FRONT_DOOR.w * FRONT_DOOR.h / 28, -1]);
const sky = el => (el > 0 ? 0.7 + 0.6 * el : lerp(0.7, 0.2, clamp(-el / 0.12)));
function direct(px, py, pz, nx, ny, nz, o, door) { // adds [E, Lx, Ly, Lz] for windows (door false) or the open front door (door true)
  for (const q of panes) {
    if ((q[4] < 0) !== door) continue; const dx = q[0] - px, dy = q[1] - py, dz = q[2] - pz, r2 = dx * dx + dy * dy + dz * dz, r = Math.sqrt(r2), cn = (dx * nx + dy * ny + dz * nz) / r; if (cn <= 0) continue;
    const zp = q[2] > 0 ? Z1 : Z0, w = q[4] < 0 ? null : WINDOWS[q[4]]; if (Math.abs(pz) < Math.abs(zp) - 1e-3 || pz * zp < 0) { const k = (zp - pz) / dz, x = px + dx * k, y = py + dy * k; if (w ? Math.abs(x - w.x) > w.w / 2 || y < w.y || y > w.y + w.h : Math.abs(x) > FRONT_DOOR.w / 2 || y > FRONT_DOOR.h) continue; }
    else if (w ? Math.abs(px - w.x) > w.w / 2 + 0.04 || py < w.y - 0.05 || py > w.y + w.h + 0.05 : Math.abs(px) > FRONT_DOOR.w / 2 + 0.02) continue; // inside a reveal: only its own opening
    if (!clear(px, py, pz, q[0], q[1], q[2])) continue;
    const e = sky(dy / r) * cn * Math.abs(dz) / r * q[3] / Math.max(r2, 0.02); o[0] += e; o[1] += dx / r * e; o[2] += dy / r * e; o[3] += dz / r * e;
  }
}
function makeBake(store) {
  // coarse emitters taken from the big surfaces themselves
  const P = [], area = (o, U, Vv, lu, lv, alb, skip) => { const N = U.clone().cross(Vv), a = Math.max(1, Math.round(lu / 0.7)), b = Math.max(1, Math.round(lv / 0.7)); for (let i = 0; i < a; i++) for (let j = 0; j < b; j++) { const p = o.clone().addScaledVector(U, (i + 0.5) / a * lu).addScaledVector(Vv, (j + 0.5) / b * lv); if (skip && skip(p)) continue; P.push({ p: p.addScaledVector(N, 0.02), n: N, a: lu * lv / a / b, alb }); } };
  const X = V3(1, 0, 0), Y = V3(0, 1, 0), Z = V3(0, 0, 1), nX = V3(-1, 0, 0), nZ = V3(0, 0, -1), well = p => p.x < S.x1 && p.z < S.z0 && p.z > S.z1;
  for (const [x0, x1, z0, z1, y0, y1, aw, af] of [[-1.04, 1.04, Z0, Z1, 0, CEIL0, 0.33, 0.22], [X0, -1.16, Z0, Z1, 0, CEIL0, 0.5, 0.25], [1.16, X1, Z0, Z1, 0, CEIL0, 0.3, 0.2], [-1.04, 1.04, Z0, 0.54, Y1, CEIL1, 0.33, 0.25], [1.16, X1, Z0, 0.54, Y1, CEIL1, 0.4, 0.25], [X0, -1.16, Z0, 0.54, Y1, CEIL1, 0.45, 0.25], [X0, X1, 0.66, Z1, Y1, CEIL1, 0.4, 0.25]]) {
    const lx = x1 - x0, lz = z1 - z0, h = y1 - y0;
    area(V3(x0, y0, z1), nZ, Y, lz, h, aw); area(V3(x1, y0, z0), Z, Y, lz, h, aw); area(V3(x0, y0, z0), X, Y, lx, h, aw); area(V3(x1, y0, z1), nX, Y, lx, h, aw);
    area(V3(x0, y0, z1), X, nZ, lx, lz, af, y0 > 1 && Math.abs(x0) < 2 ? well : null); area(V3(x0, y1, z0), X, Z, lx, lz, 0.5, y0 < 1 && Math.abs(x0) < 2 ? well : null);
  }
  const gather = (px, py, pz, nx, ny, nz, k1, k2, o, o2) => { for (const s of P) { const e = s[k1], e2 = o2 ? s[k2] : 0; if (e + e2 < 1e-5) continue; const dx = s.p.x - px, dy = s.p.y - py, dz = s.p.z - pz, cn = dx * nx + dy * ny + dz * nz; if (cn <= 0) continue; const cs = -(dx * s.n.x + dy * s.n.y + dz * s.n.z); if (cs <= 0) continue; const r2 = dx * dx + dy * dy + dz * dz; if (!clear(px, py, pz, s.p.x, s.p.y, s.p.z)) continue; const w = cn * cs / (r2 * r2 + 0.06) * s.a, f = e * w, r = Math.sqrt(r2); o[0] += f; o[1] += dx / r * f; o[2] += dy / r * f; o[3] += dz / r * f; if (o2) o2[0] += e2 * w; } };
  for (const s of P) { const a = [0, 0, 0, 0], b = [0, 0, 0, 0]; direct(s.p.x, s.p.y, s.p.z, s.n.x, s.n.y, s.n.z, a, false); direct(s.p.x, s.p.y, s.p.z, s.n.x, s.n.y, s.n.z, b, true); s.d0 = a[0] * s.alb / PI; s.e0 = b[0] * s.alb / PI; }
  for (const s of P) { const a = [0, 0, 0, 0], b = [0, 0, 0, 0]; gather(s.p.x, s.p.y, s.p.z, s.n.x, s.n.y, s.n.z, 'd0', 'e0', a, b); s.d1 = s.d0 + a[0] * s.alb / PI; s.e1 = s.e0 + b[0] * s.alb / PI; }
  for (const s of P) { s.d = s.d1; s.e = s.e1; }
  // a film-friendly squeeze of the huge real range between a window sill and the back of the hall
  const sq = e => Math.pow(e, 0.57);
  return (px, py, pz, nx, ny, nz, noDoor) => { const a = [0, 0, 0, 0], b = [0, 0, 0, 0], c = [0, 0, 0, 0]; direct(px, py, pz, nx, ny, nz, a, false); if (!noDoor) direct(px, py, pz, nx, ny, nz, c, true); gather(px, py, pz, nx, ny, nz, 'd', 'e', b, noDoor ? null : c);
    const t = a[0] + b[0] + 1e-6, k = sq(t) / t, l = Math.hypot(a[1] + b[1], a[2] + b[2], a[3] + b[3]) || 1, m = l / t / l; return { sky: a[0] * k, ind: b[0] * k + 0.034, door: sq(c[0]), L: [(a[1] + b[1]) * m, (a[2] + b[2]) * m, (a[3] + b[3]) * m], A: [(a[1] + b[1]) * k, (a[2] + b[2]) * k, (a[3] + b[3]) * k] }; };
}

// ---------- textures ----------
function noiseTex() { // tileable: R soft clouds, G fine grain, B thin veins, A long fibres (stretched along x)
  const n = 512, d = new Uint8Array(n * n * 4), hash = (x, y, s) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const layer = (cx, cy, s) => { const g = new Float32Array(cx * cy); for (let i = 0; i < g.length; i++) g[i] = hash(i % cx, (i / cx) | 0, s); return (x, y) => { const u = x / n * cx, v = y / n * cy, i = Math.floor(u), j = Math.floor(v); let a = u - i, b = v - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); const i1 = (i + 1) % cx, j1 = ((j + 1) % cy) * cx, j0 = j * cx; return (g[j0 + i] * (1 - a) + g[j0 + i1] * a) * (1 - b) + (g[j1 + i] * (1 - a) + g[j1 + i1] * a) * b; }; };
  const f = (cx, cy, oct, s) => { const L = []; for (let o = 0; o < oct; o++) L.push(layer(Math.min(n, cx << o), Math.min(n, cy << o), s + o)); return (x, y) => { let a = 0.5, r = 0, w = 0; for (const l of L) { r += a * l(x, y); w += a; a *= 0.52; } return r / w; }; };
  const R = f(4, 4, 6, 1), G = f(24, 24, 4, 11), B = f(5, 5, 5, 21), A = f(3, 48, 3, 31), st = x => clamp((x - 0.5) * 1.75 + 0.5);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const k = (y * n + x) * 4; d[k] = st(R(x, y)) * 255; d[k + 1] = st(G(x, y)) * 255; d[k + 2] = Math.pow(1 - Math.min(1, Math.abs(B(x, y) - 0.5) * 9), 3) * 255; d[k + 3] = st(A(x, y)) * 255; }
  const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 1; t.needsUpdate = true; return t;
}
function paperTex(kind) { // R: leaves and stripes, G: flowers. One tile is one roll width (0.52 m) square
  const n = 512, c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d'), r = rng(kind * 77 + 5); x.fillStyle = '#000'; x.fillRect(0, 0, n, n); x.globalCompositeOperation = 'lighter'; x.lineCap = 'round';
  const wrap = f => { for (const a of [-n, 0, n]) for (const b of [-n, 0, n]) { x.save(); x.translate(a, b); f(); x.restore(); } };
  const leaf = (px, py, a, l, w, v) => { x.save(); x.translate(px, py); x.rotate(a); x.fillStyle = `rgb(${v},0,0)`; x.beginPath(); x.moveTo(0, 0); x.quadraticCurveTo(l * 0.45, -w, l, 0); x.quadraticCurveTo(l * 0.45, w, 0, 0); x.fill(); x.restore(); };
  const flower = (px, py, s, p = 5) => { for (let i = 0; i < p; i++) { const a = i / p * TAU + 0.3; x.fillStyle = `rgb(0,${150 + (i % 2) * 50},0)`; x.beginPath(); x.ellipse(px + Math.cos(a) * s * 0.55, py + Math.sin(a) * s * 0.55, s * 0.5, s * 0.34, a, 0, TAU); x.fill(); } x.fillStyle = 'rgb(150,40,0)'; x.beginPath(); x.arc(px, py, s * 0.2, 0, TAU); x.fill(); };
  const stem = (pts, w, v) => { x.strokeStyle = `rgb(${v},0,0)`; x.lineWidth = w; x.beginPath(); x.moveTo(pts[0], pts[1]); x.bezierCurveTo(...pts.slice(2)); x.stroke(); };
  if (kind === 0) { // hall: narrow stripes with a sprig between
    for (let i = 0; i < 4; i++) { const u = i * 128; x.fillStyle = 'rgb(85,0,0)'; x.fillRect(u, 0, 26, n); x.fillStyle = 'rgb(130,0,0)'; x.fillRect(u + 31, 0, 3, n); x.fillRect(u - 8 + (i ? 0 : n), 0, 3, n); }
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const u = i * 128 + 78, v = j * 128 + (i % 2) * 64 + 34; wrap(() => { stem([u, v + 34, u - 8, v + 16, u + 6, v, u, v - 10], 3, 150); for (const s of [-1, 1]) { leaf(u, v + 18, s * 0.7 + PI * 1.5, 26, 7, 150); leaf(u, v + 6, s * 1.1 + PI * 1.5, 22, 6, 130); } flower(u, v - 14, 13); }); }
  } else if (kind === 1) { // parlour: a joined ogee lattice of twisted ribbon, a full bouquet in every cell
    const X4 = (k, y) => 128 * k + (k % 2 ? -1 : 1) * 60 * Math.cos(y / n * TAU);
    for (let k = -1; k <= 5; k++) for (const [o, w, v] of [[0, 11, 95], [-11, 2.5, 130], [11, 2.5, 130]]) { x.strokeStyle = `rgb(${v},0,0)`; x.lineWidth = w; x.beginPath(); for (let y = -8; y <= n + 8; y += 4) x.lineTo(X4(k, y) + o * (0.35 + 0.65 * Math.abs(Math.sin(y / n * TAU))), y); x.stroke(); }
    for (let k = 0; k < 4; k++) for (let y = 16; y < n; y += 32) for (const s of [-1, 1]) wrap(() => leaf(X4(k, y), y, PI / 2 + s * 0.75, 20, 5, 95));
    for (let k = 0; k < 4; k++) { const u = 128 * k + 64, v = k % 2 ? 0 : 256; wrap(() => { for (const s of [-1, 1]) { stem([u, v + 96, u + s * 10, v + 60, u + s * 50, v + 50, u + s * 58, v + 8], 3, 120); stem([u, v + 80, u + s * 8, v + 20, u + s * 34, v - 30, u + s * 26, v - 72], 3, 120); flower(u + s * 58, v + 2, 15, 6); flower(u + s * 25, v - 76, 12, 5); for (let q = 0; q < 5; q++) leaf(u + s * (8 + q * 10), v + 72 - q * 9 - q * q, s > 0 ? 0.9 - q * 0.35 : PI - 0.9 + q * 0.35, 20, 6, 110); for (let q = 0; q < 3; q++) leaf(u + s * (24 + q * 3), v - 14 - q * 18, s > 0 ? -0.5 : PI + 0.5, 19, 6, 100); } stem([u, v + 118, u + 5, v + 70, u - 5, v + 40, u, v], 4, 130); flower(u, v - 6, 36, 9); flower(u, v - 6, 23, 7); flower(u, v - 6, 12, 5); flower(u, v - 104, 10, 5); }); }
  } else { // bedrooms: small roses on a thin trellis
    x.lineWidth = 3; for (let i = -4; i < 9; i++) for (const s of [-1, 1]) { x.strokeStyle = 'rgb(95,0,0)'; x.beginPath(); x.moveTo(i * 128 - (s > 0 ? 0 : -n), 0); x.lineTo(i * 128 + (s > 0 ? n : 0), n); x.stroke(); }
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (const h of [0, 1]) { const u = i * 128 + h * 64, v = j * 128 + h * 64 + 64; wrap(() => { const a = r() * TAU; for (let k = 0; k < 3; k++) leaf(u, v, a + k * 2.1, 27, 8, 150); flower(u, v, h ? 13 : 9, 6); }); }
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 2; t.colorSpace = THREE.NoColorSpace; return t;
}

// ---------- materials ----------
const HEAD_V = `attribute vec4 aW, aC, aB; attribute vec3 aL; varying vec4 vW, vC, vB; varying vec3 vP, vL, vNw;\n`;
const HEAD_F = `uniform sampler2D tN; uniform float uDoor; varying vec4 vW, vC, vB; varying vec3 vP, vL, vNw; float gH = 0.;
float hs(vec2 p){ p = fract(p * vec2(.1031, .1030) + .137); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13 + p.y * 3.7); }
float ss(float a, float b, float x){ return smoothstep(a, b, x); }
vec3 bakeE(vec3 skyC, vec3 indC, vec3 n){ vec3 l = (viewMatrix * vec4(vL, 0.)).xyz; float d = length(l); vec3 ng = normalize((viewMatrix * vec4(vNw, 0.)).xyz) * (gl_FrontFacing ? 1. : -1.);
  float k = clamp((dot(n, l) + 1.02 - d) / max(dot(ng, l) + 1.02 - d, .12), .1, 2.4); return (skyC * (vB.x + vB.y * uDoor * 1.1) + indC * (vB.z + vB.y * uDoor * .25)) * k; }
`;
function patchHemi(sh, call) { return sh.replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace(/getHemisphereLightIrradiance\(\s*hemisphereLights\[\s*i\s*\]\s*,\s*geometryNormal\s*\)/, call)); }
function makeMat(name, body, uniforms, extra = {}, head = '') {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.9, ...extra }); m.name = name;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = HEAD_V + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n vW = aW; vC = aC; vB = aB; vL = mat3(modelMatrix) * aL; vNw = mat3(modelMatrix) * normal; vP = (modelMatrix * vec4(position, 1.)).xyz;`);
    let f = s.fragmentShader.replace('#include <color_fragment>', `vec3 col = vec3(.5); float ro = .9, mt = 0., al = 1.; vec3 add = vec3(0.);\n${body}\n diffuseColor.rgb = max(col, vec3(.004)); diffuseColor.a *= al;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(ro, .08, 1.);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = mt;')
      .replace('#include <normal_fragment_maps>', `{ vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), a = cross(sy, normal), b = cross(normal, sx); float det = dot(sx, a); vec2 px = vec2(length(sx), length(sy)) * .4; vec2 dh = clamp(vec2(dFdx(gH), dFdy(gH)), -px, px) / (1. + 60. * max(px.x, px.y)); normal = normalize(abs(det) * normal - sign(det) * (dh.x * a + dh.y * b) * faceDirection * faceDirection); }`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += add;');
    f = patchHemi(f, 'bakeE( hemisphereLights[ i ].skyColor, hemisphereLights[ i ].groundColor, geometryNormal )');
    s.fragmentShader = '#undef USE_ENVMAP\n#undef ENVMAP_TYPE_CUBE_UV\n' + f.replace('#include <common>', '#include <common>\n' + HEAD_F + head);
  };
  m.customProgramCacheKey = () => 'lf-int-' + name; return m;
}
const DAMP = `
 vec4 n1 = texture2D(tN, vec2(u * .23 + vP.y * .02 + vNw.x * .31, v * .23 + vNw.z * .17)), n2 = texture2D(tN, vec2(u, v) * .93 + .37), n3 = texture2D(tN, vec2(v, u) * 2.7 + .11);
 float fl = vP.y < 2.5 ? vP.y : vP.y - 2.6, rh = vP.y < 2.5 ? 2.4 : 2.2;
 float onOut = max(step(4.7, abs(vP.x)) * step(.5, abs(vNw.x)), max(step(3.75, vP.z), step(vP.z, -4.95)) * step(.5, abs(vNw.z)));
 float dOut = min(min(4.8 - abs(vP.x), 3.8 - vP.z), vP.z + 5.); dOut = mix(dOut, .55, onOut);
 float bias = .3 * exp(-dOut * 1.7) + .16 * exp(-fl * 3.) + .1 * exp(-(rh - fl) * 5.) * onOut;
 float df = n1.r + bias + (n2.r - .5) * .16, damp = ss(.7, .98, df) * .85 + .15 * ss(.8, .82, df), rk = .25 + .75 * ss(.35, .75, n2.b + n3.r * .5), ring = ss(.66, .755, df) * (1. - ss(.755, .8, df)) * rk + .5 * ss(.8, .87, df) * (1. - ss(.87, .9, df)) * (1. - rk * .5), mould = damp * ss(.6, .95, texture2D(tN, vec2(u, v) * 6.3).g * .6 + n3.g * .4) * ss(.86, 1.08, df + .1 * n2.g);
 float edge = min(min(u, vW.z - u), min(fl, rh - fl)); float grime = 1. - .34 * exp(-max(edge, 0.) * 9.) - .12 * exp(-max(edge, 0.) * 2.2);`;
const PAPER = `
 float u = vW.x, v = vW.y;${DAMP}
 float sid = floor(u / .52), sf = u / .52 - sid, sh = hs(vec2(sid, 3.1 + vNw.x * 5. + vNw.z * 9.)); vec2 puv = vec2(sf, v / .52 + sh * .03);
 vec4 pt = texture2D(tP, puv); float wearv = ss(.35, .75, n1.r * .6 + n2.r * .4); float ink = mix(1., .5, wearv);
 col = mix(cG, cM, pt.r * ink); col = mix(col, cF, pt.g * ink); col *= .93 + .1 * sh + .12 * (n2.r - .5) + .1 * (n3.g - .5);
 col = mix(col, vec3(dot(col, vec3(.33))) * vec3(1.06, 1., .86), .25);
 // lifted seams
 float sd = min(sf, 1. - sf) * .52, lift = ss(.52, .8, texture2D(tN, vec2(sid * .37 + sf * .02, v * .21)).r); float wd = .0012 + .006 * lift * (.4 + n3.g); float aa = fwidth(u) * .7;
 float seam = 1. - ss(wd, wd + .002 + aa, sd); float op = .1 + .9 * lift; col *= 1. - seam * (.1 + .5 * op) / (1. + 25. * aa); col *= 1. + .16 * lift * ss(.006, .012, sd) * (1. - ss(.012, .035, sd)); gH += lift * .0035 * ss(0., .006, sd) * (1. - ss(.006, .05, sd)) + .0004 * n3.g + .0009 * n2.r + .00035 * pt.r;
 // water runs from the ceiling, tide rings, mould
 float run = texture2D(tN, vec2(u * .9, v * .035)).g, top = ss(1.5, 0., rh - fl); float drip = ss(.62, .84, run) * top * ss(.45, .7, n1.g + .1 * onOut); col *= mix(vec3(1.), vec3(.68, .56, .4), drip * .6);
 col *= mix(vec3(1.), vec3(.66, .54, .38), ring * .6); col *= mix(vec3(1.), vec3(.72, .69, .58), damp * .7); col = mix(col, vec3(.028, .032, .026), mould * .6); gH += damp * .002 * n3.r;
 col *= mix(vec3(1.), vec3(.86, .8, .7), ss(.9, .1, fl) * .45); col *= grime;
 // where a picture hung: clean, unfaded paper in a line of dirt
 if (vC.z > 0.) { vec2 q = min(vC.xy, vC.zw - vC.xy); float ed = min(q.x, q.y) + (n3.g - .5) * .003, ins = ss(-.004, .01, ed); vec3 cl = mix(cG, cM, pt.r) ; cl = mix(cl, cF, pt.g) * (1.02 + .2 * n2.r) * (1. - .4 * damp); float hal = exp(-abs(ed) * 55.) * (1. - ins); col = mix(col * (1. - .3 * exp(-max(-ed, 0.) * 24.)), cl, ins * .62); vec2 nl = vec2(vC.x - vC.z * .5, vC.y - vC.w + .035); col *= 1. - .85 * (1. - ss(.002, .005, length(nl))); }
 ro = .93 - .12 * damp;`;
const PLASTER = `
 float u = vW.x, v = vW.y, ty = vC.x;${DAMP}
 bool cei = abs(vNw.y) > .5; if (cei) { grime = 1. - .34 * exp(-max(min(min(u, vW.z - u), min(v, vW.w - v)), 0.) * 4.); df = n1.r * .75 + n2.r * .25 + .24 * exp(-dOut * 1.4); damp = ss(.72, .98, df); ring = ss(.7, .79, df) * (1. - ss(.79, .83, df)) * rk; mould = damp * ss(.6, .8, n3.g) * .6; }
 vec4 n4 = texture2D(tN, vec2(u, v) * .41 + vec2(.61, .23)); float lump = n4.r * .6 + n2.r * .4;
 col = vC.y > .5 ? vec3(.4, .375, .32) : vec3(.6, .57, .48); if (cei) col = vec3(.47, .43, .35);
 if (ty > 1.5 && ty < 2.5) { float ln = ss(1.193, 1.197, fl), bd = ss(1.18, 1.183, fl) * (1. - ln); col = mix(vec3(.33, .37, .31), vec3(.55, .55, .47), ln); col = mix(col, vec3(.1, .14, .12), bd); ro = mix(.45, .9, ln); }
 col *= .8 + .28 * lump + .14 * (n3.r - .5); col = mix(col, col * vec3(1.03, .93, .74), ss(.3, .9, n1.g) * .7);
 float br = texture2D(tN, vec2(u * .7 + v * .3, v * 2.1 - u * .6)).a; col *= .95 + .1 * br;
 float fk = ss(.76, .785, n4.g * .5 + n1.r * .35 + n3.g * .17 + bias * .35) ; col = mix(col, vec3(.3, .275, .235) * (.75 + .5 * n3.g), fk * .8); float crack = max(texture2D(tN, vec2(u * .31 + n2.r * .012, v * .47 + n2.g * .012) + .4).b * ss(.4, .62, n1.r), .8 * n4.b * ss(.55, .75, n1.g)); crack = ss(.74, .97, crack); col *= 1. - .42 * crack;
 col *= mix(vec3(1.), vec3(.62, .5, .33), ring * .65); col *= mix(vec3(1.), vec3(.74, .7, .56), damp * .7); col = mix(col, vec3(.03, .035, .028), mould * .55);
 if (ty < .5 && !cei) { col *= mix(vec3(1.), vec3(.63, .62, .5), ss(.75, .12, fl + (n2.r - .5) * .5)); float tar = 1. - ss(.15, .158, fl + (n3.g - .5) * .012); col = mix(col, vec3(.03, .027, .024) * (.8 + n3.g), tar * (1. - .5 * ss(.74, .9, n3.g * .6 + n2.r * .4))); ro = mix(.95, .6, tar);
  float so = exp(-pow(abs(vP.z + 1.6) / .8, 2.)) * ss(-3.6, -4.7, vP.x) * ss(.6, 1.8, fl); col *= 1. - .62 * so * (.6 + .5 * n2.r); }
 gH += lump * .011 + n3.g * .0012 + n3.r * .001 - fk * .0025 - .0016 * crack; if (ty > 1.5) gH *= .5; col *= grime;`;
// reflections of the bright openings in a floor: rectangles on the front and back walls
const SHINE = `uniform vec4 wR[8]; uniform vec2 wZ[8];
vec3 shine(vec3 N, float rough, vec3 skyC){ vec3 vd = normalize(vP - cameraPosition), r = reflect(vd, N); if (r.y < .01) r.y = .01; float fr = .035 + .965 * pow(1. - max(dot(-vd, N), 0.), 5.), s = 0.; bool upS = vP.y > 2.5;
 for (int i = 0; i < 8; i++) { if ((wZ[i].x > 2.5) != upS && i < 7) continue; if (i == 7 && upS) continue; float zp = i == 7 ? 3.8 : wZ[i].y; float k = (zp - vP.z) / r.z; if (k <= 0.) continue; vec3 h = vP + r * k; if (abs(vP.x) > 1.1 && !(i < 7 && wR[i].x * vP.x > 0.)) continue; if (abs(vP.x) < 1.1 && i != 7 && !(upS)) continue;
  float bl = (.05 + rough * rough * .8) * k; vec2 d = abs(h.xy - wR[i].xy) - wR[i].zw; s += (1. - smoothstep(-bl, bl, d.x)) * (1. - smoothstep(-bl * 1.6, bl * 1.6, d.y)) * (i == 7 ? uDoor : .75); }
 return skyC * s * fr; }`;
const SKYC = `vec3 skC = vec3(0.);\n#if NUM_HEMI_LIGHTS > 0\n skC = hemisphereLights[0].skyColor * .32;\n#endif\n`;
const BOARDS = `
 float l = vW.x, a = vW.y, bw = .152 + .03 * vC.x; float id = floor(a / bw), f = a / bw - id, h = hs(vec2(id, 7. + vC.y)), sg = floor((l + h * 9.) / 2.6), sl = fract((l + h * 9.) / 2.6) * 2.6, h2 = hs(vec2(id + sg * 13., sg + 2.));
 vec4 g1 = texture2D(tN, vec2(l * .16 + h2 * 5., a * .55 + h2 * 3.)), g2 = texture2D(tN, vec2(l * .5 + h2 * 3., a * 2.1 + h * 4.)), n1 = texture2D(tN, vP.xz * .27 + .1), n2 = texture2D(tN, vP.xz * 1.1);
 float gr = g1.a * .55 + g2.a * .45; vec3 bare = mix(vec3(.2, .145, .098), vec3(.4, .32, .235), gr) * (.8 + .4 * h2), stain = mix(vec3(.045, .03, .021), vec3(.12, .08, .052), gr) * (.8 + .4 * h2);
 float wear = .22; vec2 cp = vec2(vP.x - .2, vP.z + .28); bool hall = vC.y < .5;
 if (hall) { float path = exp(-pow((vP.x - .12) / .42, 2.)); wear = .12 + .42 * path * ss(-4.6, -1., vP.z) + .3 * exp(-length(vec2(vP.x * .8, vP.z - 3.5)) * 1.6); wear += .3 * exp(-pow(length(vec2(vP.x + .57, (vP.z + 1.) * 1.4)) / .5, 2.)); }
 else if (vC.y < 1.5) { vec2 q = vec2(1.45 - abs(vP.x - 2.75), 2.9 - abs(vP.z + .7)); wear = .08 + .62 * ss(-.015, .02, min(q.x, q.y) + (n2.g - .5) * .03); wear -= .1 * n1.r; }
 else { wear = .5 + .2 * n1.r; }
 float ch = hall ? 1. - ss(.55, 1.15, length(cp * vec2(1.35, 1.)) + (n2.r - .5) * .28) : 0.; wear = clamp(wear + (n1.r - .5) * .5 + (gr - .5) * .35, 0., 1.);
 col = mix(stain, bare, wear); col = mix(col, vec3(.6, .515, .4) * (.72 + .5 * gr) * (.88 + .2 * h2), ch * .92);
 col = mix(col, vec3(.23, .215, .19), (1. - ch) * (.16 + .2 * ss(.4, .8, n1.r)));
 float pd = min(f, 1. - f) * bw, aa = fwidth(a) * .6, gap = 1. - ss(.0014 + .0016 * h, .0032 + .0016 * h + aa, pd), je = min(sl, 2.6 - sl), aj = fwidth(l) * .6; gap = max(gap, 1. - ss(.001, .0026 + aj, je)); col *= 1. - .86 * gap / (1. + 60. * aa);
 float jn = abs(fract(l / .46) - .5) * .46, na = abs(abs(f - .5) - .3) * bw; float nail = 1. - ss(.0028, .0052 + aa, length(vec2(jn - .0, na))); col = mix(col, vec3(.035, .03, .028), nail * .8);
 float kn = ss(.8, .97, texture2D(tN, vec2(l * .22 + h2 * 7., a * 2.4 + h * 2.)).b * ss(.4, .7, n1.g)); col *= 1. - .35 * kn;
 gH += -.0035 * gap + .0016 * (1. - pow(abs(f - .5) * 2., 4.)) + .0009 * gr + (h2 - .5) * .001; ro = mix(.5, .78, wear) + .16 * (n2.r - .5) + .05; ro = mix(ro, .42, ch * .8);
 float ed = min(min(l, vW.z - l), min(a, vW.w - a)); col *= 1. - .4 * exp(-max(ed, 0.) * 9.);`;
const FLAGS = `
 vec2 q = vP.xz; vec4 n1 = texture2D(tN, q * .23 + .4), n2 = texture2D(tN, q * 1.05), n3 = texture2D(tN, q * 3.7 + .2); q += (n2.rg - .5) * .03;
 float rw = q.y / .66, j = floor(rw), fy = rw - j, hj = hs(vec2(j, 1.7)), px = q.x / .84 + hj * 3., c = floor(px), fx = px - c; float b0 = (hs(vec2(c, j)) - .5) * .42 + .2; if (fx < b0) { c -= 1.; fx += 1.; b0 = (hs(vec2(c, j)) - .5) * .42 + .2; } float b1 = (hs(vec2(c + 1., j)) - .5) * .42 + 1.2, wx = (b1 - b0) * .84;
 float dx = min(fx - b0, b1 - fx) * .84, dy = min(fy, 1. - fy) * .66, d = min(dx, dy) - .012 * n3.g, h = hs(vec2(c * 3.1, j * 1.7 + 4.)), h2 = hs(vec2(c + 9., j * 5.));
 float r = .03 + .02 * h; vec2 co = max(vec2(r) - vec2(dx, dy), 0.); d = min(d, r - length(co)); float jt = 1. - ss(.005, .014, d);
 col = mix(vec3(.21, .2, .175), vec3(.33, .305, .255), h) * (.72 + .45 * n2.r + .22 * (n3.g - .5)); col = mix(col, col * vec3(1.12, .95, .78), h2 * .6); col = mix(col, vec3(.1, .1, .092), ss(.55, .85, n1.r) * .35);
 col = mix(col, vec3(.075, .07, .06) * (.7 + .6 * n3.g), jt * .85); float worn = ss(.75, .2, abs(vP.z - .1)) * ss(-4.2, -1.2, vP.x) + exp(-length(vP.xz - vec2(-3., -3.9)) * 1.3); col *= 1. + .2 * worn * (1. - jt);
 vec2 loc = vec2(fx - .5, fy - .5); gH += (dot(loc, vec2(h - .5, h2 - .5)) * .014 + (h - .5) * .008 + n2.r * .006 + n3.g * .0012 + n1.r * .006) * (1. - jt) - jt * .011; ro = .74 - .26 * clamp(worn, 0., 1.) + .2 * (n2.r - .5) + .2 * jt - .15 * ss(.6, .85, n1.r);
 float ed = min(min(vP.x + 4.8, -1.16 - vP.x), min(vP.z + 5., 3.8 - vP.z)); col *= 1. - .45 * exp(-max(ed, 0.) * 7.);`;
const PAINT = `
 float l = vW.x, a = vW.y; bool raw = vC.w > 1.; vec4 g1 = texture2D(tN, vec2(l * .22, a * 1.7 + vP.x * .3 + vP.z * .4)), g2 = texture2D(tN, vec2(l * .8, a * 6. + vP.y * .5)), n2 = texture2D(tN, vec2(l * 1.3 + vP.z, a * 1.3 + vP.y * .7 + vP.x)), n1 = texture2D(tN, (vP.xy + vP.zz) * .31);
 float gr = g1.a * .5 + g2.a * .5;
 if (raw) { col = vC.rgb * (.62 + .75 * gr) * (.8 + .4 * n1.r); float sh = texture2D(tN, vec2(l * .12, a * .9 + vP.z)).b; col *= 1. - .4 * ss(.65, .98, sh); gH += gr * .004 + n2.r * .004 - .004 * ss(.65, .98, sh); ro = .82; col = mix(col, vec3(.2, .185, .16), .12 * ss(.4, .8, n2.r)); }
 else { float amt = vC.w, chip = ss(.9 - .13 * amt, .93 - .13 * amt, n2.g * .5 + n1.r * .38 + texture2D(tN, vec2(l * 3.1, a * 3.1 + vP.z)).g * .2); vec3 und = mix(vec3(.13, .1, .075), vec3(.24, .2, .15), gr); float lum = dot(vC.rgb, vec3(.33)); if (lum > .2) und *= .75;
  col = vC.rgb * (.86 + .2 * gr) * (.85 + .3 * n1.r); col = mix(col, vC.rgb * vec3(1.5, 1.4, 1.25) + .012, .35 * ss(.5, .8, n2.r)); col = mix(col, und, chip * .85); gH += gr * .0006 + n2.g * .0005 - chip * .0009; ro = .42 + .22 * n2.r + .35 * chip; float ud = ss(.25, 1., vNw.y); col = mix(col, vec3(.25, .235, .205), ud * (.3 + .35 * n2.r)); ro = mix(ro, .95, ud * .7); }
 float fl = vP.y < 2.55 ? vP.y : vP.y - 2.6; col *= 1. - .3 * exp(-max(fl, 0.) * 14.);`;
const STONEB = `
 vec3 p = vP; vec2 s2 = abs(vNw.y) > .6 ? p.xz : (abs(vNw.x) > .6 ? p.zy : p.xy); vec4 n1 = texture2D(tN, s2 * .5 + .2), n2 = texture2D(tN, s2 * 2.3), n3 = texture2D(tN, s2 * 7.); bool iron = vC.w > .5;
 if (iron) { col = vC.rgb * (.6 + .8 * n2.r); col = mix(col, vec3(.075, .042, .027), .5 * ss(.42, .85, n1.r * .5 + n2.g * .5)); mt = .5; ro = .52 + .3 * n2.g; gH += n3.g * .0007 + n2.r * .0008; }
 else { col = vC.rgb * (.72 + .5 * n1.r + .25 * (n2.g - .5)); col = mix(col, col * vec3(1.15, .98, .78), ss(.4, .8, n2.r) * .5); gH += n1.r * .004 + n2.g * .0022 + n3.g * .0009; ro = .85; }
 if (p.x > 4. && p.y < 1.4) { float so = exp(-pow(abs(p.z + .6) / .34, 4.)) * ss(1.25, .5, p.y); col *= 1. - .75 * so * (iron ? .3 : .85) * (.7 + .5 * n2.r); }
 col = mix(col, vec3(.2, .185, .16), ss(.4, 1., vNw.y) * .3 * n1.r);`;
const RUNNER = `
 float l = vW.x, a = vW.y / .62; vec4 n1 = texture2D(tN, vec2(l * .4, a * .4)), n2 = texture2D(tN, vec2(l, a * .62) * 2.6), n3 = texture2D(tN, vec2(l, a * .62) * 9.); float e = min(a, 1. - a), aa = fwidth(a);
 col = vec3(.082, .046, .037); float mo = ss(.35, .5, abs(fract(l * 5.) - .5) + abs(fract(a * 3.1) - .5) * 1.); col = mix(col, vec3(.115, .085, .058), mo * .55); float bd = ss(.1, .1 + aa * 2. + .004, e); col = mix(vec3(.045, .04, .032), col, bd); col = mix(col, vec3(.2, .16, .1), ss(.115, .12, e) * (1. - ss(.135, .14, e)));
 float mid = 1. - ss(.12, .4, abs(a - .5)), wr = clamp(mid * (.5 + .8 * vC.x) + (n1.r - .5) * .7 + (n2.r - .5) * .5, 0., 1.); col = mix(col, vec3(.235, .2, .155), ss(.25, .85, wr) * .85); col *= .7 + .5 * n3.g + .25 * (n2.r - .5);
 float hole = ss(.78, .98, wr * vC.x + n3.g * .25); col = mix(col, vec3(.075, .055, .04), ss(.0, 1., hole) * .55); gH += .0022 * n3.g - hole * .003; ro = .98;`;
const GLASS = `
 vec2 q = vW.xy; vec4 n1 = texture2D(tN, q * .8 + vP.x), n2 = texture2D(tN, q * 3.1 + vP.y), st = texture2D(tN, vec2(q.x * 2.4, q.y * .12)); float e = min(min(q.x, vW.z - q.x), min(q.y, vW.w - q.y));
 float dirt = .045 + .4 * exp(-e * 26.) + .12 * ss(.4, .85, n1.r) + .13 * ss(.55, .85, st.g) * n2.r + .2 * exp(-q.y * 14.) + .06 * n2.g; col = vec3(.3, .29, .26); al = clamp(dirt, 0., .7); ro = .35; gH += n1.r * .002;`;

function makeMaterials(uDoor) {
  const tN = { value: noiseTex() }, U = { tN, uDoor }, c3 = h => ({ value: new THREE.Color(h) });
  const paper = (n, k, g, m, f) => makeMat('paper', PAPER, { ...U, tP: { value: paperTex(k) }, cG: c3(g), cM: c3(m), cF: c3(f) }, { name: n }, 'uniform sampler2D tP; uniform vec3 cG, cM, cF;');
  const R = WINDOWS.filter(w => w.room !== 'landing' && w.room !== 'bath'), shine = { ...U, wR: { value: [...R.map(w => new THREE.Vector4(w.x, w.y + w.h / 2, w.w / 2 * 0.95, w.h / 2 * 0.95)), new THREE.Vector4(0, 1.02, 0.47, 1.02)] }, wZ: { value: [...R.map(w => new THREE.Vector2(w.y, w.wall === 'front' ? Z1 : Z0)), new THREE.Vector2(0, Z1)] } };
  const floor = (n, b) => { const m = makeMat(n, b, shine, {}, SHINE), o = m.onBeforeCompile; m.onBeforeCompile = s => { o(s); s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n { ${SKYC} vec3 wn = normalize((vec4(normal, 0.) * viewMatrix).xyz); wn = normalize(mix(vec3(0., 1., 0.), wn, .45)); reflectedLight.indirectSpecular += shine(wn, ro, skC) * (1.15 - ro) * 1.6; }`); }; return m; };
  return {
    paperHall: paper('paperHall', 0, '#a0967a', '#696349', '#75503f'), paperParlour: paper('paperParlour', 1, '#867465', '#4a3b33', '#8f7d5e'), paperBed: paper('paperBed', 2, '#aea793', '#76837c', '#965f56'),
    plaster: makeMat('plaster', PLASTER, U), boards: floor('boards', BOARDS), flags: floor('flags', FLAGS), paint: makeMat('paint', PAINT, U), stone: makeMat('stone', STONEB, U), runner: makeMat('runner', RUNNER, U),
    glass: makeMat('glass', GLASS, U, { transparent: true, depthWrite: false, side: THREE.DoubleSide }),
  };
}

// ---------- parts ----------
const X = V3(1, 0, 0), Y = V3(0, 1, 0), Z = V3(0, 0, 1), nX = V3(-1, 0, 0), nY = V3(0, -1, 0), nZ = V3(0, 0, -1);
const ARCH = [[0, 0], [0, 0.012], [0.012, 0.018], [0.055, 0.018], [0.062, 0.026], [0.074, 0.03], [0.086, 0.026], [0.092, 0.016], [0.092, 0]]; // architrave: across, out
const SKIRT = h => [[0, 0.019], [h - 0.045, 0.019], [h - 0.035, 0.013], [h - 0.018, 0.016], [h - 0.006, 0.01], [h, 0]];

function buildRoom(st, lv, name, k, b, wallCol) { // four walls with real openings, skirting. b: [x0, x1, z0, z1, y0, y1]
  const [x0, x1, z0, z1, y0, y1] = b, H = y1 - y0, hw = DOORWAY.w / 2 + 0.03, hh = DOORWAY.h + 0.03, key = `${lv}|${k}`;
  const walls = { w: [V3(x0, y0, z1), nZ, z1 - z0, c => z1 - c, X], e: [V3(x1, y0, z0), Z, z1 - z0, c => c - z0, nX], b: [V3(x0, y0, z0), X, x1 - x0, c => c - x0, Z], f: [V3(x1, y0, z1), nX, x1 - x0, c => x1 - c, nZ] };
  for (const [id, [o, U, L, m, N]] of Object.entries(walls)) {
    const holes = [], doors = [];
    for (const d of Object.values(DOORWAYS)) { const at = d.axis === 'x' ? d.x : d.z, me = id === 'w' ? x0 : id === 'e' ? x1 : id === 'b' ? z0 : z1; if ((d.axis === 'x') !== 'we'.includes(id) || Math.abs(at - me) > 0.1 || d.y !== y0) continue; const c = m(d.c); if (c < 0 || c > L) continue; holes.push([c - hw, c + hw, -1, hh]); doors.push([c - hw - 0.072, c + hw + 0.072]); }
    for (const w of WINDOWS) if (w.room === name && w.wall === (id === 'f' ? 'front' : id === 'b' ? 'back' : '')) { const c = m(w.x); const q = 0.004; holes.push([c - w.w / 2 + q, c + w.w / 2 - q, w.y - y0 + q, w.y - y0 + w.h - q]); }
    if (name === 'hall' && id === 'f') { const c = m(0); holes.push([c - 0.475, c + 0.475, -1, FRONT_DOOR.h]); doors.push([c - 0.56, c + 0.56]); }
    if (name === 'parlour' && id === 'e') doors.push([m(-0.6) - 0.85, m(-0.6) + 0.85]);
    if (name === 'hall' && id === 'w') doors.push([m(S.z0) - 0.02, m(S.z1)]);
    const e = 0.004; st.rect(key, o.clone().addScaledVector(U, -e), U, Y, L + 2 * e, H, { holes: holes.map(q => [q[0] + e, q[1] + e, q[2], q[3]]), color: wallCol, g: 0.22, w: (u, v) => [u - e, v, L, H] }); // overlaps the corner a little: no cracks
    if (name !== 'kitchen') { let s = 0; const hgt = y0 > 1 ? 0.14 : 0.17; for (const [a, c] of [...doors.sort((p, q) => p[0] - q[0]), [L, L]]) { if (a - s > 0.02) st.sweep(`${lv}|paint`, o.clone().addScaledVector(U, s), o.clone().addScaledVector(U, a), Y, N, SKIRT(hgt), [...TRIM, 0.35], { solid: null }); s = Math.max(s, c); } }
  }
  return walls;
}
function picture(st, key, [o, U, , m, N], c, y, w, h) { const u = m(c) - w / 2, q = 0.06; st.rect(key, o.clone().addScaledVector(U, u - q).addScaledVector(Y, y - o.y - q).addScaledVector(N, 0.0016), U, Y, w + 2 * q, h + 2 * q, { g: 0.2, solid: null, w: (a, b) => [u - q + a, y - o.y - q + b, 9, 9], colorFn: (a, b) => [a - q + 1e-4, b - q + 1e-4, w, h] }); }

function doorway(st, lv, d, sideHinge) { // lining, stops, both architraves, threshold, two hinges painted into the frame
  const K = `${lv}|paint`, A = d.axis === 'x' ? X : Z, T = d.axis === 'x' ? Z : X, at = d.axis === 'x' ? d.x : d.z, w = DOORWAY.w / 2, h = DOORWAY.h, C0 = [...TRIM, 0.55], pt = (t, y, a) => V3(0, d.y + y, 0).addScaledVector(T, d.c + t).addScaledVector(A, at + a);
  const bx = (t0, t1, y0, y1, a0, a1, c = C0, o = {}) => { const p = pt(t0, y0, a0), q = pt(t1, y1, a1); st.box(K, [Math.min(p.x, q.x), p.y, Math.min(p.z, q.z)], [Math.max(p.x, q.x), q.y, Math.max(p.z, q.z)], c, o); };
  const f = HW + 0.002; bx(-w - 0.03, -w, 0, h + 0.03, -f, f); bx(w, w + 0.03, 0, h + 0.03, -f, f); bx(-w, w, h, h + 0.03, -f, f);
  bx(-w, -w + 0.012, 0, h, -0.012, 0.022, C0, { bev: 0.003 }); bx(w - 0.012, w, 0, h, -0.012, 0.022, C0, { bev: 0.003 }); bx(-w, w, h - 0.012, h, -0.012, 0.022, C0, { bev: 0.003 });
  for (const s of [-1, 1]) { const N = A.clone().multiplyScalar(s), a = s * HW, i = 0.012; // architraves with mitred corners
    st.sweep(K, pt(-w - i, 0, a), pt(-w - i, h + i, a), T.clone().negate(), N, ARCH, C0, { mb: 1 }); st.sweep(K, pt(w + i, 0, a), pt(w + i, h + i, a), T, N, ARCH, C0, { mb: 1 }); st.sweep(K, pt(-w - i, h + i, a), pt(w + i, h + i, a), Y, N, ARCH, C0, { ma: -1, mb: 1 }); }
  bx(-w, w, -0.004, 0.009, -HW - 0.012, HW + 0.012, [...col('#5a4a39'), 1.5], { bev: 0.006 });
  for (const y of [0.27, 1.68]) { const t = sideHinge * w, i = sideHinge * 0.004; // butt hinge: leaf, five knuckles, filled screw heads
    bx(Math.min(t, t - i), Math.max(t, t - i), y, y + 0.1, 0.024, HW + 0.004, C0, { bev: 0.0015, solid: null });
    for (let k = 0; k < 5; k++) st.lathe(K, pt(t - sideHinge * 0.006, y + k * 0.0202, HW + 0.007), Y, [[0, 0.0066], [0.001, 0.0078], [0.0182, 0.0078], [0.0192, 0.0066]], C0, { seg: 8, solid: null });
    for (const [a, b] of [[0.034, 0.018], [0.05, 0.05], [0.034, 0.082]]) st.lathe(K, pt(t - sideHinge * 0.0035, y + b, a), T.clone().multiplyScalar(-sideHinge), [[0, 0.0045], [0.0012, 0.0035]], C0, { seg: 7, solid: null }); }
}

function windowSet(st, lv, w) { // plaster reveal, board sill, box frame, two sliding sashes with glazing bars, dusty panes
  const s = w.wall === 'front' ? 1 : -1, zw = s > 0 ? Z1 : Z0, K = `${lv}|paint`, I = 0.003, x0 = w.x - w.w / 2 + I, x1 = w.x + w.w / 2 - I, y0 = w.y + I, y1 = w.y + w.h - I, D = SASH + 0.07, c = [...SASHC, 0.4], o = s > 0 ? Z : nZ, P = `${lv}|plaster`, rc = [1, 1, 0, 0]; // 3 mm clear of the exterior shell's own reveals
  st.rect(P, V3(x0, y0, s > 0 ? zw + D : zw), nZ, Y, D, w.h, { color: rc, g: 0.12 });
  st.rect(P, V3(x1, y0, s > 0 ? zw : zw - D), Z, Y, D, w.h, { color: rc, g: 0.12 }); st.rect(P, V3(x0, y1, s > 0 ? zw : zw - D), X, Z, w.w, D, { color: rc, g: 0.12 }); st.rect(P, V3(x0, y0 + 0.001, s > 0 ? zw + D : zw), X, nZ, w.w, D, { color: rc, g: 0.12 });
  const zb = (a, b) => (s > 0 ? [zw + a, zw + b] : [zw - b, zw - a]), bx = (xa, xb, ya, yb, a, b, cc = c, q = {}) => { const [z0, z1] = zb(a, b); st.box(K, [xa, ya, z0], [xb, yb, z1], cc, { bev: 0.003, g: 0.4, ...q }); };
  bx(x0 - 0.05, x1 + 0.05, y0 - 0.028, y0 + 0.004, -0.045, 0.0, c, { bev: 0.008 }); bx(x0, x1, y0 - 0.02, y0 + 0.004, 0, SASH, c); // sill board
  const fr = 0.035, a = SASH - 0.01, b = SASH + 0.075; bx(x0, x0 + fr, y0, y1, a, b); bx(x1 - fr, x1, y0, y1, a, b); bx(x0 + fr, x1 - fr, y1 - fr, y1, a, b); bx(x0 + fr, x1 - fr, y0, y0 + 0.03, a - 0.01, b);
  const ix0 = x0 + fr, ix1 = x1 - fr, iy0 = y0 + 0.03, iy1 = y1 - fr, mid = (iy0 + iy1) / 2, n = w.w > 0.9 ? 3 : 2;
  for (const [ya, yb, za, bot] of [[iy0, mid + 0.018, SASH + 0.004, 0.062], [mid - 0.018, iy1, SASH + 0.038, 0.034]]) {
    const zc = za + 0.03, r = 0.042, top = ya === iy0 ? 0.034 : 0.045; bx(ix0, ix0 + r, ya, yb, za, zc); bx(ix1 - r, ix1, ya, yb, za, zc); bx(ix0 + r, ix1 - r, ya, ya + bot, za, zc); bx(ix0 + r, ix1 - r, yb - top, yb, za, zc);
    const gx0 = ix0 + r, gx1 = ix1 - r, gy0 = ya + bot, gy1 = yb - top; for (let i = 1; i < n; i++) { const x = lerp(gx0, gx1, i / n); bx(x - 0.009, x + 0.009, gy0, gy1, za + 0.003, zc - 0.003, c, { bev: 0.005 }); }
    for (let i = 0; i < n; i++) { const xa = lerp(gx0, gx1, i / n), xb = lerp(gx0, gx1, (i + 1) / n), z = zw + s * (za + 0.016); st.rect(`${lv}|glass`, V3(s > 0 ? xb : xa, gy0, z), s > 0 ? nX : X, Y, xb - xa, gy1 - gy0, { g: 9, solid: null }); }
  }
  const zc = zw + s * (SASH + 0.02); st.box(`${lv}|stone`, [w.x - 0.03, mid + 0.018, zc - 0.012], [w.x + 0.03, mid + 0.03, zc + 0.012], [...col('#4d4026'), 1], { solid: null }); st.lathe(`${lv}|stone`, V3(w.x + 0.012, mid + 0.03, zc), V3(-1, 0.25, 0), [[0, 0.006], [0.035, 0.005], [0.042, 0.009], [0.05, 0.004]], [...col('#5a4a2a'), 1], { seg: 8, solid: null });
}

function stairs(st) {
  const K = 'down|paint', c = [...TRIM, 0.6], x0 = -1.04, x1 = S.x1, rx0 = -0.88, rw = 0.62, T = 0.026; let run = 0;
  for (let i = 0; i < S.steps; i++) {
    const y = (i + 1) * S.rise, zf = S.z0 - i * S.run, zb = zf - S.run;
    st.rect(K, V3(x0, y - S.rise, zf), X, Y, x1 - x0 - 0.03, S.rise - T, { color: [...col('#39312a'), 0.7], g: 0.3, solid: 'stairs' }); // riser
    if (i < S.steps - 1) st.box(K, [x0, y - T, zb - 0.005], [x1 - 0.03, y, zf + 0.022], [...col('#473d30'), 1.2], { bev: 0.008, g: 0.3, solid: 'stairs' }); else st.box('up|paint', [x0, y - T, zb], [x1 - 0.03, y + 0.002, zf + 0.022], [...col('#473d30'), 1.2], { bev: 0.008, g: 0.3, solid: 'stairs' });
    // runner: up the riser, round the nosing, back along the tread
    const e = 0.006, pts = [[zf + e, y - S.rise + (i ? e : 0)], [zf + e, y - T - 0.002], [zf + 0.022 + e, y - T + 0.002], [zf + 0.022 + e, y - 0.007], [zf + 0.016, y + e], [zf - 0.05, y + e], [zb + e, y + e]], nose = [0.1, 0.25, 0.7, 1, 1, 0.75, 0.2];
    const B = st.get('down|runner'); for (let j = 0; j < pts.length - 1; j++) { const [za, ya] = pts[j], [zc, yc] = pts[j + 1], len = Math.hypot(zc - za, yc - ya), ny = -(zc - za) / len, nz = (yc - ya) / len, base = B.p.length / 3; for (const [z, yy, r, k] of [[za, ya, run, nose[j]], [zc, yc, run + len, nose[j + 1]]]) for (let q = 0; q <= 4; q++) { B.p.push(rx0 + rw * q / 4, yy, z); B.n.push(0, ny, nz); B.w.push(r, rw * q / 4, 1, rw); B.c.push(k, 0, 0, 0); } for (let q = 0; q < 4; q++) B.i.push(base + q, base + q + 1, base + q + 6, base + q, base + q + 6, base + q + 5); run += len; }
    if (i) { st.lathe('down|stone', V3(rx0 - 0.03, y - S.rise + 0.016, zf + 0.012), X, [[0, 0.004], [0.004, 0.009], [0.012, 0.0055], [rw + 0.048, 0.0055], [rw + 0.056, 0.009], [rw + 0.06, 0.004]], [...col('#4f4128'), 1], { seg: 6, solid: null }); }
  }
  // closed string on the open side, its boarded face, and the wall string
  const up = V3(0, Math.SQRT1_2, Math.SQRT1_2);
  st.sweep(K, V3(x1 + 0.004, 0.11, S.z0 - 0.11), V3(x1 + 0.004, 2.5, S.z0 - 2.5), up, X, [[-0.09, -0.045], [-0.09, 0.012], [0.13, 0.012], [0.15, 0.022], [0.17, 0.022], [0.17, -0.045], [-0.09, -0.045]], c, { solid: 'stairs' });
  st.sweep(K, V3(x0, 0, S.z0), V3(x0, 2.6, S.z0 - 2.6), up, X, [[-0.05, 0.016], [0.17, 0.016], [0.185, 0.01], [0.185, 0]], c, { solid: null });
  for (let i = 0; i < 18; i++) { const za = S.z0 - 0.02 - i * 0.143, zb = za - 0.137, ha = Math.max(0.01, stairTop(za) - 0.1), hb = Math.min(CEIL0, stairTop(zb) - 0.1); if (zb < S.z1 - 0.02) break; // matchboard under the string
    const B = st.get(K), base = B.p.length / 3; for (const [z, y] of [[za, 0], [zb, 0], [zb, hb], [za, Math.min(ha, CEIL0)]]) { B.p.push(x1 - 0.004, y, z); B.n.push(1, 0, 0); B.w.push(y + i * 1.7, za - z, 2, 0.14); B.c.push(...TRIM2, 0.35); } B.i.push(base, base + 1, base + 2, base, base + 2, base + 3); st.box(K, [x1 - 0.016, 0, zb - 0.006], [x1 - 0.008, Math.max(0.02, hb), zb], [...TRIM2.map(v => v * 0.4), 0], { bev: 0, solid: null }); }
  st.proxy.stairs.push(x1, 0, S.z0, x1, 0, S.z1, x1, 2.4, S.z1 + 0.2, x1, 0, S.z0, x1, 2.4, S.z1 + 0.2, x1, 0.05, S.z0);
  st.rect(K, V3(x1, 0, S.z1), nX, Y, x1 - x0, CEIL0, { color: [...TRIM2, 0.35], g: 0.3, solid: 'stairs' });
  // edges of the opening in the landing floor
  st.box(K, [x1, CEIL0 - 0.012, S.z1 - 0.02], [x1 + 0.03, Y1 + 0.004, S.z0 + 0.03], c); st.box(K, [x0, CEIL0 - 0.012, S.z0], [x1, Y1 + 0.004, S.z0 + 0.03], c);
  // newels, balusters, rails
  const newel = (k, x, y, z, h) => { st.box(k, [x - 0.042, y, z - 0.042], [x + 0.042, y + h * 0.42, z + 0.042], c, { bev: 0.006 }); const q = y + h * 0.42; st.lathe(k, V3(x, q, z), Y, [[0, 0.04], [0.012, 0.034], [0.03, 0.026], [0.05, 0.034], [0.09, 0.037], [h * 0.3, 0.027], [h * 0.31, 0.034], [h * 0.33, 0.034]], c, { seg: 14 }); st.box(k, [x - 0.042, q + h * 0.33, z - 0.042], [x + 0.042, y + h, z + 0.042], c, { bev: 0.006 }); st.lathe(k, V3(x, y + h, z), Y, [[0, 0.03], [0.008, 0.044], [0.018, 0.044], [0.024, 0.022], [0.03, 0.022], ...Array.from({ length: 10 }, (_, i) => { const a = -1.05 + i / 9 * 2.6; return [0.066 + 0.042 * Math.sin(a), 0.043 * Math.cos(a) + 0.0005]; })], c, { seg: 20 }); };
  const bal = (k, x, y, z, h) => { const e = 0.14, m = Math.max(0.05, h - 2 * e); st.box(k, [x - 0.014, y, z - 0.014], [x + 0.014, y + e, z + 0.014], c, { bev: 0.002, g: 1, solid: null }); st.box(k, [x - 0.014, y + h - e, z - 0.014], [x + 0.014, y + h, z + 0.014], c, { bev: 0.002, g: 1, solid: null }); st.lathe(k, V3(x, y + e, z), Y, [[0, 0.014], [m * 0.03, 0.009], [m * 0.06, 0.0145], [m * 0.1, 0.0085], [m * 0.28, 0.0155], [m * 0.6, 0.011], [m * 0.92, 0.0085], [m * 0.96, 0.0145], [m, 0.012]], c, { seg: 8, cap: false }); };
  const RAIL = [[-0.03, 0], [-0.032, 0.016], [-0.022, 0.022], [-0.034, 0.036], [-0.024, 0.056], [0, 0.063], [0.024, 0.056], [0.034, 0.036], [0.022, 0.022], [0.032, 0.016], [0.03, 0], [-0.03, 0]], rc = [...col('#3d2c20'), 0.45], bxx = x1 - 0.02;
  newel(K, bxx, 0, S.z0 + 0.02, 1.12); const ze = S.z0 - 1.5; st.sweep(K, V3(bxx, 0.93, S.z0 - 0.02), V3(bxx, 0.93 + 1.47, ze + 0.01), X, up, RAIL, rc, { g: 0.3 });
  for (let i = 0; i < 24; i++) { const z = S.z0 - 0.1 - i * 0.105; if (z < S.z1 + 0.17) break; const y = stairTop(z) + 0.21, t = z > ze ? 0.93 + stairTop(z) + 0.03 : CEIL0 - 0.012; if (t - y > 0.06) bal(K, bxx, y, z, t - y); }
  const rx = x1 + 0.03; newel('up|paint', rx, Y1, S.z1 - 0.01, 1.06); newel('up|paint', rx, Y1, S.z0 + 0.03, 1.06); st.sweep('up|paint', V3(rx, Y1 + 0.9, S.z1), V3(rx, Y1 + 0.9, S.z0 + 0.03), X, Y, RAIL, rc); st.sweep('up|paint', V3(-1.04, Y1 + 0.9, S.z0 + 0.03), V3(rx, Y1 + 0.9, S.z0 + 0.03), nZ, Y, RAIL, rc);
  for (let z = S.z1 + 0.13; z < S.z0 - 0.05; z += 0.117) bal('up|paint', rx, Y1 + 0.004, z, 0.9); for (let x = -0.96; x < x1 - 0.06; x += 0.117) bal('up|paint', x, Y1 + 0.004, S.z0 + 0.03, 0.9);
}

function fireplace(st) { // papered breast, stone surround and shelf, cast-iron arch and grate, slate hearth
  const [fx, , fz] = FURNITURE.fireplace.p, K = 'down|stone', F = fx - 0.34, w = 0.78, ow = 0.46, oh = 0.86, s = [...STONE, 0], ir = [...IRON, 1], W = 'down|paperParlour';
  st.rect(W, V3(F, 0, fz - w), Z, Y, 2 * w, CEIL0, { holes: [[w - ow, w + ow, -1, oh]], g: 0.22 }); st.rect(W, V3(fx, 0, fz - w), nX, Y, 0.34, CEIL0, { g: 0.2 }); st.rect(W, V3(F, 0, fz + w), X, Y, 0.34, CEIL0, { g: 0.2 });
  for (const q of [-1, 1]) { const z = fz + q * (ow + 0.075); st.box(K, [F - 0.055, 0, z - 0.105], [F + 0.02, oh + 0.02, z + 0.105], s, { bev: 0.012, g: 0.2 }); st.box(K, [F - 0.07, 0, z - 0.12], [F + 0.02, 0.13, z + 0.12], s, { bev: 0.012 }); st.box(K, [F - 0.075, oh + 0.02, z - 0.115], [F + 0.02, oh + 0.08, z + 0.115], s, { bev: 0.014 }); }
  st.box(K, [F - 0.055, oh - 0.02, fz - ow + 0.03], [F + 0.02, oh + 0.08, fz + ow - 0.03], s, { bev: 0.01, g: 0.2 }); st.box(K, [F - 0.055, oh + 0.08, fz - ow - 0.18], [F + 0.02, oh + 0.2, fz + ow + 0.18], s, { bev: 0.01, g: 0.2 }); st.box(K, [F - 0.17, oh + 0.2, fz - ow - 0.26], [F, oh + 0.255, fz + ow + 0.26], s, { bev: 0.014, g: 0.2 });
  // iron insert: a plate with an arched mouth, a splayed firebox behind it
  const B = st.get(K), px = F - 0.012, r = 0.23, ya = 0.4, n = 14, arc = []; arc.push([-r, 0.1]); for (let i = 0; i <= n; i++) { const a = PI - PI * i / n; arc.push([Math.cos(a) * r, ya + Math.sin(a) * r]); } arc.push([r, 0.1]);
  const edge = arc.map(([z, y], i) => (i === 0 ? [-ow, 0.0] : i === arc.length - 1 ? [ow, 0.0] : (() => { const a = PI - PI * (i - 1) / n, k = Math.min(ow / Math.max(1e-4, Math.abs(Math.cos(a))), (oh - ya) / Math.max(1e-4, Math.sin(a))); return [Math.cos(a) * k, ya + Math.sin(a) * k]; })()));
  const strip = (A, Bb, xa, xb, nf, c) => { for (let i = 0; i < A.length - 1; i++) { const q = [V3(xa, A[i][1], fz + A[i][0]), V3(xa, A[i + 1][1], fz + A[i + 1][0]), V3(xb, Bb[i + 1][1], fz + Bb[i + 1][0]), V3(xb, Bb[i][1], fz + Bb[i][0])], N = q[1].clone().sub(q[0]).cross(q[3].clone().sub(q[0])).normalize(), base = B.p.length / 3, fl = N.dot(nf(A[i])) < 0; if (fl) N.negate(); for (const v of q) { B.p.push(...v.toArray()); B.n.push(...N.toArray()); B.w.push(v.z, v.y, 1, 1); B.c.push(...c); } B.i.push(...(fl ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]).map(k => k + base)); st.proxy.stone.push(...[0, 1, 2, 0, 2, 3].flatMap(k => q[k].toArray())); } };
  st.proxy.stone = st.proxy.stone || []; strip(edge, arc, px, px, () => nX, ir); const rim = arc.map(([z, y]) => [z * 1.09, ya + (y - ya) * 1.09]), rim2 = arc.map(([z, y]) => [z * 1.05, ya + (y - ya) * 1.05]); strip(rim, rim2, px, px - 0.014, a => V3(-0.3, a[1] - ya, a[0]), ir); strip(rim2, arc, px - 0.014, px, a => V3(-1, 0, 0), ir);
  const bk = arc.map(([z, y]) => [z * 0.62, y * 0.86]); strip(arc, bk, px, px + 0.26, a => V3(-0.1, ya - a[1], -a[0]), [...col('#24211f'), 1]); st.rect(K, V3(px + 0.26, 0, fz - r), Z, Y, 2 * r, 0.7, { color: [...col('#201d1b'), 1], solid: 'stone' }); st.box(K, [px, 0, fz - r], [px + 0.26, 0.1, fz + r], ir);
  for (let i = 0; i < 4; i++) st.lathe(K, V3(px - 0.05, 0.14 + i * 0.052, fz - 0.19), Z, [[0, 0.006], [0.38, 0.006]], ir, { seg: 6 }); for (const q of [-0.19, 0, 0.19]) st.lathe(K, V3(px - 0.05, 0.1, fz + q), Y, [[0, 0.008], [0.23, 0.007], [0.245, 0.012], [0.26, 0.004]], ir, { seg: 8 }); for (const q of [-0.19, 0.19]) st.lathe(K, V3(px - 0.05, 0.29, fz + q), X, [[0, 0.006], [0.07, 0.006]], ir, { seg: 6 });
  st.box(K, [px - 0.07, 0.03, fz - 0.21], [px + 0.02, 0.1, fz + 0.21], ir, { bev: 0.01 }); st.box(K, [F - 0.5, 0, fz - 0.72], [F, 0.045, fz + 0.72], [...col('#454542'), 0], { bev: 0.01, g: 0.25 }); st.box(K, [F - 0.02, 0, fz - ow], [F + 0.3, 0.02, fz + ow], [...col('#2c2b2a'), 0]);
}

function frontDoorParts(st) { // leaf in its own space: hinge edge at x = 0, inner face at z = 0
  const w = FRONT_DOOR.w - 0.008, h = FRONT_DOOR.h - 0.012, K = 'door|paint', I = 'door|stone', c = [...DOORC, 0.6], ir = [...IRON, 1], n = 6;
  for (let i = 0; i < n; i++) st.box(K, [-0.004 - w * (i + 1) / n + 0.0012, 0.008, 0.004], [-0.004 - w * i / n - 0.0012, h, 0.042], c, { bev: 0.006, solid: 'door' }); st.box(K, [-w, 0.01, 0.016], [-0.006, h - 0.004, 0.032], [...DOORC.map(v => v * 0.3), 0], { bev: 0, solid: null });
  for (const y of [0.24, 1.0, 1.72]) st.box(K, [-w + 0.03, y, -0.022], [-0.03, y + 0.14, 0.006], c, { bev: 0.007, solid: 'door' });
  for (const y of [0.29, 1.77]) { st.box(I, [-0.62, y, -0.027], [-0.0, y + 0.04, -0.021], ir, { bev: 0.002, solid: null }); st.lathe(I, V3(0, y - 0.012, -0.024), Y, [[0, 0.007], [0.002, 0.011], [0.062, 0.011], [0.064, 0.007]], ir, { seg: 10, solid: null }); st.lathe(I, V3(-0.63, y + 0.02, -0.024), nZ, [[-0.002, 0.03], [0.004, 0.028]], ir, { seg: 14, solid: null }); for (const x of [0.08, 0.24, 0.42, 0.56]) st.lathe(I, V3(-x, y + 0.02, -0.027), nZ, [[0, 0.009], [0.003, 0.007], [0.005, 0.002]], ir, { seg: 8, solid: null }); }
  // thumb latch: bar, keeper, thumb piece, pull; rim lock with its key hole
  st.box(I, [-w + 0.004, 1.2, -0.03], [-w + 0.2, 1.222, -0.022], ir, { bev: 0.002, solid: null }); st.box(I, [-w + 0.05, 1.185, -0.036], [-w + 0.066, 1.25, 0.004], ir, { bev: 0.003, solid: null }); st.lathe(I, V3(-w + 0.19, 1.211, -0.022), nZ, [[0, 0.012], [0.01, 0.012], [0.014, 0.006]], ir, { seg: 10, solid: null }); st.box(I, [-w + 0.095, 1.08, 0.0], [-w + 0.125, 1.3, 0.004], ir, { solid: null });
  st.sweep(I, V3(-w + 0.11, 1.1, -0.004), V3(-w + 0.11, 1.1, -0.05), X, Y, [[-0.008, 0], [0.008, 0], [0.008, 0.012], [-0.008, 0.012], [-0.008, 0]], ir, { solid: null }); st.box(I, [-w + 0.102, 1.1, -0.054], [-w + 0.118, 1.18, -0.044], ir, { bev: 0.003, solid: null }); st.box(I, [-w + 0.102, 1.17, -0.054], [-w + 0.118, 1.18, -0.004], ir, { bev: 0.003, solid: null });
  st.box(I, [-w + 0.002, 0.86, -0.034], [-w + 0.17, 0.96, 0.005], ir, { bev: 0.004, solid: null }); st.lathe(I, V3(-w + 0.115, 0.915, -0.034), nZ, [[0, 0.011], [0.003, 0.01], [0.0035, 0.0045]], [...col('#6a5836'), 1], { seg: 12, solid: null }); st.box(I, [-w + 0.07, 1.08, 0.042], [-w + 0.12, 1.34, 0.048], ir, { solid: null }); st.lathe(I, V3(-w + 0.095, 1.12, 0.075), Y, [[0, 0.006], [0.08, 0.009], [0.16, 0.006]], ir, { seg: 8, solid: null });
}

function planHouse(st) {
  const hall = buildRoom(st, 'down', 'hall', 'paperHall', [-1.04, 1.04, Z0, Z1, Y0, CEIL0]), par = buildRoom(st, 'down', 'parlour', 'paperParlour', [1.16, X1, Z0, Z1, Y0, CEIL0]); buildRoom(st, 'down', 'kitchen', 'plaster', [X0, -1.16, Z0, Z1, Y0, CEIL0], [0, 0, 0, 0]);
  const land = buildRoom(st, 'up', 'landing', 'paperHall', [-1.04, 1.04, Z0, 0.54, Y1, CEIL1]), back = buildRoom(st, 'up', 'back', 'paperBed', [1.16, X1, Z0, 0.54, Y1, CEIL1]), front = buildRoom(st, 'up', 'front', 'paperBed', [X0, X1, 0.66, Z1, Y1, CEIL1]); buildRoom(st, 'up', 'bath', 'plaster', [X0, -1.16, Z0, 0.54, Y1, CEIL1], [2, 0, 0, 0]);
  st.rect('down|paperHall', V3(-1.04, CEIL0, S.z0), nZ, Y, S.z0 - S.z1, Y1 - CEIL0, { w: (u, v) => [Z1 - S.z0 + u, CEIL0 + v, 9, 9] });
  // the pale ghosts of pictures
  const pic = (k, wl, L) => L.forEach(q => picture(st, k, wl, ...q)); pic('down|paperHall', hall.w, [[2.25, 1.3, 0.42, 0.56], [-0.85, 1.42, 0.3, 0.4], [1.5, 1.42, 0.3, 0.38]]); pic('down|paperHall', hall.e, [[1.7, 1.28, 0.6, 0.46], [-1.3, 1.3, 0.36, 0.48], [-2.2, 1.36, 0.3, 0.38], [-3.3, 1.28, 0.5, 0.62]]);
  pic('down|paperParlour', par.w, [[-1.9, 1.22, 0.75, 0.55], [2.1, 1.28, 0.5, 0.65], [-3.6, 1.32, 0.34, 0.44]]); pic('down|paperParlour', par.b, [[1.75, 1.3, 0.36, 0.46]]); pic('up|paperHall', land.e, [[-2.4, 3.85, 0.34, 0.44], [-3.4, 3.85, 0.34, 0.44]]); pic('up|paperHall', land.w, [[-2.6, 3.95, 0.44, 0.34]]); pic('up|paperBed', back.e, [[-2.4, 3.85, 0.55, 0.42]]); pic('up|paperBed', back.w, [[-2.2, 3.8, 0.4, 0.52]]); pic('up|paperBed', front.w, [[2.3, 3.8, 0.6, 0.45]]); pic('up|paperBed', front.b, [[-2.6, 3.8, 0.4, 0.5], [2.6, 3.8, 0.5, 0.4]]);
  // floors (u runs along the boards) and ceilings
  const F = (k, x0, x1, z0, z1, y, c, holes = [], along = 'z') => (along === 'z' ? st.rect(k, V3(x1, y, z1), nZ, nX, z1 - z0, x1 - x0, { color: c, holes: holes.map(h => [z1 - h[3], z1 - h[2], x1 - h[1], x1 - h[0]]), solid: 'floor' }) : st.rect(k, V3(x0, y, z1), X, nZ, x1 - x0, z1 - z0, { color: c, solid: 'floor' }));
  F('down|boards', -1.1, 1.1, Z0, Z1, Y0, [0, 0, 0, 0]); F('down|boards', 1.1, X1, Z0, Z1, Y0, [0, 1, 0, 0]); F('down|flags', X0, -1.1, Z0, Z1, Y0, [0, 0, 0, 0]);
  F('up|boards', -1.1, 1.1, Z0, 0.6, Y1, [1, 2, 0, 0], [[-1.2, S.x1, S.z1, S.z0]]); F('up|boards', 1.1, X1, Z0, 0.6, Y1, [1, 3, 0, 0]); F('up|boards', X0, -1.1, Z0, 0.6, Y1, [1, 4, 0, 0]); F('up|boards', X0, X1, 0.6, Z1, Y1, [1, 5, 0, 0], [], 'x');
  const Cg = (k, x0, x1, z0, z1, y, holes = []) => st.rect(k, V3(x0, y, z0), X, Z, x1 - x0, z1 - z0, { color: [3, 0, 0, 0], holes: holes.map(h => [h[0] - x0, h[1] - x0, h[2] - z0, h[3] - z0]), solid: 'ceiling', g: 0.3 });
  Cg('ceilD|plaster', -1.1, 1.1, Z0, Z1, CEIL0, [[-1.2, S.x1, S.z1, S.z0]]); Cg('ceilD|plaster', X0, -1.1, Z0, Z1, CEIL0); Cg('ceilD|plaster', 1.1, X1, Z0, Z1, CEIL0); Cg('ceilU|plaster', -1.1, 1.1, Z0, 0.6, CEIL1); Cg('ceilU|plaster', 1.1, X1, Z0, 0.6, CEIL1); Cg('ceilU|plaster', X0, -1.1, Z0, 0.6, CEIL1); Cg('ceilU|plaster', X0, X1, 0.6, Z1, CEIL1);
  const bm = (x0, x1, z, d = 0.17, w = 0.18) => st.box('ceilD|paint', [x0, CEIL0 - d, z - w / 2], [x1, CEIL0 + 0.03, z + w / 2], [...BEAM, 1.3], { bev: 0.016, g: 0.3, solid: 'ceiling', skip: 't' });
  bm(-1.04, 1.04, 2.25, 0.13, 0.16); for (const z of [-3.5, -1.5, 1.25, 2.9]) { bm(X0, -1.16, z); bm(1.16, X1, z); }
  for (const [k, d] of Object.entries(DOORWAYS)) doorway(st, d.y ? 'up' : 'down', d, k === 'kitchen' || k === 'bath' ? 1 : -1); for (const w of WINDOWS) windowSet(st, w.y > 2.5 ? 'up' : 'down', w);
  stairs(st); fireplace(st);
  // front doorway: stone reveal and step, frame, architrave
  const f = FRONT_DOOR, w = f.w / 2, K = 'down|paint', c = [...TRIM, 0.5], q = OUTER; st.rect('down|stone', V3(-w + 0.003, 0, Z1 + q), nZ, Y, q, f.h, { color: [...STONE, 0], solid: 'stone' }); st.rect('down|stone', V3(w - 0.003, 0, Z1), Z, Y, q, f.h, { color: [...STONE, 0], solid: 'stone' }); st.rect('down|stone', V3(-w, f.h - 0.003, Z1), X, Z, f.w, q, { color: [...STONE, 0], solid: 'stone' }); st.box('down|stone', [-w, -0.06, Z1 - 0.01], [w, 0.006, Z1 + q + 0.03], [...col('#66635a'), 0], { bev: 0.012, g: 0.2, solid: 'floor' });
  const zf = Z1 + 0.048; st.box(K, [-w, 0, zf], [-w + 0.03, f.h, zf + 0.05], c); st.box(K, [w - 0.03, 0, zf], [w, f.h, zf + 0.05], c); st.box(K, [-w, f.h - 0.03, zf], [w, f.h, zf + 0.05], c);
  st.sweep(K, V3(-w + 0.004, 0, Z1), V3(-w + 0.004, f.h - 0.004, Z1), nX, nZ, ARCH, c, { mb: 1 }); st.sweep(K, V3(w - 0.004, 0, Z1), V3(w - 0.004, f.h - 0.004, Z1), X, nZ, ARCH, c, { mb: 1 }); st.sweep(K, V3(-w + 0.004, f.h - 0.004, Z1), V3(w - 0.004, f.h - 0.004, Z1), Y, nZ, ARCH, c, { ma: -1, mb: 1 }); st.box('down|stone', [-w - 0.045, 1.17, Z1 - 0.045], [-w - 0.004, 1.25, Z1 - 0.012], [...IRON, 1], { bev: 0.004, solid: null });
  // picture rail in the parlour, a row of empty coat pegs at the back of the hall
  for (const id of ['w', 'b']) { const [o, U, L, , N] = par[id]; st.sweep(K, o.clone().addScaledVector(Y, 2.13).addScaledVector(U, 0), o.clone().addScaledVector(Y, 2.13).addScaledVector(U, L), Y, N, [[0, 0], [0.005, 0.018], [0.02, 0.024], [0.034, 0.014], [0.04, 0]], [...TRIM, 0.4], { solid: null }); }
  st.box(K, [0.1, 1.62, Z0], [0.98, 1.72, Z0 + 0.02], c, { bev: 0.004 }); for (let i = 0; i < 5; i++) st.lathe(K, V3(0.2 + i * 0.17, 1.67, Z0 + 0.02), V3(0, 0.22, 1), [[0, 0.011], [0.05, 0.008], [0.062, 0.016], [0.074, 0.01]], c, { seg: 9, solid: null });
}

function dustPoints(n, box, uniforms, lit) { // slow motes on closed paths; lit(): GLSL giving brightness from the world position p
  const r = rng(4242), p = new Float32Array(n * 3), s = new Float32Array(n * 4); for (let i = 0; i < n; i++) { p.set([lerp(box[0], box[1], r()), lerp(box[2], box[3], r()), lerp(box[4], box[5], r())], i * 3); s.set([r(), r(), r(), r()], i * 4); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aS', new THREE.BufferAttribute(s, 4));
  const m = new THREE.ShaderMaterial({ uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: `attribute vec4 aS; uniform float t, res; uniform vec3 c0; uniform vec4 T, D; varying float vK; float ss(float a, float b, float x){ return smoothstep(a, b, x); }
    void main(){ vec3 p = position; p += vec3(sin(t * (.05 + .07 * aS.x) + aS.y * 40.), sin(t * (.04 + .05 * aS.z) + aS.x * 40.) - .3 * sin(t * .031 + aS.w * 30.), cos(t * (.05 + .06 * aS.w) + aS.z * 40.)) * .16; ${lit}
    vec4 q = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * q; float sz = (.9 + 2.2 * aS.w * aS.w) * .0016 * res / max(-q.z, .25); vK = K * min(1., sz * sz / 2.2) * ss(.25, .7, -q.z) * (.35 + .65 * aS.x); gl_PointSize = clamp(sz, 1.5, 9.); }`,
    fragmentShader: `uniform vec3 color; varying float vK; void main(){ vec2 q = gl_PointCoord - .5; float a = smoothstep(.5, .1, length(q)); gl_FragColor = vec4(color * vK * a, 1.); }` });
  const o = new THREE.Points(g, m); o.frustumCulled = false; o.renderOrder = 5; o.name = 'dust'; return o;
}

// ---------- public ----------
let probe = null; // the last bake, for relight()
export function makeInterior({ envMap } = {}) {
  void envMap; // rooms take no reflections from the studio environment: only from their own windows
  const st = new Store(), uDoor = { value: 0 }, M = makeMaterials(uDoor); planHouse(st); frontDoorParts(st); const bake = makeBake(st); probe = { bake, uDoor, tex: null };
  const group = new THREE.Group(), upstairs = new THREE.Group(), down = new THREE.Group(), up = new THREE.Group(), frontDoor = new THREE.Group(), parts = {}, prepass = [], zOnly = new THREE.MeshBasicMaterial({ colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 }); group.name = 'interior'; upstairs.name = 'upstairs'; down.name = 'ceilingDown'; up.name = 'ceilingUp'; frontDoor.name = 'frontDoor';
  frontDoor.position.set(FRONT_DOOR.hinge, 0, Z1); upstairs.add(up); group.add(upstairs, down, frontDoor); const home = { down: group, up: upstairs, ceilD: down, ceilU: up, door: frontDoor };
  for (const [key, b] of Object.entries(st.b)) {
    const [lv, mk] = key.split('|'), n = b.p.length / 3, B = new Float32Array(n * 4), L = new Float32Array(n * 3), dx = lv === 'door' ? FRONT_DOOR.hinge : 0, dz = lv === 'door' ? Z1 : 0, memo = new Map();
    if (mk !== 'glass') for (let i = 0; i < n; i++) { const px = b.p[i * 3] + dx, py = b.p[i * 3 + 1], pz = b.p[i * 3 + 2] + dz, nx = b.n[i * 3], ny = b.n[i * 3 + 1], nz = b.n[i * 3 + 2], q = mk === 'paint' || mk === 'stone' ? 22 : 200, id = `${Math.round(px * q)},${Math.round(py * q)},${Math.round(pz * q)},${Math.round(nx * 3)},${Math.round(ny * 3)},${Math.round(nz * 3)}`; let e = memo.get(id);
      if (!e) { let sz = pz + nz * 0.03; if (lv === 'door' || Math.abs(pz) > 9) sz = Math.min(sz, Z1 - 0.03); e = bake(px + nx * 0.03, py + ny * 0.03, sz, nx, ny, nz); memo.set(id, e); } B.set([e.sky, lv === 'door' ? 0.17 : e.door, e.ind, 1], i * 4); L.set(e.L, i * 3); }
    else for (let i = 0; i < n; i++) { B.set([0.35, 0, 0.1, 1], i * 4); L.set([0, 0, 0], i * 3); }
    const g = new THREE.BufferGeometry(), at = (k, a, s) => g.setAttribute(k, new THREE.BufferAttribute(a instanceof Float32Array ? a : new Float32Array(a), s)); at('position', b.p, 3); at('normal', b.n, 3); at('aW', b.w, 4); at('aC', b.c, 4); at('aB', B, 4); at('aL', L, 3); g.setIndex(b.i);
    const m = new THREE.Mesh(g, M[mk]); m.name = `${lv}:${mk}`; m.receiveShadow = mk !== 'glass'; m.castShadow = mk !== 'glass' && mk !== 'runner'; if (mk === 'glass') m.renderOrder = 3; home[lv].add(m); parts[m.name] = m;
    if (mk !== 'glass') { const z = new THREE.Mesh(g, zOnly); z.name = 'depthPrepass'; z.renderOrder = -10; home[lv].add(z); prepass.push(z); } // hidden rooms cost nothing: depth first, shading once per pixel
  }
  const solids = Object.entries(st.proxy).map(([k, a]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(a), 3)); g.computeVertexNormals(); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); m.name = `laser:${k}`; if (k === 'door') { m.position.copy(frontDoor.position); } m.updateMatrixWorld(true); m.userData.surface = k; return m; });
  const dustU = { t: { value: 0 }, res: { value: 1080 * (window.SCALE || 1) }, color: { value: new THREE.Color(C.dusk).multiplyScalar(0.5) }, c0: { value: V3() }, T: { value: new THREE.Vector4() }, D: { value: new THREE.Vector4() } };
  const dust = dustPoints(900, [-1.0, 1.0, 0.1, 2.35, -4, 3.6], dustU, 'float K = .1 + .9 * exp(-abs(p.z - .1) * 1.6);'); dust.visible = false; group.add(dust);
  const doorSolid = solids.find(s => s.userData.surface === 'door');
  function setDoor(k) { frontDoor.rotation.y = -clamp(k) * 1.72; uDoor.value = Math.sin(Math.min(1, clamp(k) * 1.1) * PI / 2); frontDoor.updateMatrixWorld(true); if (doorSolid) { doorSolid.rotation.y = frontDoor.rotation.y; doorSolid.updateMatrixWorld(true); } }
  function setDust(t, k = 1, color = null) { dust.visible = k > 0.001; dustU.t.value = t; dustU.color.value.set(color || C.dusk).multiplyScalar(0.5 * k); }
  setDoor(0); return { group, frontDoor, setDoor, ceilings: { down, up }, upstairs, solids, setDust, parts, prepass, materials: M };
}

// Gives props the same baked room light as the walls (patches every MeshStandardMaterial under root once; call after makeInterior).
export function relight(root, gain = 1) {
  if (!probe) throw new Error('relight: call makeInterior first');
  if (!probe.tex) { // light volume: average light and its direction, one texture for the windows, one for the open front door
    const nx = 21, ny = 9, nz = 19, a = new Uint16Array(nx * ny * nz * 4), h = THREE.DataUtils.toHalfFloat, six = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], o = V3(X0, 0, Z0), s = V3(X1 - X0, CEIL1, Z1 - Z0);
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const p = [lerp(X0 + 0.08, X1 - 0.08, i / (nx - 1)), lerp(0.05, CEIL1 - 0.05, j / (ny - 1)), lerp(Z0 + 0.08, Z1 - 0.08, k / (nz - 1))], E = six.map(n => { const e = probe.bake(p[0], p[1], p[2], ...n, true); return e.sky + e.ind; }), m = (E[0] + E[1] + E[2] + E[3] + E[4] + E[5]) / 6; a.set([h(m), h((E[0] - E[1]) / 2), h((E[2] - E[3]) / 2), h((E[4] - E[5]) / 2)], (k * nx * ny + j * nx + i) * 4); }
    const t = new THREE.Data3DTexture(a, nx, ny, nz); t.type = THREE.HalfFloatType; t.format = THREE.RGBAFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping; t.unpackAlignment = 1; t.needsUpdate = true; probe.tex = { t: { value: t }, o: { value: o }, s: { value: s } };
  }
  const { tex, uDoor } = probe;
  root.traverse(q => { for (const m of q.isMesh ? [q.material].flat() : []) { if (!m.isMeshStandardMaterial || m.userData.lfRelit || /^lf-int/.test(m.customProgramCacheKey())) continue; m.userData.lfRelit = true; const old = m.onBeforeCompile, key = m.customProgramCacheKey.bind(m), k0 = key();
    m.onBeforeCompile = (s, r) => { old.call(m, s, r); Object.assign(s.uniforms, { lfV: tex.t, lfO: tex.o, lfS: tex.s, lfD: uDoor, lfG: { value: gain } });
      s.fragmentShader = patchHemi(s.fragmentShader, `lfE( hemisphereLights[ i ].skyColor, hemisphereLights[ i ].groundColor, geometryNormal )`).replace('#include <common>', `#include <common>\nprecision highp sampler3D; uniform sampler3D lfV; uniform vec3 lfO, lfS; uniform float lfD, lfG;
      vec3 lfE(vec3 a, vec3 b, vec3 n){ vec3 wn = normalize((vec4(n, 0.) * viewMatrix).xyz), p = cameraPosition + (vec4(-vViewPosition, 0.) * viewMatrix).xyz + wn * .06; vec4 v = texture(lfV, (p - lfO) / lfS); float e = max(v.x + dot(v.yzw, wn) * .9, v.x * .15); float d = lfD * .3 * (abs(p.x) < 1.1 && p.y < 2.5 ? 1. : 0.) * (.35 + .65 * max(wn.z, 0.)) / (1. + .35 * max(3.8 - p.z, 0.)); return (mix(b, a, .6) * e + a * d) * lfG; }`); };
    m.customProgramCacheKey = () => k0 + '|lfrelit'; m.needsUpdate = true; } });
  return root;
}

const KIND = { // sky: straight from the windows; ind: bounced round the rooms
  dusk: { sky: '#8b99ae', ind: '#7e8085', s: 41, i: 80 }, night: { sky: '#6f8fbd', ind: '#626d7e', s: 7.5, i: 27 }, day: { sky: '#c9d3de', ind: '#aba79f', s: 44, i: 70 },
};
export function makeLights(kind = 'dusk') {
  const k = KIND[kind], group = new THREE.Group(), L = new THREE.HemisphereLight(0xffffff, 0xffffff, 1), a = new THREE.Color(k.sky).multiplyScalar(k.s), b = new THREE.Color(k.ind).multiplyScalar(k.i); group.name = `lights:${kind}`; L.name = 'sky'; group.add(L);
  const update = (t = 0) => { const c = kind === 'night' ? 1 + 0.05 * Math.sin(t * 0.21) + 0.03 * Math.sin(t * 0.077 + 1) : 1 + 0.03 * Math.sin(t * 0.13) + 0.02 * Math.sin(t * 0.057 + 2); L.color.copy(a).multiplyScalar(c); L.groundColor.copy(b).multiplyScalar(c); };
  update(0); return { group, update, light: L };
}

export function makeTorch({ intensity = 95, angle = 0.62 } = {}) {
  const n = 256, d = new Uint8Array(n * n * 4), r = rng(9); const bl = Array.from({ length: 7 }, () => [r() * 1.4 - 0.7, r() * 1.4 - 0.7, 0.1 + r() * 0.2, (r() - 0.5) * 0.14]);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = (x + 0.5) / n * 2 - 1, v = (y + 0.5) / n * 2 - 1, q = Math.hypot(u, v * 1.03), a = Math.atan2(v, u); let e = 0.62 * Math.exp(-Math.pow(q / 0.17, 2)) + 0.22 * Math.exp(-Math.pow(q / 0.34, 2)) + 0.05 * Math.exp(-Math.pow((q - 0.42 - 0.008 * Math.sin(a * 3)) / 0.045, 2)) + 0.075 * (1 - clamp((q - 0.35) / 0.62)) * (1 + 0.12 * Math.sin(a * 5 + 1)); for (const b of bl) e *= 1 + b[3] * Math.exp(-((u - b[0]) ** 2 + (v - b[1]) ** 2) / (b[2] * b[2])); e *= 1 - clamp((q - 0.86) / 0.13); const w = 1 - 0.1 * clamp(q); d.set([e * 255, e * 255 * w, e * 255 * w * w, 255], (y * n + x) * 4); }
  const map = new THREE.DataTexture(d, n, n, THREE.RGBAFormat); map.magFilter = map.minFilter = THREE.LinearFilter; map.needsUpdate = true;
  const group = new THREE.Group(), light = new THREE.SpotLight(C.torch, intensity, 16, angle, 0.35, 1.7), glow = new THREE.PointLight('#d9b58c', 0, 5.5, 1.6); group.name = 'torch'; light.map = map; light.castShadow = true; light.shadow.mapSize.set(1024, 1024); light.shadow.bias = -0.0006; light.shadow.normalBias = 0.012; light.shadow.camera.near = 0.08; light.shadow.camera.far = 16; group.add(light, light.target, glow);
  const bu = { k: { value: 0 }, color: { value: new THREE.Color(C.torch) }, len: { value: 4 } }, cg = new THREE.ConeGeometry(1, 1, 40, 1, true); cg.translate(0, -0.5, 0); cg.rotateX(-PI / 2); // apex at the lens, opening along +z
  const beam = new THREE.Mesh(cg, new THREE.ShaderMaterial({ uniforms: bu, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: 'varying float vL; varying vec3 vN, vE; void main(){ vL = position.z; vec4 q = modelViewMatrix * vec4(position, 1.); vN = normalize(normalMatrix * normal); vE = normalize(-q.xyz); gl_Position = projectionMatrix * q; }', fragmentShader: 'uniform float k, len; uniform vec3 color; varying float vL; varying vec3 vN, vE; void main(){ float f = abs(dot(normalize(vN), normalize(vE))), l = max(vL, 0.); float a = pow(f, 2.2) * smoothstep(.04, .4, l) * pow(max(1. - l, 0.), 1.6) / (1. + l * len * .8); gl_FragColor = vec4(color * a * k, 1.); }' })); beam.frustumCulled = false; beam.renderOrder = 6; beam.name = 'beam'; group.add(beam);
  const du = { t: { value: 0 }, res: { value: 1080 * (window.SCALE || 1) }, color: { value: new THREE.Color(C.torch).multiplyScalar(1.4) }, c0: { value: V3() }, T: { value: new THREE.Vector4() }, D: { value: new THREE.Vector4(0, 0, 1, 1) } };
  const dust = dustPoints(700, [-1.5, 1.5, -1.5, 1.5, -1.5, 1.5], du, 'p = c0 + mod(p - c0 + 1.5, 3.) - 1.5; vec3 w = p - T.xyz; float d = length(w), an = acos(clamp(dot(w / max(d, .01), D.xyz), -1., 1.)); float K = T.w * (exp(-pow(an / .13, 2.)) + .12 * ss(.5, .3, an)) * ss(.2, .7, d) / (1. + d * d * .5);'); group.add(dust);
  const P = V3(), Q = V3(), D = V3(), z = V3(0, 0, 1), v = (o, a) => (Array.isArray(a) ? o.set(...a) : o.copy(a));
  function set(position, target, k = 1, t = 0) { v(P, position); v(Q, target); D.copy(Q).sub(P); const len = Math.max(0.3, D.length()); D.normalize(); light.position.copy(P); light.target.position.copy(P).addScaledVector(D, 2); light.intensity = intensity * k; light.target.updateMatrixWorld();
    glow.position.copy(P).addScaledVector(D, Math.max(0.2, len - 0.55)); glow.intensity = 1.5 * k / (1 + len * 0.12); beam.position.copy(P); beam.quaternion.setFromUnitVectors(z, D); const L = Math.min(len, 6), s = Math.tan(0.16) * L; beam.scale.set(s, s, L); bu.k.value = 0.018 * k; bu.len.value = L;
    du.t.value = t; du.T.value.set(P.x, P.y, P.z, k); du.D.value.set(D.x, D.y, D.z, 1); du.c0.value.copy(P).addScaledVector(D, 1.4); group.visible = k > 0.0005; }
  set([0, 1.4, 3], [0, 1, 0], 1); return { group, set, light, glow, beam };
}
