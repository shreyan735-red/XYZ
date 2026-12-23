// Finale set: a slab cut out of the planet, floating in a studio. A leafy tree above, the shark below.
// World: water surface at y = 0, block centred on the origin, front glass faces +z. Everything is a function of t only.
import { THREE, W, H, PI, TAU, clamp, lerp, prog, eio, esin, eout, eback, env, rng } from './core.js';

const HX = 3.1, HZ = 2.45, BASE = -2.42, RAD = 0.18, FLOOR = -1.85;          // half width, half depth, underside, corner radius, mean seabed
const ISLE = [1.80, -1.22], SUN = new THREE.Vector3(0.62, 0.74, 0.36).normalize();
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

// ---------- CPU noise ----------
const h2 = (x, y) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function n2(x, y) { const i = Math.floor(x), j = Math.floor(y); let a = x - i, b = y - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); return lerp(lerp(h2(i, j), h2(i + 1, j), a), lerp(h2(i, j + 1), h2(i + 1, j + 1), a), b); }
function fb2(x, y, o = 4) { let s = 0, a = 0.5; for (let i = 0; i < o; i++) { s += a * n2(x, y); x = x * 2.03 + 11.3; y = y * 2.03 + 5.7; a *= 0.5; } return s; }
const smooth = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
const smax = (a, b, k) => { const h = clamp(0.5 + 0.5 * (a - b) / k); return lerp(b, a, h) + k * h * (1 - h); };

function groundY(x, z) {
  const sand = FLOOR + (fb2(x * 0.8 + 4, z * 0.8 + 2, 3) - 0.44) * 0.5 + 0.1 * smooth(0.4, -2, z);
  const dx = x - ISLE[0], dz = z - ISLE[1], a = Math.atan2(dz, dx);
  const d = Math.hypot(dx, dz) * (1 + 0.42 * (fb2(Math.cos(a) * 1.3 + 7, Math.sin(a) * 1.3 + 3, 3) - 0.44));
  const isle = 0.47 - 0.10 * smooth(0, 0.6, d) - 0.36 * smooth(0.55, 1.08, d) - 0.75 * smooth(0.98, 1.22, d) - 2.2 * smooth(1.06, 1.44, d) + (fb2(x * 3.1, z * 3.1, 3) - 0.44) * 0.34 * smooth(0.85, 1.3, d);
  return smax(sand, isle, 0.22);
}

// ---------- one tileable texture: R, G = fbm, B = caustic web, A = fine grain ----------
function bakeTexture() {
  const N = 256, d = new Uint8Array(N * N * 4), wrap = (i, p) => ((i % p) + p) % p;
  const pn = (x, y, per, s) => { const i = Math.floor(x), j = Math.floor(y); let a = x - i, b = y - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); const i0 = wrap(i, per) + s, i1 = wrap(i + 1, per) + s, j0 = wrap(j, per), j1 = wrap(j + 1, per); return lerp(lerp(h2(i0, j0), h2(i1, j0), a), lerp(h2(i0, j1), h2(i1, j1), a), b); };
  const f = (u, v, s, per, oct) => { let q = 0, a = 0.5, n = 0; for (let o = 0; o < oct; o++) { q += a * pn(u * per, v * per, per, 1000 * (s + o)); n += a; a *= 0.5; per *= 2; } return q / n; };
  const P = 7;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N, o = (y * N + x) * 4;
    const cu = u * P + 0.55 * (f(u, v, 20, 4, 2) - 0.5) * 2, cv = v * P + 0.55 * (f(u, v, 30, 4, 2) - 0.5) * 2, ci = Math.floor(cu), cj = Math.floor(cv); let a = 9, b = 9;
    for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) { const q = wrap(i, P), r = wrap(j, P), D = Math.hypot(i + 0.15 + 0.7 * h2(q + 51, r + 5) - cu, j + 0.15 + 0.7 * h2(q + 87, r + 19) - cv); if (D < a) { b = a; a = D; } else if (D < b) b = D; }
    d[o] = 255 * clamp((f(u, v, 1, 6, 4) - 0.5) * 1.5 + 0.5); d[o + 1] = 255 * clamp((f(u, v, 9, 9, 4) - 0.5) * 1.5 + 0.5); d[o + 2] = 255 * Math.pow(clamp(1 - (b - a) * 1.5), 3.2); d[o + 3] = 255 * f(u, v, 40, 64, 2);
  }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 2; t.needsUpdate = true; return t;
}

// ---------- GLSL shared by every material ----------
const f3 = v => `vec3(${v.toArray().map(q => q.toFixed(4)).join(',')})`;
const COMMON = /* glsl */`
uniform sampler2D dN; uniform float dT, dGrow; uniform vec4 dShark; uniform vec3 dCrown, dCrownR;
const vec3 SUN = ${f3(SUN)}, SUNC = vec3(1.,.84,.60) * 3.1, SKYC = vec3(.30,.55,.72);
const vec3 BMIN = vec3(${(-HX).toFixed(3)},${BASE.toFixed(3)},${(-HZ).toFixed(3)}), BMAX = vec3(${HX.toFixed(3)},.0,${HZ.toFixed(3)});
float wave(vec2 p){ return .024 * sin(p.x * 2.1 + dT * 1.9) + .017 * sin(p.y * 2.9 - dT * 1.6 + p.x * 1.3) + .009 * sin(p.x * 6.1 - p.y * 4.3 + dT * 3.1); }
vec2 waveG(vec2 p){ float a = .024 * 2.1 * cos(p.x * 2.1 + dT * 1.9), b = .017 * cos(p.y * 2.9 - dT * 1.6 + p.x * 1.3), c = .009 * cos(p.x * 6.1 - p.y * 4.3 + dT * 3.1); return vec2(a + 1.3 * b + 6.1 * c, 2.9 * b - 4.3 * c); }
float caustic(vec3 p){ vec2 q = p.xz - SUN.xz / SUN.y * p.y; float a = texture2D(dN, q * .27 + vec2(dT * .017, dT * .011)).b, b = texture2D(dN, q.yx * .33 + vec2(-dT * .015, dT * .019) + .37).b; return min(a, b) * 2.2 + a * b * 1.6; }
// signed closeness of a ray to the crown: 1 inside, 0 clear
float crownHit(vec3 p, vec3 d, float soft){ if (dGrow < .02) return 0.; vec3 q = (p - dCrown) / dCrownR, e = normalize(d / dCrownR); float b = dot(q, e); return b > 0. ? 0. : smoothstep(1. + soft, 1. - soft, length(q - e * b)); }
vec3 water(vec3 col, vec3 wp){
  if (wp.y > .03) return col;
  vec3 rd = wp - cameraPosition; float len = length(rd); rd /= len; vec3 iv = 1. / rd, mn = min((BMIN - cameraPosition) * iv, (BMAX - cameraPosition) * iv);
  float L = max(len - max(max(mn.x, mn.y), max(mn.z, 0.)), 0.), up = exp(wp.y * .85);
  vec3 S = mix(vec3(.003,.040,.080), vec3(.026,.300,.375), up);
  return col * exp(-L * vec3(.25,.085,.075)) + S * (1. - exp(-L * .165));
}
// studio seen in reflections: dark room, warm softbox high right, cool strip on the left
vec3 studio(vec3 r){
  vec3 c = mix(vec3(.010,.045,.065), vec3(.05,.17,.22), smoothstep(-.2, .9, r.y));
  c += vec3(1.,.86,.66) * 1.7 * smoothstep(.62, .92, dot(r, normalize(vec3(.62,.62,.42))));
  c += vec3(.35,.80,1.) * 1.1 * smoothstep(.16, .0, abs(r.x + .72)) * smoothstep(-.6, .2, r.y);
  return c;
}
`;
const VWP = 'varying vec3 vP; varying vec3 vN;';
const shader = (vs, fs, o = {}) => {
  const { uniforms, ...rest } = o;
  return new THREE.ShaderMaterial({ uniforms: { ...U, ...uniforms }, vertexShader: COMMON + VWP + vs, fragmentShader: COMMON + VWP + fs, ...rest });
};
const U = { dN: { value: null }, dT: { value: 0 }, dGrow: { value: 0 }, dShark: { value: new THREE.Vector4(0, -1, 0, 0) }, dCrown: { value: V3(0, 0, 0) }, dCrownR: { value: V3(1, 1, 1) }, uG: { value: new THREE.Vector4(1, 1, 1, 0) } };
const OVER = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor }; // premultiplied

