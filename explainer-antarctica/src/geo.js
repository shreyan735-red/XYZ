// The globe (Sahara and Antarctica marked on real coastlines) and the two equal-area map slabs.
import { THREE, C, PI, TAU, clamp, lerp, prog } from './core.js';
import { U, AIR, camera, V3 } from './land.js';
import { ANT, ISL, SAH, SAHLL, ANTLL, LAND } from './geo_data.js';
const rad = d => d * PI / 180;

function maskTexture() { // R = land, G = Sahara, B = Antarctica
  const w = 3072, h = 1536, c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, w, h); x.globalCompositeOperation = 'lighter';
  const px = (lo, la) => [(lo + 180) / 360 * w, (90 - la) / 180 * h];
  const draw = (r, col, close) => { let o = 0, last = r[0][0]; const u = r.map(([a, b]) => { if (a + o - last > 180) o -= 360; else if (a + o - last < -180) o += 360; last = a + o; return [last, b]; }); if (close) { u.push([u[0][0] + 360 * Math.sign(u[u.length - 1][0] - u[0][0]), u[0][1]]); u.push([u[u.length - 1][0], -91], [u[0][0], -91]); }
    x.fillStyle = col; for (const s of [-360, 0, 360]) { x.beginPath(); u.forEach(([a, b], i) => { const p = px(a + s, b); if (i) x.lineTo(...p); else x.moveTo(...p); }); x.closePath(); x.fill(); } };
  LAND.filter(r => !r.every(p => p[1] < -60)).forEach(r => draw(r, '#f00')); draw(SAHLL, '#0f0'); draw(ANTLL, '#00f', true);
  const t = new THREE.CanvasTexture(c); t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 1; return t;
}
export function makeGlobe() {
  const scene = new THREE.Scene(), cam = camera(30), un = { ...U, mk: { value: maskTexture() }, uS: { value: 0 }, uA: { value: 0 }, uNo: { value: 0 } };
  const bg = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: un, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 1., 1.); }',
    fragmentShader: AIR + `varying vec2 u; float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); } void main(){ vec2 q = (u - vec2(.5,.48)) * vec2(.5625, 1.); float r = length(q); vec3 c = mix(vec3(.06,.24,.72), vec3(.010,.022,.12), smoothstep(.16, .56, r)); c += vec3(.05,.10,.26) * smoothstep(.45, .8, nz(q * 14. + 3.).r); vec2 g = q * 42., id = floor(g); float s = h(id); vec2 l = fract(g) - .5 - (vec2(h(id + 3.), h(id + 7.)) - .5) * .7; c += vec3(1.3,1.5,1.9) * smoothstep(.09 * s, .0, length(l)) * step(.80, s) * (.6 + .4 * sin(uT * 3. + s * 60.)); gl_FragColor = vec4(c, 1.); }` })); bg.frustumCulled = false; bg.renderOrder = -10; scene.add(bg);
  const globe = new THREE.Mesh(new THREE.SphereGeometry(1, 128, 96), new THREE.ShaderMaterial({ uniforms: un, vertexShader: 'varying vec3 vP, vW, vN2; void main(){ vP = position; vN2 = mat3(modelMatrix) * normal; vW = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.); }',
    fragmentShader: AIR + `uniform sampler2D mk; uniform float uS, uA; varying vec3 vP, vW, vN2; vec4 tri(vec3 p, float s){ vec3 w = pow(abs(normalize(vP)), vec3(4.)); w /= w.x + w.y + w.z; return nz(p.zy * s) * w.x + nz(p.xz * s) * w.y + nz(p.xy * s) * w.z; }
      void main(){ vec3 p = normalize(vP), n = normalize(vN2), V = normalize(cameraPosition - vW), L = normalize(vec3(-.55,.45,.75)); vec2 q = vec2(atan(p.x, p.z) / 6.28318 + .5, asin(clamp(p.y, -1., 1.)) / 3.14159 + .5); vec3 m = texture2D(mk, q).rgb; float lat = abs(p.y);
        vec4 a = tri(p, 14.), b = tri(p, 60.); vec3 sea = mix(vec3(.008,.10,.34), vec3(.015,.24,.52), a.r); vec3 dry = mix(vec3(.62,.40,.17), vec3(.80,.58,.28), b.r), wet = mix(vec3(.05,.24,.05), vec3(.20,.42,.10), b.r); float wt = smoothstep(.36, .22, lat) + smoothstep(.52, .70, lat); vec3 land = mix(dry * .8, wet, clamp(wt + (a.g - .5) * .9, 0., 1.)); land = mix(land, vec3(.85,.9,.95), smoothstep(.93, .97, p.y + .05 * a.r));
        float ld = smoothstep(.3, .7, m.r), sa = smoothstep(.3, .7, m.g), an = smoothstep(.3, .7, m.b); vec3 c = mix(sea, land, ld); c = mix(c, mix(vec3(.72,.30,.03), vec3(.95,.48,.07), b.g), sa); vec3 ice = mix(vec3(.26,.54,.84), vec3(.74,.87,.96), smoothstep(.34, .60, a.g * .6 + b.r * .4)); c = mix(c, ice, an);
        float fl = .55 + .5 * smoothstep(.98, .8, lat); c = mix(c, vec3(.85,.93,1.), (1. - max(ld, max(sa, an))) * smoothstep(.45, .62, a.g + .10 * b.r - (1. - smoothstep(-.80, -.93, p.y)) * .8 - .16) * .5); // drifting sea ice near the pole
        float nl = clamp((dot(n, L) + .35) / 1.35, 0., 1.); vec3 o = c * (vec3(1.55,1.48,1.38) * nl + vec3(.16,.22,.36)); vec3 hv = normalize(L + V); o += (1. - max(ld, max(sa, an))) * vec3(.9,1.,1.1) * pow(max(dot(n, hv), 0.), 46.) * .5;
        o += sa * vec3(1.0,.42,.03) * uS * (.28 + .16 * sin(uT * 7.)); o += an * vec3(.25,.60,1.0) * uA * .22;
        vec2 cp = q * vec2(2., 1.) * 9.; float cl = smoothstep(.60, .82, a.r * .62 + tri(p + vec3(uT * .012, 0., 0.), 26.).g * .5) * (1. - .95 * max(sa, an)) * (1. - .85 * smoothstep(-.72, -.86, p.y)); o = mix(o, vec3(1.7,1.75,1.8) * (nl * .9 + .12), cl * .75);
        float fr = pow(1. - max(dot(n, V), 0.), 3.); o += vec3(.12,.50,1.25) * fr * (.3 + nl) * 1.3; gl_FragColor = vec4(o, 1.); }` })); scene.add(globe);
  const halo = new THREE.Mesh(new THREE.SphereGeometry(1.16, 96, 64), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending, vertexShader: 'varying vec3 n, v; void main(){ n = normalize(normalMatrix * normal); vec4 p = modelViewMatrix * vec4(position, 1.); v = normalize(-p.xyz); gl_Position = projectionMatrix * p; }', fragmentShader: 'varying vec3 n, v; void main(){ float k = pow(clamp(-dot(n, v) * 1.75, 0., 1.), 3.2); gl_FragColor = vec4(vec3(.10,.42,1.1) * k * .9, 1.); }' })); scene.add(halo);
  const qx = new THREE.Quaternion(), qy = new THREE.Quaternion(), X = V3(1, 0, 0), Y = V3(0, 1, 0);
  function face(lat, lon) { qx.setFromAxisAngle(X, rad(lat)); qy.setFromAxisAngle(Y, -rad(lon)); globe.quaternion.copy(qx).multiply(qy); }
  const at = (lat, lon) => V3(Math.cos(rad(lat)) * Math.sin(rad(lon)), Math.sin(rad(lat)), Math.cos(rad(lat)) * Math.cos(rad(lon))).applyQuaternion(globe.quaternion);
  return { scene, camera: cam, globe, face, at, u: un };
}

