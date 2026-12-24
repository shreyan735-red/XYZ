// Hero fruit: 1) banana + strawberry on a pedestal, 2) banana slice, grapes, tomato, melon, 3) strawberry cut open.
// World scale: 1 unit = 100 px on the z = 0 plane. Three separate scenes; `scene`/`camera` return the one for the last update(t).
import { THREE, W, H, PI, TAU, clamp, lerp, prog, eio, esin, eout, rng, cue, NOISE, TL } from './core.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const lin = h => { const c = new THREE.Color(h); return `vec3(${c.r.toFixed(4)},${c.g.toFixed(4)},${c.b.toFixed(4)})`; };
const smooth = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
const gauss = x => Math.exp(-x * x);
const euler = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));

// ---------- materials ----------
// aP = 4 free per-vertex values; glsl edits `c` (albedo) and `ro` (roughness factor); studio softboxes and rim light are analytic.
function makeMat(sc, name, o = {}) {
  const M = o.coat ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;
  const m = new M({ color: new THREE.Color().setScalar(o.tint ?? 1), roughness: o.rough ?? 0.4, metalness: 0, envMap: sc.envMap, envMapIntensity: o.env ?? 0.45, map: o.map || null, side: o.side ?? THREE.FrontSide });
  if (o.coat) { m.clearcoat = o.coat; m.clearcoatRoughness = o.coatRough ?? 0.12; }
  if (o.relief) { m.bumpMap = o.relief; m.bumpScale = o.bump ?? 2; m.roughnessMap = o.relief; }
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, sc.u, o.uniforms || {});
    s.vertexShader = 'attribute vec4 aP; varying vec4 vP; varying vec3 vO;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = aP; vO = position;');
    s.fragmentShader = `varying vec4 vP; varying vec3 vO; uniform vec3 uRimC, uRimD, uBox; uniform float uGlow;\n${NOISE}
      float bx(vec2 q, vec2 c, vec2 h, float s){ vec2 d = abs(q - c) - h; return smoothstep(s, -s, max(d.x, d.y)); }\n` + s.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>\nfloat ro = 1.; { vec3 c = diffuseColor.rgb; ${o.glsl || ''} diffuseColor.rgb = c; }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor * ro, .04, 1.);')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { vec3 V = normalize(vViewPosition), R = reflect(-V, normal); vec2 q = R.xy / (1. + max(R.z, -.7)); float nv = clamp(dot(normal, V), 0., 1.), fr = pow(1. - nv, 3.);
        float g = bx(q, vec2(-.4, .44), vec2(.13, .19), ${(o.soft ?? 0.05).toFixed(3)}) + .55 * bx(q, vec2(.6, .1), vec2(.045, .36), ${((o.soft ?? 0.05) * 1.2).toFixed(3)});
        totalEmissiveRadiance += uBox * g * ${(o.gloss ?? 0.5).toFixed(3)};
        totalEmissiveRadiance += uRimC * fr * smoothstep(-.25, .75, dot(normal, uRimD)) * ${(o.rim ?? 0.7).toFixed(3)};
        totalEmissiveRadiance += diffuseColor.rgb * (${(o.sss ?? 0.06).toFixed(3)} + fr * ${(o.sssRim ?? 0.25).toFixed(3)}); ${o.emis || ''} }`);
  };
  m.customProgramCacheKey = () => 'fruit-' + name + (o.relief ? 'r' : '');
  return m;
}
function canvasTex(w, h, unit, draw, srgb = true) { // y up, origin in the middle, 1 unit = `unit` px
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.translate(w / 2, h / 2); g.scale(unit, -unit); g.lineCap = 'round'; draw(g);
  const t = new THREE.CanvasTexture(c); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 4; return t;
}
function geo(pos, nor, uv, aP, idx) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aP', new THREE.Float32BufferAttribute(aP, 4)); g.setIndex(idx); return g;
}
// smooth grid surface from f(i / nu, j / nv) -> Vector3; normals by finite difference. wrapU closes the seam.
function gridGeo(nu, nv, f, ap, flip = false) {
  const pos = [], nor = [], uv = [], aP = [], idx = [], e = 1e-3;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const u = i / nu, v = j / nv, p = f(u, v), v1 = Math.min(v, 1 - e * 1.5), v2 = Math.max(v1, e * 1.5);
    const du = f(u + e, v2).sub(f(u - e, v2)), dv = f(u, v2 + e).sub(f(u, v2 - e)), n = du.cross(dv).normalize(); if (flip) n.negate();
    pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); uv.push(u, v); aP.push(...(ap ? ap(u, v) : [u, v, 0, 0]));
    if (i < nu && j < nv) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; if (flip) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c); }
  }
  return geo(pos, nor, uv, aP, idx);
}
const mesh = (g, m, cast = true, recv = true) => { const o = new THREE.Mesh(g, m); o.castShadow = cast; o.receiveShadow = recv; return o; };

// ---------- banana ----------
const BLEN = 8, BN = 500, SL0 = 0.468, SL1 = 0.548;
const spine = (() => {
  const P = [], A = []; let a = 0, x = 0, y = 0; const kap = u => 1.75 * smooth(0.03, 0.32, u) * (1 - 0.45 * smooth(0.72, 1, u));
  for (let i = 0; i <= BN; i++) { P.push([x, y]); A.push(a); a += kap(i / BN) / BN; x += Math.cos(a) * BLEN / BN; y += Math.sin(a) * BLEN / BN; }
  const r = -Math.atan2(y, x), c = Math.cos(r), s = Math.sin(r), Q = P.map(([X, Y]) => [X * c - Y * s, X * s + Y * c]);
  const mx = Q[BN][0] / 2, my = Math.min(...Q.map(q => q[1])) / 2;
  return { P: Q.map(q => [q[0] - mx, q[1] - my]), A: A.map(v => v + r) };
})();
function spineAt(u) { const f = clamp(u) * BN, i = Math.min(BN - 1, f | 0), k = f - i, a = lerp(spine.A[i], spine.A[i + 1], k); return { p: V3(lerp(spine.P[i][0], spine.P[i + 1][0], k), lerp(spine.P[i][1], spine.P[i + 1][1], k), 0), t: V3(Math.cos(a), Math.sin(a), 0), n: V3(Math.sin(a), -Math.cos(a), 0) }; }
const BPROF = [[0, .25], [.03, .225], [.09, .215], [.14, .27], [.2, .44], [.28, .65], [.38, .785], [.5, .83], [.62, .81], [.74, .735], [.84, .58], [.905, .4], [.945, .265], [.97, .2], [.985, .185], [1, .16]];
function curve(P, x) {
  let i = 0; while (i < P.length - 2 && x > P[i + 1][0]) i++;
  const [x0, y0] = P[i], [x1, y1] = P[i + 1], h = x1 - x0, k = clamp((x - x0) / h), a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 2)];
  const m0 = (y1 - a[1]) / (x1 - a[0]), m1 = (b[1] - y0) / (b[0] - x0), k2 = k * k, k3 = k2 * k;
  return (2 * k3 - 3 * k2 + 1) * y0 + (k3 - 2 * k2 + k) * h * m0 + (-2 * k3 + 3 * k2) * y1 + (k3 - k2) * h * m1;
}
const bLobe = f => 0.026 * Math.cos(5 * f) + 0.003 * Math.cos(10 * f);
const bRho = (u, f) => 1 + bLobe(f) * (0.55 + 0.45 * smooth(0.1, 0.3, u)) * (1 - 0.6 * smooth(0.88, 0.97, u));
function bananaPt(u, f, k = 1) { const s = spineAt(u), r = curve(BPROF, u) * 1.12 * bRho(u, f) * k; return s.p.add(s.n.multiplyScalar(r * Math.cos(f))).add(V3(0, 0, r * Math.sin(f))); }
function bananaSkin(u0, u1, nu = 160) {
  const g = [gridGeo(80, Math.max(4, Math.round(nu * (u1 - u0))), (a, b) => bananaPt(lerp(u0, u1, b), a * TAU), (a, b) => [lerp(u0, u1, b), a, Math.cos(5 * a * TAU), 0])];
  if (u0 === 0) g.push(bananaCap(0, -1)); if (u1 === 1) g.push(bananaCap(1, 1));
  return g.length > 1 ? mergeGeometries(g) : g[0];
}
function bananaCap(u, dir) { // flat end: stem / tip stubs and cut faces (uv: planar)
  const s = spineAt(u), n = s.t.clone().multiplyScalar(dir), pos = [s.p.x, s.p.y, 0], nor = [n.x, n.y, 0], uv = [.5, .5], aP = [u, 0, 0, 1], idx = [], N = 80;
  for (let i = 0; i <= N; i++) { const f = i / N * TAU, p = bananaPt(u, f), r = bRho(u, f) / 1.07 / 2; pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, 0); uv.push(.5 + r * Math.cos(f), .5 + r * Math.sin(f)); aP.push(u, i / N, 0, 1); if (i < N) dir > 0 ? idx.push(0, i + 1, i + 2) : idx.push(0, i + 2, i + 1); }
  return geo(pos, nor, uv, aP, idx);
}
const BANANA_GLSL = `float u = vP.x, n = fbm(vO * 1.5), fib = vnoise(vec3(vP.y * 130., u * 7., 3.)), fl = vnoise(vO * vec3(11.) + 4.);
  c = mix(${lin('#FFC808')}, ${lin('#F79B00')}, smoothstep(.3, .8, n) * .7); c *= .93 + .1 * fib;
  c = mix(c, ${lin('#B9871A')}, smoothstep(.86, 1., vP.z) * .3 * smoothstep(.15, .3, u));
  c = mix(c, ${lin('#9DB52A')}, (1. - smoothstep(.1, .3, u + (n - .5) * .12)) * .85); c = mix(c, ${lin('#B7B62A')}, smoothstep(.84, .95, u) * .45);
  c = mix(c, ${lin('#6B3E12')}, smoothstep(.86, .92, fl) * .3 * smoothstep(.25, .4, u));
  float tip = smoothstep(.945, .968, u + (n - .5) * .03); c = mix(c, ${lin('#2A170C')}, tip); float st = 1. - smoothstep(.004, .03, u + (n - .5) * .02); c = mix(c, ${lin('#5A3C1C')}, st);
  if (vP.w > .5) c = mix(${lin('#7A5A30')}, ${lin('#1C100A')}, step(.5, u)); c *= 1.45; ro = 1. + (n - .5) * .3 + max(tip, st) * .8;`;
const bananaPath = (g, k) => { g.beginPath(); for (let i = 0; i <= 120; i++) { const f = i / 120 * TAU, r = (1 + bLobe(f)) * k; g.lineTo(r * Math.cos(f), r * Math.sin(f)); } g.closePath(); };
function bananaFace() {
  const R = rng(7), un = 1024 / 2 / 1.07, seeds = [], dirs = [PI / 2, PI / 2 + TAU / 3, PI / 2 + TAU * 2 / 3];
  for (const d of dirs) for (let i = 0; i < 6; i++) for (const s of [-1, 1]) { const r = .13 + i * .058 + R() * .02, o = s * (.022 + .02 * Math.sin(i / 5 * PI)) + (R() - .5) * .008; seeds.push([r * Math.cos(d) - o * Math.sin(d), r * Math.sin(d) + o * Math.cos(d), d, .0105 + R() * .006]); }
  const petal = (g, d, a, b, w) => { g.save(); g.rotate(d); g.beginPath(); g.moveTo(a, 0); g.bezierCurveTo(lerp(a, b, .3), w, lerp(a, b, .75), w * 1.15, b, 0); g.bezierCurveTo(lerp(a, b, .75), -w * 1.15, lerp(a, b, .3), -w, a, 0); g.restore(); };
  const fib = []; for (let i = 0; i < 420; i++) fib.push([R() * TAU, .3 + R() * .4, R()]);
  const map = canvasTex(1024, 1024, un, g => {
    g.fillStyle = '#E3A911'; g.fillRect(-2, -2, 4, 4); bananaPath(g, .975); g.fillStyle = '#F3CF5C'; g.fill(); bananaPath(g, .955); g.fillStyle = '#F6E6AE'; g.fill(); bananaPath(g, .9); g.fillStyle = '#D8B873'; g.fill();
    bananaPath(g, .886); const gr = g.createRadialGradient(0, 0, 0, 0, 0, .9); gr.addColorStop(0, '#EFCB86'); gr.addColorStop(.5, '#F5D9A0'); gr.addColorStop(.8, '#F9E3B4'); gr.addColorStop(1, '#F2D498'); g.fillStyle = gr; g.fill();
    for (const [a, r, k] of fib) { g.strokeStyle = k > .5 ? 'rgba(255,250,232,.34)' : 'rgba(205,168,98,.16)'; g.lineWidth = .004 + k * .005; g.beginPath(); g.moveTo(r * Math.cos(a), r * Math.sin(a)); g.lineTo(.86 * Math.cos(a), .86 * Math.sin(a)); g.stroke(); }
    g.filter = 'blur(9px)'; g.strokeStyle = 'rgba(204,160,84,.42)'; g.lineWidth = .035; g.beginPath(); for (let i = 0; i <= 120; i++) { const f = i / 120 * TAU, r = .57 + .055 * Math.cos(3 * (f - PI / 2)); g.lineTo(r * Math.cos(f), r * Math.sin(f)); } g.stroke();
    g.fillStyle = 'rgba(200,146,66,.6)'; for (const d of dirs) { petal(g, d, .02, .52, .16); g.fill(); }
    g.filter = 'blur(3px)'; g.strokeStyle = 'rgba(255,240,205,.7)'; g.lineWidth = .02; for (const d of dirs) { petal(g, d, .02, .52, .16); g.stroke(); g.beginPath(); g.moveTo(0, 0); g.lineTo(.5 * Math.cos(d + PI / 3), .5 * Math.sin(d + PI / 3)); g.stroke(); }
    g.strokeStyle = 'rgba(176,124,58,.5)'; g.lineWidth = .009; for (const d of dirs) { g.beginPath(); g.moveTo(0, 0); g.lineTo(.47 * Math.cos(d), .47 * Math.sin(d)); g.stroke(); }
    g.filter = 'none'; for (const [x, y, d, r] of seeds) { g.fillStyle = 'rgba(150,96,40,.35)'; g.beginPath(); g.ellipse(x, y, r * 2, r * 1.5, d, 0, TAU); g.fill(); g.fillStyle = '#3A2110'; g.beginPath(); g.ellipse(x, y, r * 1.6, r * 1.05, d, 0, TAU); g.fill(); }
  });
  const relief = canvasTex(512, 512, un / 2, g => {
    g.fillStyle = 'rgb(150,110,0)'; g.fillRect(-2, -2, 4, 4); bananaPath(g, .9); g.fillStyle = 'rgb(105,150,0)'; g.fill(); bananaPath(g, .88); g.fillStyle = 'rgb(165,120,0)'; g.fill();
    for (const [a, r, k] of fib) { g.strokeStyle = k > .5 ? 'rgba(200,140,0,.35)' : 'rgba(120,100,0,.35)'; g.lineWidth = .008; g.beginPath(); g.moveTo(r * Math.cos(a), r * Math.sin(a)); g.lineTo(.86 * Math.cos(a), .86 * Math.sin(a)); g.stroke(); }
    g.filter = 'blur(4px)'; g.fillStyle = 'rgba(130,120,0,.8)'; for (const d of dirs) { petal(g, d, .02, .52, .15); g.fill(); }
    g.filter = 'none'; g.fillStyle = 'rgb(130,160,0)'; for (const [x, y, d, r] of seeds) { g.beginPath(); g.ellipse(x, y, r * 1.6, r, d, 0, TAU); g.fill(); }
  }, false);
  return { map, relief };
}

// ---------- strawberry (unit shape: y from -1.11 to 0.85) ----------
function berryPt(a, th, out = V3()) {
  const c = Math.cos(a), r = Math.sin(a) * (.85 + .25 * c) * (1 + .022 * Math.sin(2 * th + .8) + .014 * Math.sin(3 * th + 2) * Math.sin(a)), y = .98 * c - .13 * c * c - .1 * gauss(r / .2) * (c > 0 ? 1 : 0);
  return out.set(r * Math.cos(th), y, r * Math.sin(th));
}
function berryFrame(a, th) { const e = 1e-3, p = berryPt(a, th), da = berryPt(a + e, th).sub(berryPt(a - e, th)).normalize(), dt = berryPt(a, th + e).sub(berryPt(a, th - e)).normalize(), n = dt.clone().cross(da).normalize(); if (n.dot(p) < 0) n.negate(); return { p, n, da, dt }; }
const ACH = (() => { // equal-area spiral of seed-like fruits
  const N = 240, T = 800, S = [0], out = []; for (let i = 1; i <= T; i++) { const a = (i - .5) / T * PI, p = berryPt(a, .3), q = berryPt(a + PI / T, .3); S.push(S[i - 1] + Math.hypot(p.x, p.z) * p.distanceTo(q)); }
  const R = rng(5); let j = 0;
  for (let i = 0; i < N; i++) { const want = (.045 + .95 * (i + .5) / N) * S[T]; while (S[j + 1] < want) j++; const a = (j + (want - S[j]) / (S[j + 1] - S[j])) / T * PI + (R() - .5) * .025, th = (i * 2.399963 + (R() - .5) * .1) % TAU; out.push({ a, th, ...berryFrame(a, th) }); }
  return out;
})();
function berryBody(nu = 360, nv = 220) {
  const P = [], D = [], row = nu + 1, cell = new Map(), key = (x, y, z) => `${Math.floor(x / .13)},${Math.floor(y / .13)},${Math.floor(z / .13)}`;
  ACH.forEach(s => { for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) { const k = key(s.p.x + x * .13, s.p.y + y * .13, s.p.z + z * .13); if (!cell.has(k)) cell.set(k, []); cell.get(k).push(s); } });
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const a = j / nv * PI, th = (i % nu) / nu * TAU, p = berryPt(a, th); let h = 0, dm = 0;
    for (const s of cell.get(key(p.x, p.y, p.z)) || []) { const d = p.distanceTo(s.p); if (d > .14) continue; h += -.036 * gauss(d / .036) + .007 * gauss((d - .078) / .03); dm = Math.max(dm, gauss(d / .042)); }
    if (h) p.addScaledVector(berryFrame(clamp(a, .01, PI - .01), th).n, h); P.push(p); D.push(dm);
  }
  const pos = [], nor = [], uv = [], aP = [], full = [], fr = [], bk = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const p = P[j * row + i], l = P[j * row + (i + nu - 1) % nu], r = P[j * row + (i + 1) % nu], u = P[Math.max(0, j - 1) * row + i], d = P[Math.min(nv, j + 1) * row + i], n = r.clone().sub(l).cross(d.clone().sub(u)).normalize();
    if (j === 0) n.set(0, 1, 0); else if (j === nv) n.set(0, -1, 0); else if (n.dot(berryFrame(j / nv * PI, i / nu * TAU).n) < 0) n.negate();
    pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); uv.push(i / nu, j / nv); aP.push(j / nv, i / nu, D[j * row + i], 0);
    if (i < nu && j < nv) { const a = j * row + i, q = [a, a + 1, a + row, a + 1, a + row + 1, a + row]; full.push(...q); (i < nu / 2 ? fr : bk).push(...q); }
  }
  const G = geo(pos, nor, uv, aP, full), sub = ix => { const g = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'uv', 'aP']) g.setAttribute(k, G.attributes[k]); g.setIndex(ix); return g; };
  // long section in the plane z = 0, stitched to the dimpled outline
  const sp = [], sn = [], su = [], sa = [], si = [], M = 20;
  for (let j = 0; j <= nv; j++) { const l = P[j * row + nu / 2], r = P[j * row]; for (let k = 0; k <= M; k++) { const x = lerp(l.x, r.x, k / M), y = lerp(l.y, r.y, k / M); sp.push(x, y, 0); sn.push(0, 0, 1); su.push(.5 + x / 2, .5 + (y + .13) / 2.2); sa.push(0, 0, 0, 0); if (k < M && j < nv) { const a = j * (M + 1) + k; si.push(a, a + M + 1, a + 1, a + 1, a + M + 1, a + M + 2); } } }
  return { full: G, front: sub(fr), back: sub(bk), face: geo(sp, sn, su, sa, si) };
}
const BERRY_GLSL = `float n = fbm(vO * 3.2), top = smoothstep(.5, .86, vO.y);
  c = mix(${lin('#D90A1C')}, ${lin('#A30313')}, smoothstep(.35, .75, n)); c = mix(c, ${lin('#F0452E')}, smoothstep(.55, .85, vnoise(vO * 2.1 + 9.)) * .35); c = mix(c, ${lin('#F58A62')}, top * top * .75);
  c *= 1. - .5 * vP.z; ro = 1. + .35 * vP.z + (n - .5) * .4;`;
function berrySection() {
  const w = 1000, h = 1100, un = 500, R = rng(31);
  const L = k => g => { g.beginPath(); for (let i = 0; i <= 160; i++) { const f = i / 80, side = f <= 1 ? 1 : -1, a = (f <= 1 ? f : 2 - f) * PI, p = berryPt(clamp(a, 0, PI), side > 0 ? 0 : PI); g.lineTo(p.x * k, lerp(-.02, p.y, lerp(1, k, .8)) + .13); } g.closePath(); };
  const inner = (x, y, k) => [x * k, lerp(-.02, y, lerp(1, k, .8))], ends = ACH.filter(s => Math.abs(s.p.z) < .085 && s.a > .3).map(s => [Math.sign(s.p.x) * Math.hypot(s.p.x, s.p.z), s.p.y]);
  const strands = ends.map(([x, y]) => { const [ix, iy] = inner(x, y, .5), up = .1 + .06 * R(); return { a: [ix * .95, iy + up * .9], c1: [lerp(ix, x, .35), iy + up * .75 + (y - iy) * .1], c2: [lerp(ix, x, .7), y + .035], b: [x * .985, y * .988], w: .85 + R() * .4 }; });
  const flesh = []; for (let i = 0; i < 900; i++) { const a = .15 + R() * 2.9, s = R() < .5 ? 0 : PI, p = berryPt(a, s), k = .5 + R() * .4; flesh.push([inner(p.x, p.y, k), inner(p.x, p.y, k + .05 + R() * .08), R()]); }
  const line = (g, s, wd) => { g.lineWidth = wd * s.w; g.beginPath(); g.moveTo(s.a[0], s.a[1] + .13); g.bezierCurveTo(s.c1[0], s.c1[1] + .13, s.c2[0], s.c2[1] + .13, s.b[0], s.b[1] + .13); g.stroke(); };
  const core = (g, k) => { g.beginPath(); g.moveTo(0, .78); g.bezierCurveTo(.2 * k, .74, .3 * k, .4, .25 * k, .1); g.bezierCurveTo(.2 * k, -.25, .08 * k, -.45, 0, -.5); g.bezierCurveTo(-.08 * k, -.45, -.2 * k, -.25, -.25 * k, .1); g.bezierCurveTo(-.3 * k, .4, -.2 * k, .74, 0, .78); g.closePath(); };
  const map = canvasTex(w, h, un, g => {
    g.fillStyle = '#B4061A'; g.fillRect(-2, -2, 4, 4); g.filter = 'blur(5px)'; L(.965)(g); g.fillStyle = '#D9162C'; g.fill(); g.filter = 'blur(16px)'; L(.87)(g); g.fillStyle = '#E8394A'; g.fill(); g.filter = 'blur(26px)'; L(.74)(g); g.fillStyle = '#EE6670'; g.fill(); L(.58)(g); g.fillStyle = '#F4938F'; g.fill();
    g.filter = 'blur(1px)'; for (const [p, q, k] of flesh) { g.strokeStyle = k > .5 ? 'rgba(255,214,204,.2)' : 'rgba(170,10,34,.13)'; g.lineWidth = .006 + k * .006; g.beginPath(); g.moveTo(p[0], p[1] + .13); g.lineTo(q[0], q[1] + .13); g.stroke(); }
    g.filter = 'blur(7px)'; L(.52)(g); g.strokeStyle = 'rgba(255,226,214,.7)'; g.lineWidth = .018; g.stroke();
    g.filter = 'blur(6px)'; g.strokeStyle = 'rgba(255,196,186,.4)'; for (const s of strands) line(g, s, .035); g.filter = 'blur(1.2px)'; g.strokeStyle = 'rgba(255,236,224,.9)'; for (const s of strands) line(g, s, .0115);
    g.filter = 'blur(14px)'; core(g, 1.08); g.fillStyle = '#FCD9CB'; g.fill(); core(g, .72); g.fillStyle = '#FCE6CF'; g.fill();
    g.filter = 'blur(4px)'; g.strokeStyle = 'rgba(238,150,140,.6)'; g.lineWidth = .014; g.beginPath(); g.moveTo(.012, .6); g.bezierCurveTo(.05, .3, -.03, .1, .01, -.28); g.stroke();
  });
  const relief = canvasTex(w / 2, h / 2, un / 2, g => {
    g.fillStyle = 'rgb(130,95,0)'; g.fillRect(-2, -2, 4, 4); g.filter = 'blur(8px)'; L(.6)(g); g.fillStyle = 'rgb(140,120,0)'; g.fill(); core(g, .9); g.fillStyle = 'rgb(118,150,0)'; g.fill();
    g.filter = 'blur(1px)'; for (const [p, q, k] of flesh) { g.strokeStyle = k > .5 ? 'rgba(180,90,0,.4)' : 'rgba(80,110,0,.4)'; g.lineWidth = .012; g.beginPath(); g.moveTo(p[0], p[1] + .13); g.lineTo(q[0], q[1] + .13); g.stroke(); }
    g.strokeStyle = 'rgba(210,100,0,.9)'; for (const s of strands) line(g, s, .014);
  }, false);
  return { map, relief };
}
// leafy star: sepals radiate from the stem, hug the shoulder, then curl up at the tips
function sepals(list, { len = .74, wide = .2, base = .76, drop = .22, curl = .34 } = {}, seed = 3) {
  const R = rng(seed), out = [];
  for (const th of list) {
    const l = len * (.86 + R() * .28), w = wide * (.9 + R() * .25), cu = curl * (.55 + R() * .9), tw = (R() - .5) * .5, sw = (R() - .5) * .35;
    for (const lay of [0, 1]) out.push(gridGeo(8, 18, (u, v) => {
      const s = (u - .5) * 2, ww = w * Math.pow(Math.max(0, Math.sin(PI * Math.pow(clamp(v, .004, .996), .62))), .75) * (1 - .25 * v) + .012 * (1 - v), an = th + sw * v * v, rr = .03 + l * v, y = base + .035 - drop * Math.pow(v, 1.7) + cu * Math.pow(v, 3.2) + (.05 * s * s + tw * .16 * s) * ww / wide - .012 * gauss(s / .18) - lay * .016 * (1 - s * s) * (1 - v);
      return V3(Math.cos(an) * rr - Math.sin(an) * s * ww, y, Math.sin(an) * rr + Math.cos(an) * s * ww);
    }, (u, v) => [u, v, lay, 0], lay === 0));
  }
  return mergeGeometries(out);
}
const LEAF_GLSL = `float s = abs(vP.x - .5) * 2., n = fbm(vO * 9.); c = mix(${lin('#2F7D1E')}, ${lin('#7FC13A')}, smoothstep(.1, .95, vP.y) * .55 + n * .35); c = mix(c, ${lin('#B9E070')}, (1. - smoothstep(.02, .14, s)) * .55); c *= .82 + .25 * vnoise(vec3(vP.x * 26., vP.y * 6. + s * 5., 1.)); c = mix(c, c * .6, vP.z);`;
function stemGeo(pts, r0, r1) { const cv = new THREE.CatmullRomCurve3(pts.map(p => V3(...p))), up = V3(.3, 0, 1).normalize(); const g = gridGeo(14, 16, (u, v) => { const p = cv.getPoint(clamp(v)), t = cv.getTangent(clamp(v)), a = up.clone().cross(t).normalize(), b = t.clone().cross(a), r = v > .97 ? lerp(r1, 0, (v - .97) / .03) : lerp(r0, r1, v); return p.addScaledVector(a, r * Math.cos(u * TAU)).addScaledVector(b, r * Math.sin(u * TAU)); }, (u, v) => [.7, v, 0, 0]); return g; }
const fixNormals = g => { g.computeVertexNormals(); return g; };

// ---------- instanced extras ----------
const basis = (x, y, z, p, s) => new THREE.Matrix4().makeBasis(x.clone().multiplyScalar(s.x), y.clone().multiplyScalar(s.y), z.clone().multiplyScalar(s.z)).setPosition(p);
function inst(g, m, mats, cast = false) { const o = new THREE.InstancedMesh(g, m, mats.length); mats.forEach((x, i) => o.setMatrixAt(i, x)); o.frustumCulled = false; o.castShadow = cast; o.receiveShadow = true; return o; }
const seedGeo = (() => { const g = new THREE.SphereGeometry(1, 12, 10), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const z = p.getZ(i), k = 1 - .42 * smooth(-.1, 1, -z); p.setX(i, p.getX(i) * k); p.setY(i, p.getY(i) * k); } g.computeVertexNormals(); return g; })();
const dropGeo = (() => { const g = new THREE.SphereGeometry(1, 16, 9, 0, TAU, 0, PI * .56); return g; })();
function dropMat(tint) { // clear bead: dark on the lit side, bright caustic on the far side, crisp highlight
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { tint: { value: new THREE.Color(tint) } }, vertexShader: `varying vec3 vN, vV; void main(){ vec4 q = modelViewMatrix * instanceMatrix * vec4(position, 1.); vV = -q.xyz; vN = normalMatrix * mat3(instanceMatrix) * (normal * vec3(1., 1.6, 1.)); gl_Position = projectionMatrix * q; }`,
    fragmentShader: `varying vec3 vN, vV; uniform vec3 tint; void main(){ vec3 n = normalize(vN), v = normalize(vV); float nv = clamp(dot(n, v), 0., 1.), l = dot(n.xy, vec2(-.53, .85));
      vec3 c = tint * mix(1.9, .5, smoothstep(-.55, .5, l)) + vec3(.16) * smoothstep(.1, -.7, l); c += vec3(3.4) * smoothstep(.965, .985, dot(n, normalize(vec3(-.4, .58, .7)))); c += vec3(.55) * pow(1. - nv, 3.); gl_FragColor = vec4(c, mix(.62, .95, 1. - nv)); }` });
}
function backdrop(o) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { t: { value: 0 }, A: { value: new THREE.Color(o.top) }, B: { value: new THREE.Color(o.mid) }, C: { value: new THREE.Color(o.low) }, G: { value: new THREE.Color(o.glow) }, K: { value: new THREE.Color(o.bokeh) }, gc: { value: new THREE.Vector2(...o.at) }, ga: { value: o.amt ?? 1 }, sd: { value: o.seed } },
    vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, .9999, 1.); }',
    fragmentShader: `varying vec2 u; uniform vec3 A, B, C, G, K; uniform vec2 gc; uniform float t, sd, ga; float h(float n){ return fract(sin(n * 91.7 + sd) * 4375.85); }
      void main(){ vec3 c = mix(C, B, smoothstep(.05, .5, u.y)); c = mix(c, A, smoothstep(.5, .95, u.y)); vec2 p = u * vec2(1., 1.7778), d = p - gc * vec2(1., 1.7778); c += G * ga * exp(-dot(d, d) * 4.2); c += G * .3 * exp(-pow(abs(dot(p - vec2(-.1, 1.9), normalize(vec2(.8, .6)))) * 3.2, 2.)) * smoothstep(.2, 1., u.y);
        for (int i = 0; i < 13; i++) { float f = float(i), r = mix(.018, .085, h(f)); vec2 q = vec2(h(f + 20.), h(f + 40.) * 1.78) + .035 * vec2(sin(t * .5 + f * 2.), .6 * t * (h(f + 70.) - .2)); float e = length(p - q) / r; float calm = 1. - .75 * smoothstep(.72, .76, u.y) * smoothstep(.9, .86, u.y); c += K * calm * mix(.05, .2, h(f + 60.)) * (smoothstep(1., .86, e) * .55 + .45 * smoothstep(1., .9, e) * smoothstep(.7, 1., e)); }
        gl_FragColor = vec4(c, 1.); }` }));
  m.frustumCulled = false; m.renderOrder = -10; return m;
}
const blobMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: {}, vertexShader: 'varying vec2 u; varying float k; void main(){ u = uv - .5; k = 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 u; void main(){ float d = length(u) * 2.; gl_FragColor = vec4(0., 0., .01, .62 * pow(max(0., 1. - d), 1.6)); }' });
function blob(x, y, z, w, d) { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), blobMat); m.rotation.x = -PI / 2; m.position.set(x, y + .012, z); m.scale.set(w, d, 1); m.renderOrder = 1; m.userData.w = w; m.userData.d = d; return m; }
function disc(r, h, m) { // drum with a soft rounded lip, top at y = 0
  const p = [[0, 0]], b = .16; for (let i = 0; i <= 8; i++) { const a = i / 8 * PI / 2; p.push([r - b + b * Math.sin(a), -b + b * Math.cos(a)]); } p.push([r, -h]);
  const pts = []; p.forEach(([x, y], i) => { pts.push(new THREE.Vector2(x, y)); }); const g = new THREE.LatheGeometry(pts.reverse(), 160); return mesh(g, m, false, true);
}

export function makeFruit({ envMap }) {
  const cam = new THREE.PerspectiveCamera(26, W / H, 5, 120), CD = H / 200 / Math.tan(13 * PI / 180);
  const setCam = (elev, k = 1, x = 0, ty = .1) => { cam.position.set(x, ty + Math.sin(elev) * CD * k, Math.cos(elev) * CD * k); cam.lookAt(x * .4, ty, 0); };
  function stage({ rim, rimDir, box, key, keyC, fill, sky, ground, rimL, kick }) {
    const scene = new THREE.Scene(), sc = { scene, envMap, u: { uRimC: { value: new THREE.Color(rim) }, uRimD: { value: V3(...rimDir).normalize() }, uBox: { value: new THREE.Color(box) }, uGlow: { value: 0 } } };
    const k = new THREE.DirectionalLight(keyC, key); k.position.set(-7, 13, 11); k.castShadow = true; k.shadow.mapSize.set(1536, 1536); const c = k.shadow.camera; c.left = -7; c.right = 7; c.top = 7.5; c.bottom = -7.5; c.near = 2; c.far = 40; k.shadow.radius = 5; k.shadow.bias = -.0006; k.shadow.normalBias = .035;
    const r1 = new THREE.DirectionalLight(rim, rimL), r2 = new THREE.DirectionalLight(kick, rimL * .6); r1.position.set(9, 5, -8); r2.position.set(-10, 2, -7);
    scene.add(k, r1, r2, new THREE.HemisphereLight(sky, ground, fill)); sc.key = k; return sc;
  }

  // ---------- shared shapes ----------
  const B = berryBody(), section = berrySection(), bFace = bananaFace(), skin = bananaSkin(0, 1), half = th => ((th % TAU) + TAU) % TAU < PI;
  const capF = [.31, .94, 1.57, 2.2, 2.83], capB = capF.map(a => a + PI);
  const calyx = [sepals(capF, {}, 3), sepals(capB, {}, 8)], stem = fixNormals(stemGeo([[0, .765, 0], [0, .87, 0], [.03, 1.0, -.01], [.09, 1.13, -.03]], .06, .05));
  const achM = ACH.map(s => ({ f: s.p.z >= 0, m: basis(s.dt, s.n, s.da.clone().negate(), s.p.clone().addScaledVector(s.n, -.019), V3(.0165, .0125, .027)) }));
  const R = rng(77), bDrops = []; for (let i = 0; i < 90 && bDrops.length < 64; i++) { const a = .5 + R() * 2, th = R() * TAU, f = berryFrame(a, th), r = .012 + .034 * Math.pow(R(), 2.2); if (Math.abs(f.p.z) < .08) continue; bDrops.push({ f: f.p.z > 0, m: basis(f.dt, f.n, f.da, f.p.addScaledVector(f.n, .002), V3(r, r * .62, r * (1 + R() * .25))) }); }
  const nDrops = []; for (let i = 0; i < 46; i++) { const u = .2 + R() * .68, f = R() * TAU, p = bananaPt(u, f), d1 = bananaPt(u + .002, f).sub(p).normalize(), d2 = bananaPt(u, f + .01).sub(p).normalize(), n = d1.clone().cross(d2).normalize(); if (n.dot(p.clone().sub(spineAt(u).p)) < 0) n.negate(); const r = .03 + .075 * Math.pow(R(), 2.2); nDrops.push({ u, m: basis(d1, n, d1.clone().cross(n), p, V3(r * 1.1, r * .6, r)) }); }
  function berryMats(sc) { return { skin: makeMat(sc, 'berry', { rough: .34, coat: .9, coatRough: .12, env: .4, gloss: .95, soft: .045, rim: .9, sss: .1, sssRim: .55, glsl: BERRY_GLSL }), ach: makeMat(sc, 'achene', { rough: .35, env: .6, gloss: .3, rim: .3, glsl: `c = mix(${lin('#F2B32C')}, ${lin('#C98512')}, smoothstep(-.2, .9, -vO.z) * .8);` }), leaf: makeMat(sc, 'leaf', { rough: .5, env: .4, gloss: .16, soft: .16, rim: .5, sss: .08, side: THREE.DoubleSide, glsl: LEAF_GLSL }), drop: dropMat('#B80A18') }; }
  function berryPart(sc, M, which) { // 'full' | 'front' | 'back'
    const g = new THREE.Group(), keep = l => l.filter(s => which === 'full' || s.f === (which === 'front')).map(s => s.m);
    g.add(mesh(B[which], M.skin), inst(seedGeo, M.ach, keep(achM)), inst(dropGeo, M.drop, keep(bDrops)));
    if (which !== 'back') g.add(mesh(calyx[0], M.leaf)); if (which !== 'front') g.add(mesh(calyx[1], M.leaf), mesh(stem, M.leaf)); return g;
  }
  const bananaMat = sc => makeMat(sc, 'banana', { rough: .42, coat: .35, coatRough: .25, env: .4, gloss: .42, soft: .1, rim: .75, sss: .07, sssRim: .3, glsl: BANANA_GLSL, emis: `totalEmissiveRadiance += (diffuseColor.rgb * .5 + vec3(1., .55, .12) * fr * 1.1) * uGlow;` });
  const drumMat = (sc, name, a, b, fade) => makeMat(sc, name, { rough: .32, env: .35, gloss: 0, rim: .25, sss: .03, sssRim: .1, glsl: `c = mix(${lin(a)}, ${lin(b)}, smoothstep(0., -${fade.toFixed(2)}, vO.y)); c *= 1. - .8 * smoothstep(-${(fade * .5).toFixed(2)}, -${(fade * 1.5).toFixed(2)}, vO.y);` });

  // ==================== 1: hook ====================
  const S1 = stage({ rim: '#9C7BFF', rimDir: [.75, .45, -.2], box: '#FFF6EA', key: 3.1, keyC: '#FFF1DC', fill: .75, sky: '#8FD8E8', ground: '#4A2A8A', rimL: 2.6, kick: '#35D6D0' });
  const bg1 = backdrop({ top: '#0A6260', mid: '#432E80', low: '#2A0F52', glow: '#4A56A8', bokeh: '#8FA6FF', at: [.5, .54], amt: .55, seed: 1.3 });
  const PY = -2.62, drum1 = disc(4.75, 10, drumMat(S1, 'drum1', '#5A48A8', '#2E1A6A', 1.9)); drum1.position.y = PY;
  const ban1 = new THREE.Group(), ban1i = new THREE.Group(), mBan1 = bananaMat(S1); ban1i.add(mesh(skin, mBan1), inst(dropGeo, dropMat('#D98A08'), nDrops.map(d => d.m))); ban1i.rotation.z = -1.42; ban1.add(ban1i); ban1i.scale.setScalar(.75);
  { ban1.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(ban1i.children[0], true); ban1i.position.set(-(b.min.x + b.max.x) / 2, -b.min.y, 0); }
  const M1 = berryMats(S1), str1 = new THREE.Group(), str1i = berryPart(S1, M1, 'full'); str1i.scale.setScalar(2.15); str1i.position.y = 1.095 * 2.15; str1.add(str1i);
  const bl1 = blob(-2.4, PY, .1, 3.2, 2.6), bl2 = blob(2.4, PY, .1, 4.2, 3.4);
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { k: { value: 0 } }, vertexShader: 'varying vec2 u; void main(){ u = uv - .5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 u; uniform float k; void main(){ float d = length(u) * 2.; float a = pow(max(0., 1. - d), 2.2); gl_FragColor = vec4(vec3(1., .56, .12) * a * k, 1.); }' })); halo.position.set(-2.4, .1, -2.2); halo.scale.set(8, 9, 1);
  S1.scene.add(bg1, halo, drum1, ban1, str1, bl1, bl2);
  function hook(t) {
    setCam(.125, lerp(1.035, .985, esin(prog(t, 0, 3.45)))); bg1.material.uniforms.t.value = t;
    const ys = TL.cues.yes[0], ns = TL.cues.no[0], h = clamp((t - ys) / .46), h2 = clamp((t - ys - .46) / .26), up = .95 * 4 * h * (1 - h) + .13 * 4 * h2 * (1 - h2);
    const crouch = .09 * smooth(ys - .16, ys - .02, t) * (1 - smooth(ys - .02, ys + .08, t)) + .1 * smooth(ys + .42, ys + .5, t) * (1 - smooth(ys + .5, ys + .68, t)) - .05 * smooth(ys, ys + .1, t) * (1 - smooth(ys + .2, ys + .42, t));
    ban1.position.set(-2.4, PY + up, 0); ban1.scale.set(1 + crouch * .55, 1 - crouch, 1 + crouch * .55); ban1.rotation.set(0, lerp(-.5, .42, prog(t, -.2, 3.6)), .05 * Math.sin(PI * h) + .012 * Math.sin(t * 2.1));
    const gl = smooth(ys, ys + .35, t); S1.u.uGlow.value = gl * (.24 + .05 * Math.sin((t - ys) * 4)); halo.material.uniforms.k.value = gl * .3;
    bl1.scale.set(bl1.userData.w * (1 - up * .22), bl1.userData.d * (1 - up * .22), 1);
    const q = t - ns, sl = smooth(0, .42, q), sh = q > 0 ? Math.sin(q * 34) * Math.exp(-q * 6.5) * smooth(0, .05, q) : 0;
    str1.position.set(2.4 + sh * .13 - sl * .22, PY, 0); str1.rotation.set(0, 0, -.27 * sl - sh * .035 + .035 * Math.exp(-Math.max(0, q - .3) * 6) * Math.sin(Math.max(0, q - .3) * 16)); str1.scale.set(1 + sl * .05, 1 - sl * .085, 1 + sl * .05); str1i.rotation.y = lerp(.4, 1.5, prog(t, -.2, 3.6));
  }

  // ==================== 2: seeds inside ====================
  const S2 = stage({ rim: '#B8FFE0', rimDir: [.75, .5, -.2], box: '#FFF8EC', key: 3.0, keyC: '#FFF0DA', fill: .8, sky: '#FFF0D6', ground: '#0E4A44', rimL: 2.4, kick: '#FFE08A' });
  const bg2 = backdrop({ top: '#064A46', mid: '#0C5F58', low: '#04302F', glow: '#1F9C82', bokeh: '#7CF5C8', at: [.5, .52], amt: .5, seed: 4.1 });
  const mBan2 = bananaMat(S2), mFl = makeMat(S2, 'bflesh', { tint: .92, rough: 1, env: .4, gloss: .05, soft: .3, rim: .15, sss: .1, sssRim: .1, map: bFace.map, relief: bFace.relief, bump: 2.2 });
  const ban2 = new THREE.Group(), whole = new THREE.Group(), pA = new THREE.Group(), pB = new THREE.Group(), slc = new THREE.Group(), dr2 = dropMat('#D98A08'); ban2.add(whole, pA, pB);
  whole.add(mesh(skin, mBan2), inst(dropGeo, dr2, nDrops.map(d => d.m)));
  pA.add(mesh(bananaSkin(0, SL0), mBan2), mesh(bananaCap(SL0, 1), mFl), inst(dropGeo, dr2, nDrops.filter(d => d.u < SL0 - .01).map(d => d.m))); pB.add(mesh(bananaSkin(SL1, 1), mBan2), mesh(bananaCap(SL1, -1), mFl), inst(dropGeo, dr2, nDrops.filter(d => d.u > SL1 + .01).map(d => d.m)));
  const sm = spineAt((SL0 + SL1) / 2), slIn = new THREE.Group(); slIn.position.copy(sm.p).negate(); slIn.add(mesh(bananaSkin(SL0, SL1), mBan2), mesh(bananaCap(SL0, -1), mFl), mesh(bananaCap(SL1, 1), mFl)); slc.add(slIn);

  // podium
  const pod = new THREE.Group(), mD = drumMat(S2, 'drum2', '#187A6C', '#083C39', 1.5), low = disc(5, 10, mD), top = disc(4.75, 5, mD); low.position.set(0, -3.2, .2); top.position.set(0, -.15, -5); pod.add(low, top);
  // grapes
  const grp = new THREE.Group(), mG = makeMat(S2, 'grape', { rough: .3, coat: .5, coatRough: .2, env: .45, gloss: .7, soft: .05, rim: .7, sss: .08, sssRim: .9, glsl: `float n = fbm(vO * 2.6 + 3.); c = mix(${lin('#5A1160')}, ${lin('#8E1F5E')}, n); c = mix(c, ${lin('#A78FC4')}, smoothstep(.42, .8, fbm(vO * 1.7 + 8.)) * .3); ro = .8 + n * .9;` });
  { const RG = rng(12), gm = [], rows = [[4, .55, 0], [7, .98, -.42], [7, 1.0, -.98], [6, .82, -1.5], [4, .52, -2.0], [1, .05, -2.42]]; rows.forEach(([n, r, y], j) => { for (let i = 0; i < n; i++) { const a = i / n * TAU + j * .5, s = .44 * (.94 + RG() * .12); gm.push(new THREE.Matrix4().compose(V3(r * Math.cos(a) * 1.02 + (RG() - .5) * .06, y + (RG() - .5) * .12, r * Math.sin(a) * .85), euler(RG() * 6, RG() * 6, 0), V3(s, s * 1.08, s))); } });
    gm.push(new THREE.Matrix4().compose(V3(0, -.95, 0), new THREE.Quaternion(), V3(.8, 1.1, .7))); const g = inst(new THREE.SphereGeometry(1, 30, 22), mG, gm, true), st = mesh(fixNormals(stemGeo([[0, -.1, 0], [.02, .5, 0], [.12, .78, 0], [.42, .92, 0]], .075, .06)), makeMat(S2, 'twig', { rough: .7, gloss: 0, glsl: `c = mix(${lin('#6E7A2C')}, ${lin('#7A5528')}, fbm(vO * 6.));` })); g.position.y = st.position.y = 2.86; grp.add(g, st); }
  const halfFace = (n, f) => { const p = [0, 0, 0], no = [0, 1, 0], uv = [.5, .5], ap = [0, 0, 0, 0], ix = []; for (let i = 0; i <= n; i++) { const a = i / n * TAU, r = f(a); p.push(r * Math.cos(a), 0, -r * Math.sin(a)); no.push(0, 1, 0); uv.push(.5 + r * Math.cos(a) / 2.1, .5 + r * Math.sin(a) / 2.1); ap.push(1, 0, 0, 0); if (i < n) ix.push(0, i + 1, i + 2); } return geo(p, no, uv, ap, ix); };
  { // halved grape: pale, wet flesh with two small seeds
    const map = canvasTex(512, 512, 512 / 2.1, g => { g.fillStyle = '#5E1450'; g.fillRect(-2, -2, 4, 4); const gr = g.createRadialGradient(0, 0, 0, 0, 0, .95); gr.addColorStop(0, '#D9DE9A'); gr.addColorStop(.55, '#C3CB7C'); gr.addColorStop(.85, '#B99A78'); gr.addColorStop(1, '#8E3462'); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, .95, 0, TAU); g.fill(); g.filter = 'blur(2px)'; const RR = rng(4); for (let i = 0; i < 26; i++) { const a = i / 26 * TAU + RR() * .1; g.strokeStyle = 'rgba(244,246,205,.45)'; g.lineWidth = .014; g.beginPath(); g.moveTo(.25 * Math.cos(a), .4 * Math.sin(a)); g.lineTo(.82 * Math.cos(a), .82 * Math.sin(a)); g.stroke(); } g.strokeStyle = 'rgba(246,246,214,.8)'; g.lineWidth = .05; g.beginPath(); g.moveTo(0, -.6); g.lineTo(0, .6); g.stroke(); g.fillStyle = 'rgba(120,96,40,.45)'; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(s * .24, 0, .19, .36, s * .12, 0, TAU); g.fill(); } });
    const h = new THREE.Group(), sm2 = makeMat(S2, 'pip', { rough: .35, gloss: .4, rim: .2, glsl: `c = mix(${lin('#6B3A14')}, ${lin('#3C1D0A')}, fbm(vO * 3.));` });
    h.add(mesh(new THREE.SphereGeometry(1, 40, 20, 0, TAU, PI / 2, PI / 2), mG), mesh(halfFace(60, () => 1), makeMat(S2, 'gface', { tint: .7, rough: .22, env: .5, gloss: .12, soft: .3, rim: .2, sss: .12, map })), inst(seedGeo, sm2, [-1, 1].map(s => basis(V3(Math.cos(s * .12), 0, Math.sin(s * .12)), V3(0, 1, 0), V3(-Math.sin(s * .12), 0, Math.cos(s * .12)), V3(s * .24, .03, 0), V3(.12, .1, .25)))));
    h.scale.setScalar(.62); h.position.set(-1.42, .6, 1.5); h.quaternion.copy(euler(PI / 2 - .22, 0, 0).premultiply(euler(0, .28, -.12))); grp.add(h); }
  // tomato
  const tom = new THREE.Group(), mT = makeMat(S2, 'tomato', { rough: .22, coat: .8, coatRough: .07, env: .5, gloss: 1.1, soft: .03, rim: .7, sss: .09, sssRim: .4, glsl: `float n = fbm(vO * 1.6); c = mix(${lin('#E0200E')}, ${lin('#C20D0A')}, n); c = mix(c, ${lin('#F0862A')}, smoothstep(.62, .84, vO.y) * .5);` });
  const tr = th => 1 + .028 * Math.cos(5 * th + .6) + .015 * Math.cos(3 * th), tPt = (a, th) => { const c = Math.cos(a), s = Math.sin(a), r = Math.pow(s, .9) * lerp(1, tr(th), s); return V3(r * Math.cos(th), .84 * c - .2 * gauss(r / .3) * (c > 0 ? 1 : 0) + .05 * gauss(r / .25) * (c < 0 ? 1 : 0), r * Math.sin(th)); };
  const loc = [0, 1, 2, 3, 4].map(i => i / 5 * TAU + .3 + .1 * Math.sin(i * 7));
  const lobe = (g, d, k) => { g.save(); g.rotate(d); g.beginPath(); g.moveTo(.22 + .06 * (1 - k), 0); g.bezierCurveTo(.3, .3 * k, .6, .46 * k, .76 * lerp(.95, 1, k), .27 * k); g.bezierCurveTo(.83, .1 * k, .83, -.1 * k, .76 * lerp(.95, 1, k), -.27 * k); g.bezierCurveTo(.6, -.46 * k, .3, -.3 * k, .22 + .06 * (1 - k), 0); g.closePath(); g.restore(); };
  const tSeeds = (() => { const RR = rng(21), o = []; for (const d of loc) for (let i = 0; i < 9; i++) { const f = (i / 8 - .5) * 1.0 + (RR() - .5) * .08, r = i % 2 ? .6 + RR() * .05 : .47 + RR() * .06, a = d + f * (i % 2 ? .78 : .62); o.push([r * Math.cos(a), r * Math.sin(a), a, .9 + RR() * .3]); } return o; })();
  const edge = (g, k) => { g.beginPath(); for (let i = 0; i <= 100; i++) { const a = i / 100 * TAU; g.lineTo(tr(-a) * k * Math.cos(a), tr(-a) * k * Math.sin(a)); } g.closePath(); };
  const tMap = canvasTex(1024, 1024, 1024 / 2.1, g => { const RR = rng(9); g.fillStyle = '#B80C08'; g.fillRect(-2, -2, 4, 4); g.filter = 'blur(6px)'; edge(g, .96); g.fillStyle = '#EE4530'; g.fill(); edge(g, .86); g.fillStyle = '#F2664A'; g.fill(); g.filter = 'blur(1px)';
    for (let i = 0; i < 260; i++) { const a = RR() * TAU, r = .8 + RR() * .12; g.strokeStyle = 'rgba(255,190,160,.22)'; g.lineWidth = .008; g.beginPath(); g.moveTo(r * Math.cos(a), r * Math.sin(a)); g.lineTo((r + .05) * Math.cos(a), (r + .05) * Math.sin(a)); g.stroke(); }
    g.filter = 'blur(12px)'; g.fillStyle = '#F9B79A'; g.beginPath(); g.arc(0, 0, .2, 0, TAU); g.fill(); g.filter = 'blur(5px)'; g.strokeStyle = 'rgba(255,205,178,.75)'; g.lineWidth = .045; for (const d of loc) { g.beginPath(); g.moveTo(0, 0); g.lineTo(.74 * Math.cos(d + PI / 5), .74 * Math.sin(d + PI / 5)); g.stroke(); }
    g.filter = 'blur(3px)'; for (const d of loc) { lobe(g, d, 1); g.fillStyle = '#C22A10'; g.fill(); } g.filter = 'blur(9px)'; for (const d of loc) { lobe(g, d, .84); g.fillStyle = '#E2701C'; g.fill(); lobe(g, d, .5); g.fillStyle = '#D99A2A'; g.fill(); }
    g.filter = 'none'; for (const [x, y, a, s] of tSeeds) { g.fillStyle = 'rgba(255,196,96,.5)'; g.beginPath(); g.ellipse(x, y, .072 * s, .05 * s, a, 0, TAU); g.fill(); g.fillStyle = '#F7E0A0'; g.beginPath(); g.ellipse(x, y, .046 * s, .027 * s, a, 0, TAU); g.fill(); g.fillStyle = 'rgba(190,130,50,.5)'; g.beginPath(); g.ellipse(x + .006, y - .008, .03 * s, .012 * s, a, 0, TAU); g.fill(); } });
  const tRel = canvasTex(512, 512, 512 / 2.1, g => { g.fillStyle = 'rgb(150,120,0)'; g.fillRect(-2, -2, 4, 4); g.filter = 'blur(3px)'; for (const d of loc) { lobe(g, d, 1); g.fillStyle = 'rgb(80,30,0)'; g.fill(); } g.filter = 'blur(8px)'; for (const d of loc) { lobe(g, d, .75); g.fillStyle = 'rgb(125,28,0)'; g.fill(); } g.filter = 'blur(2px)'; g.fillStyle = 'rgb(190,45,0)'; for (const [x, y, a, s] of tSeeds) { g.beginPath(); g.ellipse(x, y, .05 * s, .032 * s, a, 0, TAU); g.fill(); } }, false);
  { const wT = new THREE.Group(), leaf2 = makeMat(S2, 'leaf', { rough: .5, env: .4, gloss: .16, soft: .16, rim: .5, sss: .08, side: THREE.DoubleSide, glsl: LEAF_GLSL }); wT.add(mesh(gridGeo(90, 50, (u, v) => tPt(v * PI, -u * TAU)), mT), mesh(sepals([.2, 1.45, 2.7, 3.95, 5.2], { len: .72, wide: .085, base: .66, drop: -.1, curl: .22 }, 14), leaf2), mesh(fixNormals(stemGeo([[0, .6, 0], [0, .8, 0], [.05, .95, 0], [.12, 1.06, 0]], .06, .05)), leaf2)); wT.scale.setScalar(1.3); wT.position.set(-.78, 1.13, -.7); wT.rotation.set(.22, .4, .1); tom.add(wT);
    const hT = new THREE.Group(); hT.add(mesh(gridGeo(90, 26, (u, v) => tPt(PI / 2 + v * PI / 2, -u * TAU)), mT), mesh(halfFace(90, a => tr(-a)), makeMat(S2, 'tface', { tint: .58, rough: 1, env: .5, gloss: .1, soft: .22, rim: .15, sss: .1, map: tMap, relief: tRel, bump: 3 }))); hT.scale.setScalar(1.24); hT.position.set(.72, 1.27, .75); hT.quaternion.copy(euler(PI / 2 - .2, 0, 0).premultiply(euler(0, -.16, 0))); tom.add(hT); }
  // watermelon slice: apex up, curved rind
  const mel = new THREE.Group(), WR = 3.05, WT = 1.25, WA = .78, wp = (r, a, z) => V3(r * WR * Math.sin(a), WR - r * WR * Math.cos(a), z), bulge = z => 1 + .05 * (1 - Math.pow(z / WT * 2, 2));
  const mW = makeMat(S2, 'melon', { rough: .3, env: .45, gloss: .1, soft: .2, rim: .3, sss: .09, sssRim: .15, glsl: `float r = vP.x, n = fbm(vO * 5.), g = vnoise(vO * 26.); r += (n - .5) * .012;
    vec3 fl = mix(${lin('#F0283A')}, ${lin('#D30F28')}, smoothstep(.3, .7, n)); fl = mix(fl, ${lin('#FF6A66')}, smoothstep(.55, .9, g) * .4); fl = mix(fl, ${lin('#FF8C80')}, smoothstep(.76, .87, r) * .7);
    c = mix(fl, ${lin('#F3F3CE')}, smoothstep(.855, .885, r)); c = mix(c, ${lin('#B9DB84')}, smoothstep(.92, .955, r)); c = mix(c, ${lin('#145C22')}, smoothstep(.965, .98, r)); ro = 1. - .3 * g;
    if (vP.z > .5) { float w = vP.y * 9.5 + (fbm(vec3(vP.y * 7., vO.z * 2.4, 2.)) - .5) * 1.5, s = smoothstep(.28, .46, abs(fract(w) - .5) + (vnoise(vO * 9.) - .5) * .12); c = mix(${lin('#0D4A1D')}, ${lin('#7DB845')}, s); ro = .85; }` });
  { const fc = z => gridGeo(48, 22, (u, v) => wp(v * bulge(z), lerp(-WA, WA, u), z), (u, v) => [v, u, 0, 0], z < 0), sd = s => gridGeo(10, 22, (u, v) => { const z = lerp(-WT / 2, WT / 2, u); return wp(v * lerp(1, bulge(z), v), s * WA, z); }, (u, v) => [v, u, 0, 0], s > 0);
    const g = mergeGeometries([fc(WT / 2), fc(-WT / 2), sd(1), sd(-1), gridGeo(64, 12, (u, v) => { const z = lerp(WT / 2, -WT / 2, v); return wp(bulge(z), lerp(-WA, WA, u), z); }, (u, v) => [1, u, 1, 0])]);
    g.computeBoundingBox(); const body = mesh(g, mW), RW = rng(18), sdm = [], Z = V3(0, 0, 1);
    for (const [r, n] of [[.4, 2], [.57, 4], [.74, 5]]) for (let i = 0; i < n; i++) for (const s of [1, -1]) { const a = ((i + .5) / n - .5) * 2 * WA * .84 + (RW() - .5) * .07, p = wp(r + (RW() - .5) * .04, a, s * WT / 2), dn = V3(Math.sin(a), -Math.cos(a), 0); sdm.push(basis(dn.clone().cross(V3(0, 0, s)).multiplyScalar(-1), V3(0, 0, s), dn, p, V3(.085, .05, .15))); }
    for (const s of [1, -1]) { const dn = V3(Math.sin(s * WA), -Math.cos(s * WA), 0), n = V3(s * Math.cos(WA), Math.sin(WA), 0); [[.42, .1], [.6, -.28], [.72, .25]].forEach(([r, z]) => sdm.push(basis(n.clone().cross(dn), n, dn, wp(r, s * WA, z), V3(.085, .05, .15)))); }
    const seeds = inst(seedGeo, makeMat(S2, 'mseed', { rough: .2, env: .6, gloss: .8, soft: .06, rim: .3, sss: 0, glsl: `c = ${lin('#1A0D0A')};` }), sdm), inn = new THREE.Group(); inn.add(body, seeds); inn.rotation.set(0, 0, .62); const b = new THREE.Group(); b.add(inn); b.rotation.set(.02, -.5, 0); mel.add(b); mel.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(body, true); b.position.set(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2); }
  const items = [{ g: grp, at: V3(2.75, -.15, -2.9), t0: TL.cues.grapes[0], b: blob(2.6, -.15, -2.7, 4, 2.6) }, { g: tom, at: V3(-2.42, -3.2, 1.3), t0: TL.cues.tomato[0], b: blob(-2.42, -3.2, 1.2, 5, 3.4) }, { g: mel, at: V3(2.5, -3.2, 1.5), t0: TL.cues.melon[0], b: blob(2.5, -3.2, 1.4, 5, 2.8) }];
  S2.scene.add(bg2, ban2, slc, pod); items.forEach(i => { S2.scene.add(i.g); pod.add(i.b); });
  const pose = (p, q, s) => ({ p, q, s }), mixP = (a, b, k) => pose(a.p.clone().lerp(b.p, k), a.q.clone().slerp(b.q, k), lerp(a.s, b.s, k)), qFace = new THREE.Quaternion().setFromUnitVectors(sm.t, V3(0, 0, 1));
  function seeds(t) {
    setCam(.14, lerp(1.03, .985, esin(prog(t, 7.55, 11))) + .02 * esin(prog(t, 10.9, 12))); bg2.material.uniforms.t.value = t;
    const [a, b] = TL.cues.slice, k = prog(t, a, b), kt = eio(prog(t, 10.98, 11.7)), bob = Math.sin((t - 7.5) * 1.7) * .07 * (1 - kt);
    const turn = eout(prog(t, 7.3, 8.5)), lift = esin(prog(t, a + .1, b));
    let B0 = pose(V3(0, lerp(.2, 2.0, lift) + bob, 0), euler(lerp(.5, .12, turn), lerp(-1.15, -.1, turn) + .1 * Math.sin((t - 8.5) * .9) * smooth(8.5, 9.5, t), lerp(-.35, .02, turn)), 1.04);
    B0 = mixP(B0, pose(V3(-2.65, 2.35, -3.3), euler(.15, .12, .16), .53), kt); ban2.position.copy(B0.p); ban2.quaternion.copy(B0.q); ban2.scale.setScalar(B0.s);
    const open = eout(prog(t, a, a + .45)) * .34 - .14 * kt, on = k > 0; whole.visible = !on; pA.visible = pB.visible = slc.visible = on; pA.position.copy(spineAt(SL0).t).multiplyScalar(-open); pB.position.copy(spineAt(SL1).t).multiplyScalar(open); pA.rotation.z = -open * .1; pB.rotation.z = open * .1;
    ban2.updateMatrixWorld(true);
    if (on) {
      const at = pose(sm.p.clone().multiplyScalar(B0.s).applyQuaternion(B0.q).add(B0.p), B0.q, B0.s), out = esin(prog(t, a + .05, a + .6)), go = eio(prog(t, a + .3, b)); at.p.z += out * 2.3;
      const sway = Math.sin((t - 9.2) * 1.3) * smooth(9.2, 10, t), hero = pose(V3(0, -1.32 + bob * .8, 3), euler(-.14 + .05 * Math.cos(t * 1.1), -.34 + .16 * sway, .25 + (t - 9) * .05).multiply(qFace), 2.0), tier = pose(V3(-1.95, .96, -1.75), euler(-.12, .2, .33).multiply(qFace), 1.12);
      const P = mixP(mixP(at, hero, go), tier, kt); P.p.z += 1.2 * Math.sin(PI * kt); P.p.y += 1.1 * Math.sin(PI * kt); slc.position.copy(P.p); slc.quaternion.copy(P.q); slc.scale.setScalar(P.s);
    }
    pod.position.y = lerp(-12.5, 0, esin(prog(t, 10.7, 11.6))); pod.visible = t > 10.7;
    for (const i of items) {
      const q = t - i.t0; i.g.visible = q > 0; const s = eout(prog(q, 0, .24)), f = .26, h = q < f ? 1.5 * (1 - (q / f) ** 2) : q < f + .3 ? .3 * 4 * ((q - f) / .3) * (1 - (q - f) / .3) : q < f + .5 ? .07 * 4 * ((q - f - .3) / .2) * (1 - (q - f - .3) / .2) : 0;
      const sq = .16 * smooth(f - .03, f + .05, q) * (1 - smooth(f + .05, f + .18, q)) + .08 * smooth(f + .27, f + .34, q) * (1 - smooth(f + .34, f + .5, q)) - .06 * smooth(0, .1, q) * (1 - smooth(f - .08, f + .02, q));
      i.g.position.set(i.at.x, i.at.y + Math.max(0, h), i.at.z); i.g.scale.set(Math.max(1e-3, s * (1 + sq * .55)), Math.max(1e-3, s * (1 - sq)), Math.max(1e-3, s * (1 + sq * .55))); i.g.rotation.y = .06 * Math.sin((t - i.t0) * 1.3) * smooth(.5, 1.2, q); i.b.visible = q > 0; const bs = s * (1 - h * .3); i.b.scale.set(i.b.userData.w * bs + .001, i.b.userData.d * bs + .001, 1);
    }
  }

  // ==================== 3: strawberry section ====================
  const S3 = stage({ rim: '#FF7BD0', rimDir: [.75, .45, -.2], box: '#FFF4EC', key: 3.2, keyC: '#FFF0E0', fill: .7, sky: '#FFB4DC', ground: '#5A1240', rimL: 2.8, kick: '#B06CFF' });
  const bg3 = backdrop({ top: '#5A0C48', mid: '#7A1056', low: '#2E0A34', glow: '#B02A7A', bokeh: '#FF9AD8', at: [.5, .49], amt: .42, seed: 8.6 });
  const M3 = berryMats(S3), big = new THREE.Group(), fr = berryPart(S3, M3, 'front'), bk = berryPart(S3, M3, 'back'), mSec = makeMat(S3, 'section', { tint: .8, rough: 1, env: .45, gloss: .06, soft: .25, rim: 0, sss: .1, sssRim: 0, map: section.map, relief: section.relief, bump: 2.4, side: THREE.DoubleSide });
  const f1 = mesh(B.face, mSec), f2 = mesh(B.face, mSec); fr.add(f1); bk.add(f2); big.add(fr, bk); big.scale.setScalar(3.45);
  const airD = (() => { const RR = rng(41), o = []; for (let i = 0; i < 9; i++) o.push({ x: (RR() - .5) * 10, y: RR() * 13, z: -4 + RR() * 7, s: .06 + .09 * RR(), v: .12 + RR() * .25 }); return o; })(), air = inst(new THREE.SphereGeometry(1, 16, 12), dropMat('#C2287A'), airD.map(() => new THREE.Matrix4()));
  S3.scene.add(bg3, big, air); const mm = new THREE.Matrix4();
  function berry(t) {
    setCam(.09, lerp(1.04, .97, esin(prog(t, 13.85, 19.05)))); bg3.material.uniforms.t.value = t;
    airD.forEach((d, i) => { const x = d.x; mm.makeScale(d.s, d.s * 1.08, d.s).setPosition(Math.abs(x) < 3.4 ? x + Math.sign(x) * 2.2 : x, ((d.y + d.v * (t - 13)) % 13) - 6.5, d.z); air.setMatrixAt(i, mm); }); air.instanceMatrix.needsUpdate = true;
    const [a, b] = TL.cues.cut, k = prog(t, a, b), spin = Math.pow(1 - prog(t, 12.6, a + .1), 1.7), after = smooth(b - .5, b + .6, t);
    big.position.set(0, .1 + .07 * Math.sin((t - 13.8) * 1.5), 0); big.rotation.set(.04 + .03 * Math.sin(t * .9), -2.9 * spin + .1 * Math.sin((t - 17.2) * 1.1) * after - .1 * smooth(a - .4, a + .5, t), .06 * Math.sin((t - 13.8) * .8));
    const z = esin(clamp(k / .45)), x = Math.pow(clamp((k - .16) / .84), 2) * (1.6 - .6 * clamp((k - .16) / .84)); fr.position.set(3.1 * x, -.12 * x, .5 * z); fr.rotation.set(0, .9 * x, -.22 * x); fr.visible = k < 1; f1.visible = f2.visible = k > 0;
  }

  let cur = S1;
  function update(t) { if (t < 5.6) { cur = S1; hook(t); } else if (t < 14) { cur = S2; seeds(t); } else { cur = S3; berry(t); } cur.scene.updateMatrixWorld(true); }
  update(0);
  return { get scene() { return cur.scene; }, camera: cam, update };
}