// ---------- block outline: rounded rectangle, counter-clockwise from above ----------
function outline() {
  const p = [], r = RAD, side = (ax, az, bx, bz, n, nx, nz) => { for (let i = 0; i < n; i++) { const k = i / n; p.push([lerp(ax, bx, k), lerp(az, bz, k), nx, nz]); } };
  const arc = (cx, cz, a0) => { for (let i = 0; i < 12; i++) { const a = a0 - i / 12 * PI / 2; p.push([cx + r * Math.cos(a), cz + r * Math.sin(a), Math.cos(a), Math.sin(a)]); } };
  side(-HX + r, HZ, HX - r, HZ, 72, 0, 1); arc(HX - r, HZ - r, PI / 2); side(HX, HZ - r, HX, -HZ + r, 54, 1, 0); arc(HX - r, -HZ + r, 0);
  side(HX - r, -HZ, -HX + r, -HZ, 72, 0, -1); arc(-HX + r, -HZ + r, -PI / 2); side(-HX, -HZ + r, -HX, HZ - r, 54, -1, 0); arc(-HX + r, HZ - r, PI);
  p.push(p[0]); return p;
}
function strip(ring, rows) { // rows: (point) -> [[x,y,z,nx,ny,nz,extra], ...] from top to bottom
  const pos = [], nor = [], ex = [], idx = []; let R = 0;
  for (const q of ring) { const a = rows(q); R = a.length; for (const v of a) { pos.push(v[0], v[1], v[2]); nor.push(v[3], v[4], v[5]); ex.push(v[6]); } }
  for (let i = 0; i < ring.length - 1; i++) for (let j = 0; j < R - 1; j++) { const a = i * R + j, b = a + R; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('ex', new THREE.Float32BufferAttribute(ex, 1)); g.setIndex(idx); return g;
}
function sheet(yOf, NX = 176, NZ = 140) { // grid over the block footprint with its corners rounded off
  const pos = [], ex = [], idx = [];
  for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) {
    let x = lerp(-HX, HX, i / NX), z = lerp(-HZ, HZ, j / NZ); const cx = Math.abs(x) - (HX - RAD), cz = Math.abs(z) - (HZ - RAD);
    if (cx > 0 && cz > 0) { const m = Math.max(cx, cz) / Math.hypot(cx, cz); x = Math.sign(x) * (HX - RAD + cx * m); z = Math.sign(z) * (HZ - RAD + cz * m); }
    const h = groundY(x, z); pos.push(x, yOf ? yOf(x, z) : h, z); ex.push(h);
  }
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + NX + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('ex', new THREE.Float32BufferAttribute(ex, 1)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

const SHARKSHADE = /* glsl */`float sharkShade(vec3 p){ vec2 q = p.xz - dShark.xz + SUN.xz / SUN.y * (dShark.y - p.y) * .55, f = vec2(cos(dShark.w), -sin(dShark.w)); vec2 e = vec2(dot(q, f), dot(q, vec2(-f.y, f.x))) / vec2(.95, .30); return exp(-dot(e, e) * 1.5); }`;

function terrain() {
  const m = shader('attribute float ex; void main(){ vP = position; vN = normal; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }', SHARKSHADE + /* glsl */`
    void main(){
      vec3 n = normalize(vN); vec4 a = texture2D(dN, vP.xz * .31), b = texture2D(dN, vP.xz * 1.7 + a.rg * .1), s = texture2D(dN, vec2(vP.x + vP.z, vP.y * 2.2) * .42);
      float steep = 1. - n.y, h = vP.y, rip = sin((vP.x * .55 + vP.z) * 21. + a.r * 9.);
      vec3 sand = mix(vec3(.66,.44,.22), vec3(.92,.70,.40), b.r) * (.86 + .14 * b.a);
      sand *= .93 + .09 * rip * smoothstep(-1.0, -1.7, h);
      vec3 rock = mix(vec3(.10,.085,.075), vec3(.34,.27,.21), s.r * .7 + b.g * .3); rock = mix(rock, vec3(.13,.22,.10), smoothstep(.45, .7, a.g) * .7 * smoothstep(-1.6, -.3, h));
      vec3 soil = mix(vec3(.16,.085,.04), vec3(.30,.17,.08), b.g), grass = mix(vec3(.045,.15,.025), vec3(.14,.31,.05), b.r);
      vec3 c = mix(sand, rock, smoothstep(.12, .62, steep + (b.g - .5) * .35) * smoothstep(.02, -.25, h + (a.r - .5) * .2));
      c = mix(c, sand * vec3(.80,.72,.62), smoothstep(.09, .0, h) * smoothstep(-.2, -.02, h) * .6);
      float g = smoothstep(.10, .17, h + (b.r - .5) * .10); c = mix(c, soil, smoothstep(.06,.12,h + (b.g-.5)*.08) * (1. - g)); c = mix(c, grass, g);
      n = normalize(n + vec3(a.r - .5, 0., a.g - .5) * .25 + vec3(cos((vP.x * .55 + vP.z) * 21. + a.r * 9.) * .10, 0., cos((vP.x * .55 + vP.z) * 21. + a.r * 9.) * .16) * smoothstep(-1.2, -1.7, h));
      float under = smoothstep(.0, -.06, h), sh = crownHit(vP, SUN, .28); sh *= .74 + .4 * smoothstep(.35, .6, texture2D(dN, vP.xz * .9 + dT * .004).r);
      float dl = max(dot(n, SUN), 0.) * (1. - .82 * clamp(sh, 0., 1.)) * (1. - .80 * under * sharkShade(vP));
      vec3 lit = SUNC * dl * mix(1., .62 + .80 * caustic(vP), under) * mix(vec3(1.), exp(h * vec3(.17,.09,.10)), under) + SKYC * (.55 + .45 * n.y) * .55;
      float contact = exp(-dot(vP.xz - vec2(${ISLE.map(v => v.toFixed(3)).join(',')}), vP.xz - vec2(${ISLE.map(v => v.toFixed(3)).join(',')})) * 34.) * step(0., h) * dGrow;
      gl_FragColor = vec4(water(c * lit * (1. - .6 * contact), vP), 1.);
    }`);
  return new THREE.Mesh(sheet(), m);
}

// cut face of the ground under the water: sand, wet sand, clay, rock
function crust(ring) {
  const B = 0.13, g = strip(ring, ([x, z, nx, nz]) => {
    const h = groundY(x, z), a = []; for (let j = 0; j <= 6; j++) a.push([x, lerp(h, BASE + B, j / 6), z, nx, 0, nz, h]);
    for (let j = 1; j <= 7; j++) { const q = j / 7 * PI / 2, k = B * (1 - Math.cos(q)); a.push([x - nx * k, BASE + B - B * Math.sin(q), z - nz * k, nx * Math.cos(q), -Math.sin(q), nz * Math.cos(q), h]); }
    return a;
  });
  const m = shader('attribute float ex; varying float vH; void main(){ vP = position; vN = normal; vH = ex; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }', /* glsl */`varying float vH;
    void main(){
      vec3 n = normalize(vN), v = normalize(cameraPosition - vP); float s = abs(vN.x) > abs(vN.z) ? vP.z + 5. : vP.x, d = vH - vP.y;
      vec4 a = texture2D(dN, vec2(s * .22, vP.y * .55)), b = texture2D(dN, vec2(s, vP.y) * 1.15), p = texture2D(dN, vec2(s * .75, vP.y * .95) + .3);
      float w = d + (a.r - .5) * .16;
      vec3 c = mix(vec3(.93,.76,.49), vec3(.80,.58,.33), smoothstep(.0, .11, w)); c *= .92 + .16 * b.a;
      c = mix(c, vec3(.56,.33,.17) * (.85 + .3 * b.r), smoothstep(.14, .165, w));
      c = mix(c, vec3(.70,.45,.24) * (.85 + .3 * b.g), smoothstep(.235, .25, w) * (1. - smoothstep(.275, .29, w)));
      vec3 rk = mix(vec3(.17,.10,.085), vec3(.30,.18,.13), smoothstep(.35, .65, b.r)); rk *= .72 + .5 * smoothstep(.75, .1, p.b); c = mix(c, rk, smoothstep(.36, .39, w));
      float f = pow(1. - max(dot(n, v), 0.), 4.), key = max(dot(n, SUN), 0.);
      vec3 col = c * (SUNC * (key * .62 + .10) + SKYC * (.42 + .4 * n.y)) + studio(reflect(-v, n)) * (.045 + .5 * f);
      col += vec3(1.,.82,.52) * smoothstep(.022, .006, d) * .5;                         // bright lip where the sand meets the glass
      col += vec3(.12,.55,.62) * smoothstep(-.2, -1., n.y) * .30;                       // teal bounce on the lower bevel
      gl_FragColor = vec4(col, 1.);
    }`, { side: THREE.DoubleSide });
  return new THREE.Mesh(g, m);
}

// far inside walls of the water: pure depth colour with faint shafts
function backWalls(ring) {
  const g = strip(ring, ([x, z, nx, nz]) => { const h = groundY(x, z); return [[x, 0.0, z, -nx, 0, -nz, 1], [x, Math.min(h, 0), z, -nx, 0, -nz, 0]]; });
  return new THREE.Mesh(g, shader('attribute float ex; void main(){ vP = position; vN = normal; if (ex > .5) vP.y = wave(vP.xz); gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }', /* glsl */`
    void main(){ float s = vP.x + vP.z * .9 - vP.y * .75, r = texture2D(dN, vec2(s * .16 + dT * .006, dT * .009)).r; vec3 c = mix(vec3(.004,.060,.105), vec3(.05,.42,.48), exp(vP.y * 1.05)); c *= .8 + .75 * smoothstep(.42, .75, r) * exp(vP.y * .8); gl_FragColor = vec4(water(c, vec3(vP.x, min(vP.y, 0.), vP.z)), 1.); }`, { side: THREE.BackSide }));
}

// slanted light shafts on a few sheets inside the volume
function shafts() {
  const g = new THREE.Group();
  [0.42, 1.55].forEach((z, i) => {
    const geo = new THREE.PlaneGeometry(HX * 2 - 0.06, 2.3); geo.translate(0, -1.15, z);
    const m = new THREE.Mesh(geo, shader('void main(){ vP = position; vN = normal; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }', /* glsl */`uniform float k;
      void main(){ float s = vP.x - vP.y * .84 + k * 1.7; float r = texture2D(dN, vec2(s * .20 + dT * .011, k * .31 + dT * .012)).r * .65 + texture2D(dN, vec2(s * .55 - dT * .014, k * .57)).g * .35;
        float e = smoothstep(.0, .5, ${HX.toFixed(2)} - abs(vP.x)) * smoothstep(0., .12, -vP.y); r = smoothstep(.50, .80, r) * exp(vP.y * .95) * e; gl_FragColor = vec4(vec3(.42,.95,.92) * r * .20, 0.); }`, { ...OVER, uniforms: { k: { value: i } }, side: THREE.DoubleSide }));
    m.renderOrder = 1; g.add(m);
  });
  return g;
}

function surface() {
  const m = shader('attribute float ex; varying float vH; void main(){ vP = position; vP.y = wave(vP.xz); vH = ex; vN = vec3(0.,1.,0.); gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }', /* glsl */`varying float vH;
    void main(){
      if (vH > vP.y + .03) discard;
      vec3 v = normalize(cameraPosition - vP); vec4 a = texture2D(dN, vP.xz * .55 + vec2(dT * .020, -dT * .013)), b = texture2D(dN, vP.zx * .83 + vec2(-dT * .017, dT * .022));
      vec2 g = waveG(vP.xz) * 1.25 + (vec2(a.r, a.g) + vec2(b.g, b.r) - 1.) * .20; vec3 n = normalize(vec3(-g.x, 1., -g.y));
      if (cameraPosition.y < vP.y) {                                                     // from below: silver skin with a bright window straight up
        float up = smoothstep(.45, .85, dot(-v, normalize(vec3(-g.x, 1., -g.y) ))); vec3 c = mix(vec3(.02,.24,.30), vec3(.75,1.15,1.05), up) + vec3(.5,.9,.85) * smoothstep(.55, .8, a.r * .5 + b.g * .5);
        gl_FragColor = vec4(water(c, vec3(vP.x, min(vP.y, 0.), vP.z)), 1.); return; }
      float nv = max(dot(n, v), 0.), F = .025 + .975 * pow(1. - nv, 5.); vec3 r = reflect(-v, n); r.y = abs(r.y);
      vec3 sky = mix(vec3(.10,.42,.50), vec3(.025,.15,.24), smoothstep(.0, .75, r.y)) + studio(r) * .55;
      float tr = crownHit(vP, r, .22); sky = mix(sky, mix(vec3(.02,.085,.02), vec3(.20,.36,.05), smoothstep(.35, .7, a.g)), tr * .92 * dGrow);
      float sh = crownHit(vP, SUN, .25) * .6, dep = clamp(vP.y - vH, 0., 2.);
      vec3 body = mix(vec3(.13,.66,.62), vec3(.012,.23,.32), smoothstep(.0, .95, dep)) * (1. - sh);
      float al = mix(.24, .48, smoothstep(0., 1., dep)), k = clamp(F * 1.35 + .05, 0., 1.); vec3 c = body * al * (1. - k) + sky * k; al = al * (1. - k) + k;
      float gl = pow(max(dot(normalize(vec3(r.x, r.y, r.z)), SUN), 0.), 90.); c += vec3(1.,.90,.70) * gl * 3.2 * (1. - sh);
      float web = caustic(vP * vec3(1.6,1.,1.6)); c += vec3(.35,.95,.88) * web * .16 * (1. - sh);
      float fo = dep + .035 * sin(dT * 1.5 + vP.x * 3.) , fm = smoothstep(.10, .03, fo + (a.r - .5) * .10) + .5 * smoothstep(.035, .0, abs(fo - .17 + (b.g - .5) * .12)); fm = clamp(fm, 0., 1.) * (1. - sh * .8); c = mix(c, vec3(1.02,1.10,1.02), fm * .82); al = mix(al, 1., fm * .82);
      vec2 q = abs(vP.xz) - vec2(${(HX - RAD).toFixed(3)}, ${(HZ - RAD).toFixed(3)}); float sd = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - ${RAD.toFixed(3)};
      float rim = smoothstep(-.038, -.012, sd); c = mix(c, vec3(.72,1.35,1.28), rim * .85); al = mix(al, 1., rim * .85); // light caught in the edge of the slab
      gl_FragColor = vec4(c, al);
    }`, { ...OVER, side: THREE.DoubleSide });
  const s = new THREE.Mesh(sheet(() => 0, 112, 88), m); s.renderOrder = 2; return s;
}

function glass(ring) {
  const g = strip(ring, ([x, z, nx, nz]) => { const h = groundY(x, z); return [[x, 0, z, nx, 0, nz, 1], [x, Math.min(h, 0), z, nx, 0, nz, 0]]; });
  const m = shader('attribute float ex; varying float vTop; void main(){ vP = position; vN = normal; vTop = wave(vP.xz); if (ex > .5) vP.y = vTop; vP += vN * .004; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }', /* glsl */`varying float vTop;
    void main(){
      vec3 n = normalize(vN), v = normalize(cameraPosition - vP), r = reflect(-v, n); float nv = max(dot(n, v), 0.), F = .03 + .97 * pow(1. - nv, 5.), d = vTop - vP.y;
      float side = step(abs(n.z), abs(n.x)), s = mix(vP.x, vP.z * 1.3 + 1., side) + dot(cameraPosition.xz, vec2(.030, -.012)) - mix(2.75, .3, side), corner = 1. - smoothstep(.0, .06, min(abs(n.x), abs(n.z)));
      vec2 rp = texture2D(dN, vec2(s * .35, vP.y * .35) + dT * .012).rg - .5;
      float q = s + vP.y * .42 + rp.x * .05, st = smoothstep(-1.62, -1.56, q) * smoothstep(-.98, -1.04, q) + .7 * smoothstep(-.88, -.84, q) * smoothstep(-.70, -.74, q); // softbox streaks
      vec3 c = vec3(.75,.97,1.) * st * corner * mix(.075, .05, side) * smoothstep(1.9, .2, d);
      c += studio(r) * (F * .8 + (1. - corner) * .10);
      c += vec3(.55,1.05,1.) * (1. - corner) * .055;                                       // rounded vertical edges glow
      c += vec3(.10,.55,.55) * exp(-d * 5.) * .55 + vec3(.40,1.,.92) * exp(-d * 26.) * .35;
      float lip = smoothstep(.034, .020, d); c += vec3(.95,1.45,1.35) * lip; c -= vec3(.05,.16,.17) * smoothstep(.034,.046,d) * smoothstep(.085,.05,d);
      float near = smoothstep(.3, 1.6, distance(cameraPosition, vP)); gl_FragColor = vec4(max(c, 0.) * near, lip * .6 * near);
    }`, { ...OVER, side: THREE.FrontSide });
  const w = new THREE.Mesh(g, m); w.renderOrder = 4; return w;
}

// ---------- tree ----------
const TREE_Y = groundY(...ISLE) - 0.03;
const CROWN = V3(-0.10, 1.74, 0.04), CROWN_R = V3(1.42, 0.95, 1.22);        // relative to the root
function tubes(list, seg = 12) { // list: [curve, r0, r1, flare]
  const pos = [], nor = [], idx = []; let o = 0;
  for (const [curve, r0, r1, flare = 0, n = 14] of list) {
    const fr = curve.computeFrenetFrames(n, false);
    for (let i = 0; i <= n; i++) { const k = i / n, p = curve.getPointAt(k), r = lerp(r0, r1, Math.pow(k, 0.8)) * (1 + flare * Math.exp(-k * 9)); for (let j = 0; j <= seg; j++) { const a = j / seg * TAU, c = Math.cos(a), s = Math.sin(a), w = 1 + (flare ? 0.22 * Math.exp(-k * 7) * Math.sin(a * 5 + 1) : 0), N = fr.normals[i].clone().multiplyScalar(c).addScaledVector(fr.binormals[i], s); pos.push(p.x + N.x * r * w, p.y + N.y * r * w, p.z + N.z * r * w); nor.push(N.x, N.y, N.z); } }
    for (let i = 0; i < n; i++) for (let j = 0; j < seg; j++) { const a = o + i * (seg + 1) + j, b = a + seg + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    o += (n + 1) * (seg + 1);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); return g;
}
const BEND = /* glsl */`uniform vec4 uG; // width scale, height scale, crown progress, extra lean
vec3 grown(vec3 p){ p *= vec3(uG.x, uG.y, uG.x); float s = p.y * p.y; p.x += s * (.010 * sin(dT * 1.25) + .004 * sin(dT * 2.9 + 1.) + uG.w); p.z += s * .007 * sin(dT * 1.05 + 2.); return p + vec3(${ISLE[0].toFixed(3)}, ${TREE_Y.toFixed(3)}, ${ISLE[1].toFixed(3)}); }
float eback(float k){ k = clamp(k, 0., 1.) - 1.; return 1. + 2.5 * k * k * k + 1.5 * k * k; }
`;
function tree() {
  const g = new THREE.Group(), r = rng(4242), clumps = [];
  // clumps: an even golden-angle shell plus a few inside and on top, each a ball of leaves
  const n = 30; for (let i = 0; i < n; i++) { const y = 1 - 2 * (i + 0.5) / n, a = i * 2.39996 + 0.5, q = Math.sqrt(1 - y * y), s = 0.66 + 0.24 * r(); if (y < -0.62) continue; clumps.push({ c: V3(q * Math.cos(a), y * (y < 0 ? 0.72 : 1), q * Math.sin(a)).multiplyScalar(s).multiply(CROWN_R).add(CROWN), r: 0.27 + 0.24 * r() * r() + 0.06 * Math.max(0, y) }); }
  for (let i = 0; i < 5; i++) clumps.push({ c: V3((r() - 0.5) * 0.8, (r() - 0.3) * 0.6, (r() - 0.5) * 0.8).add(CROWN), r: 0.40 });
  // wood
  const top = V3(-0.03, 1.02, 0.02), trunk = new THREE.CatmullRomCurve3([V3(0, -0.06, 0), V3(0.035, 0.22, 0.01), V3(-0.045, 0.62, 0.02), top, V3(0.05, 1.7, 0)]), list = [[trunk, 0.115, 0.035, 0.95, 26]];
  for (const k of clumps) { const at = clamp(0.42 + 0.36 * (k.c.y - 1.2) / 1.2 + 0.05 * r(), 0.36, 0.86), p = trunk.getPointAt(at), d = k.c.clone().sub(p), m = p.clone().addScaledVector(d, 0.5); m.y -= 0.10 * Math.hypot(d.x, d.z); m.x += (r() - 0.5) * 0.1; m.z += (r() - 0.5) * 0.1; list.push([new THREE.QuadraticBezierCurve3(p, m, k.c), 0.040 - 0.014 * at, 0.008, 0, 9]); }
  const wood = new THREE.Mesh(tubes(list, 10), shader(BEND + 'varying float vY; varying vec3 vO; void main(){ vP = grown(position); vN = normal; vY = position.y; vO = position; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }', /* glsl */`varying float vY; varying vec3 vO;
    void main(){ vec3 n = normalize(vN); vec4 b = texture2D(dN, vec2(atan(vO.z, vO.x) * .5, vO.y * .32)), e = texture2D(dN, vO.xy * vec2(2.6,.7)); vec3 c = mix(vec3(.13,.065,.035), vec3(.42,.25,.14), b.r * .6 + e.g * .4); c = mix(c, vec3(.13,.20,.05), smoothstep(.22, .0, vY + (b.g - .5) * .2) * .55);
      float shade = mix(1., .28, smoothstep(.75, 1.25, vY)); vec3 v = normalize(cameraPosition - vP);
      vec3 l = SUNC * max(dot(n, SUN) * .85 + .15, 0.) * shade + SKYC * (.35 + .25 * n.y) * mix(1., .5, 1. - shade) + vec3(.10,.17,.03) * max(-n.y + .3, 0.) + vec3(.35,.75,.95) * .8 * pow(1. - max(dot(n, v), 0.), 3.) * max(-n.x, 0.) * shade; gl_FragColor = vec4(c * l, 1.); }`)); g.add(wood);
  // leaves
  const N = 13500, A = { aC: new Float32Array(N * 4), aO: new Float32Array(N * 4), aX: new Float32Array(N * 4), aN: new Float32Array(N * 4), aL: new Float32Array(N * 2) };
  const chord = (p, d, s) => { let sum = 0; for (const k of clumps) { const q = p.clone().sub(k.c), R = k.r * s, b = q.dot(d), h = b * b - q.lengthSq() + R * R; if (h <= 0) continue; const w = Math.sqrt(h), a = Math.max(-b - w, 0), e = -b + w; if (e > a) sum += e - a; } return sum; };
  const area = clumps.reduce((s, k) => s + k.r * k.r, 0), UP = V3(0, 1, 0), dir = V3(), p = V3(), nn = V3(), ax = V3(); let i = 0;
  clumps.forEach((k, ci) => { const m = ci === clumps.length - 1 ? N - i : Math.round(N * k.r * k.r / area), birth = clamp(0.10 * k.c.distanceTo(top) / 1.5 + 0.10 * r(), 0, 0.3);
    for (let j = 0; j < m && i < N; j++, i++) {
      const z = 1 - 2 * r(), a = r() * TAU, q = Math.sqrt(1 - z * z); dir.set(q * Math.cos(a), z, q * Math.sin(a)); const rad = k.r * (0.55 + 0.52 * Math.pow(r(), 0.45)) * (0.9 + 0.35 * fb2(dir.x * 2.2 + ci * 7, dir.y * 2.2 + dir.z * 1.7, 2));
      p.copy(dir).multiplyScalar(rad); p.y *= 0.86; A.aC.set([k.c.x, k.c.y, k.c.z, birth], i * 4); A.aO.set([p.x, p.y, p.z, (0.060 + 0.042 * r()) * (rad > k.r * 0.98 ? 0.85 : 1)], i * 4);
      ax.set(r() - 0.5, r() - 0.75, r() - 0.5).normalize().addScaledVector(dir, 0.55); ax.addScaledVector(dir, -ax.dot(dir) * (0.35 + 0.5 * r())).normalize(); A.aX.set([ax.x, ax.y, ax.z, r()], i * 4); // leaf axis: droops along the surface
      p.add(k.c); nn.copy(p).sub(CROWN).divide(CROWN_R).normalize().multiplyScalar(0.45).add(dir).normalize(); A.aN.set([nn.x, nn.y, nn.z, clamp(0.5 + 0.35 * (ci * 0.618 % 1 - 0.5) + 0.7 * (r() - 0.5))], i * 4);
      A.aL.set([Math.exp(-2.9 * chord(p, SUN, 0.92)), Math.exp(-1.25 * chord(p, UP, 0.92))], i * 2);
    } });
  const lg = new THREE.InstancedBufferGeometry(); // pointed oval folded along its midrib
  lg.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0.38, 0, 0, 1, 0, -0.33, 0.42, 0.10, 0.33, 0.42, 0.10, -0.2, 0.74, 0.07, 0.2, 0.74, 0.07], 3)); lg.setIndex([0, 1, 3, 1, 5, 3, 1, 2, 5, 0, 4, 1, 1, 4, 6, 1, 6, 2]);
  for (const k in A) lg.setAttribute(k, new THREE.InstancedBufferAttribute(A[k], k === 'aL' ? 2 : 4)); lg.instanceCount = N;
  const leaves = new THREE.Mesh(lg, shader(BEND + /* glsl */`attribute vec4 aC, aO, aX, aN; attribute vec2 aL; varying vec3 vC;
    void main(){
      float s = eback((uG.z - aC.w) / .68), ph = aX.w * 6.283; vec3 X = aX.xyz, O = normalize(aO.xyz + 1e-4), T = normalize(cross(X, O)); vec3 M = cross(T, X);
      float fl = .16 * sin(dT * (3.2 + 2. * aX.w) + ph) + .07 * sin(dT * 1.3 + aC.x * 3.); vec3 Xf = normalize(X + M * fl), Mf = cross(T, Xf);
      vec3 lp = (T * position.x + Xf * (position.y - .15) + Mf * position.z) * aO.w * 1.35 * max(s, 0.);
      vec3 c = grown(aC.xyz); c += vec3(.012, .008, .010) * sin(dT * vec3(1.7,2.1,1.4) + aC.zxy * 5.);
      vP = c + aO.xyz * s + lp; vN = aN.xyz; vec3 v = normalize(cameraPosition - vP);
      float d = dot(aN.xyz, SUN), sun = aL.x * clamp(d * .72 + .34, 0., 1.), ao = aL.y; vec3 H = normalize(SUN + v); float sp = pow(abs(dot(Mf, H)), 26.) * aL.x;
      vec3 al = mix(vec3(.018,.110,.024), vec3(.150,.330,.032), aN.w); al = mix(al, vec3(.36,.48,.05), smoothstep(.80, 1., aN.w) * .6); al *= .86 + .28 * position.y;
      vC = al * (SUNC * sun * 1.12 + SKYC * (.14 + .60 * ao * (.55 + .45 * aN.y))) + vec3(.30,.46,.03) * pow(max(dot(-v, SUN) * .5 + .5, 0.), 2.) * sun * .5 + vec3(1.,.95,.75) * sp * .30;
      vC += vec3(.22,.62,.66) * .34 * pow(1. - abs(dot(aN.xyz, v)), 2.5) * smoothstep(.1, -.8, dot(aN.xyz, SUN) ) * (.3 + .7 * ao);
      if (s <= 0.) { vP = vec3(0., -2.3, 0.); }
      gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.);
    }`, 'varying vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.); }', { side: THREE.DoubleSide })); leaves.frustumCulled = wood.frustumCulled = false; g.add(leaves);
  return g;
}

