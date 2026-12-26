// The star: a peacock mantis shrimp (Odontodactylus scyllarus), about 3.2 units long, head at +x, ground at y = 0. Every pose is a pure function of its arguments.
import { THREE, PI, TAU, clamp, lerp, rng } from './core.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { underwater, tube, sheet, geom, ball, curve, mix3, col3, V3, smooth } from './sea.js';
const K = { olive: col3('#7d8f12'), green: col3('#2a8a2e'), teal: col3('#0a9a8c'), deep: col3('#0d4a2c'), red: col3('#ff3a10'), orange: col3('#ff7a1c'), cream: col3('#fff0d0'), brown: col3('#3a1206'), blue: col3('#1470ff'), cyan: col3('#27d3ee'), pink: col3('#ff8aa0'), hot: col3('#ff2440'), navy: col3('#0c2f8c') };
const sp = (x, p) => Math.sign(x) * Math.pow(Math.abs(x), p), g1 = (x, s) => Math.exp(-(x * x) / (s * s));
const h1 = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };

const DR = { value: 0 }; // how far the whips are laid low, to keep them out of the lettering
// shiny shell: vertex colours, fine mottling, a cool iridescent rim and its own soft fill so it always reads against the water
function shellMat(key, envMap, o = {}, x = {}) {
  const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .42, clearcoat: .6, clearcoatRoughness: .22, envMap, envMapIntensity: .42, side: THREE.FrontSide, shadowSide: THREE.DoubleSide, ...o });
  m.onBeforeCompile = s => { s.uniforms.uDr = DR; s.vertexShader = 'uniform float uDr; varying vec3 vOP, vLV;\n' + s.vertexShader; }; m.customProgramCacheKey = () => 'mantis' + key;
  return underwater(m, { key: 'mantis' + key, haze: .55, caustics: .55, head: 'varying vec3 vOP, vLV;', vert: 'vOP = position; vLV = (inverse(modelMatrix) * vec4(cameraPosition, 1.)).xyz;' + (x.vert || ''), color: x.color ?? 'float mo = tf(vOP.xz * 34. + vOP.y * 21.), mb = tg(vOP.zx * 9. + vOP.y * 7.); diffuseColor.rgb *= .30 + .75 * mo + .55 * mb;',
    glow: `float nv = abs(dot(normal, normalize(vViewPosition))), fr = pow(1. - nv, 2.6); outgoingLight += diffuseColor.rgb * ${(x.fill ?? .10).toFixed(2)} + (vec3(.10,.75,.95) + .35 * cos(6.283 * (vec3(0.,.33,.67) + nv * 1.3))) * fr * ${(x.rim ?? .30).toFixed(2)};` + (x.glow || '') });
}
// leaf-shaped paddle along +x with a feathery fringe; width along z
function paddle({ L, W, c0, c1, edge, hair = 90, hairL = .1, h0, h1: hc1, dome = .12, from = .22, tip = .5 }) {
  const wid = u => W * Math.pow(Math.sin(PI * Math.pow(clamp(u * .985 + .012), .8)), tip), y = (u, s) => dome * W * (1 - s * s) + .05 * L * Math.sin(u * 2.6);
  const parts = [sheet(16, 34, (a, u) => { const s = a * 2 - 1; return [u * L, y(u, s), s * wid(u)]; }, (a, u) => { const s = Math.abs(a * 2 - 1), rib = .82 + .18 * Math.cos((a * 2 - 1) * 26 + u * 3); return mix3(mix3(c0, c1, smooth(.1, .8, u)), edge, smooth(.72, .9, Math.max(s, smooth(.86, 1, u)))).map(v => v * rib); })];
  const P = [], C = [], Q = [], I = [], r = rng(hair + 7);
  for (const s of [-1, 1]) for (let i = 0; i < hair / 2; i++) { const u = lerp(from, .995, Math.pow((i + .5) / (hair / 2), .8)), e = .004, w = wid(u), dw = (wid(Math.min(1, u + e)) - wid(u - e)) / (2 * e * L), l = Math.hypot(1, dw), nx = -dw / l * 1 + .55, nz = s / l, n = Math.hypot(nx, nz), len = hairL * (.8 + .4 * r()) * (.55 + .45 * smooth(from, .6, u)), x = u * L, z = s * w * .97, yy = y(u, s * .97), tx = -nz / n * .0052, tz = nx / n * .0052, b = P.length / 3;
    for (const [k, wd] of [[0, 1], [.55, .8], [1, .15]]) for (const q of [-1, 1]) { P.push(x + nx / n * len * k + tx * q * wd, yy - .10 * len * k * k, z + nz / n * len * k + tz * q * wd); C.push(...mix3(h0, hc1, k)); Q.push(k); } for (const o of [0, 2]) I.push(b + o, b + o + 1, b + o + 2, b + o + 1, b + o + 3, b + o + 2); }
  parts.push(geom(P, null, C, Q, I)); return mergeGeometries(parts);
}
const flip = g => { const I = g.index.array, N = g.attributes.normal.array; for (let i = 0; i < I.length; i += 3) { const q = I[i]; I[i] = I[i + 1]; I[i + 1] = q; } for (let i = 0; i < N.length; i++) N[i] = -N[i]; return g; }; // turn a sheet right side out
const move = (g, x, y, z) => { g.translate(x, y, z); return g; };

