// Renderer + post: HDR scene passes -> bloom -> filmic grade -> 2D canvas. Shared by main.js and component tests.
import { THREE, W, H } from './core.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

export function makeStage() {
  const S = window.SCALE || 1, w = Math.round(W * S), h = Math.round(H * S);
  const out = document.getElementById('out'); out.width = w; out.height = h;
  const ctx = out.getContext('2d');
  const gl = document.createElement('canvas'); gl.width = w; gl.height = h;
  const renderer = new THREE.WebGLRenderer({ canvas: gl, antialias: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1); renderer.setSize(w, h, false); renderer.autoClear = false;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // graded in the final pass
  const pm = new THREE.PMREMGenerator(renderer), envMap = pm.fromScene(new RoomEnvironment(), 0.04).texture;

  const rt = (a, b, o = {}) => new THREE.WebGLRenderTarget(a, b, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, ...o });
  const hdr = rt(w, h, { samples: 4 });
  const vs = 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }';
  const LV = 5, down = [], up = [];
  for (let i = 0; i < LV; i++) { const a = Math.max(2, w >> (i + 1)), b = Math.max(2, h >> (i + 1)); down.push(rt(a, b)); up.push(rt(a, b)); }
  const mat = (fs, un) => new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader: fs, uniforms: un, depthTest: false, depthWrite: false });
  const qDown = new FullScreenQuad(mat(`uniform sampler2D s; uniform vec2 px; uniform float first, thr; varying vec2 u;
    vec3 g(vec2 o){ vec3 c = min(texture2D(s, u + o * px).rgb, vec3(24.)); if (first > .5) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(thr, thr + 1.2, l); } return c; }
    void main(){ vec3 c = g(vec2(0.)) * .25; c += (g(vec2(1,1)) + g(vec2(-1,1)) + g(vec2(1,-1)) + g(vec2(-1,-1))) * .125; c += (g(vec2(2,0)) + g(vec2(-2,0)) + g(vec2(0,2)) + g(vec2(0,-2))) * .0625; gl_FragColor = vec4(c, 1.); }`,
    { s: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 }, thr: { value: 1.0 } }));
  const qUp = new FullScreenQuad(mat(`uniform sampler2D a, b; uniform vec2 px; varying vec2 u;
    void main(){ vec3 c = vec3(0.); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { float k = (2. - abs(float(x))) * (2. - abs(float(y))) / 16.; c += k * texture2D(b, u + vec2(x, y) * px).rgb; } gl_FragColor = vec4(texture2D(a, u).rgb + c, 1.); }`,
    { a: { value: null }, b: { value: null }, px: { value: new THREE.Vector2() } }));
  const qOut = new FullScreenQuad(mat(`uniform sampler2D s, b; uniform float bloom, expo, seed, fade; uniform vec4 rp[3]; varying vec2 u;
    vec3 aces(vec3 v){ const mat3 I = mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777), O = mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602); v = I * v; v = (v * (v + .0245786) - .000090537) / (v * (.983729 * v + .4329510) + .238081); return clamp(O * v, 0., 1.); }
    float r(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + seed) * 43758.5453); }
    void main(){ vec2 w = u; for (int i = 0; i < 3; i++) if (rp[i].w > 0.) { vec2 d = (u - rp[i].xy) * vec2(1080., 1920.); float l = length(d), g = (l - rp[i].z) / (34. + rp[i].z * .10); w -= d / max(l, 1.) * sin(clamp(g * 1.6, -3.1416, 3.1416)) * exp(-g * g * .5) * rp[i].w * smoothstep(.76, .70, u.y) * smoothstep(.27, .37, u.y) / vec2(1080., 1920.); } // pressure waves bend the picture
      vec3 c = texture2D(s, w).rgb + texture2D(b, w).rgb * bloom; vec2 q = (u - .5) * vec2(.85, 1.); c *= mix(1., .86, smoothstep(.40, .82, length(q)));
      c = aces(c * expo); c = mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-5)), vec3(1. / 2.4)) - .055, step(.0031308, c));
      c += (r(gl_FragCoord.xy) - .5) * .016; gl_FragColor = vec4(c * fade, 1.); }`,
    { s: { value: null }, b: { value: null }, bloom: { value: 0.16 }, expo: { value: 1.0 }, seed: { value: 0 }, fade: { value: 1 }, rp: { value: [0, 1, 2].map(() => new THREE.Vector4()) } }));

  // passes: [[scene, camera], ...] drawn in order, each over the last with a fresh depth buffer
  function draw(passes, t, { bloom = 0.16, exposure = 1, fade = 1, ripples = [] } = {}) {
    renderer.setRenderTarget(hdr); renderer.setClearColor(0x05030c, 1); renderer.clear(true, true, true);
    passes.forEach(([scene, cam, o = {}], i) => { // o.dy shifts a pass by that share of the picture height (push transition); o.keep: keep the depth mask of the pass before
      const oy = Math.round((o.dy || 0) * h); hdr.viewport.set(0, oy, w, h); hdr.scissorTest = !!oy; hdr.scissor.set(0, Math.max(0, oy), w, h - Math.abs(oy)); renderer.setRenderTarget(hdr);
      if (i && !o.keep) renderer.clearDepth(); if (o.pre) o.pre(); renderer.render(scene, cam); });
    hdr.viewport.set(0, 0, w, h); hdr.scissorTest = false; hdr.scissor.set(0, 0, w, h);
    let src = hdr.texture, sw = w, sh = h;
    for (let i = 0; i < LV; i++) { const u = qDown.material.uniforms; u.s.value = src; u.px.value.set(1 / sw, 1 / sh); u.first.value = i ? 0 : 1; renderer.setRenderTarget(down[i]); qDown.render(renderer); src = down[i].texture; sw = down[i].width; sh = down[i].height; }
    let low = down[LV - 1].texture, lw = sw, lh = sh;
    for (let i = LV - 2; i >= 0; i--) { const u = qUp.material.uniforms; u.a.value = down[i].texture; u.b.value = low; u.px.value.set(1 / lw, 1 / lh); renderer.setRenderTarget(up[i]); qUp.render(renderer); low = up[i].texture; lw = up[i].width; lh = up[i].height; }
    const u = qOut.material.uniforms; u.s.value = hdr.texture; u.b.value = low; u.bloom.value = bloom; u.expo.value = exposure; u.seed.value = (t * 30) % 97; u.fade.value = fade; u.rp.value.forEach((v, i) => { const r = ripples[i]; if (r) v.set(r[0] / W, 1 - r[1] / H, r[2], r[3]); else v.set(0, 0, 0, 0); });
    renderer.setRenderTarget(null); qOut.render(renderer);
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.drawImage(gl, 0, 0); ctx.setTransform(S, 0, 0, S, 0, 0);
    return ctx; // 2D context in 1080x1920 px space for captions
  }
  return { renderer, envMap, draw, ctx };
}
