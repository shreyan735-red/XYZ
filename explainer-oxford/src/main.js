// "Oxford is older than the Aztec Empire" - 3D choreography. window.render(t) draws the frame at t seconds.
import { THREE, TL, C, PI, NOISE, prog, eio, eback, env, year, hudCamera, hx, hy } from './core.js';
import { makeStage } from './stage.js';
import { captions, note } from './captions.js';
import { makeText, makeHeadline, makeCounter, hudLights } from './props.js';
import outfit from './outfit-latin-700-normal.woff2';
import { makeOxford } from './oxford.js';
import { makeAztec } from './aztec.js';
const pop = (t, a, b, inD = 0.35, outD = 0.28) => (t < a || t > b ? 0 : Math.max(0, eback(prog(t, a, a + inD))) * (1 - eio(prog(t, b - outD, b))));

let draw;
async function init() {
  document.fonts.add(await new FontFace('Outfit', outfit, { weight: '700' }).load());
  const stage = makeStage(), { envMap } = stage, oxford = makeOxford({ envMap }), aztec = makeAztec({ envMap });
  // ---------- soft shade behind the lettering ----------
  const shadeS = new THREE.Scene(), veilC = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), VS = 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }';
  const shade = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { k: { value: new THREE.Vector3() } }, vertexShader: VS,
    fragmentShader: `varying vec2 u; uniform vec3 k; float band(float y, float a, float b, float s){ return smoothstep(a - s, a + s, y) * (1. - smoothstep(b - s, b + s, y)); }
      void main(){ float y = (1. - u.y) * 1920., e = 1. - .45 * smoothstep(.25, .55, abs(u.x - .5)); gl_FragColor = vec4(.012, .01, .03, max(max(k.x * band(y, 250., 490., 120.), k.y * band(y, 250., 610., 120.)), k.z * band(y, 1265., 1385., 60.)) * e); }` });
  shadeS.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), shade));
  // ---------- golden dust sweeps across between places ----------
  const veilS = new THREE.Scene(), veil = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { a: { value: 0 }, t: { value: 0 } }, vertexShader: VS,
    fragmentShader: `varying vec2 u; uniform float a, t; ${NOISE}
      float spark(vec2 p, float s){ p = p * s + vec2(-t * 9., t * 2.); vec2 i = floor(p), f = fract(p) - .5; float h = h31(vec3(i, s)); vec2 o = (vec2(h, fract(h * 17.3)) - .5) * .6; return step(.55, h) * smoothstep(.09, 0., length(f - o)); }
      void main(){ vec2 q = (u - .5) * vec2(.5625, 1.); vec3 p = vec3(q.x * 2.6 - t * 3.2, q.y * 4.2 + t * .5, t * 1.1); float n = fbm(p + fbm(p * 1.8) * 1.5);
        vec3 c = mix(vec3(.10, .035, .02), vec3(.72, .34, .10), smoothstep(.25, .66, n)); c += vec3(.75, .48, .18) * smoothstep(.58, .8, n) * .7;
        c += vec3(1.6, 1.05, .45) * (spark(q, 16.) + spark(q + 4., 30.) * .7);
        gl_FragColor = vec4(c, smoothstep(0., 1., a * 1.75 - .75 * n)); }` });
  veilS.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), veil));
  // ---------- HUD ----------
  const hud = new THREE.Scene(), hc = hudCamera(); hud.environment = envMap; hud.environmentIntensity = 0.35; hudLights(hud);
  const heads = TL.headlines.map(h => { const o = makeHeadline(h); hud.add(o.group); return o; });
  const put = (o, x, y, z = 0) => { o.position.set(hx(x), hy(y), z); hud.add(o); return o; };
  const label = (s, size, color, x, y) => put(makeText(s, { size, depth: size * 0.28, color }), x, y);
  const sc = (o, k) => { o.visible = k > 0.001; o.scale.setScalar(Math.max(0.001, k)); };
  const cOx = makeCounter({ color: C.year, size: 136, slots: 4 }), cAz = makeCounter({ color: C.day, size: 136, slots: 4 }); put(cOx.group, 540, 468); put(cAz.group, 540, 468);
  const sub = [['TEACHING BEGINS', 7.0, 7.75, C.cream], ['THE EMPIRE BEGINS', 19.6, 21.1, C.gold], ['THE CITY FALLS', 23.1, 24.05, C.cream]].map(([s, a, b, c]) => ({ a, b, o: label(s, 40, c, 540, 566) }));
  const plus = label('+229 YEARS', 52, C.gold, 540, 1330);

  draw = t => {
    const wasOx = t < 7.85 || t >= 24.1, w0 = wasOx ? oxford : aztec; w0.update(t);
    heads.forEach(h => h.update(t));
    const y = Math.round(year(t)), bump = e0 => 1 + 0.12 * Math.sin(PI * prog(t, e0, e0 + 0.35));
    sc(cOx.group, pop(t, 4.6, 7.8) * bump(7.0)); cOx.set(y); sc(cAz.group, (pop(t, 14.0, 17.72) + pop(t, 18.2, 24.05)) * bump(15.3) * bump(19.6) * bump(23.3)); cAz.set(y);
    sub.forEach(q => sc(q.o, pop(t, q.a, q.b))); sc(plus, pop(t, 15.95, 17.7));
    const c = TL.wipes.find(x => Math.abs(t - x) < 0.42), va = c ? env(t, c - 0.36, c - 0.05, c + 0.03, c + 0.42) : 0; veil.uniforms.a.value = va; veil.uniforms.t.value = c ? t - c + 0.4 : 0;
    shade.uniforms.k.value.set(Math.max(0.35 * env(t, -1, -0.5, 3.3, 3.6), 0.4 * env(t, 9.6, 9.9, 12.6, 12.9), 0.35 * env(t, 25, 25.3, 40, 41)), Math.max(0.42 * env(t, 4.3, 4.7, 7.5, 7.8), 0.62 * env(t, 13.8, 14.3, 17.4, 17.7), 0.64 * env(t, 18.1, 18.4, 23.8, 24.1)), 0.72 * env(t, 15.9, 16.2, 17.4, 17.7));
    const passes = [[w0.scene, w0.camera], [shadeS, veilC]]; if (va > 0.001) passes.push([veilS, veilC]); passes.push([hud, hc]);
    const ctx = stage.draw(passes, t, { bloom: 0.15, exposure: 1, fade: 1 - 0.4 * prog(t, 29.7, 30) });
    captions(ctx, t);
  };
  draw(0);
}
window.ready = init();
window.render = t => draw(t);
