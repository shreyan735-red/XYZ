// The Sun's surface (t < 17) and Earth at night with its real rate of lightning (t > 17). One scene, one camera, two groups.
// Both bodies are analytic spheres shaded per pixel, so limbs are perfectly round. Everything is a pure function of t.
import { THREE, NOISE, TAU, PI, W, H, clamp, lerp, prog, esin, rng } from './core.js';
import { LAND } from './space_data.js';

const RAD = PI / 180, dirAt = (lon, lat) => new THREE.Vector3(Math.sin(lon * RAD) * Math.cos(lat * RAD), Math.sin(lat * RAD), Math.cos(lon * RAD) * Math.cos(lat * RAD));
const glf = v => { const s = String(+v.toFixed(5)); return /[.e]/.test(s) ? s : s + '.'; };
const FULL = 'varying vec2 vQ; void main(){ vQ = position.xy; gl_Position = vec4(position.xy, 0., 1.); }';
const fullQuad = (m, order) => { const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); q.frustumCulled = false; q.renderOrder = order; return q; };

// ====================================================================== the Sun
const ALT = 0.1, PITCH = 34.5 * RAD, SUN_FOV = 75;
const CELL = 150; // granules per solar radius (far larger than life, so they read on a phone)
// track coordinates: x = across, y = angle ahead along the flight path
const onSun = (x, a, r = 1) => new THREE.Vector3(Math.sin(x) * r, Math.cos(x) * Math.cos(a) * r, -Math.cos(x) * Math.sin(a) * r);
const SPOTS = [[-0.066, 0.196, 0.0215], [-0.024, 0.224, 0.0125], [-0.101, 0.226, 0.0105], [-0.036, 0.186, 0.0052], [-0.098, 0.186, 0.0050], [-0.006, 0.204, 0.0042], [-0.060, 0.238, 0.0070]];
const FEET = [[0.004, 0.256], [0.112, 0.290]];

