// LOW FOLD: Edith's notebook. The handwriting is our own single-stroke cursive, inked by a small distance-field rasteriser: no fonts.
// The book lies flat (page up +y, top of the page towards -z, read from +z), spine on x = 0. Page 0.148 x 0.210 m each side.
import { THREE, NOISE, rng, clamp, lerp, PI, TAU } from './core.js';

// ---------- letterforms ----------
// x,y in x-heights, baseline 0. '!' = sharp turn. '/' = pen lift. Flags: i = joins in, o = joins out.
const G = {
  a: ['io', .02, '.80,.86 .52,1.0 .20,.80 .07,.40 .24,.03 .52,.16 .80,.88! .77,.42 .86,.05 1.03,.07 1.22,.36'],
  b: ['io', 0, '.02,.30 .34,1.2 .46,1.9 .33,2.12 .20,1.8 .14,.9 .16,.24 .36,.01 .66,.16 .74,.58 .58,.92 .50,.74 .76,.68 1.0,.76'],
  c: ['o', .04, '.70,.74 .64,.94 .42,1.0 .15,.76 .07,.38 .26,.02 .56,.07 .84,.36'],
  d: ['io', .02, '.80,.84 .52,1.0 .20,.80 .07,.40 .24,.03 .52,.16 .80,.90 .93,2.02! .82,.9 .78,.34 .87,.05 1.04,.07 1.22,.36'],
  e: ['io', 0, '.04,.34 .40,.52 .60,.80 .44,1.0 .17,.82 .07,.40 .27,.02 .55,.07 .84,.36'],
  f: ['', .06, '.78,1.86 .60,2.10 .40,1.86 .34,1.0 .30,-.02 / .06,.98 .36,1.02 .66,1.05'],
  g: ['io', .02, '.80,.84 .52,1.0 .20,.80 .07,.40 .24,.05 .52,.18 .80,.90! .77,.0 .70,-.72 .44,-1.06 .16,-.88 .28,-.50 .80,-.04 1.12,.32'],
  h: ['io', 0, '.02,.30 .34,1.2 .46,1.9 .33,2.12 .20,1.8 .15,.9 .12,.0! .20,.52 .44,.96 .68,.86 .72,.44 .76,.07 .92,.05 1.10,.36'],
  i: ['io', .04, '.22,.98! .18,.45 .24,.06 .40,.05 .60,.36 / .29,1.54 .33,1.48'],
  j: ['i', .1, '.28,.98! .27,.0 .20,-.72 -.02,-1.05 -.24,-.86 / .36,1.52 .375,1.49'],
  k: ['io', 0, '.02,.30 .34,1.2 .46,1.9 .33,2.12 .20,1.8 .15,.9 .12,.0! .18,.46 .42,.94 .64,.86 .52,.58 .26,.47! .48,.32 .66,.06 .84,.04 1.02,.34'],
  l: ['io', 0, '.02,.30 .34,1.2 .47,1.9 .33,2.12 .20,1.8 .13,.8 .20,.10 .38,.04 .62,.36'],
  m: ['io', .02, '.12,.94! .14,.5 .12,.0! .19,.52 .40,.96 .58,.86 .60,.44 .58,.0! .66,.54 .88,.97 1.07,.86 1.10,.44 1.14,.07 1.30,.05 1.48,.36'],
  n: ['io', .02, '.12,.94! .14,.5 .12,.0! .19,.52 .42,.96 .64,.86 .68,.44 .72,.07 .88,.05 1.06,.36'],
  o: ['io', .02, '.52,1.0 .22,.88 .06,.44 .24,.01 .58,.10 .78,.52 .70,.90 .48,1.02 .40,.88 .62,.76 1.02,.84'],
  p: ['i', .02, '.16,.98! .14,.1 .08,-1.04! .17,.30 .30,.82 .54,1.0 .76,.70 .68,.18 .42,.0 .20,.14'],
  q: ['i', .02, '.80,.84 .52,1.0 .20,.80 .07,.40 .24,.05 .52,.18 .80,.90! .78,.0 .74,-1.04'],
  r: ['io', .02, '.12,.94! .14,.5 .12,.0! .18,.48 .34,.88 .54,.96 .64,.86 .86,.84'],
  s: ['io', 0, '.02,.28 .40,1.04! .44,.74 .60,.38 .46,.03 .14,.10! .44,.02 .78,.34'],
  t: ['io', 0, '.02,.32 .34,1.58! .25,.80 .22,.20 .36,.03 .54,.12 .70,.38 / .02,1.06 .28,1.09 .58,1.13'],
  u: ['io', .02, '.12,.96! .11,.42 .26,.03 .52,.18 .74,.92! .71,.42 .80,.05 .96,.07 1.14,.36'],
  v: ['io', .04, '.08,.94 .20,.72 .36,.02! .60,.60 .70,.96 .82,.84 1.02,.84'],
  w: ['io', .04, '.08,.96 .09,.40 .24,.03 .44,.22 .56,.84! .56,.36 .72,.03 .94,.34 1.02,.94 1.14,.82 1.32,.84'],
  x: ['', .06, '.06,.92 .28,.88 .46,.30 .72,.04 .86,.20 / .74,.98 .40,.50 .06,.02'],
  y: ['io', .02, '.12,.96! .11,.42 .26,.05 .52,.20 .74,.92! .71,.0 .62,-.74 .36,-1.06 .10,-.88 .24,-.50 .74,-.04 1.06,.32'],
  z: ['', .06, '.08,.90 .40,.96 .70,.92! .06,.04! .40,.08 .76,.03'],
  A: ['', .1, '.02,.0 .40,1.05 .72,2.02! .84,1.0 .98,.0 / .22,.70 .55,.74 .92,.76'], B: ['', .1, '.24,1.98 .19,1.0 .14,.02 / .06,1.86 .50,2.06 .84,1.72 .66,1.22 .24,1.08! .74,1.02 1.0,.58 .72,.08 .10,.02'],
  C: ['', .1, '1.10,1.72 .86,2.04 .42,1.80 .14,1.0 .32,.20 .76,.0 1.16,.32'], D: ['', .12, '.24,1.96 .19,1.0 .14,.03 / .02,1.88 .56,2.02 1.08,1.60 1.14,.84 .74,.16 .08,.02'],
  E: ['', .1, '.92,1.86 .56,2.04 .28,1.70 .58,1.16! .20,.86 .12,.36 .48,.0 .96,.26'], F: ['', .06, '.28,1.94 .22,1.0 .14,.0 / .08,1.92 .56,1.98 1.06,2.04 / .22,1.04 .50,1.07 .78,1.10'],
  G: ['', .12, '1.08,1.74 .82,2.04 .40,1.78 .14,1.0 .34,.18 .78,.06 1.06,.44 1.08,.88! .72,.86 / 1.08,.88 1.06,.0'], H: ['', .12, '.20,1.98 .16,1.0 .10,.0 / 1.10,2.02 1.06,1.0 1.02,.0 / .16,1.02 .60,1.06 1.06,1.08'],
  I: ['', .16, '.38,1.98 .33,1.0 .28,.02 / .10,1.96 .38,1.98 .68,2.02 / .0,.0 .28,.02 .58,.05'], K: ['', .08, '.24,2.0 .18,1.0 .12,.0 / 1.02,1.98 .62,1.40 .20,.96! .54,.66 .84,.16 1.12,.02'],
  L: ['', .02, '.62,1.80 .44,2.08 .28,1.76 .26,.90 .20,.22 .05,.06 .22,.12 .58,.02 1.0,.10'], M: ['', .12, '.04,.0 .16,1.0 .26,1.98! .62,.62! 1.04,2.0! 1.12,1.0 1.20,.0'], N: ['', .12, '.10,.0 .16,1.0 .22,1.96! .60,1.0 1.00,.04! 1.05,1.0 1.10,2.02'],
  O: ['', .12, '.72,2.0 .30,1.76 .12,.96 .32,.14 .78,.06 1.12,.74 1.06,1.60 .70,2.0 .56,1.94'], P: ['', .02, '.26,1.98 .20,1.0 .12,.0 / .06,1.84 .54,2.08 .94,1.74 .76,1.20 .22,.98'],
  R: ['', .06, '.26,1.98 .20,1.0 .12,.0 / .06,1.84 .54,2.08 .92,1.74 .74,1.24 .22,1.04! .58,.60 .84,.14 1.08,.04'], S: ['', .06, '1.0,1.74 .74,2.08 .38,1.84 .42,1.36 .82,.88 .84,.32 .46,.0 .06,.24'],
  T: ['', -.12, '.70,1.96 .62,1.0 .54,.0 / .06,1.84 .22,2.0 .70,1.96 1.22,2.08'], W: ['', .1, '.04,1.98 .18,1.0 .36,.04! .56,.80 .74,1.56! .84,.80 1.0,.04! 1.26,1.0 1.44,2.04'], Y: ['', 0, '.06,2.0 .24,1.36 .54,1.16 .84,1.98! .74,1.0 .58,.0'],
  0: ['', .1, '.52,1.52 .20,1.30 .10,.70 .24,.06 .52,.06 .74,.62 .70,1.28 .46,1.54'], 1: ['', .16, '.10,1.20 .34,1.54! .32,.8 .28,.0'], 2: ['', .1, '.10,1.20 .28,1.50 .60,1.46 .66,1.08 .42,.58 .04,.04! .30,.10 .80,.06'],
  3: ['', .1, '.14,1.38 .42,1.54 .68,1.24 .54,.90 .28,.80! .62,.72 .74,.34 .48,.0 .08,.14'], 4: ['', .1, '.50,1.54 .28,1.0 .06,.50! .44,.48 .84,.54 / .60,.96 .57,.4 .53,-.16'], 5: ['', .1, '.24,1.48 .20,1.10 .14,.82! .46,.92 .72,.62 .60,.12 .30,.0 .04,.14 / .24,1.48 .48,1.49 .78,1.54'],
  6: ['', .1, '.66,1.54 .32,1.20 .10,.62 .22,.06 .54,.04 .68,.40 .50,.76 .16,.56'], 7: ['', .08, '.08,1.38 .40,1.42 .76,1.48! .50,.80 .30,.0'], 8: ['', .1, '.62,1.30 .40,1.54 .18,1.26 .38,.90 .66,.52 .54,.06 .22,.06 .12,.42 .40,.82 .66,1.18 .60,1.36'], 9: ['', .1, '.70,1.28 .44,1.54 .16,1.24 .22,.84 .52,.80 .70,1.22! .66,.70 .54,.0'],
  '.': ['', .16, '.07,.06 .11,.0'], ',': ['', .14, '.10,.05 .11,-.05 .02,-.28'], "'": ['', .1, '.12,2.0 .06,1.66'], '-': ['', .16, '.02,.58 .44,.62'],
};
const parse = s => s.split('/').map(p => p.trim().split(/\s+/).map(q => { const c = q.endsWith('!'), [x, y] = q.replace('!', '').split(',').map(Number); return { x, y, c }; }));
const PG = Object.fromEntries(Object.entries(G).map(([k, [f, gap, s]]) => { const S = parse(s), w = Math.max(...S[0].map(q => q.x), ...S.flat().map(q => q.x).filter(() => !f.includes('o'))); return [k, { i: f.includes('i'), o: f.includes('o'), gap, S, w }]; }));
function curve(P, step) { // centripetal Catmull-Rom through the points, split at sharp turns
  const out = []; let run = [];
  const emit = R => { if (R.length < 2) { out.push(...R); return; } for (let i = 0; i < R.length - 1; i++) { const p1 = R[i], p2 = R[i + 1], p0 = R[i - 1] || { x: 2 * p1.x - p2.x, y: 2 * p1.y - p2.y }, p3 = R[i + 2] || { x: 2 * p2.x - p1.x, y: 2 * p2.y - p1.y }, L = Math.hypot(p2.x - p1.x, p2.y - p1.y), n = Math.max(2, Math.ceil(L / step)), d = (a, b) => Math.max(1e-3, Math.pow(Math.hypot(a.x - b.x, a.y - b.y), 0.5)), t01 = d(p0, p1), t12 = d(p1, p2), t23 = d(p2, p3);
    const m = k => { const a = (p2[k] - p1[k]) + t12 * ((p1[k] - p0[k]) / t01 - (p2[k] - p0[k]) / (t01 + t12)), b = (p2[k] - p1[k]) + t12 * ((p3[k] - p2[k]) / t23 - (p3[k] - p1[k]) / (t12 + t23)); return [a, b]; }, [ax, bx] = m('x'), [ay, by] = m('y');
    for (let q = i ? 1 : 0; q <= n; q++) { const u = q / n, u2 = u * u, u3 = u2 * u; out.push({ x: (2 * u3 - 3 * u2 + 1) * p1.x + (u3 - 2 * u2 + u) * ax + (3 * u2 - 2 * u3) * p2.x + (u3 - u2) * bx, y: (2 * u3 - 3 * u2 + 1) * p1.y + (u3 - 2 * u2 + u) * ay + (3 * u2 - 2 * u3) * p2.y + (u3 - u2) * by }); } } };
  P.forEach((p, i) => { run.push(p); if (p.c && i) { emit(run); run = [p]; } }); emit(run); return out;
}
// text -> pen strokes [{x, y, w}] with y up, baseline 0, size = x-height in the caller's units; w = pen pressure 0.55..1.25
export function strokeText(text, { size = 1, seed = 1, slant = 0.17, tremor = 0.012, tight = 1, wander = 0.05, word = 0.72 } = {}) {
  const R = rng(seed * 7919 + 13), rn = a => (R() - 0.5) * 2 * a, out = []; let X = 0, drift = 0, pen = null; const late = [];
  const ph = [R() * 9, R() * 9, R() * 9, R() * 9], finish = P => { if (!P || !P.length) return; const C = P.length === 1 ? [P[0], { x: P[0].x + 0.02, y: P[0].y - 0.02 }] : curve(P, 0.045); let s = R() * 50, prev = C[0]; const n = C.length, dot = s0 => (P.length === 2 && Math.hypot(P[0].x - P[1].x, P[0].y - P[1].y) < 0.16 ? 1.25 : s0);
    out.push(C.map((q, i) => { const dx = q.x - prev.x, dy = q.y - prev.y, L = Math.hypot(dx, dy) || 1e-6; s += L; prev = q; const tx = tremor * (Math.sin(s * 5.1 + ph[0]) + 0.6 * Math.sin(s * 11.7 + ph[1])), ty = tremor * (Math.sin(s * 5.9 + ph[2]) + 0.6 * Math.sin(s * 13.3 + ph[3])); const dn = clamp(0.5 - 0.6 * dy / L), end = Math.min(1, (i + 1.5) / 4) * Math.min(1, (n - i + 1.5) / 5); return { x: (q.x + tx + (q.y) * slant) * size, y: (q.y + ty) * size, w: dot((0.66 + 0.46 * dn + 0.1 * Math.sin(s * 1.7 + ph[1])) * (0.62 + 0.38 * end)) }; })); };
  const flush = () => { finish(pen); pen = null; late.splice(0).forEach(finish); };
  for (const ch of text) {
    if (ch === ' ') { flush(); X += word + rn(0.1); continue; } const g = PG[ch]; if (!g) continue; drift = drift * 0.86 + rn(wander * 0.4);
    const lift = /[a-z]/.test(ch) && R() < 0.07, join = pen && g.i && pen.open && !lift, sx = (1 + rn(0.06)) * tight, sy = 1 + rn(0.045), dy = drift, x0 = X + (join ? -0.02 : g.gap + (pen && !join ? 0.06 : 0)), map = q => ({ x: x0 + q.x * sx + rn(0.014), y: q.y * sy + dy * (1 - 0.3 * Math.abs(q.y)) + rn(0.014), c: q.c });
    const S = g.S.map(s => s.map(map)); if (join) { const last = pen[pen.length - 1]; const first = S[0]; if (first[0].y < 0.5 && Math.hypot(first[0].x - last.x, first[0].y - last.y) < 0.35) first.shift(); pen.push(...first); } else { finish(pen); pen = S[0]; } pen.open = g.o;
    for (const s of S.slice(1)) late.push(s); X = x0 + g.w * sx + (g.o ? 0.0 : 0.16); if (!g.o) { const l = pen; finish(l); pen = null; }
  }
  flush(); return out;
}