// ---------- grass, stones, weed, coral ----------
function grass() {
  const r = rng(99), N = 5200, a = new Float32Array(N * 4), b = new Float32Array(N * 4); let i = 0, guard = 0;
  while (i < N && guard++ < 60000) { const q = Math.sqrt(r()) * 1.35, t = r() * TAU, x = ISLE[0] + q * Math.cos(t), z = ISLE[1] + q * Math.sin(t); if (Math.abs(x) > HX - 0.03 || Math.abs(z) > HZ - 0.03) continue; const h = groundY(x, z), edge = smooth(0.10, 0.24, h + 0.1 * (fb2(x * 4, z * 4, 2) - 0.45)); if (r() > edge || Math.hypot(x - ISLE[0], z - ISLE[1]) < 0.1) continue; a.set([x, h - 0.01, z, (0.055 + 0.085 * r() * r()) * (0.55 + 0.45 * edge) * (0.7 + 0.8 * fb2(x * 2.5 + 9, z * 2.5, 2))], i * 4); b.set([r() * TAU, r(), r(), r()], i * 4); i++; }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, -0.28, 0.55, 0, 0.28, 0.55, 0, 0, 1, 0], 3)); g.setIndex([0, 1, 2, 2, 1, 3, 2, 3, 4]); g.setAttribute('aA', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('aB', new THREE.InstancedBufferAttribute(b, 4)); g.instanceCount = i;
  const m = new THREE.Mesh(g, shader(/* glsl */`attribute vec4 aA, aB; varying vec3 vC; void main(){
      float y = position.y, h = aA.w, bend = (.35 + .5 * aB.y) * y * y; vec2 f = vec2(cos(aB.x), sin(aB.x)); vec3 rt = normalize(vec3(viewMatrix[0][0], 0., viewMatrix[2][0]) + .5 * vec3(f.x, 0., f.y));
      vP = aA.xyz + rt * position.x * .017 + vec3(0., y * h, 0.) + vec3(f.x, 0., f.y) * bend * h; vP.x += y * y * h * .25 * sin(dT * 2.1 + aA.x * 4. + aA.z * 3.); vN = vec3(0.,1.,0.);
      float sh = crownHit(aA.xyz, SUN, .28); sh *= .74 + .4 * smoothstep(.35, .6, texture2DLodEXT(dN, aA.xz * .9 + dT * .004, 0.).r);
      vec3 al = mix(vec3(.02,.085,.012), mix(vec3(.13,.34,.035), vec3(.33,.47,.06), aB.z), y); vC = al * (SUNC * .72 * (1. - .84 * clamp(sh, 0., 1.)) + SKYC * .55);
      gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }`.replace('texture2DLodEXT', 'textureLod'), 'varying vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.); }', { side: THREE.DoubleSide })); m.frustumCulled = false; return m;
}
const LITV = 'attribute vec3 color; varying vec3 vC; void main(){ vP = position; vN = normal; vC = color; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }';
const LITF = /* glsl */`varying vec3 vC; void main(){ vec3 n = normalize(vN), v = normalize(cameraPosition - vP); vec4 b = texture2D(dN, (vP.xz + vP.yy) * 1.3); float u = smoothstep(.03, -.05, vP.y), sh = crownHit(vP, SUN, .28) * (1. - u * .5);
  vec3 l = SUNC * max(dot(n, SUN) * .85 + .15, 0.) * (1. - .7 * sh) * mix(1., .5 + 1.0 * caustic(vP) * max(n.y, 0.), u) + SKYC * (.40 + .35 * n.y); vec3 c = vC * (.7 + .6 * b.r) * l + studio(reflect(-v, n)) * .05 + vC * vec3(.5,.8,.9) * pow(1. - max(dot(n, v), 0.), 3.); gl_FragColor = vec4(water(c, vP), 1.); }`;
