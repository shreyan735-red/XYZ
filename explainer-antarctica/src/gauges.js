// The measuring props: a thermometer, rain gauges, a small cloud with rain and snow, ten water drops, and penguins.
import { THREE, C, PI, TAU, clamp, lerp, prog, eout, rng } from './core.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { hdrFor } from './props.js';
const M = o => new THREE.MeshPhysicalMaterial({ roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.2, ...o });
const mesh = (g, m, x = 0, y = 0, z = 0) => { const q = new THREE.Mesh(g, m); q.position.set(x, y, z); return q; };
const glass = (op = 0.10, tint = '#dff4ff') => { const m = new THREE.MeshStandardMaterial({ color: tint, transparent: true, opacity: op, roughness: 0.05, metalness: 0, envMapIntensity: 1.4, depthWrite: false, side: THREE.DoubleSide }); m.customProgramCacheKey = () => 'glass';
  m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'float fr = pow(1. - abs(dot(normalize(vNormal), normalize(vViewPosition))), 2.6); outgoingLight = mix(outgoingLight, vec3(1.25, 1.5, 1.7), fr * .75); diffuseColor.a = clamp(diffuseColor.a + fr * .8, 0., .92);\n#include <opaque_fragment>'); }; return m; };
const rbox = (w, h, d, r = 0.06) => { const s = new THREE.Shape(), x = w / 2 - r, y = h / 2 - r; s.absarc(x, y, r, 0, PI / 2); s.absarc(-x, y, r, PI / 2, PI); s.absarc(-x, -y, r, PI, PI * 1.5); s.absarc(x, -y, r, PI * 1.5, TAU); const g = new THREE.ExtrudeGeometry(s, { depth: d - 0.06, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 3, curveSegments: 10 }); g.translate(0, 0, -d / 2 + 0.03); return g; };

