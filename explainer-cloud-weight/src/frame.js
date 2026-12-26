// Everything the scenes share on screen: soft shade behind lettering, the wipe between scenes, 3D lettering and captions.
import { THREE, TL, C, W, H, PI, NOISE, clamp, lerp, prog, eio, eout, esin, eback, env, hudCamera, hx, hy } from './core.js';
import { makeStage } from './stage.js';
import { captions, note } from './captions.js';
import { makeText, makeHeadline, textWidth, hudLights } from './props.js';
import outfit from './outfit-latin-700-normal.woff2';
export const pop = (t, a, b, inD = 0.35, outD = 0.28) => (t < a || t > b ? 0 : Math.max(0, eback(prog(t, a, a + inD))) * (1 - eio(prog(t, b - outD, b))));
export const sc = (o, k) => { o.visible = k > 0.001; o.scale.setScalar(Math.max(0.001, k)); };
const VS = 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }';

// rolling number with thousands separators and an optional unit, centred as one piece
export function makeNumber({ size = 130, color = C.gold, slots = 5, prefix = '', unit = '', unitSize = 0.62 } = {}) {
  const group = new THREE.Group(), D = [...'0123456789'], cw = Math.max(...D.map(d => textWidth(d, size))), ww = textWidth(',', size) * 1.1;
  const cells = Array.from({ length: slots }, () => { const g = new THREE.Group(); D.forEach(d => { const m = makeText(d, { size, color }); m.visible = false; g.add(m); }); group.add(g); return g; });
  const comma = makeText(',', { size, color }); comma.children[0].position.y = -size * 0.02; group.add(comma);
  const pre = prefix ? makeText(prefix, { size, color }) : null, un = unit ? makeText(unit, { size: size * unitSize, color }) : null; if (pre) group.add(pre); if (un) group.add(un);
  group.rotation.x = 0.18;
  function set(n) {
    const s = String(Math.max(0, Math.round(n))).slice(-slots), sep = s.length > 3, gap = size * 0.16;
    const total = s.length * cw + (sep ? ww : 0) + (pre ? pre.userData.width + gap * 0.5 : 0) + (un ? un.userData.width + gap : 0); let x = -total / 2;
    if (pre) { pre.position.x = x + pre.userData.width / 2; x += pre.userData.width + gap * 0.5; }
    comma.visible = sep;
    cells.forEach((g, i) => { g.visible = i < s.length; if (!g.visible) return; if (sep && i === s.length - 3) { comma.position.x = x + ww / 2; x += ww; } g.position.x = x + cw / 2; x += cw; g.children.forEach((m, d) => { m.visible = d === +s[i]; }); });
    if (un) un.position.x = x + gap + un.userData.width / 2;
  }
  set(0); return { group, set };
}

// flat glowing line in HUD pixels, for markers and brackets
export function makeLine(color, thick = 6, k = 0.9) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 6), new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.4), emissive: new THREE.Color(color), emissiveIntensity: k, roughness: 0.4 }));
  m.userData.set = (x0, y0, x1, y1, a = 1) => { const X0 = hx(x0), Y0 = hy(y0), X1 = lerp(X0, hx(x1), a), Y1 = lerp(Y0, hy(y1), a), l = Math.hypot(X1 - X0, Y1 - Y0); m.visible = a > 0.001 && l > 0.5; m.position.set((X0 + X1) / 2, (Y0 + Y1) / 2, 0); m.rotation.z = Math.atan2(Y1 - Y0, X1 - X0); m.scale.set(Math.max(l, 0.001), thick, 1); };
  m.visible = false; return m;
}