// ---------- page layouts, in millimetres from the top left of a 148 x 210 page ----------
const PW = 148, PH = 210, RULE = 6.6, TOP = 21, MARGIN = 19; // first rule at TOP
const ruleY = i => TOP + (i + 1) * RULE;
export const LOG = [['11.20', 'Hall. Still.'], ['11.45', 'Hall. Still.'], ['12.05', 'Hall. Still.'], ['12.30', 'Stairs. Still.'], ['12.50', 'Stairs. Still.'], ['1.10', 'Landing. Still.'], ['1.25', 'Landing. Still.'], ['1.50', 'Landing. Still.'],
  ['2.10', 'Landing. Still.'], ['2.40', 'Landing. Still.'], ['3.05', 'Landing. Still.'], ['', 'Dozed.'], ['3.06', 'Kitchen.'], ['3.07', 'Kitchen. Still.'], ['3.15', 'Kitchen. Still.'], ['3.30', 'Kitchen. Still.'], ['3.50', 'Kitchen. Still.'], ['4.10', 'Kitchen. Still.'], ['4.30', 'Kitchen. Still.'], ['4.45', 'Kitchen. Still.'], ['5.05', 'Kitchen. Still.'], ['5.30', 'Kitchen. Still.'], ['5.50', 'Kitchen. Still.'], ['6.15', 'Kitchen. Still.'], ['6.40', 'Kitchen. Still.'], ['7.00', 'Light.']];
