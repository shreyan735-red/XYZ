// Three close-up worlds: a banana blossom in a tropical garden (3.1-7.85), a strawberry's skin in macro (18.75-24.45), a fruit salad (24.15-30).
// Everything is a pure function of t. Each world is built the first time it is needed.
import { THREE, W, H, PI, TAU, clamp, lerp, prog, eio, esin, eout, eback, env, rng, cue, TL } from './core.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), D2R = PI / 180;
const smooth = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
const spline = pts => x => { // smooth curve through [x, y] points
  let i = 0; while (i < pts.length - 2 && x > pts[i + 1][0]) i++;
  const p = j => pts[clamp(j, 0, pts.length - 1)], [x1, y1] = p(i), [x2, y2] = p(i + 1), k = clamp((x - x1) / (x2 - x1)), h = x2 - x1;
  const m1 = i ? (y2 - p(i - 1)[1]) / (x2 - p(i - 1)[0]) : (y2 - y1) / h, m2 = i < pts.length - 2 ? (p(i + 2)[1] - y1) / (p(i + 2)[0] - x1) : (y2 - y1) / h, k2 = k * k, k3 = k2 * k;
  return (2 * k3 - 3 * k2 + 1) * y1 + (k3 - 2 * k2 + k) * h * m1 + (3 * k2 - 2 * k3) * y2 + (k3 - k2) * h * m2;
};
// camera and object keys: [from, to, ...values], eased and continuous
const keys = (t, K) => { let v = K[0].slice(2); for (const [a, b, ...q] of K) { if (t < a) break; const k = b === a ? 1 : esin(prog(t, a, b)); v = v.map((x, i) => lerp(x, q[i], k)); } return v; };

// ---------- textures ----------
let NT = null;
function noiseTex() { // R, G = tileable fbm; B, A = slope of R
  if (NT) return NT;
  const N = 256, d = new Float32Array(N * N * 4), h = new Uint16Array(N * N * 4), r = rng(41), G = Float32Array.from({ length: 256 * 256 }, () => r()), q = a => a * a * (3 - 2 * a);
  const pn = (x, y, p, s) => { const i = Math.floor(x), j = Math.floor(y), a = q(x - i), b = q(y - j), g = (m, n) => G[(((n % p) + s * 37) & 255) * 256 + (((m % p) + s * 91) & 255)]; return lerp(lerp(g(i, j), g(i + 1, j), a), lerp(g(i, j + 1), g(i + 1, j + 1), a), b); };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) for (let c = 0; c < 2; c++) { let s = 0, a = 0.5, p = 8; for (let o = 0; o < 5; o++) { s += a * pn(x / N * p, y / N * p, p, c * 5 + o + 1); a *= 0.5; p *= 2; } d[(y * N + x) * 4 + c] = s; }
  const at = (x, y) => d[(((y + N) % N) * N + ((x + N) % N)) * 4], k = N / 16;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const o = (y * N + x) * 4; d[o + 2] = (at(x + 1, y) - at(x - 1, y)) * k; d[o + 3] = (at(x, y + 1) - at(x, y - 1)) * k; }
  for (let i = 0; i < d.length; i++) h[i] = THREE.DataUtils.toHalfFloat(d[i]);
  NT = new THREE.DataTexture(h, N, N, THREE.RGBAFormat, THREE.HalfFloatType); NT.wrapS = NT.wrapT = THREE.RepeatWrapping; NT.magFilter = THREE.LinearFilter; NT.minFilter = THREE.LinearMipmapLinearFilter; NT.generateMipmaps = true; NT.anisotropy = 4; NT.needsUpdate = true; return NT;
}
function canvas(w, h, f) { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); return c; }
function blurred(c, px) { return canvas(c.width, c.height, x => { x.filter = `blur(${px}px)`; x.drawImage(c, 0, 0); }); }
function ctex(c, rep = false) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; }