function merge(parts) { const pos = [], nor = [], col = [], idx = []; let o = 0; for (const [g, c] of parts) { pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); const n = g.attributes.position.count; for (let i = 0; i < n; i++) col.push(...c); if (g.index) for (const i of g.index.array) idx.push(i + o); else for (let i = 0; i < n; i++) idx.push(i + o); o += n; } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); return g; }
function decor() {
  const r = rng(31), parts = [];
  const stone = (x, z, s, c) => { const g = new THREE.SphereGeometry(1, 18, 12), p = g.attributes.position, k = r() * 40; for (let i = 0; i < p.count; i++) { const v = V3().fromBufferAttribute(p, i), q = 1 + 0.55 * (fb2(v.x * 1.3 + k, v.y * 1.3 + v.z * 1.1 + 5, 3) - 0.45); p.setXYZ(i, v.x * q, v.y * q * 0.68, v.z * q); } g.computeVertexNormals(); g.rotateY(r() * TAU); g.scale(s, s, s); g.translate(x, groundY(x, z) + s * 0.2, z); parts.push([g, c]); };
  const G = [0.27, 0.23, 0.20], G2 = [0.36, 0.30, 0.25];
  [[0.62, -0.42, 0.10, G2], [0.5, -0.2, 0.055, G], [2.5, -0.1, 0.13, G], [2.0, 0.18, 0.07, G2], [1.05, -0.8, 0.05, G2], [-2.5, -1.85, 0.30, G], [-1.95, -2.0, 0.17, G2], [-2.7, 1.85, 0.13, G2], [-2.42, 2.05, 0.07, G], [2.62, 1.85, 0.22, G], [2.25, 2.05, 0.1, G2], [0.35, 2.12, 0.06, G2], [-0.95, 1.7, 0.045, G]].forEach(a => stone(...a));
  const coral = (x, z, s, c) => { const y = groundY(x, z) - 0.02, l = []; const grow = (p, d, len, rad, lv) => { const e = p.clone().addScaledVector(d, len); l.push([new THREE.QuadraticBezierCurve3(p, p.clone().lerp(e, 0.5).add(V3((r() - 0.5) * len * 0.3, len * 0.08, (r() - 0.5) * len * 0.3)), e), rad, rad * 0.72, 0, 5]); if (lv) for (let i = 0; i < (lv > 1 ? 3 : 2); i++) grow(e, d.clone().add(V3((r() - 0.5) * 1.5, 0.35, (r() - 0.5) * 1.5)).normalize(), len * 0.72, rad * 0.72, lv - 1); }; for (let i = 0; i < 4; i++) grow(V3(x, y, z), V3((r() - 0.5) * 1.3, 1, (r() - 0.5) * 1.3).normalize(), s, s * 0.17, 2); parts.push([tubes(l, 7), c]); };
  coral(-2.42, 1.42, 0.14, [0.95, 0.20, 0.13]); coral(2.5, 1.45, 0.16, [0.95, 0.22, 0.14]); coral(-1.7, -1.75, 0.16, [0.95, 0.42, 0.10]); coral(1.98, 1.9, 0.09, [0.75, 0.14, 0.34]); coral(-2.65, 0.95, 0.09, [0.95, 0.5, 0.14]);
  const g = new THREE.Group(); g.add(new THREE.Mesh(merge(parts), shader(LITV, LITF)));
  // weed ribbons
  const N = 90, a = new Float32Array(N * 4), b = new Float32Array(N * 4), beds = [[-2.2, -1.75, 0.42], [0.1, -1.95, 0.35], [2.7, 1.15, 0.24], [-2.8, 0.45, 0.2], [2.85, 2.05, 0.16]];
  for (let i = 0; i < N; i++) { const [x0, z0, s] = beds[i % beds.length], x = clamp(x0 + (r() + r() - 1) * s, -HX + 0.08, HX - 0.08), z = clamp(z0 + (r() + r() - 1) * s, -HZ + 0.08, HZ - 0.08); a.set([x, groundY(x, z) - 0.02, z, (0.35 + 0.65 * r()) * (s > 0.3 ? 1 : 0.62)], i * 4); b.set([r() * TAU, r(), 0.022 + 0.016 * r(), r()], i * 4); }
  const rg = new THREE.InstancedBufferGeometry(), pp = [], ii = [], S = 9; for (let j = 0; j <= S; j++) { pp.push(-1, j / S, 0, 1, j / S, 0); if (j < S) ii.push(j * 2, j * 2 + 1, j * 2 + 2, j * 2 + 2, j * 2 + 1, j * 2 + 3); } rg.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3)); rg.setIndex(ii); rg.setAttribute('aA', new THREE.InstancedBufferAttribute(a, 4)); rg.setAttribute('aB', new THREE.InstancedBufferAttribute(b, 4)); rg.instanceCount = N;
  const w = new THREE.Mesh(rg, shader(/* glsl */`attribute vec4 aA, aB; varying vec3 vC; void main(){ float y = position.y, k = y * aA.w; vec2 f = vec2(cos(aB.x), sin(aB.x)); float ww = aB.z * (1. - pow(y, 3.)) * (.65 + .35 * sin(y * 20. + aB.x)); vP = aA.xyz + vec3(f.x * position.x * ww, k, f.y * position.x * ww); vP.x += k * (.16 * sin(dT * 1.3 + aB.x * .4 - y * 3.4) + .12 * (aB.y - .5)); vP.z += k * .10 * sin(dT * 1.1 + aB.y * 3. - y * 3.); vN = vec3(-f.y, .3, f.x); vC = mix(vec3(.03,.12,.03), mix(vec3(.16,.40,.06), vec3(.42,.46,.08), aB.w), y) * (SUNC * .5 + SKYC * .6); gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }`, 'varying vec3 vC; void main(){ gl_FragColor = vec4(water(vC * (.75 + .6 * caustic(vP)), vP), 1.); }', { side: THREE.DoubleSide })); w.frustumCulled = false; g.add(w); return g;
}

