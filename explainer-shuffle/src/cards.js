// Playing cards: own design (correct ranks and suits, crowns instead of court faces), drawn into one atlas; bendable instanced cards with real thickness.
import { THREE, C, PI, TAU, clamp, lerp } from './core.js';
export const CW = 0.716, TH = 0.0062; // width and thickness for a card of height 1 (thicker than life so edges read on a phone)
const CX = 300, CY = 420, COLS = 9, ROWS = 6, RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

function suit(c, s, x, y, r) { // 0 spade, 1 heart, 2 diamond, 3 club; r = half height
  c.save(); c.translate(x, y); c.scale(r, r); c.fillStyle = s === 1 || s === 2 ? C.red : C.black; c.beginPath();
  if (s === 2) { c.moveTo(0, -1); c.quadraticCurveTo(0.3, -0.42, 0.76, 0); c.quadraticCurveTo(0.3, 0.42, 0, 1); c.quadraticCurveTo(-0.3, 0.42, -0.76, 0); c.quadraticCurveTo(-0.3, -0.42, 0, -1); }
  else if (s === 1) { c.moveTo(0, 0.98); c.bezierCurveTo(-0.3, 0.5, -0.95, 0.15, -0.95, -0.4); c.bezierCurveTo(-0.95, -1.05, -0.15, -1.1, 0, -0.45); c.bezierCurveTo(0.15, -1.1, 0.95, -1.05, 0.95, -0.4); c.bezierCurveTo(0.95, 0.15, 0.3, 0.5, 0, 0.98); }
  else if (s === 0) { c.moveTo(0, -1); c.bezierCurveTo(0.3, -0.5, 0.95, -0.2, 0.95, 0.28); c.bezierCurveTo(0.95, 0.85, 0.25, 0.85, 0.1, 0.42); c.quadraticCurveTo(0.12, 0.85, 0.38, 1); c.lineTo(-0.38, 1); c.quadraticCurveTo(-0.12, 0.85, -0.1, 0.42); c.bezierCurveTo(-0.25, 0.85, -0.95, 0.85, -0.95, 0.28); c.bezierCurveTo(-0.95, -0.2, -0.3, -0.5, 0, -1); }
  else { c.arc(0, -0.52, 0.45, 0, TAU); c.closePath(); c.moveTo(0, 0.2); c.arc(-0.5, 0.2, 0.45, 0, TAU); c.closePath(); c.moveTo(0.95, 0.2); c.arc(0.5, 0.2, 0.45, 0, TAU); c.closePath(); c.moveTo(-0.16, -0.2); c.lineTo(0.16, -0.2); c.quadraticCurveTo(0.08, 0.8, 0.38, 1); c.lineTo(-0.38, 1); c.quadraticCurveTo(-0.08, 0.8, -0.16, -0.2); }
  c.fill(); c.restore();
}
const L = -1, R = 1, PIPS = { 2: [[0, -3], [0, 3]], 3: [[0, -3], [0, 0], [0, 3]], 4: [[L, -3], [R, -3], [L, 3], [R, 3]], 5: [[L, -3], [R, -3], [0, 0], [L, 3], [R, 3]], 6: [[L, -3], [R, -3], [L, 0], [R, 0], [L, 3], [R, 3]], 7: [[L, -3], [R, -3], [0, -1.5], [L, 0], [R, 0], [L, 3], [R, 3]], 8: [[L, -3], [R, -3], [0, -1.5], [L, 0], [R, 0], [0, 1.5], [L, 3], [R, 3]], 9: [[L, -3], [R, -3], [L, -1], [R, -1], [0, 0], [L, 1], [R, 1], [L, 3], [R, 3]], 10: [[L, -3], [R, -3], [0, -2], [L, -1], [R, -1], [L, 1], [R, 1], [0, 2], [L, 3], [R, 3]] };
function drawFace(c, id) {
  const s = Math.floor(id / 13), rk = id % 13, name = RANKS[rk], col = s === 1 || s === 2 ? C.red : C.black, mx = CX / 2, my = CY / 2;
  c.fillStyle = '#FFFAF0'; c.fillRect(0, 0, CX, CY);
  for (const k of [0, 1]) { c.save(); if (k) { c.translate(CX, CY); c.rotate(PI); } c.fillStyle = col; c.font = '700 66px Outfit'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.save(); c.translate(40, 48); c.scale(name === '10' ? 0.74 : 1, 1); c.fillText(name, 0, 0); c.restore(); suit(c, s, 40, 108, 23); c.restore(); }
  if (rk === 0) suit(c, s, mx, my, 92);
  else if (rk < 10) for (const [px, py] of PIPS[rk + 1]) { c.save(); c.translate(mx + px * 48, my + py * 45); if (py > 0) c.rotate(PI); suit(c, s, 0, 0, 30); c.restore(); }
  else { // court cards: a framed crown and letter
    c.strokeStyle = '#D9A53A'; c.lineWidth = 5; c.beginPath(); c.roundRect(76, 40, CX - 152, CY - 80, 14); c.stroke();
    const g = c.createLinearGradient(0, 60, 0, CY - 60); g.addColorStop(0, col); g.addColorStop(1, s === 1 || s === 2 ? '#8E0F2C' : '#352E6B'); c.fillStyle = g; c.beginPath(); c.roundRect(86, 50, CX - 172, CY - 100, 9); c.fill();
    const y = my - 62, w = 48, h = 46, n = rk === 10 ? 1 : rk === 11 ? 5 : 3; c.fillStyle = '#FFD25A'; c.beginPath(); c.moveTo(mx - w, y + h / 2);
    c.lineTo(mx - w, y - h / 2 + 8); for (let i = 0; i < n; i++) { const a = mx - w + (2 * w * i) / n, b = mx - w + (2 * w * (i + 1)) / n; c.lineTo(a, y - h / 2 + 10); c.lineTo((a + b) / 2, y - h / 2 - 16); c.lineTo(b, y - h / 2 + 10); } c.lineTo(mx + w, y + h / 2); c.closePath(); c.fill(); c.fillRect(mx - w, y + h / 2 + 5, 2 * w, 8);
    c.font = '700 112px Outfit'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(name, mx, my + 32); suit(c, 1, mx, my + 112, 0.01);
  }
}
function rimShade(c) { for (let k = 0; k < 7; k++) { c.strokeStyle = `rgba(70,45,30,${0.05 + 0.012 * k})`; c.lineWidth = 2 + 2 * (6 - k); c.beginPath(); c.roundRect(0, 0, CX, CY, 21); c.stroke(); } } // soft darker rim, so overlapping cards read apart
function drawBack(c) {
  c.fillStyle = '#FFF4DE'; c.fillRect(0, 0, CX, CY); c.save(); c.beginPath(); c.roundRect(15, 15, CX - 30, CY - 30, 12); c.clip();
  const g = c.createRadialGradient(CX / 2, CY / 2, 20, CX / 2, CY / 2, 250); g.addColorStop(0, '#F03A50'); g.addColorStop(1, '#B3122F'); c.fillStyle = g; c.fillRect(0, 0, CX, CY);
  const s = 34; c.lineWidth = 2.6; c.strokeStyle = 'rgba(255,205,96,.85)';
  for (let i = -14; i < 24; i++) { c.beginPath(); c.moveTo(CX / 2 + i * s - 300, CY / 2 - 300); c.lineTo(CX / 2 + i * s + 300, CY / 2 + 300); c.moveTo(CX / 2 + i * s + 300, CY / 2 - 300); c.lineTo(CX / 2 + i * s - 300, CY / 2 + 300); c.stroke(); }
  c.fillStyle = '#FFDf8E'; for (let j = -14; j <= 14; j++) for (let i = -9; i <= 9; i++) { c.beginPath(); c.arc(CX / 2 + i * s / 1 * 1 + (j % 2 ? s / 2 : 0), CY / 2 + j * s / 2 + s / 2 * 0, 4, 0, TAU); c.fill(); }
  c.translate(CX / 2, CY / 2); for (const [r, f] of [[86, '#FFD673'], [79, '#A50E2B'], [70, '#FFD673'], [66, '#C91B38']]) { c.fillStyle = f; c.beginPath(); for (let k = 0; k <= 96; k++) { const a = k / 96 * TAU, q = r * (1 + 0.07 * Math.cos(a * 12)); c.lineTo(Math.cos(a) * q, Math.sin(a) * q); } c.fill(); }
  c.fillStyle = '#FFE3A0'; for (let k = 0; k < 8; k++) { c.save(); c.rotate(k * PI / 4); c.beginPath(); c.moveTo(0, -8); c.quadraticCurveTo(17, -34, 0, -60); c.quadraticCurveTo(-17, -34, 0, -8); c.fill(); c.restore(); }
  c.fillStyle = '#A50E2B'; c.beginPath(); c.arc(0, 0, 13, 0, TAU); c.fill(); c.fillStyle = '#FFE3A0'; c.beginPath(); c.arc(0, 0, 7, 0, TAU); c.fill(); c.restore();
  c.strokeStyle = '#D9A53A'; c.lineWidth = 4; c.beginPath(); c.roundRect(22, 22, CX - 44, CY - 44, 8); c.stroke();
}
let ATLAS = null;
export function atlas() {
  if (ATLAS) return ATLAS; const cv = document.createElement('canvas'); cv.width = CX * COLS; cv.height = CY * ROWS; const c = cv.getContext('2d');
  for (let i = 0; i < 53; i++) { c.save(); c.translate((i % COLS) * CX, Math.floor(i / COLS) * CY); c.beginPath(); c.rect(0, 0, CX, CY); c.clip(); i < 52 ? drawFace(c, i) : drawBack(c); rimShade(c); c.restore(); }
  ATLAS = new THREE.CanvasTexture(cv); ATLAS.colorSpace = THREE.SRGBColorSpace; ATLAS.anisotropy = 4; ATLAS.generateMipmaps = true; ATLAS.minFilter = THREE.LinearMipmapLinearFilter; return ATLAS;
}