// ---------- materials ----------
const U = { uT: { value: 0 }, uN: { value: null }, uHz: { value: V3() }, uHk: { value: 0 } };
// Adds object / world varyings, colour, roughness, bump and glow snippets, plus depth haze, to a lit material.
function patch(mat, key, { un = {}, vh = '', vert = '', fh = '', color = '', rough = '', normal = '', emis = '', out = '', haze = true } = {}) {
  mat.customProgramCacheKey = () => 'garden-' + key; mat.fog = false;
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, un);
    s.vertexShader = `varying vec3 vO, vW, vGN; uniform float uT;\n${vh}\n` + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n vO = position;\n${vert}`).replace('#include <project_vertex>', `#include <project_vertex>
      { vec4 qp = vec4(transformed, 1.); vec3 qn = objectNormal;
      #ifdef USE_INSTANCING
        qp = instanceMatrix * qp; qn = mat3(instanceMatrix) * qn;
      #endif
      vW = (modelMatrix * qp).xyz; vGN = mat3(modelMatrix) * qn; }`);
    s.fragmentShader = `varying vec3 vO, vW, vGN; uniform float uT, uHk; uniform vec3 uHz; uniform sampler2D uN;\n${fh}\n` + s.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>\n vec3 gn = normalize(vGN) * (gl_FrontFacing ? 1. : -1.); vec3 vd = normalize(cameraPosition - vW); float fres = pow(1. - clamp(abs(dot(gn, vd)), 0., 1.), 3.);\n${color}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${rough}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${normal}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${emis}`)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>\n${out}\n${haze ? 'gl_FragColor.rgb = mix(gl_FragColor.rgb, uHz, 1. - exp(-max(0., distance(vW, cameraPosition) - uHk) * .06));' : ''}`);
  };
  return mat;
}
const SC = (typeof window !== 'undefined' && window.SCALE) || 1;
const phys = o => new THREE.MeshPhysicalMaterial(o);
const screenQuad = (fs, un, o = {}) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, ...o, uniforms: { ...U, ...un }, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: `varying vec2 u; uniform float uT; uniform sampler2D uN;\n${fs}` })); m.frustumCulled = false; m.renderOrder = o.order ?? -100; return m; };
function glowSprite(col, order = 5) { // soft additive halo that always faces the camera
  const m = new THREE.Sprite(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color(...col) }, k: { value: 0 } },
    vertexShader: 'varying vec2 u; void main(){ u = uv * 2. - 1.; vec4 p = modelViewMatrix * vec4(0., 0., 0., 1.); p.xy += position.xy * vec2(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz)); gl_Position = projectionMatrix * p; }',
    fragmentShader: 'varying vec2 u; uniform vec3 c; uniform float k; void main(){ float r = dot(u, u), e = max(0., 1. - r); gl_FragColor = vec4(c * k * (e * e * .35 + exp(-r * 9.) * .65) * e, 1.); }' })); m.renderOrder = order; m.frustumCulled = false; return m;
}

// ---------- geometry ----------
function gridGeo(nu, nv) { // nu x nv quads; positions and normals are filled by fillGrid
  const g = new THREE.BufferGeometry(), n = (nu + 1) * (nv + 1), uv = new Float32Array(n * 2), I = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const o = (j * (nu + 1) + i) * 2; uv[o] = i / nu; uv[o + 1] = j / nv; }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + nu + 1; I.push(a, a + 1, b, b, a + 1, b + 1); }
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(I); g.userData = { nu, nv }; return g;
}
function fillGrid(g, f, { wrapU = false, flip = 1 } = {}) { // f(u, v, out) -> point; normals from central differences on the grid
  const { nu, nv } = g.userData, P = g.attributes.position.array, N = g.attributes.normal.array, w = nu + 1, p = V3();
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { f(i / nu, j / nv, p); const o = (j * w + i) * 3; P[o] = p.x; P[o + 1] = p.y; P[o + 2] = p.z; }
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    let i0 = i - 1, i1 = i + 1; if (wrapU) { if (i0 < 0) i0 = nu - 1; if (i1 > nu) i1 = 1; } else { i0 = Math.max(0, i0); i1 = Math.min(nu, i1); }
    const a = (j * w + i0) * 3, b = (j * w + i1) * 3, c = (Math.max(0, j - 1) * w + i) * 3, d = (Math.min(nv, j + 1) * w + i) * 3;
    const ax = P[b] - P[a], ay = P[b + 1] - P[a + 1], az = P[b + 2] - P[a + 2], bx = P[d] - P[c], by = P[d + 1] - P[c + 1], bz = P[d + 2] - P[c + 2];
    let x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx; const l = Math.hypot(x, y, z) || 1, o = (j * w + i) * 3; N[o] = flip * x / l; N[o + 1] = flip * y / l; N[o + 2] = flip * z / l;
  }
  g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true; return g;
}
const paint = (g, f) => { const n = g.attributes.position.count, a = new Float32Array(n * 3), p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < n; i++) { const c = f(u ? u.getX(i) : 0, u ? u.getY(i) : 0, p.getX(i), p.getY(i), p.getZ(i)); a.set(c, i * 3); } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
const rgb = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; }, mix3 = (a, b, k) => a.map((x, i) => lerp(x, b[i], k));
function tube(pts, rad, seg = 8, n = 20) { const c = new THREE.CatmullRomCurve3(pts), P = c.getPoints(n), T = V3(), S = V3(0.123, 0.4, 1).normalize(), B = V3(), fr = []; for (let i = 0; i <= n; i++) { T.subVectors(P[Math.min(n, i + 1)], P[Math.max(0, i - 1)]).normalize(); S.addScaledVector(T, -S.dot(T)).normalize(); B.crossVectors(T, S); fr.push([S.clone(), B.clone()]); }
  return fillGrid(gridGeo(seg, n), (u, v, o) => { const i = Math.round(v * n), a = u * TAU, r = rad(v); o.copy(P[i]).addScaledVector(fr[i][0], Math.cos(a) * r).addScaledVector(fr[i][1], Math.sin(a) * r); }, { wrapU: true }); }

// =====================================================================================================================
// 1. Banana blossom. The stalk hangs down the y axis, the bud points down, flowers sit under a lifting bract.
// =====================================================================================================================
function leafCanvas(seed, w = 384, h = 1024) { // a banana leaf lit from behind: midrib, parallel veins, torn edges
  const r = rng(seed), half = v => (w / 2 - 14) * Math.pow(Math.sin(PI * (0.03 + 0.94 * v)), 0.55), cx = w / 2, sl = 74;
  return canvas(w, h, x => {
    x.save(); x.beginPath(); for (let i = 0; i <= 80; i++) x.lineTo(cx + half(i / 80), 12 + (h - 24) * i / 80); for (let i = 80; i >= 0; i--) x.lineTo(cx - half(i / 80), 12 + (h - 24) * i / 80); x.closePath(); x.clip();
    x.fillStyle = '#3d7a1c'; x.fillRect(0, 0, w, h);
    for (const s of [-1, 1]) for (let i = -8; i < 150; i++) { // panels between veins, each a slightly different green
      const y = i / 140 * h, dy = h / 140 * 1.35, k = r(), g = x.createLinearGradient(cx, 0, cx + s * w / 2, 0);
      g.addColorStop(0, `hsl(${74 + k * 10},${70 + k * 12}%,${46 + k * 10}%)`); g.addColorStop(0.5, `hsl(${88 + k * 12},${66 + k * 14}%,${32 + k * 10}%)`); g.addColorStop(1, `hsl(${98 + k * 14},62%,${20 + k * 9}%)`);
      x.fillStyle = g; x.beginPath(); x.moveTo(cx, y); x.quadraticCurveTo(cx + s * w * 0.3, y - sl * 0.25, cx + s * w / 2, y - sl); x.lineTo(cx + s * w / 2, y - sl + dy); x.quadraticCurveTo(cx + s * w * 0.3, y - sl * 0.25 + dy, cx, y + dy); x.fill();
      x.strokeStyle = `rgba(214,240,120,${0.12 + 0.25 * r()})`; x.lineWidth = r() < 0.2 ? 2.4 : 1; x.beginPath(); x.moveTo(cx, y); x.quadraticCurveTo(cx + s * w * 0.3, y - sl * 0.25, cx + s * w / 2, y - sl); x.stroke();
    }
    x.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 13; i++) { const s = r() < 0.5 ? -1 : 1, y = (0.08 + 0.84 * r()) * h, d = 0.25 + 0.6 * r(), o = 5 + 16 * r(); x.beginPath(); x.moveTo(cx + s * w * 0.5 * (1 - d), y - sl * (1 - d) * 0.8); x.lineTo(cx + s * w * 0.52, y - sl - o); x.lineTo(cx + s * w * 0.52, y - sl + o * 0.6); x.fill(); }
    x.globalCompositeOperation = 'source-over'; const g = x.createLinearGradient(cx - 11, 0, cx + 11, 0); g.addColorStop(0, '#5f8f24'); g.addColorStop(0.4, '#e4ef9a'); g.addColorStop(1, '#6d9a2a'); x.fillStyle = g; x.beginPath(); x.moveTo(cx - 3, 0); x.lineTo(cx + 3, 0); x.lineTo(cx + 11, h); x.lineTo(cx - 11, h); x.fill(); x.restore();
  });
}
function makeBlossom(envMap) {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, W / H, 0.1, 200); scene.environment = envMap; scene.environmentIntensity = 0.42;
  const SUN = V3(0.62, 0.62, -0.62).normalize(), HAZE = V3(0.035, 0.085, 0.022), HK = { v: 10 };
  // ---------- backdrop: out-of-focus jungle ----------
  const r = rng(12), far = blurred(canvas(360, 640, (x, w, h) => {
    const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#06180c'); g.addColorStop(0.3, '#0e3414'); g.addColorStop(0.52, '#2b6a1c'); g.addColorStop(0.72, '#143f14'); g.addColorStop(1, '#04130a'); x.fillStyle = g; x.fillRect(0, 0, w, h);
    const s = x.createRadialGradient(w * 0.78, h * 0.36, 4, w * 0.78, h * 0.36, w * 0.75); s.addColorStop(0, 'rgba(240,240,130,.85)'); s.addColorStop(0.35, 'rgba(150,200,60,.45)'); s.addColorStop(1, 'rgba(60,120,30,0)'); x.fillStyle = s; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 46; i++) { x.save(); x.translate(r() * w, h * (0.02 + r())); x.rotate(-1.2 + 2.4 * r()); x.fillStyle = r() < 0.55 ? `rgba(4,22,10,${0.35 + 0.3 * r()})` : `rgba(${90 + 90 * r()},${150 + 60 * r()},50,${0.12 + 0.18 * r()})`; x.beginPath(); x.ellipse(0, 0, 14 + 26 * r(), 80 + 120 * r(), 0, 0, TAU); x.fill(); x.restore(); }
  }), 13);
  const bok = canvas(360, 640, (x, w, h) => { x.fillStyle = '#000'; x.fillRect(0, 0, w, h); x.globalCompositeOperation = 'lighter'; for (let i = 0; i < 54; i++) { const px = r() * w, py = h * (0.3 + 0.6 * r()), q = 5 + 17 * r() * r(), a = (0.10 + 0.24 * r()) * (1 - 0.7 * Math.abs(py / h - 0.5)), g = x.createRadialGradient(px, py, 0, px, py, q), c = r() < 0.4 ? '255,214,110' : '170,230,90'; g.addColorStop(0, `rgba(${c},${a * 0.7})`); g.addColorStop(0.82, `rgba(${c},${a})`); g.addColorStop(1, `rgba(${c},0)`); x.fillStyle = g; x.fillRect(px - q, py - q, 2 * q, 2 * q); } });
  scene.add(screenQuad(`uniform sampler2D a, b; uniform vec2 o; void main(){ vec2 p = (u - .5) * .9 + .5; vec3 c = texture2D(a, p + o * .5).rgb * .95 + texture2D(b, p + o).rgb * .8; vec2 d = (u - vec2(1.35, 1.22)) * vec2(.5625, 1.); float an = atan(d.x, -d.y), sh = texture2D(uN, vec2(an * .30 + uT * .004, .3)).r;
    c += vec3(.55, .62, .16) * smoothstep(.34, .72, sh) * exp(-length(d) * 1.6) * .6; c *= 1. - .5 * smoothstep(.62, .84, u.y); c *= 1. - .35 * smoothstep(.3, .1, u.y); gl_FragColor = vec4(c, 1.); }`, { a: { value: ctex(far) }, b: { value: ctex(bok) }, o: { value: new THREE.Vector2() } }));
  const back = scene.children[0];
  // ---------- leaves: curved sheets, softer with distance ----------
  const lc = [leafCanvas(3), leafCanvas(8), leafCanvas(15)], LG = fillGrid(gridGeo(8, 28), (u, v, o) => { const x = u - 0.5, y = v - 0.12; o.set(x, y, -0.16 * Math.abs(x) * 2 - 0.42 * y * y); });
  const leaf = (ci, blur, x, y, z, len, wid, rz, ry, rx, col, amb, order) => {
    const m = new THREE.Mesh(LG, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...U, m: { value: ctex(blur ? blurred(lc[ci], blur) : lc[ci]) }, c: { value: new THREE.Color(...col) }, amb: { value: amb } },
      vertexShader: 'varying vec2 u; varying vec4 q; void main(){ u = uv; q = gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec2 u; varying vec4 q; uniform sampler2D m; uniform vec3 c; uniform float amb; void main(){ vec4 t = texture2D(m, u); vec2 s = q.xy / q.w, d = (s - vec2(.55, .30)) * vec2(.8, 1.); float k = amb + (1. - amb) * exp(-dot(d, d) * 1.5); k *= 1. - .62 * smoothstep(.36, .62, s.y); k *= 1. - .45 * smoothstep(-.3, -.62, s.y); gl_FragColor = vec4(t.rgb * c * k, t.a); }` }));
    m.scale.set(wid, len, len); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.renderOrder = order; m.userData = { rz, rx, ph: x * 1.3 + z }; scene.add(m); return m;
  };
  const leaves = [
    leaf(0, 8, 3.6, -3.8, -10, 13, 4.6, 0.42, -0.25, 0.1, [1.5, 1.7, 0.9], 0.2, -60), leaf(1, 8, -4.6, -4.5, -11, 14, 4.8, -0.38, 0.3, 0.1, [0.9, 1.25, 0.6], 0.25, -61), leaf(2, 5, 5.0, 3.6, -7, 11, 3.9, 2.05, -0.2, 0, [1.5, 1.7, 0.75], 0.2, -50),
    leaf(1, 5, -5.0, 1.2, -6.5, 10, 3.6, -2.25, 0.3, 0, [0.85, 1.15, 0.5], 0.25, -49), leaf(0, 3.4, 3.7, -6.3, -4.4, 8.4, 3.2, 0.16, -0.5, -0.05, [1.15, 1.35, 0.6], 0.2, -40), leaf(2, 3.4, -3.7, -6.6, -4, 8.2, 3.2, -0.22, 0.5, -0.05, [0.6, 0.9, 0.4], 0.3, -39)];
  const nearL = [leaf(1, 16, 1.12, -1.75, -5, 1.7, 0.62, 0.42, 0, 0, [0.16, 0.34, 0.08], 0.6, 40), leaf(2, 16, -1.05, -1.9, -5, 1.6, 0.6, -0.5, 0, 0, [0.10, 0.22, 0.06], 0.6, 41)]; nearL.forEach(l => camera.add(l)); scene.add(camera); // soft dark leaves in the lower corners, fixed to the lens

  // ---------- plant materials ----------
  const back1 = 'float bl = pow(clamp(dot(-gn, vec3(.557, .557, -.557) * 1.036), 0., 1.), 1.);';
  const bractFH = 'varying vec2 vU; ', bractVH = 'varying vec2 vU;', bractV = 'vU = uv;';
  const bractM = patch(phys({ side: THREE.DoubleSide, roughness: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.42 }), 'bract', { vh: bractVH, vert: bractV, fh: bractFH,
    color: `float st = texture2D(uN, vec2(vU.x * 5., vU.y * .32)).r, st2 = texture2D(uN, vec2(vU.x * 22., vU.y * .5)).g, bm = texture2D(uN, vU * vec2(3.4, .7)).g; bool inn = !gl_FrontFacing;
      vec3 oc = mix(vec3(.105, .008, .036), vec3(.30, .026, .075), smoothstep(.3, .7, st)); oc = mix(oc, vec3(.36, .13, .24), smoothstep(.36, .72, bm) * .30); oc = mix(oc, vec3(.34, .15, .05), smoothstep(.12, .0, vU.y) * .5);
      vec3 ic = mix(vec3(.42, .018, .030), vec3(.74, .060, .055), smoothstep(.3, .75, st)); ic = mix(ic, vec3(.85, .42, .2), smoothstep(.16, .0, vU.y) * .7); diffuseColor.rgb = inn ? ic : oc;`,
    rough: 'roughnessFactor = inn ? .36 : mix(.42, .62, bm);', normal: 'normal = normalize(normal + mat3(viewMatrix) * vec3(1., 0., 0.) * (st2 - .48) * .55);',
    emis: `${back1} totalEmissiveRadiance += vec3(.85, .045, .05) * bl * (inn ? .55 : .42) * (.55 + .7 * st) + vec3(.55, .10, .22) * fres * .22;`, out: `gl_FragColor.rgb *= 1. - .66 * smoothstep(.62, .80, gl_FragCoord.y / ${(H * SC).toFixed(1)});` });
  const greenM = patch(phys({ vertexColors: true, roughness: 0.46, clearcoat: 0.4, clearcoatRoughness: 0.35 }), 'stalk', { vh: bractVH, vert: bractV, fh: bractFH, color: 'float st = texture2D(uN, vec2(vU.x * 3., vU.y * 2.5)).r; diffuseColor.rgb *= .62 + .8 * st;', normal: 'normal = normalize(normal + mat3(viewMatrix) * vec3(1., 0., 0.) * (texture2D(uN, vec2(vU.x * 6., vU.y)).g - .48) * .35);', emis: 'totalEmissiveRadiance += vec3(.32, .42, .06) * fres * .4;' });

  // ---------- stalk and bud ----------
  const plant = new THREE.Group(); scene.add(plant);
  const stalk = tube([V3(-0.5, 7.5, -2.4), V3(-0.28, 5, -1.1), V3(-0.08, 2.6, -0.25), V3(0, 1.1, 0), V3(0, 0.3, 0), V3(0, -0.4, 0)], v => { const s = v * 26; return (0.27 + 0.022 * Math.pow(Math.abs(Math.sin(s)), 9)) * (1 + 0.12 * smooth(0.75, 0.9, v)); }, 40, 150);
  paint(stalk, (u, v) => mix3(mix3(rgb('#4f7d24'), rgb('#86a63a'), 0.5 + 0.5 * Math.sin(v * 52)), rgb('#7a4a3a'), smooth(0.82, 0.95, v) * 0.7)); plant.add(new THREE.Mesh(stalk, greenM));
  const budR = spline([[0, 0.28], [0.1, 0.38], [0.2, 0.53], [0.3, 0.72], [0.42, 0.87], [0.55, 0.86], [0.72, 0.64], [0.88, 0.3], [1, 0.02]]), BL = 3.45, budY = s => 0.12 - s * BL;
  const budParts = [fillGrid(gridGeo(72, 60), (u, v, o) => { const a = -u * TAU, q = budR(v) - 0.03; o.set(q * Math.sin(a), budY(v), q * Math.cos(a)); }, { wrapU: true })];
  [[0.35, 0.97, 2.1, 0.02], [2.5, 0.93, 1.95, 0.045], [-1.75, 0.88, 1.9, 0.07], [0.3, 0.84, 1.75, 0.095]].forEach(([az, end, wd, off]) => budParts.push(fillGrid(gridGeo(48, 48), (u, v, o) => { // overlapping bracts, each with a raised, pointed tip
    const s = v * end, w = wd * Math.pow(Math.max(0.002, 1 - Math.pow(v, 3.2)), 0.55), x = 1 - 2 * u, a = az + x * w, ed = Math.pow(Math.abs(x), 6) * 0.03 + smooth(0.8, 1, v) * 0.035, q = budR(s) + off * smooth(0, 0.2, v) + ed; o.set(q * Math.sin(a), budY(s), q * Math.cos(a)); })));
  const bud = new THREE.Mesh(mergeGeometries(budParts), bractM); plant.add(bud);

  // ---------- the bract that lifts: midline angle runs from the bud's own curve to a curl up and back ----------
  const AZ0 = 4 * D2R, bg = gridGeo(44, 44), bract = new THREE.Mesh(bg, bractM), NB = 44, cl = [[0.31, 0.34], [0.52, 0.12], [0.86, -0.3], [1.14, -0.85], [1.2, -1.45], [1.06, -2.0], [0.82, -2.45]].map(([a, b]) => V3(a, b)), mid = new THREE.CatmullRomCurve3(cl).getSpacedPoints(NB); plant.add(bract); bract.rotation.y = AZ0;
  const angC = [], rc = mid.map(p => p.x), ds = mid[0].distanceTo(mid[1]); for (let i = 0; i <= NB; i++) { const a = mid[Math.max(0, i - 1)], b = mid[Math.min(NB, i + 1)]; angC.push(Math.atan2(b.y - a.y, b.x - a.x)); }
  const mh = new Float32Array(NB + 1), my = new Float32Array(NB + 1), ma = new Float32Array(NB + 1);
  function setBract(k) {
    let x = mid[0].x, y = mid[0].y;
    for (let i = 0; i <= NB; i++) { const v = i / NB, q = clamp(k * 1.35 - 0.35 * v), open = lerp(18, 172, Math.pow(v, 0.8)) * D2R; ma[i] = lerp(angC[i], open, q * q * (3 - 2 * q)); if (i) { const m = (ma[i] + ma[i - 1]) / 2; x += Math.cos(m) * ds; y += Math.sin(m) * ds; } mh[i] = x; my[i] = y; }
    fillGrid(bg, (u, v, o) => { const i = Math.round(v * NB), w = 1.66 * Math.pow(Math.max(0.002, Math.sin(PI * (0.21 + 0.79 * v))), 0.55) * lerp(1, 0.78, k), rho = lerp(rc[i], lerp(0.45, 1.25, smooth(0, 0.4, v)), k), a = (1 - 2 * u) * w * rc[i] / rho, d = rho * (1 - Math.cos(a)), e = 0.035 * k * Math.sin(v * 9 + u * 7) * Math.abs(1 - 2 * u);
      const dn = d + e; o.set(rho * Math.sin(a), my[i] - Math.cos(ma[i]) * dn, mh[i] + Math.sin(ma[i]) * dn); }); // edges bend towards the midline's inner side
  }

  // ---------- flowers. local frame: x = outwards, y = up. The ovary is a finger; the petals sit at its far end ----------
  const NS = 72, cx = new Float32Array(NS + 1), cy = new Float32Array(NS + 1), ca = new Float32Array(NS + 1), R0 = 0.33, Y0 = 0.1;
  const midline = (g, up = 0) => { const L = lerp(0.62, 2.3, g), a0 = lerp(lerp(-58, -44, up), -47, g) * D2R, a1 = lerp(lerp(-60, -20, up), 47, g) * D2R; let x = R0, y = Y0; for (let i = 0; i <= NS; i++) { const s = i / NS; ca[i] = lerp(a0, a1, lerp(s, smooth(0, 1, s), 0.5)); if (i) { const m = (ca[i] + ca[i - 1]) / 2; x += Math.cos(m) * L / NS; y += Math.sin(m) * L / NS; } cx[i] = x; cy[i] = y; } };
  const prof = spline([[0, 0.55], [0.06, 0.5], [0.14, 0.58], [0.28, 0.9], [0.45, 1.02], [0.65, 1], [0.8, 0.86], [0.9, 0.62], [0.96, 0.45], [1, 0.38]]);
  const fillOvary = (geo, g, thick) => { const R = lerp(0.088, 0.262, g) * thick; return fillGrid(geo, (u, v, o) => { const i = Math.round(v * NS), a = u * TAU, c5 = Math.cos(a * 5 + 0.6), rr = R * prof(v) * (1 + 0.055 * (c5 + 0.25 * c5 * c5) * smooth(0, 0.2, v) * (1 - 0.6 * smooth(0.85, 1, v))), ct = Math.cos(a) * rr, st = Math.sin(a) * rr; o.set(cx[i] - Math.sin(ca[i]) * ct, cy[i] + Math.cos(ca[i]) * ct, st); }, { wrapU: true }); };
  const cream = rgb('#fbeeb8'), butter = rgb('#f6cf5e'), tipC = rgb('#ee9a1c'), part = (g, c) => { paint(g, c); return g; };
  const petals = () => { // axis +y, about 0.55 long: a split tube with five small lobes, an inner petal, the style and its sticky head
    const P = [];
    P.push(part(fillGrid(gridGeo(60, 18), (u, v, o) => { const a = lerp(TAU - 0.35, 0.35, u), lobe = Math.pow(Math.abs(Math.sin(a * 2.5 + 0.4)), 0.6), y = 0.5 * v * (1 - 0.2 * (1 - lobe) * smooth(0.6, 1, v)), q = 0.056 + 0.034 * smooth(0, 0.3, v) - 0.012 * smooth(0.4, 0.7, v) + 0.05 * smooth(0.74, 1, v) * (0.35 + lobe) + 0.002 * Math.cos(a * 10); o.set(Math.sin(a) * q, y, -Math.cos(a) * q); }), (u, v) => mix3(mix3(rgb('#e3e08a'), cream, smooth(0, 0.3, v)), mix3(butter, tipC, smooth(0.84, 1, v)), smooth(0.4, 0.92, v))));
    P.push(part(fillGrid(gridGeo(16, 12), (u, v, o) => { const w = 0.06 * Math.sin(PI * (0.15 + 0.8 * v)), x = (u * 2 - 1); o.set(x * w, 0.03 + 0.36 * v, -0.078 - 0.012 * v + 0.02 * x * x); }), () => rgb('#fff8dc')));
    P.push(part(tube([V3(0, 0, 0), V3(0.004, 0.3, 0), V3(0, 0.56, 0.004)], () => 0.02, 12, 10), () => rgb('#f4ecc0')));
    for (let i = 0; i < 3; i++) { const a = i / 3 * TAU, s = new THREE.SphereGeometry(0.034, 16, 12); s.scale(1, 1.35, 1); s.translate(Math.cos(a) * 0.02, 0.585, Math.sin(a) * 0.02); P.push(part(s, () => rgb('#f3b63a'))); }
    for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + 0.3; P.push(part(tube([V3(Math.cos(a) * 0.03, 0.05, Math.sin(a) * 0.03), V3(Math.cos(a) * 0.05, 0.3, Math.sin(a) * 0.05), V3(Math.cos(a) * 0.066, 0.5, Math.sin(a) * 0.066)], v => 0.007 + 0.006 * smooth(0.75, 0.95, v), 8, 8), () => rgb('#f2c860'))); }
    return mergeGeometries(P);
  };
  const petG = petals(), place = (g, i, s) => { const c = g.clone(); c.applyMatrix4(new THREE.Matrix4().compose(V3(cx[i], cy[i], 0), new THREE.Quaternion().setFromAxisAngle(V3(0, 0, 1), ca[i] - PI / 2), V3(s, s, s))); return c; };
  midline(0); const ovG = fillOvary(gridGeo(20, NS), 0, 1), ovC = (u, v) => mix3(mix3(rgb('#86a338'), rgb('#7fb23a'), smooth(0, 0.3, v)), rgb('#c3d169'), smooth(0.75, 1, v)); paint(ovG, ovC);
  const rowU = { uDim: { value: 1 } }, petalM = patch(phys({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.42, clearcoat: 0.3, clearcoatRoughness: 0.35 }), 'petal', { un: rowU, fh: 'uniform float uDim;', out: 'gl_FragColor.rgb *= uDim;', emis: `${back1} totalEmissiveRadiance += diffuseColor.rgb * (.20 + .6 * bl + .35 * fres);` });
  const unit = mergeGeometries([ovG, place(petG, NS, 1)]), HERO_AZ = 70 * D2R, azs = [-92, -68, -48, -31, -15, 0, 14, 28, 45], row = new THREE.InstancedMesh(unit, petalM, azs.length), O = new THREE.Object3D(), rr = rng(9); let n = 0;
  azs.forEach((a, i) => { for (const two of [0]) { O.position.set(0, two ? 0.2 : 0, 0); O.rotation.set(0, (a + (two ? 7.5 : 0) + (rr() - 0.5) * 3) * D2R - PI / 2, (rr() - 0.5) * 0.07 + (two ? 0.09 : 0)); O.scale.setScalar((two ? 0.9 : 1) * (0.95 + 0.08 * rr())); O.updateMatrix(); row.setMatrixAt(n++, O.matrix); } }); plant.add(row);

  // ---------- the hero flower and its ovary ----------
  const hero = new THREE.Group(); hero.rotation.y = HERO_AZ - PI / 2; plant.add(hero);
  const hu = { uG: { value: 0 }, uY: { value: 0 }, uL: { value: 0 }, uW: { value: 0 } }, hg = gridGeo(48, NS);
  const heroM = patch(phys({ roughness: 0.42, clearcoat: 0.7, clearcoatRoughness: 0.2 }), 'heroOvary', { un: hu, vh: bractVH, vert: bractV, fh: bractFH + 'uniform float uG, uY, uL;',
    color: `float n1 = texture2D(uN, vec2(vU.x * 2., vU.y * 1.5)).r, n2 = texture2D(uN, vec2(vU.x * 5., vU.y * 7.)).g, rib = pow(.5 + .5 * cos(vU.x * 31.416 + .6), 6.);
      vec3 gr = mix(vec3(.16, .32, .035), vec3(.33, .52, .07), n1 * 1.1); gr = mix(gr, vec3(.50, .56, .12), smoothstep(.75, 1., vU.y) * (1. - uG)); vec3 ye = mix(vec3(.80, .40, .012), vec3(.92, .55, .022), n1);
      float ripe = smoothstep(0., 1., uY * 2.1 - .55 * abs(vU.y - .5) * 2. - .35 * n1); vec3 bc = mix(gr, ye, ripe); bc = mix(bc, vec3(.34, .42, .05), (smoothstep(.13, .02, vU.y) * .75 + smoothstep(.9, .97, vU.y) * .5) * uG); bc *= 1. - .16 * rib * uG; bc = mix(bc, vec3(.15, .07, .02), smoothstep(.70, .78, n2) * .55 * ripe); bc = mix(bc, vec3(.12, .06, .02), smoothstep(.975, .995, vU.y) * uG * .85); diffuseColor.rgb = bc;`,
    normal: 'normal = normalize(normal + mat3(viewMatrix) * vec3(.3, 1., .3) * (n2 - .48) * .10);',
    emis: `${back1} float run = exp(-pow((vU.y - uL * 1.3 + .15) * 3.4, 2.)); totalEmissiveRadiance += vec3(1.5, .66, .05) * uL * (.30 + .55 * fres + .5 * run) + diffuseColor.rgb * (bl * .45 + fres * .2);` });
  const ov = new THREE.Mesh(hg, heroM); hero.add(ov);
  const hpM = patch(phys({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.5, clearcoat: 0.2 }), 'heroPetal', { un: hu, vh: 'uniform float uW;', fh: 'uniform float uW;',
    vert: 'float wy = position.y * 1.9; float wr = 1. - uW * .52 * smoothstep(0., .5, wy) + uW * .16 * sin(atan(position.z, position.x) * 7. + wy * 9.) * wy; transformed.xz *= wr; transformed.y *= 1. - .30 * uW; transformed.x -= uW * .17 * wy * wy; transformed.z += uW * .05 * sin(wy * 6.);',
    color: 'float n1 = texture2D(uN, vO.xy * 1.6 + vO.z).r; diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.20, .085, .025), vec3(.46, .24, .075), n1), uW * .92);', emis: `${back1} totalEmissiveRadiance += diffuseColor.rgb * (.12 + .55 * bl + .35 * fres);` });
  const hp = new THREE.Mesh(petG, hpM); hero.add(hp);
  const halo = glowSprite([1.0, 0.55, 0.08], 2); halo.material.depthTest = true; hero.add(halo);
  // sparks that drift off the growing fruit
  const SP = 60, sg = new THREE.InstancedBufferGeometry(); { const q = new THREE.PlaneGeometry(2, 2); sg.index = q.index; sg.setAttribute('position', q.attributes.position); const a = new Float32Array(SP * 4), z = rng(77); for (let i = 0; i < SP * 4; i++) a[i] = z(); sg.setAttribute('s', new THREE.InstancedBufferAttribute(a, 4)); sg.instanceCount = SP; }
  const sparks = new THREE.Mesh(sg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...U, k: { value: 0 }, c: { value: V3() }, x: { value: V3() } },
    vertexShader: `attribute vec4 s; uniform float uT, k; uniform vec3 c, x; varying vec2 u; varying float a; void main(){ u = position.xy; float l = fract(s.x + uT * (.28 + .2 * s.y)), an = s.z * 6.283; vec3 p = c + x * (s.w * 2. - 1.) * 1.05 + vec3(cos(an), sin(an) * .7 + .25, sin(an)) * (.25 + l * .75); p.y += l * .5;
      a = k * sin(3.1416 * l) * (.5 + .5 * sin(uT * 9. + s.x * 40.)); vec4 q = viewMatrix * vec4(p, 1.); q.xy += position.xy * (.02 + .03 * s.y); gl_Position = projectionMatrix * q; }`,
    fragmentShader: 'varying vec2 u; varying float a; void main(){ float r = dot(u, u); gl_FragColor = vec4(vec3(2.4, 1.35, .3) * a * (exp(-r * 7.) - .001), 1.); }' })); sparks.frustumCulled = false; sparks.renderOrder = 6; scene.add(sparks);

  // ---------- light ----------
  const key = new THREE.DirectionalLight(0xfff0d8, 2.5); key.position.set(-3.2, 5.2, 7); key.castShadow = true; key.shadow.mapSize.set(1536, 1536); Object.assign(key.shadow.camera, { left: -3.4, right: 3.4, top: 3.4, bottom: -3.4, near: 1, far: 18 }); key.shadow.bias = -0.0008; key.shadow.normalBias = 0.02; key.shadow.radius = 5;
  const rim = new THREE.DirectionalLight(0xffe08a, 4.2); rim.position.copy(SUN).multiplyScalar(10); const hemi = new THREE.HemisphereLight(0xd8f2a0, 0x20401a, 0.75); scene.add(key, rim, hemi);
  plant.traverse(o => { if (o.isMesh && !o.isSprite) { o.castShadow = o.receiveShadow = true; } }); bud.receiveShadow = true;

  // camera: distance, elevation, azimuth, target xyz, screen x, screen y
  const CAM = [[0, 0, 15.0, -8, -20, 0.05, -1.25, 0, 540, 960], [3.1, 5.0, 11.6, -5, -12, 0.1, -0.85, 0, 540, 960], [4.7, 5.9, 6.2, -4, -10, 0.62, -0.42, 0, 540, 950], [6.0, 7.3, 9.7, -2, -13, 1.42, -0.42, 0, 540, 950], [7.2, 8.2, 9.4, -1, -10, 1.44, -0.42, 0, 540, 950]];
  function update(t) {
    U.uHz.value.copy(HAZE); const kB = cue(t, 'bloom', x => x);
    const [d, el, az, tx, ty, tz, sx, sy] = keys(t, CAM), e = (el + 0.5 * Math.sin(t * 0.9)) * D2R, a = (az + 0.7 * Math.sin(t * 0.7)) * D2R; U.uHk.value = d + 0.5;
    camera.position.set(tx + d * Math.cos(e) * Math.sin(a), ty + d * Math.sin(e), tz + d * Math.cos(e) * Math.cos(a)); camera.lookAt(tx, ty, tz); camera.setViewOffset(W, H, 540 - sx, 960 - sy, W, H); camera.updateProjectionMatrix();
    back.material.uniforms.o.value.set(a * 0.10 - tx * 0.012, -e * 0.10);
    const sway = 0.012 * Math.sin(t * 1.4); plant.rotation.set(0, 0, sway); setBract(eio(kB) + 0.02 * Math.sin(t * 2.1) * kB);
    const g = eio(prog(t, 6.1, 7.3)) + 0.012 * Math.sin(t * 2.4) * prog(t, 7.1, 7.4), glow = eio(prog(t, 5.6, 6.05)) * (1 - 0.85 * esin(prog(t, 6.25, 7.0)));
    const up = eio(prog(t, 5.5, 6.25)); midline(g, up); rowU.uDim.value = 1 - 0.5 * up; fillOvary(hg, g, 1 + 0.10 * Math.sin(PI * prog(t, 5.7, 6.1))); hu.uG.value = clamp(g); hu.uY.value = esin(prog(t, 6.75, 7.45)); hu.uL.value = glow; hu.uW.value = esin(prog(t, 6.15, 7.0));
    const s = lerp(1, 1.12, g); hp.position.set(cx[NS] - Math.cos(ca[NS]) * 0.01, cy[NS] - Math.sin(ca[NS]) * 0.01, 0); hp.rotation.set(0, 0, ca[NS] - PI / 2); hp.scale.setScalar(s);
    const m = NS >> 1; halo.position.set(cx[m], cy[m], 0); halo.scale.set(lerp(1.3, 4.0, g), lerp(1.5, 3.0, g), 1); halo.material.uniforms.k.value = glow * 0.5;
    hero.updateMatrixWorld(true); const su = sparks.material.uniforms; su.k.value = glow * 0.9; su.c.value.set(cx[m], cy[m], 0).applyMatrix4(hero.matrixWorld); su.x.value.set(lerp(0.3, 1, g), 0, 0);
    leaves.concat(nearL).forEach((l, i) => { l.rotation.z = l.userData.rz + 0.018 * Math.sin(t * 0.9 + l.userData.ph); l.rotation.x = l.userData.rx + 0.02 * Math.sin(t * 0.7 + i); });
  }
  return { scene, camera, update };
}

export function makeGarden({ envMap }) {
  U.uN.value = noiseTex();
  const built = {}, make = { blossom: makeBlossom }, at = t => 'blossom';
  let cur = null; const get = n => built[n] || (built[n] = make[n](envMap));
  return { get scene() { return (cur || (cur = get('blossom'))).scene; }, get camera() { return (cur || (cur = get('blossom'))).camera; }, update(t) { U.uT.value = t; cur = get(at(t)); cur.update(t); } };
}
