// Three close-up worlds: a banana blossom in a tropical garden (3.1-7.85), a strawberry's skin in macro (18.75-24.45), a fruit salad (24.15-30).
// Everything is a pure function of t. Each world is built the first time it is needed.
import { THREE, W, H, PI, TAU, clamp, lerp, prog, eio, esin, rng, cue, TL } from './core.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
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
  for (const [j, q] of [[0, 1], [nv, nv - 1]]) { const o = j * w * 3, m = o + (nu >> 1) * 3; if (Math.hypot(P[o] - P[m], P[o + 1] - P[m + 1], P[o + 2] - P[m + 2]) > 0.006 || !wrapU) continue; let x = 0, y = 0, z = 0; for (let i = 0; i < nu; i++) { const k = (q * w + i) * 3; x += N[k]; y += N[k + 1]; z += N[k + 2]; } const l = Math.hypot(x, y, z) || 1; for (let i = 0; i <= nu; i++) { N[o + i * 3] = x / l; N[o + i * 3 + 1] = y / l; N[o + i * 3 + 2] = z / l; } }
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
  const leafU = { value: 1 }, leaf = (ci, blur, x, y, z, len, wid, rz, ry, rx, col, amb, order) => {
    const m = new THREE.Mesh(LG, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...U, m: { value: ctex(blur ? blurred(lc[ci], blur) : lc[ci]) }, c: { value: new THREE.Color(...col) }, amb: { value: amb }, uF: leafU },
      vertexShader: 'varying vec2 u; varying vec4 q; void main(){ u = uv; q = gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec2 u; varying vec4 q; uniform sampler2D m; uniform vec3 c; uniform float amb, uF; void main(){ vec4 t = texture2D(m, u); vec2 s = q.xy / q.w, d = (s - vec2(.55, .30)) * vec2(.8, 1.); float k = amb + (1. - amb) * exp(-dot(d, d) * 1.5); k *= 1. - .62 * smoothstep(.36, .62, s.y); k *= 1. - .45 * smoothstep(-.3, -.62, s.y); gl_FragColor = vec4(t.rgb * c * k * uF, t.a); }` }));
    m.scale.set(wid, len, len); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.renderOrder = order; m.userData = { rz, rx, ph: x * 1.3 + z }; scene.add(m); return m;
  };
  const leaves = [
    leaf(0, 8, 3.6, -3.8, -10, 13, 4.6, 0.42, -0.25, 0.1, [1.5, 1.7, 0.9], 0.2, -60), leaf(1, 8, -4.6, -4.5, -11, 14, 4.8, -0.38, 0.3, 0.1, [0.9, 1.25, 0.6], 0.25, -61), leaf(2, 5, 5.0, 3.6, -7, 11, 3.9, 2.05, -0.2, 0, [1.5, 1.7, 0.75], 0.2, -50),
    leaf(1, 5, -5.0, 1.2, -6.5, 10, 3.6, -2.25, 0.3, 0, [0.85, 1.15, 0.5], 0.25, -49), leaf(0, 3.4, 3.7, -6.3, -4.4, 8.4, 3.2, 0.16, -0.5, -0.05, [1.15, 1.35, 0.6], 0.2, -40), leaf(2, 3.4, -3.7, -6.6, -4, 8.2, 3.2, -0.22, 0.5, -0.05, [0.6, 0.9, 0.4], 0.3, -39)];
  const nearL = [leaf(1, 16, 1.12, -1.75, -5, 1.7, 0.62, 0.42, 0, 0, [0.16, 0.34, 0.08], 0.6, 40), leaf(2, 16, -1.05, -1.9, -5, 1.6, 0.6, -0.5, 0, 0, [0.10, 0.22, 0.06], 0.6, 41)]; nearL.forEach(l => { l.material.depthTest = false; camera.add(l); }); scene.add(camera); // soft dark leaves in the lower corners, fixed to the lens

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
      float ripe = smoothstep(0., 1., uY * 2.1 - .55 * abs(vU.y - .5) * 2. - .35 * n1); vec3 bc = mix(gr, ye, ripe); bc = mix(bc, vec3(.34, .42, .05), (smoothstep(.13, .02, vU.y) * .75 + smoothstep(.9, .97, vU.y) * .5) * uG); bc *= 1. - .16 * rib * uG; bc = mix(bc, vec3(.15, .07, .02), smoothstep(.70, .78, n2) * .55 * ripe); bc = mix(bc, vec3(.12, .06, .02), smoothstep(.975, .995, vU.y) * uG * .85); diffuseColor.rgb = mix(bc, vec3(.85, .36, .012), uL * .75);`,
    normal: 'normal = normalize(normal + mat3(viewMatrix) * vec3(.3, 1., .3) * (n2 - .48) * .10);',
    emis: `${back1} float run = exp(-pow((vU.y - uL * 1.3 + .15) * 3.4, 2.)); totalEmissiveRadiance += vec3(1.35, .47, .012) * uL * (.24 + .4 * fres + .45 * run) + diffuseColor.rgb * (bl * .45 + fres * .2);` });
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
    const sway = 0.012 * Math.sin(t * 1.4); plant.rotation.set(0, 0, sway); setBract(esin(kB) + 0.02 * Math.sin(t * 2.1) * kB);
    const g = eio(prog(t, 6.1, 7.3)) + 0.012 * Math.sin(t * 2.4) * prog(t, 7.1, 7.4), glow = eio(prog(t, 5.6, 6.05)) * (1 - 0.9 * esin(prog(t, 6.2, 6.7)));
    const up = eio(prog(t, 5.5, 6.25)); midline(g, up); rowU.uDim.value = 1 - 0.5 * up; leafU.value = 1 - 0.45 * up; fillOvary(hg, g, 1 + 0.10 * Math.sin(PI * prog(t, 5.7, 6.1))); hu.uG.value = clamp(g); hu.uY.value = esin(prog(t, 6.8, 7.45)); hu.uL.value = glow; hu.uW.value = esin(prog(t, 6.15, 7.0));
    const s = lerp(1, 1.12, g); hp.position.set(cx[NS] - Math.cos(ca[NS]) * 0.01, cy[NS] - Math.sin(ca[NS]) * 0.01, 0); hp.rotation.set(0, 0, ca[NS] - PI / 2); hp.scale.setScalar(s);
    const m = NS >> 1; halo.position.set(cx[m], cy[m], 0); halo.scale.set(lerp(1.3, 4.0, g), lerp(1.5, 3.0, g), 1); halo.material.uniforms.k.value = glow * 0.5;
    hero.updateMatrixWorld(true); const su = sparks.material.uniforms; su.k.value = glow * 0.9; su.c.value.set(cx[m], cy[m], 0).applyMatrix4(hero.matrixWorld); su.x.value.set(lerp(0.3, 1, g), 0, 0);
    leaves.concat(nearL).forEach((l, i) => { l.rotation.z = l.userData.rz + 0.018 * Math.sin(t * 0.9 + l.userData.ph); l.rotation.x = l.userData.rx + 0.02 * Math.sin(t * 0.7 + i); });
  }
  return { scene, camera, update };
}

// =====================================================================================================================
// 2. Strawberry skin in macro. The fruit is a ball of radius 5; the hero achene sits at its +z pole and the ball turns.
// =====================================================================================================================
const ACH_R = v => 0.21 * Math.pow(Math.max(0.0001, v), 0.5) * Math.pow(Math.max(0.0001, 1 - v), 0.82) / 0.4155, ACH_L = 0.64, ACH_K = 0.7; // teardrop: round foot, pointed top
function achenePoint(a, v, k, o) { const q = ACH_R(v) * k; return o.set(q * Math.cos(a), (lerp(0.5 - 0.5 * k, 0.5 + 0.5 * k, v) - 0.42) * ACH_L, q * ACH_K * Math.sin(a)); }
function makeSkin(envMap) {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, W / H, 0.1, 100), R = 5; scene.environment = envMap; scene.environmentIntensity = 0.38;
  const r = rng(5), bok = canvas(360, 640, (x, w, h) => {
    const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#14040c'); g.addColorStop(0.16, '#36101a'); g.addColorStop(0.3, '#6a2318'); g.addColorStop(1, '#22060a'); x.fillStyle = g; x.fillRect(0, 0, w, h); x.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 40; i++) { const px = r() * w, py = h * 0.34 * r(), q = 8 + 22 * r(), a = 0.03 + 0.09 * r(), c = r() < 0.3 ? '120,170,60' : r() < 0.5 ? '255,170,70' : '255,80,60', f = x.createRadialGradient(px, py, 0, px, py, q); f.addColorStop(0, `rgba(${c},${a * 0.7})`); f.addColorStop(0.8, `rgba(${c},${a})`); f.addColorStop(1, `rgba(${c},0)`); x.fillStyle = f; x.fillRect(px - q, py - q, 2 * q, 2 * q); }
  });
  scene.add(screenQuad('uniform sampler2D a; uniform vec2 o; void main(){ gl_FragColor = vec4(texture2D(a, (u - .5) * .88 + .5 + o).rgb * .9, 1.); }', { a: { value: ctex(blurred(bok, 2)) }, o: { value: new THREE.Vector2() } })); const back = scene.children[0];
  const ball = new THREE.Group(); ball.position.z = -R; scene.add(ball);
  // ---------- achene places: a sunflower lattice around the fruit's long axis, turned so that one lands on the pole ----------
  const N = 330, P = []; for (let i = 0; i < N; i++) { const y = 1 - 2 * (i + 0.5) / N, q = Math.sqrt(1 - y * y), a = i * 2.399963; P.push(V3(Math.cos(a) * q, y, Math.sin(a) * q)); }
  const zz = V3(0, 0, 1), h0 = P.reduce((b, p, i) => (p.z > P[b].z ? i : b), 0), qh = new THREE.Quaternion().setFromUnitVectors(P[h0], zz); P.forEach(p => p.applyQuaternion(qh));
  const frame = (n, roll) => { const y = V3(0, 1, 0).addScaledVector(n, -n.y).normalize(), x = V3().crossVectors(y, n), m = new THREE.Matrix4().makeBasis(x, y, n); return m.multiply(new THREE.Matrix4().makeRotationZ(roll)); };
  const A = P.map((p, i) => ({ p, roll: i === h0 ? 0 : (r() - 0.5) * 0.5, hero: i === h0 })).filter(a => a.p.z > -0.35); A.forEach(a => { a.m = frame(a.p, a.roll); a.e = a.m.elements; });
  const relief = d => { let w = 0, puff = 0; for (const a of A) { const c = d.x * a.p.x + d.y * a.p.y + d.z * a.p.z; if (c < 0.955) continue; const e = a.e, x = (d.x * e[0] + d.y * e[1] + d.z * e[2]) * R / 0.27, y = (d.x * e[4] + d.y * e[5] + d.z * e[6]) * R / 0.40, q2 = x * x + y * y, q = Math.sqrt(q2); w += Math.exp(-q2 * 0.9); puff += Math.exp(-(q - 1.55) * (q - 1.55) * 3); } return [w, puff]; };
  const NU = 330, NVV = 250, g = gridGeo(NU, NVV), well = new Float32Array((NU + 1) * (NVV + 1)), d = V3(); let c = 0;
  fillGrid(g, (u, v, o) => { const a = lerp(-1.75, 1.75, u), b = lerp(-1.3, 1.3, v); d.set(Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)); const [w, q] = relief(d); well[c++] = w; o.copy(d).multiplyScalar(R - 0.24 * w + 0.045 * q); });
  g.setAttribute('aw', new THREE.BufferAttribute(well, 1)); for (let i = 0, a = g.attributes.uv; i < a.count; i++) a.setXY(i, a.getX(i) * 17.5, a.getY(i) * 13);
  const CALM = `float sy = gl_FragCoord.y / ${(H * SC).toFixed(1)}; gl_FragColor.rgb *= (1. - .72 * smoothstep(.66, .80, sy)) * (1. - .45 * smoothstep(.36, .2, sy));`;
  const skinM = patch(phys({ roughness: 0.42, clearcoat: 0.8, clearcoatRoughness: 0.15 }), 'skin', { vh: 'attribute float aw; varying float vA; varying vec2 vU;', vert: 'vA = aw; vU = uv;', fh: 'varying float vA; varying vec2 vU;',
    color: `vec4 n1 = texture2D(uN, vU * .11), n2 = texture2D(uN, vU * .9), n3 = texture2D(uN, vU * .31 + .3); float w = clamp(vA, 0., 1.);
      vec3 cc = mix(vec3(.50, .004, .010), vec3(.80, .022, .014), smoothstep(.3, .65, n1.r)); cc = mix(cc, vec3(.90, .13, .03), smoothstep(.45, .95, w) * .75); cc *= .82 + .36 * n3.g; diffuseColor.rgb = cc * (1. - .45 * smoothstep(.25, .9, w));`,
    rough: 'roughnessFactor = .36 + .2 * n2.r;', normal: 'vec3 tx = normalize(cross(vec3(0., 1., 0.), gn)), ty = cross(gn, tx); normal = normalize(normal - mat3(viewMatrix) * (tx * (n2.b * .05 + n3.b * .035) + ty * (n2.a * .05 + n3.a * .035)));',
    emis: 'float wrap = clamp(dot(gn, normalize(vec3(.35, .75, -.4))) * .5 + .5, 0., 1.); totalEmissiveRadiance += cc * vec3(.40, .5, .5) * wrap * (.35 + .5 * w) + vec3(.75, .06, .035) * fres * .5;', out: CALM });
  const skin = new THREE.Mesh(g, skinM); ball.add(skin);
  // ---------- achenes ----------
  const gold = rgb('#d07a12'), amber = rgb('#7a3606'), pale = rgb('#ffe2a0'), dry = rgb('#b98645');
  const thread = tube([V3(0, 0.35, 0), V3(0.015, 0.43, 0.05), V3(0.05, 0.54, 0.16), V3(0.03, 0.64, 0.29), V3(-0.06, 0.70, 0.38)], v => lerp(0.017, 0.0075, v) + 0.009 * smooth(0.9, 1, v), 7, 14); paint(thread, (u, v) => mix3(dry, rgb('#7a3a18'), v));
  const shellC = (u, v) => mix3(mix3(amber, gold, smooth(0, 0.3, v)), rgb('#eda233'), 0.35 + 0.35 * Math.sin(v * 5));
  const whole = fillGrid(gridGeo(28, 20), (u, v, o) => achenePoint(-u * TAU, v * 0.985 + 0.005, 1, o), { wrapU: true }); paint(whole, shellC);
  const lit = new Float32Array(A.length - 1), ach = new THREE.InstancedMesh(mergeGeometries([whole, thread]), null, A.length - 1), halos = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.25, 1.45), null, A.length - 1), M = new THREE.Matrix4(); let n = 0;
  for (const a of A) { if (a.hero) continue; const s = 0.9 + 0.2 * r(); M.copy(a.m).scale(V3(s, s, s)).setPosition(a.p.clone().multiplyScalar(R - 0.12)); ach.setMatrixAt(n, M); M.copy(a.m).setPosition(a.p.clone().multiplyScalar(R + 0.1)); halos.setMatrixAt(n, M); lit[n++] = TL.cues.count[0] + 1.75 * clamp(Math.acos(clamp(a.p.z, -1, 1)) * R / 5.2) + 0.12 * r(); }
  for (const m of [ach, halos]) m.geometry.setAttribute('aT', new THREE.InstancedBufferAttribute(lit, 1));
  const LIT = 'float tau = uT - aT; vL = smoothstep(0., .32, tau) * (.42 + .58 * exp(-max(0., tau - .3) * 1.6));';
  const seedPatch = (key, inst) => patch(phys({ vertexColors: true, roughness: 0.34, clearcoat: 0.8, clearcoatRoughness: 0.18, side: THREE.DoubleSide }), key, { un: inst ? {} : { uGl: glowU }, vh: `varying vec2 vU; varying float vL; ${inst ? 'attribute float aT;' : 'uniform float uGl;'}`, vert: `vU = uv; ${inst ? LIT : 'vL = uGl;'}`, fh: 'varying vec2 vU; varying float vL;',
    color: 'float rb = texture2D(uN, vec2(vU.x * 3., vU.y * .22)).r, sp = texture2D(uN, vU * vec2(1., 1.5)).g; diffuseColor.rgb *= .62 + .75 * rb; diffuseColor.rgb *= .8 + .4 * sp;', normal: 'normal = normalize(normal + mat3(viewMatrix) * vec3(1., 0., 0.) * (texture2D(uN, vec2(vU.x * 5., vU.y * .3)).g - .48) * .5);',
    emis: 'totalEmissiveRadiance += diffuseColor.rgb * (.10 + .35 * fres) + vec3(1.35, .52, .05) * vL * (.42 + .7 * fres + .25 * rb);', out: CALM });
  const glowU = { value: 0 }; ach.material = seedPatch('achenes', true); ball.add(ach);
  halos.material = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: U, vertexShader: `attribute float aT; uniform float uT; varying float vL; varying vec2 u; void main(){ ${LIT} u = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }`, fragmentShader: 'varying float vL; varying vec2 u; void main(){ float e = max(0., 1. - dot(u, u)); gl_FragColor = vec4(vec3(1., .30, .05) * e * e * vL * .15, 1.); }' }); halos.renderOrder = 4; halos.frustumCulled = false; ball.add(halos);
  // ---------- the hero: two hinged half shells around one seed ----------
  const hero = new THREE.Group(), HZ = 0.21 * ACH_K; ball.add(hero);
  const v0 = v => v * 0.985 + 0.005, outer = fillGrid(gridGeo(32, 40), (u, v, o) => achenePoint(PI / 2 - PI * u, v0(v), 1, o)), inner = fillGrid(gridGeo(32, 40), (u, v, o) => achenePoint(-PI / 2 + PI * u, v0(v), 0.87, o));
  const T1 = V3(), rimG = sg => fillGrid(gridGeo(3, 40), (u, v, o) => { achenePoint(sg * PI / 2, v0(v), 1, o); achenePoint(sg * PI / 2, v0(v), 0.87, T1); o.lerp(T1, sg > 0 ? 1 - u : u); });
  paint(outer, shellC); paint(inner, (u, v) => mix3(pale, rgb('#cf7f22'), 0.6 + 0.3 * Math.sin(v * 3))); const rimC = () => rgb('#ffd98a'), half = mergeGeometries([outer, inner, paint(rimG(1), rimC), paint(rimG(-1), rimC)]); half.translate(0, 0, HZ);
  const shellM = seedPatch('heroShell', false), pv = [1, -1].map(sg => { const o = new THREE.Group(); o.position.z = -HZ; const m = new THREE.Mesh(half, shellM); m.scale.x = sg; o.add(m); hero.add(o); return o; }); hero.add(new THREE.Mesh(thread, shellM));
  const seedU = { value: 0 }, seedG = fillGrid(gridGeo(40, 32), (u, v, o) => achenePoint(-u * TAU, v0(v), 0.68, o), { wrapU: true });
  const seed = new THREE.Mesh(seedG, patch(phys({ color: '#f6e3b8', roughness: 0.4, clearcoat: 0.7, clearcoatRoughness: 0.2 }), 'kernel', { un: { uS: seedU }, vh: 'varying vec2 vU;', vert: 'vU = uv;', fh: 'uniform float uS; varying vec2 vU;', color: 'float rb = texture2D(uN, vec2(vU.x * 2., vU.y * .4)).r; diffuseColor.rgb *= mix(vec3(.80, .52, .26), vec3(1.), smoothstep(.25, .6, rb)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.42, .19, .05), smoothstep(.88, 1., vU.y) * .7);', emis: 'totalEmissiveRadiance += vec3(1., .50, .12) * uS * (.32 + .5 * fres);' })); hero.add(seed);
  const halo = glowSprite([1, 0.5, 0.12], 5); halo.position.z = 0.1; halo.scale.set(1, 1.15, 1); hero.add(halo);
  // ---------- fine hairs and dew ----------
  const NH = 1700, hair = new THREE.InstancedMesh(tube([V3(0, 0, -0.03), V3(0.01, 0, 0.12), V3(0.05, 0, 0.24), V3(0.13, 0, 0.34)], v => lerp(0.0052, 0.0014, v), 5, 7), patch(phys({ color: '#ffc9b0', roughness: 0.4 }), 'hair', { emis: 'totalEmissiveRadiance += vec3(1., .42, .28) * (.07 + .22 * fres);', out: CALM }), NH);
  for (let i = 0, k = 0; i < NH && k < 20000; k++) { const a = lerp(-1.5, 1.5, r()), b = lerp(-1.15, 1.15, r()); d.set(Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)); const [w, q] = relief(d); if (w > 0.45) continue; const s = 0.55 + 0.6 * r(); M.copy(frame(d, r() * TAU)).scale(V3(s, s, s)).setPosition(d.clone().multiplyScalar(R - 0.24 * w + 0.045 * q)); hair.setMatrixAt(i++, M); } ball.add(hair);
  const ND = 85, dewG = new THREE.SphereGeometry(1, 26, 18), dew = new THREE.InstancedMesh(dewG, patch(phys({ color: '#4a0306', roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.02 }), 'dew', { emis: 'float lo = smoothstep(-.1, 1., dot(gn, normalize(vec3(.55, -.62, .45)))); totalEmissiveRadiance += mix(vec3(.10, .002, .004), vec3(1.15, .15, .07), lo * lo) * .8 + vec3(1., .5, .4) * fres * .35;', out: CALM }), ND);
  for (let i = 0, k = 0; i < ND && k < 4000; k++) { const a = lerp(-1.3, 1.3, r()), b = lerp(-1.1, 1.0, r()); d.set(Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)); const [w, q] = relief(d); if (w > 0.36 || d.z > 0.996) continue; const s = 0.03 + 0.095 * r() * r(); M.copy(frame(d, r() * TAU)).scale(V3(s, s * (1 + 0.15 * r()), s * 0.72)).setPosition(d.clone().multiplyScalar(R - 0.24 * w + 0.045 * q + s * 0.12)); dew.setMatrixAt(i++, M); } ball.add(dew);
  // ---------- light ----------
  const key = new THREE.DirectionalLight(0xfff1e0, 2.6); key.position.set(-5, 5, 6); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -3.6, right: 3.6, top: 3.6, bottom: -3.6, near: 1, far: 18 }); key.shadow.bias = -0.0006; key.shadow.normalBias = 0.02; key.shadow.radius = 4;
  const rim = new THREE.DirectionalLight(0xffb070, 3.2); rim.position.set(4, 7, -3); scene.add(key, rim, new THREE.HemisphereLight(0xffd8cc, 0x50060c, 0.6)); [skin, ach, hair, dew].forEach(m => { m.receiveShadow = true; m.frustumCulled = false; }); ach.castShadow = dew.castShadow = true; hero.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); halo.castShadow = false;
  const CAM = [[0, 0, 4.4, 58, -14, 0.62, -0.50, 0.1], [18.6, 20.95, 5.5, 39, 0, 0, 0, 0], [20.95, 22.6, 4.7, 33, 4, 0, 0, 0], [22.6, 24.6, 4.45, 33, 9, 0, 0, 0]]; // distance, tilt, azimuth, ball turn x, ball turn y, roll
  function update(t) {
    U.uHz.value.set(0.05, 0.004, 0.008); const [dist, tilt, az, rx, ry, rz] = keys(t, CAM); U.uHk.value = dist + 0.3; const e = (tilt + 0.5 * Math.sin(t * 0.8)) * D2R, a = az * D2R;
    ball.rotation.set(rx, ry, rz); camera.position.set(dist * Math.cos(e) * Math.sin(a), -dist * Math.sin(e), dist * Math.cos(e) * Math.cos(a)); camera.up.set(0, 1, 0); camera.lookAt(0, 0, 0); camera.setViewOffset(W, H, 0, 10, W, H); back.material.uniforms.o.value.set(ry * 0.08 + a * 0.05, -rx * 0.05);
    const k = eio(prog(t, 21.45, 22.75)), up = esin(prog(t, 21.3, 22.2)); hero.position.set(0, 0, R - 0.12 + 0.24 * up); pv[0].rotation.y = 0.98 * k + 0.02 * Math.sin(t * 2.2) * k; pv[1].rotation.y = -pv[0].rotation.y;
    seed.position.z = 0.09 * k; const gk = esin(prog(t, 21.7, 22.9)); seedU.value = gk * (0.85 + 0.15 * Math.sin(t * 2.6)); glowU.value = 0.30 * esin(prog(t, 20.7, 21.4)) * (1 - 0.6 * k); halo.material.uniforms.k.value = 0.10 * esin(prog(t, 20.8, 21.5)) + 0.16 * gk;
  }
  return { scene, camera, update };
}

// =====================================================================================================================
// 3. Fruit salad. The pile is packed once when the scene is built; each piece then follows a closed-form fall into its place.
// =====================================================================================================================
function makeSalad(envMap) {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, W / H, 0.1, 100), r = rng(2024); scene.environment = envMap; scene.environmentIntensity = 0.42;
  const bg = canvas(360, 640, (x, w, h) => {
    const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#1a0820'); g.addColorStop(0.22, '#3a1230'); g.addColorStop(0.38, '#7c2f2c'); g.addColorStop(0.47, '#c06a28'); g.addColorStop(1, '#6a2c18'); x.fillStyle = g; x.fillRect(0, 0, w, h);
    const s = x.createRadialGradient(w * 0.16, h * 0.4, 5, w * 0.16, h * 0.4, w * 0.8); s.addColorStop(0, 'rgba(255,200,110,.55)'); s.addColorStop(1, 'rgba(255,140,60,0)'); x.fillStyle = s; x.fillRect(0, 0, w, h); x.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 46; i++) { const px = r() * w, py = h * (0.14 + 0.33 * r()), q = 8 + 24 * r(), a = (0.04 + 0.12 * r()) * smooth(0.1, 0.4, py / h), c = r() < 0.25 ? '255,110,110' : r() < 0.4 ? '170,190,80' : '255,190,90', f = x.createRadialGradient(px, py, 0, px, py, q); f.addColorStop(0, `rgba(${c},${a * 0.7})`); f.addColorStop(0.82, `rgba(${c},${a})`); f.addColorStop(1, `rgba(${c},0)`); x.fillStyle = f; x.fillRect(px - q, py - q, 2 * q, 2 * q); }
  });
  scene.add(screenQuad('uniform sampler2D a; uniform vec2 o; void main(){ gl_FragColor = vec4(texture2D(a, (u - .5) * .86 + .5 + o).rgb * .85, 1.); }', { a: { value: ctex(blurred(bg, 2.5)) }, o: { value: new THREE.Vector2() } })); const back = scene.children[0];
  // ---------- table ----------
  const wood = canvas(1024, 1024, (x, w, h) => { const q = rng(8); for (let b = 0; b < 5; b++) { const x0 = b * w / 5, bw = w / 5, l = 27 + 9 * q(); x.save(); x.beginPath(); x.rect(x0, 0, bw, h); x.clip(); x.fillStyle = `hsl(${23 + 5 * q()},52%,${l}%)`; x.fillRect(x0, 0, bw, h);
    const cx = x0 + bw * (0.3 + 0.4 * q()), ph = q() * 6; for (let i = 0; i < 90; i++) { const o = (i - 45) / 45 * bw * 0.9; x.strokeStyle = `hsla(${18 + 10 * q()},55%,${10 + 40 * q()}%,${0.08 + 0.2 * q()})`; x.lineWidth = 0.6 + 2.2 * q(); x.beginPath(); for (let y = -10; y <= h + 10; y += 16) { const z = y / h * TAU; x.lineTo(cx + o + 9 * Math.sin(z + ph) + 5 * Math.sin(2 * z + ph * 2) + 16 * Math.sign(o) * Math.exp(-Math.pow((y - h * 0.4 - ph * 40) / 60, 2)) * Math.exp(-Math.abs(o) / 26), y); } x.stroke(); }
    x.restore(); x.fillStyle = 'rgba(14,4,2,.85)'; x.fillRect(x0 - 2, 0, 4, h); x.fillStyle = 'rgba(255,200,130,.20)'; x.fillRect(x0 + 3, 0, 2, h); } });
  const wt = ctex(wood, true); wt.repeat.set(2.2, 2.2); wt.anisotropy = 8; const tg = new THREE.CircleGeometry(10.5, 96); tg.rotateX(-PI / 2); for (let i = 0, p = tg.attributes.position; i < p.count; i++) tg.attributes.uv.setXY(i, p.getX(i) / 13.6 + 0.5, 0.5 - p.getZ(i) / 13.6);
  const table = new THREE.Mesh(tg, patch(phys({ map: wt, transparent: true, roughness: 0.5, clearcoat: 0.45, clearcoatRoughness: 0.3 }), 'table', { color: `float rr = length(vW.xz), gobo = smoothstep(.36, .60, texture2D(uN, vW.xz * vec2(.035, .05) + vec2(.12, .3)).r); diffuseColor.rgb *= mix(.55, 1.25, gobo) * (1. - .6 * smoothstep(1.35, .75, rr));`, rough: 'roughnessFactor = .38 + .3 * (1. - diffuseColor.r);',
    emis: 'float ca = exp(-pow((length(vW.xz - vec2(.75, .5)) - 1.55) * 3., 2.)) * smoothstep(-.2, 1.4, dot(vW.xz, vec2(.8, .55))); float cn = texture2D(uN, vW.xz * .22).r; totalEmissiveRadiance += vec3(1., .42, .12) * ca * smoothstep(.36, .62, cn) * .42;', out: 'gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(.42, .13, .035), smoothstep(5., 10.5, length(vW.xz))); gl_FragColor.a = 1. - smoothstep(8.2, 10.4, length(vW.xz)); gl_FragColor.rgb *= 1. - .45 * smoothstep(2.6, 5.2, vW.z);' })); table.receiveShadow = true; table.renderOrder = -10; scene.add(table);

  // ---------- fruit pieces, each modelled around its own centre with its best side towards +y ----------
  const lathe = (pts, seg = 40) => { const sp = new THREE.CatmullRomCurve3(pts.map(p => V3(p[0], p[1]))), n = 24, P = sp.getPoints(n); return fillGrid(gridGeo(seg, n), (u, v, o) => { const p = P[Math.round(v * n)], a = u * TAU; o.set(p.x * Math.sin(a), p.y, p.x * Math.cos(a)); }, { wrapU: true }); };
  const slice = lathe([[0.001, -0.085], [0.15, -0.085], [0.29, -0.083], [0.335, -0.05], [0.345, 0], [0.335, 0.05], [0.29, 0.083], [0.15, 0.085], [0.001, 0.085]]);
  const strawR = v => 0.33 * Math.pow(Math.sin(PI * Math.pow(clamp(v, 0.003, 0.997), 0.72)), 0.62), SLN = 0.86;
  const berryHalf = mergeGeometries([fillGrid(gridGeo(28, 28), (u, v, o) => { const q = strawR(v), a = u * PI; o.set((v - 0.45) * SLN, 0.1 - q * Math.sin(a), q * Math.cos(a)); }), fillGrid(gridGeo(28, 28), (u, v, o) => { const q = strawR(v), a = 2 * u - 1; o.set((v - 0.45) * SLN, 0.1 + 0.025 * (1 - a * a * a * a), q * a); })]); { const nn = 29 * 29, f = new Float32Array(nn * 2); f.fill(1, nn); berryHalf.setAttribute('aF', new THREE.BufferAttribute(f, 1)); }
  { const p = berryHalf.attributes.position, m = berryHalf.attributes.normal, nn = 29 * 29; if (m.getY(14 * 29 + 14) > 0) for (let i = 0; i < nn; i++) m.setXYZ(i, -m.getX(i), -m.getY(i), -m.getZ(i)); if (m.getY(nn + 14 * 29 + 14) < 0) for (let i = nn; i < 2 * nn; i++) m.setXYZ(i, -m.getX(i), -m.getY(i), -m.getZ(i)); }
  const grape = new THREE.SphereGeometry(0.25, 30, 20); grape.scale(1, 1.18, 1);
  const cube = new RoundedBoxGeometry(0.46, 0.42, 0.46, 5, 0.07);
  const blue = fillGrid(gridGeo(40, 30), (u, v, o) => { const a = u * TAU, th = PI * (1 - v), lobe = 0.5 + 0.5 * Math.cos(a * 5), q = 0.185 * (1 - 0.30 * Math.exp(-Math.pow(th / 0.24, 4)) + (0.05 + 0.09 * lobe) * Math.exp(-Math.pow((th - 0.40) / 0.10, 2))); o.set(q * Math.sin(th) * Math.sin(a), q * Math.cos(th) * 0.92, q * Math.sin(th) * Math.cos(a)); }, { wrapU: true });
  const mint = fillGrid(gridGeo(14, 40), (u, v, o) => { const x = u * 2 - 1, w = 0.25 * Math.pow(Math.sin(PI * Math.pow(0.02 + 0.97 * v, 0.8)), 0.75) * (1 + 0.09 * Math.abs(Math.sin(v * 34)) * Math.abs(x)), vein = Math.abs(Math.sin((v * 9 - Math.abs(x) * 1.6) * PI)); o.set(x * w, 0.06 * x * x + 0.018 * vein * (1 - x * x) * Math.abs(x) * 2 - 0.42 * (v - 0.35) * (v - 0.35), -(v - 0.35) * 0.82); });
  const VU = { vh: 'varying vec2 vU;', vert: 'vU = uv;', fh: 'varying vec2 vU;' }, SSS = 'float ws = clamp(dot(gn, normalize(vec3(-.4, .85, -.35))) * .5 + .5, 0., 1.);';
  const mats = {
    slice: patch(phys({ roughness: 0.42, clearcoat: 0.6, clearcoatRoughness: 0.22 }), 'slice', { color: `float q = length(vO.xz) / .345, a = atan(vO.x, vO.z), lobe = .5 + .5 * cos(a * 3.), n1 = texture2D(uN, vO.xz * .9).r, ray = texture2D(uN, vec2(a * 2.6, .3)).g; vec3 cc = mix(vec3(.80, .58, .22), vec3(.86, .67, .30), n1); cc = mix(cc, vec3(.74, .47, .11), smoothstep(.86, .97, q));
        float core = 1. - smoothstep(.40, .52, q * (1.18 - .28 * lobe)); cc = mix(cc, vec3(.72, .48, .13), core * .55); cc *= 1. - .14 * smoothstep(.5, .7, ray) * (1. - core) * step(q, .92); float sd = smoothstep(.115, .05, length(vec2((q - .24) * 1.1, (abs(fract(a * 3. / 6.2832 + .5) - .5) - .14) * .75))); cc = mix(cc, vec3(.16, .075, .03), sd * .85); diffuseColor.rgb = cc;`, emis: `${SSS} totalEmissiveRadiance += diffuseColor.rgb * (.06 + .16 * ws);` }),
    straw: patch(phys({ roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.12, side: THREE.DoubleSide }), 'straw', { vh: 'varying vec2 vU; varying float vF; attribute float aF;', vert: 'vU = uv; vF = aF;', fh: 'varying vec2 vU; varying float vF;',
      color: `float n1 = texture2D(uN, vU * vec2(1.3, .8)).r; vec2 sg = vec2(vU.x * 5., vU.y * 9.); sg.x += .5 * mod(floor(sg.y), 2.); vec2 sf = (fract(sg) - .5) * vec2(1.25, .8); float sd = smoothstep(.16, .11, length(sf)), dm = smoothstep(.34, .14, length(sf)); vec3 sk = mix(mix(vec3(.62, .006, .012), vec3(.80, .03, .018), n1), vec3(.92, .60, .16), sd); sk *= 1. - .35 * dm * (1. - sd);
        float q = abs(vU.x * 2. - 1.), e = max(q, abs(vU.y - .47) * 1.95), st = texture2D(uN, vec2(vU.y * 3.4, q * .35)).g; vec3 ct = mix(vec3(.95, .55, .38), vec3(.86, .075, .045), smoothstep(.10, .62, e + (st - .5) * .55)); ct = mix(ct, vec3(.80, .012, .018), smoothstep(.70, .97, e)); ct = mix(ct, vec3(.90, .22, .13), smoothstep(.16, .05, abs(e - .33)) * .4); diffuseColor.rgb = mix(sk, ct, vF);`,
      normal: 'normal = normalize(normal + mat3(viewMatrix) * vec3(sf.x, 0., sf.y) * dm * (1. - vF) * 1.3);', emis: `${SSS} totalEmissiveRadiance += diffuseColor.rgb * (.08 + .22 * ws) + vec3(.6, .03, .02) * fres * .3;` }),
    grape: patch(phys({ roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.08 }), 'grape', { color: 'float bl = texture2D(uN, vO.xy * 1.4 + vO.z).r; vec3 gc = diffuseColor.rgb; diffuseColor.rgb = mix(gc, gc * .5 + vec3(.10, .09, .13), smoothstep(.5, .75, bl) * .4); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.16, .09, .03), smoothstep(.285, .293, vO.y));', rough: 'roughnessFactor = .16 + .25 * smoothstep(.45, .7, bl);', emis: `${SSS} totalEmissiveRadiance += gc * (.12 + .45 * ws * ws + .5 * fres);` }),
    cube: patch(phys({ roughness: 0.34, clearcoat: 0.5, clearcoatRoughness: 0.24 }), 'cube', { color: 'float n1 = texture2D(uN, vO.xy * vec2(.9, .5) + vO.z * .7).r, n2 = texture2D(uN, vO.yz * 2.2 + vO.x).g; diffuseColor.rgb *= .74 + .5 * n1; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1., .80, .5), smoothstep(.55, .75, n2) * .25);', normal: 'normal = normalize(normal + mat3(viewMatrix) * (vec3(n1, n2, n1) - .48) * .22);', emis: `${SSS} totalEmissiveRadiance += diffuseColor.rgb * (.08 + .26 * ws + .25 * fres);` }),
    blue: patch(phys({ roughness: 0.46, clearcoat: 0.35, clearcoatRoughness: 0.3 }), 'blue', { color: 'float bl = texture2D(uN, vO.xz * 2. + vO.y).r; diffuseColor.rgb = mix(vec3(.018, .022, .085), vec3(.11, .16, .38), smoothstep(.28, .66, bl) * .85); float th = length(vO.xz); diffuseColor.rgb *= 1. - .85 * smoothstep(.062, .035, th) * step(0., vO.y);', emis: 'totalEmissiveRadiance += vec3(.10, .15, .42) * fres * .5;' }),
    mint: patch(phys({ roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.25, side: THREE.DoubleSide }), 'mint', { ...VU, color: 'float x = abs(vU.x * 2. - 1.), vn = abs(sin((vU.y * 9. - x * 1.6) * 3.14159)); vec3 cc = mix(vec3(.035, .20, .03), vec3(.13, .46, .06), smoothstep(.0, .8, vn)); cc = mix(cc, vec3(.36, .62, .20), smoothstep(.09, .02, x) * .8); diffuseColor.rgb = cc;', emis: `float bl = clamp(dot(-gn, normalize(vec3(-.5, .75, -.4))), 0., 1.); totalEmissiveRadiance += cc * (.08 + .8 * bl) + vec3(.3, .6, .15) * fres * .12;` }),
  };
  const geos = { slice, straw: berryHalf, grape, cube, blue, mint }, rad = { slice: 0.27, straw: 0.31, grape: 0.255, cube: 0.285, blue: 0.18, mint: 0.2 }, count = { slice: 24, straw: 27, grape: 24, cube: 22, blue: 34 };
  // ---------- pack the pile ----------
  const BH = 1.5, wall = y => 1.97 * Math.pow(clamp(y / BH, 0.02, 1), 0.42), bag = []; for (const k in count) for (let i = 0; i < count[k]; i++) bag.push({ k, o: r() }); bag.sort((a, b) => a.o - b.o);
  bag.forEach((b, i) => { b.r = rad[b.k]; const a = i * 2.4, q = 1.2 * Math.sqrt(r()); b.p = V3(Math.cos(a) * q, 0.4 + i * 0.022, Math.sin(a) * q); });
  for (let it = 0; it < 520; it++) { for (const b of bag) b.p.y -= 0.016 * (1 - it / 560);
    for (let i = 0; i < bag.length; i++) for (let j = i + 1; j < bag.length; j++) { const a = bag[i], b = bag[j], dx = b.p.x - a.p.x, dy = b.p.y - a.p.y, dz = b.p.z - a.p.z, m = (a.r + b.r) * 0.93, d2 = dx * dx + dy * dy + dz * dz; if (d2 >= m * m || d2 < 1e-9) continue; const l = Math.sqrt(d2), f = (m - l) / l * 0.42; a.p.x -= dx * f; a.p.y -= dy * f; a.p.z -= dz * f; b.p.x += dx * f; b.p.y += dy * f; b.p.z += dz * f; }
    for (const b of bag) { b.p.y = Math.max(b.p.y, b.r + 0.12); const lim = Math.max(0.05, b.p.y < BH ? wall(b.p.y - b.r * 0.35) - b.r * 1.08 : 1.95 - b.r * 1.08 - (b.p.y - BH) * 0.95), q = Math.hypot(b.p.x, b.p.z); if (q > lim) { b.p.x *= lim / q; b.p.z *= lim / q; } } }
  const top = Math.max(...bag.map(b => b.p.y)); [[-0.16, 0.10, 0.6], [0.24, 0.12, -0.7], [0.03, -0.22, 2.9], [0.02, 0.30, 0.0], [-0.95, 0.62, 1.4], [1.02, 0.55, -1.2], [0.35, 1.12, 0.5]].forEach(([x, z, yaw], i) => { let y = 0; for (const b of bag) if (b.k !== 'mint') { const q = Math.hypot(b.p.x - x, b.p.z - z); if (q < b.r) y = Math.max(y, b.p.y + Math.sqrt(b.r * b.r - q * q)); } bag.push({ k: 'mint', r: 0.2, p: V3(x, y + 0.1, z), yaw, late: true }); });
  const camD = V3(0, 0.36, 0.93), Yup = V3(0, 1, 0), pal = { grape: ['#5a1038', '#8fae2c', '#6e1744', '#9dbb3a'], cube: ['#ff6f0c', '#ff6408', '#9cc236', '#ff7c12'] };
  const pieces = bag.map((b, i) => {
    const nrm = V3(b.p.x * 0.45, 0.85, b.p.z * 0.45).addScaledVector(camD, b.k === 'mint' ? 0.2 : 0.75).add(V3(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(b.k === 'mint' ? 0.3 : 0.8)).normalize(); if (b.k === 'grape') nrm.set(r() - 0.5, r() * 0.5, r() - 0.5).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(Yup, nrm).multiply(new THREE.Quaternion().setFromAxisAngle(Yup, b.yaw ?? r() * TAU));
    return { ...b, q, s: 0.94 + 0.12 * r(), T: b.late ? 26.25 + 0.05 * (i % 7) : 24.72 + 1.5 * clamp((b.p.y - 0.3) / (top - 0.3)) + 0.16 * (r() - 0.5), ax: V3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), w: (1.6 + 1.8 * r()) * (r() < 0.5 ? -1 : 1), dx: (r() - 0.5) * 0.5, dz: (r() - 0.5) * 0.4, ph: r() * TAU, c: pal[b.k] ? pal[b.k][Math.floor(r() * 4)] : null };
  });
  // a few pieces already lie on the table beside the bowl
  [['blue', -2.15, 1.35], ['blue', -1.85, 1.62], ['blue', 2.2, 1.15], ['grape', 2.05, 1.62, 1], ['blue', -2.35, 0.5]].forEach(([k, x, z, g], i) => pieces.push({ k, p: V3(x, k === 'blue' ? 0.17 : 0.25, z), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(g ? 1.45 : 0.6, i, g ? 0.3 : 0.4 * i)), s: 1, T: 0, ax: Yup, w: 0, dx: 0, dz: 0, ph: 0, c: k === 'grape' ? '#8fae2c' : null }));
  const inst = {}; for (const k in geos) { const l = pieces.filter(p => p.k === k), m = new THREE.InstancedMesh(geos[k], mats[k], l.length); l.forEach((p, i) => { p.i = i; if (p.c) m.setColorAt(i, new THREE.Color(p.c)); }); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; scene.add(m); inst[k] = m; }
  // ---------- juice drops: thrown up as fruit lands, some come to rest on the table ----------
  const ND = 74, drops = Array.from({ length: ND }, () => { const a = r() * TAU, q = 1.55 + 0.25 * r(), v = 0.9 + 1.3 * r(); return { T: 24.95 + 1.35 * r(), x: Math.cos(a) * q, z: Math.sin(a) * q, vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: 2.6 + 2.6 * r(), y0: 1.7, s: 0.022 + 0.05 * r() * r(), c: r() }; }), dropM = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 18, 12), patch(phys({ roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.03 }), 'drop', { emis: 'totalEmissiveRadiance += diffuseColor.rgb * (.35 + .8 * smoothstep(-.2, 1., dot(gn, normalize(vec3(.4, -.7, .4)))));' }), ND); drops.forEach((q, i) => dropM.setColorAt(i, new THREE.Color(q.c < 0.6 ? '#d81a14' : q.c < 0.85 ? '#ff8a1e' : '#f7c24a'))); dropM.frustumCulled = false; dropM.castShadow = true; scene.add(dropM);
  // ---------- glass bowl ----------
  const gp = [], add = (x, y) => gp.push(V3(x, y)); for (let i = 0; i <= 16; i++) { const y = 0.1 + (BH - 0.1) * Math.pow(i / 16, 1.5); add(wall(y) + 0.02, y); } const inn = gp.slice(), out = [V3(0.02, 0.0), V3(0.75, 0.0), V3(0.82, 0.05), V3(0.86, 0.12), ...inn.slice(4).map(p => V3(p.x + 0.075, p.y - 0.02))];
  const lat = (P, flip) => { const cv = new THREE.CatmullRomCurve3(P), n = 36; const Q = cv.getSpacedPoints(n); return fillGrid(gridGeo(112, n), (u, v, o) => { const p = Q[Math.round(v * n)], a = (flip ? -u : u) * TAU; o.set(p.x * Math.sin(a), p.y, p.x * Math.cos(a)); }, { wrapU: true }); };
  const rimT = new THREE.TorusGeometry(2.03, 0.05, 16, 160); rimT.rotateX(PI / 2); rimT.translate(0, BH, 0);
  const glassG = mergeGeometries([lat(out, false), lat([V3(0.02, 0.1), V3(0.4, 0.1), ...inn.slice(2)], true), rimT]);
  const glassMat = side => { const m = patch(phys({ color: '#050608', roughness: 0.04, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.02, transparent: true, depthWrite: false, side, premultipliedAlpha: true, envMapIntensity: 1.5 }), 'glass' + side, { haze: false }), f = m.onBeforeCompile; m.onBeforeCompile = s => { f(s); s.fragmentShader = s.fragmentShader.replace('#include <premultiplied_alpha_fragment>', 'float fa = pow(1. - abs(dot(normalize(vGN), vd)), 2.2); float ga = .035 + .30 * fa; gl_FragColor = vec4(min(outgoingLight, vec3(5.)) * .7 + vec3(.62, .74, .78) * ga * .2, ga);'); }; return m; };
  [[THREE.BackSide, 1], [THREE.FrontSide, 3]].forEach(([sd, o]) => { const m = new THREE.Mesh(glassG, glassMat(sd)); m.renderOrder = o; scene.add(m); });
  // ---------- light: low warm sun from behind left, soft front fill ----------
  const sun = new THREE.DirectionalLight(0xffcf90, 2.7); sun.position.set(-6, 9.5, -3.2); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 24 }); sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.025; sun.shadow.radius = 5;
  const fill = new THREE.DirectionalLight(0xffe9d6, 0.95); fill.position.set(3, 5, 9); scene.add(sun, fill, new THREE.HemisphereLight(0xffdcc0, 0x7a3a1c, 0.5));
  const O = new THREE.Object3D(), Q = new THREE.Quaternion(), CAM = [[0, 0, 17.8, 17, -16, 1.35], [24.1, 26.4, 16.7, 22, -4, 1.2], [26.2, 30.2, 15.9, 25, 13, 1.2]];
  function update(t) {
    U.uHz.value.set(0.42, 0.13, 0.035); U.uHk.value = 21; const [dist, el, az, ty] = keys(t, CAM), e = el * D2R, a = az * D2R;
    camera.position.set(dist * Math.cos(e) * Math.sin(a), ty + dist * Math.sin(e), dist * Math.cos(e) * Math.cos(a)); camera.lookAt(0, ty, 0); camera.setViewOffset(W, H, 0, -45, W, H); back.material.uniforms.o.value.set(a * 0.12, -e * 0.06);
    for (const p of pieces) {
      const d = p.T - t, u = Math.max(0, d), s = Math.max(0, -d), leafy = p.late ? 1 : 0, y = leafy ? 1.5 * u + 0.9 * u * u : 2.0 * u + 3.6 * u * u, sw = leafy * 0.35 * Math.sin(u * 4) * smooth(0, 0.5, u);
      const inward = 1 - 0.35 * smooth(0, 0.7, u); O.position.set(p.p.x * inward + p.dx * Math.min(u, 1.5) + sw, p.p.y + y + (p.T ? 0.15 * Math.abs(Math.sin(PI * s / 0.36)) * Math.exp(-5.5 * s) * (1 - leafy * 0.7) : 0), p.p.z * inward + p.dz * Math.min(u, 1.5));
      Q.setFromAxisAngle(p.ax, p.w * (leafy ? 0.7 : 1) * u + (p.T ? 0.16 * Math.sin(s * 13) * Math.exp(-6 * s) : 0)); O.quaternion.copy(Q).multiply(p.q); O.scale.setScalar(p.s); O.updateMatrix(); inst[p.k].setMatrixAt(p.i, O.matrix);
    }
    for (const k in inst) inst[k].instanceMatrix.needsUpdate = true;
    drops.forEach((q, i) => { const s = t - q.T, G = 3.4, end = (q.vy + Math.sqrt(q.vy * q.vy + 4 * G * (q.y0 - q.s * 0.3))) / (2 * G), k = Math.min(Math.max(0, s), end), fl = smooth(end, end + 0.12, s); O.position.set(q.x + q.vx * k, q.y0 + q.vy * k - G * k * k, q.z + q.vz * k); O.quaternion.identity(); const z = s <= 0 ? 0.0001 : q.s * smooth(0, 0.12, s); O.scale.set(z * (1 + 0.5 * fl), z * (1.15 - 0.75 * fl), z * (1 + 0.5 * fl)); O.updateMatrix(); dropM.setMatrixAt(i, O.matrix); }); dropM.instanceMatrix.needsUpdate = true;
  }
  return { scene, camera, update };
}

export function makeGarden({ envMap }) {
  U.uN.value = noiseTex();
  const make = { blossom: makeBlossom, skin: makeSkin, salad: makeSalad }, built = {}, at = t => (t < 13 ? 'blossom' : t < TL.scenes.macro[1] ? 'skin' : 'salad');
  let cur = null; const get = n => built[n] || (built[n] = make[n](envMap)), now = () => cur || (cur = get('blossom'));
  return { get scene() { return now().scene; }, get camera() { return now().camera; }, update(t) { U.uT.value = t; cur = get(at(t)); cur.update(t); } };
}
