// A truly volumetric cumulus: billowy distance field + sun and sky light baked into a 3D texture, ray marched at reduced size.
import { THREE, clamp, rng } from './core.js';
const NX = 144, NY = 144, NZ = 112, EX = 1.18, EY = 1.18, EZ = 0.92, RANGE = 0.14; // half extents of the box, stored distance range
export const SUN = new THREE.Vector3(-0.56, 0.66, 0.5).normalize();

function bake() {
  const P = 16, R = rng(77), jit = new Float32Array(P * P * P * 3).map(() => R()), m = P - 1;
  const f1 = (x, y, z) => { const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z); let b = 9;
    for (let k = -1; k < 2; k++) for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const a = X + i, c = Y + j, e = Z + k, o = 3 * ((a & m) + P * ((c & m) + P * (e & m))), dx = a + jit[o] - x, dy = c + jit[o + 1] - y, dz = e + jit[o + 2] - z, q = dx * dx + dy * dy + dz * dz; if (q < b) b = q; } return b; }; // squared: round billows, sharp creases
  const S = [[0, -.40, 0, .50], [-.45, -.46, .04, .38], [.47, -.45, -.02, .38], [-.38, .02, .02, .40], [.40, -.02, -.04, .40], [-.17, .40, 0, .36], [.25, .36, -.04, .33], [-.80, -.52, .02, .25], [.82, -.50, .04, .24], [-.27, -.46, .36, .32], [.25, -.44, .38, .32], [.04, .06, .26, .35], [-.70, -.14, .04, .25], [.74, -.16, 0, .24], [.45, .32, .08, .21], [-.47, .36, .06, .22], [.02, -.40, -.36, .36], [.04, .64, .02, .25]];
  const N = NX * NY * NZ, D = new Float32Array(N), AO = new Float32Array(N), k = 0.09; let o = 0;
  for (let c = 0; c < NZ; c++) for (let b = 0; b < NY; b++) for (let a = 0; a < NX; a++, o++) {
    const x = ((a + .5) / NX * 2 - 1) * EX, y = ((b + .5) / NY * 2 - 1) * EY, z = ((c + .5) / NZ * 2 - 1) * EZ; let d = 9;
    for (const s of S) { const e = Math.hypot(x - s[0], y - s[1], z - s[2]) - s[3], h = clamp(.5 + .5 * (d - e) / k); d = d * (1 - h) + e * h - k * h * (1 - h); }
    const base = -0.74 - y; let q = 0.4;
    if (d < 0.34 && d > -0.3) { const w = clamp((y + .84) / .22), u = f1(x * 2.7 + 5, y * 2.7 + 3, z * 2.7 + 9), v = f1(x * 5.9 + 2, y * 5.9, z * 5.9), t = f1(x * 11.5, y * 11.5 + 4, z * 11.5); q = .55 * (1 - u) + .3 * (1 - v) + .15 * (1 - t); d -= (.17 * (1 - u) + .078 * (1 - v) + .034 * (1 - t) - .11) * (.35 + .65 * w); }
    const h = clamp(.5 + .5 * (base - d) / .1); d = d * (1 - h) + base * h + .1 * h * (1 - h); D[o] = d; AO[o] = q;
  }
  const out = new Uint8Array(N * 4), hx = 2 * EX / NX, L = SUN, den = i => clamp(-D[i] / .05 + .1); o = 0;
  const col = (a, b, c, lx, ly, lz) => { let s = 0, st = 1.3; a += .5; b += .5; c += .5; for (let i = 0; i < 17; i++) { a += lx * st; b += ly * st; c += lz * st; if (a < 0 || b < 0 || c < 0 || a >= NX || b >= NY || c >= NZ) break; s += den((a | 0) + NX * ((b | 0) + NY * (c | 0))) * st; st *= 1.13; } return s * hx; };
  for (let c = 0; c < NZ; c++) for (let b = 0; b < NY; b++) for (let a = 0; a < NX; a++, o++) {
    const d = D[o]; out[o * 4] = 255 * clamp(.5 - d / RANGE * .5);
    if (d > .06 || d < -.2) { out[o * 4 + 1] = d > 0 ? 255 : 60; out[o * 4 + 2] = d > 0 ? 200 : 70; continue; }
    const s = col(a, b, c, L.x, L.y, L.z), u = col(a, b, c, 0, 1, .25); out[o * 4 + 1] = 255 * (.62 * Math.exp(-13 * s) + .38 * Math.exp(-3 * s));
    out[o * 4 + 2] = 255 * clamp((.35 + .65 * Math.exp(-3.2 * u)) * (.35 + .95 * AO[o])); out[o * 4 + 3] = 255;
  }
  const T = new THREE.Data3DTexture(out, NX, NY, NZ); T.format = THREE.RGBAFormat; T.minFilter = T.magFilter = THREE.LinearFilter; T.unpackAlignment = 1; T.needsUpdate = true;
  const M = 48, dt = new Uint8Array(M * M * M); o = 0; for (let c = 0; c < M; c++) for (let b = 0; b < M; b++) for (let a = 0; a < M; a++) { const u = f1(a / 3, b / 3, c / 3), v = f1(a / 1.5, b / 1.5, c / 1.5); dt[o++] = 255 * clamp(1 - .62 * u - .38 * v); }
  const Dt = new THREE.Data3DTexture(dt, M, M, M); Dt.format = THREE.RedFormat; Dt.minFilter = Dt.magFilter = THREE.LinearFilter; Dt.wrapS = Dt.wrapT = Dt.wrapR = THREE.RepeatWrapping; Dt.unpackAlignment = 1; Dt.needsUpdate = true;
  return [T, Dt];
}
export function makeCloudKit(renderer, W0, H0, q = 0.5) {
  const [T, Dt] = bake(), rt = new THREE.WebGLRenderTarget(Math.round(W0 * q), Math.round(H0 * q), { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
  const U = { T: { value: T }, D: { value: Dt }, cam: { value: new THREE.Vector3() }, glass: { value: 0 }, k: { value: 1 }, warm: { value: 0 }, t: { value: 0 }, squash: { value: 0 } };
  const mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, side: THREE.BackSide, depthTest: false, depthWrite: false, uniforms: U,
    vertexShader: 'out vec3 vP; uniform vec3 cam; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `precision highp float; precision highp sampler3D; in vec3 vP; out vec4 o; uniform sampler3D T, D; uniform vec3 cam; uniform float glass, k, warm, t;
      const vec3 E = vec3(${EX}, ${EY}, ${EZ});
      void main(){ vec3 rd = normalize(vP - cam), iv = 1. / rd, a = (-E - cam) * iv, b = (E - cam) * iv, lo = min(a, b), hi = max(a, b); float t0 = max(max(max(lo.x, lo.y), lo.z), 0.), t1 = min(min(hi.x, hi.y), hi.z); if (t1 <= t0) discard;
        float s = t0 + .012 * fract(sin(dot(gl_FragCoord.xy, vec2(12.99, 78.23))) * 43758.5), al = 0.; vec3 c = vec3(0.); float sig = mix(46., 2.6, glass) * k;
        for (int i = 0; i < 64; i++) { if (s > t1 || al > .985) break; vec3 p = cam + rd * s; vec4 v = texture(T, p / E * .5 + .5); float d = (.5 - v.r) * ${(RANGE * 2).toFixed(3)}, st;
          if (d < .035) { float n = texture(D, p * 1.05 + vec3(0., -t * .006, 0.)).r; d -= (n - .5) * .05; }
          if (d < .0) { st = .019 + al * .02; float dn = clamp(-d * 24., 0., 1.), A = 1. - exp(-dn * sig * st);
            vec3 q = v.g * vec3(1.62, 1.44, 1.16) + v.b * mix(vec3(.10, .21, .56), vec3(.25, .39, .76), clamp(p.y * .5 + .5, 0., 1.)) + vec3(.9, .52, .22) * warm * clamp(-p.y, 0., 1.) * .9;
            vec3 g = mix(vec3(.02, .55, 1.25), vec3(.5, 2.2, 2.9), v.g) + exp(d * 22.) * vec3(.5, 1.5, 1.9);
            c += (1. - al) * A * mix(q, g, glass); al += (1. - al) * A; s += st; } else s += max(d * .75, .016); }
        o = vec4(c, al); }` });
  const geo = new THREE.BoxGeometry(2 * EX, 2 * EY, 2 * EZ), scene = new THREE.Scene(), m = new THREE.Mesh(geo, mat); m.frustumCulled = false; scene.add(m);
  // the finished picture goes back into the world at the depth of the cloud's centre
  const sheetU = { s: { value: rt.texture }, z: { value: 0.5 }, op: { value: 1 } }, sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: sheetU, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: 'varying vec2 u; uniform float z; void main(){ u = uv; gl_Position = vec4(position.xy, z, 1.); }', fragmentShader: 'varying vec2 u; uniform sampler2D s; uniform float op; void main(){ gl_FragColor = texture2D(s, u) * op; }' })); sheet.frustumCulled = false; sheet.renderOrder = 5;
  const inv = new THREE.Matrix4(), v = new THREE.Vector3(), cc = new THREE.Color();
  function shoot(target, cam, obj, o) { cam.updateMatrixWorld(); m.matrixAutoUpdate = false; m.matrix.copy(obj.matrixWorld); m.matrixWorldNeedsUpdate = true; U.cam.value.setFromMatrixPosition(cam.matrixWorld).applyMatrix4(inv.copy(obj.matrixWorld).invert());
    U.glass.value = o.glass || 0; U.k.value = o.k ?? 1; U.warm.value = o.warm || 0; U.t.value = o.t || 0; renderer.getClearColor(cc); renderer.setRenderTarget(target); renderer.setClearColor(0, 0); renderer.clear(true, false, false); renderer.render(scene, cam); renderer.setRenderTarget(null); renderer.setClearColor(cc, 1); }
  // obj: any Object3D holding the cloud's place; call once per frame before the world is drawn
  function render(cam, obj, o = {}) { obj.updateWorldMatrix(true, false); shoot(rt, cam, obj, o); v.setFromMatrixPosition(obj.matrixWorld).project(cam); sheetU.z.value = clamp(v.z, -1, .9999); sheetU.op.value = o.op ?? 1; }
  // small picture of the same cloud for the far background
  const srt = new THREE.WebGLRenderTarget(384, 384, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false }), sc = new THREE.PerspectiveCamera(22, 1, .1, 50), ob = new THREE.Object3D(); sc.position.set(0, 0, 6.3); sc.lookAt(0, 0, 0); ob.rotation.y = .5; ob.scale.set(1, .8, 1); ob.updateMatrixWorld(); shoot(srt, sc, ob, {});
  const sprite = (op = 1, tint = '#ffffff', haze = 0) => new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.4), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { s: { value: srt.texture }, op: { value: op }, haze: { value: haze }, hc: { value: new THREE.Color(tint) } }, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 u; uniform sampler2D s; uniform float op, haze; uniform vec3 hc; void main(){ vec4 c = texture2D(s, u); c.rgb = mix(c.rgb, hc * c.a, haze); gl_FragColor = c * op; }' }));
  return { sheet, render, sprite };
}