// ---------- plates ----------
function tergite() { // unit: length 1 (front at 0, rear at -1), half height 1, half width 1
  const A = 2.0, f = (u, v) => { const a = lerp(-A, A, u), c = Math.cos(a), s = Math.sin(a), q = Math.abs(a), r = .90 + .07 * v + .055 * smooth(.62, .86, v) - .10 * smooth(.955, 1, v); return [-1.22 * v - .30 * smooth(1.25, 2, q) * smooth(.35, 1, v) + .03 * Math.cos(a * 3), r * (c > 0 ? Math.pow(c, .82) : c * .85), r * sp(s, .82) * (1 + .05 * smooth(1.2, 1.7, q))]; };
  return sheet(44, 18, f, (u, v) => { const a = lerp(-2, 2, u), q = Math.abs(a); let c = mix3(K.olive, K.green, smooth(.25, .95, q)); c = mix3(c, K.teal, smooth(.9, 1.45, q)); c = mix3(c, K.deep, .75 * g1(v - .70, .075)); c = mix3(c, K.cyan, .85 * g1(q - 1.28, .10) * g1(v - .46, .16)); c = mix3(c, K.cream, .9 * g1(q - .55, .045) * g1(v - .42, .09)); c = mix3(c, K.red, smooth(.78, .83, v)); c = mix3(c, K.orange, .8 * smooth(.92, .97, v)); return mix3(c, K.red, smooth(1.62, 1.78, q)); });
}
function carapace() { // shield from x = -.10 (rear) to .82 (front), leopard spots on the front flanks
  const A = 1.92, f = (u, v) => { const a = lerp(-A, A, u), c = Math.cos(a), s = Math.sin(a), q = Math.abs(a), w = lerp(.345, .235, Math.pow(v, 1.35)) * (1 + .05 * Math.sin(PI * v)), h = lerp(.27, .185, Math.pow(v, 1.6)) * (1 + .10 * Math.sin(PI * v)), lip = 1 + .045 * (g1(v, .05) + g1(v - 1, .03)) - .09 * smooth(.985, 1, v) - .05 * smooth(.03, 0, v); return [lerp(-.10, .82, v) - .10 * smooth(1.0, 1.9, q) * (v - .15) + .05 * (1 - v) * smooth(.8, 1.9, q) - .035 * Math.sin(clamp(q / 1.1) * PI) * v, h * lip * (c > 0 ? Math.pow(c, .85) : c * 1.0), w * lip * sp(s, .84)]; };
  const spots = []; const r = rng(41); for (let i = 0; i < 260; i++) { const a = lerp(.62, 1.86, r()), v = lerp(.30, .97, r()), R = lerp(.030, .062, r()) * (.6 + .6 * v); if (spots.every(q => Math.hypot((q[0] - a) * .27, (q[1] - v) * .92) > (q[2] + R) * 1.22)) spots.push([a, v, R, r() * 3, .75 + .5 * r()]); }
  const paintAt = (u, v) => { const a = lerp(-A, A, u), q = Math.abs(a); let c = mix3(K.olive, K.green, smooth(.2, 1.0, q + .25 * Math.sin(v * 9) * .3)); c = mix3(c, K.teal, .7 * smooth(1.0, 1.7, q) * (1 - v));
    const zone = smooth(.52, .82, q + .25 * (v - .6)) * smooth(.24, .42, v); c = mix3(c, col3('#e8a860'), zone * .92); let d = 9; for (const s of spots) { const x = (q - s[0]) * .27, y = (v - s[1]) * .92, an = Math.atan2(y, x); d = Math.min(d, Math.hypot(x, y) - s[2] * (1 + .13 * Math.sin(an * 3 + s[3]) + .08 * Math.sin(an * 5 + s[3] * 2))); }
    c = mix3(c, K.cream, zone * smooth(.017, .010, d)); c = mix3(c, K.brown, zone * smooth(.003, -.004, d)); c = mix3(c, col3('#a03c12'), zone * smooth(-.014, -.030, d) * .8);
    c = mix3(c, K.deep, .6 * g1(q - .36, .035) * smooth(.95, .8, v) * smooth(.05, .2, v)); c = mix3(c, K.red, Math.max(smooth(.055, .03, v), smooth(.968, .982, v), smooth(1.84, 1.875, q))); return c; };
  // the pattern lives in a texture, so the shield itself can stay light
  const g = sheet(72, 46, f, () => [1, 1, 1]), uv = []; for (let j = 0; j <= 46; j++) for (let i = 0; i <= 72; i++) uv.push(i / 72, j / 46); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); const Nx = 512, Ny = 384, px = new Uint8Array(Nx * Ny * 4), k = new THREE.Color();
  for (let j = 0; j < Ny; j++) for (let i = 0; i < Nx; i++) { const c = paintAt((i + .5) / Nx, (j + .5) / Ny), o = (j * Nx + i) * 4; k.setRGB(...c.map(x => clamp(x))).convertLinearToSRGB(); px[o] = k.r * 255; px[o + 1] = k.g * 255; px[o + 2] = k.b * 255; px[o + 3] = 255; }
  const tex = new THREE.DataTexture(px, Nx, Ny); tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.anisotropy = 4; tex.needsUpdate = true; return { g, tex };
}
function bone(r0, r1, col, seg = 12) { return tube(curve(14, u => V3(0, u, 0)), u => (lerp(r0, r1, u) * (1 + .30 * g1(u - .04, .06) + .35 * g1(u - .95, .05))) * (u < .01 || u > .99 ? .3 : 1), seg, col); }

