// Blood vessel fly-through (t 8.1-12.9). Octopus vessel first, then a split screen: octopus | human.
// Both vessels live in one scene. Every material shifts its own clip-space position (its half's vanishing point)
// and discards pixels beyond the divider, so each half is a complete, centred vessel seen by the same camera.
import { THREE, W, H, PI, TAU, clamp, lerp, prog, eio, esin, eout, env, rng, beat, TL } from './core.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const FOV = 65, TANV = Math.tan(FOV / 2 * PI / 180), R = 5.0, FAR = 58;
const HERO_D = 9, HERO_R = 1.85, CLEAR = 2.62;       // hero distance and size; passing bodies bend around it
const smooth = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };

// ---------- baked, tileable textures ----------
function wallTexture(N = 512) { // flat, elongated lining cells: rg = slope, b = height, a = soft nucleus
  const r = rng(77), gx = 7, gy = 4, pts = [];
  for (let j = 0; j < gy; j++) for (let i = 0; i < gx; i++) pts.push([(i + 0.5 + (j % 2) * 0.5 + (r() - 0.5) * 0.55) / gx, (j + 0.5 + (r() - 0.5) * 0.6) / gy]);
  const h = new Float32Array(N * N), nu = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N + 0.012 * Math.sin(TAU * y / N * 3), v = y / N; let a = 9, b = 9;
    for (const p of pts) { let dx = Math.abs(u - p[0]) % 1, dy = Math.abs(v - p[1]) % 1; dx = Math.min(dx, 1 - dx) * gx; dy = Math.min(dy, 1 - dy) * gy; const d = Math.sqrt(dx * dx + dy * dy); if (d < a) { b = a; a = d; } else if (d < b) b = d; }
    const e = 1 - Math.exp(-(b - a) * 3.2); h[y * N + x] = e * 0.8 + 0.3 * Math.exp(-a * a * 5); nu[y * N + x] = Math.exp(-a * a * 16);
  }
  for (let pass = 0; pass < 6; pass++) { const c = h.slice(), k = 7, ax = pass % 2 ? N : 1; // tileable box blurs: soft, pillowy tissue
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let q = 0; for (let j = -k; j <= k; j++) q += ax === 1 ? c[y * N + (x + j + N) % N] : c[((y + j + N) % N) * N + x]; h[y * N + x] = q / (2 * k + 1); } }
  const D = new Uint8Array(N * N * 4), at = (x, y) => h[((y + N) % N) * N + (x + N) % N];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, sx = (at(x + 2, y) - at(x - 2, y)) * 9, sy = (at(x, y + 2) - at(x, y - 2)) * 9;
    D[i * 4] = clamp(sx * 0.5 + 0.5) * 255; D[i * 4 + 1] = clamp(sy * 0.5 + 0.5) * 255; D[i * 4 + 2] = clamp(h[i]) * 255; D[i * 4 + 3] = clamp(nu[i]) * 255;
  }
  return tex(D, N);
}
function hazeTexture(N = 256) { // tileable soft noise in r (large) and g (fine)
  const r = rng(5), G = 64, g = new Float32Array(G * G).map(() => r());
  const vn = (x, y, p) => { const i = Math.floor(x), j = Math.floor(y); let a = x - i, b = y - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); const q = (m, n) => g[((n % p + p) % p) * G + (m % p + p) % p]; return lerp(lerp(q(i, j), q(i + 1, j), a), lerp(q(i, j + 1), q(i + 1, j + 1), a), b); };
  const D = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const f = p0 => { let s = 0, a = 0.5, p = p0; for (let o = 0; o < 4; o++) { s += a * vn(x / N * p, y / N * p, p); p *= 2; a *= 0.5; } return s / 0.94; };
    const i = (y * N + x) * 4; D[i] = f(4) * 255; D[i + 1] = f(8) * 255; D[i + 3] = 255;
  }
  return tex(D, N);
}
function tex(D, N) { const t = new THREE.DataTexture(D, N, N, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 2; t.needsUpdate = true; return t; }

// ---------- smooth molecule surfaces: naive surface nets over a signed distance field ----------
function surfaceNets(sdf, b, n) { // b = half extents, n = cells along the longest axis
  const st = 2 * Math.max(...b) / n, nx = Math.ceil(2 * b[0] / st) + 1, ny = Math.ceil(2 * b[1] / st) + 1, nz = Math.ceil(2 * b[2] / st) + 1;
  const F = new Float32Array(nx * ny * nz), id = (i, j, k) => (k * ny + j) * nx + i;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) F[id(i, j, k)] = sdf(i * st - b[0], j * st - b[1], k * st - b[2]);
  const V = new Int32Array(F.length).fill(-1), pos = [], idx = [];
  const E = []; for (let a = 0; a < 8; a++) for (const m of [1, 2, 4]) if (!(a & m)) E.push([a, a | m]);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const c = []; let s = 0; for (let a = 0; a < 8; a++) { c[a] = F[id(i + (a & 1), j + (a >> 1 & 1), k + (a >> 2))]; if (c[a] < 0) s++; }
    if (!s || s === 8) continue;
    let x = 0, y = 0, z = 0, m = 0;
    for (const [p, q] of E) if ((c[p] < 0) !== (c[q] < 0)) { const w = c[p] / (c[p] - c[q]); x += lerp(p & 1, q & 1, w); y += lerp(p >> 1 & 1, q >> 1 & 1, w); z += lerp(p >> 2, q >> 2, w); m++; }
    V[id(i, j, k)] = pos.length / 3; pos.push((i + x / m) * st - b[0], (j + y / m) * st - b[1], (k + z / m) * st - b[2]);
  }
  const quad = (a, b2, c, d, f) => { if (f) idx.push(a, b2, c, a, c, d); else idx.push(a, c, b2, a, d, c); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const f = F[id(i, j, k)] < 0;
    if (f !== F[id(i + 1, j, k)] < 0) quad(V[id(i, j - 1, k - 1)], V[id(i, j, k - 1)], V[id(i, j, k)], V[id(i, j - 1, k)], f);
    if (f !== F[id(i, j + 1, k)] < 0) quad(V[id(i - 1, j, k - 1)], V[id(i - 1, j, k)], V[id(i, j, k)], V[id(i, j, k - 1)], f);
    if (f !== F[id(i, j, k + 1)] < 0) quad(V[id(i - 1, j - 1, k)], V[id(i, j - 1, k)], V[id(i, j, k)], V[id(i - 1, j, k)], f);
  }
  const N = new Float32Array(pos.length), A = new Float32Array(pos.length / 3), e = 0.012;
  for (let v = 0; v < A.length; v++) {
    const [x, y, z] = [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]];
    let a = sdf(x + e, y, z) - sdf(x - e, y, z), b2 = sdf(x, y + e, z) - sdf(x, y - e, z), c = sdf(x, y, z + e) - sdf(x, y, z - e); const l = Math.hypot(a, b2, c) || 1; a /= l; b2 /= l; c /= l;
    N[v * 3] = a; N[v * 3 + 1] = b2; N[v * 3 + 2] = c;
    let o = 0; for (const [h, w] of [[0.07, 3.2], [0.17, 1.6], [0.36, 0.8]]) o += Math.max(0, h - sdf(x + a * h, y + b2 * h, z + c * h)) * w; A[v] = Math.exp(-1.35 * o);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setIndex(idx);
  return tag(g, 0, A);
}
function tag(g, kind, ao) { // kind: 0 protein, 1 metal atom, 2 haem plate
  const n = g.attributes.position.count, a = new Float32Array(n * 2); for (let i = 0; i < n; i++) { a[i * 2] = kind; a[i * 2 + 1] = ao ? ao[i] : 1; }
  g.deleteAttribute('uv'); g.setAttribute('aK', new THREE.BufferAttribute(a, 2)); return g;
}
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
function blobSdf(balls, pits, k, bump) {
  return (x, y, z) => {
    let s = 0; for (const b of balls) { const d = Math.hypot(x - b[0], y - b[1], z - b[2]) - b[3]; if (d < k * 9) s += Math.exp(-d / k); }
    let d = s > 1e-9 ? -k * Math.log(s) : k * 9;
    if (bump) d += bump * (Math.sin(x * 11 + 1.3 * Math.sin(y * 7)) * Math.sin(y * 12 + 1.1 * Math.sin(z * 8)) * Math.sin(z * 11 + 1.7 + Math.sin(x * 6)));
    for (const p of pits) { const q = p[3] - Math.hypot(x - p[0], y - p[1], z - p[2]), m = 0.05, h = clamp(0.5 + 0.5 * (q - d) / m); d = lerp(d, q, h) + m * h * (1 - h); }
    return d;
  };
}
function haemocyanin(n, seg) { // hollow ten-part barrel, a pair of copper atoms in each pocket (axis = y, radius about 1)
  const balls = [], pits = [], atoms = [], spots = [];
  for (let i = 0; i < 10; i++) for (const s of [1, -1]) {
    const a = (i + (s > 0 ? 0 : 0.5)) / 10 * TAU, c = Math.cos(a), q = Math.sin(a), wob = i % 2 ? 0.02 : -0.02;
    balls.push([c * (0.70 + wob), s * 0.27, q * (0.70 + wob), 0.262]);
    { const a2 = a + PI / 10; balls.push([Math.cos(a2) * 0.76, s * 0.10, Math.sin(a2) * 0.76, 0.17], [Math.cos(a2) * 0.60, s * 0.33, Math.sin(a2) * 0.60, 0.15]); }
    const dir = v3(c * 0.62, s * 0.8, q * 0.62).normalize(), m = v3(c * 0.70, s * 0.27, q * 0.70).addScaledVector(dir, 0.285), tan = v3(-q, 0, c);
    pits.push([m.x, m.y, m.z, 0.155]);
    for (const e of [-1, 1]) atoms.push(m.clone().addScaledVector(dir, -0.075).addScaledVector(tan, e * 0.064));
    if (s > 0) spots.push({ p: m.clone().addScaledVector(dir, -0.02).addScaledVector(tan, -0.075), n: dir });
  }
  for (let i = 0; i < 5; i++) { const a = (i + 0.25) / 5 * TAU; balls.push([Math.cos(a) * 0.5, 0, Math.sin(a) * 0.5, 0.17]); }
  const parts = [surfaceNets(blobSdf(balls, pits, 0.027, n > 60 ? 0.016 : 0), [1.12, 0.7, 1.12], n)];
  for (const p of atoms) parts.push(tag(new THREE.SphereGeometry(0.07, seg, seg >> 1).translate(p.x, p.y, p.z), 1));
  return { geo: merge(parts), spots };
}
function haemoglobin(n) { // four globular units, each with a flat haem plate holding one iron atom
  const balls = [], pits = [], parts = [], spots = [], r = rng(31);
  for (const [sx, sy] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
    const c = v3(sx * 0.405, sy * 0.40, sx * sy * 0.10); balls.push([c.x, c.y, c.z, 0.36]);
    for (let i = 0; i < 11; i++) { const y = 1 - 2 * (i + 0.5) / 11, a = i * 2.39996 + sx + sy * 2, q = Math.sqrt(1 - y * y), rr = 0.31; balls.push([c.x + Math.cos(a) * q * rr, c.y + y * rr, c.z + Math.sin(a) * q * rr, 0.15 + r() * 0.05]); }
    const dir = v3(sx * 0.22, sy * 0.2, 1).normalize(), m = c.clone().addScaledVector(dir, 0.54); pits.push([m.x, m.y, m.z, 0.285]);
    const f = m.clone().addScaledVector(dir, -0.09), qn = new THREE.Quaternion().setFromUnitVectors(v3(0, 0, 1), dir);
    const put = (g, k) => parts.push(tag(g.applyQuaternion(qn).translate(f.x, f.y, f.z), k));
    put(new THREE.SphereGeometry(0.17, 32, 16).scale(1, 1, 0.2), 2);
    for (let i = 0; i < 4; i++) { const q = i * PI / 2 + 0.78; put(new THREE.SphereGeometry(0.098, 28, 18).scale(1, 1, 0.5).translate(Math.cos(q) * 0.15, Math.sin(q) * 0.15, 0.01), 2); }
    put(new THREE.SphereGeometry(0.128, 40, 24).translate(0, 0, 0.075), 1);
    spots.push({ p: f.clone().addScaledVector(dir, 0.15).add(v3(-0.05, 0.07, 0)), n: dir });
  }
  balls.push([0, 0, 0, 0.3]);
  parts.unshift(surfaceNets(blobSdf(balls, pits, 0.04, 0.012), [1.15, 1.15, 0.85], n));
  return { geo: merge(parts), spots };
}
const merge = parts => mergeGeometries(parts.map(g => g.index ? g : g)); // every part is indexed with position, normal, aK
function redCell(seg) { // measured resting shape (Evans and Fung), radius 1
  const P = [], half = r2 => 0.5 * Math.sqrt(Math.max(0, 1 - r2)) * (0.207 + 2.003 * r2 - 1.123 * r2 * r2), n = seg;
  for (let i = 0; i <= 2 * n; i++) { const a = PI * i / (2 * n), r = Math.sin(a); P.push(new THREE.Vector2(r, -Math.sign(Math.cos(a)) * half(r * r) * 1.12)); }
  P[0].x = P[2 * n].x = 1e-4; const g = new THREE.LatheGeometry(P, seg * 2), p = g.attributes.position, N = g.attributes.normal, w = v3();
  for (let i = 0; i < p.count; i++) { // exact normals, so the dimple stays smooth right to its centre
    const x = p.getX(i), z = p.getZ(i), q = Math.min(Math.hypot(x, z), 0.9995), e = 4e-4, sl = 1.12 * (half((q + e) ** 2) - half(Math.max(0, q - e) ** 2)) / (2 * e), l = Math.hypot(x, z) || 1;
    if (Math.hypot(x, z) > 0.9995) w.set(x, 0, z); else w.set(-sl * x / l, Math.sign(p.getY(i)) || 1, -sl * z / l); w.normalize(); N.setXYZ(i, w.x, w.y, w.z);
  }
  return tag(g, 0);
}