// ---------- studio ----------
function backdrop() {
  const g = new THREE.Group(), q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), shader('varying vec2 u; void main(){ u = position.xy; gl_Position = vec4(position.xy, 1., 1.); }', /* glsl */`varying vec2 u;
    void main(){ vec2 p = u * vec2(.5625, 1.); vec3 c = mix(vec3(.0045,.0165,.040), vec3(.0060,.036,.056), smoothstep(-1., .2, p.y)); c = mix(c, vec3(.0050,.018,.044), smoothstep(.25, 1., p.y));
      float g1 = exp(-dot((p - vec2(.05,.06)) * vec2(1.35,1.75), (p - vec2(.05,.06)) * vec2(1.35,1.75)) * 2.6); c += vec3(.012,.115,.135) * g1; c += vec3(.10,.075,.035) * .35 * exp(-dot((p - vec2(.42,.20)) * 2.1, (p - vec2(.42,.20)) * 2.1) * 2.); gl_FragColor = vec4(c, 1.); }`, { depthTest: false, depthWrite: false }));
  q.renderOrder = -10; q.frustumCulled = false; g.add(q);
  const fg = new THREE.PlaneGeometry(13, 11); fg.rotateX(-PI / 2); fg.translate(0, BASE - 0.62, 0); // pool of light with the block's shadow in it
  const f = new THREE.Mesh(fg, shader('void main(){ vP = position; vN = normal; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }', /* glsl */`
    void main(){ vec2 p = vP.xz; vec2 q = abs(p + vec2(.35,.2)) - vec2(2.45,1.75); float sd = length(max(q, 0.)) + min(max(q.x, q.y), 0.); float sh = smoothstep(.95, -.75, sd), fall = exp(-dot(p * vec2(.24,.30), p * vec2(.24,.30)) * 1.9) * smoothstep(5.4, 3., length(p * vec2(.85,1.)));
      float web = texture2D(dN, p * .16 + dT * .012).b * texture2D(dN, p.yx * .19 - dT * .010).b; vec3 c = (vec3(.018,.115,.135) + vec3(.10,.50,.48) * web * .30) * fall; gl_FragColor = vec4(c * (1. - .93 * sh), .85 * sh * fall); }`, OVER)); f.renderOrder = -5; g.add(f); return g;
}

