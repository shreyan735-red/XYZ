// The Eiffel Tower (makeTower) and the close-up iron scene (makeIron).
import { THREE, TL, W, H, PI, TAU, clamp, lerp, prog, eio, esin, eout, eback, rng, NOISE } from './core.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const pxH = () => H * ((typeof window !== 'undefined' && window.SCALE) || 1); // rendered height in pixels, for line widths

// =====================================================================================================================
// Beams: one instanced open box per member. Width never drops below a set number of pixels; fine members fade instead.
// =====================================================================================================================
class Beams {
  constructor() { this.d = []; this.n = 0; }
  // a, b: ends. n: outward direction of the wide side. w: width across, t: thickness along n, px: least width in pixels, ao: 0..1
  add(a, b, n, w, t = w, px = 1, ao = 1) { this.d.push(a.x, a.y, a.z, b.x, b.y, b.z, n.x, n.y, n.z, w, t, px, ao); this.n++; }
  geometry() {
    const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), idx = [...box.index.array], keep = idx.slice(0, 12).concat(idx.slice(24)); // no end caps
    const g = new THREE.InstancedBufferGeometry(); g.setIndex(keep); g.setAttribute('position', box.attributes.position); g.setAttribute('normal', box.attributes.normal); g.instanceCount = this.n;
    const ib = new THREE.InstancedInterleavedBuffer(new Float32Array(this.d), 13), at = (k, s, o) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(ib, s, o));
    at('iA', 3, 0); at('iB', 3, 3); at('iN', 3, 6); at('iW', 4, 9);
    return g;
  }
  get tris() { return this.n * 8; }
}
const BEAM_HEAD = `attribute vec3 iA, iB, iN; attribute vec4 iW;`;