function makeSun() {
  const group = new THREE.Group(), U = { uT: { value: 0 }, uO: { value: new THREE.Vector3() }, uX: { value: new THREE.Vector3() }, uY: { value: new THREE.Vector3() }, uZ: { value: new THREE.Vector3() }, uTan: { value: new THREE.Vector2(Math.tan(SUN_FOV / 2 * RAD) * W / H, Math.tan(SUN_FOV / 2 * RAD)) } };
  const surf = new THREE.ShaderMaterial({ uniforms: U, depthTest: false, depthWrite: false, vertexShader: FULL, fragmentShader: `
    uniform float uT; uniform vec3 uO, uX, uY, uZ; uniform vec2 uTan; varying vec2 vQ; ${NOISE}
    vec2 h22(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
    // granule cells: F1, F2, cell id and the vector to the cell centre
    vec4 cells(vec2 x, float sp, out vec2 toC){ vec2 n = floor(x), f = x - n; float a = 9., b = 9., id = 0.; toC = vec2(0.);
      for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 g = vec2(i, j), o = h22(n + g); vec2 r = g - f + .5 + .40 * sin(uT * sp * (.6 + .8 * o.yx) + TAU2 * o); float d = dot(r, r); if (d < a) { b = a; a = d; id = o.x; toC = r; } else if (d < b) b = d; }
      return vec4(sqrt(a), sqrt(b), id, 0.); }
    void main(){
      vec3 rd = normalize(uZ + vQ.x * uTan.x * uX + vQ.y * uTan.y * uY); float b = dot(uO, rd), c = dot(uO, uO) - 1., m = sqrt(max(dot(uO, uO) - b * b, 0.)), far = -b;
      float pxA = uTan.y * 2. / ${H}. / (1. + dot(vQ * uTan, vQ * uTan)) , h = m - 1., px = far * pxA, cover = b < 0. ? clamp(.5 - h / px, 0., 1.) : 0.; vec3 col = vec3(0.);
      if (cover > 0.) {
        float t0 = -b - sqrt(max(b * b - c, 0.)); vec3 q = normalize(uO + rd * t0); float mu = max(dot(q, -rd), .0); vec2 p = vec2(asin(q.x), atan(-q.z, q.y));
        float foot = pxA * t0 / max(mu, .02) * ${CELL}.;
        vec2 s = p * ${CELL}.; float big = fbm(vec3(p * 13., 3. + uT * .03)), mid = vnoise(vec3(s * .32, uT * .10 + 5.));
        vec2 warp = vec2(vnoise(vec3(s * 1.25, uT * .22)), vnoise(vec3(s * 1.25 + 31., uT * .22))) - .5; warp += .45 * (vec2(vnoise(vec3(s * 3.4, uT * .35 + 9.)), vnoise(vec3(s * 3.4 + 17., uT * .35))) - .5);
        // sunspots
        float best = 9., ang = 0., sid = 0.; vec2 sdir = vec2(0.); float rag = (vnoise(vec3(p * 170., 2.)) - .5) * .34 + (vnoise(vec3(p * 420., 5.)) - .5) * .12;
        ${SPOTS.map(([x, y, r], i) => `{ vec2 d = (p - vec2(${glf(x)}, ${glf(y)})) / ${glf(r)}; float l = length(d) + rag; if (l < best) { best = l; sdir = d; sid = ${i}.; } }`).join('\n')}
        float plage = exp(-max(best - 1., 0.) * 1.6);
        ${FEET.map(([x, y]) => `{ vec2 d = (p - vec2(${glf(x)}, ${glf(y)})) / .018; plage = max(plage, 1.25 * exp(-dot(d, d))); }`).join('\n')}
        vec2 tc; vec4 v = cells(s + warp * .55, .85, tc); float e1 = v.x / max(v.y, 1e-3), lane = smoothstep(.0, .42, v.y - v.x), dome = 1. - pow(e1, 1.75), life = .5 + .5 * sin(uT * (.5 + v.z) + v.z * 40.);
        float fine = vnoise(vec3(s * 2.6 + warp * 3., uT * .5)) * .6 + vnoise(vec3(s * 6.5 + warp * 5., uT * .7 + 3.)) * .4;
        // each granule is a rising dome: the sides that turn away from us are darker
        vec2 vt = normalize(vec2(rd.x, dot(rd, vec3(0., -sin(p.y), -cos(p.y)))) + 1e-5); float side = dot(tc, vt) * lane;
        float g = -.03 + dome * (.50 + .48 * lane) * (.80 + .36 * life) + (fine - .5) * .34 * (.3 + .7 * dome) + side * .30 * (1. - mu * .55);
        float keep = 1. - smoothstep(.16, .62, foot), keep2 = 1. - smoothstep(.7, 2.6, foot);
        float coarse = .42 + (mid - .5) * .55 * keep2 + (vnoise(vec3(s.x * .55, s.y * .16, uT * .16)) - .5) * .35 * smoothstep(.2, .6, foot) * keep2;
        g = mix(coarse, g + (mid - .5) * .30, keep); g += (big - .47) * .62 + plage * .16;
        // deep red lanes -> orange -> gold crowns
        vec3 cc = mix(vec3(.150, .0125, .0008), vec3(.52, .064, .0035), smoothstep(-.06, .24, g)); cc = mix(cc, vec3(1.05, .215, .0115), smoothstep(.20, .56, g)); cc = mix(cc, vec3(1.55, .46, .036), smoothstep(.50, .88, g)); cc = mix(cc, vec3(2.15, .92, .135), smoothstep(.82, 1.22, g));
        if (best < 1.25) { float an = atan(sdir.y, sdir.x), l = best;
          float fil = vnoise(vec3(cos(an) * 7., sin(an) * 7., l * 1.1 - uT * .16 + sid * 7.)) * .6 + vnoise(vec3(cos(an) * 17., sin(an) * 17., l * 2.2 - uT * .22 + sid * 3.)) * .5;
          vec3 pen = mix(vec3(.42, .050, .003), vec3(1.55, .48, .042), smoothstep(.26, .74, fil + (l - .70) * .6)); vec3 umb = vec3(.034, .0042, .0008) + vec3(.11, .013, .001) * smoothstep(.45, .9, vnoise(vec3(p * 900., uT * .4)));
          vec3 sc = mix(umb, pen, smoothstep(.40, .54, l + (fil - .5) * .10)); cc = mix(sc, cc, smoothstep(.90, 1.12, l + (fil - .5) * .14)); }
        float ld = mix(.30, 1.06, pow(mu, .55)); cc *= vec3(ld, ld * mix(.62, 1., pow(mu, .5)), ld * mix(.4, 1., mu));
        cc += vec3(.95, .17, .014) * exp(-mu * 13.) * (.55 + .5 * big); // chromosphere seen edge-on
        col = cc * mix(1., .72, smoothstep(-.55, -1., vQ.y));
      }
      if (cover < 1.) { float e = max(h, 0.); vec3 lp = normalize(uO + rd * far); float an = asin(lp.x) * 1.; 
        float n1 = vnoise(vec3(an * 60., 1., uT * .25)), n2 = vnoise(vec3(an * 420. + e * 260. * (n1 - .5), 4., uT * .7)), n3 = vnoise(vec3(an * 1100. + e * 900. * (n1 - .5), 8., uT * 1.1));
        float hs = .0009 + .0016 * n2 * n2 + .0010 * n3 * n3 + .0008 * n1; float spic = exp(-e / hs);
        vec3 sky = vec3(1.7, .34, .03) * spic + vec3(.34, .052, .005) * exp(-e * 110.) * (.7 + .6 * n1) + vec3(.050, .012, .004) * exp(-e * 26.) + vec3(.006, .0035, .010);
        col = mix(sky, col, cover); }
      gl_FragColor = vec4(col, 1.);
    }`.replace(/TAU2/g, '6.2831853') });
  group.add(fullQuad(surf, 0));

  // faint stars above the limb
  { const r = rng(5), n = 420, pos = new Float32Array(n * 3), dat = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const az = (r() - 0.5) * 1.5, el = -0.38 + r() * 0.75; pos.set([Math.sin(az) * Math.cos(el) * 5, Math.sin(el) * 5, -Math.cos(az) * Math.cos(el) * 5], i * 3); const big = Math.pow(r(), 9); dat.set([2 + 2.2 * r() + 4 * big, 0.10 + 0.32 * r() + 0.5 * big, r() * TAU], i * 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('dat', new THREE.BufferAttribute(dat, 3));
    const m = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: U.uT, uO: U.uO, uS: { value: window.SCALE || 1 } },
      vertexShader: `uniform float uT, uS; uniform vec3 uO; attribute vec3 dat; varying float vB; void main(){ vec3 d = normalize(position); float up0 = uO.y / length(uO), a = atan(-uO.z, uO.y); d = vec3(d.x, d.y * cos(a) - (-d.z) * sin(a), -(d.y * sin(a) + (-d.z) * cos(a)));
        float b = dot(uO, d), m = sqrt(dot(uO, uO) - b * b); vB = dat.y * (.8 + .2 * sin(uT * 1.7 + dat.z)) * smoothstep(1.004, 1.03, b < 0. ? m : 2.); gl_Position = projectionMatrix * viewMatrix * vec4(uO + d * 5., 1.); gl_PointSize = max(dat.x * uS, 1.4); }`,
      fragmentShader: 'varying float vB; void main(){ float r = length(gl_PointCoord * 2. - 1.); gl_FragColor = vec4(vec3(1., .93, .86) * vB * exp(-r * r * 4.) * step(r, 1.), 1.); }' });
    const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = 1; group.add(p); }

  // prominences: hundreds of glowing plasma threads that follow magnetic loops, drawn as camera-facing ribbons
  const M = 56, P = [], T = [], D = [], E = [], idx = [], r = rng(41), a = new THREE.Vector3(), v = [];
  const thread = (f, wd, br, wob) => { // f(s) -> point; wd half-width, br brightness
    const base = P.length / 3, ph = r() * TAU, sp = 0.6 + r() * 0.8; for (let i = 0; i <= M; i++) v[i] = f(i / M);
    for (let i = 0; i <= M; i++) { a.copy(v[Math.min(M, i + 1)]).sub(v[Math.max(0, i - 1)]).normalize(); for (const s of [-1, 1]) { P.push(v[i].x, v[i].y, v[i].z); T.push(a.x, a.y, a.z); D.push(i / M, s, ph, sp); E.push(wd, br, wob); } }
    for (let i = 0; i < M; i++) { const k = base + i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  };
  const loop = (A, B, hgt, n, fat, o = {}) => {
    const up = onSun((A[0] + B[0]) / 2, (A[1] + B[1]) / 2), pa = onSun(...A), pb = onSun(...B), ax = pb.clone().sub(pa), L = ax.length(); ax.normalize(); const sd = new THREE.Vector3().crossVectors(up, ax).normalize();
    for (let i = 0; i < n; i++) {
      const q = Math.sqrt(r()), th = r() * TAU, wide = i < 4, tw = (o.twist ?? 1.5) * (0.8 + 0.4 * r()), k1 = r() * 9, lean = o.lean ?? 0.1, hh = hgt * (1 + (r() - 0.5) * 0.07), cut = r() < 0.4 && !wide ? 0.25 + r() * 0.5 : 0;
      const f0 = s => { const phi = PI * s, sn = Math.sin(phi), c = -Math.cos(phi), open = wide ? 0 : fat * (0.18 + 0.82 * Math.pow(sn, 0.8)) * q * (1 + 0.18 * Math.sin(s * 11 + k1)), ang = th + tw * (s - 0.5) * PI;
        const rad = Math.cos(ang) * open, lat = Math.sin(ang) * open, H1 = Math.pow(sn, 0.86);
        return new THREE.Vector3().copy(pa).lerp(pb, 0.5).addScaledVector(ax, c * (L / 2) * (1 + 0.16 * sn) + c * rad).addScaledVector(up, H1 * hh + (0.35 + 0.65 * sn) * rad + (wide ? 0 : 0.0006) * Math.sin(s * 23 + k1)).addScaledVector(sd, lat + lean * hgt * sn * sn + (wide ? 0 : 0.0007) * Math.sin(s * 17 + k1 * 2)); };
      const s0 = cut ? r() * (1 - cut) : 0, f = cut ? s => f0(s0 + s * cut) : f0;
      if (wide) thread(f, fat * (0.35 + 0.30 * i / 3), 0.040 * (o.gain ?? 1), 0); else thread(f, 0.00042 + 0.00075 * Math.pow(r(), 2), (0.022 + 0.26 * Math.pow(r(), 5)) * (o.gain ?? 1) * (cut ? 1.2 : 1), 1);
    }
    // plasma that drains down from the arch as fine falling curtains
    for (let i = 0; i < (o.rain ?? 0); i++) { const s1 = 0.2 + r() * 0.6, phi = PI * s1, top = Math.pow(Math.sin(phi), 0.86) * hgt * (0.94 + 0.08 * r()), len = top * (0.25 + 0.6 * r()), x0 = -Math.cos(phi) * L / 2, z0 = (r() - 0.5) * fat, k = r() * 9, sw = (r() - 0.5) * 0.006;
      thread(s => new THREE.Vector3().copy(pa).lerp(pb, 0.5).addScaledVector(ax, x0 + sw * s * s + 0.0008 * Math.sin(s * 9 + k)).addScaledVector(up, top - len * s).addScaledVector(sd, z0 + (o.lean ?? 0.1) * hgt), 0.0004 + 0.0005 * r(), 0.10 + 0.16 * r(), 0.8); }
  };
  loop(FEET[0], FEET[1], 0.040, 240, 0.0150, { twist: 1.15, lean: 0.16, rain: 60 });
  loop([0.022, 0.268], [0.074, 0.282], 0.021, 40, 0.005, { gain: 0.9, twist: 1.2, lean: 0.3 });
  loop([-0.190, 0.352], [-0.128, 0.340], 0.024, 60, 0.0060, { gain: 0.9, lean: -0.2 });
  loop([-0.098, 0.222], [-0.030, 0.226], 0.0155, 38, 0.0034, { gain: 0.8, lean: 0.35 });
  loop([0.175, 0.372], [0.235, 0.385], 0.020, 44, 0.006, { gain: 0.7 });
  const g = new THREE.BufferGeometry(), at = (n, arr, k) => g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(arr), k)); at('position', P, 3); at('tan', T, 3); at('dat', D, 4); at('ext', E, 3); g.setIndex(idx);
  const pm = new THREE.ShaderMaterial({ uniforms: { uT: U.uT, uO: U.uO }, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: `uniform float uT; uniform vec3 uO; attribute vec3 tan, ext; attribute vec4 dat; varying vec4 vD; varying vec3 vW, vE;
      void main(){ vec3 p = position; float s = dat.x, e = sin(3.14159 * s); vec3 k = p * 95.; p += .00075 * ext.z * e * vec3(sin(k.y + uT * 1.1 + dat.z), sin(k.x * 1.3 + uT * .9 + dat.z * 2.), sin(k.y * .8 - uT * .8)); p += normalize(p) * .0011 * e * sin(uT * .8 + p.x * 40.);
        vec3 sd = normalize(cross(tan, uO - p)); float w = max(ext.x, 0.); p += sd * dat.y * w * 1.7; vD = dat; vE = ext; vW = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
    fragmentShader: `uniform float uT; uniform vec3 uO; varying vec4 vD; varying vec3 vW, vE; ${NOISE}
      void main(){ vec3 d = vW - uO; float L = length(d); d /= L; float b = dot(uO, d), c = dot(uO, uO) - 1., q = b * b - c; if (q > 0. && -b - sqrt(q) < L - .012 && length(vW) < 1.02) { if (-b - sqrt(q) < L - .03) discard; }
        float alt = length(vW) - 1.; float x = vD.y, wide = step(.004, vE.x), prof = mix(exp(-x * x * 3.6), exp(-x * x * 3.2) - .04, wide);
        float fl = vnoise(vec3(vD.x * 13. - uT * vD.w * 1.1, vD.z * 9., 1.)), f2 = vnoise(vec3(vD.x * 40. - uT * vD.w * 2.2, vD.z * 5., 7.)); float br = mix(.18 + 1.5 * smoothstep(.28, .80, fl * .68 + f2 * .32), 1., wide);
        br *= smoothstep(-.0015, .004, alt) * smoothstep(0., .04, vD.x) * smoothstep(1., .96, vD.x); vec3 c0 = mix(vec3(1.9, .30, .018), vec3(2.7, .92, .12), clamp(br * prof - .45, 0., 1.)); gl_FragColor = vec4(c0 * br * max(prof, 0.) * vE.y, 1.); }` });
  const mesh = new THREE.Mesh(g, pm); mesh.frustumCulled = false; mesh.renderOrder = 2; group.add(mesh);

  return { group, update(t, cam) {
    U.uT.value = t; const k = t - 8.2, ang = 0.0125 * k + 0.0006 * k * k, x = 0.004 * Math.sin(k * 0.7 + 0.4), alt = ALT + 0.002 * Math.sin(k * 0.8), up = onSun(x, ang), fw = new THREE.Vector3(0, -Math.sin(ang), -Math.cos(ang));
    cam.position.copy(up).multiplyScalar(1 + alt); cam.fov = SUN_FOV; cam.near = 0.01; cam.far = 12; cam.up.copy(up).applyAxisAngle(fw, 0.022 * Math.sin(k * 0.55 - 0.9));
    cam.lookAt(cam.position.clone().addScaledVector(fw, Math.cos(PITCH)).addScaledVector(up, -Math.sin(PITCH))); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    U.uO.value.copy(cam.position); cam.matrixWorld.extractBasis(U.uX.value, U.uY.value, U.uZ.value); U.uZ.value.negate();
  } };
}

// ====================================================================== Earth at night
const TW = 4096, TH = 2048, X = lon => (lon + 180) / 360 * TW, Y = lat => (90 - lat) / 180 * TH, DEG = TW / 360;
const canvas = (w = TW, h = TH) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const c = cv.getContext('2d', { willReadFrequently: true }); c.fillStyle = '#000'; c.fillRect(0, 0, w, h); return c; };
// lon, lat, size (about millions of people in the urban area)
const CITIES = `31.2,30,21 31,30.9,5 29.9,31.2,6 32.3,31.2,2 31.7,26.6,1 32.6,25.7,1.4 32.9,24.1,1 32.5,15.6,6 38.7,9,5 36.8,-1.3,5 39.7,-4,1.3 32.6,.3,3.6 30.1,-1.9,1.3 39.3,-6.8,6 15.3,-4.3,14 27.5,-11.7,2.6 28.3,-15.4,2.8 31,-17.8,2 28,-26.2,10 28.2,-25.7,3 31,-29.9,3.4 18.5,-33.9,4.5 25.6,-33.9,1.2 32.6,-25.9,2 13.2,-8.8,8 47.5,-18.9,3 3.4,6.5,15 3.9,7.4,3.6 7.5,9.1,3.6 8.5,12,4 7,4.8,3 5.6,6.3,1.8 9.7,4,3.6 11.5,3.9,3.6 -.2,5.6,4 -1.6,6.7,3.2 -4,5.3,5 -8,12.6,2.8 -1.5,12.4,2.6 2.1,13.5,1.3 -17.4,14.7,3.2 -13.7,9.5,2 -10.8,6.3,1.4 -13.2,8.5,1.2 1.2,6.1,1.8 2.4,6.4,1.4 9.4,.4,.9 -7.6,33.6,3.8 -6.8,34,2 -8,31.6,1.2 -5,34,1.2 3,36.8,4 -.6,35.7,1.5 10.2,36.8,2.4 13.2,32.9,2 20.1,32.1,.9 -15.9,18.1,1 45.3,2,2.2 44.1,9.6,.8 43.1,11.6,.8 44.2,15.4,3 45,12.8,1
34.8,32.1,4 35.2,31.8,1.5 35.9,32,3 35.5,33.9,2.2 36.3,33.5,2.4 37.2,36.2,2 44.4,33.3,7 47.8,30.5,1.6 43.1,36.3,1.5 48,29.4,3 46.7,24.7,7 39.2,21.5,4.5 39.8,21.4,2 50.1,26.4,2.2 51.5,25.3,2.2 55.3,25.2,5 54.4,24.5,2 58.4,23.6,1.4 51.4,35.7,13 59.6,36.3,3.2 51.7,32.7,2 52.5,29.6,1.6 46.3,38.1,1.6 29,41,15 32.9,39.9,5 27.1,38.4,3 30.7,36.9,1.3 35.3,37,1.8 37.4,37.1,1.8 44.8,41.7,1.2 49.9,40.4,2.6 44.5,40.2,1.1 69.2,34.5,4.4 67,24.9,15 74.3,31.5,12 73.1,33.6,4 73.1,31.4,3 71.5,30.2,1.8 68.4,25.4,1.7
77.2,28.6,29 72.9,19.1,21 88.4,22.6,15 80.3,13.1,11 77.6,13,12 78.5,17.4,10 72.6,23,8 73.9,18.5,6.6 72.8,21.2,6.5 75.8,26.9,3.8 80.9,26.8,3.6 80.3,26.5,3 79.1,21.1,2.8 75.9,22.7,2.8 77.4,23.3,2.2 85.1,25.6,2.4 83,25.3,1.6 76.3,10,3 77,11,2.6 78.1,9.9,1.6 83.3,17.7,2.1 80.6,16.5,2 85.8,20.3,1.2 91.7,26.1,1.1 74.9,31.6,1.4 75.8,30.9,1.8 78,27.2,1.8 73.2,22.3,2.1 76.9,8.5,1.6 90.4,23.8,21 91.8,22.3,5 79.9,6.9,2.4 85.3,27.7,1.5 96.2,16.8,5.3 96.1,21.9,1.4
100.5,13.8,11 101.7,3.1,8 100.3,5.4,1.6 103.8,1.3,6 98.7,3.6,2.8 104.8,-3,1.6 106.8,-6.2,31 107.6,-6.9,6 110.4,-7,2.4 112.7,-7.3,6 110.4,-7.8,1.8 112.6,-8,1.4 119.4,-5.1,1.6 115.2,-8.7,1.2 116.8,-1.3,.8 114.6,-3.3,.7 109.3,0,.7 106.7,10.8,9 105.8,21,8 108.2,16.1,1.2 104.9,11.6,2.1 102.6,18,1 121,14.6,14 123.9,10.3,2.6 125.6,7.1,1.8 110.3,1.5,.6 116.1,6,.5 114.9,4.9,.4
114.1,22.4,8 113.3,23.1,14 114.1,22.6,13 113.1,23,8 116.7,23.4,2 121.5,31.2,27 120.6,31.3,6 118.8,32.1,9 120.2,30.3,8 121.5,29.9,4 119.3,26.1,4 118.1,24.5,4 116.4,39.9,20 117.2,39.1,13 114.5,38,4 112.5,37.9,4 113.7,34.8,6 117,36.7,5 120.4,36.1,6 121.6,38.9,5 123.4,41.8,7 125.3,43.9,4 126.6,45.8,5 114.3,30.6,9 113,28.2,5 115.9,28.7,3 117.3,31.9,4 104.1,30.7,9 106.6,29.6,9 102.7,25,4 108.9,34.3,8 103.8,36.1,2.6 108.4,22.8,3 110.3,20,2 121.5,25,7 120.3,22.6,3 127,37.6,24 129.1,35.2,3.5 128.6,35.9,2.5 125.8,39,2.5 139.7,35.7,36 135.5,34.7,18 136.9,35.2,9 130.4,33.6,5 132.5,34.4,2 141.3,43.1,2.4 140.9,38.3,2
-.1,51.5,13 -1.9,52.5,3.5 -2.2,53.5,3.6 -1.5,53.8,2.4 -4.3,55.9,1.6 -3.2,55.9,.8 -1.6,55,1 -3.2,51.5,.9 -6.3,53.3,1.6 2.3,48.9,11 4.8,45.8,2 5.4,43.3,1.8 1.4,43.6,1.2 -.6,44.8,1 3.1,50.6,1.6 7.3,43.7,1 4.4,50.8,2.4 4.4,51.2,1.2 4.9,52.4,2.6 4.5,51.9,2 6.9,51.3,6 7.5,51.5,3 6.9,50.9,2.4 8.7,50.1,2.8 9.2,48.8,2.4 11.6,48.1,2.6 10,53.6,2.8 13.4,52.5,4.4 12.4,51.3,1.1 13.7,51,1 9.7,52.4,1.2 8.5,47.4,1.6 6.1,46.2,.7 16.4,48.2,2.6 14.4,50.1,1.8 19,47.5,2.4 21,52.2,2.6 19,50.3,2.8 19.9,50.1,1 17,51.1,.9 18.6,54.4,1 9.2,45.5,5 7.7,45.1,1.8 11.3,44.5,.9 12.5,41.9,4 14.3,40.9,4 13.4,38.1,1 15.1,37.5,.9 12.3,45.5,1 11.3,43.8,.8 16.9,41.1,.8 -3.7,40.4,6 2.2,41.4,5 -.4,39.5,1.6 -6,37.4,1.3 -4.4,36.7,1 -2.9,43.3,1 -9.1,38.7,2.8 -8.6,41.2,1.7 23.7,38,3.6 22.9,40.6,1 23.3,42.7,1.3 26.1,44.4,2 20.5,44.8,1.4 16,45.8,.8 18.1,59.3,2 12.6,55.7,1.9 10.7,59.9,1.2 12,57.7,.8 25,60.2,1.4 24.8,59.4,.5 24.1,56.9,.7 25.3,54.7,.6 27.6,53.9,2 30.5,50.4,3 36.2,50,1.5 30.7,46.5,1 35,48.5,1.2 37.8,48,1.2 37.6,55.8,17 30.3,59.9,5.4 44,56.3,1.3 49.1,55.8,1.3 50.1,53.2,1.2 44.5,48.7,1 39.7,47.2,1.2 39,45,1.1 56,54.7,1.1 60.6,56.8,1.5 61.4,55.2,1.2 73.4,55,1.2 82.9,55,1.6 69.2,41.3,3 76.9,43.2,2 71.4,51.2,1.2 74.6,42.9,1
-46.6,-23.6,22 -47.1,-22.9,3.2 -46.3,-24,1.8 -43.2,-22.9,13 -43.9,-19.9,6 -47.9,-15.8,4.6 -49.3,-16.7,2.6 -38.5,-13,4 -34.9,-8.1,4 -38.5,-3.7,4 -35.2,-5.8,1.4 -35.7,-9.6,1.2 -34.9,-7.1,1.1 -44.3,-2.5,1.4 -42.8,-5.1,1 -48.5,-1.4,2.3 -60,-3.1,2.1 -49.3,-25.4,3.7 -51.2,-30,4.2 -48.5,-27.6,1.2 -40.3,-20.3,1.9 -58.4,-34.6,15 -64.2,-31.4,1.6 -60.7,-33,1.4 -56.2,-34.9,1.8 -57.6,-25.3,3.2 -70.7,-33.5,6.8 -68.1,-16.5,1.9 -63.2,-17.8,1.7 -77,-12,10.7 -79.9,-2.2,3 -78.5,-.2,2 -74.1,4.7,10.7 -75.6,6.2,4 -76.5,3.4,2.8 -74.8,11,2.2 -66.9,10.5,3 -71.6,10.6,2.2 -68,10.2,1.8 -58.2,6.8,.4 -55.2,5.8,.3 -52.3,4.9,.1 -61.5,10.6,.6 -67.8,-10,.4 -63.9,-8.8,.5 -54.7,-2.4,.3
-74,40.7,19 -75.2,40,6 -71.1,42.4,5 -77,38.9,6.3 -76.6,39.3,2.8 -80.2,25.8,6.2 -81.4,28.5,2.6 -82.5,28,3 -84.4,33.7,6 -80.8,35.2,2.6 -78.6,35.8,2 -87.6,41.9,9.5 -83,42.3,4.3 -79.4,43.7,6.4 -73.6,45.5,4.3 -75.7,45.4,1.4 -81.7,41.5,2 -80,40.4,2.3 -83,40,2 -86.2,39.8,2 -90.2,38.6,2.8 -93.3,45,3.6 -95.4,29.8,7 -96.8,32.8,7.6 -90.1,30,1.3 -86.8,36.2,1.9 -99.1,19.4,22 -82.4,23.1,2.1 -69.9,18.5,3.4 -72.3,18.6,2.8 -66.1,18.4,2.4 -76.8,18,1.2 -90.5,14.6,3 -84.1,9.9,1.4 -79.5,9,1.9 115.9,-32,2 151.2,-33.9,5 145,-37.8,5 153,-27.5,2.5 138.6,-34.9,1.3 130.8,-12.5,.2 147.2,-9.4,.4`.split(/\s+/).map(s => s.split(',').map(Number));
// populated countryside: lon, lat, half-width, half-height, lights, strength
const RURAL = [[80, 27, 9, 3, 1500, .5], [76, 30, 3.5, 2, 420, .55], [77, 14, 4.5, 6.5, 1000, .46], [74.5, 21, 4.5, 4, 560, .42], [90, 24, 2.4, 2.2, 340, .4], [72.5, 31, 3, 3, 330, .45], [115.5, 34, 5.5, 4.6, 1300, .46], [118, 30, 4, 3.5, 540, .45], [113, 24, 4, 2.5, 360, .42], [110.5, -7.3, 4.6, .8, 460, .5], [101, 14.5, 3, 4, 330, .4], [106, 10.4, 1.6, 1.2, 150, .42], [106, 20.6, 1.3, 1, 130, .42], [127.5, 36.3, 1.4, 1.6, 160, .5], [137, 35.5, 5, 2, 320, .5],
  [6, 50.5, 5, 2.6, 900, .5], [2, 47, 4, 3, 420, .36], [-1.6, 52.6, 1.9, 2.2, 340, .5], [11, 45.2, 3, .8, 300, .52], [13, 42, 3, 3, 260, .4], [17, 40.5, 1.4, 1, 90, .4], [-4, 39.5, 4.5, 3, 330, .36], [-8.5, 40, .7, 2, 100, .45], [11, 51, 3.5, 2.6, 380, .4], [18, 50.5, 4, 2.4, 380, .38], [21, 46, 5, 2.6, 300, .32], [31, 49.5, 6, 2.4, 280, .3], [40, 54, 8, 3.5, 360, .3], [24, 39.5, 2.5, 2, 130, .36], [32, 39, 5.5, 1.9, 260, .36], [14, 57, 2.4, 2.6, 130, .32],
  [31, 30.8, .9, .65, 330, .75], [35.3, 32.3, .6, 1.5, 120, .55], [44.5, 33, 2, 3, 150, .36], [52, 34.5, 5, 3, 170, .34], [49.5, 26, 2.4, 1.8, 110, .5], [55, 25, 1.4, .6, 90, .6], [44.3, 15, 1.2, 1.6, 80, .3], [3.5, 35.8, 6.5, .8, 230, .4], [-6.8, 33.3, 2, 1.6, 120, .4], [10.2, 35.7, .8, 1.5, 70, .42], [5.6, 7, 2.6, 1.6, 330, .42], [8, 11.5, 2.6, 1.6, 130, .32], [-1, 6.6, 2, 1.4, 140, .36], [-16, 14.4, 1.2, .8, 40, .32], [38.6, 8.8, 2, 2.2, 90, .28], [35.6, 0, 2.2, 1.2, 120, .34], [30.6, -1.4, 1.2, 1.8, 90, .3], [28.2, -26.3, 1.7, .9, 230, .6], [31, -29.6, .9, 1, 80, .42], [27.8, -12.6, .8, .8, 50, .36], [30, -19, 2, 2, 60, .26],
  [-47.5, -22.3, 3, 1.6, 420, .5], [-44, -20.5, 3, 1.8, 210, .4], [-36, -8, 1.4, 4, 230, .42], [-39, -4.5, 2.6, 1.6, 110, .36], [-52, -28, 3, 3, 260, .36], [-60, -34, 3.4, 2.4, 200, .36], [-49.5, -16.5, 2.4, 2, 110, .36], [-74.5, 6, 1.6, 3.6, 190, .4], [-67.5, 10.2, 3, .5, 120, .5], [-78, 37.8, 4.5, 4, 620, .5], [-84, 39, 5, 4, 620, .46], [-82, 29, 1.6, 2.4, 170, .5]];
const LINES = [[[32.9, 24.1], [32.7, 25.6], [32.2, 26.1], [31.6, 26.6], [30.8, 28], [31.1, 29], [31.2, 30]], [[32.5, 15.6], [33.5, 14.4], [33.6, 13.6]], [[46.7, 24.7], [48.5, 25.5], [50, 26.3]], [[37.6, 55.8], [35.5, 57.5], [30.3, 59.9]], [[37.6, 55.8], [44, 56.3], [49.1, 55.8], [56, 54.7], [61.4, 55.2]], [[-10, 31], [-7.6, 33.6], [-5.8, 35.7]]];

// thunderstorm clusters: lon, lat, spread (degrees), share of the world's flashes. Congo basin, Amazon and the Maritime Continent lead, as in satellite counts.
const STORMS = [[27.5, -1.5, 3.4, 7.5], [22, 2.5, 3.2, 5.5], [17.5, -3, 2.8, 4.5], [25.5, -7, 3, 4.5], [30.5, 4, 2.4, 3], [13, 4.6, 2.2, 3.2], [32.8, -8, 2.2, 2.2], [20, -10.5, 2.6, 2.6], [8, 8.6, 2.2, 2.6], [-1.5, 9.5, 2.1, 2], [-9.5, 8.8, 1.9, 1.6], [35, -14, 2.2, 1.5], [46.6, -18, 1.8, 1.5], [37.5, 7, 1.8, 1.2], [28.5, -24.5, 2, 1.2],
  [-62, -4.5, 3.4, 4.2], [-55.5, -7.5, 3, 3.4], [-67.5, -1, 2.8, 2.8], [-60.5, 2.5, 2.2, 1.6], [-50, -3.5, 2.4, 2.2], [-48.5, -11.5, 2.6, 2], [-56, -15.5, 2.6, 2], [-71.7, 9.4, 1.3, 2.4], [-74.8, 5.5, 1.9, 1.6], [-58, -26.5, 2.8, 2.6], [-51.5, -20.5, 2, 1.2], [-43.5, -7.5, 1.9, 1],
  [101.6, .5, 2.4, 2.8], [113.8, .8, 2.8, 3.2], [102, 4.4, 1.6, 1.8], [107.3, -6.7, 1.4, 1.6], [120.6, -2, 2, 1.6], [104, -3.2, 1.8, 1.4], [122.5, 8, 2, 1.4], [138, -4.6, 2.4, 1.6], [100, 16.5, 1.8, .9], [91.5, 25, 2, 1.4], [77, 10.6, 1.5, 1], [84.5, 21.5, 1.9, .8], [131.5, -14, 2, 1.2], [128, -17.5, 2, .8],
  [-81.5, 27.5, 1.6, 1.2], [-94, 32, 2.4, 1.6], [-101, 21, 2.4, 1.4], [14.5, 41.5, 1.3, .5], [-24, 4, 2.4, .5], [70, -5, 2.6, .45], [58, -9, 2.2, .35], [-32, -2.5, 2, .3], [87, 3, 2.2, .35], [5, -1, 1.8, .35]];
const SWIRLS = [[-26, 48, .24, 1.15], [18, 64, .17, 1.0], [-14, -47, .24, -1.2], [32, -51, .21, -1.1], [70, -45, .23, -1.2], [98, -49, .2, -1.0], [-44, -45, .2, -1.0], [-52, 41, .18, 1.0], [60, 57, .18, .9], [63, -16.5, .085, -1.9]]; // rotating weather systems: lon, lat, radius, turns

function bakeEarth() {
  const r = rng(2024), c = canvas(), path = new Path2D(); for (const ring of LAND) { ring.forEach(([x, y], i) => (i ? path.lineTo(X(x), Y(y)) : path.moveTo(X(x), Y(y)))); path.closePath(); }
  c.fillStyle = '#fff'; c.fill(path, 'evenodd'); c.fillStyle = '#000'; for (const [x, y, a, b, rot] of [[33, -1, 1.15, 1.25, 0], [29.6, -6.2, .28, 2.9, .12], [34.6, -12.1, .27, 2.6, 0], [30.9, 1.7, .3, .75, -.7], [36.1, 3.6, .16, 1.2, .1], [14.2, 13.1, .35, .4, 0], [31.8, 23, .16, 1, -.4], [-84, 43.4, 0, 0, 0], [28.4, -17, .2, 1.1, -1], [31.5, 61, .9, .8, 0], [35.4, 61.8, .5, .9, .3], [59.5, 45, .7, .9, 0]]) { c.beginPath(); c.ellipse(X(x), Y(y), Math.max(a, .01) * DEG, Math.max(b, .01) * DEG, rot, 0, TAU); c.fill(); }
  const land = c.getImageData(0, 0, TW, TH).data, onLand = (lon, lat) => land[(Math.floor(clamp(Y(lat), 0, TH - 1)) * TW + Math.floor((X(lon) + TW) % TW)) * 4] > 127;
  const sm = canvas(1024, 512); sm.filter = 'blur(5px)'; sm.scale(0.25, 0.25); sm.fillStyle = '#fff'; sm.fill(path, 'evenodd'); const coast = sm.getImageData(0, 0, 1024, 512).data;
  // dry land (pale) and moist land (dark)
  const dr = canvas(1024, 512); dr.filter = 'blur(9px)'; dr.scale(1024 / 360, 512 / 180); dr.translate(180, 90); dr.fillStyle = '#fff'; for (const [x, y, a, b] of [[4, 23, 21, 7.5], [24, 24, 12, 7], [46, 23, 11, 8], [57, 32, 7, 5], [66, 28, 5, 4], [71, 26, 4, 3], [64, 42, 10, 4], [88, 40, 12, 4], [103, 42, 9, 3.5], [20, -23, 6, 6], [15, -22, 2.4, 9], [44, 7, 5, 5], [134, -25, 14, 7], [-69.5, -22, 2, 9], [-69, -43, 3, 8], [-40, -8.5, 3.4, 3]]) { dr.beginPath(); dr.ellipse(x, -y, a, b, 0, 0, TAU); dr.fill(); } const dry = dr.getImageData(0, 0, 1024, 512).data;
  // city lights
  const L = canvas(); L.globalCompositeOperation = 'lighter'; const dot = (lon, lat, rad, a) => { const x = X(lon), y = Y(lat), sx = 1 / Math.max(.35, Math.cos(lat * RAD)); L.save(); L.translate(x, y); L.scale(sx, 1); if (rad < 1.5) { L.fillStyle = `rgba(255,255,255,${Math.min(1, a)})`; L.fillRect(-rad, -rad, rad * 2, rad * 2); } else { const g = L.createRadialGradient(0, 0, 0, 0, 0, rad); g.addColorStop(0, `rgba(255,255,255,${Math.min(1, a)})`); g.addColorStop(.35, `rgba(255,255,255,${Math.min(1, a) * .42})`); g.addColorStop(1, 'rgba(255,255,255,0)'); L.fillStyle = g; L.fillRect(-rad, -rad, rad * 2, rad * 2); } L.restore(); };
  for (const [lon, lat, p] of CITIES) { const k = Math.pow(p, .42); dot(lon, lat, 1.7 + k * 1.9, .55 + .12 * k); dot(lon, lat, 4 + k * 4.6, .10 + .025 * k); const n = Math.round(6 + 15 * k); for (let i = 0; i < n; i++) { const d = (.14 + 1.1 * Math.pow(r(), 1.9)) * (.35 + .33 * k), a = r() * TAU; dot(lon + Math.cos(a) * d / Math.cos(lat * RAD), lat + Math.sin(a) * d, .6 + .9 * r(), .16 + .55 * r() * r()); } }
  for (const [x, y, a, b, n, s] of RURAL) for (let i = 0; i < n; i++) { const q = Math.pow(r(), .62), t = r() * TAU, lon = x + Math.cos(t) * a * q * 1.15, lat = y + Math.sin(t) * b * q * 1.15; if (onLand(lon, lat)) dot(lon, lat, .55 + .8 * r() * r(), s * (.18 + .95 * Math.pow(r(), 2.6))); }
  for (const ln of LINES) for (let j = 1; j < ln.length; j++) { const [x0, y0] = ln[j - 1], [x1, y1] = ln[j], n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 16); for (let i = 0; i < n; i++) { const k = i / n; { const nile = x0 > 30 && x0 < 34 && y0 < 32 ? 1 : 0; if (nile || r() < .22) dot(lerp(x0, x1, k) + (r() - .5) * (nile ? .16 : .9), lerp(y0, y1, k) + (r() - .5) * (nile ? .12 : .5), .6 + .7 * r(), .15 + .4 * r()); }; } }
  const lights = L.getImageData(0, 0, TW, TH).data;
  // storm cells: each cluster is a heap of convective towers; the flashes later pick from the very same towers
  const S = canvas(1024, 512); S.globalCompositeOperation = 'lighter'; const cells = [], q4 = 1024 / 360;
  STORMS.forEach(([lon, lat, sp, w0], id) => { const wt = w0 * (lon > -20 && lon < 50 ? .74 : lon < -58 || lon > 100 ? 1.35 : 1); const n = Math.round(5 + sp * 3.2), list = []; for (let i = 0; i < n; i++) { const a = r() * TAU, d = sp * Math.pow(r(), .7), x = lon + Math.cos(a) * d * 1.15, y = lat + Math.sin(a) * d * .85, R = (.55 + .95 * r()) * (.55 + .2 * sp), gx = (x + 180) * q4, gy = (90 - y) * q4, rr = R * q4 * 1.55, g = S.createRadialGradient(gx, gy, 0, gx, gy, rr); g.addColorStop(0, 'rgba(255,255,255,.80)'); g.addColorStop(.5, 'rgba(255,255,255,.36)'); g.addColorStop(1, 'rgba(255,255,255,0)'); S.fillStyle = g; S.beginPath(); S.arc(gx, gy, rr, 0, TAU); S.fill(); list.push([x, y, onLand(x, y) ? 1 : .22]); }
    for (let i = 0; i < 9; i++) { const a = r() * TAU, d = sp * (1 + 1.5 * r()), R = .28 + .42 * r(), gx = (lon + Math.cos(a) * d * 1.2 + 180) * q4, gy = (90 - lat - Math.sin(a) * d * .8) * q4, rr = R * q4 * 1.7, g = S.createRadialGradient(gx, gy, 0, gx, gy, rr); g.addColorStop(0, 'rgba(255,255,255,.85)'); g.addColorStop(1, 'rgba(255,255,255,0)'); S.fillStyle = g; S.beginPath(); S.arc(gx, gy, rr, 0, TAU); S.fill(); } const tot = list.reduce((s, c) => s + c[2], 0); list.forEach(c => cells.push({ lon: c[0], lat: c[1], id, w: wt * c[2] / tot })); });
  const storm = S.getImageData(0, 0, 1024, 512).data;
  const tex = (data, w, h, mip = true) => { const t = new THREE.DataTexture(data, w, h); t.wrapS = THREE.RepeatWrapping; t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = mip; t.anisotropy = mip ? 4 : 1; t.needsUpdate = true; return t; };
  const map = new Uint8Array(TW * TH * 4), aux = new Uint8Array(1024 * 512 * 4); // R land, G city light; aux: R coast distance, G dryness, B storm
  for (let y = 0; y < TH; y++) { const o0 = (TH - 1 - y) * TW * 4; for (let x = 0, i = y * TW * 4, o = o0; x < TW; x++, i += 4, o += 4) { map[o] = land[i]; map[o + 1] = lights[i]; map[o + 3] = 255; } }
  for (let y = 0; y < 512; y++) for (let x = 0; x < 1024; x++) { const i = (y * 1024 + x) * 4, o = ((511 - y) * 1024 + x) * 4; aux[o] = coast[i]; aux[o + 1] = dry[i]; aux[o + 2] = storm[i]; aux[o + 3] = 255; }
  const auxT = tex(aux, 1024, 512, false);
  // clouds are baked once on the GPU in a throwaway context: R cover, G height
  const g = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true }); g.setPixelRatio(1); g.setSize(TW, TH, false); g.outputColorSpace = THREE.LinearSRGBColorSpace; g.toneMapping = THREE.NoToneMapping;
  const bm = new THREE.ShaderMaterial({ uniforms: { uA: { value: auxT } }, vertexShader: FULL, depthTest: false, fragmentShader: `uniform sampler2D uA; varying vec2 vQ; ${NOISE}
    float bil(vec3 p){ float a = .55, s = 0.; for (int i = 0; i < 4; i++) { s += a * (1. - abs(2. * vnoise(p) - 1.)); p = p * 2.13 + 7.7; a *= .5; } return s; }
    vec3 swirl(vec3 p, vec3 c, float R, float k){ float d = acos(clamp(dot(p, c), -1., 1.)) / R, a = k * exp(-d * d * 1.2) * 2.2, s = sin(a), o = cos(a); return p * o + cross(c, p) * s + c * dot(c, p) * (1. - o); }
    void main(){ vec2 uv = vQ * .5 + .5; float lon = (uv.x - .5) * 6.2831853, lat = (uv.y - .5) * 3.1415927; vec3 q = vec3(sin(lon) * cos(lat), sin(lat), cos(lon) * cos(lat)); vec3 A = texture2D(uA, uv).rgb;
      if (abs(lat) > 1.36) { gl_FragColor = vec4(.3, .3, 0., 1.); return; }
      vec3 p = q; float cy = 0.; ${SWIRLS.map(([x, y, R, k]) => { const d = dirAt(x, y); return `{ vec3 c = vec3(${glf(d.x)}, ${glf(d.y)}, ${glf(d.z)}); float dd = acos(clamp(dot(q, c), -1., 1.)) / ${glf(R)}; cy = max(cy, exp(-dd * dd * 1.1) * (1. - .8 * exp(-dd * dd * 60.))); p = swirl(p, c, ${glf(R)}, ${glf(k)}); }`; }).join('\n')}
      float al = abs(lat) / 1.5708, w = fbm(p * 2.3 + 3.), c = fbm(p * vec3(3.4, 6.4, 3.4) + w * 2.7 + 1.7), f = fbm(q * 21. + c * 3.), hi = fbm(q * 58. + f * 2.);
      float bias = -.075 * smoothstep(.10, .2, al) * smoothstep(.40, .28, al) + .085 * smoothstep(.36, .55, al) - .30 * A.g + .16 * cy + .02 * smoothstep(.12, .0, al);
      float body = c + bias + (f - .48) * .20 + (hi - .48) * .10, den = smoothstep(.54, .80, body), hgt = clamp((body - .46) * 1.5, 0., 1.) * (.55 + .7 * f);
      float tr = bil(q * 30. + f), trade = smoothstep(.56, .98, tr + (hi - .5) * .7) * smoothstep(.44, .60, fbm(q * 7. + 21.)) * (1. - A.r * .55) * smoothstep(.62, .3, al) * (1. - A.g); den = max(den, trade * .55); hgt = max(hgt, trade * .20);
      vec2 w1 = vec2(fbm(q * 13. + 9.), fbm(q * 13. + 31.)) - .48, w2 = vec2(fbm(q * 42. + 5.), fbm(q * 42. + 77.)) - .48; float cl = max(.4, cos(lat));
      float s0 = texture2D(uA, uv + (w1 * 9. + w2 * 3.4) / vec2(360. * cl, 180.)).b, s1 = texture2D(uA, uv + (w1 * 5. + w2 * 2.2) / vec2(360. * cl, 180.) - vec2(.5, .3) / 180.).b;
      float b1 = bil(q * 46. + w1.x * 6.), b2 = fbm(q * 130. + w2.x * 4.); float core = smoothstep(.20, 1.0, s1 + (b1 - .5) * .30 + (b2 - .48) * .30), veil = smoothstep(.0, .55, s0 + (hi - .5) * .26 + (f - .5) * .16) * smoothstep(.0, .10, s0);
      float s = max(s0, s1), tow = max(sqrt(core), veil * .58), th = core * (.62 + .22 * s1 + .46 * (b1 - .5) + .40 * (b2 - .48)) + veil * .12; den = max(den * (1. - .5 * smoothstep(.0, .3, s)), tow); hgt = max(hgt * (1. - core), th);
      gl_FragColor = vec4(clamp(den, 0., 1.), clamp(hgt, 0., 1.), 0., 1.); }` });
  const bs = new THREE.Scene(); bs.add(fullQuad(bm, 0)); g.render(bs, new THREE.Camera()); const px = new Uint8Array(TW * TH * 4), gc = g.getContext(); gc.readPixels(0, 0, TW, TH, gc.RGBA, gc.UNSIGNED_BYTE, px); g.dispose(); g.forceContextLoss();
  return { map: tex(map, TW, TH), aux: auxT, clouds: tex(px, TW, TH), cells };
}

// The whole planet flashes 44 times a second; about half of that faces us. A seeded table, read by time only.
const F0 = 20.6, F1 = 31, RATE = 44, MAXF = 20;
function flashTable(cells) {
  const r = rng(911), cum = []; let s = 0; for (const c of cells) cum.push(s += c.w); const out = [], recent = [], lastAt = new Map();
  for (let i = 0; i < (F1 - F0) * RATE; i++) { let k = 0, t0 = F0 + (i + (r() - .5) * 1.5) / RATE;
    for (let tr = 0; tr < 24; tr++) { const x = r() * s; k = cum.findIndex(v => v >= x); if (!recent.includes(cells[k].id) && t0 - (lastAt.get(k) ?? -9) > 0.7) break; }
    recent.push(cells[k].id); if (recent.length > 5) recent.shift(); lastAt.set(k, t0); const c = cells[k];
    out.push({ t0, dur: 0.24 + 0.16 * r(), amp: 0.55 + 0.75 * Math.pow(r(), 1.6), size: 0.8 + 0.6 * r(), dir: dirAt(c.lon + (r() - .5) * .9, c.lat + (r() - .5) * .9) }); }
  return out;
}

const E_FOV = 30, E_R = 500, E_Y = 1066; // globe radius and centre in 1080x1920 px
function makeEarth() {
  const group = new THREE.Group(), B = bakeEarth(), table = flashTable(B.cells), foc = H / 2 / Math.tan(E_FOV / 2 * RAD), tan = new THREE.Vector2(W / 2 / foc, H / 2 / foc);
  const U = { uT: { value: 0 }, uTan: { value: tan }, uC: { value: new THREE.Vector3() }, uE: { value: new THREE.Matrix3() }, uL: { value: new THREE.Vector3(-0.62, 0.50, 0.60).normalize() }, uM: { value: B.map }, uA: { value: B.aux }, uK: { value: B.clouds }, uF: { value: Array.from({ length: MAXF }, () => new THREE.Vector4(0, 0, 1, 0)) }, uFS: { value: new Float32Array(MAXF) }, uSky: { value: new THREE.Matrix3() } };
  // sky: a quiet Milky Way
  group.add(fullQuad(new THREE.ShaderMaterial({ uniforms: U, depthTest: false, depthWrite: false, vertexShader: FULL, fragmentShader: `uniform vec2 uTan; uniform mat3 uSky; varying vec2 vQ; ${NOISE}
    void main(){ if (length((vQ - vec2(0., ${glf(1 - 2 * E_Y / H)})) * vec2(540., 960.)) < 478.) { gl_FragColor = vec4(0., 0., 0., 1.); return; }
      vec3 d = uSky * normalize(vec3(vQ * uTan, -1.)); float w = fbm(d * 7. + 4.), n = fbm(d * 19. + w * 2.5), band = dot(d, normalize(vec3(.66, .74, .12))) + (w - .48) * .10, g = exp(-band * band * 95.), core = exp(-band * band * 520.);
      float dust = smoothstep(.36, .66, n + core * .13); vec3 c = vec3(.0035, .0045, .014) + vec3(.010, .012, .032) * w; c += (mix(vec3(.040, .050, .115), vec3(.130, .092, .098), core) * g * (.45 + 1.1 * n)) * mix(1., .30, dust * core);
      gl_FragColor = vec4(c, 1.); }` }), 0));
  { const r = rng(314), n = 3600, pos = [], dat = [], col = [], tint = [[1, .95, .86], [.70, .82, 1], [1, .78, .56], [.86, .90, 1]], bn = new THREE.Vector3(.66, .74, .12).normalize(), v = new THREE.Vector3();
    while (pos.length < n * 3) { v.set((r() - .5) * .52, (r() - .5) * .70, -1).normalize(); const d = v.dot(bn); if (r() > .30 + .70 * Math.exp(-d * d * 120)) continue; const big = Math.pow(r(), 22), b = (.10 + .9 * Math.pow(r(), 3)) * (1 + 2.2 * big), c = tint[Math.floor(r() * 4)]; pos.push(v.x * 50, v.y * 50, v.z * 50); dat.push(1.9 + 1.9 * r() + 11 * big, r() * TAU, .8 + 2 * r()); col.push(c[0] * b, c[1] * b, c[2] * b); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('dat', new THREE.Float32BufferAttribute(dat, 3)); g.setAttribute('tint', new THREE.Float32BufferAttribute(col, 3));
    const p = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: U.uT, uSky: U.uSky, uS: { value: window.SCALE || 1 } },
      vertexShader: 'uniform float uT, uS; uniform mat3 uSky; attribute vec3 dat, tint; varying vec3 vC; void main(){ vC = tint * (.82 + .18 * sin(uT * dat.z + dat.y)); gl_Position = projectionMatrix * viewMatrix * vec4(position * uSky, 1.); float s = dat.x * uS; gl_PointSize = max(s, 1.5); vC *= min(1., s / 1.5); }',
      fragmentShader: 'varying vec3 vC; void main(){ float r = length(gl_PointCoord * 2. - 1.); gl_FragColor = vec4(vC * exp(-r * r * 4.5) * step(r, 1.), 1.); }' })); p.frustumCulled = false; p.renderOrder = 1; group.add(p); }
  // the globe with its air, in one premultiplied layer over the sky
  group.add(fullQuad(new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation, vertexShader: FULL,
    fragmentShader: `uniform float uT; uniform vec2 uTan; uniform vec3 uC, uL; uniform mat3 uE; uniform sampler2D uM, uA, uK; uniform vec4 uF[${MAXF}]; uniform float uFS[${MAXF}]; varying vec2 vQ; ${NOISE}
    vec2 uvOf(vec3 q){ return vec2(atan(q.x, q.z) / 6.2831853 + .5, asin(clamp(q.y, -1., 1.)) / 3.1415927 + .5); }
    // hit on a sphere of radius R about the globe centre; rays that miss are pinned to the limb so derivatives stay smooth
    vec3 hit(vec3 rd, float b, float R){ float d2 = dot(uC, uC) - b * b, k = R * R - d2; vec3 p = rd * (b - sqrt(max(k, 0.))) - uC; return normalize(p); }
    void main(){
      vec3 rd = normalize(vec3(vQ * uTan, -1.)); float b = dot(uC, rd), m = sqrt(max(dot(uC, uC) - b * b, 0.)); vec3 lim = normalize(rd * b - uC); float px = length(uC) * uTan.y * 2. / ${H}.;
      if (m > 1.3) discard;
      float sunSide = smoothstep(-.35, 1., dot(lim, normalize(vec3(-.80, .58, .0)))); // a last trace of twilight on the upper left rim
      float RC = 1.010, cover = clamp(.5 - (m - RC) / px, 0., 1.); vec3 col = vec3(0.);
      if (m < RC + px * 3.) {
        vec3 n = hit(rd, b, 1.), nc = hit(rd, b, RC), q = uE * n, k = uE * nc, L = uE * uL; float mu = max(dot(nc, -rd), 0.), mg = max(dot(n, -rd), 0.);
        vec2 uv = uvOf(q), uk = uvOf(k); vec3 M = texture2D(uM, uv).rgb, A = texture2D(uA, uv).rgb;
        vec3 ea = normalize(vec3(k.z, 0., -k.x)), no = cross(k, ea); vec2 lt = vec2(dot(L, ea) / max(.25, length(k.xz)) / 6.2831853, dot(L, no) / 3.1415927);
        vec2 K = texture2D(uK, uk).rg; float h1 = texture2D(uK, uk + lt * .0060).g, h2 = texture2D(uK, uk + lt * .016).g, shade = texture2D(uK, uv + lt * .012).r;
        float nl = dot(n, uL), day = smoothstep(-.55, 1., nl); day *= day * .55 + .45; vec3 moon = vec3(.70, .86, 1.18) * day;
        // ground
        float gn = fbm(q * 17.), gf = vnoise(q * 120.) * .5 + vnoise(q * 57.) * .5, rg = fbm(q * 8. + gn * 1.6 + 5.), land = smoothstep(.35, .65, M.r), dry = clamp(A.g * 1.15 + (gn - .5) * .5, 0., 1.), cold = smoothstep(.80, .92, abs(q.y) + (gn - .5) * .18);
        vec3 sea = mix(vec3(.0055, .020, .070), vec3(.010, .046, .105), smoothstep(.0, .5, A.r) * .9) * (.85 + .3 * gn); vec3 grd = mix(vec3(.022, .050, .046), mix(vec3(.088, .076, .068), vec3(.152, .122, .092), smoothstep(.32, .62, rg)), dry); grd = mix(grd, vec3(.17, .20, .25), cold); grd *= .55 + .55 * gn + .35 * gf;
        vec3 hv = normalize(uL - rd); float gl = pow(max(dot(n, hv), 0.), 34.) * (.75 + .5 * gn); vec3 g = mix(sea * moon * 1.35 + vec3(.10, .15, .24) * gl, grd * moon * 1.55, land); g += vec3(.0012, .0030, .0085);
        g *= 1. - .36 * shade * day;
        float city = M.g * land; vec3 lit = mix(vec3(1.5, .62, .16), vec3(2.4, 1.55, .72), smoothstep(.35, .95, city)) * pow(city, 1.25) * 1.9 * smoothstep(.02, .3, mg); g += lit;
        // clouds, moonlit from the upper left
        float slope = clamp((K.g - h1) * 2.3 + (K.g - h2) * 1.1, -1., 1.), body = clamp(.46 + .55 * slope + .62 * K.g, .06, 1.6); vec3 cl = vec3(.265, .305, .390) * body * moon + vec3(.006, .010, .022); cl += lit * .10;
        float ka = K.r * mix(.90, 1., K.g); ka = 1. - pow(1. - ka, 1. / max(mu, .35)); col = mix(g, cl, clamp(ka, 0., 1.) * .95);
        // lightning lights the storm from inside: a tight core, a soft spill, broken up by the billows
        vec3 fl = vec3(0.); float tex2 = clamp(.35 + 1.25 * (K.g - h1 * .55) + .4 * K.r, .12, 1.7);
        for (int i = 0; i < ${MAXF}; i++) { float a = uF[i].w; if (a <= 0.) continue; float d = (1. - dot(k, uF[i].xyz)) / uFS[i]; if (d > .012) continue; fl += a * (vec3(1.25, 1.55, 2.1) * exp(-d * 15000.) + vec3(.42, .72, 1.65) * exp(-d * 4200.) * tex2 + vec3(.035, .075, .24) * exp(-d * 900.) * tex2); }
        col += fl * (.30 + .70 * K.r) * smoothstep(.0, .22, mu);
        // air: blue veil that thickens to the rim
        float fr = pow(1. - mu, 3.2); vec3 air = mix(vec3(.030, .105, .34), vec3(.10, .32, .85), fr) ; col = mix(col, col * .45, fr * .8) + air * (fr * .55 + .020) * (.22 + .50 * day + 1.0 * sunSide * fr);
      }
      // glow outside the limb: a bright thin line, a soft blue shell and the faint green airglow layer
      float e = max(m - RC, 0.); vec3 halo = vec3(.16, .46, 1.15) * exp(-e * 74.) * (.16 + 1.15 * sunSide) + vec3(.035, .11, .36) * exp(-e * 17.) * (.30 + 1.2 * sunSide) + vec3(.030, .085, .050) * exp(-pow((m - 1.027) / .0075, 2.)) * .55;
      halo *= smoothstep(1.3, 1.12, m); halo += vec3(.30, .20, .16) * exp(-e * 150.) * sunSide * sunSide;
      gl_FragColor = vec4(mix(halo, col, cover), cover);
    }` }), 2));
  const m4 = new THREE.Matrix4(), e = new THREE.Euler(), mk = (x, y, z) => m4.makeRotationFromEuler(e.set(x, y, z, 'XYZ')), act = [];
  return { group, table, cells: B.cells, active(t) { act.length = 0; for (const f of table) if (t >= f.t0 && t < f.t0 + f.dur) act.push(f); return act; },
    view(t) { const u = t - 21.6, calm = u - Math.max(0, u - 6) ** 2 * 0.16; return { lon: 46 - 5.1 * calm, lat: 6 - 0.35 * calm, roll: 0.16 - 0.006 * calm, grow: 1 + 0.030 * esin(prog(t, 21.2, 30.4)), dx: 5 * Math.sin(u * 0.42), dy: 5 * Math.sin(u * 0.5 + 1), calm }; },
    update(t, cam) {
      cam.position.set(0, 0, 0); cam.up.set(0, 1, 0); cam.fov = E_FOV; cam.near = 0.5; cam.far = 100; cam.lookAt(0, 0, -1); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      U.uT.value = t; const v = this.view(t), R = E_R * v.grow, D = 1 / Math.sin(Math.atan(R / foc)); U.uC.value.set((v.dx) / foc * D, (H / 2 - E_Y + v.dy) / foc * D, -D);
      // view space -> earth space: undo roll, look down from latitude lat, then turn to longitude lon
      const M = mk(0, v.lon * RAD, 0).clone().multiply(mk(-v.lat * RAD, 0, 0).clone()).multiply(mk(0, 0, v.roll).clone()); U.uE.value.setFromMatrix4(M);
      U.uSky.value.setFromMatrix4(mk(0.004 * Math.sin(t * 0.3), -0.0016 * v.calm, 0.0022 * v.calm));
      const toCam = dirAt(v.lon, v.lat); let n = 0; for (const f of this.active(t)) { if (n >= MAXF) break; const mu = f.dir.dot(toCam); if (mu < 0.02) continue; const x = (t - f.t0) / f.dur, a = esin(clamp(x / 0.2)) * Math.pow(1 - x, 1.35) * f.amp; U.uF.value[n].set(f.dir.x, f.dir.y, f.dir.z, a); U.uFS.value[n] = f.size; n++; }
      for (; n < MAXF; n++) U.uF.value[n].w = 0;
    } };
}

export function makeSpaceScenes({ envMap } = {}) { // eslint-disable-line no-unused-vars
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(SUN_FOV, W / H, 0.01, 100), sun = makeSun(), earth = makeEarth(); scene.add(sun.group, earth.group);
  return { scene, camera, sun, earth, update(t) { const s = t < 17; sun.group.visible = s; earth.group.visible = !s; (s ? sun : earth).update(t, camera); } };
}
