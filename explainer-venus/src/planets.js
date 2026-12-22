// Venus, Earth, the Sun and the sky. Radius 1, north = +y, face = +z at spin 0. Everything is a pure function of t.
import { THREE, NOISE, TAU, PI, clamp, lerp, prog, eback, rng } from './core.js';
import { geoEquirectangular, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import land50 from 'world-atlas/land-50m.json';

const RAD = PI / 180;
const lin = hex => { const c = new THREE.Color(hex); return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`; }; // sRGB hex -> linear GLSL literal

// ---------- shader plumbing ----------
// Soft terminator: light wraps a little past 90 degrees, so cloud tops fade into night instead of cutting off.
// Only the diffuse term wraps; specular keeps the true angle or it blows up at the limb.
const DIFF = 'reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );';
const WRAP_LIGHTS = THREE.ShaderChunk.lights_physical_pars_fragment.replace(DIFF,
  `float wrapNL = saturate( ( dot( geometryNormal, directLight.direction ) + WRAP ) / ( 1.0 + WRAP ) ); wrapNL *= mix( wrapNL, 1.0, 0.6 );
  reflectedLight.directDiffuse += wrapNL * directLight.color * BRDF_Lambert( material.diffuseColor );`);
if (WRAP_LIGHTS === THREE.ShaderChunk.lights_physical_pars_fragment) throw new Error('three.js lighting chunk changed: soft terminator not applied');
const BUMP = /* glsl */`
vec3 bumpN(vec3 vp, vec3 n, float h, float k){
  vec3 sx = dFdx(vp), sy = dFdy(vp), r1 = cross(sy, n), r2 = cross(n, sx); float det = dot(sx, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2) * k; return normalize(abs(det) * n - g); }
`;
// parts: { head, color, normal, emissive } GLSL injected at the matching stage; `vP` is the unit-sphere position in the spin frame
function shaderSphere(mat, uniforms, parts, wrap = 0.22) {
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = 'varying vec3 vP;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position;');
    s.fragmentShader = `#define WRAP ${wrap.toFixed(3)}\nvarying vec3 vP;\nuniform float uT;\n${NOISE}${BUMP}${parts.head || ''}\n` + s.fragmentShader
      .replace('#include <lights_physical_pars_fragment>', WRAP_LIGHTS)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${parts.color}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${parts.rough || ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${parts.normal || ''}`)
      .replace('#include <opaque_fragment>', `${parts.final || ''}\n#include <opaque_fragment>`);
  };
  return mat;
}

// Limb glow outside the disc: brightness follows the ray's closest approach to the planet and the light on that side.
function atmosphere(color, { size = 1.2, power = 5, gain = 1, night = 0.06 } = {}) {
  const m = new THREE.ShaderMaterial({
    lights: true, transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.lights, { uC: { value: new THREE.Color(color) }, uK: { value: new THREE.Vector4(size, power, gain, night) } }]),
    vertexShader: 'varying vec3 vV; varying vec3 vCtr; varying float vS; void main(){ vec4 p = modelViewMatrix * vec4(position, 1.); vV = p.xyz; vCtr = (modelViewMatrix * vec4(0., 0., 0., 1.)).xyz; vS = length(modelViewMatrix[0].xyz); gl_Position = projectionMatrix * p; }',
    fragmentShader: `#include <common>
      #include <packing>
      #include <lights_pars_begin>
      uniform vec3 uC; uniform vec4 uK; varying vec3 vV; varying vec3 vCtr; varying float vS;
      void main(){
        vec3 d = normalize(vV); vec3 q = d * dot(vCtr, d); vec3 n = normalize(q - vCtr); float b = length(q - vCtr) / vS;
        float h = clamp((b - .985) / (uK.x - .985), 0., 1.); float a = exp(-h * uK.y) * (1. - h) * (1. - h);
        vec3 L = vec3(uK.w); IncidentLight il;
        #if NUM_DIR_LIGHTS > 0
        for (int i = 0; i < NUM_DIR_LIGHTS; i++) L += directionalLights[i].color * smoothstep(-.45, .75, dot(n, directionalLights[i].direction)) * .33;
        #endif
        #if NUM_POINT_LIGHTS > 0
        for (int i = 0; i < NUM_POINT_LIGHTS; i++) { getPointLightInfo(pointLights[i], q, il); L += il.color * smoothstep(-.45, .75, dot(n, il.direction)) * .33; }
        #endif
        gl_FragColor = vec4(uC * min(L, vec3(2.2)) * a * uK.z, 1.);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(size, 64, 48), m); mesh.renderOrder = 2; return mesh;
}
// Slightly smaller stand-in that casts the planet's shadow, so the wrapped terminator isn't cut by self-shadowing.
function shadowProxy() {
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.94, 48, 32), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
  m.castShadow = true; return m;
}

// ---------- things that sit on a sphere ----------
const dirAt = (lon, lat) => new THREE.Vector3(Math.sin(lon * RAD) * Math.cos(lat * RAD), Math.sin(lat * RAD), Math.cos(lon * RAD) * Math.cos(lat * RAD));
function seat(obj, lon, lat, r = 1, roll = 0) { // local +z = outward, +y = north
  const n = dirAt(lon, lat), e = new THREE.Vector3(Math.cos(lon * RAD), 0, -Math.sin(lon * RAD)), u = new THREE.Vector3().crossVectors(n, e);
  obj.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(e, u, n)); obj.rotateZ(roll); obj.position.copy(n).multiplyScalar(r); return obj;
}
// Patch that hugs the sphere. fn(a, k) -> [x, y] in the tangent plane; bulge(k) lifts the surface; k runs 0 (centre) .. 1 (rim)
function patch(fn, bulge, rings = 10, seg = 40, alpha) {
  const pos = [], idx = [], col = [];
  for (let i = 0; i <= rings; i++) for (let j = 0; j <= seg; j++) {
    const k = i / rings, [x, y] = fn((j / seg) * TAU, k), v = new THREE.Vector3(x, y, Math.sqrt(Math.max(0, 1 - x * x - y * y))).multiplyScalar(1 + bulge(k));
    pos.push(v.x, v.y, v.z - 1); if (alpha) col.push(1, 1, 1, alpha(k));
    if (i < rings && j < seg) { const p = i * (seg + 1) + j, q = p + seg + 1; idx.push(p, q, q + 1, p, q + 1, p + 1); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); if (alpha) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  g.setIndex(idx); g.computeVertexNormals(); return g;
}
// Rounded stroke following an arc, bent to the sphere
function stroke(R, a0, a1, w, lift = 0.012, sy = 1) {
  const pts = []; for (let i = 0; i <= 24; i++) { const a = lerp(a0, a1, i / 24), x = R * Math.cos(a), y = R * sy * Math.sin(a); pts.push(new THREE.Vector3(x, y, Math.sqrt(1 - x * x - y * y) - 1 + lift)); }
  const c = new THREE.CatmullRomCurve3(pts), g = new THREE.Group(), geo = new THREE.TubeGeometry(c, 40, w, 12), cap = new THREE.SphereGeometry(w, 14, 10);
  g.userData.parts = [geo, cap, cap]; g.userData.at = [null, pts[0], pts[pts.length - 1]]; return g;
}
const shadowed = m => { m.castShadow = true; m.receiveShadow = true; return m; };

function makeFace(envMap, { blush = '#FF5F6E', lat = 9 } = {}) {
  const face = new THREE.Group();
  const ink = new THREE.MeshPhysicalMaterial({ color: '#1C0B1E', roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.06, envMap, envMapIntensity: 0.9 });
  const glint = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.45, 1.35) });
  const mouthIn = new THREE.MeshPhysicalMaterial({ color: '#5A0F1E', roughness: 0.4, clearcoat: 0.5, envMap, envMapIntensity: 0.4 });
  const tongueM = new THREE.MeshPhysicalMaterial({ color: '#FF6F70', roughness: 0.45, clearcoat: 0.4, envMap, envMapIntensity: 0.4 });
  const add = (parent, geo, mat, cast = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; parent.add(m); return m; };
  const addStroke = (parent, s) => { s.userData.parts.forEach((g, i) => { const m = add(parent, g, ink); if (s.userData.at[i]) m.position.copy(s.userData.at[i]); }); parent.add(s); return s; };

  const eyes = [], closed = [], joy = [];
  for (const s of [-1, 1]) {
    const eye = seat(new THREE.Group(), s * 17, lat + 3); face.add(eye);
    const open = new THREE.Group(); eye.add(open);
    const ball = add(open, new THREE.SphereGeometry(1, 40, 28), ink); ball.scale.set(0.108, 0.142, 0.052); ball.position.z = 0.004;
    const g1 = add(open, new THREE.SphereGeometry(1, 20, 14), glint, false); g1.scale.set(0.038, 0.043, 0.014); g1.position.set(-0.034, 0.056, 0.047);
    const g2 = add(open, new THREE.SphereGeometry(1, 16, 12), glint, false); g2.scale.set(0.017, 0.018, 0.008); g2.position.set(0.038, -0.055, 0.045);
    eyes.push(open);
    const c = new THREE.Group(); eye.add(c); addStroke(c, stroke(0.118, PI * 1.1, PI * 1.9, 0.0165, 0.014, 0.78)); c.position.y = 0.045; closed.push(c);
    const j = new THREE.Group(); eye.add(j); addStroke(j, stroke(0.112, PI * 0.08, PI * 0.92, 0.019, 0.014, 1)); j.position.y = -0.03; joy.push(j);
    const b = seat(new THREE.Mesh(patch((a, k) => [0.13 * k * Math.cos(a), 0.088 * k * Math.sin(a)], () => 0.006, 10, 36, k => Math.pow(1 - k * k, 1.1) * 0.78),
      new THREE.MeshStandardMaterial({ color: blush, emissive: blush, emissiveIntensity: 0.22, roughness: 0.8, transparent: true, vertexColors: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })), s * 28, lat - 7);
    b.receiveShadow = true; b.renderOrder = 1; face.add(b);
  }
  const mouth = seat(new THREE.Group(), 0, lat - 7); face.add(mouth);
  const smile = new THREE.Group(); mouth.add(smile); addStroke(smile, stroke(0.1, PI * 1.1, PI * 1.9, 0.0185, 0.013, 0.95)); smile.position.y = 0.05;
  const yawn = new THREE.Group(); mouth.add(yawn); const yb = add(yawn, new THREE.SphereGeometry(1, 32, 22), mouthIn); yb.scale.set(0.042, 0.052, 0.02); yb.position.z = 0.003;
  const grin = new THREE.Group(); mouth.add(grin); grin.position.y = 0.045;
  const D = (R, sy, top = 0.02) => (a, k) => { const x = R * Math.cos(a), y = Math.sin(a) > 0 ? R * top * Math.sin(a) : R * sy * Math.sin(a); return [x * k, y * k - 0.035 * (1 - k)]; };
  add(grin, patch(D(0.148, 0.98, 0.1), k => 0.013 * Math.sqrt(Math.max(0, 1 - k * k * k)) + 0.001, 12, 56), mouthIn);
  const tg = add(grin, patch((a, k) => [0.078 * k * Math.cos(a), 0.05 * k * Math.sin(a)], k => 0.0135 * Math.sqrt(1 - k * k * 0.92) + 0.004, 8, 32), tongueM, false); tg.position.y = -0.096;

  // span = { from, to }: eyes close briefly around a mood change so the swap never snaps
  function setMood(mood, t = 0, span = {}) {
    let open = 1;
    if (mood === 'awake') { const b = ((t + 1.35) % 2.6); if (b < 0.16) open = Math.abs(b / 0.08 - 1); }
    if (span.from != null) open = Math.min(open, clamp((t - span.from) / 0.1)); if (span.to != null) open = Math.min(open, clamp((span.to - t) / 0.1));
    const isOpen = mood === 'awake' && open > 0.12;
    eyes.forEach(e => { e.visible = isOpen; e.scale.set(1 + 0.12 * (1 - open), Math.max(0.12, open), 1); });
    closed.forEach(c => { c.visible = mood === 'asleep' || (mood === 'awake' && !isOpen); }); joy.forEach(j => { j.visible = mood === 'happy'; });
    smile.visible = mood === 'awake'; yawn.visible = mood === 'asleep'; grin.visible = mood === 'happy';
    const br = Math.sin(t * 2.3); yawn.scale.set(1 + 0.12 * br, 1 + 0.22 * br, 1); grin.scale.setScalar(1 + 0.03 * Math.sin(t * 9));
  }
  setMood('awake', 0);
  return { face, setMood };
}

// ---------- Venus ----------
function makeFlag(envMap) {
  const g = new THREE.Group(), H = 0.4, FW = 0.27, FH = 0.17, NX = 18, NY = 8;
  const poleM = new THREE.MeshPhysicalMaterial({ color: '#FFF1D6', roughness: 0.25, metalness: 0.25, clearcoat: 0.6, envMap, envMapIntensity: 0.7 });
  const pole = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.0115, 0.0135, H, 14), poleM)); pole.position.y = H / 2 - 0.02; pole.receiveShadow = false; g.add(pole);
  const knob = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.026, 20, 14), new THREE.MeshPhysicalMaterial({ color: '#FFC23A', roughness: 0.2, metalness: 0.6, envMap, envMapIntensity: 1 }))); knob.position.y = H - 0.012; g.add(knob);
  const base = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.045, 24, 12, 0, TAU, 0, PI / 2), poleM)); base.scale.y = 0.45; base.position.y = -0.006; g.add(base);
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 160; const c = cv.getContext('2d');
  c.fillStyle = '#19CDB0'; c.fillRect(0, 0, 256, 160); c.fillStyle = '#FFF4DE'; c.beginPath(); c.arc(128, 80, 44, 0, TAU); c.fill(); c.fillStyle = '#19CDB0'; c.beginPath(); c.arc(128, 80, 24, 0, TAU); c.fill();
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const geo = new THREE.PlaneGeometry(FW, FH, NX, NY); geo.translate(FW / 2, 0, 0); const rest = geo.attributes.position.array.slice();
  const cloth = shadowed(new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.6, sheen: 0.5, sheenColor: new THREE.Color('#BFFFF0'), envMap, envMapIntensity: 0.5 })));
  cloth.position.y = H - 0.05 - FH / 2; g.add(cloth); cloth.receiveShadow = false;
  return { group: g, update(t) {
    const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const x = rest[i * 3], y = rest[i * 3 + 1], u = clamp(x / FW), w = Math.sin(u * 6.2 - t * 6.5 + y * 5) * 0.036 * Math.pow(u, 0.8); p.setXYZ(i, x * (1 - 0.05 * u), y - 0.018 * u * u + 0.008 * Math.sin(u * 5 - t * 5), w); }
    p.needsUpdate = true; geo.computeVertexNormals();
  } };
}
function makeHat(envMap) {
  const g = new THREE.Group(), R = 0.27, H = 0.54;
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 512; const c = cv.getContext('2d');
  c.fillStyle = '#12C4AA'; c.fillRect(0, 0, 1024, 512); c.fillStyle = '#FFF3DC';
  for (let r = 0; r < 5; r++) { const y = 452 - r * 92, rad = (y / 512), n = 9; for (let i = 0; i < n; i++) { const x = ((i + (r % 2) * 0.5) / n) * 1024; for (const ox of [-1024, 0, 1024]) { c.beginPath(); c.ellipse(x + ox, y, 19 / Math.max(0.24, rad), 19 * 1.05, 0, 0, TAU); if (r < 4 || i % 2 === 0) c.fill(); } } }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const cone = shadowed(new THREE.Mesh(new THREE.ConeGeometry(R, H, 64, 1, true), new THREE.MeshPhysicalMaterial({ map: tex, roughness: 0.28, clearcoat: 0.9, clearcoatRoughness: 0.15, side: THREE.DoubleSide, envMap, envMapIntensity: 0.8 }))); cone.position.y = H / 2; g.add(cone);
  const fluff = (n, place, size, color, seed) => {
    const m = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshStandardMaterial({ color, roughness: 0.75, envMap, envMapIntensity: 0.6 }), n), r = rng(seed), M = new THREE.Matrix4();
    for (let i = 0; i < n; i++) { const p = place(i, r), s = size * (0.75 + 0.5 * r()); M.makeScale(s, s, s).setPosition(p); m.setMatrixAt(i, M); } shadowed(m); g.add(m);
  };
  fluff(46, (i, r) => { const a = i / 46 * TAU; return new THREE.Vector3(Math.cos(a) * R, 0.012 + 0.014 * r(), Math.sin(a) * R); }, 0.031, '#FFEFD2', 4);
  fluff(70, (i, r) => { const y = 1 - 2 * (i + 0.5) / 70, a = i * 2.39996, q = Math.sqrt(1 - y * y), k = 0.058 + 0.008 * r(); return new THREE.Vector3(Math.cos(a) * q * k, H + 0.015 + y * k, Math.sin(a) * q * k); }, 0.021, '#FFB81F', 9);
  return g;
}

export function makeVenus({ envMap }) {
  const group = new THREE.Group(), spin = new THREE.Group(), uT = { value: 0 }; group.add(spin);
  const mat = shaderSphere(new THREE.MeshPhysicalMaterial({ roughness: 0.58, clearcoat: 0.3, clearcoatRoughness: 0.42, envMap, envMapIntensity: 0.22 }), { uT }, {
    head: `
      float fbmLo(vec3 p){ float a = .5, s = 0.; for (int i = 0; i < 3; i++) { s += a * vnoise(p); p = p * 2.03 + 17.1; a *= .5; } return s + .047; }
      // broad cloud relief at a point on the unit sphere; sampled at neighbours for a smooth, block-free slope
      float reliefAt(vec3 q){ float ay = sqrt(q.y * q.y + .003), sh = 2.9 * pow(ay, 1.15) - uT * .035, cs = cos(sh), sn = sin(sh); vec3 k = vec3(cs * q.x + sn * q.z, q.y, -sn * q.x + cs * q.z);
        vec3 w = vec3(k.x * 1.15, k.y * 2.3, k.z * 1.15); float a1 = fbmLo(w + vec3(0., uT * .02, 3.)), a2 = fbmLo(w * 1.7 + vec3(5.2 + a1 * 1.9, 1.3 + a1 * 1.2, uT * .03));
        return (.5 + .5 * sin(q.y * 7.4 + (a1 - .5) * 6. + (a2 - .5) * 3.2 + .5)) * .22 + a2 + a1 * .5; }
      vec3 ramp(float x){ // burnt orange -> amber -> gold -> cream
        vec3 a = ${lin('#A8431A')}, b = ${lin('#DE7422')}, c = ${lin('#F2A238')}, d = ${lin('#FBCB72')}, e = ${lin('#FFEBC4')};
        x = clamp(x, 0., 1.); vec3 r = mix(a, b, smoothstep(0., .28, x)); r = mix(r, c, smoothstep(.22, .5, x)); r = mix(r, d, smoothstep(.46, .72, x)); return mix(r, e, smoothstep(.7, .98, x)); }`,
    color: `
      vec3 q = normalize(vP); float px = length(fwidth(q));
      float ay = sqrt(q.y * q.y + .003), sh = 2.9 * pow(ay, 1.15) - uT * .035; // shear by latitude: streaks trail into a sideways Y
      float cs = cos(sh), sn = sin(sh); vec3 k = vec3(cs * q.x + sn * q.z, q.y, -sn * q.x + cs * q.z);
      vec3 w1 = vec3(k.x * 1.15, k.y * 2.3, k.z * 1.15);
      float a1 = fbmLo(w1 + vec3(0., uT * .02, 3.)); float a2 = fbmLo(w1 * 1.7 + vec3(5.2 + a1 * 1.9, 1.3 + a1 * 1.2, uT * .03));
      float streak = fbm(vec3(k.x * 1.9, k.y * 5.6, k.z * 1.9) + vec3(a2 * 3.8, a1 * 2.8, a2 * 1.6));
      float fine = mix(vnoise(vec3(k.x * 8., k.y * 19., k.z * 8.) + a2 * 11. + streak * 5.), .5, smoothstep(.01, .035, px));
      float band = .5 + .5 * sin(q.y * 7.4 + (a1 - .5) * 6. + (a2 - .5) * 3.2 + .5);
      float v = band * .34 + (a2 - .5) * .95 + (streak - .5) * .85 + (fine - .5) * .09 + .42;
      float pole = smoothstep(.72, .97, abs(q.y)); v = mix(v, .74 + (a2 - .5) * .35 + (streak - .5) * .25, pole * .85); // pale polar hoods
      float relief = band * .22 + a2 * 1.0 + a1 * .5;
      diffuseColor.rgb = ramp(v);`,
    normal: `{ float e = max(.006, px * 1.5); vec3 t1 = normalize(cross(q, abs(q.y) < .9 ? vec3(0., 1., 0.) : vec3(1., 0., 0.))), t2 = cross(q, t1);
        vec3 g = (reliefAt(normalize(q + t1 * e)) - relief) / e * t1 + (reliefAt(normalize(q + t2 * e)) - relief) / e * t2;
        g *= 1. / (1. + .10 * length(g)); normal = normalize(normal - normalMatrix * g / length(normalMatrix[0]) * .075); }`,
    final: `
      float fr = 1. - saturate(dot(normalize(vNormal), normalize(vViewPosition))); vec3 lit = reflectedLight.directDiffuse; float ll = dot(lit, vec3(.33));
      outgoingLight += diffuseColor.rgb * vec3(.075, .05, .07); // night side stays readable
      outgoingLight = mix(outgoingLight, outgoingLight * .72 + ${lin('#FFC27A')} * (ll * 1.25 + .05), pow(fr, 3.) * .75);`,
  });
  const prev = mat.onBeforeCompile; mat.onBeforeCompile = s => { prev(s); s.fragmentShader = 'uniform mat3 normalMatrix;\n' + s.fragmentShader; };
  const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 128, 96), mat); ball.receiveShadow = true; spin.add(ball, shadowProxy());
  group.add(atmosphere('#FFA94F', { size: 1.22, power: 4.6, gain: 0.85 }));

  const { face, setMood } = makeFace(envMap); spin.add(face);
  const flag = makeFlag(envMap), fs = new THREE.Group(); seat(fs, 0, 52, 1); flag.group.rotation.x = PI / 2; fs.add(flag.group); spin.add(fs);
  const hat = makeHat(envMap), hs = new THREE.Group(); seat(hs, 7, 66, 0.965, -0.12); hat.rotation.x = PI / 2; hs.add(hat); spin.add(hs); hs.visible = false;
  return {
    group, spin, setMood,
    setHat(k) { hs.visible = k > 0.001; const s = Math.max(0.001, eback(clamp(k))); hat.scale.set(s, s, s); },
    setFlag(on) { fs.visible = !!on; },
    update(t) { uT.value = t; flag.update(t); },
  };
}

// ---------- Earth ----------
function earthMap() {
  const w = 2048, h = 1024, draw = (blur, dilate) => {
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const c = cv.getContext('2d', { willReadFrequently: true });
    c.fillStyle = '#000'; c.fillRect(0, 0, w, h); if (blur) c.filter = `blur(${blur}px)`; c.fillStyle = '#fff';
    c.beginPath(); geoPath(geoEquirectangular().scale(w / TAU).translate([w / 2, h / 2]).precision(0.3), c)(feature(land50, land50.objects.land)); c.fill();
    if (dilate) { c.strokeStyle = '#fff'; c.lineWidth = dilate; c.stroke(); }
    return c.getImageData(0, 0, w, h).data;
  };
  const a = draw(0), b = draw(13, 10), out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, o = ((h - 1 - y) * w + x) * 4; out[o] = a[i]; out[o + 1] = b[i]; out[o + 3] = 255; } // R land, G distance to coast
  const tex = new THREE.DataTexture(out, w, h); tex.wrapS = THREE.RepeatWrapping; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = true; tex.anisotropy = 8; tex.needsUpdate = true; return tex;
}
export function makeEarth({ envMap, lon = -33 }) {
  const group = new THREE.Group(), spin = new THREE.Group(), globe = new THREE.Group(), uT = { value: 0 }; group.add(spin); spin.add(globe);
  globe.rotation.y = -(lon + 90) * RAD; // this longitude faces +z
  const mat = shaderSphere(new THREE.MeshPhysicalMaterial({ roughness: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.3, envMap, envMapIntensity: 0.3 }), { uT, uM: { value: earthMap() } }, {
    head: 'uniform sampler2D uM; varying vec2 vU;',
    color: `
      vec3 q = normalize(vP); vec2 m = texture2D(uM, vU).rg; float px = length(fwidth(q)), n1 = fbm(q * 4.5), n2 = mix(fbm(q * 15. + n1 * 2.), .48, smoothstep(.02, .06, px)), lat = abs(q.y) + (n1 - .5) * .22;
      float landK = smoothstep(.42, .58, m.r);
      vec3 sea = mix(${lin('#0A3C9C')}, ${lin('#1668D8')}, smoothstep(.0, .5, m.g) * .7 + (n1 - .4) * .5); sea = mix(sea, ${lin('#35C9E0')}, smoothstep(.22, .62, m.g) * .8);
      vec3 grass = mix(${lin('#1E7F38')}, ${lin('#63C24A')}, smoothstep(.3, .7, n2)); float dry = smoothstep(.12, .3, lat) * smoothstep(.62, .42, lat) * smoothstep(.42, .62, n1 + (n2 - .5) * .4);
      vec3 ground = mix(grass, mix(${lin('#C99A4B')}, ${lin('#F0CF86')}, n2), dry * .95); ground = mix(ground, ${lin('#4E7F52')}, smoothstep(.68, .84, lat) * .7); float ice = smoothstep(.86, .93, lat);
      diffuseColor.rgb = mix(mix(sea, ground, landK), ${lin('#F2F8FF')}, ice);
      float sm = smoothstep(.5, 1., m.g); float relief = sm * (.5 + n2 * .8) + ice * .3;`,
    rough: 'roughnessFactor = mix(.28, .8, max(landK, ice));',
    normal: 'normal = bumpN(-vViewPosition, normal, relief, .03 * uScale * mix(1., .15, smoothstep(.005, .02, px)));',
    final: `
      float fr = 1. - saturate(dot(normalize(vNormal), normalize(vViewPosition))); float ll = dot(reflectedLight.directDiffuse, vec3(.33));
      outgoingLight += diffuseColor.rgb * vec3(.05, .06, .1); outgoingLight = mix(outgoingLight, outgoingLight * .7 + ${lin('#7CC4FF')} * (ll * 1.6 + .05), pow(fr, 2.6) * .8);`,
  });
  const uScale = { value: 1 }, prev = mat.onBeforeCompile;
  mat.onBeforeCompile = s => { s.uniforms.uScale = uScale; prev(s); s.vertexShader = 'varying vec2 vU;\n' + s.vertexShader.replace('vP = position;', 'vP = position; vU = uv;'); s.fragmentShader = 'uniform float uScale;\n' + s.fragmentShader; };
  const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 128, 96), mat); ball.receiveShadow = true; globe.add(ball); spin.add(shadowProxy());
  const tmp = new THREE.Vector3(); ball.onBeforeRender = () => { uScale.value = ball.getWorldScale(tmp).x; mat.uniformsNeedUpdate = true; };
  // clouds: own shell in the spin frame, thinned over the face
  const cm = shaderSphere(new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.9, transparent: true, depthWrite: false, envMap, envMapIntensity: 0.25 }), { uT }, {
    color: `
      vec3 q = normalize(vP); float a = uT * .05, cs = cos(a), sn = sin(a); vec3 k = vec3(cs * q.x + sn * q.z, q.y, -sn * q.x + cs * q.z);
      float w = fbm(k * vec3(2.2, 4., 2.2)); float c = fbm(k * vec3(3., 6.5, 3.) + w * 2.6); float den = smoothstep(.53, .72, c + (w - .5) * .35);
      float face = smoothstep(.80, .93, dot(q, normalize(vec3(0., .12, 1.)))); den *= 1. - face; diffuseColor.a = den * .93; float relief = c;`,
    normal: 'normal = bumpN(-vViewPosition, normal, relief, .05);',
    final: 'outgoingLight += vec3(.03, .04, .07);',
  }, 0.3);
  const clouds = new THREE.Mesh(new THREE.SphereGeometry(1.018, 96, 72), cm); clouds.renderOrder = 1; clouds.receiveShadow = false; spin.add(clouds);
  group.add(atmosphere('#4FA8FF', { size: 1.2, power: 4.8, gain: 1.0 }));
  const { face, setMood } = makeFace(envMap, { blush: '#FF7F9A' }); spin.add(face);
  return { group, spin, setMood, update(t) { uT.value = t; setMood('awake', t + 1.1); } };
}

// ---------- Sun ----------
export function makeSun() {
  const group = new THREE.Group(), body = new THREE.Group(), uT = { value: 0 }; group.add(body);
  const surf = new THREE.ShaderMaterial({
    uniforms: { uT },
    vertexShader: 'varying vec3 vP; varying vec3 vN; varying vec3 vV; void main(){ vP = position; vN = normalMatrix * normal; vec4 p = modelViewMatrix * vec4(position, 1.); vV = -p.xyz; gl_Position = projectionMatrix * p; }',
    fragmentShader: `uniform float uT; varying vec3 vP; varying vec3 vN; varying vec3 vV; ${NOISE}
      void main(){ vec3 q = normalize(vP); float mu = clamp(dot(normalize(vN), normalize(vV)), 0., 1.);
        float w = fbm(q * 2.6 + vec3(0., uT * .12, uT * .05)); float g = fbm(q * 10.5 + w * 2.6 - vec3(uT * .22, 0., uT * .1)); float cell = 1. - abs(2. * vnoise(q * 25. + g * 3. + uT * .35) - 1.);
        float v = g * 1.15 + (cell - .5) * .3 + (w - .5) * .55; float spot = smoothstep(.3, .2, w);
        vec3 c = mix(vec3(.62, .085, .006), vec3(1.55, .43, .03), smoothstep(.22, .55, v)); c = mix(c, vec3(2.7, 1.25, .17), smoothstep(.52, .84, v)); c = mix(c, vec3(4.2, 2.7, .8), smoothstep(.82, 1.05, v)); c *= mix(1., .45, spot);
        c *= mix(.55, 1.05, pow(mu, .5)); c += vec3(1.7, .42, .03) * pow(1. - mu, 2.6) * .9; gl_FragColor = vec4(c, 1.); }`,
  });
  body.add(new THREE.Mesh(new THREE.SphereGeometry(1, 96, 72), surf));
  // camera-facing glow layers; k = plane half-size in radii
  const glow = (k, fs, order) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: { uT, uK: { value: k } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'uniform float uK; varying vec2 vQ; void main(){ vQ = position.xy * uK; vec4 c = modelViewMatrix * vec4(0., 0., 0., 1.); float s = length(modelViewMatrix[0].xyz); c.xy += position.xy * uK * s; gl_Position = projectionMatrix * c; }',
      fragmentShader: `uniform float uT, uK; varying vec2 vQ; ${NOISE} void main(){ float r = length(vQ), edge = smoothstep(uK, uK * .55, r); ${fs} }`,
    })); m.frustumCulled = false; m.renderOrder = order; group.add(m);
  };
  glow(3.4, 'float a = .42 * exp(-max(r - .9, 0.) * 2.4) + .07 * exp(-max(r - .9, 0.) * .8); gl_FragColor = vec4(vec3(1.4, .46, .1) * a * edge * edge, 1.);', 3);
  glow(2.3, `vec2 d = vQ / max(r, 1e-3); float n = fbm(vec3(d * 3.4, r * .9 - uT * .32)), f = fbm(vec3(d * 9., r * 2.2 - uT * .7)); float x = max(r - .97, 0.);
    float ray = pow(clamp(n * 1.55 - .28, 0., 1.), 2.2) * exp(-x * 3.2) * .95 + pow(clamp(f * 1.7 - .35, 0., 1.), 2.) * exp(-x * 9.) * 1.6; gl_FragColor = vec4(mix(vec3(1.9, .42, .04), vec3(2.2, .85, .14), exp(-x * 7.)) * ray * edge, 1.);`, 4);
  // prominences: looping arcs anchored on the surface
  const r = rng(12), pm = new THREE.ShaderMaterial({ uniforms: { uT }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vU; varying vec3 vN; varying vec3 vV; void main(){ vU = uv; vN = normalMatrix * normal; vec4 p = modelViewMatrix * vec4(position, 1.); vV = -p.xyz; gl_Position = projectionMatrix * p; }',
    fragmentShader: `uniform float uT; varying vec2 vU; varying vec3 vN; varying vec3 vV; ${NOISE} void main(){ float m = pow(abs(dot(normalize(vN), normalize(vV))), 1.6); float n = fbm(vec3(vU.x * 9. - uT * .9, vU.y * 2., 4.)); gl_FragColor = vec4(vec3(3.4, .85, .1) * m * smoothstep(.22, .62, n) * 1.3, 1.); }` });
  const loops = [];
  for (let i = 0; i < 9; i++) {
    const R = 0.1 + r() * 0.13, m = new THREE.Mesh(new THREE.TorusGeometry(R, 0.016 + r() * 0.012, 10, 40, PI), pm), a = i / 9 * TAU + r() * 0.4, la = (r() - 0.5) * 70, h = new THREE.Group();
    seat(h, a / RAD, la, 0.985, r() * PI); m.rotation.x = PI / 2; m.scale.y = 1.25; h.add(m); body.add(h); m.renderOrder = 5; loops.push([m, r() * TAU]);
  }
  return { group, update(t) { uT.value = t; body.rotation.y = t * 0.12; loops.forEach(([m, p]) => { m.scale.setScalar(1 + 0.1 * Math.sin(t * 1.3 + p)); m.scale.y *= 1.25; }); } };
}

// ---------- sky ----------
export function makeSpace() {
  const group = new THREE.Group(), uT = { value: 0 }, uW = { value: 0 }, R = 130;
  const sky = new THREE.Mesh(new THREE.SphereGeometry(R, 32, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: { uT, uW },
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform float uT, uW; varying vec3 vP; ${NOISE}
      float f4(vec3 p){ float a = .5, s = 0.; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.07 + 11.3; a *= .5; } return s; }
      void main(){ vec3 q = normalize(vP); float w = f4(q * 3.4 + vec3(0., 0., uT * .006)); float n = f4(q * 5.2 + w * 1.3 + 7.); 
        vec3 base = mix(vec3(.013, .009, .048), vec3(.042, .009, .034), uW), lo = mix(vec3(.050, .026, .175), vec3(.150, .024, .078), uW), hi = mix(vec3(.020, .080, .165), vec3(.230, .058, .034), uW);
        float c1 = smoothstep(.26, .82, n), c2 = smoothstep(.4, .82, w) * smoothstep(.3, .75, n), dust = smoothstep(.25, .72, f4(q * 9. + n * 1.6));
        vec3 c = base + lo * c1 + hi * c2 * .8; c *= mix(.6, 1.15, dust); gl_FragColor = vec4(c, 1.); }`,
  })); sky.renderOrder = 10; /* drawn after the opaque planets so hidden sky pixels are skipped */ sky.frustumCulled = false; group.add(sky);
  const N = 13000, r = rng(77), pos = new Float32Array(N * 3), dat = new Float32Array(N * 4), col = new Float32Array(N * 3), tint = [[1, 0.96, 0.88], [0.72, 0.84, 1], [1, 0.8, 0.58], [0.92, 0.86, 1]];
  for (let i = 0; i < N; i++) {
    const y = 2 * r() - 1, a = r() * TAU, q = Math.sqrt(1 - y * y), d = 38 + 82 * Math.pow(r(), 0.6), big = Math.pow(r(), 26), c = tint[Math.floor(r() * 4)], b = (0.3 + 1.5 * Math.pow(r(), 2.2)) * (1 + 2.6 * big);
    pos.set([Math.cos(a) * q * d, y * d, Math.sin(a) * q * d], i * 3); dat.set([2.8 + 3.2 * r() + 22 * big, r() * TAU, 0.8 + 2.6 * r(), big], i * 4); col.set(c.map(v => v * b), i * 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('dat', new THREE.BufferAttribute(dat, 4)); g.setAttribute('tint', new THREE.BufferAttribute(col, 3));
  const stars = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT, uS: { value: window.SCALE || 1 } },
    vertexShader: 'attribute vec4 dat; attribute vec3 tint; uniform float uT, uS; varying vec3 vC; varying float vB; void main(){ float tw = .72 + .28 * sin(uT * dat.z + dat.y); vC = tint * tw; vB = dat.w; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); float s = dat.x * uS * (.92 + .08 * tw); gl_PointSize = max(s, 1.6); vC *= min(1., s / 1.6); }',
    fragmentShader: 'varying vec3 vC; varying float vB; void main(){ vec2 p = gl_PointCoord * 2. - 1.; float r = length(p); if (r > 1.) discard; float core = exp(-r * r * mix(4.5, 26., smoothstep(0., .3, vB))), glint = smoothstep(.12, .6, vB) * (exp(-abs(p.x) * 34.) + exp(-abs(p.y) * 34.)) * pow(1. - r, 2.) * .7; gl_FragColor = vec4(vC * (core + glint), 1.); }',
  })); stars.frustumCulled = false; stars.renderOrder = -9; group.add(stars);
  return { group, update(t, warm = 0) { uT.value = t; uW.value = clamp(warm); stars.rotation.y = t * 0.0012; } };
}