const TIP = 33, BEND = 2.2, GROW = 0.04;
const DEFORM = /* glsl */`
uniform float uGrow, uPx; uniform vec2 uLean; varying vec3 vTw; varying float vAo, vFade;
vec3 bendP(vec3 p){ float k = p.y / ${TIP.toFixed(1)}; return vec3(p.x + uLean.x * k * k, p.y * (1. + uGrow), p.z + uLean.y * k * k); }
vec3 bendN(vec3 p, vec3 n){ vec2 s = uLean * 2. * p.y / ${(TIP * TIP).toFixed(1)}; return normalize(vec3(n.x, (n.y - dot(s, n.xz)) / (1. + uGrow), n.z)); }
`;
function towerMaterial(mat, U, { beams = false, depth = false, key }) {
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    let v = DEFORM + (beams ? BEAM_HEAD : 'attribute vec4 aK; varying vec4 vK;') + '\n' + s.vertexShader;
    const pre = beams ? `
      vec3 bd = normalize(iB - iA), bs = normalize(cross(bd, iN)), bn = cross(bs, bd), bc = mix(iA, iB, position.y);
      vec4 bm = modelViewMatrix * vec4(bendP(bc), 1.); float bw = iW.x, bt = iW.y; vFade = 1.;
      ${depth ? '' : `float pu = projectionMatrix[1][1] * uPx * .5 * length(modelViewMatrix[1].xyz) / max(.01, projectionMatrix[2][3] == 0. ? 1. : -bm.z);
      bw = max(iW.x, iW.z / pu); bt = max(iW.y, iW.z * .8 / pu); vFade = clamp(iW.x / bw, 0., 1.);`}
      vec3 tp = bc + bs * position.x * bw + bn * position.z * bt, tn = bs * normal.x + bn * normal.z; vAo = iW.w;`
      : `vec3 tp = position, tn = normal; vAo = aK.w; vFade = 1.; vK = aK;`;
    if (depth) v = v.replace('#include <begin_vertex>', `${pre}\nvTw = tp; vec3 transformed = bendP(tp);`);
    else v = v.replace('#include <beginnormal_vertex>', `${pre}\nvTw = tp; vec3 objectNormal = bendN(tp, tn);`).replace('#include <begin_vertex>', 'vec3 transformed = bendP(tp);');
    s.vertexShader = v;
    if (depth) return;
    s.fragmentShader = `uniform float uHeat, uSnow; uniform vec2 uDir; varying vec3 vTw; varying float vAo, vFade; ${beams ? '' : 'varying vec4 vK;'}\n` + s.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        ${beams ? '' : 'diffuseColor.rgb = vK.rgb;'}
        float under = 1.; { vec3 dk = vec3(5.05, 11.05, 27.); vec3 q = clamp((dk - vTw.y) / vec3(1.5, .9, .5), 0., 1.); q = mix(vec3(1.), .62 + .38 * q, step(vec3(0.), dk - vTw.y)); under = min(q.x, min(q.y, q.z)); }
        diffuseColor.rgb *= vAo * under * mix(.86, 1.08, smoothstep(0., 26., vTw.y));
        diffuseColor.a *= vFade;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { vec3 wn = inverseTransformDirection(normal, viewMatrix);
          float side = clamp(.5 - .5 * dot(vTw.xz, uDir) / (.25 + length(vTw.xz)) - .35 * dot(wn.xz, uDir), 0., 1.); side *= side;
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.45, .98, .66), uHeat * side);
          totalEmissiveRadiance += uHeat * side * vec3(.34, .10, .012) * (.35 + .65 * vAo);
          float sn = uSnow * (.42 * smoothstep(.3, .62, wn.y) + .58 * smoothstep(.68, .92, wn.y)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86, .91, .98) * (.55 + .45 * vAo), sn * .95);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.62, .68, .76), uSnow * .1); roughnessFactor = mix(roughnessFactor, .9, sn); metalnessFactor *= 1. - sn; }`);
  };
  mat.customProgramCacheKey = () => 'eiffel-' + key; return mat;
}

// ---------- profile: half-width of the outer (h) and inner (g) edges of the four legs ----------
const hh = y => 0.2 + 6.05 * Math.exp(-y / 9.17), gg = y => Math.max(0, 5.05 * Math.exp(-y / 13.4) - 1.3), MERGE = 18.18;

function lattice(solid, fine) {
  const sz = y => lerp(1, 0.46, clamp(y / 27)); // member size falls with height
  function truss(a, b, n, w, { rail = 0.036, zig = 0.02, k = 1.15, ao = 1, px = 0.95 } = {}) { // two rails with zigzag lacing
    const d = b.clone().sub(a), L = d.length(); d.normalize(); const s = d.clone().cross(n).normalize().multiplyScalar(w / 2);
    solid.add(a.clone().add(s), b.clone().add(s), n, rail, rail, px, ao); solid.add(a.clone().sub(s), b.clone().sub(s), n, rail, rail, px, ao);
    const m = Math.max(2, Math.round(L / (w * k))); let p = null;
    for (let i = 0; i <= m; i++) { const q = a.clone().lerp(b, i / m).addScaledVector(s, i % 2 ? 1 : -1); if (p) fine.add(p, q, n, zig, zig * 0.6, 0.8, ao * 0.94); p = q; }
  }
  const lv = (a, b, n, p = 1) => Array.from({ length: n + 1 }, (_, i) => lerp(a, b, 1 - Math.pow(1 - i / n, p)));
  const bays = [lv(0.42, 5.05, 4, 1.18), lv(5.75, 11.05, 4, 1.18), lv(11.62, MERGE, 6, 1.15), lv(MERGE, 27.05, 13, 1.12)];
  for (const sx of [-1, 1]) for (const szn of [-1, 1]) {
    const pt = { A: y => V(sx * hh(y), y, szn * hh(y)), B: y => V(sx * hh(y), y, szn * gg(y)), C: y => V(sx * gg(y), y, szn * hh(y)), D: y => V(sx * gg(y), y, szn * gg(y)) };
    const NX = V(sx, 0, 0), NZ = V(0, 0, szn);
    // corner columns, finely stepped so the curve is smooth
    for (const [k, y1, ao] of [['A', 27.3, 1], ['B', MERGE, 0.94], ['C', MERGE, 0.94], ['D', MERGE, 0.62]]) {
      const n = Math.round((y1 - 0.3) / 0.55); for (let i = 0; i < n; i++) { const a = lerp(0.3, y1, i / n), b = lerp(0.3, y1, (i + 1) / n), w = 0.155 * sz(a); solid.add(pt[k](a), pt[k](b + 0.01), NX, w, w, 1.5, ao); }
    }
    bays.forEach((ys, bi) => {
      for (let i = 0; i < ys.length - 1; i++) {
        const a = ys[i], b = ys[i + 1], S = sz(a), top = bi === 3, w = (bi < 2 ? 0.17 : 0.12) * S, o = { rail: 0.036 * S, zig: 0.021 * S, k: bi < 2 ? 1.05 : 1.5 };
        for (const [p, q, n, ao] of [['A', 'B', NX, 1], ['A', 'C', NZ, 1], ['B', 'D', V(0, 0, -szn), 0.62], ['C', 'D', V(-sx, 0, 0), 0.62]]) {
          if (top && p !== 'A') continue;
          const P = pt[p], Q = pt[q], O = { ...o, ao };
          truss(P(a), Q(b), n, w, O); truss(Q(a), P(b), n, w, O); truss(P(b), Q(b), n, w, O);
          if (ao > 0.9) { // secondary bracing: a cross through each panel plus short knees
            const m = (a + b) / 2, c = P(m).lerp(Q(m), 0.5), f = 0.024 * S;
            fine.add(P(m), Q(m), n, f, f, 0.8, 0.92);
            if (bi < 3) { fine.add(P(a).lerp(Q(a), 0.5), P(b).lerp(Q(b), 0.5), n, f, f, 0.8, 0.92);
              for (const [u, v] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) { const y = lerp(a, b, v), e = P(y).lerp(Q(y), u); fine.add(e, P(m).lerp(Q(m), u < 0.5 ? 0 : 1), n, f * 0.8, f * 0.8, 0.8, 0.9); fine.add(e, P(v < 0.5 ? a : b).lerp(Q(v < 0.5 ? a : b), 0.5), n, f * 0.8, f * 0.8, 0.8, 0.9); } }
            solid.add(c.clone().addScaledVector(V(0, 1, 0), -0.09 * S), c.clone().addScaledVector(V(0, 1, 0), 0.09 * S), n, 0.2 * S, 0.05 * S, 0.9, ao); // gusset
          }
        }
        if (bi < 3) fine.add(pt.A(b), pt.D(b), V(0, 1, 0), 0.03 * S, 0.03 * S, 0.8, 0.6); // plan bracing
      }
    });
  }
  // middle column of each face above the point where the legs meet
  for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (let i = 0; i < 18; i++) { const a = lerp(MERGE, 27.2, i / 18), b = lerp(MERGE, 27.2, (i + 1) / 18), w = 0.1 * sz(a); solid.add(V(nx * hh(a), a, nz * hh(a)), V(nx * hh(b), b, nz * hh(b)), V(nx, 0, nz), w, w, 1.1, 1); }
  // lift rails and the central shaft
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    for (let i = 0; i < 12; i++) { const f = y => V(x * (hh(y) + gg(y)) / 2, y, z * (hh(y) + gg(y)) / 2), a = lerp(0.3, 11.4, i / 12), b = lerp(0.3, 11.4, (i + 1) / 12); for (const o of [-0.16, 0.16]) solid.add(f(a).add(V(o * x, 0, -o * z)), f(b).add(V(o * x, 0, -o * z)), V(x, 0, z), 0.045, 0.06, 0.8, 0.5); }
    solid.add(V(x * 0.16, 11.7, z * 0.16), V(x * 0.14, 27.3, z * 0.14), V(1, 0, 0), 0.03, 0.03, 0.8, 0.5);
  }

  // faces: arches, spandrels, and the girders that carry the platforms
  for (const [ux, uz, nx, nz] of [[1, 0, 0, 1], [-1, 0, 0, -1], [0, 1, -1, 0], [0, -1, 1, 0]]) {
    const n = V(nx, 0, nz), at = (x, y, o = 0) => { const d = hh(y) + o; return V(ux * x + nx * d, y, uz * x + nz * d); };
    // arch: centre (0, 1.1); three rims in front and two behind, tied by posts and crosses
    const cy = 1.1, R = [3.36, 3.5, 3.86], N = 56, ar = (r, k, o) => { const a = lerp(0, PI, k); return at(Math.cos(a) * r, cy + Math.sin(a) * r, o); };
    for (let i = 0; i < N; i++) {
      const a = i / N, b = (i + 1) / N, m = (a + b) / 2;
      solid.add(ar(R[0], a, 0.1), ar(R[0], b, 0.1), n, 0.075, 0.09, 1.2, 1.08); solid.add(ar(R[2], a, 0.1), ar(R[2], b, 0.1), n, 0.075, 0.09, 1.2, 1.08);
      solid.add(ar(R[1], a, 0.1), ar(R[1], b, 0.1), n, 0.03, 0.04, 0.9, 1);
      solid.add(ar(R[0], a, -0.3), ar(R[0], b, -0.3), n, 0.06, 0.06, 1, 0.6); solid.add(ar(R[2], a, -0.3), ar(R[2], b, -0.3), n, 0.05, 0.05, 1, 0.6);
      solid.add(ar(R[1], a, 0.1), ar(R[2], a, 0.1), n, 0.032, 0.032, 0.85, 1);
      fine.add(ar(R[1], a, 0.1), ar(R[2], b, 0.1), n, 0.02, 0.02, 0.8, 1); fine.add(ar(R[2], a, 0.1), ar(R[1], b, 0.1), n, 0.02, 0.02, 0.8, 1);
      fine.add(ar(R[0], a, 0.1), ar(R[1], m, 0.1), n, 0.018, 0.018, 0.8, 1); fine.add(ar(R[1], m, 0.1), ar(R[0], b, 0.1), n, 0.018, 0.018, 0.8, 1);
      fine.add(ar(R[0], a, 0.1), ar(R[0], b, -0.3), n, 0.022, 0.022, 0.8, 0.7); fine.add(ar(R[0], a, -0.3), ar(R[0], a, 0.1), n, 0.022, 0.022, 0.8, 0.7);
    }
    for (const k of [0, 1]) { const sg = k ? -1 : 1, P = (q, o) => at(sg * (gg(0.42) + q), 0.42, o); for (const [i, q, w] of [[0, 0, 0.075], [1, 0.14, 0.03], [2, 0.5, 0.075]]) solid.add(ar(R[i], k, 0.1), P(q, 0.1), n, w, w, i === 1 ? 0.9 : 1.2, 1);
      for (let j = 0; j < 4; j++) { const e = (i, f) => ar(R[i], k, 0.1).lerp(P(i ? 0.5 : 0, 0.1), f); solid.add(e(0, j / 4), e(2, j / 4), n, 0.032, 0.032, 0.85, 1); fine.add(e(0, j / 4), e(2, (j + 1) / 4), n, 0.02, 0.02, 0.8, 1); fine.add(e(2, j / 4), e(0, (j + 1) / 4), n, 0.02, 0.02, 0.8, 1); } }
    // spandrels between arch and girder
    for (let i = -11; i <= 11; i++) { const x = i * 0.235, y0 = cy + Math.sqrt(Math.max(0, R[2] * R[2] - x * x)), y1 = 5.06; if (y1 - y0 < 0.05 || Math.abs(x) > gg(y0) + 0.08) continue;
      solid.add(at(x, y0, 0.06), at(x, y1, 0.06), n, 0.03, 0.03, 0.85, 0.95); const x2 = x - Math.sign(x) * 0.235, y2 = cy + Math.sqrt(R[2] * R[2] - x2 * x2); if (i) { fine.add(at(x, y1, 0.06), at(x2, y2, 0.06), n, 0.02, 0.02, 0.8, 0.95); fine.add(at(x, y0, 0.06), at(x2, y1, 0.06), n, 0.02, 0.02, 0.8, 0.95); } }
    // platform girders: [bottom, top, cells]
    for (const [y0, y1, m, o] of [[5.05, 5.36, 26, 0.08], [11.02, 11.3, 18, 0.07], [5.05, 5.36, 26, -0.5]]) {
      const w = hh(y0) + o, ao = o < 0 ? 0.55 : 1, P = (k, y) => { const x = lerp(-w, w, k); return V(ux * x + nx * w, y, uz * x + nz * w); };
      solid.add(P(0, y0), P(1, y0), n, 0.07, 0.08, 1.2, ao); solid.add(P(0, y1), P(1, y1), n, 0.07, 0.08, 1.2, ao);
      for (let i = 0; i < m; i++) { solid.add(P(i / m, y0), P(i / m, y1), n, 0.03, 0.03, 0.9, ao); fine.add(P(i / m, y0), P((i + 1) / m, y1), n, 0.022, 0.022, 0.8, ao); fine.add(P(i / m, y1), P((i + 1) / m, y0), n, 0.022, 0.022, 0.8, ao); }
    }
    // galleries: [deck y, half-width, post height, posts, mid rail]
    for (const [y, w, h, m] of [[5.78, 3.76, 0.36, 40], [11.68, 2.2, 0.3, 26], [12.06, 1.78, 0.16, 22], [19.62, hh(19.6) + 0.17, 0.13, 12], [28.02, 0.7, 0.3, 14]]) {
      const P = (k, yy) => { const x = lerp(-w, w, k); return V(ux * x + nx * w, yy, uz * x + nz * w); };
      for (let i = 0; i <= m; i++) (i % 2 ? fine : solid).add(P(i / m, y), P(i / m, y + h), n, i % 2 ? 0.016 : 0.026, 0.026, 0.8, 1);
      solid.add(P(0, y + h), P(1, y + h), n, 0.035, 0.045, 0.95, 1); fine.add(P(0, y + 0.12), P(1, y + 0.12), n, 0.024, 0.03, 0.8, 1); fine.add(P(0, y + 0.06), P(1, y + 0.06), n, 0.014, 0.014, 0.8, 1);
      if (h > 0.29) for (let i = 0; i < m; i++) fine.add(P(i / m, y + h * 0.68), P((i + 0.5) / m, y + h), n, 0.016, 0.016, 0.8, 1), fine.add(P((i + 0.5) / m, y + h), P((i + 1) / m, y + h * 0.68), n, 0.016, 0.016, 0.8, 1);
    }
    // brackets that flare out under the platforms
    for (const [y0, y1, w0, w1, m, s] of [[5.3, 5.68, hh(5.3) + 0.1, 3.72, 26, 0.035], [11.28, 11.58, hh(11.3) + 0.08, 2.16, 18, 0.03], [27.02, 27.58, hh(27) + 0.02, 0.84, 8, 0.028]])
      for (let i = 0; i <= m; i++) { const k = i / m * 2 - 1; solid.add(V(ux * k * w0 + nx * w0, y0, uz * k * w0 + nz * w0), V(ux * k * w1 + nx * w1, y1, uz * k * w1 + nz * w1), n, s, s * 1.4, 0.85, 0.85); }
    // summit: arched ribs that carry the lantern
    for (let i = 0; i < 6; i++) { const f = k => { const a = k * PI / 2, r = 0.12 + 0.36 * Math.cos(a), y = 28.36 + 0.92 * Math.sin(a); return V((ux + nx) * r, y, (uz + nz) * r); }; solid.add(f(i / 6), f((i + 1) / 6), V(ux + nx, 0, uz + nz), 0.05, 0.05, 1, 1); }
  }
}

// ---------- solid parts: platforms, cabins, masonry, mast. aK = colour + ambient light ----------
const PAINT = new THREE.Color('#a87f4c');
function solidParts() {
  const parts = [], col = (g, c, ao = 1) => { c = new THREE.Color(c); g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); const n = g.attributes.position.count, a = new Float32Array(n * 4); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b, ao], i * 4); g.setAttribute('aK', new THREE.BufferAttribute(a, 4)); parts.push(g); return g; };
  const box = (x, y, z, w, h, d, c, ao) => col(new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z), c, ao);
  const taper = (x, y0, z, w0, y1, w1, c, ao, sx = 0, sz = 0, d0 = w0, d1 = w1) => { const g = new THREE.BoxGeometry(1, 1, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const u = p.getY(i) > 0; p.setXYZ(i, x + p.getX(i) * (u ? w1 : w0) + (u ? sx : 0), u ? y1 : y0, z + p.getZ(i) * (u ? d1 : d0) + (u ? sz : 0)); } g.computeVertexNormals(); return col(g, c, ao); };
  const cyl = (y0, y1, r0, r1, c, ao, seg = 14) => col(new THREE.CylinderGeometry(r1, r0, y1 - y0, seg).translate(0, (y0 + y1) / 2, 0), c, ao);
  const P = PAINT, light = '#b78c55', dark = '#7a6248', glass = '#2c3a48', stone = '#a89a86', stone2 = '#8d806e';
  const ring = (y, w, inner, t, c, ao) => { const d = w - inner, m = (w + inner) / 2; for (const s of [-1, 1]) { box(0, y, s * m, w * 2, t, d, c, ao); box(s * m, y, 0, d, t, inner * 2, c, ao); } };
  // masonry feet: a plinth and four sloping piers under each leg
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const m = (hh(0) + gg(0)) / 2; box(sx * m, 0, sz * m, 3.35, 0.1, 3.35, stone2, 0.9); box(sx * m, 0.1, sz * m, 3.15, 0.07, 3.15, stone, 1);
    for (const px of [hh(0.3), gg(0.3)]) for (const pz of [hh(0.3), gg(0.3)]) { taper(sx * px, 0.17, sz * pz, 0.78, 0.44, 0.44, stone, 1, -sx * 0.05, -sz * 0.05); box(sx * (px - 0.05), 0.43, sz * (pz - 0.05), 0.5, 0.05, 0.5, stone2, 1.05); }
    box(sx * m, 0.17, sz * m, 1.5, 0.26, 1.5, '#8f7c62', 0.85); // machinery and stairs
  }
  // first platform
  ring(5.68, 3.8, 1.35, 0.1, P, 1); ring(5.4, 3.66, 3.56, 0.27, light, 1); ring(5.36, 3.7, 3.55, 0.045, P, 1.05); ring(6.13, 3.86, 3.3, 0.04, P, 1);
  for (const s of [-1, 1]) for (const ax of [0, 1]) { // pavilions between the legs, sloping glass fronts
    const q = (u, y, v, w, h, d, c, ao) => ax ? box(v * s, y, u, d, h, w, c, ao) : box(u, y, v * s, w, h, d, c, ao);
    q(0, 5.78, 2.72, 3.1, 0.44, 0.8, glass, 1.1); q(0, 6.22, 2.72, 3.3, 0.05, 1.0, '#7d4a35', 1); q(0, 6.27, 2.72, 2.7, 0.07, 0.6, P, 1); for (let i = -6; i <= 6; i++) q(i * 0.25, 5.78, 3.13, 0.035, 0.44, 0.03, light, 1);
  }
  // second platform, two decks
  ring(11.58, 2.24, 0.62, 0.1, P, 1); ring(11.33, 2.1, 2.02, 0.24, light, 1); ring(11.3, 2.13, 2.0, 0.035, P, 1.05); ring(11.98, 1.86, 0.7, 0.07, P, 1);
  box(0, 11.68, 0, 1.5, 0.3, 1.5, glass, 1); for (let i = -4; i <= 4; i++) for (const s of [-1, 1]) { box(i * 0.18, 11.68, s * 0.76, 0.03, 0.3, 0.03, light, 1); box(s * 0.76, 11.68, i * 0.18, 0.03, 0.3, 0.03, light, 1); }
  box(0, 12.05, 0, 0.9, 0.2, 0.9, '#7d5434', 1); taper(0, 12.25, 0, 1.0, 12.36, 0.5, P, 1);
  ring(19.54, hh(19.6) + 0.2, 0.3, 0.07, P, 1); // old lift landing
  // summit
  ring(27.58, 0.9, 0.1, 0.06, P, 1); box(0, 27.64, 0, 1.6, 0.3, 1.6, glass, 1.15); for (let i = -6; i <= 6; i++) for (const s of [-1, 1]) { box(i * 0.133, 27.64, s * 0.81, 0.03, 0.3, 0.03, light, 1); box(s * 0.81, 27.64, i * 0.133, 0.03, 0.3, 0.03, light, 1); }
  box(0, 27.64, 0, 1.66, 0.09, 1.66, P, 1); box(0, 27.93, 0, 1.78, 0.07, 1.78, P, 1.05); box(0, 28, 0, 0.8, 0.34, 0.8, '#86643e', 1); box(0, 28.33, 0, 1.0, 0.045, 1.0, P, 1);
  cyl(28.37, 28.8, 0.2, 0.18, '#86643e', 1, 16); cyl(29.2, 29.27, 0.27, 0.27, P, 1, 18); cyl(29.27, 29.5, 0.17, 0.17, glass, 1.2, 16); cyl(29.5, 29.56, 0.22, 0.22, P, 1, 18);
  col(new THREE.SphereGeometry(0.2, 18, 8, 0, TAU, 0, PI / 2).translate(0, 29.56, 0), P, 1);
  cyl(29.7, 31.0, 0.1, 0.085, '#8f8478', 1); cyl(31.0, 31.06, 0.14, 0.14, P, 1); cyl(31.06, 32.1, 0.062, 0.05, '#a19a90', 1, 12); cyl(32.1, 32.14, 0.09, 0.09, P, 1); cyl(32.14, TIP, 0.03, 0.012, '#8d8d8f', 1, 10);
  for (let j = 0; j < 5; j++) for (let i = 0; i < 4; i++) { const a = i * PI / 2; box(Math.cos(a) * 0.135, 29.86 + j * 0.23, Math.sin(a) * 0.135, i % 2 ? 0.1 : 0.035, 0.18, i % 2 ? 0.035 : 0.1, '#c9c4ba', 1); }
  for (let j = 0; j < 4; j++) for (let i = 0; i < 2; i++) { const a = i * PI; box(Math.cos(a) * 0.085, 31.16 + j * 0.23, 0, 0.025, 0.17, 0.07, '#c9c4ba', 1); }
  for (const s of [-1, 1]) { box(s * 0.36, 28.37, s * -0.3, 0.02, 0.8, 0.02, '#c9c4ba', 1); box(s * 0.3, 28.37, s * 0.36, 0.02, 0.6, 0.02, '#c9c4ba', 1); }
  return mergeGeometries(parts);
}

export function makeTower({ envMap } = {}) {
  const group = new THREE.Group(), top = V(0, TIP, 0), solid = new Beams(), fine = new Beams(); lattice(solid, fine);
  const U = { uGrow: { value: 0 }, uLean: { value: new THREE.Vector2() }, uDir: { value: new THREE.Vector2(1, 0) }, uHeat: { value: 0 }, uSnow: { value: 0 }, uPx: { value: pxH() } };
  const std = { color: PAINT, roughness: 0.42, metalness: 0.32, envMap, envMapIntensity: 0.55 };
  const add = (g, key, beams, o = {}) => {
    const m = new THREE.Mesh(g, towerMaterial(new THREE.MeshStandardMaterial({ ...std, ...o }), U, { beams, key })); m.frustumCulled = false; group.add(m);
    if (!o.transparent) { m.castShadow = true; m.customDepthMaterial = towerMaterial(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), U, { beams, depth: true, key: key + '-depth' }); }
    return m;
  };
  const parts = solidParts(); add(parts, 'parts', false, { metalness: 0.15, roughness: 0.5 }); add(solid.geometry(), 'beam', true);
  add(fine.geometry(), 'fine', true, { transparent: true, depthWrite: false }).renderOrder = 1;
  group.userData.triangles = solid.tris + fine.tris + parts.attributes.position.count / 3;
  function update(t, { grow = 0, lean = 0, dir = 0, heat = 0, snow = 0 } = {}) {
    const c = Math.cos(dir), s = Math.sin(dir);
    U.uGrow.value = GROW * grow; U.uLean.value.set(c * BEND * lean, s * BEND * lean); U.uDir.value.set(c, s); U.uHeat.value = heat; U.uSnow.value = snow;
    top.set(c * BEND * lean, TIP * (1 + GROW * grow), s * BEND * lean);
  }
  update(0); return { group, top, update };
}

// =====================================================================================================================
// makeIron: a glide up through riveted ironwork, then one girder in the sun that lengthens as it warms. 1 unit = 1 m.
// =====================================================================================================================
const SUN_VIS = V(0.36, 0.115, -1).normalize(), KEY = V(0.62, 0.66, 0.5).normalize(); // the Sun in the sky, and the light on the iron
const f3 = v => `vec3(${v.x.toFixed(4)}, ${v.y.toFixed(4)}, ${v.z.toFixed(4)})`;
const SKY = /* glsl */`
vec3 skyAt(vec3 d){ float e = d.y, s = max(0., dot(d, ${f3(SUN_VIS)}));
  vec3 c = mix(vec3(.60, .50, .38), vec3(.20, .34, .50), smoothstep(-.02, .10, e)); c = mix(c, vec3(.055, .135, .29), smoothstep(.05, .30, e)); c = mix(c, vec3(.018, .05, .15), smoothstep(.28, .8, e));
  return c + vec3(1., .62, .28) * (pow(s, 14.) * .32 + pow(s, 90.) * .55); }