// ---------- the shark's lap ----------
// lap position: 0 = passing the front glass heading left (toward the camera), +-0.5 = far side heading right
const LAP = [[22.6, -0.86], [23.7, -0.60], [24.8, -0.40], [25.75, -0.19], [26.55, -0.03], [27.25, 0.115], [28.2, 0.365], [29.2, 0.655], [30.0, 0.86], [31, 1.08]];
const lap = (() => { // monotone cubic through the keys: speed never jumps
  const n = LAP.length, d = [], m = []; for (let i = 0; i < n - 1; i++) d.push((LAP[i + 1][1] - LAP[i][1]) / (LAP[i + 1][0] - LAP[i][0])); m[0] = d[0]; m[n - 1] = d[n - 2]; for (let i = 1; i < n - 1; i++) m[i] = 2 * d[i] * d[i - 1] / (d[i] + d[i - 1]);
  return t => { let i = 0; while (i < n - 2 && t > LAP[i + 1][0]) i++; const h = LAP[i + 1][0] - LAP[i][0], k = (t - LAP[i][0]) / h, k2 = k * k, k3 = k2 * k; return (2 * k3 - 3 * k2 + 1) * LAP[i][1] + (k3 - 2 * k2 + k) * h * m[i] + (-2 * k3 + 3 * k2) * LAP[i + 1][1] + (k3 - k2) * h * m[i + 1]; };
})();
const proud = t => esin(prog(t, 25.7, 26.5)) * (1 - esin(prog(t, 26.95, 27.9)));
function sharkPos(t) {
  const a = lap(t) * TAU, k = proud(t), s = Math.sin(a), c = Math.cos(a), x = -1.03 - 1.12 * s - 0.118 * s * c + 0.077 * c, z = 0.51 + 0.832 * c - 0.164 * s + 0.11 * s * c; // fitted: fins clear glass, island and sand by > 0.1
  return V3(x + 0.12 * k, -1.08 + 0.07 * c + 0.05 * Math.sin(a * 2 + 0.6) + 0.04 * Math.sin(t * 1.1) - 0.065 * k, z + 0.022 * k);
}