export function makeThermo() { // stands on y = 0, about 3.3 tall
  const g = new THREE.Group(), red = M({ color: '#ff2a1a', emissive: hdrFor('#ff3a20'), emissiveIntensity: 0.55, roughness: 0.2 }), white = M({ color: '#fff4e4' }), ink = M({ color: '#3a2430' });
  g.add(mesh(rbox(1.15, 3.3, 0.22, 0.5), white, 0, 1.68, -0.24), mesh(rbox(1.32, 3.47, 0.16, 0.58), M({ color: '#ff8a2a' }), 0, 1.68, -0.36));
  g.add(mesh(new THREE.SphereGeometry(0.33, 40, 28), red, 0, 0.62, 0));
  const col = mesh(new THREE.CylinderGeometry(0.105, 0.105, 1, 24).translate(0, 0.5, 0), red, 0, 0.7, 0), cap = mesh(new THREE.SphereGeometry(0.105, 20, 14), red); g.add(col, cap);
  g.add(mesh(new THREE.CapsuleGeometry(0.17, 2.1, 10, 28), glass(0.08), 0, 1.86, 0), mesh(new THREE.SphereGeometry(0.40, 40, 28), glass(0.06), 0, 0.62, 0));
  const tk = []; for (let i = 0; i < 9; i++) tk.push(new THREE.BoxGeometry(i % 2 ? 0.14 : 0.24, 0.035, 0.03).translate(0.36 - (i % 2 ? 0.03 : 0), 1.15 + i * 0.2, -0.10)); g.add(mesh(mergeGeometries(tk), ink));
  return { group: g, set(k) { const h = lerp(0.3, 2.05, k); col.scale.y = h; cap.position.y = 0.7 + h; } };
}
export function makeGauge(accent = '#ff9a2e') { // a rain gauge: funnel mouth, glass body, scale without numbers
  const g = new THREE.Group(), R = 0.62, HH = 2.55, acc = M({ color: accent }), white = M({ color: '#ffffff' }), ink = M({ color: '#24344e' });
  g.add(mesh(new THREE.CylinderGeometry(R + 0.16, R + 0.24, 0.20, 56), acc, 0, 0.10, 0), mesh(new THREE.CylinderGeometry(R + 0.06, R + 0.10, 0.1, 56), white, 0, 0.24, 0));
  g.add(mesh(new THREE.CylinderGeometry(R, R, HH, 56, 1, true), glass(0.10), 0, 0.27 + HH / 2, 0));
  g.add(mesh(new THREE.CylinderGeometry(R + 0.24, R + 0.0, 0.42, 56, 1, true), M({ color: accent, side: THREE.DoubleSide }), 0, 0.27 + HH + 0.18, 0), mesh(new THREE.TorusGeometry(R + 0.24, 0.045, 14, 64).rotateX(PI / 2), white, 0, 0.27 + HH + 0.39, 0));
  const tk = [], arc = (y, a, th) => new THREE.CylinderGeometry(R + 0.012, R + 0.012, th, 20, 1, true, -a, a * 2).translate(0, y, 0); for (let i = 1; i < 11; i++) tk.push(arc(0.27 + i * 0.225, i % 5 ? 0.30 : 0.55, 0.032)); const tick = mesh(mergeGeometries(tk), new THREE.MeshBasicMaterial({ color: '#0d2b52', side: THREE.DoubleSide })); tick.rotation.y = 0.75; g.add(tick);
  const wm = M({ color: '#0a6cff', emissive: hdrFor('#1c8cff'), emissiveIntensity: 0.6, roughness: 0.08 }), wat = mesh(new THREE.CylinderGeometry(R - 0.03, R - 0.03, 1, 48).translate(0, 0.5, 0), wm, 0, 0.29, 0); g.add(wat);
  const ring = mesh(new THREE.TorusGeometry(R + 0.05, 0.028, 12, 72).rotateX(PI / 2), new THREE.MeshBasicMaterial({ color: hdrFor(C.gold) })); g.add(ring);
  return { group: g, set(lv, ringK = 0) { wat.visible = lv > 0.004; wat.scale.y = Math.max(0.001, lv); ring.position.y = 0.29 + lv; ring.visible = ringK > 0.01; ring.scale.setScalar(lerp(1.7, 1, eout(ringK))); } };
}
export function makeCloud(tint = '#ffffff') {
  const parts = [[0, 0, 0, 0.62], [0.62, -0.08, 0.05, 0.46], [-0.62, -0.06, 0.02, 0.50], [0.28, 0.30, -0.05, 0.50], [-0.26, 0.26, 0.05, 0.46], [1.02, -0.20, 0, 0.28], [-1.04, -0.18, 0, 0.30]].map(([x, y, z, r]) => new THREE.SphereGeometry(r, 36, 26).translate(x, y, z)); const geo = mergeGeometries(parts); { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) < -0.30) p.setY(i, -0.30 + (p.getY(i) + 0.30) * 0.25); }
  const g = new THREE.Group(); g.add(mesh(geo, new THREE.MeshStandardMaterial({ color: tint, roughness: 0.9, emissive: '#9cc4f0', emissiveIntensity: 0.32 }))); return g;
}
const dropGeo = (() => { const p = []; for (let i = 0; i <= 28; i++) { const k = i / 28, a = k * PI; p.push(new THREE.Vector2(Math.sin(a) * Math.pow(Math.sin(a / 2), 1.5) * 0.62, Math.cos(a) * 0.62)); } p[0].x = 0; p[28].x = 0; return new THREE.LatheGeometry(p.reverse(), 32); })();
const flakeGeo = (() => { const g = []; for (let i = 0; i < 6; i++) { const a = i * PI / 3; const add = (l, w, x, y, r) => { const b = new THREE.BoxGeometry(w, l, w); b.rotateZ(r); b.translate(x, y, 0); b.rotateZ(a); g.push(b); }; add(1, 0.12, 0, 0.5, 0); add(0.34, 0.09, 0.12, 0.72, -0.9); add(0.34, 0.09, -0.12, 0.72, 0.9); } return mergeGeometries(g); })();
// a handful of drops or flakes, [x, z, start, fall time]
export function makeFall(list, snow = false, y0 = 4.9, y1 = 0.45, size = 0.13) {
  const mat = snow ? new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#bfe4ff', emissiveIntensity: 0.85 }) : M({ color: '#1583ff', emissive: hdrFor('#2a96ff'), emissiveIntensity: 0.7, roughness: 0.08 }), g = new THREE.Group(), it = list.map(() => { const m = mesh(snow ? flakeGeo : dropGeo, mat); g.add(m); return m; });
  return { group: g, update(t) { it.forEach((m, i) => { const [x, z, a, d] = list[i], k = (t - a) / d; m.visible = k > 0 && k < 1; if (!m.visible) return; const f = snow ? k : k * k * 0.7 + 0.3 * k; m.position.set(x + (snow ? 0.12 * Math.sin(k * 7 + i) : 0), lerp(y0, y1, f), z); m.scale.setScalar(size * (snow ? 1.05 : 1.1) * Math.min(1, k * 8) * (1 - prog(k, 0.94, 1))); if (snow) m.rotation.set(0.3, k * 2, k * 3 + i); }); } };
}
export function makeDrops(n = 10) { // ten drops in HUD pixels; the frozen share lights up
  const g = new THREE.Group(), on = new THREE.MeshPhysicalMaterial({ color: '#7fdcff', emissive: hdrFor('#58c8ff'), emissiveIntensity: 0.75, roughness: 0.12, clearcoat: 1 }), off = new THREE.MeshPhysicalMaterial({ color: '#123a7a', emissive: '#1d4f9c', emissiveIntensity: 0.55, roughness: 0.3, clearcoat: 1 });
  const it = Array.from({ length: n }, (_, i) => { const a = mesh(dropGeo, off), b = mesh(dropGeo, on), q = new THREE.Group(); q.add(a, b); q.position.x = (i - (n - 1) / 2) * 82; g.add(q); return { q, a, b }; });
  return { group: g, update(k, lit, t) { it.forEach((o, i) => { const s = eout(clamp(k * 2.4 - i * 0.14)), l = clamp(lit - i), pp = 1 + 0.35 * Math.sin(PI * l); o.q.visible = s > 0.01; o.q.scale.setScalar(54 * s * pp); o.a.visible = l < 0.5; o.b.visible = l >= 0.5; o.q.position.y = 3 * Math.sin(t * 2.4 + i * 0.6); }); } };
}