// rows of vertices along the long side, so a card can bend; narrower rows at the ends make the round corners
function cardGeometry(mid, corner) {
  const r = 0.05, rows = []; for (let i = 0; i <= corner; i++) { const a = (i / corner) * PI / 2; rows.push([-0.5 + r - r * Math.cos(a), CW / 2 - r + r * Math.sin(a), -Math.cos(a), Math.sin(a)]); }
  const up = rows.map(([y, w, ny, nx]) => [-y, w, -ny, nx]).reverse(); for (let i = 1; i < mid; i++) rows.push([lerp(-0.5 + r, 0.5 - r, i / mid), CW / 2, 0, 1]); rows.push(...up);
  const P = [], N = [], K = [], I = [], n = rows.length;
  for (const s of [1, -1]) { const b = P.length / 3; rows.forEach(([y, w]) => { for (const x of [-w, w]) { P.push(x, y, s * TH / 2); N.push(0, 0, s); K.push(s); } }); for (let i = 0; i < n - 1; i++) { const a = b + i * 2; if (s > 0) I.push(a, a + 1, a + 3, a, a + 3, a + 2); else I.push(a, a + 3, a + 1, a, a + 2, a + 3); } }
  const loop = [...rows.map(([y, w, ny, nx]) => [w, y, nx, ny]), ...rows.slice().reverse().map(([y, w, ny, nx]) => [-w, y, -nx, ny])], b = P.length / 3, m = loop.length;
  loop.forEach(([x, y, nx, ny]) => { for (const s of [-1, 1]) { P.push(x, y, s * TH / 2); N.push(nx, ny, 0); K.push(0); } });
  for (let i = 0; i < m; i++) { const a = b + i * 2, c = b + ((i + 1) % m) * 2; I.push(a, c, c + 1, a, c + 1, a + 1); }
  const g = new THREE.InstancedBufferGeometry(), at = (k, v, s) => g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(v), s)); at('position', P, 3); at('normal', N, 3); at('aKind', K, 1); g.setIndex(I); return g;
}
const VHEAD = 'attribute float aKind; attribute vec4 aCard; varying vec2 vC; varying float vK; varying vec4 vI;\n';
const BENDN = `float th = aCard.y * position.y, cth = cos(th), sth = sin(th); vec3 objectNormal = vec3(normal.x, normal.y * cth - normal.z * sth, normal.y * sth + normal.z * cth);`;
const BENDP = `float th2 = aCard.y * position.y, bb = abs(aCard.y) < 1e-3 ? 1e-3 : aCard.y; vec3 transformed = abs(aCard.y) < 1e-3 ? position : vec3(position.x, sin(th2) / bb - sin(th2) * position.z, (1. - cos(th2)) / bb + cos(th2) * position.z);
  vK = aKind; vI = aCard; float cid = aKind > 0. ? floor(aCard.x + .5) : 52.; vec2 cuv = vec2(position.x / ${CW} * (aKind < 0. ? -1. : 1.) + .5, .5 - position.y); vC = (vec2(mod(cid, ${COLS}.), floor(cid / ${COLS}.)) + cuv) / vec2(${COLS}., ${ROWS}.); vC.y = 1. - vC.y;`;
