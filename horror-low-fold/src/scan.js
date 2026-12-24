// The survey as light: clouds of laser dots measured by tools/makescans (see there). Nothing in this file is modelled: every dot is a simulated laser hit.
//   await loadScans(['back', 'house'])                      decode what a chapter needs, once, at load
//   const c = makeCloud('back', { size, glow, color })      c.object goes into a scene; draw it with the normal stage
//   c.set({ sweep: 0..1, itGain: 1.4, yMax: 4.7, ... })     pure state, set it every frame
// Dots are added to the picture (light on black), never sorted, and keep their energy when they get smaller than a pixel: no shimmer.
import { THREE, clamp } from './core.js';
import { CEIL1, SCANS, SCANNER_H } from './plan.js';
const FILES = {
  hall: () => import('./scans/hall.gz.txt'), kitchen: () => import('./scans/kitchen.gz.txt'), parlour: () => import('./scans/parlour.gz.txt'), front: () => import('./scans/front.gz.txt'), back: () => import('./scans/back.gz.txt'),
  landing: () => import('./scans/landing.gz.txt'), stairs: () => import('./scans/stairs.gz.txt'), slow: () => import('./scans/slow.gz.txt'), escape: () => import('./scans/escape.gz.txt'), ghost: () => import('./scans/ghost.gz.txt'), house: () => import('./scans/house.gz.txt'),
};
export const SCAN_NAMES = Object.keys(FILES);
export const FLAG = { FALSE: 1, IT: 2, MAN: 4, OUT: 8, FINE: 128 }; // bits 4-6: which IT
export const IT_ID = { corner: 1, window: 2, stairs: 3, falseRoom: 4, parlourDoor: 5 };
const PATH = { ghost: [[-1, 0, 0], -4.35, -1.2] }, HALL_PATH = [[0, 0, 1], -1.75, 2.15]; // the person's way through a scan: axis, start and end along it. 'ghost' crosses the parlour from the fireplace towards the hall
const DATA = {}; // name -> { n, pos, a (inten, flag, rnd, weight), s (sweep), origin, az0, itBox }