const ROOMN = ['Parlour', 'Hall', 'Landing', 'Stairs', 'Back room', 'Kitchen', 'Front room', 'Bathroom'];
function filler(seed) { const R = rng(seed), out = []; let m = 60 * 9 + Math.floor(R() * 8) * 5, r = Math.floor(R() * 8); for (let i = 0; i < 26; i++) { const h = ((Math.floor(m / 60) + 11) % 12) + 1, z = m % 60, dz = R() < 0.09; out.push(dz ? ['', 'Dozed.'] : [`${h}.${String(z).padStart(2, '0')}`, ROOMN[r] + '. Still.']); m += dz ? 5 : 10 + Math.floor(R() * 5) * 5; if (dz) r = Math.floor(R() * 8); } return out; }
const logRows = (rows, seed) => rows.map(([a, b], i) => ({ i, y: ruleY(i), size: 2.45, seed: seed + i * 3, parts: [...(a ? [[MARGIN + 21 - a.length * 3.0, a]] : []), [MARGIN + 33, b]] }));
const para = (lines, { from, every, size, seed, x = MARGIN + 5 }) => lines.map((s, i) => ({ i, y: ruleY(from + i * every), size, seed: seed + i * 5, parts: [[x + (i ? 0 : 5), s]] }));
const PAGES = {
  log: { pen: 'pencil', seed: 3, stain: 0.7, lines: logRows(LOG, 100) }, logLeft: { pen: 'pencil', seed: 4, stain: 0.4, lines: logRows(filler(21), 300) }, endLeft: { pen: 'pencil', seed: 6, stain: 0.3, lines: logRows(filler(77), 500) }, lastLeft: { pen: 'pencil', seed: 7, stain: 0.35, lines: [] },
  first: { pen: 'ink', seed: 5, stain: 1, lines: para(['Tom showed me the', 'photograph today. I have', 'never seen him look so', 'relieved.'], { from: 2, every: 2, size: 2.75, seed: 40 }) }, firstLeft: { pen: 'ink', seed: 8, stain: 0.9, plain: 1, lines: [] },
  end: { pen: 'pencil', seed: 9, stain: 0.25, lines: para(['It does not move while', 'it is looked at.', 'That is all I have learned.', 'If you have touched the', 'mirrors, put them back.'], { from: 3, every: 3, size: 3.35, seed: 60, x: MARGIN + 2 }) },
  last: { pen: 'pencil', seed: 12, stain: 0.2, lines: para(['It belongs to whoever', 'looked last. I could give', 'it to anyone. The postman.', 'The girl in the shop.', 'I have decided not to.'], { from: 5, every: 2, size: 2.8, seed: 80 }) },
};
const MAXL = 32, PXMM = 13.6; // texture pixels per millimetre
const cache = {};
function inkPage(name) { // R: even lines, G: odd lines, B: wide soft halo (dent of the pen and smudge)
  if (cache[name]) return cache[name]; const def = PAGES[name], w = Math.round(PW * PXMM), h = Math.round(PH * PXMM), d = new Uint8Array(w * h * 4), nib = def.pen === 'ink' ? 0.27 : 0.25; // half width in mm at full pressure
  const lines = def.lines.map(L => { let x0 = 1e9, x1 = 0; const ch = L.i % 2;
    for (const [px, s] of L.parts) for (const st of strokeText(s, { size: L.size, seed: L.seed + s.length, tremor: 0.011 + 0.004 * (L.size < 3) })) for (let j = 0; j < st.length; j++) {
      const a = st[Math.max(0, j - 1)], b = st[j], k = Math.sqrt(L.size / 2.45), ax = (px + a.x) * PXMM, ay = (L.y - 0.35 - a.y) * PXMM, bx = (px + b.x) * PXMM, by = (L.y - 0.35 - b.y) * PXMM, ra = a.w * nib * k * PXMM, rb = b.w * nib * k * PXMM, R = Math.max(ra, rb) + 5; x0 = Math.min(x0, px + b.x); x1 = Math.max(x1, px + b.x);
      const X0 = Math.max(0, Math.floor(Math.min(ax, bx) - R)), X1 = Math.min(w - 1, Math.ceil(Math.max(ax, bx) + R)), Y0 = Math.max(0, Math.floor(Math.min(ay, by) - R)), Y1 = Math.min(h - 1, Math.ceil(Math.max(ay, by) + R)), dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1e-6;
      for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) { const u = clamp(((x - ax) * dx + (y - ay) * dy) / L2), q = Math.hypot(x - ax - dx * u, y - ay - dy * u), r = ra + (rb - ra) * u, o = ((h - 1 - y) * w + x) * 4, v = clamp(r + 0.6 - q), c = v * (150 + 100 * clamp((a.w - 0.5) * 1.5)) * (0.86 + 0.14 * clamp(q / r)); if (c > d[o + ch]) d[o + ch] = c; const s2 = clamp(1 - (q - r) / 5) * 255; if (s2 > d[o + 2]) d[o + 2] = s2; }
    } return { ...L, x0: x0 - 0.6, x1: x1 + 0.6 }; });
  for (let i = 3; i < d.length; i += 4) d[i] = 255; const tex = new THREE.DataTexture(d, w, h, THREE.RGBAFormat); tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.anisotropy = 8; tex.needsUpdate = true; tex.name = 'ink_' + name;
  return (cache[name] = { tex, lines, def });
}