// ---------- fog the guest shark with the block's water, only while it is drawn in this scene ----------
function submerge(root, scene, camera, seen) {
  root.traverse(o => {
    if (!o.isMesh || seen.has(o)) return; seen.add(o);
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (m.userData.dioOn) continue;
      const on = m.userData.dioOn = { value: 0 }, prev = m.onBeforeCompile, key = m.customProgramCacheKey.call(m);
      m.onBeforeCompile = (s, r) => {
        prev.call(m, s, r); Object.assign(s.uniforms, { dN: U.dN, dT: U.dT, dGrow: U.dGrow, dShark: U.dShark, dCrown: U.dCrown, dCrownR: U.dCrownR, dioIPV: SUB.ipv, dioPx: SUB.px, dioOn: on });
        s.fragmentShader = s.fragmentShader.replace(/void\s+main\s*\(\s*(void)?\s*\)/, 'void dioMain()') + '\n' + COMMON + /* glsl */`uniform mat4 dioIPV; uniform vec2 dioPx; uniform float dioOn;
          void main(){ dioMain(); if (dioOn > .5) { vec4 q = dioIPV * vec4(gl_FragCoord.xy / dioPx * 2. - 1., gl_FragCoord.z * 2. - 1., 1.); vec3 p = q.xyz / q.w;
            gl_FragColor.rgb = water(gl_FragColor.rgb, p); } }`;
      };
      m.customProgramCacheKey = () => key + '|diorama'; m.needsUpdate = true;
    }
    const before = o.onBeforeRender, after = o.onAfterRender;
    o.onBeforeRender = function (r, sc, cam, ...x) { before.call(this, r, sc, cam, ...x); const v = sc === scene ? 1 : 0; for (const m of mats) { m.userData.dioOn.value = v; m.uniformsNeedUpdate = true; } if (v) { const g = r.getRenderTarget(); if (g) SUB.px.value.set(g.width, g.height); else r.getDrawingBufferSize(SUB.px.value); } };
    o.onAfterRender = function (...x) { after.call(this, ...x); for (const m of mats) m.userData.dioOn.value = 0; };
  });
}
const SUB = { ipv: { value: new THREE.Matrix4() }, px: { value: new THREE.Vector2(W, H) } };