float scrim(float y){ return mix(1., .5, smoothstep(.69, .77, y) * (1. - .35 * smoothstep(.9, 1., y))); }
`;
// merged boxes with rounded edges: the face vertices are inset and share smooth edge strips
class Forge {
  constructor() { this.p = []; this.n = []; this.k = []; this.i = []; this.rv = []; }
  box(c, ex, ey, ez, w, h, d, tone = 1, r = 0.012) { // centre, unit axes, full sizes
    r = Math.min(r, w * 0.3, h * 0.3, d * 0.3); const H3 = [w / 2, h / 2, d / 2], ax = [ex, ey, ez], b = this.p.length / 3;
    const id = (f, s) => b + f * 8 + ((s[0] > 0 ? 1 : 0) | (s[1] > 0 ? 2 : 0) | (s[2] > 0 ? 4 : 0));
    for (let f = 0; f < 3; f++) for (let m = 0; m < 8; m++) { const s = [m & 1 ? 1 : -1, m & 2 ? 1 : -1, m & 4 ? 1 : -1]; let x = c.x, y = c.y, z = c.z;
      for (let a = 0; a < 3; a++) { const q = s[a] * (H3[a] - (a === f ? 0 : r)); x += ax[a].x * q; y += ax[a].y * q; z += ax[a].z * q; }
      this.p.push(x, y, z); this.n.push(ax[f].x * s[f], ax[f].y * s[f], ax[f].z * s[f]); this.k.push(tone); }
    const tri = (a, b2, c2, out) => { const P = this.p, A = a * 3, B = b2 * 3, C = c2 * 3, ux = P[B] - P[A], uy = P[B + 1] - P[A + 1], uz = P[B + 2] - P[A + 2], vx = P[C] - P[A], vy = P[C + 1] - P[A + 1], vz = P[C + 2] - P[A + 2];
      const q = (uy * vz - uz * vy) * out.x + (uz * vx - ux * vz) * out.y + (ux * vy - uy * vx) * out.z; if (q >= 0) this.i.push(a, b2, c2); else this.i.push(a, c2, b2); };
    const quad = (a, b2, c2, d2, o) => { tri(a, b2, c2, o); tri(a, c2, d2, o); };
    for (let f = 0; f < 3; f++) { const u = (f + 1) % 3, v = (f + 2) % 3; for (const s of [-1, 1]) {
      const S = (a, e) => { const q = [0, 0, 0]; q[f] = s; q[u] = a; q[v] = e; return q; }, o = ax[f].clone().multiplyScalar(s);
      quad(id(f, S(-1, -1)), id(f, S(1, -1)), id(f, S(1, 1)), id(f, S(-1, 1)), o);
      for (const e of [-1, 1]) { const a0 = S(e, -1), a1 = S(e, 1); quad(id(f, a0), id(f, a1), id(u, a1), id(u, a0), o.clone().addScaledVector(ax[u], e)); } } }
  }
  between(a, b, n, w, d, tone, r) { const y = b.clone().sub(a), L = y.length(); y.normalize(); const x = y.clone().cross(n).normalize(), z = x.clone().cross(y); this.box(a.clone().add(b).multiplyScalar(0.5), x, y, z, w, L, d, tone, r); }
  rivet(p, n, s = 1) { this.rv.push([p.clone(), n.clone(), s]); }
  mesh(mat, rmat, R = 0.034, seg = 7, rings = 2) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('aT', new THREE.Float32BufferAttribute(this.k, 1)); g.setIndex(this.i);
    const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; m.frustumCulled = false;
    const dome = new THREE.SphereGeometry(R, seg, rings, 0, TAU, 0, PI * 0.47).scale(1, 0.72, 1), im = new THREE.InstancedMesh(dome, rmat, this.rv.length), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), up = V(0, 1, 0);
    this.rv.forEach(([p, n, s], i) => im.setMatrixAt(i, M.compose(p, Q.setFromUnitVectors(up, n), V(s, s, s)))); im.receiveShadow = true; im.frustumCulled = false;
    const G = new THREE.Group(); G.add(m, im); G.userData.tris = this.i.length / 3 + this.rv.length * dome.index.count / 3; return G;
  }
  // built-up member: two rails joined by crossed lacing bars on both faces, riveted
  girder(a, b, n, w = 0.5, d = 0.26, { rail = 0.12, lace = 0.07, tone = 1, step = 0.2, face = 1, both = false, side = 0 } = {}) {
    const y = b.clone().sub(a), L = y.length(); y.normalize(); const x = y.clone().cross(n).normalize(), z = x.clone().cross(y), at = (u, v, q) => a.clone().addScaledVector(y, v).addScaledVector(x, u).addScaledVector(z, q);
    for (const s of [-1, 1]) { const u = s * (w - rail) / 2; this.box(at(s * (w / 2 - 0.012), L / 2, 0), x, y, z, 0.024, L, d, tone, 0.006); for (const q of [-1, 1]) this.box(at(u, L / 2, q * (d / 2 - 0.012)), x, y, z, rail, L, 0.024, tone, 0.007);
      for (let v = step / 2; v < L; v += step) { this.rivet(at(u + s * rail * 0.2, v, face * d / 2), z.clone().multiplyScalar(face), 0.72); if (side) for (const q of [-1, 1]) this.rivet(at(s * w / 2, v, q * d * 0.3), x.clone().multiplyScalar(s), 0.8); }
      if (side) for (const q of [-1, 1]) this.box(at(s * (w / 2 + 0.004), L / 2, q * d * 0.3), x, y, z, 0.02, L, d * 0.34, 1.05, 0.006); }
    const m = Math.max(2, Math.round(L / (w * 0.95))), iw = (w - rail) / 2;
    for (const q of both ? [-1, 1] : [face]) for (let i = 0; i < m; i++) for (const s of [-1, 1]) { const zz = q * (d / 2 + (s > 0 ? 0.004 : 0.018)); this.between(at(-s * iw, L * i / m, zz), at(s * iw, L * (i + 1) / m, zz), z.clone().multiplyScalar(q), lace, 0.014, tone * 0.98, 0.004);
      if (q === face && s > 0) { this.rivet(at(0, L * (i + 0.5) / m, q * (d / 2 + 0.024)), z.clone().multiplyScalar(q), 0.8); } }
  }
  // riveted box column: core, corner angles on every face, splice plates
  column(a, b, n, w = 0.85, { step = 0.17, splice = 3.5, faces = [[0, 1], [1, 0], [-1, 0]] } = {}) {
    const y = b.clone().sub(a), L = y.length(); y.normalize(); const x = y.clone().cross(n).normalize(), z = x.clone().cross(y); this.between(a, b, n, w, w, 0.92, 0.02);
    for (const [fx, fz] of faces) { const N = x.clone().multiplyScalar(fx).addScaledVector(z, fz), T = N.clone().cross(y), at = (u, v, q) => a.clone().addScaledVector(y, v).addScaledVector(T, u).addScaledVector(N, w / 2 + q);
      for (const s of [-1, 1]) { this.box(at(s * (w / 2 - 0.09), L / 2, 0.012), T, y, N, 0.2, L, 0.026, 1.04, 0.008); for (let v = step / 2; v < L; v += step) { this.rivet(at(s * (w / 2 - 0.05), v, 0.025), N, 0.9); this.rivet(at(s * (w / 2 - 0.13), v + step / 2, 0.025), N, 0.9); } }
      for (let v = splice / 2; v < L; v += splice) { this.box(at(0, v, 0.03), T, y, N, w * 0.96, 0.9, 0.04, 1.08, 0.01); for (let i = 0; i < 5; i++) for (let j = 0; j < 6; j++) this.rivet(at((i - 2) * w * 0.2, v + (j - 2.5) * 0.15, 0.05), N, 1.05); }
    }
  }
  gusset(c, x, y, z, w, h, nx = 5, ny = 5, tone = 1.08) { this.box(c, x, y, z, w, h, 0.035, tone, 0.01); for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) if (i % (nx - 1) === 0 || j % (ny - 1) === 0 || (i + j) % 2 === 0) this.rivet(c.clone().addScaledVector(x, (i / (nx - 1) - 0.5) * w * 0.84).addScaledVector(y, (j / (ny - 1) - 0.5) * h * 0.84).addScaledVector(z, 0.018), z, 1.05); }
}

const HERO = { y: 23.4, z: -4.5, L: 2.3, h: 1.18, grow: 0.118 }, X_ = V(1, 0, 0), Y_ = V(0, 1, 0), Z_ = V(0, 0, 1);

export function makeIron({ envMap } = {}) {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(62, W / H, 0.25, 7000); scene.add(camera);
  const U = { uT: { value: 0 }, uPx: { value: pxH() }, uHot: { value: 0 }, uLens: { value: new THREE.Vector4() } };
  const TANF = Math.tan(31 * PI / 180);

  // ---------- light ----------
  const sun = new THREE.DirectionalLight('#ffe3b8', 3.9); sun.position.copy(KEY).multiplyScalar(40).add(V(0, 11, -2)); sun.target.position.set(0, 11, -2); scene.add(sun, sun.target);
  sun.castShadow = true; sun.shadow.mapSize.set(1152, 2304); Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 16, bottom: -16, near: 10, far: 75 }); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02; sun.shadow.radius = 2.2;
  const back = new THREE.DirectionalLight('#ffb670', 1.5); back.position.copy(SUN_VIS).multiplyScalar(40).add(V(0, 12, 0)); scene.add(back, new THREE.HemisphereLight('#a9c8f0', '#6e5a44', 0.85));

  // ---------- painted iron ----------
  const iron = (key, { tone = true, hot = false } = {}) => {
    const m = new THREE.MeshStandardMaterial({ color: '#a87d48', roughness: 0.44, metalness: 0.28, envMap, envMapIntensity: 0.5 });
    m.onBeforeCompile = s => { Object.assign(s.uniforms, U);
      s.vertexShader = `varying vec3 vWp; ${tone ? 'attribute float aT; varying float vT;' : ''}\n` + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        { vec4 q = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          q = instanceMatrix * q;
        #endif
        vWp = (modelMatrix * q).xyz; } ${tone ? 'vT = aT;' : ''}`);
      s.fragmentShader = `varying vec3 vWp; ${tone ? 'varying float vT;' : ''} uniform float uPx, uHot;\n${NOISE}${SKY}` + s.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>
          float pn = vnoise(vWp * vec3(7., 3.1, 7.)); diffuseColor.rgb *= ${tone ? 'vT' : '1.06'} * mix(.80, 1.10, pn); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.72, .60, .50), smoothstep(.64, .86, vnoise(vWp * vec3(6., 1.6, 6.) + 9.)) * .55);`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + (pn - .5) * .26, .22, .9);')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          ${hot ? `{ float hy = clamp((vWp.y - ${(HERO.y - 0.6).toFixed(2)}) / 1.2, 0., 1.); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.5, .92, .55), uHot * .8); totalEmissiveRadiance += uHot * vec3(.62, .17, .025) * mix(.42, 1., hy) * (.8 + .3 * pn); }` : ''}`)
        .replace('#include <opaque_fragment>', `#include <opaque_fragment>
          { vec3 wd = vWp - cameraPosition; float dl = length(wd); gl_FragColor.rgb = mix(gl_FragColor.rgb, skyAt(wd / dl), 1. - exp(-dl / 95.)) * scrim(gl_FragCoord.y / uPx); }`);
    };
    m.customProgramCacheKey = () => 'eiffel-iron-' + key; return m;
  };
  const mA = iron('a'), mR = iron('r', { tone: false }), hA = iron('ha', { hot: true }), hR = iron('hr', { tone: false, hot: true });

  // ---------- the shaft: four columns, crossed girders on three sides, plan bracing at every level ----------
  const F = new Forge(), cx = 2.75, zb = -7, zf = 3, P = 7, lv = [0, 7, 14, 21];
  for (const s of [-1, 1]) { F.column(V(s * cx, -4, zb), V(s * cx, 21.4, zb), Z_, 0.85); F.between(V(s * cx, -8, zf), V(s * cx, 21.4, zf), Z_, 0.7, 0.7); }
  lv.forEach((y, li) => {
    F.column(V(-cx, y, zb), V(cx, y, zb), Z_, 0.52, { splice: 99, step: 0.2, faces: [[0, 1], [1, 0], [-1, 0]] }); // back tie
    for (const s of [-1, 1]) { F.girder(V(s * cx, y, zf), V(s * cx, y, zb), V(-s, 0, 0), 0.5, 0.3, { step: 0.4 }); F.gusset(V(s * (cx - 0.62), y, zb + 0.47), X_, Y_, Z_, 0.95, 1.25, 5, 6); F.gusset(V(s * (cx - 0.44), y, zb + 1.1), Z_, Y_, V(-s, 0, 0), 0.9, 1.1, 4, 5); }
    if (li < 3) { // plan bracing: the camera rises through its front triangle
      F.girder(V(-cx, y + 0.05, zf), V(cx, y + 0.05, zb), Y_, 0.36, 0.2, { rail: 0.09, lace: 0.055, step: 0.22, face: -1, both: true, side: 1 }); F.girder(V(cx, y - 0.2, zf), V(-cx, y - 0.2, zb), Y_, 0.36, 0.2, { rail: 0.09, lace: 0.055, step: 0.22, face: -1, both: true, side: 1 }); F.box(V(0, y - 0.32, (zf + zb) / 2), X_, Y_, Z_, 0.9, 0.035, 0.9, 1.05);
      const a = y, b = y + P, m = y + P / 2;
      F.girder(V(-cx, a, zb), V(cx, b, zb), Z_, 0.52, 0.28); F.girder(V(cx, a, zb - 0.32), V(-cx, b, zb - 0.32), Z_, 0.52, 0.28); // big X
      F.gusset(V(0, m, zb + 0.2), X_.clone().add(Y_).normalize(), Y_.clone().sub(X_).normalize(), Z_, 1.05, 1.05, 6, 6);
      F.girder(V(-cx, m, zb - 0.1), V(-0.5, m, zb - 0.1), Z_, 0.26, 0.16, { rail: 0.07, lace: 0.045 }); F.girder(V(0.5, m, zb - 0.1), V(cx, m, zb - 0.1), Z_, 0.26, 0.16, { rail: 0.07, lace: 0.045 });
      for (const s of [-1, 1]) { const n = V(-s, 0, 0); F.girder(V(s * cx, a, zf), V(s * cx, b, zb), n, 0.46, 0.24, { step: 0.3 }); F.girder(V(s * (cx + 0.3), a, zb), V(s * (cx + 0.3), b, zf), n, 0.46, 0.24, { step: 0.3 }); F.gusset(V(s * (cx - 0.15), m, (zf + zb) / 2), Z_, Y_, n, 1, 1, 5, 5); }
    }
  });
  // the seat for the hero girder: a cross beam and two pedestals
  F.column(V(-cx, 21, HERO.z), V(cx, 21, HERO.z), Z_, 0.5, { splice: 99, step: 0.2 });
  for (const s of [-1, 1]) { const x = s * 1.62; F.column(V(x, 21.2, HERO.z), V(x, 22.5, HERO.z), Z_, 0.36, { splice: 99, step: 0.16 }); F.box(V(x, 22.52, HERO.z), X_, Y_, Z_, 0.62, 0.07, 0.62, 1.1); F.box(V(x, 21.32, HERO.z), X_, Y_, Z_, 0.6, 0.07, 0.6, 1.1); }
  const shaft = F.mesh(mA, mR); scene.add(shaft);
  const roller = new THREE.CylinderGeometry(0.1, 0.1, 0.62, 28).rotateX(PI / 2), rMat = new THREE.MeshStandardMaterial({ color: '#8b929c', roughness: 0.25, metalness: 0.9, envMap, envMapIntensity: 1 });
  const rollers = [-1, 1].map(s => { const m = new THREE.Mesh(roller, rMat); m.position.set(s * 1.62, 22.655, HERO.z); m.castShadow = true; scene.add(m); return m; });

  // ---------- hero girder: riveted chords, crossed bars, end posts, two planes deep ----------
  const G = new Forge(), L = HERO.L, hh2 = HERO.h / 2, dz = 0.24;
  for (const s of [-1, 1]) {
    G.box(V(0, s * (hh2 - 0.03), 0), X_, Y_, Z_, L * 2, 0.045, 0.72, 1.08, 0.01); G.box(V(0, s * (hh2 - 0.075), 0), X_, Y_, Z_, L * 2 - 0.16, 0.05, 0.62, 1, 0.01);
    for (const q of [-1, 1]) { G.box(V(0, s * (hh2 - 0.2), q * dz), X_, Y_, Z_, L * 2, 0.24, 0.035, 1, 0.01); G.box(V(0, s * (hh2 - 0.115), q * (dz + 0.05)), X_, Y_, Z_, L * 2, 0.03, 0.12, 1.05, 0.008); }
    for (let x = -L + 0.07; x < L; x += 0.135) { G.rivet(V(x, s * (hh2 - 0.17), dz + 0.018), Z_, 0.95); G.rivet(V(x + 0.067, s * (hh2 - 0.27), dz + 0.018), Z_, 0.95); if (s > 0) for (const q of [0.3, -0.3, 0.1]) G.rivet(V(x, hh2 - 0.008, q), Y_, 0.95); }
    G.box(V(s * (L - 0.1), 0, 0), X_, Y_, Z_, 0.2, HERO.h - 0.1, 0.5, 1.04, 0.012); for (let j = 0; j < 7; j++) for (const u of [-0.05, 0.05]) G.rivet(V(s * (L - 0.1) + u, (j - 3) * 0.085, 0.25), Z_, 0.9);
  }
  const bays = 5, bw = (2 * L - 0.4) / bays, iy = hh2 - 0.24;
  for (const q of [1, -1]) for (let i = 0; i < bays; i++) { const x0 = -L + 0.2 + i * bw, x1 = x0 + bw, z = q * (dz + 0.012);
    G.between(V(x0, -iy, z), V(x1, iy, z), Z_, 0.13, 0.03, 1.02, 0.008); G.between(V(x1, -iy, z - 0.034), V(x0, iy, z - 0.034), Z_, 0.13, 0.03, 0.98, 0.008);
    if (i) { G.box(V(x0, 0, z - 0.02), X_, Y_, Z_, 0.12, HERO.h - 0.3, 0.05, 1, 0.01); if (q > 0) for (const s of [-1, 1]) { G.gusset(V(x0, s * (iy - 0.03), z + 0.02), X_, Y_, Z_, 0.42, 0.26, 4, 3); } }
    if (q > 0) { G.box(V((x0 + x1) / 2, 0, z + 0.02), X_, Y_, Z_, 0.24, 0.24, 0.025, 1.08, 0.008); for (const a of [-1, 1]) for (const b of [-1, 1]) G.rivet(V((x0 + x1) / 2 + a * 0.065, b * 0.065, z + 0.034), Z_, 0.9); } }
  const hero = G.mesh(hA, hR, 0.034, 12, 4); hero.position.set(0, HERO.y, HERO.z); scene.add(hero);

  // ---------- markers at the original ends, and arrows that show the gain ----------
  const lit = (c, k, o = {}) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), toneMapped: false, transparent: true, depthWrite: false, ...o });
  const mkMat = lit('#8CCBFF', 1.9), arMat = lit('#FF8A2E', 2.0), marks = [], arrows = [], zM = HERO.z + 0.42;
  for (const s of [-1, 1]) {
    const g = new THREE.Group(); g.position.set(s * L * 0.982, HERO.y, zM); scene.add(g); marks.push(g);
    g.add(new THREE.Mesh(new THREE.BoxGeometry(0.022, 2.1, 0.012), mkMat)); for (const e of [-1, 1]) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.022, 0.012), mkMat); m.position.y = e * 1.05; g.add(m); }
    const a = new THREE.Group(), sh = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.05).translate(0.5, 0, 0), arMat), tr = new THREE.Shape(); tr.moveTo(0, 0.1); tr.lineTo(0.14, 0); tr.lineTo(0, -0.1); const hd = new THREE.Mesh(new THREE.ShapeGeometry(tr), arMat);
    a.add(sh, hd); a.position.set(s * L * 0.982, HERO.y + 0.82, zM); if (s < 0) a.rotation.z = PI; a.userData = { sh, hd }; scene.add(a); arrows.push(a);
  }

  // ---------- heat: warm ripples of air above the girder ----------
  const air = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 2.6, 1, 1), new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform float uT, uHot; varying vec2 u; ${NOISE}
      void main(){ float x = (u.x - .5) * 6.2, y = u.y * 2.6; float w = (vnoise(vec3(x * 1.3, y * 1.1 - uT * 1.5, 3.)) - .5) * .55 * (.3 + y); float s = vnoise(vec3((x + w) * 3.4, y * .55 - uT * 1.5, 1.)); s = smoothstep(.45, .95, s);
      float e = smoothstep(0., .12, u.y) * pow(1. - u.y, 1.5) * smoothstep(3., 2.1, abs(x)); gl_FragColor = vec4(vec3(1., .62, .32) * s * e * uHot * .34, 1.); }` }));
  air.position.set(0, HERO.y + hh2 + 1.25, HERO.z - 0.1); air.renderOrder = 3; scene.add(air);

  // ---------- sky, Sun and Paris in the haze ----------
  const sky = new THREE.Mesh(new THREE.SphereGeometry(6000, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: U, vertexShader: 'varying vec3 d; void main(){ d = position; vec4 p = modelViewMatrix * vec4(position, 0.); gl_Position = projectionMatrix * vec4(p.xyz, 1.); }',
    fragmentShader: `uniform float uPx, uT, uHot; varying vec3 d; ${NOISE}${SKY}
      void main(){ vec3 n = normalize(d); vec2 sc = gl_FragCoord.xy / uPx; float ab = uHot * smoothstep(.555, .60, sc.y) * smoothstep(.74, .62, sc.y); n.xy += ab * .013 * (vec2(vnoise(vec3(sc * 34. - vec2(0., uT * 2.6), 1.)), vnoise(vec3(sc * 34. - vec2(0., uT * 2.6), 7.))) - .5); n = normalize(n);
        vec3 c = skyAt(n); float e = max(n.y, .006); vec2 q = n.xz / (e + .10); float cl = fbm(vec3(q * vec2(.55, 1.1) + vec2(uT * .012, 0.), 2.)); cl = smoothstep(.47, .78, cl) * smoothstep(.0, .06, n.y) * (1. - smoothstep(.2, .5, n.y) * .6);
        float s = max(0., dot(n, ${f3(SUN_VIS)})); c = mix(c, vec3(.62, .55, .50) + vec3(1., .6, .3) * pow(s, 10.) * .8, cl * .62);
        c += vec3(1., .82, .55) * (smoothstep(.99966, .99984, s) * 26. + pow(s, 900.) * 2.2); gl_FragColor = vec4(c * scrim(sc.y), 1.); }` }));
  sky.renderOrder = 5; sky.frustumCulled = false; scene.add(sky);
  const GY = -118, hazeFS = `vec3 wd = wp - cameraPosition; float dl = length(wd); c = mix(c, skyAt(vec3(wd.x, max(wd.y, 0.), wd.z) / dl), 1. - exp(-dl / 520.)); gl_FragColor = vec4(c * scrim(gl_FragCoord.y / uPx), 1.);`;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(9000, 6200).rotateX(-PI / 2).translate(0, GY, -2900), new THREE.ShaderMaterial({ uniforms: U, vertexShader: 'varying vec3 wp; void main(){ wp = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.); }',
    fragmentShader: `uniform float uPx, uT; varying vec3 wp; ${NOISE}${SKY}
      void main(){ vec2 p = wp.xz; float bank = p.y + 300. + 60. * sin(p.x * .0042 + .6); float w = 1. - smoothstep(56., 60., abs(bank)); float g = vnoise(vec3(p * .02, 1.)), t = vnoise(vec3(p * .11, 4.));
        vec3 park = mix(vec3(.045, .10, .03), vec3(.10, .17, .05), t), street = vec3(.36, .33, .28) * (.8 + .3 * g); float pk = max(0., smoothstep(.62, .68, g)); pk = max(pk, smoothstep(75., 85., bank)); vec3 c = mix(street, park, pk);
        { float p1 = abs(mod(p.x * .8 + p.y * .6, 74.) - 37.), p2 = abs(mod(p.x * .6 - p.y * .8, 96.) - 48.); c = mix(c, vec3(.44, .38, .29), (1. - smoothstep(3., 4., min(p1, p2))) * smoothstep(80., 90., bank)); } c = mix(c, vec3(.42, .38, .32), (1. - smoothstep(66., 69., abs(bank)))); float rp = vnoise(vec3(p.x * .16, p.y * .5 + uT * 1.2, uT * .6)); vec3 wc = vec3(.10, .17, .19) + vec3(1., .74, .42) * smoothstep(.66, .9, rp) * .9; c = mix(c, wc, w); c *= 1.15; ${hazeFS} }` }));
  ground.renderOrder = 4; scene.add(ground);
  { // Haussmann blocks: limestone walls, slate mansards
    const wall = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), roof = new THREE.CylinderGeometry(0.5, 0.707, 1, 4, 1).rotateY(PI / 4).translate(0, 0.5, 0).toNonIndexed(); roof.computeVertexNormals(); const w2 = wall.toNonIndexed();
    const pk = (g, k) => { g.setAttribute('aR', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(k), 1)); g.deleteAttribute('uv'); return g; }; pk(roof, 1).scale(1, 0.32, 1).translate(0, 1, 0); const bg = mergeGeometries([pk(w2, 0), roof]);
    const r = rng(1889), list = []; for (let i = -44; i <= 44; i++) for (let j = 0; j < 58; j++) { const x = i * 34 + (j % 3) * 9 + (r() - 0.5) * 8, z = -384 - j * 38 + (r() - 0.5) * 8; const bank = z + 300 + 60 * Math.sin(x * 0.0042 + 0.6); if (bank > -80 || Math.abs(x) > 180 + -z * 0.62 || r() < 0.07) continue; list.push([x, z, 23 + r() * 10, 14 + r() * 10, 16 + r() * 8, (r() - 0.5) * 0.3 + Math.sin(x * 0.004) * 0.4, r()]); }
    const m = new THREE.InstancedMesh(bg, new THREE.ShaderMaterial({ uniforms: U, vertexShader: `attribute float aR; varying vec3 wp, nn; varying float vR, vS; void main(){ vec4 q = instanceMatrix * vec4(position, 1.); wp = q.xyz; nn = normalize(mat3(instanceMatrix) * (normal / vec3(dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz), dot(instanceMatrix[1].xyz, instanceMatrix[1].xyz), dot(instanceMatrix[2].xyz, instanceMatrix[2].xyz)))); vR = aR; vS = fract(instanceMatrix[3].x * .137); gl_Position = projectionMatrix * viewMatrix * q; }`,
      fragmentShader: `uniform float uPx; varying vec3 wp, nn; varying float vR, vS; ${SKY}
        void main(){ vec3 a = mix(vec3(.62, .52, .38) * (.85 + .3 * vS), vec3(.17, .20, .26) * (.8 + .5 * vS), step(.5, vR)); if (vR < .5) { float f = fract((wp.y - ${GY.toFixed(1)}) / 3.4); float hx = fract((wp.x + wp.z * .8) / 3.1); a *= 1. - .5 * smoothstep(.2, .35, f) * smoothstep(.85, .7, f) * smoothstep(.2, .35, hx) * smoothstep(.85, .7, hx); }
          vec3 c = a * (vec3(1.5, 1.15, .78) * max(0., dot(nn, normalize(vec3(.75, .45, .25)))) + vec3(.36, .46, .62) * (.6 + .4 * nn.y)); ${hazeFS} }` }), list.length);
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(); list.forEach(([x, z, w, h, d, a], i) => m.setMatrixAt(i, M.compose(V(x, GY, z), Q.setFromAxisAngle(Y_, a), V(w, h, d)))); m.renderOrder = 2; m.frustumCulled = false; scene.add(m);
    // trees along the banks and in the gardens
    const tr = []; while (tr.length < 1900) { const x = (r() - 0.5) * 760, z = -95 - r() * 330, bank = z + 300 + 60 * Math.sin(x * 0.0042 + 0.6), path = Math.abs(((x * 0.8 + z * 0.6) % 74 + 74) % 74 - 37) < 6 || Math.abs(((x * 0.6 - z * 0.8) % 96 + 96) % 96 - 48) < 6; if (bank < 72 && bank > -74 || bank <= -74 && bank < -88 || bank > 92 && path || bank > 92 && r() < 0.35 && Math.sin(x * 0.03) * Math.sin(z * 0.04) > 0.1) continue; tr.push([x, z, 2.6 + r() * 2.5]); }
    const tm = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), new THREE.ShaderMaterial({ uniforms: U, vertexShader: `varying vec3 wp, nn; varying float vS; void main(){ vec4 q = instanceMatrix * vec4(position, 1.); wp = q.xyz; nn = normal; vS = fract(instanceMatrix[3].x * 1.37); gl_Position = projectionMatrix * viewMatrix * q; }`,
      fragmentShader: `uniform float uPx; varying vec3 wp, nn; varying float vS; ${NOISE}${SKY}
        void main(){ float n = vnoise(wp * .9); vec3 a = mix(vec3(.05, .10, .025), vec3(.13, .17, .04), vS * .6 + n * .4) * (.55 + .8 * n); vec3 c = a * (vec3(2.4, 1.9, 1.1) * max(0., dot(nn, normalize(vec3(.6, .6, .1)))) + vec3(.4, .5, .55) * (.6 + .5 * nn.y)); ${hazeFS} }` }), tr.length);
    tr.forEach(([x, z, q], i) => tm.setMatrixAt(i, M.compose(V(x, GY + q * 0.95, z), Q.identity(), V(q, q * 1.15, q)))); tm.renderOrder = 3; tm.frustumCulled = false; scene.add(tm);
  }
  // veil of glare round the Sun, painted over the iron
  const glare = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ uniforms: { k: { value: 1 } }, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, vertexShader: 'varying vec2 u; void main(){ u = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform float k; varying vec2 u; void main(){ float r = length(u), a = atan(u.y, u.x); float f = exp(-r * 5.5) * .55 + exp(-r * 22.) * .9; float st = pow(.5 + .5 * cos(a * 6. + .5), 26.) + .55 * pow(.5 + .5 * cos(a * 7. + 2.1), 40.); f += st * exp(-r * 6.5) * .42; f *= smoothstep(1., .55, r); gl_FragColor = vec4(vec3(1., .70, .38) * f * k, 1.); }` }));
  glare.renderOrder = 8; glare.scale.setScalar(6.2); glare.frustumCulled = false; scene.add(glare);

  // ---------- lens: iron atoms ----------
  const D = 5, PXU = H / 2 / (TANF * D), px = v => v / PXU, lens = new THREE.Group(), RL = px(210); camera.add(lens); lens.position.set(0, px(10), -D);
  const clip = (mat, key, glow) => { mat.onBeforeCompile = s => { Object.assign(s.uniforms, U); s.fragmentShader = `uniform vec4 uLens; uniform float uHot;\n` + s.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      { vec2 q = -vViewPosition.xy * (uLens.z / vViewPosition.z) - uLens.xy; if (length(q) > uLens.w) discard; }`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${glow}`); }; mat.customProgramCacheKey = () => 'eiffel-lens-' + key; return mat; };
  const N1 = 7, atoms = [], sp = new THREE.SphereGeometry(1, 26, 18); for (const l of [0, 1]) for (let i = 0; i < N1 + l; i++) for (let j = 0; j < N1 + l; j++) atoms.push({ l, x: i - (N1 - 1) / 2 - l / 2, y: j - (N1 - 1) / 2 - l / 2, s: atoms.length });
  const aMat = l => clip(new THREE.MeshPhysicalMaterial({ color: l ? '#46566e' : '#93a3b8', roughness: 0.3, metalness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.2, envMap, envMapIntensity: l ? 0.3 : 0.75 }), 'a' + l, `diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${l ? '.30, .12, .05' : '.80, .22, .05'}), uHot * .85); totalEmissiveRadiance += uHot * vec3(.85, .17, .01) * ${l ? '.22' : '.62'} * (.35 + .65 * normal.z);`);
  const layers = [0, 1].map(l => { const m = new THREE.InstancedMesh(sp, aMat(l), atoms.filter(a => a.l === l).length); m.frustumCulled = false; lens.add(m); return m; });
  const bonds = []; for (let i = 0; i < N1; i++) for (let j = 0; j < N1; j++) { if (i < N1 - 1) bonds.push([i * N1 + j, (i + 1) * N1 + j]); if (j < N1 - 1) bonds.push([i * N1 + j, i * N1 + j + 1]); }
  const bondM = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 10, 1, true), clip(new THREE.MeshStandardMaterial({ color: '#6f86a8', roughness: 0.4, metalness: 0.4, envMap, envMapIntensity: 0.6 }), 'b', 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.8, .4, .16), uHot * .8); totalEmissiveRadiance += uHot * vec3(.5, .16, .03) * .5;'), bonds.length); bondM.frustumCulled = false; lens.add(bondM);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(RL * 1.25, 72), new THREE.ShaderMaterial({ uniforms: { ...U, R: { value: RL } }, vertexShader: 'varying vec2 q; varying vec3 vp; void main(){ vec4 m = modelViewMatrix * vec4(position, 1.); vp = m.xyz; gl_Position = projectionMatrix * m; }', fragmentShader: `uniform float uHot; uniform vec4 uLens; varying vec3 vp; void main(){ vec2 q = vp.xy * (uLens.z / -vp.z) - uLens.xy; float r = length(q) / uLens.w; if (r > 1.) discard; vec3 c = mix(vec3(.022, .045, .095), vec3(.13, .034, .012), uHot); gl_FragColor = vec4(c * mix(1.5, .35, r * r), 1.); }` }));
  disc.position.z = -px(95); lens.add(disc);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(RL + px(6), px(11), 20, 96), new THREE.MeshStandardMaterial({ color: '#d9b06a', roughness: 0.24, metalness: 0.9, envMap, envMapIntensity: 1.25 })); rim.position.z = px(4); lens.add(rim);
  const halo = new THREE.Mesh(new THREE.RingGeometry(RL * 0.99, RL * 1.35, 80), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { R: { value: RL } }, vertexShader: 'varying vec2 p; void main(){ p = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'uniform float R; varying vec2 p; void main(){ float k = (length(p - vec2(R * .02, -R * .04)) / R - 1.) / .3; gl_FragColor = vec4(.02, .015, .02, .55 * pow(clamp(1. - k, 0., 1.), 2.)); }' })); halo.position.z = -px(6); lens.add(halo);
  const gloss = new THREE.Mesh(new THREE.CircleGeometry(RL, 64), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { R: { value: RL } }, vertexShader: 'varying vec2 p; void main(){ p = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'uniform float R; varying vec2 p; void main(){ vec2 q = p / R; float r = length(q); float a = smoothstep(.80, .97, r) * (1. - smoothstep(.985, 1., r)) * .12; a += smoothstep(.93, .80, length(q)) * smoothstep(.80, .92, length(q - vec2(.16, -.2))) * .10 * step(0., q.y - q.x); gl_FragColor = vec4(vec3(.8, .9, 1.) * a, 1.); }' })); gloss.position.z = px(40); gloss.renderOrder = 9; lens.add(gloss);

  // ---------- motion ----------
  const heat = t => esin(prog(t, ...TL.heat)), Mx = new THREE.Matrix4(), Qx = new THREE.Quaternion(), Sx = V(1, 1, 1), look = new THREE.Euler(0, 0, 0, 'YXZ'), tmp = V(0, 0, 0);
  const cy1 = HERO.y + 1.32, pitch1 = -Math.atan(1.32 / 9.35) - 0.0055;
  function update(t) {
    const h = heat(t), k = prog(t, 2.5, 6.35), rise = lerp(k, 1 - Math.pow(1 - k, 1.9), 0.72), e = eio(prog(t, 4.6, 6.4)), drift = prog(t, 6.2, 8.8);
    camera.position.set(lerp(-0.62 + 1.05 * esin(prog(t, 2.8, 5.6)), 0, e), lerp(5.9, cy1, rise), lerp(1.5, HERO.z + 9.35 + 0.31, e) - 0.16 * drift * drift);
    look.set(lerp(lerp(-0.34, -0.11, esin(prog(t, 2.8, 4.5))), pitch1, e), lerp(lerp(-0.16, -0.24, prog(t, 2.8, 5.4)), 0, e), lerp(lerp(0.085, -0.05, esin(prog(t, 2.8, 5.4))), 0, e)); camera.quaternion.setFromEuler(look); camera.updateMatrixWorld(true);
    U.uT.value = t; U.uHot.value = h;
    const sx = 1 + HERO.grow * h; hero.scale.x = sx; rollers.forEach((m, i) => { m.rotation.z = -(i ? 1 : -1) * 1.62 * HERO.grow * h / 0.1 / 2; });
    const mk = eio(prog(t, 5.75, 6.15)); marks.forEach(g => { g.visible = mk > 0; g.scale.y = Math.max(mk, 0.001); }); mkMat.opacity = mk;
    const gain = L * HERO.grow * h; arMat.opacity = prog(h, 0.02, 0.2); arrows.forEach(a => { a.visible = h > 0.02; a.userData.sh.scale.x = Math.max(0.001, gain); a.userData.hd.position.x = gain; a.userData.hd.scale.setScalar(0.4 + 0.6 * prog(h, 0, 0.5)); });
    air.visible = h > 0;
    glare.position.copy(camera.position).addScaledVector(SUN_VIS, 6); glare.quaternion.copy(camera.quaternion); glare.material.uniforms.k.value = 0.62 * (1 - 0.6 * e);
    // lens
    const open = prog(t, 6.1, 6.5), s = open <= 0 ? 0.001 : Math.max(0.001, eback(open)); lens.visible = open > 0; lens.scale.setScalar(s); U.uLens.value.set(0, px(10), D, RL * s);
    if (!lens.visible) return;
    const step = px(lerp(76, 93, h)), amp = px(lerp(0.9, 8.5, h)), pos = [], cnt = [0, 0];
    for (const a of atoms) {
      const q = a.s * 2.399, w = (i, f) => Math.sin(t * TAU * f + q * (1.7 + i * 1.31) + i * 2.1), jx = 0.6 * w(0, 3.1) + 0.4 * w(1, 5.3), jy = 0.6 * w(2, 2.7) + 0.4 * w(3, 4.9), jz = 0.6 * w(4, 3.4);
      tmp.set(a.x * step + jx * amp, a.y * step + jy * amp, (a.l ? -step * 0.55 : 0) + jz * amp); if (!a.l) pos.push(tmp.clone());
      layers[a.l].setMatrixAt(cnt[a.l]++, Mx.compose(tmp, Qx.identity(), Sx.setScalar(px(a.l ? 21 : 25))));
    }
    layers.forEach(m => { m.instanceMatrix.needsUpdate = true; });
    bonds.forEach(([a, b], i) => { const A = pos[a], B = pos[b]; tmp.copy(B).sub(A); const l = tmp.length(); Qx.setFromUnitVectors(Y_, tmp.multiplyScalar(1 / l)); bondM.setMatrixAt(i, Mx.compose(A.clone().add(B).multiplyScalar(0.5), Qx, Sx.set(px(4.2), l, px(4.2)))); }); bondM.instanceMatrix.needsUpdate = true;
  }
  scene.userData.triangles = shaft.userData.tris + hero.userData.tris; update(3);
  return { scene, camera, update };
}