export function makeCards({ count, envMap, detail = 14, corner = 4, shadow = true, glowColor = '#FFB42E' }) {
  const g = cardGeometry(detail, corner), info = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4); g.setAttribute('aCard', info); // id, bend, glow, dim
  const patch = s => { s.vertexShader = VHEAD + s.vertexShader.replace('#include <beginnormal_vertex>', BENDN).replace('#include <begin_vertex>', BENDP); };
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.42, metalness: 0, envMap, envMapIntensity: 0.32 }), uA = { value: atlas() }, uG = { value: new THREE.Color(glowColor) };
  mat.onBeforeCompile = s => { patch(s); s.uniforms.uA = uA; s.uniforms.uG = uG; s.fragmentShader = 'uniform sampler2D uA; uniform vec3 uG; varying vec2 vC; varying float vK; varying vec4 vI;\n' + s.fragmentShader
    .replace('#include <map_fragment>', 'bool edge = abs(vK) < .98; vec3 base = edge ? vec3(.90, .84, .72) : texture2D(uA, vC).rgb; diffuseColor.rgb = base * vI.w * .88;')
    .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += base * vI.w * .10 + uG * vI.z * (edge ? 1.0 : .16 * base.r);'); };
  mat.customProgramCacheKey = () => 'cards';
  const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); dm.onBeforeCompile = patch; dm.customProgramCacheKey = () => 'cardsD';
  const mesh = new THREE.InstancedMesh(g, mat, count); mesh.frustumCulled = false; mesh.customDepthMaterial = dm; mesh.castShadow = mesh.receiveShadow = shadow;
  const M = new THREE.Matrix4(), S = new THREE.Vector3();
  return { mesh, set(i, o, id = i, scale = 1, glow = 0, dim = 1) { M.compose(o.p, o.q, S.setScalar(Math.max(1e-4, scale))); mesh.setMatrixAt(i, M); info.setXYZW(i, id, o.b, glow, dim); }, setMat(i, m, id, b, glow = 0) { mesh.setMatrixAt(i, m); info.setXYZW(i, id, b, glow, 1); }, commit() { mesh.instanceMatrix.needsUpdate = true; info.needsUpdate = true; } };
}