export function makeShrimp({ envMap }) {
  const group = new THREE.Group(), root = new THREE.Group(); group.add(root);
  const mS = shellMat('shell', envMap, { clearcoat: 0, roughness: .33, envMap: null }), mI = shellMat('inst', envMap, { clearcoat: 0, roughness: .33, envMap: null }), mP = shellMat('pad', envMap, { side: THREE.DoubleSide, roughness: .45, clearcoat: 0, envMap: null }, { fill: .16, rim: .16, color: '', vert: 'transformed.y += mv * .012 * sin(uT * 5. + position.x * 30. + position.z * 20.);' }), mW = shellMat('whip', envMap, { clearcoat: 0, envMap: null }, { fill: .22, rim: .1, color: '', vert: 'float w2 = mv * mv; transformed.y -= w2 * uDr * .36; transformed.x -= w2 * uDr * .10; transformed.z += w2 * uDr * .30 * sign(position.z); transformed += w2 * vec3(.02 * sin(uT * 3.1 + sign(position.z)), .080 * sin(uT * 2.3 + sign(position.z) * .8 - mv * 2.6), .070 * sin(uT * 1.7 + sign(position.z) * 1.4 - mv * 2.2));' });
  const mk = (g, m, p = root) => { const q = new THREE.Mesh(g, m); q.castShadow = q.receiveShadow = true; q.frustumCulled = false; p.add(q); return q; };
  const inst = (g, m, n, p = group) => { const q = new THREE.InstancedMesh(g, m, n); q.castShadow = q.receiveShadow = true; q.frustumCulled = false; for (let i = 0; i < n; i++) q.setColorAt(i, new THREE.Color(1, 1, 1)); p.add(q); return q; };

  // ---------- front: shield, head, mouthparts ----------
  const cp = carapace(); mk(cp.g, shellMat('shield', envMap, { map: cp.tex, side: THREE.DoubleSide, clearcoat: 0, roughness: .33 }));
  const ell = (x, y, z, r, c, sx, sy, sz) => ball(x, y, z, r, c, sx, sy, sz, 26), head = [ell(.30, -.05, 0, 1, '#ff9a5a', .42, .17, .25)], hb = (x, y, z) => { const p = [x, y, z]; return mix3(mix3(K.blue, K.cyan, smooth(-.05, .14, p[1])), K.navy, smooth(.02, -.16, p[1]) * .6); };
  head.push(ell(.80, .0, 0, 1, hb, .13, .155, .175), ell(.90, .075, 0, 1, (x, y) => mix3(K.cyan, K.olive, smooth(.02, .07, y)), .115, .055, .085)); // head block and the little rostral plate
  for (const s of [-1, 1]) {
    head.push(ell(.83, -.02, s * .140, 1, (x, y) => mix3(K.teal, K.blue, smooth(.02, -.08, y)), .10, .062, .062)); // cheek that carries the antennal scale
    for (let i = 0; i < 4; i++) { const z = s * (.045 + .042 * i), x0 = .76 - .03 * i, c = [K.cyan, K.cream, K.blue, K.cyan][i], y1 = -.27 - .022 * Math.sin(i * 2); // maxillipeds: folded little arms with round pads
      head.push(tube(curve(12, u => V3(x0 + .16 * Math.sin(u * 2.4), lerp(-.08, y1, u), z + s * .05 * Math.sin(u * PI))), u => .021 * (1 - .25 * u), 8, u => mix3(K.blue, c, u)), ell(x0 + .115, y1 + .01, z, 1, () => [K.cream, K.cyan, K.cream, K.pink][i], .034, .042, .024)); }
  }
  mk(mergeGeometries(head), mS);
  // antennules: three long whips a side; antennae below them
  const wh = []; for (const s of [-1, 1]) { const b = V3(.93, .035, s * .055), e = V3(1.10, .10, s * .10); wh.push(tube(curve(10, u => b.clone().lerp(e, u)), u => .027 * (1 + .25 * Math.cos(u * 19)) * (1 - .2 * u), 10, u => mix3(K.cyan, K.blue, .5 + .5 * Math.cos(u * 19)), u => u * .05));
    [[.55, .62, .30], [.78, .30, .46], [.62, -.02, .60]].forEach(([x, y, z], i) => wh.push(tube(curve(34, u => V3(e.x + x * u * (1 - .25 * u * u), e.y + y * u - .22 * u * u * (i === 2 ? .3 : 1), e.z + s * z * u * (.45 + .55 * u))), u => .0125 * (1 - .72 * u) * (1 + .12 * Math.cos(u * 160)), 7, u => mix3(mix3(K.orange, K.hot, smooth(.05, .5, u)), K.pink, smooth(.6, 1, u)), u => .05 + .95 * u)));
    wh.push(tube(curve(24, u => V3(.88 + .40 * u, -.09 + .05 * u - .16 * u * u, s * (.14 + .34 * u * u + .06 * u))), u => .015 * (1 - .7 * u), 7, u => mix3(K.blue, K.orange, u), u => .8 * u)); }
  const whips = mk(mergeGeometries(wh), mW); whips.onBeforeRender = () => { DR.value = group.userData.droop; mW.uniformsNeedUpdate = true; };
  const sg = paddle({ L: .40, W: .115, c0: col3('#ff5a50'), c1: K.pink, edge: K.hot, hair: 130, hairL: .115, h0: K.hot, h1: col3('#ffb0a8'), dome: .25 }), scale = [-1, 1].map(s => mk(sg, mP));

  // ---------- eyes ----------
  const eyeM = shellMat('eye', envMap, { roughness: .10, clearcoat: 1, clearcoatRoughness: .05, envMapIntensity: .5 }, { fill: .14, rim: .22, color: /* glsl */`
    vec3 en = normalize(vOP), ld = normalize(vLV - vOP * .3); ld = normalize(mix(ld, vec3(1., .05, 0.), .42)); float ey = en.y;
    vec3 ec = mix(vec3(.01,.16,.36), vec3(.02,.40,.36), smoothstep(-.9, .1, ey)); ec = mix(ec, vec3(.24,.50,.06), smoothstep(.1, .95, ey)); ec = mix(ec, vec3(.17,.06,.46), .75 * smoothstep(.46, .20, abs(ey)));
    vec2 hx = vec2(atan(en.z, en.x) * 17., ey * 22.); hx.x += .5 * mod(floor(hx.y), 2.); vec2 hf = fract(hx) - .5; ec *= .80 + .34 * smoothstep(.55, .2, length(hf));
    float bl = smoothstep(.215, .195, abs(ey)); ec = mix(ec, vec3(.80,.46,.10), smoothstep(.265, .25, abs(ey))); ec = mix(ec, vec3(.012,.010,.035), bl); ec += bl * vec3(.05,.22,.42) * (smoothstep(.02, .008, abs(abs(ey) - .07)));
    vec3 ta = normalize(ld + vec3(0., .34, 0.)), tb = normalize(ld - vec3(0., .34, 0.)); float pp = min(length((en - ta) * vec3(1.15, .85, 1.15)), length((en - tb) * vec3(1.15, .85, 1.15))); pp = min(pp, length((en - ld) * vec3(1.25, .8, 1.25)) - .02); ec = mix(ec, vec3(.006,.006,.02), smoothstep(.30, .24, pp));
    diffuseColor.rgb = ec;`, glow: 'vec3 hv = normalize(vViewPosition); outgoingLight += vec3(1.6,1.7,1.8) * smoothstep(.965, .980, dot(normal, normalize(hv + vec3(-.42, .52, .1))));' });
  const eg = new THREE.SphereGeometry(1, 48, 36); eg.deleteAttribute('uv'); { const n = eg.attributes.position.count; eg.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(1), 3)); eg.setAttribute('mv', new THREE.Float32BufferAttribute(new Float32Array(n), 1)); }
  const stalkG = bone(.042, .058, u => mix3(K.blue, mix3(K.cyan, K.cream, .25), .5 + .5 * Math.sin(u * 14)), 16), eyes = [-1, 1].map(s => { const g = new THREE.Group(), e = mk(eg, eyeM, g); e.scale.set(.150, .182, .138); root.add(g); return { s, g, st: mk(stalkG, mS) }; });

  // ---------- striking arms ----------
  const LM = .60, LP = .56, mer = tube(curve(26, u => V3(0, u * LM, 0)), u => (.055 + .078 * Math.pow(Math.sin(PI * clamp(u * .86 + .08)), .9)) * (u < .01 || u > .99 ? .4 : 1), 22, (u, a) => { let c = mix3(K.green, K.olive, .5 + .5 * Math.cos(a)); c = mix3(c, K.cyan, .85 * g1(u - .52, .09) * (.5 + .5 * Math.cos(a * 2))); c = mix3(c, K.cream, .8 * g1(u - .70, .025)); return mix3(c, K.red, Math.max(smooth(.80, .86, u), smooth(.10, .05, u))); });
  const pro = mergeGeometries([ell(0, 0, 0, 1, () => K.orange, .066, .066, .066), tube(curve(26, u => V3(0, u * (LP - .06), 0)), u => .062 + .030 * Math.sin(PI * u), 20, (u, a) => mix3(mix3(K.blue, K.cyan, smooth(.1, .6, u)), mix3(K.cream, K.cyan, .25), .9 * smooth(.66, .72, u) * smooth(.84, .78, u))),
    (() => { const g = sheet(56, 44, (u, v) => { const a = u * TAU, b = v * PI, r = .162 * (1 + .10 * Math.cos(b)), k = Math.sin(b); return [Math.cos(a) * k * r * .96, LP + Math.cos(b) * r * 1.10, Math.sin(a) * k * r * .92]; }, (u, v) => { let c = mix3(col3('#ff2c08'), col3('#ff6a14'), smooth(.55, .05, v)); c = mix3(c, col3('#ffb060'), .8 * smooth(.16, .03, v)); c = mix3(c, col3('#8c1004'), .7 * g1(v - .80, .05)); return mix3(c, K.cream, .9 * g1(v - .70, .018)); }); const N = g.attributes.normal; for (let j = 0; j <= 44; j++) { const a = j * 57, b = a + 56, n = V3(N.getX(a) + N.getX(b), N.getY(a) + N.getY(b), N.getZ(a) + N.getZ(b)).normalize(); N.setXYZ(a, n.x, n.y, n.z); N.setXYZ(b, n.x, n.y, n.z); } return flip(g); })(),
    tube(curve(12, u => V3(.10 + .05 * Math.sin(u * 2.6), LP - .10 - .24 * u, 0)), u => .036 * (1 - .9 * u), 10, u => mix3(K.red, K.pink, u))]);
  const mClub = shellMat('club', envMap, { roughness: .30, clearcoat: .9, clearcoatRoughness: .10, envMapIntensity: .4 }, { fill: .10, rim: .16, color: 'float cm = tf(vOP.xz * 30. + vOP.y * 23.), cn = tg(vOP.zx * 11. + vOP.y * 9.); diffuseColor.rgb *= (.40 + .56 * cm + .42 * cn) * vec3(1., .62, .62);' });
  const arms = [-1, 1].map(s => ({ s, m: mk(mer, mS), p: mk(pro, mClub), el: V3(), club: V3() }));

  // ---------- tail ----------
  const SEG = [...Array.from({ length: 4 }, (_, i) => ({ L: .125, h: .235 + .004 * i, w: .325 + .010 * i, th: 1 })), ...Array.from({ length: 6 }, (_, i) => ({ L: .205 - .006 * i, h: .235 - .010 * i, w: [.375, .385, .385, .375, .355, .325][i] }))], NS = SEG.length;
  const terg = inst(tergite(), mI, NS), belly = inst(ball(0, 0, 0, 1, (x, y, z) => mix3(K.cream, K.orange, .45 + .3 * Math.sin(z * 9)), 1, 1, 1, 20), mI, NS);
  const tail = new THREE.Group(); group.add(tail);
  const telG = [sheet(48, 34, (u, v) => { const a = u * 2 - 1, w = lerp(.265, .13, Math.pow(v, 1.6)) * (1 - .35 * smooth(.9, 1, v)); return [-.36 * v + .03 * a * a - .045 * smooth(.8, 1, v) * Math.cos(a * PI * 3), .115 * Math.pow(Math.max(0, 1 - a * a), .6) * (1 - .55 * v) + .030 * (g1(a, .07) + g1(Math.abs(a) - .34, .06) + g1(Math.abs(a) - .66, .06)) * smooth(0, .15, v) * smooth(1, .7, v) - .03, a * w]; }, (u, v) => { const a = Math.abs(u * 2 - 1), rd = Math.max(g1(a, .05), g1(a - .34, .045), g1(a - .66, .045)) * smooth(.12, .3, v); let c = mix3(K.green, K.teal, v); c = mix3(c, K.navy, .8 * g1(a - .5, .10) * g1(v - .5, .22)); c = mix3(c, K.orange, rd); return mix3(c, K.red, Math.max(smooth(.86, .94, v), smooth(.88, .95, a))); }), ell(-.10, -.05, 0, 1, () => K.orange, .15, .06, .2)];
  for (let i = 0; i < 6; i++) { const z = (i - 2.5) * .042, g = new THREE.ConeGeometry(.014, .08, 8); g.rotateZ(PI / 2); g.translate(-.37 + Math.abs(i - 2.5) * .012, -.01, z); g.deleteAttribute('uv'); const n = g.attributes.position.count; g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => K.orange).flat(), 3)); g.setAttribute('mv', new THREE.Float32BufferAttribute(new Float32Array(n), 1)); telG.push(g); }
  mk(mergeGeometries(telG), mS, tail);
  const ug1 = paddle({ L: .50, W: .118, c0: K.cyan, c1: K.blue, edge: K.navy, hair: 120, hairL: .10, h0: K.red, h1: col3('#ff9a80'), dome: .22, from: .34, tip: .6 }), ug2 = paddle({ L: .44, W: .095, c0: K.blue, c1: K.cyan, edge: K.blue, hair: 100, hairL: .09, h0: K.red, h1: col3('#ff8a90'), dome: .22, from: .34, tip: .6 }); [ug1, ug2].forEach(g => g.rotateY(PI));
  const uro = []; for (const s of [-1, 1]) { uro.push({ s, o: 1, m: mk(ug1, mP, tail) }, { s, o: 0, m: mk(ug2, mP, tail) }); }

  // ---------- legs and swimmerets ----------
  const legs = inst(bone(.036, .026, u => mix3(K.red, K.orange, smooth(.2, .9, u)), 10), mI, 18), pg = paddle({ L: .30, W: .095, c0: K.orange, c1: K.red, edge: K.hot, hair: 56, hairL: .06, h0: K.red, h1: K.pink, dome: .2 }), pleo = inst(pg, mP, 10);

  const o3 = new THREE.Object3D(), M = new THREE.Matrix4(), q = new THREE.Quaternion(), X = V3(), Y = V3(), Z = V3(), E = new THREE.Euler(), a = V3(), b = V3(), c = V3(), ONE = V3(1, 1, 1);
  const orient = (m, from, to, ref) => { Y.subVectors(to, from).normalize(); X.copy(ref).addScaledVector(Y, -ref.dot(Y)).normalize(); Z.crossVectors(X, Y); M.makeBasis(X, Y, Z); m.quaternion.setFromRotationMatrix(M); m.position.copy(from); };
  const legBone = (i, p0, p1, w) => { Y.subVectors(p1, p0); const l = Y.length(); Y.divideScalar(l); X.set(1, 0, 0).addScaledVector(Y, -Y.x).normalize(); Z.crossVectors(X, Y); M.makeBasis(X, Y, Z); M.scale(c.set(w, l, w)); M.setPosition(p0); legs.setMatrixAt(i, M); };
  const TG = { cock: V3(.86, -.30, .215), rest: V3(1.00, -.27, .185), hit: V3(1.50, -.02, .06) };
  // arm: k = -1 cocked .. 0 rest .. 1 full reach; up / side nudge the target
  function arm(A, { k = 0, up = 0, side = 0 } = {}) {
    const s = A.s, S = a.set(.44, -.10, s * .235), T = k < 0 ? TG.rest.clone().lerp(TG.cock, -k) : TG.rest.clone().lerp(TG.hit, k); if (k > 0) T.y -= .10 * Math.sin(PI * k); T.z = T.z * s + side; T.y += up;
    let d = b.subVectors(T, S).length(); const mx = LM + LP - .012; if (d > mx) { T.copy(S).addScaledVector(b, mx / d); d = mx; } b.subVectors(T, S).divideScalar(d);
    const x = (d * d + LM * LM - LP * LP) / (2 * d), h = Math.sqrt(Math.max(0, LM * LM - x * x)), pole = V3(-.25, -.45 + .25 * Math.max(0, -k), s * .85); pole.addScaledVector(b, -pole.dot(b)).normalize(); A.el.copy(S).addScaledVector(b, x).addScaledVector(pole, h); A.club.copy(T);
    orient(A.m, S, A.el, V3(0, 1, 0)); orient(A.p, A.el, T, V3(0, -1, 0));
  }
  const POSE = { t: 0, H: .52, rear: .22, bend: 0, arch: 0, wave: 1, fan: 1, walk: 0, L: {}, R: {}, look: 0, tilt: 0, eyes: 1, splay: 0, flick: 0 };
  // L is the arm at -z, R the arm at +z. look: both eyes follow a yaw; eyes: how much they swivel on their own
  function set(p) {
    const P = { ...POSE, ...p }, t = P.t; group.userData.droop = P.droop || 0; whips.visible = !P.bare; root.position.set(0, P.H + .010 * Math.sin(t * 2.1) * P.wave, 0); root.rotation.set(P.roll || 0, P.yaw || 0, P.rear, 'YZX'); root.updateMatrix();
    arm(arms[0], P.L); arm(arms[1], P.R);
    eyes.forEach(({ s, g, st }) => { const f = s < 0 ? 0 : 1, w = P.eyes, ya = P.look + w * (.42 * Math.sin(t * (1.7 + .5 * f) + f * 2.2) + .16 * Math.sin(t * 4.1 + f * 4)), pi = P.tilt + w * .26 * Math.sin(t * (1.3 + .6 * f) + f * 1.3), ro = s * .10 + w * .34 * Math.sin(t * (1.1 + .7 * f) + 1 + f * 2.6), A = V3(.88, .07, s * .075), B = V3(.985 + .02 * Math.sin(t * 1.3 + f * 2), .235 + .018 * Math.sin(t * 1.9 + f * 3), s * (.185 + .015 * Math.sin(t * 1.5 + f))); orient(st, A, B, V3(1, 0, 0)); st.scale.set(1, A.distanceTo(B), 1); g.position.copy(B).add(V3(.015, .055, s * .02)); E.set(ro, -s * .42 + ya, pi, 'YZX'); g.rotation.copy(E); });
    scale.forEach((m, i) => { const s = i ? 1 : -1; m.position.set(.86, -.02, s * .17); m.rotation.set(s * (-.42 + .10 * Math.sin(t * 1.6 + i)), -s * (.80 + P.splay + .14 * Math.sin(t * 2.0 + i * 1.7)), .16 + .10 * Math.sin(t * 1.4 + i * 2), 'YZX'); });
    // the chain of rings behind the shield
    let pos = V3(-.02, -.01, 0).applyMatrix4(root.matrix), li = 0, pi = 0; const hip = V3();
    for (let i = 0; i < NS; i++) {
      const g = SEG[i], k = (i + 1) / NS, un = 1 - smooth(0, .42, k), pitch = P.rear * un + P.arch * k * k + .022 * P.wave * Math.sin(t * 1.8 - i * .5) - .05 * smooth(.55, 1, k), yaw = (P.yaw || 0) * un + P.bend * k * k + .035 * P.wave * Math.sin(t * 1.3 - i * .45) * k; E.set((P.roll || 0) * un, yaw, pitch, 'YZX'); q.setFromEuler(E);
      M.compose(pos, q, a.set(g.L, g.h, g.w)); terg.setMatrixAt(i, M); b.set(-g.L * .5, -g.h * .22, 0).applyQuaternion(q).add(pos); M.compose(b, q, a.set(g.L * .72, g.h * .72, g.w * .80)); belly.setMatrixAt(i, M);
      if (i < 3) for (const s of [-1, 1]) { hip.set(-g.L * .5, -.12, s * .21).applyQuaternion(q).add(pos); const ph = t * 5.2 + i * 2.1 + (s > 0 ? PI : 0), st = P.walk * Math.sin(ph), lf = P.walk * Math.max(0, Math.cos(ph)), fo = V3(-.10 - .17 * i + .10 + .10 * st, .012 + .07 * lf, s * (.60 + .03 * i)).add(V3(hip.x * .55 + .02, 0, hip.z * .15)), kn = hip.clone().lerp(fo, .42).add(V3(.02, .20 + .03 * lf, s * .10)), an = kn.clone().lerp(fo, .62).add(V3(0, .035, s * .04)); legBone(li++, hip, kn, 1); legBone(li++, kn, an, .82); legBone(li++, an, fo, .55); }
      if (i >= 4 && i < 9) for (const s of [-1, 1]) { hip.set(-g.L * .4, -g.h * .62, s * g.w * .52).applyQuaternion(q).add(pos); const sw = Math.sin(t * 7 - i * .9 + (s > 0 ? .4 : 0)) * (.35 + .25 * P.wave); o3.position.copy(hip); o3.rotation.set(s * .35, s * .25, -PI / 2 - .35 + sw, 'YXZ'); o3.scale.setScalar(1); o3.updateMatrix(); pleo.setMatrixAt(pi++, o3.matrix); }
      pos = b.set(-g.L * .97, 0, 0).applyQuaternion(q).add(pos).clone(); if (i === NS - 1) { tail.position.copy(pos); tail.quaternion.copy(q); tail.position.add(V3(-.02, .02, 0).applyQuaternion(q)); }
    }
    uro.forEach(({ s, o, m }) => { m.position.set(-.03, -.055 - .012 * o, s * (.15 + .06 * o)); m.rotation.set(s * .16, s * (.18 + (.34 + .42 * o) * P.fan + .04 * Math.sin(t * 2 + o)), .04 + .05 * Math.sin(t * 1.7 + o), 'YZX'); });
    [terg, belly, legs, pleo].forEach(m => { m.instanceMatrix.needsUpdate = true; });
  }
  // world position of a club (after set and after the group has been placed)
  const club = (i, off = 0) => { group.updateMatrixWorld(true); const A = arms[i], v = A.club.clone(); if (off) v.addScaledVector(V3().subVectors(A.club, A.el).normalize(), off); return root.localToWorld(v); }, dir = i => V3().subVectors(arms[i].club, arms[i].el).transformDirection(root.matrixWorld), face = () => root.localToWorld(V3(1.0, .12, 0));
  group.traverse(o => { if (o.isMesh) o.renderOrder = -20; }); // near things first: what they hide need not be shaded
  set({}); return { group, set, club, dir, face };
}