export function makeDiorama({ envMap, shark }) {
  U.dN.value = U.dN.value || bakeTexture();
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(28, W / H, 0.05, 90), ring = outline(), seen = new WeakSet();
  scene.environment = envMap; scene.environmentIntensity = 0.45;
  const key = new THREE.DirectionalLight('#ffe2b4', 2.7), rim = new THREE.DirectionalLight('#7fd8ff', 1.5), hemi = new THREE.HemisphereLight('#a8ecf2', '#c79a62', 0.75); key.position.copy(SUN).multiplyScalar(10); rim.position.set(-6, 3, -5); scene.add(key, rim, hemi);
  scene.add(backdrop(), crust(ring), backWalls(ring), terrain(), decor(), grass(), tree(), shafts(), surface(), glass(ring));
  const mount = new THREE.Group(); scene.add(mount);

  // small fish keeping to the far side of the lap from the shark
  const FN = 13, fr = rng(8), fishes = Array.from({ length: FN }, () => [fr() - 0.5, fr() - 0.5, fr() - 0.5, fr()]);
  const fb = new THREE.SphereGeometry(1, 14, 10); fb.scale(0.075, 0.034, 0.016); const tail = new THREE.BufferGeometry(); tail.setAttribute('position', new THREE.Float32BufferAttribute([-0.06, 0, 0, -0.115, 0.036, 0, -0.098, 0, 0, -0.06, 0, 0, -0.098, 0, 0, -0.115, -0.036, 0], 3)); tail.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0.3, 1, 0, 0.3, 1, 0, 0.3, 1, 0, 0.3, 1, 0, 0.3, 1, 0, 0.3, 1], 3));
  const fish = new THREE.InstancedMesh(merge([[fb, [1.0, 0.50, 0.08]], [tail, [1.0, 0.36, 0.05]]]), shader(/* glsl */`attribute vec3 color; varying vec3 vC; void main(){ vec4 q = instanceMatrix * vec4(position, 1.); vP = q.xyz; vN = mat3(instanceMatrix) * normal; vC = color; gl_Position = projectionMatrix * viewMatrix * q; }`, LITF, { side: THREE.DoubleSide }), FN); fish.frustumCulled = false; scene.add(fish);

  // drifting leaves
  const LN = 9, lr = rng(515), falls = Array.from({ length: LN }, (_, i) => ({ t0: 25.7 + i * 0.44 + lr() * 0.3, a: -2.6 + 3.6 * lr(), q: 0.55 + 0.42 * lr(), y: 1.25 + 0.5 * lr(), p: lr() * TAU, s: 0.12 + 0.035 * lr(), c: lr() }));
  const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute([0, -0.5, 0, 0, -0.1, 0.03, 0, 0.5, 0, -0.27, -0.08, -0.05, 0.27, -0.08, -0.05, -0.17, 0.24, -0.03, 0.17, 0.24, -0.03], 3)); fg.setIndex([0, 1, 3, 1, 5, 3, 1, 2, 5, 0, 4, 1, 1, 4, 6, 1, 6, 2]);
  const fall = new THREE.InstancedMesh(fg, shader(/* glsl */`varying vec3 vC; void main(){ vec4 q = instanceMatrix * vec4(position, 1.); vP = q.xyz; vN = normalize(mat3(instanceMatrix) * vec3(position.x * 1.2, 0., 1.)); vC = mix(vec3(.22,.42,.04), vec3(.62,.50,.06), fract(float(gl_InstanceID) * .618)); gl_Position = projectionMatrix * viewMatrix * q; }`, 'varying vec3 vC; void main(){ vec3 n = normalize(vN); gl_FragColor = vec4(vC * (SUNC * (.22 + .78 * abs(dot(n, SUN))) + SKYC * .5), 1.); }', { side: THREE.DoubleSide }), LN); fall.frustumCulled = false; scene.add(fall);

  // bubbles: burst off the shark in its sweep, a few on the way out of the water, and quiet columns from the sand
  const br = rng(2024), bub = [];
  for (let i = 0; i < 95; i++) { const t0 = 25.95 + 1.15 * br(), p = sharkPos(t0), q = sharkPos(t0 - 0.16).sub(p).normalize(); bub.push({ t0, p: p.addScaledVector(q, (br() * 1.9 - 0.6) * 0.6).add(V3((br() - 0.5) * 0.35, (br() - 0.5) * 0.35, 0.10 + br() * 0.32)), v: 0.55 + 0.5 * br(), s: 0.016 + 0.042 * Math.pow(br(), 2.4), f: br() * TAU }); }
  for (let i = 0; i < 40; i++) bub.push({ t0: 23.0 + 1.3 * br(), p: V3((br() - 0.5) * 2.2, -1.9 + br() * 0.8, -0.8 + br() * 1.9), v: 0.55 + 0.5 * br(), s: 0.012 + 0.030 * Math.pow(br(), 2), f: br() * TAU });
  for (let i = 0; i < 46; i++) { const c = [[-2.2, 1.65], [2.3, 1.65], [-1.3, -1.6]][i % 3]; bub.push({ t0: 23.2 + 6.6 * br(), p: V3(c[0] + (br() - 0.5) * 0.12, groundY(...c), c[1] + (br() - 0.5) * 0.12), v: 0.55 + 0.25 * br(), s: 0.010 + 0.014 * br(), f: br() * TAU }); }
  const bg = new THREE.InstancedBufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); bg.setIndex([0, 1, 2, 0, 2, 3]); const ba = new THREE.InstancedBufferAttribute(new Float32Array(bub.length * 4), 4); bg.setAttribute('aA', ba);
  const bubbles = new THREE.Mesh(bg, shader(/* glsl */`attribute vec4 aA; varying vec2 u; void main(){ u = position.xy; vec4 q = viewMatrix * vec4(aA.xyz, 1.); q.xy += position.xy * aA.w; vP = aA.xyz; gl_Position = projectionMatrix * q; }`, /* glsl */`varying vec2 u; void main(){ float r = length(u); if (r > 1.) discard; float e = smoothstep(1., .90, r), rim = smoothstep(.55, .97, r); vec3 c = vec3(.45,1.,.98) * rim * .85 + vec3(.10,.40,.42) * .25; c += vec3(1.6,1.55,1.35) * smoothstep(.34, .12, length(u - vec2(.36,.42))) + vec3(.5,.9,.9) * smoothstep(.26, .08, length(u + vec2(.38,.44))) * .6; gl_FragColor = vec4(water(c, vP) * e, rim * .35 * e); }`, OVER)); bubbles.frustumCulled = false; bubbles.renderOrder = 3; scene.add(bubbles);

  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), S = V3(1, 1, 1), look = V3(0, 0, 0);
  function pose(t) { // heading, climb and bank all come from the path itself
    const e = 0.04, p = sharkPos(t), a = sharkPos(t - e), b = sharkPos(t + e), v = b.clone().sub(a).divideScalar(2 * e), yaw = Math.atan2(-v.z, v.x);
    const v0 = p.clone().sub(a), v1 = b.clone().sub(p); let w = Math.atan2(-v1.z, v1.x) - Math.atan2(-v0.z, v0.x); w = Math.atan2(Math.sin(w), Math.cos(w)) / e;
    return { p, yaw, pitch: Math.atan2(v.y, Math.hypot(v.x, v.z)) * 0.8, turn: clamp(-w / 2.6, -1, 1), speed: v.length() };
  }

  function update(t) {
    U.dT.value = t;
    // camera: starts in the water, pulls straight out through the front glass, then a slow orbit
    const k = eio(prog(t, 23.45, 24.95)), push = proud(t), o = esin(prog(t, 24.6, 29.6)), yaw = lerp(-0.06, lerp(-0.56, -0.40, o), esin(prog(t, 23.8, 25.1))), el = lerp(-0.02, lerp(0.235, 0.205, o), esin(prog(t, 23.8, 25.0)));
    const dist = Math.exp(lerp(Math.log(2.1), Math.log(36.5 - 0.5 * o), k)) * (1 - 0.055 * push); look.set(lerp(-0.35, 0.0, k), lerp(-1.0, 0.05, k), lerp(-0.7, 0, k)); look.x -= 0.10 * push; look.y -= 0.12 * push;
    camera.position.set(look.x + dist * Math.sin(yaw) * Math.cos(el), look.y + dist * Math.sin(el), look.z + dist * Math.cos(yaw) * Math.cos(el)); camera.fov = lerp(58, 26, esin(prog(k, 0, 0.8))); camera.near = Math.max(0.04, dist - 11); camera.far = dist + 14; camera.lookAt(look); camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
    SUB.ipv.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);

    // tree: trunk shoots up, crown bursts open behind it, then a small settling sway
    const g = prog(t, 24.2, 25.3), h = eback(esin(prog(g, 0, 0.78))), wd = eout(prog(g, 0, 0.8)), ring0 = Math.max(0, t - 24.95), wob = t > 24.95 ? Math.exp(-ring0 * 3.2) * Math.sin(ring0 * 11) : 0;
    U.uG.value.set(Math.max(0.0001, wd * (1 - 0.02 * wob)), Math.max(0.0001, h * (1 + 0.018 * wob)), g < 0.001 ? -1 : Math.pow(prog(g, 0, 0.94), 0.72), 0.022 * wob - 0.05 * Math.sin(PI * prog(g, 0.1, 0.8)));
    const cg = eout(prog(g, 0.25, 0.95)); U.dGrow.value = cg; U.dCrown.value.set(ISLE[0] + CROWN.x, TREE_Y + CROWN.y * h, ISLE[1] + CROWN.z); U.dCrownR.value.copy(CROWN_R).multiplyScalar(Math.max(0.05, cg));

    const s = pose(t), big = 0.58 * (1 + 0.24 * push + 0.10 * esin(prog(t, 28.9, 29.9))); mount.position.copy(s.p); mount.rotation.set(0, s.yaw, 0); mount.scale.setScalar(big);
    U.dShark.value.set(s.p.x, s.p.y, s.p.z, s.yaw);
    if (shark) { if (shark.group.parent !== mount) mount.add(shark.group); shark.group.position.set(0, 0, 0); shark.group.rotation.set(0, 0, s.pitch); shark.group.scale.setScalar(1); const glad = t > 25.6 && t < 27.9; shark.setMood(glad ? 'happy' : 'awake', t, glad ? { from: 25.6, to: 27.9 } : t < 26 ? { to: 25.6 } : { from: 27.9 }); shark.update(t, { swim: clamp(0.65 + 0.22 * s.speed, 0.6, 1.25), turn: s.turn, jaw: 0, caustics: 1.3 }); submerge(shark.group, scene, camera, seen); }

    fishes.forEach(([a, b, c, d], i) => { const f = tt => { const q = tt * 0.75 + a * 0.9 + 3.6; return V3(2.05 + 0.62 * Math.sin(q) + b * 0.22, -0.62 + c * 0.42 + 0.05 * Math.sin(tt * 2 + d * 6), 1.15 + 0.62 * Math.cos(q) + b * 0.3); }; const p = f(t), v = f(t + 0.05).sub(p); E.set(0, Math.atan2(-v.z, v.x) + 0.22 * Math.sin(t * 13 + d * 20), 0); M.compose(p, Q.setFromEuler(E), S.setScalar(0.8 + 0.5 * d)); fish.setMatrixAt(i, M); }); fish.instanceMatrix.needsUpdate = true;

    falls.forEach((f, i) => { const a = Math.max(0, t - f.t0), x0 = ISLE[0] + f.q * CROWN_R.x * Math.cos(f.a), z0 = Math.min(ISLE[1] - f.q * CROWN_R.z * Math.sin(f.a), HZ - 0.3); let y = TREE_Y + f.y - 0.42 * a - 0.05 * Math.sin(a * 5 + f.p), x = x0 - 0.16 * a + 0.16 * Math.sin(a * 2.5 + f.p), z = z0 + 0.10 * a + 0.09 * Math.cos(a * 2.1 + f.p); const fl = Math.max(groundY(clamp(x, -HX, HX), clamp(z, -HZ, HZ)), 0) + 0.035, rest = smooth(fl + 0.25, fl, y); y = Math.max(y, fl);
      E.set(lerp(0.9 * Math.sin(a * 3.4 + f.p), -PI / 2 + 0.05 * Math.sin(t * 2), rest), a * 1.3 * (1 - rest) + f.p, lerp(0.7 * Math.cos(a * 2.7 + f.p), 0, rest)); M.compose(V3(x, y, z), Q.setFromEuler(E), S.setScalar(f.s * eout(prog(a, 0, 0.25)) + 1e-5)); fall.setMatrixAt(i, M); }); fall.instanceMatrix.needsUpdate = true;

    bub.forEach((b, i) => { const a = t - b.t0, y = b.p.y + b.v * a * (0.6 + 0.4 * clamp(a / 0.6)), life = a > 0 && y < -0.03 ? eout(prog(a, 0, 0.12)) * (1 + 0.3 * a) * smooth(-0.02, -0.08, y) : 0; ba.setXYZW(i, b.p.x + 0.035 * Math.sin(a * 7 + b.f), y, Math.min(b.p.z + 0.03 * Math.cos(a * 6 + b.f), HZ - 0.03), b.s * life); }); ba.needsUpdate = true;
  }
  return { scene, camera, update };
}