// ---------- penguins ----------
let PG = null;
function penguinParts() {
  if (PG) return PG;
  const prof = [[0, 0.02], [0.20, 0.0], [0.31, 0.06], [0.385, 0.22], [0.41, 0.42], [0.395, 0.62], [0.345, 0.80], [0.275, 0.94], [0.235, 1.03], [0.238, 1.12], [0.245, 1.20], [0.225, 1.30], [0.165, 1.39], [0.08, 1.435], [0, 1.445]];
  const cv = new THREE.CatmullRomCurve3(prof.map(p => new THREE.Vector3(p[0], p[1], 0))), pts = cv.getPoints(64).map(p => new THREE.Vector2(Math.max(0, p.x), p.y)), body = new THREE.LatheGeometry(pts, 48); body.scale(1, 1, 0.92);
  const bm = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.45, clearcoat: 0.35, clearcoatRoughness: 0.35 }); bm.customProgramCacheKey = () => 'penguin';
  bm.onBeforeCompile = s => { s.vertexShader = 'varying vec3 vL;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvL = position;');
    s.fragmentShader = 'varying vec3 vL;\n' + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      vec3 blk = vec3(.022,.030,.055), wht = vec3(.92,.94,.96); float ax = abs(vL.x); float bel = smoothstep(.02, -.02, length(vec2(ax / .285, (vL.y - .47) / .50)) - 1.) * smoothstep(.02, .08, vL.z);
      float ck = smoothstep(.02, -.02, length(vec2((ax - .180) / .070, (vL.y - 1.10) / .105)) - 1.) * smoothstep(.0, .05, vL.z); vec3 c = mix(blk, wht, bel); c = mix(c, vec3(1., .52, .05), ck); c = mix(c, vec3(1.,.72,.22), bel * smoothstep(.80, .98, vL.y) * .8); diffuseColor.rgb = c;`); };
  const or = M({ color: '#ff8a14', emissive: '#ff7a10', emissiveIntensity: 0.18 }), blk = new THREE.MeshPhysicalMaterial({ color: '#0a0d16', roughness: 0.4, clearcoat: 0.5 }), eye = new THREE.MeshPhysicalMaterial({ color: '#05060a', roughness: 0.05, clearcoat: 1 }), wh = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.3, 1.3, 1.3) }), ew = M({ color: '#ffffff' });
  const wing = new THREE.SphereGeometry(1, 28, 20); wing.scale(0.055, 0.34, 0.135); wing.translate(0, -0.30, 0); const foot = new THREE.SphereGeometry(1, 24, 14); foot.scale(0.12, 0.05, 0.19); foot.translate(0, 0.04, 0.10); const beak = new THREE.ConeGeometry(0.062, 0.22, 24); beak.rotateX(PI / 2 + 0.10); beak.translate(0, 1.175, 0.315);
  return (PG = { body, bm, or, blk, eye, wh, ew, wing, foot, beak, e0: new THREE.SphereGeometry(0.050, 22, 16), e1: new THREE.SphereGeometry(0.036, 20, 14), e2: new THREE.SphereGeometry(0.012, 10, 8) });
}
export function makePenguin() {
  const p = penguinParts(), g = new THREE.Group(), up = new THREE.Group(), wl = new THREE.Group(), wr = new THREE.Group(); g.add(up); up.add(mesh(p.body, p.bm), mesh(p.beak, p.or));
  for (const s of [-1, 1]) up.add(mesh(p.e0, p.ew, s * 0.098, 1.265, 0.176), mesh(p.e1, p.eye, s * 0.100, 1.267, 0.197), mesh(p.e2, p.wh, s * 0.100 - 0.010, 1.282, 0.230));
  wl.position.set(-0.36, 0.86, 0); wr.position.set(0.36, 0.86, 0); wl.add(mesh(p.wing, p.blk)); wr.add(mesh(p.wing, p.blk)); up.add(wl, wr); const fl = mesh(p.foot, p.or, -0.15, 0, 0.04), fr = mesh(p.foot, p.or, 0.15, 0, 0.04); g.add(fl, fr);
  // walk: phase in steps; flap 0..1; hop: height; lie 0..1: on the belly
  return { group: g, pose({ walk = 0, phase = 0, flap = 0, t = 0, squash = 0, lie = 0 }) { const s = Math.sin(phase * PI); up.rotation.z = 0.13 * s * walk; up.position.y = 0.04 * Math.abs(Math.cos(phase * PI)) * walk; fl.position.y = 0.09 * Math.max(0, s) * walk; fr.position.y = 0.09 * Math.max(0, -s) * walk; const f = flap * (0.95 + 0.55 * Math.sin(t * 17)); wl.rotation.z = -0.20 - 0.12 * walk - f; wr.rotation.z = 0.20 + 0.12 * walk + f; up.scale.set(1 + squash * 0.12, 1 - squash * 0.16, 1 + squash * 0.12); g.rotation.x = lie * 1.48; } };
}