// ---------- shared shader code ----------
const S = (typeof window !== 'undefined' && window.SCALE) || 1;
const COMMON = /* glsl */`
uniform vec4 uMask; uniform vec3 uDeep, uGlowC; uniform vec4 uGlow;
const vec2 RES = vec2(${(W * S).toFixed(1)}, ${(H * S).toFixed(1)});
vec2 scr(){ return gl_FragCoord.xy / RES * 2. - 1.; }
void sideMask(){ float x = gl_FragCoord.x / RES.x; if (x < uMask.x || x > uMask.y) discard; }
vec3 airCol(vec2 p){ vec2 q = (p - uGlow.xy) * vec2(.5625, 1.); float r = dot(q, q); return uDeep + uGlowC * (exp(-r * 13.) * .8 + exp(-r * 3.2) * .3) * uGlow.z; }
float calm(vec2 p){ return (1. - .62 * smoothstep(.3, .62, p.y)) * (1. - .5 * smoothstep(-.18, -.5, p.y)); }  // keeps text areas quiet
vec3 air(vec3 c, float d){ vec2 p = scr(); float f = 1. - exp(-pow(max(d - 5., 0.) * uGlow.w, 1.4)); return mix(c, airCol(p), f) * calm(p); }
`;
const VIEW = 'gl_Position.xy = gl_Position.xy * uView.z + uView.xy * gl_Position.w;';
const PATH = /* glsl */`uniform vec4 uBend; vec2 bend(float d){ float k = max(d, 0.) / 40.; return uBend.xy * k * k; }`;