const tmp = document.createElement('canvas');
function lens(ctx, old, { r, x = 540, y = 960 }) {
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.arc(x, y, Math.max(r, 0.1), 0, PI * 2, true); ctx.clip(); ctx.drawImage(old, 0, 0, W, H); ctx.restore(); if (r < 4) return;
  ctx.save(); const g = ctx.createRadialGradient(x, y, r * 0.78, x, y, r * 1.02); g.addColorStop(0, 'rgba(150,235,255,0)'); g.addColorStop(0.8, 'rgba(120,225,255,0.45)'); g.addColorStop(0.93, 'rgba(255,255,255,0.95)'); g.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r * 1.02, 0, PI * 2); ctx.fill();
  ctx.lineCap = 'round'; ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 10 + r * 0.035; ctx.beginPath(); ctx.arc(x, y, r * 0.84, PI * 1.12, PI * 1.36); ctx.stroke(); ctx.restore();
}
export async function makeFrame({ wipe }) {
  document.fonts.add(await new FontFace('Outfit', outfit, { weight: '700' }).load());
  const stage = makeStage(), { envMap } = stage, flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const shadeS = new THREE.Scene(), shade = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { k: { value: new THREE.Vector3() } }, vertexShader: VS,
    fragmentShader: `varying vec2 u; uniform vec3 k; float band(float y, float a, float b, float s){ return smoothstep(a - s, a + s, y) * (1. - smoothstep(b - s, b + s, y)); }
      void main(){ float y = (1. - u.y) * 1920., e = 1. - .45 * smoothstep(.25, .55, abs(u.x - .5)); gl_FragColor = vec4(.004, .03, .13, max(max(k.x * band(y, 250., 490., 120.), k.y * band(y, 250., 610., 120.)), k.z * band(y, 1265., 1385., 60.)) * e); }` });
  shadeS.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), shade));
  const veilS = new THREE.Scene(), veil = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { a: { value: 0 }, t: { value: 0 } }, vertexShader: VS, fragmentShader: `varying vec2 u; uniform float a, t; ${NOISE}\n${wipe}` });
  veilS.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), veil));
  const hud = new THREE.Scene(), hc = hudCamera(); hud.environment = envMap; hud.environmentIntensity = 0.35; hudLights(hud);
  const heads = TL.headlines.map(h => { const o = makeHeadline(h); hud.add(o.group); return o; });
  const put = (o, x, y, z = 0) => { o.position.set(hx(x), hy(y), z); hud.add(o); return o; };
  const label = (s, size, color, x, y) => put(makeText(s, { size, depth: size * 0.28, color }), x, y);
  // world: [scene, camera] for this moment; sh: shade strength behind [headline, headline + number, lower labels]
  function draw(world, t, { sh = [0.3, 0, 0], notes = [], bloom = 0.16, exposure = 1, under = [], iris = null } = {}) {
    heads.forEach(h => h.update(t)); shade.uniforms.k.value.set(...sh);
    const c = TL.wipes.find(x => Math.abs(t - x) < 0.42), va = c ? env(t, c - 0.34, c - 0.05, c + 0.03, c + 0.4) : 0; veil.uniforms.a.value = va; veil.uniforms.t.value = c ? t - c + 0.4 : 0;
    const passes = [world, ...under, [shadeS, flat]]; if (va > 0.001) passes.push([veilS, flat]); passes.push([hud, hc]);
    const old = iris && iris.r < 1600; if (old) { tmp.width = stage.ctx.canvas.width; tmp.height = stage.ctx.canvas.height; stage.draw([iris.world(), ...passes.slice(1)], t, { bloom, exposure }); tmp.getContext('2d').drawImage(stage.ctx.canvas, 0, 0); }
    const w1 = typeof world === 'function' ? world() : world; passes[0] = w1; const ctx = stage.draw(passes, t, { bloom, exposure });
    if (old) lens(ctx, tmp, iris); // the coming scene grows inside a round water lens
    notes.forEach(([s, y, size, a, x = 540]) => note(ctx, s, x, y, size, a)); captions(ctx, t);
  }
  return { stage, envMap, hud, put, label, draw };
}
// where a world point lands on screen, in 1080x1920 pixels
const v = new THREE.Vector3();
export const project = (p, cam) => { v.copy(p).project(cam); return [(v.x + 1) * W / 2, (1 - v.y) * H / 2]; };