// File: u32 magic, columns, rows, extra count; f32 az0, el0, el1, origin xyz; then per grid cell range u16 (1/4096 m, 0 = no return), brightness u8, flag u8, normal u8;
// then extra points as columns: xyz i16 (0.5 mm steps from the origin), sweep u16, brightness u8, flag u8, normal u8. The angles come from the cell number.
const H3 = (x, y, z) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const OCT = Array.from({ length: 256 }, (_, k) => { const p = Math.floor(k / 15) / 7 - 1, q = (k % 15) / 7 - 1, x = (p + q) / 2, z = (p - q) / 2, y = 1 - Math.abs(x) - Math.abs(z), l = Math.hypot(x, y, z) || 1; return [x / l * 127, y / l * 127, z / l * 127, 0].map(Math.round); });
function decode(u8) {
  const b = u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength), dv = new DataView(b), naz = dv.getUint32(4, true), nel = dv.getUint32(8, true), ne = dv.getUint32(12, true), f = i => dv.getFloat32(16 + i * 4, true), az0 = f(0), el0 = f(1), el1 = f(2), O = [f(3), f(4), f(5)];
  const cells = naz * nel, R = new Uint16Array(b, 64, cells), I = new Uint8Array(b, 64 + cells * 2, cells), F = new Uint8Array(b, 64 + cells * 3, cells), N = new Uint8Array(b, 64 + cells * 4, cells); let n = ne; for (let k = 0; k < cells; k++) if (R[k]) n++;
  const pos = new Float32Array(n * 3), a = new Uint8Array(n * 4), s = new Uint16Array(n), nr = new Int8Array(n * 4), da = 2 * Math.PI / naz, de = (el1 - el0) / nel; let j = 0;
  for (let k = 0; k < cells; k++) { if (!R[k]) continue; const c = (k / nel) | 0, e = k - c * nel, az = az0 - (c + 0.5 + (H3(k, 1, 7) - 0.5) * 0.7) * da, el = el0 + (e + 0.5 + (H3(k, 2, 7) - 0.5) * 0.7) * de, r = R[k] / 4096, h = r * Math.cos(el);
    pos[j * 3] = O[0] + h * Math.cos(az); pos[j * 3 + 1] = O[1] + r * Math.sin(el); pos[j * 3 + 2] = O[2] + h * Math.sin(az); a[j * 4] = I[k]; a[j * 4 + 1] = F[k]; a[j * 4 + 2] = H3(k, 9, 1) * 255; a[j * 4 + 3] = clamp(Math.pow(r / 3, 0.9), 0.2, 1.7) * 150; nr.set(OCT[N[k]], j * 4); s[j++] = (c + 0.5) / naz * 65535; }
  const p = 64 + cells * 5; for (let i = 0; i < ne; i++, j++) { for (let q = 0; q < 3; q++) pos[j * 3 + q] = O[q] + dv.getInt16(p + i * 6 + q * 2, true) / 2000; s[j] = dv.getUint16(p + ne * 6 + i * 2, true); a[j * 4] = u8[p + ne * 8 + i]; const fl = u8[p + ne * 9 + i]; a[j * 4 + 1] = fl; a[j * 4 + 2] = H3(i, 9, 2) * 255; a[j * 4 + 3] = 110; nr.set(OCT[u8[p + ne * 10 + i]], j * 4); }
  const box = {}; for (let i = 0; i < n; i++) if (a[i * 4 + 1] & 2) { const id = (a[i * 4 + 1] >> 4) & 7, q = box[id] ||= new THREE.Box3(); q.expandByPoint(tmp.fromArray(pos, i * 3)); }
  return { n, pos, a, s, nr, origin: O, az0, itBox: box };
}
const tmp = new THREE.Vector3();
async function unpack(t) { const x = Uint8Array.fromBase64 ? Uint8Array.fromBase64(t) : Uint8Array.from(atob(t), c => c.charCodeAt(0)); return new Uint8Array(await new Response(new Blob([x]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()); }
export async function loadScans(names) { for (const k of names) if (!DATA[k]) { const m = await FILES[k](); DATA[k] = decode(await unpack(m.default)); } return DATA; }
export const scanInfo = name => DATA[name]; // { n, origin, az0, itBox: { id: Box3 } }
export const scanEye = name => { if (DATA[name]?.az0) return new THREE.Vector3(...DATA[name].origin); const p = SCANS[{ escape: 'slow', ghost: 'parlour' }[name] || name].p; return new THREE.Vector3(p[0], p[1] + SCANNER_H, p[2]); };

const VERT = /* glsl */`
attribute vec4 a, nr; attribute float s;
uniform float uSweep, uSoft, uSize, uGlow, uNoFalse, uItSize, uSmear, uNear, uPx, uLift, uLiftY, uOut, uLead, uMinPx, uFalse, uHaze, uRes, uCross; uniform vec3 uAxis; uniform float uFrom; uniform vec2 uY; uniform vec4 uClip; uniform float uIt[8]; uniform vec3 uColA, uColB, uLeadCol;
varying vec3 vC; varying float vSharp;
void main(){
  int f = int(a.y * 255. + .5); bool fals = (f & 1) != 0, it = (f & 2) != 0, man = (f & 4) != 0, outs = (f & 8) != 0, fine = (f & 128) != 0; int id = (f >> 4) & 7;
  float lf = 1.; vec3 p = position; float up = step(uLiftY, p.y); p.y += up * uLift; if (uLift > 0.) lf = mix(1., 1. / (1. + uLift * .55), up);
  float g = uGlow * (.10 + 1.25 * a.x * a.x + .25 * a.x) * a.w * 1.7;
  float edge = uSweep - fract(s - uFrom + 1.), on = clamp(edge / max(uSoft, 1e-5), 0., 1.); if (uSweep >= 1.) on = 1.;
  float lead = uSweep < 1. ? exp(-max(edge, 0.) / .0045) * uLead : 0.;
  if (fals) g *= (1. - uNoFalse) * uFalse; if (it) g *= uIt[id]; if (outs) g *= uOut; if (man) g *= uSmear * (1. - smoothstep(uCross - .12, uCross, dot(position, uAxis))); g *= lf;
  g *= smoothstep(uY.x - .03, uY.x + .03, position.y) * (1. - smoothstep(uY.y - .03, uY.y + .03, position.y)); g *= smoothstep(-.02, .02, dot(uClip.xyz, position) + uClip.w);
  vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv; float z = max(-mv.z, 1e-3);
  float px = uSize * (fine ? (fals ? .5 : .36) * uItSize : 1.) * (.8 + .4 * a.z) * uPx / z; // diameter in pixels
  { float c = abs(dot(normalize(mv.xyz), normalize(mat3(modelViewMatrix) * nr.xyz))); g *= .14 + .86 * min(1., c * 1.2); } // dots crowd together on a surface seen edge-on: keep its brightness level
  g *= smoothstep(uNear * .35, uNear, z); if (uHaze > 0.) g *= exp(-z * uHaze);
  float d = max(px, uMinPx), k = px / d; g *= k * k / sqrt(min(1., px / uRes / uMinPx)); // dots below the smallest drawable size give up brightness instead
  g *= 1. / (1. + max(0., px - 5.) * .10); // big dots are close dots: do not let them blow out
  if (fine) g *= fals ? .5 : .42;
  d = min(d, 46.); vSharp = clamp((px - 3.) / 9., 0., 1.); gl_PointSize = d + 1.;
  vec3 c = mix(uColA, uColB, clamp(a.x * 1.25 + (a.z - .5) * .25, 0., 1.)); if (man) c = mix(c, vec3(.62, .64, .66), .7);
  vC = (c * g + uLeadCol * lead * (.35 + a.x) * g * 6.) * on;
  if (max(vC.r, max(vC.g, vC.b)) < .0006 || on <= 0.) gl_Position = vec4(2., 2., 2., 1.);
}`;
const FRAG = /* glsl */`
varying vec3 vC; varying float vSharp;
void main(){ vec2 q = gl_PointCoord * 2. - 1.; float r2 = dot(q, q); if (r2 > 1.) discard; float soft = exp(-r2 * 3.2) - .0408 * r2, disc = (1. - smoothstep(.45, 1., r2)) * (.62 + .38 * exp(-r2 * 2.)); gl_FragColor = vec4(vC * mix(soft, disc, vSharp), 1.); }`;

const vp = new THREE.Vector2(), DEF = { sweep: 1, sweepFrom: 0, sweepSoft: 0.002, lead: 1, size: 0.0085, glow: 1, color: '#CFE8FF', colorLow: null, noFalse: 0, falseGain: 1.5, itGain: 1, itSize: 1, smear: 0.75, cross: 1, fadeNear: 0.25, yMin: -50, yMax: 50, clip: null, lift: 0, liftY: CEIL1 - 0.05, outside: 0.5, minPx: 2.4, haze: 0, leadColor: '#FF6A50' };
/** sweepFrom 0..1: where in the turn the sweep starts (0: as measured; 'escape' and 'back' then begin with IT, 0.09 makes IT arrive last). size: dot diameter in metres. itGain: number, or { corner, window, stairs, falseRoom, parlourDoor } (house: only 'corner' shows by default). clip: [nx, ny, nz, d] keeps the side where n.p + d > 0.
 *  noFalse: 0 shows the false rooms, 1 hides them. outside: gain of dots beyond the walls. smear: gain of the person's streaks; cross 0..1: how far he has got past the doorway. lead, leadColor: the bright stripe where dots are arriving. */
export function makeCloud(name, opts = {}) {
  const D = DATA[name]; if (!D) throw new Error(`loadScans(['${name}']) first`);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(D.pos, 3)); g.setAttribute('a', new THREE.BufferAttribute(D.a, 4, true)); g.setAttribute('nr', new THREE.BufferAttribute(D.nr, 4, true)); g.setAttribute('s', new THREE.BufferAttribute(D.s, 1, true)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 3, 0), 60);
  const col = c => new THREE.Color(c), U = { uSweep: 1, uSoft: 0, uSize: 0, uGlow: 1, uNoFalse: 0, uItSize: 1, uSmear: 1, uNear: 0.2, uPx: 1000, uLift: 0, uLiftY: 0, uOut: 1, uLead: 1, uMinPx: 2.4, uFalse: 1, uRes: 1, uCross: 9, uFrom: 0, uAxis: new THREE.Vector3(...(PATH[name] || HALL_PATH)[0]), uHaze: 0, uY: new THREE.Vector2(), uClip: new THREE.Vector4(), uIt: new Array(8).fill(1), uColA: col('#7FA2D0'), uColB: col('#FFF'), uLeadCol: col('#FFF') }, uniforms = {}; for (const k in U) uniforms[k] = { value: U[k] };
  const m = new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG, transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, depthWrite: false }); m.name = 'scanDots';
  const object = new THREE.Points(g, m); object.name = `cloud-${name}`; object.frustumCulled = false; object.renderOrder = 10;
  object.onBeforeRender = (r, sc, cam) => { const t = r.getRenderTarget(); if (t) vp.set(t.width, t.height); else r.getDrawingBufferSize(vp); uniforms.uRes.value = vp.y / 1080; uniforms.uPx.value = cam.projectionMatrix.elements[5] * vp.y / 2; m.uniformsNeedUpdate = true; };
  let base = { ...DEF, ...opts };
  const set = (o = {}) => { const v = { ...base, ...o }, u = uniforms; // absolute state: what is not given falls back to the options of makeCloud
    u.uSweep.value = v.sweep; u.uSoft.value = v.sweepSoft; u.uLead.value = v.lead; u.uSize.value = v.size; u.uGlow.value = v.glow; u.uNoFalse.value = v.noFalse; u.uFalse.value = v.falseGain; u.uItSize.value = v.itSize; u.uSmear.value = v.smear; { const [, p, q] = PATH[name] || HALL_PATH; u.uCross.value = p + (q - p) * v.cross + (v.cross >= 1 ? 1 : 0); } u.uFrom.value = v.sweepFrom; u.uNear.value = Math.max(v.fadeNear, 1e-3); u.uLift.value = v.lift; u.uLiftY.value = v.liftY; u.uOut.value = v.outside; u.uMinPx.value = v.minPx; u.uHaze.value = v.haze; u.uY.value.set(v.yMin, v.yMax); v.clip ? u.uClip.value.set(...v.clip) : u.uClip.value.set(0, 0, 0, 1);
    u.uColB.value.set(v.color).lerp(new THREE.Color('#FFF6E8'), 0.35); v.colorLow ? u.uColA.value.set(v.colorLow) : u.uColA.value.set(v.color).multiply(new THREE.Color(0.42, 0.66, 1)); u.uLeadCol.value.set(v.leadColor);
    const G = v.itGain, w = u.uIt.value; if (typeof G === 'number') w.fill(name === 'house' ? 0 : G), name === 'house' && (w[1] = G); else { w.fill(0); for (const k in G) w[IT_ID[k]] = G[k]; } return api; };
  const api = { object, set, info: D, material: m }; return set();
}
/** The whole house from all positions. lift(k): the roof and the upstairs ceiling rise (k metres) and thin out. Other state through set(). */
export function makeHouseCloud(opts = {}) { const c = makeCloud('house', { size: 0.011, glow: 1.5, noFalse: 1, ...opts }); let last = {}; const set = o => { last = o || {}; return c.set({ ...last }); }; return { ...c, set, lift: k => c.set({ ...last, lift: k }) }; }