export function makeVessel({ envMap }) {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV, W / H, 0.1, 120);
  const key = new THREE.DirectionalLight(0xffffff, 2.3); key.position.set(-3, 5, 5);
  const fill = new THREE.DirectionalLight(0xbfd4ff, 0.7); fill.position.set(4, -3, 3);
  scene.add(key, fill);
  const wallT = wallTexture(), hazeT = hazeTexture(), wheel = new THREE.PlaneGeometry(1, 1);
  const col = (r, g, b) => new THREE.Color().setRGB(r, g, b);

  // ---------- one vessel (side) ----------
  function makeSide(o) {
    const g = new THREE.Group(); scene.add(g);
    const U = { uView: { value: v3(0, 0, 1) }, uMask: { value: new THREE.Vector4(0, 1, 0, 0) }, uDeep: { value: o.deep }, uGlowC: { value: o.glow }, uGlow: { value: new THREE.Vector4(0, 0, 1, 0.036) }, uBend: { value: new THREE.Vector4() }, uS: { value: 0 }, uT: { value: 0 }, uBps: { value: TL.bps } };
    const add = (geo, mat, order = 0) => { const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = order; g.add(m); return m; };

    // wall
    const tube = new THREE.CylinderGeometry(1, 1, 1, 112, 150, true);
    const wall = new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { ...U, tW: { value: wallT }, tH: { value: hazeT }, cA: { value: o.wallA }, cB: { value: o.wallB }, cT: { value: o.wallT } },
      vertexShader: `uniform vec3 uView; uniform float uS, uT, uBps; ${PATH} varying vec3 vP, vN, vTa; varying vec2 vU; varying float vD, vPu;
        float pul(float d){ float p = fract((uT - (${FAR.toFixed(1)} - d) * .012) * uBps); return exp(-p * 5.) * min(1., p * 12.); }
        vec3 pt(float a, float d){ float s = uS - d; // folds travel with the wall
          float f = .5 + .5 * sin(s * .95 + .9 * sin(a * 2. + 1.) + .5 * sin(a * 3. - s * .2)); float r = ${R.toFixed(2)} + .3 * sin(a * 3. + s * .21) * sin(s * .17 + 1.) + .16 * sin(a * 5. - s * .33 + 2.) + .12 - .5 * f * f * f + .3 * pul(d);
          return vec3(vec2(cos(a), sin(a)) * r + bend(d), -d); }
        void main(){ float a = uv.x * 6.2831853, d = pow(1. - uv.y, 1.7) * ${FAR.toFixed(1)}; vec3 p = pt(a, d), pa = pt(a + .02, d) - p, pd = pt(a, d + .08) - p;
          vN = normalize(cross(pa, pd)); if (dot(vN.xy, p.xy - bend(d)) > 0.) vN = -vN; vTa = normalize(pa); vP = p; vU = vec2(uv.x * 4., (d - uS) * .085); vD = d; vPu = pul(d);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); ${VIEW} }`,
      fragmentShader: `${COMMON} uniform sampler2D tW, tH; uniform vec3 cA, cB, cT; varying vec3 vP, vN, vTa; varying vec2 vU; varying float vD, vPu;
        void main(){ sideMask(); vec4 w = texture2D(tW, vU); vec4 h = texture2D(tH, vU * vec2(1., 1.) * .75 + .3); float near = exp(-vD * .02);
          vec3 T = normalize(vTa), Z = vec3(0., 0., -1.), N = normalize(normalize(vN) - (T * (w.r - .5) + Z * (w.g - .5)) * .66 * near);
          vec3 V = normalize(-vP), L1 = normalize(vec3(0., 1.2, -vD - 9.) - vP), L2 = normalize(vec3(-2., 3., -vD + 5.) - vP);
          float d1 = max(dot(N, L1), 0.), d2 = max(dot(N, L2) * .7 + .3, 0.);
          vec3 base = mix(cA, cB, smoothstep(.3, .75, h.r) * .75 + w.b * .25) * (.7 + .3 * w.b);
          vec3 c = base * (d1 * 1.7 + d2 * .5 + .06);
          c += cT * (pow(1. - max(dot(N, V), 0.), 2.) * .22 + w.a * .12 + smoothstep(.45, .8, h.g) * .3 + .05) * (.75 + .9 * vPu);        // light glowing through the tissue
          c += (cT * .8 + .12) * (pow(max(dot(N, normalize(L1 + V)), 0.), 34.) * .9 + pow(max(dot(N, normalize(L2 + V)), 0.), 70.) * .5); // wet sheen
          gl_FragColor = vec4(air(c, vD), 1.); }` });
    add(tube, wall, 2); // after the bodies, so hidden wall is never shaded

    // far end: pure glow
    add(new THREE.PlaneGeometry(400, 400).translate(0, 0, -FAR - 1), new THREE.ShaderMaterial({ uniforms: U, vertexShader: `uniform vec3 uView; void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); ${VIEW} }`, fragmentShader: `${COMMON} void main(){ sideMask(); vec2 p = scr(); gl_FragColor = vec4(airCol(p) * calm(p), 1.); }` }), 2.5);

    // flowing haze: a soft inner shell with two layers of drifting streaks
    for (const [r, k, sp] of [[3.5, 0.62, 1.12]]) add(new THREE.CylinderGeometry(1, 1, 1, 48, 60, true), new THREE.ShaderMaterial({ side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...U, tH: { value: hazeT } },
      vertexShader: `uniform vec3 uView; uniform float uS; ${PATH} varying vec2 vU; varying float vD; void main(){ float a = uv.x * 6.2831853, d = 3. + pow(1. - uv.y, 1.5) * 50.; vD = d; vU = vec2(uv.x * 3., (d - uS * ${sp.toFixed(2)}) * .035 + ${r.toFixed(1)}); gl_Position = projectionMatrix * modelViewMatrix * vec4(vec2(cos(a), sin(a)) * ${r.toFixed(2)} + bend(d), -d, 1.); ${VIEW} }`,
      fragmentShader: `${COMMON} uniform sampler2D tH; uniform float uS; varying vec2 vU; varying float vD; void main(){ sideMask(); float n = texture2D(tH, vU).r, m = texture2D(tH, vU * vec2(2., 1.6) + vec2(.37, -uS * .012)).g; float a = smoothstep(.42, .85, n * .65 + m * .4) * smoothstep(4., 13., vD) * (1. - smoothstep(28., 50., vD)); vec2 p = scr(); gl_FragColor = vec4(uGlowC * a * ${k.toFixed(2)} * calm(p), 1.); }` }), 3);

    // bodies: protein, metal and red cells share one patched material
    const bodyMat = p => {
      const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.24, metalness: 0, envMap, envMapIntensity: 0.5 });
      m.onBeforeCompile = sh => {
        Object.assign(sh.uniforms, U, { cP: { value: p.color }, cR: { value: p.rim }, cM: { value: o.metal }, cH: { value: col(0.30, 0.006, 0.03) }, uM: { value: new THREE.Vector4(o.metalRough, o.metalGlow, p.dish ? 1 : 0, 0) } });
        sh.vertexShader = 'uniform vec3 uView; attribute vec2 aK; varying vec2 vK; varying vec3 vO;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>\n vK = aK; vO = position; ${VIEW}`);
        sh.fragmentShader = `varying vec2 vK; varying vec3 vO; uniform vec3 cP, cR, cM, cH; uniform vec4 uM; ${COMMON}\n` + sh.fragmentShader
          .replace('#include <clipping_planes_fragment>', 'sideMask(); float kM = step(.5, vK.x) * step(vK.x, 1.5), kH = step(1.5, vK.x);')
          .replace('#include <color_fragment>', 'diffuseColor.rgb = mix(mix(cP, cM, kM), cH, kH); if (uM.z > .5) diffuseColor.rgb *= .5 + .5 * smoothstep(.1, .8, length(vO.xz));')
          .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(roughness, uM.x, kM), .4, kH);')
          .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = kM;')
          .replace('#include <emissivemap_fragment>', `float fr = 1. - abs(dot(normal, normalize(vViewPosition)));
            totalEmissiveRadiance = mix(cP * (.10 + .16 * vK.y) + cR * (pow(fr, 2.6) * 1.0 + .06), cM * uM.y * (.25 + fr), kM) * (1. - kH) + kH * cH * .5;`)
          .replace('#include <aomap_fragment>', 'reflectedLight.directDiffuse *= mix(.35, 1., vK.y); reflectedLight.directSpecular *= vK.y; reflectedLight.indirectDiffuse *= vK.y; reflectedLight.indirectSpecular *= mix(vK.y, 2.6, kM); totalEmissiveRadiance *= vK.y;')
          .replace('#include <opaque_fragment>', 'outgoingLight = air(outgoingLight, vViewPosition.z);\n#include <opaque_fragment>');
      };
      m.customProgramCacheKey = () => 'vessel-body'; return m;
    };
    const hero = add(o.hero.geo, bodyMat(o.heroCol), 1);

    // passing bodies: spaced so none ever touch, all streaming at the same speed
    const r = rng(o.seed), items = [];
    for (let tries = 0; tries < 20000 && items.length < o.count; tries++) {
      const a = r() * TAU, q = Math.sqrt(r()) * 2.15, z = r() * FAR, s = o.size * (0.8 + r() * 0.35), up = (Math.sin(a) > 0.75 && r() < 0.6) || (Math.sin(a) < -0.85 && r() < 0.45); // thin out the text areas
      if (up) continue;
      const x = Math.cos(a) * q, y = Math.sin(a) * q; let ok = true; const qd = Math.sqrt(q * q + CLEAR * CLEAR), xd = Math.cos(a) * qd, yd = Math.sin(a) * qd;
      for (const b of items) { let dz = Math.abs(b.z - z); dz = Math.min(dz, FAR - dz); if (Math.min(Math.hypot(b.x - x, b.y - y, dz), Math.hypot(b.xd - xd, b.yd - yd, dz)) < (b.s + s) * 1.1) { ok = false; break; } }
      if (ok) items.push({ x, y, xd, yd, z, s, a, q, ax: v3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), ph: r() * TAU, w: (0.5 + r() * 0.7) * (r() < 0.5 ? -1 : 1) });
    }
    const fm = bodyMat(o.bodyCol), flows = o.body.map(geo => { const m = new THREE.InstancedMesh(geo, fm, items.length); m.frustumCulled = false; g.add(m); return m; }); // near and far detail

    // plasma specks
    const np = 420, pp = new Float32Array(np * 3), pr = new Float32Array(np * 2);
    for (let i = 0; i < np; i++) { const a = r() * TAU, q = 0.7 + Math.sqrt(r()) * 3.6; pp.set([Math.cos(a) * q, Math.sin(a) * q, r() * FAR], i * 3); pr.set([0.4 + r() * r() * 1.5, r()], i * 2); }
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pp, 3)); pg.setAttribute('aR', new THREE.BufferAttribute(pr, 2));
    const pts = new THREE.Points(pg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...U, cS: { value: o.speck } },
      vertexShader: `uniform vec3 uView; uniform float uS, uT; attribute vec2 aR; ${PATH} varying float vA; void main(){ float d = ${FAR.toFixed(1)} - mod(position.z + uS * 1.08, ${FAR.toFixed(1)}); vec2 q = position.xy + .12 * vec2(sin(uT * 1.3 + aR.y * 40.), cos(uT * 1.1 + aR.y * 60.));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(q + bend(d), -d, 1.); ${VIEW} float px = aR.x * .055 / max(d, .5) * ${(H * S / 2 / TANV).toFixed(1)} * uView.z; gl_PointSize = clamp(px, 1.2 * ${S.toFixed(2)}, ${(46 * S).toFixed(1)}); vA = smoothstep(1.5, 5., d) * (1. - smoothstep(30., 52., d)) * mix(.35, 1., smoothstep(4., 14., d)); }`,
      fragmentShader: `${COMMON} uniform vec3 cS; varying float vA; void main(){ sideMask(); float r = length(gl_PointCoord - .5) * 2., a = smoothstep(1., .1, r); gl_FragColor = vec4(cS * a * a * vA * calm(scr()), 1.); }` }));
    pts.frustumCulled = false; pts.renderOrder = 4; g.add(pts);

    // star glints on the metal atoms
    const gl = o.hero.spots.map((s, i) => { const m = add(wheel, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, uniforms: { ...U, uI: { value: 0 }, cS: { value: o.spark } },
      vertexShader: `uniform vec3 uView; varying vec2 q; void main(){ q = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); ${VIEW} }`,
      fragmentShader: `${COMMON} uniform float uI; uniform vec3 cS; varying vec2 q; void main(){ sideMask(); float r = length(q), s = exp(-abs(q.x) * 34.) * exp(-abs(q.y) * 5.) + exp(-abs(q.y) * 34.) * exp(-abs(q.x) * 5.); gl_FragColor = vec4(cS * (s * 1.5 + exp(-r * r * 110.) * 1.3 + exp(-r * r * 9.) * .1) * smoothstep(1., .5, r) * uI, 1.); }` }), 6); return { m, s, i }; });

    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = v3(), Sc = v3(), wn = v3();
    function update(t, cx, cy, zoom, lo, hi, pose) {
      g.visible = hi > lo; if (!g.visible) return;
      const s = travel(t), b = beat(t);
      U.uView.value.set(cx / W * 2 - 1, 1 - cy / H * 2, zoom); U.uMask.value.set(lo / W, hi / W, 0, 0); U.uS.value = s; U.uT.value = t;
      const bx = o.dir * (3.2 + 0.7 * Math.sin(t * 0.5)), by = 3.4 + 0.5 * Math.sin(t * 0.7); U.uBend.value.set(bx, by, 0, 0);
      const f = 40, e = (f / 40) ** 2; // project the far end of the bend: that is where the light comes from
      U.uGlow.value.set(U.uView.value.x + bx * e / f / TANV / (W / H) * zoom, U.uView.value.y + by * e / f / TANV * zoom, 1 + 0.28 * b, 0.036);
      const n = [0, 0], hw = Math.max(hi - cx, cx - lo) / (W / 2) * TANV * (W / H) / zoom, hh = 1.1 * TANV / zoom;
      items.forEach(it => {
        const d = FAR - 1 - ((it.z + s) % FAR + FAR) % FAR, k = smooth(27, 12, d), q = Math.sqrt(it.q * it.q + CLEAR * CLEAR * k), z = d / 40, bz = d > 0 ? z * z : 0;
        P.set(Math.cos(it.a) * q + bx * bz, Math.sin(it.a) * q + by * bz, -d); if (d < 1.5 || Math.abs(P.x) - it.s * 1.6 > hw * (d + 1) || Math.abs(P.y) - it.s * 1.6 > hh * (d + 1)) return; // out of frame
        const lod = d < 19 ? 0 : 1; Q.setFromAxisAngle(it.ax, it.ph + it.w * (t - 8)); M.compose(P, Q, Sc.setScalar(it.s)); flows[lod].setMatrixAt(n[lod]++, M);
      });
      flows.forEach((f, i) => { f.count = n[i]; f.visible = n[i] > 0; f.instanceMatrix.needsUpdate = true; });
      hero.position.copy(pose.p); hero.rotation.set(pose.rx, pose.ry, pose.rz); hero.scale.setScalar(HERO_R * pose.s * (1 + 0.012 * b)); hero.updateMatrixWorld();
      for (const { m, s: sp, i } of gl) {
        wn.copy(sp.n).applyEuler(hero.rotation); m.position.copy(sp.p).applyMatrix4(hero.matrixWorld);
        const face = smooth(0.25, 0.7, wn.z), I = pose.glint(i) * face; m.visible = I > 0.01; m.scale.setScalar(o.sparkSize * (0.55 + 0.45 * I)); m.material.uniforms.uI.value = I;
      }
    }
    return { update };
  }

  // distance flown: a fast entry that settles, plus a surge on every heartbeat
  const surge = p => { const u = Math.sqrt(p); return u * u - u * Math.sin(TAU * u) / PI - (Math.cos(TAU * u) - 1) / (2 * PI * PI); };
  const travel = t => { const b = t * TL.bps, n = Math.floor(b); return 4.2 * (t - 8) + 10 * eout(prog(t, 7.9, 9.7)) + 2.1 * (n + surge(b - n) - 12); };

  const hcy = haemocyanin(104, 24), small = [haemocyanin(56, 16).geo, haemocyanin(26, 6).geo];
  const L = makeSide({ dir: -1, seed: 11, count: 52, size: 0.56, body: small, hero: hcy,
    deep: col(0.002, 0.016, 0.06), glow: col(0.05, 0.62, 1.6), wallA: col(0.010, 0.035, 0.20), wallB: col(0.012, 0.15, 0.42), wallT: col(0.01, 0.26, 0.62), speck: col(0.35, 1.1, 1.8),
    heroCol: { color: col(0.006, 0.12, 0.62), rim: col(0.14, 0.75, 1.5) }, bodyCol: { color: col(0.012, 0.15, 0.66), rim: col(0.08, 0.45, 1.0) },
    metal: col(1.0, 0.30, 0.085), metalRough: 0.2, metalGlow: 0.22, spark: col(1.9, 1.15, 0.6), sparkSize: 1.5 });
  const Rr = makeSide({ dir: 1, seed: 23, count: 78, size: 0.62, body: [redCell(28), redCell(10)], hero: haemoglobin(104),
    deep: col(0.030, 0.0015, 0.009), glow: col(1.0, 0.075, 0.085), wallA: col(0.11, 0.003, 0.020), wallB: col(0.27, 0.010, 0.028), wallT: col(0.33, 0.014, 0.026), speck: col(1.7, 0.75, 0.5),
    heroCol: { color: col(0.78, 0.020, 0.030), rim: col(1.6, 0.30, 0.26) }, bodyCol: { color: col(0.60, 0.010, 0.014), rim: col(1.1, 0.12, 0.08), dish: true },
    metal: col(0.17, 0.19, 0.23), metalRough: 0.2, metalGlow: 0.03, spark: col(1.3, 1.4, 1.6), sparkSize: 1.7 });

  // glowing divider, drawn straight in screen space
  const div = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uX: { value: 2 }, uI: { value: 0 }, uS: { value: 0 }, tH: { value: hazeT } },
    vertexShader: 'uniform float uX; varying vec2 q; void main(){ q = vec2(position.x * 90., position.y); gl_Position = vec4(uX + position.x * 90. / 540., position.y, 0., 1.); }',
    fragmentShader: `uniform float uI, uS; uniform sampler2D tH; varying vec2 q; void main(){ float n = texture2D(tH, vec2(.3, q.y * .5 - uS * .02)).r, e = (1. - .72 * smoothstep(.35, .6, q.y)) * (1. - .45 * smoothstep(-.3, -.6, q.y)), x = abs(q.x);
      vec3 c = vec3(1., .95, 1.) * smoothstep(3.6, 1.6, x) * 1.9 + mix(vec3(.15, .75, 1.6), vec3(1.6, .32, .22), smoothstep(-5., 5., q.x)) * (exp(-x * .13) * .55 + exp(-x * .045) * .16 * smoothstep(90., 50., x)) * (.6 + .8 * n);
      gl_FragColor = vec4(c * e * uI, 1.); }` }));
  div.frustumCulled = false; div.renderOrder = 10; scene.add(div);

  function update(t) {
    const k = eio(prog(t, 10.05, 11.0)), dx = lerp(W + 100, W / 2, k), cy = 900, zoom = lerp(1, 0.72, k);
    camera.position.set(0.10 * Math.sin(t * 0.9), 0.08 * Math.cos(t * 0.7), 0); camera.rotation.set(0, 0, 0.02 * Math.sin(t * 0.6)); camera.updateMatrixWorld();
    const near = eout(prog(t, 7.9, 9.35)), turn = esin(prog(t, 8.5, 9.5)), bob = Math.sin(t * 1.7) * 0.05, push = -0.5 * esin(prog(t, 10.2, 13));
    const tw = (t0, i, n) => { const a = (t - t0 - i * 0.05); return Math.max(0, a) < 0.9 && a > 0 ? Math.sin(PI * Math.pow(a / 0.9, 0.6)) : 0.22 * smooth(0, 0.6, a - 0.9) * (0.5 + 0.5 * Math.sin(t * 2.3 + i * 2.1)) * (n || 1); };
    L.update(t, lerp(W / 2, 290, k), cy, zoom, 0, Math.min(dx, W), {
      p: v3(camera.position.x, camera.position.y + bob, -lerp(34, HERO_D, near) - push), s: 1, rx: lerp(-0.25, 0.92, turn) + 0.07 * Math.sin(t * 1.1), ry: t * 0.42 + 1.5 * turn, rz: lerp(0.5, 0.1, turn) + 0.05 * Math.sin(t * 0.8), glint: i => tw(9.15, i) });
    Rr.update(t, dx + 250, cy, 0.72, dx, W, {
      p: v3(camera.position.x, camera.position.y - bob, -HERO_D - push), s: 0.97, rx: 0.1 * Math.sin(t * 1.0), ry: -0.75 * (1 - esin(prog(t, 10.2, 11.5))) + 0.26 * Math.sin(t * 0.9 - 10), rz: 0.1 + 0.08 * Math.sin(t * 0.7), glint: i => tw(10.95, i * 2.5) });
    div.visible = k > 0 && dx < W + 95; div.material.uniforms.uX.value = dx / W * 2 - 1; div.material.uniforms.uI.value = 1 + 0.25 * beat(t); div.material.uniforms.uS.value = travel(t);
  }
  return { scene, camera, update };
}