// ---------- poses: position, turn, bend ----------
export const pose = () => ({ p: new THREE.Vector3(), q: new THREE.Quaternion(), b: 0 });
const m4 = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), HALF = new THREE.Quaternion(0, 0, 1, 0), qq = new THREE.Quaternion();
export function planar(o, x, y, z, dx, dy, nx, ny, b) { Y.set(dx, dy, 0); Z.set(nx, ny, 0); X.crossVectors(Y, Z); m4.makeBasis(X, Y, Z); o.q.setFromRotationMatrix(m4); o.p.set(x, y, z); o.b = b; return o; }
// a card looks the same after half a turn in its own plane, so take the shorter way round
export const nearer = (A, B) => { qq.copy(B.q).multiply(HALF); return Math.abs(A.q.dot(B.q)) > Math.abs(A.q.dot(qq)) ? 0 : 1; };
// half: 0 = take B as it is, 1 = half a turn on; give it when the poses move, so that the choice never flips midway
export function blend(o, A, B, k, lift = 0, half = nearer(A, B)) { if (k <= 0) { o.p.copy(A.p); o.q.copy(A.q); o.b = A.b; return o; } qq.copy(B.q); if (half) qq.multiply(HALF); o.q.copy(A.q).slerp(qq, k); o.p.copy(A.p).lerp(B.p, k); o.p.y += lift * Math.sin(PI * k); o.b = lerp(A.b, B.b, k); return o; }
// table riffle: card j (0 = lowest) of the left (s = 0) or right (s = 1) packet of n. held: 1 = lifted by the thumb, 0 = fallen; xs: half distance between packets
export function riffle(o, j, s, held, xs, n = 26) {
  const a = held * (0.42 + 0.006 * j * 26 / n), b = -0.85 * held, lv = lerp((2 * j + s) * TH, j * TH, held) + TH / 2, y = -0.5, e1 = Math.abs(b) < 1e-3 ? y : Math.sin(b * y) / b, e2 = Math.abs(b) < 1e-3 ? 0 : (1 - Math.cos(b * y)) / b, ca = Math.cos(a), sa = Math.sin(a);
  const px = -(xs + 0.5) - (e1 * ca + e2 * sa), py = lv - (e1 * sa - e2 * ca), g = s ? -1 : 1; return planar(o, g * px, py, 0, g * ca, sa, g * sa, -ca, b);
}
// the interlaced deck standing up as an arch; bow = curvature
export function arch(o, lv, s, bow, xs) { const k = Math.max(bow, 1e-3), c = s ? xs : -xs, f = k * c, g = s ? -1 : 1, y = (Math.cos(f) - Math.cos(k * (xs + 0.5))) / k; return planar(o, Math.sin(f) / k + Math.sin(f) * lv * TH, y + Math.cos(f) * lv * TH + TH / 2, 0, g * Math.cos(f), -g * Math.sin(f), -Math.sin(f), -Math.cos(f), bow); }