// ---------- paper ----------
function pageMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.92, metalness: 0, side: THREE.DoubleSide });
  const u = (m.userData.u = { uInk: { value: null }, uLn: { value: Array.from({ length: MAXL }, () => new THREE.Vector4(0, 0, 0, 0)) }, uPen: { value: 0 }, uSeed: { value: 0 }, uStain: { value: 0.5 }, uSide: { value: 1 }, uPlain: { value: 0 }, uPitch: { value: 1 }, uN: { value: 0 }, uShow: { value: null } });
  m.customProgramCacheKey = () => 'lf-page-2';
  m.onBeforeCompile = s => { Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vPg;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPg = uv;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec2 vPg; uniform sampler2D uInk, uShow; uniform vec4 uLn[${MAXL}]; uniform float uPen, uSeed, uStain, uSide, uPlain, uPitch, uN; float gInk, gHalo; ${NOISE}
      float rule(float d, float w){ float f = fwidth(d); return (1. - smoothstep(w, w + max(f, .05), abs(d))) * min(1., w * 2. / max(f, .001) + .25); }
      float shown(float i, vec2 mm){ if (i < 0. || i >= uN) return 0.; vec4 L = uLn[int(i)]; float x = mix(L.x, L.y, L.z); return L.z >= 1. ? 1. : 1. - smoothstep(x - .35, x + .35, mm.x - (L.w - mm.y) * .17); }`)
      .replace('#include <color_fragment>', `vec2 mm = vec2(vPg.x * ${PW}., (1. - vPg.y) * ${PH}.); vec3 q = vec3(mm * .1, uSeed * 5.1); float n1 = fbm(q * 1.1), n2 = fbm(q * 5. + 9.), fib = vnoise(vec3(mm.x * 1.7, mm.y * 6., uSeed)) * .5 + vnoise(vec3(mm * 9., uSeed)) * .5;
        vec3 pap = vec3(.70, .64, .51); pap *= .90 + .20 * n2; pap *= .955 + .09 * fib; float ex = min(min(uSide > 0. ? 999. : mm.x, uSide > 0. ? ${PW}. - mm.x : 999.), min(mm.y, ${PH}. - mm.y)); float ed = smoothstep(17., 0., ex + (n1 - .5) * 16.); pap = mix(pap, vec3(.50, .37, .22), ed * .62); // browned from the outside in
        float thumb = smoothstep(26., 4., length((mm - vec2(uSide > 0. ? ${PW}. : 0., ${PH}. - 26.)) * vec2(1., .7)) + n2 * 9.); pap *= 1. - .22 * thumb;
        float fx = smoothstep(.70, .76, vnoise(vec3(mat2(.8, .6, -.6, .8) * mm * .42 + n2 * 2.5, uSeed + 3.)) * .7 + vnoise(vec3(mat2(.6, .8, -.8, .6) * mm * 1.7, uSeed)) * .3 - .05); pap = mix(pap, vec3(.47, .32, .18), fx * .45 * uStain);
        vec2 cc = vec2(uSide > 0. ? 104. : 40., 158. - uSeed * 3.) ; float rr = length(mm - cc) + (n2 - .5) * 3.; float cup = (smoothstep(1.5, .2, abs(rr - 38.)) * (.35 + .65 * smoothstep(.35, .6, n1)) + smoothstep(39., 37., rr) * .10) * smoothstep(.3, .8, uStain); pap = mix(pap, pap * vec3(.66, .47, .29), clamp(cup, 0., 1.)); // a mug stood here
        float tide = fbm(q * .5 + 31.) + .1 * smoothstep(60., 0., mm.y); float td = smoothstep(.62, .66, tide) * (.35 + .65 * smoothstep(.72, .65, tide)); pap = mix(pap, pap * vec3(.84, .74, .58), td * .6 * uStain);
        float wob = (vnoise(vec3(mm.x * .03, uSeed, 2.)) - .5) * .25; float rf = 0.; if (uPlain < .5 && mm.y > ${TOP}. - 1. && mm.y < 204.) { float g = mm.y - ${TOP}. + wob, k = g - ${RULE.toFixed(2)} * floor(g / ${RULE.toFixed(2)} + .5); rf = rule(k, .085) * (.55 + .5 * vnoise(vec3(mm.x * 2.2, mm.y, 1.))); if (abs(mm.y - ${TOP}.) < 1.) rf = max(rf, rule(mm.y - ${TOP}. - .5, .06)); }
        pap = mix(pap, vec3(.20, .30, .42), clamp(rf, 0., 1.) * .52); if (uPlain < .5) pap = mix(pap, vec3(.55, .17, .15), rule(mm.x - ${MARGIN}. + wob, .085) * .5);
        // writing on the other side of the leaf, faintly
        vec4 bk = texture2D(uShow, vec2(1. - vPg.x, vPg.y) + .002, 2.); pap *= 1. - .085 * max(bk.r, bk.g) * (.6 + n1);
        vec4 ik = texture2D(uInk, vPg); float li = (mm.y - ${TOP}.) / ${RULE.toFixed(2)} / uPitch - uLn[0].w; // which pair of lines this row of paper belongs to
        float ev = 2. * floor((li + 1.35) * .5), od = 2. * floor((li + .35) * .5) + 1.; float sE = shown(ev, mm), sO = shown(od, mm); gInk = max(ik.r * sE, ik.g * sO); gHalo = ik.b * max(sE * step(.0, ik.r + 1.), sO);
        float gr = vnoise(vec3(mm * 11., 4.)) * .55 + vnoise(vec3(mm * 24., 7.)) * .45; float ink = gInk;
        vec3 ic; if (uPen > .5) { ic = mix(vec3(.030, .036, .075), vec3(.075, .055, .05), n2 * .6); ink = clamp(ink * 1.12 * (.82 + .3 * vnoise(vec3(mm * 1.4, 8.))), 0., 1.); } else { ic = vec3(.062, .062, .066); ink = clamp(gInk * 1.25 * smoothstep(.12, .62, gr + gInk * .55 - .12), 0., 1.) * .93; pap *= 1. - .10 * gHalo * n1; }
        diffuseColor.rgb = mix(pap, ic, ink);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(.93, uPen > .5 ? .6 : .46, gInk * .8);')
      .replace('#include <normal_fragment_maps>', `{ vec2 a = dFdx(mm), b = dFdy(mm); float ff = clamp(1.4 - length(a) * 3., 0., 1.); 
        #define PH0(p) (.000045 * vnoise(vec3((p) * vec2(5., 7.), 3.)) * ff + .0011 * vnoise(vec3((p) * .035, uSeed)) + .00022 * vnoise(vec3((p) * .16, uSeed + 4.)))
        float h0 = PH0(mm) - gInk * .00004; vec2 dh = vec2(PH0(mm + a) - h0 - gInk * .00004, PH0(mm + b) - h0 - gInk * .00004); dh = vec2(PH0(mm + a) - PH0(mm), PH0(mm + b) - PH0(mm)) - vec2(dFdx(gInk), dFdy(gInk)) * .00003; vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1); normal = normalize(abs(det) * normal - sign(det) * (dh.x * r1 + dh.y * r2)); }`);
  };
  return m;
}
function plainMaterial(kind) { // 'cloth' cover or 'edge' of the page block
  const m = new THREE.MeshStandardMaterial({ color: kind === 'edge' ? '#a8987a' : '#23272b', roughness: kind === 'edge' ? 0.95 : 0.78 }); m.customProgramCacheKey = () => 'lf-book-' + kind;
  m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vO; ${NOISE}`).replace('#include <color_fragment>', kind === 'edge' ? 'float ly = vnoise(vec3(vO.x * 6., vO.y * 7000., vO.z * 6.)) * .6 + vnoise(vec3(vO.x * 14., vO.y * 2300., vO.z * 14.)) * .4; diffuseColor.rgb *= .45 + .8 * ly; diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.7, .52, .36), smoothstep(.4, .7, fbm(vO * 40.)));'
      : 'float wv = sin(vO.x * 5200.) * sin(vO.z * 5200.); float wr = fbm(vO * 60.); float eg = smoothstep(.0028, .0, min(.1535 - abs(vO.x), .1085 - abs(vO.z)) + (wr - .5) * .003); diffuseColor.rgb *= .8 + .15 * wv * clamp(1.4 - fwidth(vO.x) * 3000., 0., 1.) + .4 * (wr - .4); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.17, .145, .11), eg * .8);'); };
  return m;
}

// ---------- the book ----------
const SPREAD = { log: ['logLeft', 'log', 0.55], first: ['firstLeft', 'first', 0.06], end: ['endLeft', 'end', 0.93], last: ['lastLeft', 'last', 0.96] };
export function makeNotebook({ page: start = 'log' } = {}) {
  const pw = PW / 1000, ph = PH / 1000, THICK = 0.0165, COV = 0.0026, group = new THREE.Group(); group.name = 'notebook'; const coverM = plainMaterial('cloth'), edgeM = plainMaterial('edge'), mats = [pageMaterial(), pageMaterial()], NX = 40;
  let split = 0.55, cur = null; const h = [THICK * split, THICK * (1 - split)]; // thickness of the left and right halves
  const blockGeo = () => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((NX + 1) * 2 * 3), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((NX + 1) * 2 * 2), 2)); const ix = []; for (let i = 0; i < NX; i++) { const a = i * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } g.setIndex(ix); return g; };
  const halves = [0, 1].map(s => { const g = new THREE.Group(); g.name = s ? 'bookRight' : 'bookLeft'; const pageMesh = new THREE.Mesh(blockGeo(), mats[s]); pageMesh.name = s ? 'pageRight' : 'pageLeft'; const eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(((NX + 1) * 4 + 4) * 3), 3)); const ix = []; for (let e = 0; e < 2; e++) for (let i = 0; i < NX; i++) { const a = (e * (NX + 1) + i) * 2; (e ^ s) ? ix.push(a, a + 2, a + 1, a + 1, a + 2, a + 3) : ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } const b = (NX + 1) * 4; s ? ix.push(b, b + 2, b + 1, b + 1, b + 2, b + 3) : ix.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); eg.setIndex(ix);
    const em = edgeM.clone(); em.onBeforeCompile = edgeM.onBeforeCompile; em.customProgramCacheKey = edgeM.customProgramCacheKey; em.side = THREE.DoubleSide; const edge = new THREE.Mesh(eg, em), cov = new THREE.Mesh(new THREE.BoxGeometry(pw + 0.0045, COV, ph + 0.007, 1, 1, 1), coverM); cov.geometry.translate((s ? 1 : -1) * (pw + 0.0045) / 2, COV / 2, 0); for (const m of [pageMesh, edge, cov]) { m.castShadow = m.receiveShadow = true; g.add(m); } group.add(g); return { g, pageMesh, edge, cov }; });
  const spine = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, ph + 0.007, 20, 1, true, 0, PI), plainMaterial('cloth')); spine.material.side = THREE.DoubleSide; spine.castShadow = true; spine.rotation.x = PI / 2; group.add(spine);
  const topAt = (s, u, H) => H * (1 - Math.exp(-u / 0.011)) + 0.0021 * Math.sin(clamp(u / pw) * PI) * (H > 0.002 ? 1 : 0.4) - 0.0016 * Math.min(1, H / 0.008) * Math.pow(clamp(u / pw), 6); // dips into the gutter, swells, settles at the fore edge
  function shape() { for (const s of [0, 1]) { const H = Math.max(0.0006, THICK * (s ? 1 - split : split)), sg = s ? 1 : -1, P = halves[s].pageMesh.geometry.attributes.position, U = halves[s].pageMesh.geometry.attributes.uv, E = halves[s].edge.geometry.attributes.position; h[s] = H;
    for (let i = 0; i <= NX; i++) { const u = pw * Math.pow(i / NX, 1.6), y = COV + topAt(s, u, H); for (const e of [0, 1]) { const z = (e ? 1 : -1) * ph / 2, j = i * 2 + (s ? e : 1 - e); P.setXYZ(j, i ? sg * u : -sg * 0.0009, i ? y : y - 0.0004, z); U.setXY(j, s ? u / pw : 1 - u / pw, e ? 0 : 1); const q = (e * (NX + 1) + i) * 2; E.setXYZ(q, sg * u, y - 0.0001, z); E.setXYZ(q + 1, sg * u, COV * 0.9, z); } if (i === NX) { const b = (NX + 1) * 4; E.setXYZ(b, sg * u, y - 0.0001, -ph / 2); E.setXYZ(b + 1, sg * u, COV * 0.9, -ph / 2); E.setXYZ(b + 2, sg * u, y - 0.0001, ph / 2); E.setXYZ(b + 3, sg * u, COV * 0.9, ph / 2); } }
    for (const m of [halves[s].pageMesh, halves[s].edge]) { for (const a of Object.values(m.geometry.attributes)) a.needsUpdate = true; m.geometry.computeVertexNormals(); m.geometry.computeBoundingSphere(); } } }
  function put(s, name) { const { tex, lines, def } = inkPage(name), u = mats[s].userData.u; u.uInk.value = tex; u.uShow.value = tex; u.uPen.value = def.pen === 'ink' ? 1 : 0; u.uSeed.value = def.seed; u.uStain.value = def.stain; u.uSide.value = s ? 1 : -1; u.uPlain.value = def.plain || 0; u.uN.value = lines.length; const pitch = lines.length > 1 ? Math.round((lines[1].y - lines[0].y) / RULE) : 1; u.uPitch.value = pitch; for (let i = 0; i < MAXL; i++) { const L = lines[i]; u.uLn.value[i].set(L ? L.x0 : 0, L ? L.x1 : 0, 1, i && L ? L.y : 0); } if (lines.length) u.uLn.value[0].w = (lines[0].y - TOP) / RULE / pitch; mats[s].userData.y0 = lines[0]?.y; return lines; }
  const local = (s, xmm, ymm) => { const u = s ? xmm / 1000 : (PW - xmm) / 1000; return new THREE.Vector3((s ? 1 : -1) * u, COV + topAt(s, u, h[s]), (ymm / 1000) - ph / 2); }; // point on the open page, in group space
  const api = { group, size: [pw, ph], left: halves[0].g, right: halves[1].g, thickness: THICK + 2 * COV,
    // 0 = shut (front cover up, on the right of the spine), 1 = lying open
    open(k) { k = clamp(k); const a = (1 - k) * PI, L = halves[0].g, R = halves[1].g, top = COV + h[1], total = 2 * COV + THICK; L.rotation.z = -a; L.position.set(0, (total) * Math.sin(a / 2) ** 2, 0); R.position.set(0, 0, 0); spine.position.set(0, total * 0.5 * Math.sin(a / 2) ** 2, 0); const r = Math.max(0.0012, total * 0.5 * Math.sin(a / 2)); spine.scale.set(r, 1, Math.max(0.0012, total * 0.5 * Math.sin(a / 2) ** 2)); spine.rotation.set(PI / 2, 0, 0); spine.visible = k < 0.98; return api; },
    // which spread it is open at. Returns { name, lines, pageCenter, reveal, revealAll, revealUpTo, pointAt }
    page(name = 'log') { const [l, r, sp] = SPREAD[name]; split = sp; shape(); put(0, l); const lines = put(1, r), u = mats[1].userData.u;
      return (cur = api.current = { name, text: lines.map(L => L.parts.map(p => p[1]).join(' ')), lines: lines.map(L => ({ index: L.i, text: L.parts.map(p => p[1]).join(' '), y: L.y, v: 1 - L.y / PH, xHeight: L.size / 1000, x0: local(1, L.x0, L.y - L.size / 2), pos: local(1, (L.x0 + L.x1) / 2, L.y - L.size / 2), x1: local(1, L.x1, L.y - L.size / 2) })), pageCenter: local(1, PW / 2, PH / 2),
        reveal(i, k) { u.uLn.value[i].z = clamp(k); return cur; }, revealAll(k) { lines.forEach((_, i) => (u.uLn.value[i].z = clamp(k))); return cur; }, // reveal: a line writes itself from left to right
        revealUpTo(q) { lines.forEach((_, i) => (u.uLn.value[i].z = clamp(q - i))); return cur; }, // q = 2.4: two whole lines and 40% of the third
        find(text) { return cur.lines.findIndex(L => L.text === text); }, pointAt(i, k = 0.5) { const L = lines[i]; return local(1, lerp(L.x0, L.x1, k), L.y - L.size / 2); } }); } };
  api.page(start); api.open(1); return api;
}