const toShape = r => new THREE.Shape(r.map(p => new THREE.Vector2(p[0], p[1])));
function slab(rings, depth, kind) {
  const sh = rings.map(toShape), g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.025, bevelOffset: -0.02, bevelSegments: 2, curveSegments: 1 }), un = { ...U, uGl: { value: 0 }, uK: { value: kind } };
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: un, vertexShader: 'varying vec3 vL, vN2, vW; void main(){ vL = position; vN2 = normalize(mat3(modelMatrix) * normal); vW = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.); }',
    fragmentShader: AIR + `uniform float uGl, uK; varying vec3 vL, vN2, vW; void main(){ vec3 n = normalize(vN2), V = normalize(cameraPosition - vW), L = normalize(vec3(-.62,.52,.62)); vec2 p = vL.xy; float top = smoothstep(${(depth * 0.6).toFixed(3)}, ${(depth + 0.02).toFixed(3)}, vL.z); vec4 a = nz(p * 2.4 + 3.), b = nz(p * 9.), f = nz(p * 30.); vec3 al;
      if (uK < .5) { n = normalize(n + top * vec3(-(a.b * .30 + b.b * .22 + f.b * .08), -(a.a * .30 + b.a * .22 + f.a * .08), 0.)); al = mix(vec3(.12,.50,.88), vec3(.70,.88,1.02), top); al = mix(al, vec3(.42,.70,.95), top * smoothstep(.50, .30, a.r) * .7); if (top < .5) al *= .8 + .35 * sin(vL.z * 60. + b.r * 5.); }
      else { float ph = (p.x * .9 + p.y * .5) * 30. + a.r * 9.; float w = pow(.5 + .5 * sin(ph), 1.6), dw = cos(ph) * .5; n = normalize(n + top * vec3(-dw * .42 * (.4 + a.g) - f.b * .10, -dw * .22 - f.a * .1, 0.)); al = mix(vec3(.62,.22,.03), vec3(.98,.47,.08), top * (.55 + .45 * w)); if (top < .5) al *= .8 + .3 * sin(vL.z * 45. + b.r * 5.); }
      float nl = max(dot(n, L), 0.); vec3 c = al * (vec3(1.65,1.55,1.4) * nl + vec3(.32,.42,.62) * .62); c += vec3(1.) * pow(max(dot(n, normalize(L + V)), 0.), 40.) * (uK < .5 ? .35 : .08); c += mix(vec3(.3,.8,1.3), vec3(1.4,.8,.2), uK) * uGl * .35; gl_FragColor = vec4(c, 1.); }` }));
  const s = new THREE.Mesh(new THREE.ShapeGeometry(sh, 1), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { a: { value: 0.5 } }, vertexShader: 'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'uniform float a; void main(){ gl_FragColor = vec4(.0,.03,.12, a); }' }));
  const G = new THREE.Group(); G.add(m); G.userData = { mesh: m, u: un, shadow: s }; return G;
}
export function makeMaps() { // both slabs at the same true scale: 1 unit = 1000 km
  const scene = new THREE.Scene(), cam = camera(36), tilt = new THREE.Group(); scene.add(tilt);
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShaderMaterial({ uniforms: U, depthWrite: false, vertexShader: 'varying vec2 p; void main(){ p = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: AIR + `varying vec2 p; void main(){ vec4 a = nz(p * .8 + uT * .08), b = nz(p.yx * 2.6 - uT * .12 + a.rg); vec3 c = mix(vec3(.004,.085,.34), vec3(.010,.26,.62), smoothstep(.25, .75, a.r * .6 + b.g * .4)); c = mix(c, vec3(.004,.03,.17), smoothstep(1.6, 4.6, p.y)); float k = smoothstep(.50, .62, a.r) * smoothstep(.52, .60, b.r); c += vec3(.12,.35,.55) * k * .5 * smoothstep(4., 1., p.y); gl_FragColor = vec4(c, 1.); }` })); sea.position.z = -0.5; tilt.add(sea);
  const ant = slab([ANT, ...ISL], 0.34, 0), sah = slab([SAH], 0.26, 1); tilt.add(ant.userData.shadow, sah.userData.shadow, ant, sah);
  return { scene, camera: cam, tilt, ant, sah };
}
