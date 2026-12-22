// Procedural renderer for the "More trees than stars" explainer.
// render(t) draws frame at time t (seconds) onto #c. Data (TL, VO) are injected as globals.
/* global TL, VO */
const W = 1080, H = 1920;
const cv = document.getElementById('c');
const ctx = cv.getContext('2d');

const C = {
  navy: [11, 16, 38], forest: [14, 42, 28],
  white: '#F5F7FF', green: '#3DDC84', gold: '#FFC83D',
  land: '#2C9A5F', ocean: '#0F3E6E', tree: '#3DDC84', treeDark: '#1F8A50', trunk: '#5B4030',
};
const F_HEAD = 'Montserrat';

// ---------- math ----------
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, k) => a + (b - a) * k;
const prog = (t, a, b) => clamp((t - a) / (b - a));
const eio = k => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const eout = k => 1 - Math.pow(1 - k, 3);
const ein = k => k * k * k;
const eback = k => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2); };
const smooth = (a, b, t) => { const k = prog(t, a, b); return k * k * (3 - 2 * k); };
function rng(seed) { return () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; }; }
const mixc = (a, b, k) => a.map((v, i) => Math.round(lerp(v, b[i], k)));
const rgb = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
// fade in over [a,b], out over [c,d]
const env = (t, a, b, c, d) => Math.min(prog(t, a, b), c == null ? 1 : 1 - prog(t, c, d));

// ---------- precomputed data ----------
const R1 = rng(7);
const gauss = r => { let u = 0; for (let i = 0; i < 3; i++) u += r(); return (u / 3 - 0.5) * 2; };
const GAL = [];
for (let i = 0; i < 1700; i++) {
  let r, th;
  if (i < 380) { r = Math.abs(gauss(R1)) * 95 + 4; th = R1() * Math.PI * 2; }
  else { const arm = i % 2; r = 28 + Math.pow(R1(), 0.85) * 400; th = arm * Math.PI + Math.log(r / 28) * 2.35 + gauss(R1) * (0.55 - r / 1400); }
  const cr = R1();
  GAL.push({
    r, th, s: 0.8 + R1() * 2.2 * (i < 380 ? 0.8 : 1), a: 0.45 + R1() * 0.55,
    col: cr < 0.14 ? '255,200,61' : cr < 0.25 ? '170,190,255' : '245,247,255',
    sx: 60 + R1() * 960, sy: 300 + R1() * 1250, appear: 1.0 + R1() * 1.1, delay: R1() * 0.5,
    tw: R1() * 6.28,
  });
}
GAL[0].sx = 540; GAL[0].sy = 900; GAL[0].appear = 0.4; GAL[0].s = 3.2; GAL[0].a = 1; GAL[0].col = '245,247,255';
const FIELD = [];
{ const r = rng(11); for (let i = 0; i < 320; i++) FIELD.push({ x: r() * W, y: r() * H, s: 0.6 + r() * 1.8, a: 0.3 + r() * 0.7, ph: r() * 6.28, sp: 1 + r() * 3 }); }

// continents as spherical blobs (lon, lat, radius deg)
const BLOBS = [
  [-100, 45, 18], [-90, 34, 12], [-115, 56, 14], [-78, 50, 10], [-100, 24, 8], [-150, 63, 9], [-42, 72, 9], [-88, 15, 5],
  [-60, -8, 14], [-64, -28, 10], [-69, -44, 6], [-55, 3, 9], [-40, -10, 6],
  [10, 50, 9], [26, 56, 9], [-3, 42, 5], [15, 64, 6],
  [20, 6, 16], [14, 20, 14], [26, -14, 12], [27, -28, 7], [-2, 12, 9], [38, 8, 7], [47, -19, 4],
  [80, 50, 20], [102, 40, 16], [112, 60, 16], [76, 23, 10], [104, 18, 8], [136, 46, 8], [58, 60, 14], [45, 28, 9], [138, 36, 4],
  [134, -24, 11], [145, -31, 6], [114, -3, 4], [124, 0, 4], [140, -5, 5],
];
const D2R = Math.PI / 180;
const GTREES = [];
{
  const r = rng(23);
  const tot = BLOBS.reduce((s, b) => s + b[2] * b[2], 0);
  for (let i = 0; i < 260; i++) {
    let k = r() * tot, b = BLOBS[0];
    for (const bb of BLOBS) { k -= bb[2] * bb[2]; if (k <= 0) { b = bb; break; } }
    const ang = r() * 6.28, d = Math.sqrt(r()) * b[2] * 0.85;
    GTREES.push({ lon: b[0] + Math.cos(ang) * d / Math.cos(b[1] * D2R), lat: b[1] + Math.sin(ang) * d, j: r(), type: r() < 0.45 ? 1 : 0, lose: r(), sz: 0.8 + r() * 0.5 });
  }
}
const FOREST = [];
{
  const r = rng(31);
  for (let row = 0; row < 4; row++) for (let i = 0; i < 9; i++) {
    FOREST.push({ x: 95 + i * 62 + (row % 2) * 31 + (r() - 0.5) * 14, y: 1010 + row * 52, h: 70 + r() * 34, type: r() < 0.5 ? 1 : 0, d: r() });
  }
  FOREST.sort((a, b) => a.y - b.y);
}

// ---------- drawing helpers ----------
function background(t) {
  const k = smooth(11, 17, t);
  const base = mixc(C.navy, C.forest, k);
  const top = mixc(base, [5, 8, 20], 0.55);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, rgb(top)); g.addColorStop(0.55, rgb(base)); g.addColorStop(1, rgb(mixc(base, [0, 0, 0], 0.25)));
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // soft vignette
  const v = ctx.createRadialGradient(W / 2, H * 0.48, 300, W / 2, H * 0.48, 1150);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, `rgba(0,0,0,${0.45 + 0.2 * env(t, 23.5, 24.5, 26.8, 27.4)})`);
  ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  const black = 1 - smooth(0.3, 2.4, t);
  if (black > 0) { ctx.fillStyle = `rgba(0,0,0,${black})`; ctx.fillRect(0, 0, W, H); }
}

function starfield(t, alpha, zoom = 1, yMax = H, cx = W / 2, cy = 900) {
  if (alpha <= 0) return;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (const s of FIELD) {
    const x = cx + (s.x - cx) * zoom, y = cy + (s.y - cy) * zoom;
    if (y > yMax || x < -5 || x > W + 5 || y < 0) continue;
    const tw = 0.55 + 0.45 * Math.sin(t * s.sp + s.ph);
    ctx.fillStyle = `rgba(245,247,255,${alpha * s.a * tw})`;
    ctx.beginPath(); ctx.arc(x, y, s.s, 0, 6.283); ctx.fill();
  }
  ctx.restore();
}

function glow(x, y, r, col, a) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${col},${a})`); g.addColorStop(0.35, `rgba(${col},${a * 0.35})`); g.addColorStop(1, `rgba(${col},0)`);
  ctx.fillStyle = g; ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
}

// galaxy: form = 0 scattered .. 1 spiral
function galaxy(t, cx, cy, scale, alpha, form = 1, appearAll = true) {
  if (alpha <= 0 || scale <= 0.001) return;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  const rot = t * 0.22;
  if (form > 0.3) glow(cx, cy, 260 * scale, '255,220,150', 0.55 * alpha * clamp((form - 0.3) / 0.7));
  for (let i = 0; i < GAL.length; i++) {
    const p = GAL[i];
    let a = p.a * alpha;
    if (!appearAll) {
      const ap = prog(t, p.appear, p.appear + 0.35);
      if (ap <= 0) continue;
      a *= ap * (i === 0 ? 0.75 + 0.25 * Math.sin(t * 9) : 1);
    }
    const th = p.th + rot * (1 + 30 / (p.r + 10));
    const gx = cx + Math.cos(th) * p.r * scale, gy = cy + Math.sin(th) * p.r * scale * 0.62;
    const f = clamp((form - p.delay * 0.4) / 0.6);
    const fe = eio(f);
    const x = lerp(p.sx, gx, fe), y = lerp(p.sy, gy, fe);
    const sz = Math.max(0.6, p.s * lerp(1, Math.max(0.55, scale), fe));
    a *= 0.75 + 0.25 * Math.sin(t * 3 + p.tw);
    ctx.fillStyle = `rgba(${p.col},${a})`;
    ctx.beginPath(); ctx.arc(x, y, sz, 0, 6.283); ctx.fill();
  }
  if (form > 0.5) glow(cx, cy, 70 * scale + 8, '255,250,235', 0.9 * alpha * clamp((form - 0.5) * 2));
  ctx.restore();
}

function firstStar(t) { // the single blinking star, with a flare
  const a = env(t, 0.4, 0.6, 2.2, 2.8) * (0.7 + 0.3 * Math.sin(t * 11));
  if (a <= 0) return;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  glow(540, 900, 46, '245,247,255', 0.8 * a);
  ctx.strokeStyle = `rgba(245,247,255,${0.7 * a})`; ctx.lineWidth = 2;
  const L = 26 + 6 * Math.sin(t * 7);
  ctx.beginPath(); ctx.moveTo(540 - L, 900); ctx.lineTo(540 + L, 900); ctx.moveTo(540, 900 - L); ctx.lineTo(540, 900 + L); ctx.stroke();
  ctx.restore();
}

function project(lon, lat, lon0, lat0) {
  const l = (lon - lon0) * D2R, p = lat * D2R, p0 = lat0 * D2R;
  return [Math.cos(p) * Math.sin(l), Math.cos(p0) * Math.sin(p) - Math.sin(p0) * Math.cos(p) * Math.cos(l), Math.sin(p0) * Math.sin(p) + Math.cos(p0) * Math.cos(p) * Math.cos(l)];
}
function offsetPt(lon, lat, ang, dist) { // spherical offset by dist degrees along bearing ang
  const p1 = lat * D2R, l1 = lon * D2R, d = dist * D2R;
  const p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(ang));
  const l2 = l1 + Math.atan2(Math.sin(ang) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2));
  return [l2 / D2R, p2 / D2R];
}

function drawTree(x, y, h, type, k, col = C.tree, dark = C.treeDark) {
  if (k <= 0) return;
  const s = eback(clamp(k));
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.fillStyle = C.trunk;
  ctx.fillRect(-h * 0.06, -h * 0.32, h * 0.12, h * 0.32);
  if (type === 1) { // pine
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.moveTo(0, -h); ctx.lineTo(h * 0.34, -h * 0.24); ctx.lineTo(-h * 0.34, -h * 0.24); ctx.closePath(); ctx.fill();
    ctx.fillStyle = dark;
    ctx.beginPath(); ctx.moveTo(0, -h); ctx.lineTo(h * 0.34, -h * 0.24); ctx.lineTo(0, -h * 0.24); ctx.closePath(); ctx.fill();
  } else { // round
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.arc(0, -h * 0.62, h * 0.34, 0, 6.283); ctx.fill();
    ctx.fillStyle = dark;
    ctx.beginPath(); ctx.arc(0, -h * 0.62, h * 0.34, -Math.PI / 2, Math.PI / 2); ctx.fill();
  }
  ctx.restore();
}

// globe with spinning continents; treeK(tree) -> sprout progress 0..1 (or <=0 hidden)
function globe(t, cx, cy, R, alpha, treeK, lon0 = -20 + t * 9) {
  if (alpha <= 0 || R <= 1) return;
  const lat0 = 18;
  ctx.save(); ctx.globalAlpha = alpha;
  // atmosphere
  const ag = ctx.createRadialGradient(cx, cy, R * 0.9, cx, cy, R * 1.35);
  ag.addColorStop(0, 'rgba(61,220,132,0.35)'); ag.addColorStop(1, 'rgba(61,220,132,0)');
  ctx.fillStyle = ag; ctx.beginPath(); ctx.arc(cx, cy, R * 1.35, 0, 6.283); ctx.fill();
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, 6.283); ctx.clip();
  ctx.fillStyle = C.ocean; ctx.fillRect(cx - R, cy - R, 2 * R, 2 * R);
  ctx.fillStyle = C.land;
  for (const b of BLOBS) {
    const c = project(b[0], b[1], lon0, lat0);
    if (c[2] < -Math.sin((b[2] + 2) * D2R)) continue;
    ctx.beginPath();
    for (let i = 0; i <= 20; i++) {
      const [lo, la] = offsetPt(b[0], b[1], (i / 20) * 6.283, b[2]);
      let [x, y, z] = project(lo, la, lon0, lat0);
      if (z < 0) { const n = Math.hypot(x, y) || 1; x /= n; y /= n; }
      const px = cx + x * R, py = cy - y * R;
      i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
    }
    ctx.fill();
  }
  // trees
  const pts = [];
  for (const tr of GTREES) {
    const k = treeK(tr);
    if (k <= 0) continue;
    const [x, y, z] = project(tr.lon, tr.lat, lon0, lat0);
    if (z < 0.12) continue;
    pts.push([cx + x * R, cy - y * R, z, tr, k]);
  }
  pts.sort((a, b) => a[1] - b[1]);
  for (const [x, y, z, tr, k] of pts) drawTree(x, y + 5, (R / 290) * 34 * tr.sz * (0.45 + 0.55 * z), tr.type, k);
  // shading
  const sh = ctx.createRadialGradient(cx - R * 0.4, cy - R * 0.45, R * 0.1, cx, cy, R * 1.05);
  sh.addColorStop(0, 'rgba(255,255,255,0.16)'); sh.addColorStop(0.55, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,0,0,0.45)');
  ctx.fillStyle = sh; ctx.fillRect(cx - R, cy - R, 2 * R, 2 * R);
  ctx.restore();
  ctx.strokeStyle = 'rgba(61,220,132,0.55)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, 6.283); ctx.stroke();
  ctx.restore();
}

// ---------- text ----------
function setFont(size, weight = 800) { ctx.font = `${weight} ${size}px ${F_HEAD}`; }
function headline(h, t) {
  const outA = h.out ? 1 - prog(t, h.out[0], h.out[1]) : 1;
  if (outA <= 0 || t < h.t0) return;
  setFont(h.size);
  const gap = h.size * 0.28, lh = h.size * 1.12;
  let k = 0;
  h.lines.forEach((line, li) => {
    const ws = line.map(w => (w === '[TREE]' ? h.size * 0.85 : ctx.measureText(w).width));
    const total = ws.reduce((a, b) => a + b, 0) + gap * (line.length - 1);
    let x = W / 2 - total / 2;
    const y = h.y + li * lh;
    line.forEach((w, wi) => {
      const st = h.t0 + k * h.iv; k++;
      const p = prog(t, st, st + 0.38);
      const cx = x + ws[wi] / 2; x += ws[wi] + gap;
      if (p <= 0) return;
      const s = eback(p), a = clamp(p * 2.5) * outA;
      ctx.save(); ctx.translate(cx, y); ctx.scale(s, s); ctx.globalAlpha = a;
      ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 24; ctx.shadowOffsetY = 6;
      if (w === '[TREE]') { ctx.shadowBlur = 0; drawTree(0, h.size * 0.42, h.size * 0.95, 0, 1); }
      else {
        ctx.fillStyle = (h.gold || []).includes(w) ? C.gold : (h.green || []).includes(w) ? C.green : C.white;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(w, 0, 0);
      }
      ctx.restore();
    });
  });
}

// fixed-cell digits so the counter doesn't jitter
function monoText(str, cx, cy, size, color, alpha = 1) {
  setFont(size);
  const cell = ch => (ch === ',' ? size * 0.3 : ch === ' ' ? size * 0.3 : /[0-9]/.test(ch) ? size * 0.7 : ctx.measureText(ch).width);
  const total = [...str].reduce((s, ch) => s + cell(ch), 0);
  let x = cx - total / 2;
  ctx.save(); ctx.globalAlpha = alpha; ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 20; ctx.shadowOffsetY = 5;
  for (const ch of str) { const w = cell(ch); ctx.fillText(ch, x + w / 2, cy); x += w; }
  ctx.restore();
}
function text(str, x, y, size, color, alpha = 1, weight = 800, scale = 1, spacing = 0) {
  if (alpha <= 0) return;
  ctx.save(); ctx.translate(x, y); ctx.scale(scale, scale); setFont(size, weight);
  ctx.globalAlpha = alpha; ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (spacing) ctx.letterSpacing = spacing + 'px';
  ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 20; ctx.shadowOffsetY = 5;
  ctx.fillText(str, 0, 0); ctx.restore();
}
const commas = n => Math.floor(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');

// ---------- captions ----------
const CAP_SIZE = 58, CAP_Y = 1478, CAP_MAXW = 900;
const CHUNKS = [];
(function buildChunks() {
  setFont(CAP_SIZE, 500);
  VO.forEach((line, li) => {
    let cur = [];
    const flush = () => { if (cur.length) { cur.li = li; CHUNKS.push(cur); } cur = []; };
    line.words.forEach((w, i) => {
      const trial = [...cur, w].map(x => x.w).join(' ');
      if (cur.length >= 4 || ctx.measureText(trial).width > CAP_MAXW) flush();
      cur.push(w);
      if (/,$/.test(w.w)) flush();
    });
    flush();
  });
  for (let i = 0; i < CHUNKS.length; i++) {
    const c = CHUNKS[i];
    c.start = c[0].t0 - 0.08;
    const next = CHUNKS[i + 1];
    const end = c[c.length - 1].t1 + 0.45;
    c.end = next && next[0].t0 - 0.08 < end ? next[0].t0 - 0.08 : end;
    // chunks of the same sentence hand over without fading
    c.joinNext = !!(next && next.li === c.li && Math.abs(c.end - (next[0].t0 - 0.08)) < 1e-6);
    if (c.joinNext) next.joinPrev = true;
  }
})();
function captions(t) {
  const c = CHUNKS.find(ch => t >= ch.start && t < ch.end);
  if (!c) return;
  setFont(CAP_SIZE, 500);
  const sp = ctx.measureText(' ').width;
  const ws = c.map(w => ctx.measureText(w.w).width);
  const total = ws.reduce((a, b) => a + b, 0) + sp * (c.length - 1);
  const pin = c.joinPrev ? 1 : eout(prog(t, c.start, c.start + 0.14));
  const pout = c.joinNext ? 0 : prog(t, c.end - 0.1, c.end);
  const a = pin * (1 - pout);
  const y = CAP_Y + (1 - pin) * 18;
  let x = W / 2 - total / 2;
  ctx.save(); ctx.globalAlpha = a; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  c.forEach((w, i) => {
    const nextT = i < c.length - 1 ? c[i + 1].t0 : w.t1 + 0.25;
    const active = t >= w.t0 - 0.04 && t < nextT - 0.04;
    if (active) {
      const k = eout(prog(t, w.t0 - 0.04, w.t0 + 0.04));
      const px = 12, py = 10, hh = CAP_SIZE * 0.62 + py;
      ctx.save(); ctx.fillStyle = C.gold; ctx.globalAlpha = a * k;
      const cx = x + ws[i] / 2, sc = 0.85 + 0.15 * k;
      ctx.translate(cx, y); ctx.scale(sc, sc);
      ctx.beginPath(); ctx.roundRect(-ws[i] / 2 - px, -hh, ws[i] + 2 * px, hh * 2, 14); ctx.fill();
      ctx.restore();
      ctx.fillStyle = k > 0.4 ? '#0B1026' : C.white;
    } else {
      ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 3;
      ctx.fillStyle = t >= w.t0 ? C.white : 'rgba(245,247,255,0.78)';
    }
    ctx.fillText(w.w, x, y + 2);
    ctx.shadowColor = 'transparent';
    x += ws[i] + sp;
  });
  ctx.restore();
}

// ---------- scenes ----------
function sceneGalaxy(t) {
  if (t > 10.1) return;
  // S1 formation, S2 zoom out, S3 collapse into a dot
  const form = eio(prog(t, 2.0, 3.6));
  const zoom = eio(prog(t, 4.0, 5.3));
  let scale = lerp(1.05, 0.62, zoom);
  let cy = lerp(930, 820, zoom);
  const col = eio(prog(t, 9.4, 10.0));
  scale *= 1 - col;
  cy = lerp(cy, 640, col);
  galaxy(t, 540, cy, scale, 1, form, t > 3.0);
  firstStar(t);
  if (col > 0) { // glowing dot
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    glow(540, cy, 40 + 90 * col, '255,220,150', 0.9 * col);
    ctx.restore();
  }
}

function dotDrop(t) {
  if (t < 10.0 || t > 11.3) return;
  const k = ein(prog(t, 10.0, 10.55));
  const y = lerp(640, 735, k);
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  if (t < 10.6) { glow(540, y, 120, '255,220,150', 0.95); glow(540, y, 30, '255,255,255', 1); }
  const r = prog(t, 10.55, 11.2); // landing ripple
  if (r > 0 && r < 1) {
    ctx.strokeStyle = `rgba(255,200,61,${(1 - r) * 0.9})`; ctx.lineWidth = 6 * (1 - r) + 1;
    ctx.beginPath(); ctx.ellipse(540, 735, 40 + 360 * eout(r), (40 + 360 * eout(r)) * 0.35, 0, 0, 6.283); ctx.stroke();
    glow(540, 735, 220 * (1 - r) + 40, '255,240,200', (1 - r) * 0.8);
  }
  ctx.restore();
}

function sceneEarth(t) {
  // S3: earth rises spinning, trees sprout in a wave. S5: earth returns, trees fade.
  if (t >= 10.0 && t < 16.3) {
    const k = eback(prog(t, 10.0, 10.75));
    const out = eio(prog(t, 15.7, 16.25));
    const cy = lerp(1650, 1010, k) + out * 700;
    const R = 290 * (0.6 + 0.4 * clamp(k)) * (1 + 0.05 * eio(prog(t, 12.5, 15.7)));
    const lon0 = -20 + 11.0 * 9;
    globe(t, 540, cy, R, 1 - out, tr => {
      let dl = ((tr.lon - lon0 + 540) % 360) - 180; // -180..180 relative to centre at t=11
      const st = TL.sprout[0] + clamp((dl + 90) / 200) * (TL.sprout[1] - TL.sprout[0] - 0.4) + tr.j * 0.25;
      return prog(t, st, st + 0.4);
    });
  }
  if (t >= 22.9 && t < 27.5) {
    const k = eback(prog(t, 22.95, 23.7));
    const out = eio(prog(t, 26.85, 27.4));
    const cy = lerp(1650, 925, k) + out * 750;
    const R = 245 * (0.6 + 0.4 * clamp(k));
    globe(t, 540, cy, R, 1 - out, tr => {
      if (tr.lose < 0.4) { const st = 24.0 + (tr.lose / 0.4) * 2.6; return 1 - prog(t, st, st + 0.45); }
      return 1;
    }, 30 + (t - 23) * 7);
  }
}

function counter2(t) {
  const c = TL.counter2;
  const out = 1 - prog(t, 9.3, 9.7);
  if (t < c.t0 - 0.2 || out <= 0) return;
  const inA = prog(t, c.t0 - 0.2, c.t0 + 0.1);
  const v = c.to * eout(prog(t, c.t0, c.t1));
  const sw = prog(t, c.swap, c.swap + 0.35);
  const y = 1215;
  if (sw < 1) monoText(commas(v), 540, y, 76, C.white, inA * out * (1 - sw));
  if (sw > 0) {
    text('100–400', 540, y - 18, 118, C.gold, out * sw, 800, eback(sw));
    text('BILLION STARS', 540, y + 78, 52, C.white, out * prog(t, c.swap + 0.15, c.swap + 0.45), 800, 1, 4);
  }
}

function panel(x, y, w, h, fill, a) {
  ctx.save(); ctx.globalAlpha = a;
  ctx.fillStyle = fill; ctx.beginPath(); ctx.roundRect(x, y, w, h, 36); ctx.fill();
  ctx.strokeStyle = 'rgba(245,247,255,0.14)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.restore();
}

function sceneSplit(t) {
  if (t < 16.1 || t > 23.4) return;
  const inT = eio(prog(t, 16.15, 16.8)), outT = eio(prog(t, 22.75, 23.3));
  const slideTop = (1 - inT) * -1100 + outT * -1100, slideBot = (1 - inT) * 1100 + outT * 1100;
  const a = inT * (1 - outT);
  const c = TL.counter4;
  const p = eio(prog(t, c.t0, c.t1));
  const v = c.to * p;
  const unit = 60; // 7.5x tall green bar stays inside its own panel
  // --- top: galaxy ---
  ctx.save(); ctx.translate(slideTop, 0);
  panel(60, 290, 960, 540, 'rgba(11,16,38,0.82)', a);
  ctx.save(); ctx.beginPath(); ctx.roundRect(60, 290, 960, 540, 36); ctx.clip();
  starfield(t, 0.6 * a, 1, 830);
  galaxy(t, 330, 530, 0.4, a, 1);
  ctx.restore();
  text('~400 BILLION', 330, 742, 58, C.white, a);
  text('STARS IN THE MILKY WAY', 330, 795, 26, 'rgba(245,247,255,0.7)', a, 500, 1, 3);
  const gt = eout(prog(t, 16.6, 17.2));
  const passed = prog(t, 0, 1) && v >= 4e11;
  const pulse = passed ? Math.max(0, 1 - (t - (c.t0 + (c.t1 - c.t0) * invEio(4e11 / c.to))) / 0.6) : 0;
  ctx.save(); ctx.globalAlpha = a;
  ctx.fillStyle = C.gold; ctx.beginPath(); ctx.roundRect(800, 800 - unit * gt, 140, unit * gt, [14, 14, 0, 0]); ctx.fill();
  if (pulse > 0) { ctx.strokeStyle = `rgba(255,200,61,${pulse})`; ctx.lineWidth = 4; ctx.beginPath(); ctx.roundRect(800 - 14 * (1 - pulse) - 6, 800 - unit - 14 * (1 - pulse) - 6, 152 + 28 * (1 - pulse), unit + 12 + 28 * (1 - pulse), 18); ctx.stroke(); }
  ctx.restore();
  text('1×', 870, 800 - unit * gt - 34, 40, C.gold, a * gt);
  ctx.restore();
  // --- bottom: forest ---
  ctx.save(); ctx.translate(slideBot, 0);
  panel(60, 850, 960, 540, 'rgba(8,30,18,0.82)', a);
  for (const f of FOREST) drawTree(f.x, f.y + 40, f.h, f.type, prog(t, 16.75 + f.d * 0.9, 17.15 + f.d * 0.9));
  const done = prog(t, c.t1, c.t1 + 0.3);
  const label = p >= 1 ? '3 TRILLION' : v < 1e12 ? `${Math.floor(v / 1e9)} BILLION` : `${(v / 1e12).toFixed(2)} TRILLION`;
  const lc = v >= 4e11 && p < 1 ? C.white : p >= 1 ? C.gold : C.white;
  text(label, 345, 1296, 62, lc, a * prog(t, c.t0 - 0.3, c.t0), 800, 1 + 0.12 * Math.sin(done * Math.PI));
  text('TREES ON EARTH', 345, 1350, 26, 'rgba(245,247,255,0.7)', a * prog(t, c.t0 - 0.3, c.t0), 500, 1, 3);
  const bh = unit * (v / 4e11);
  ctx.save(); ctx.globalAlpha = a;
  const bg = ctx.createLinearGradient(0, 1385 - bh, 0, 1385);
  bg.addColorStop(0, '#7CF0B0'); bg.addColorStop(1, C.green);
  ctx.fillStyle = bg; ctx.beginPath(); ctx.roundRect(800, 1385 - bh, 140, Math.max(0.01, bh), [14, 14, 0, 0]); ctx.fill();
  ctx.restore();
  if (bh > 50) text(`${Math.max(1, Math.floor(v / 4e11))}×`, 870, 1385 - bh + 36, 36, '#0B1026', a * clamp((bh - 50) / 40));
  const bd = prog(t, 21.2, 21.6);
  if (bd > 0) {
    ctx.save(); ctx.globalAlpha = a; ctx.translate(345, 915); ctx.scale(eback(bd), eback(bd));
    ctx.fillStyle = C.gold; ctx.beginPath(); ctx.roundRect(-190, -36, 380, 72, 36); ctx.fill();
    ctx.restore();
    text('UP TO 7× MORE', 345, 917, 38, '#0B1026', a * clamp(bd * 2), 800, eback(bd));
  }
  ctx.restore();
}
function invEio(y) { // inverse of eio, by bisection
  let lo = 0, hi = 1; for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; eio(m) < y ? (lo = m) : (hi = m); } return (lo + hi) / 2;
}

function counter5(t) {
  const c = TL.counter5;
  const a = env(t, 23.5, 23.9, 26.8, 27.2);
  if (a <= 0) return;
  // low digits churn every frame so the countdown reads as live
  const fr = Math.floor(t * 30), churn = ((fr * 2654435761) % 1000003) / 1000003;
  const v = c.from - Math.max(0, t - c.t0) * c.rate - (t > c.t0 ? churn * 9.99e6 : 0);
  monoText(commas(v), 540, 1275, 70, C.white, a);
  text('TREES AND COUNTING DOWN', 540, 1345, 26, 'rgba(245,247,255,0.7)', a, 500, 1, 3);
  // small down arrow
  const bob = Math.sin(t * 6) * 5;
  ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = C.gold;
  ctx.beginPath(); ctx.moveTo(540, 1200 + bob); ctx.lineTo(522, 1178 + bob); ctx.lineTo(558, 1178 + bob); ctx.closePath(); ctx.fill();
  ctx.restore();
}

function sceneOutro(t) {
  if (t < 26.9) return;
  starfield(t, 0.9 * prog(t, 27.0, 27.9), 1, 1050);
  const a = prog(t, 27.1, 27.6);
  // ground mound
  ctx.save(); ctx.globalAlpha = a;
  const mg = ctx.createRadialGradient(540, 1390, 20, 540, 1390, 340);
  mg.addColorStop(0, 'rgba(61,220,132,0.35)'); mg.addColorStop(1, 'rgba(61,220,132,0)');
  ctx.fillStyle = mg; ctx.fillRect(140, 1150, 800, 420);
  ctx.fillStyle = '#123D27'; ctx.beginPath(); ctx.ellipse(540, 1395, 260, 46, 0, Math.PI, 0); ctx.fill();
  ctx.restore();
  // growing tree
  const tk = eout(prog(t, 27.4, 28.4));
  const h = 190 * tk;
  if (tk > 0) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    glow(540, 1260, 220, '61,220,132', 0.25 * prog(t, 28.2, 28.9));
    ctx.restore();
    ctx.fillStyle = C.trunk;
    ctx.beginPath(); ctx.moveTo(530, 1360); ctx.lineTo(550, 1360); ctx.lineTo(545, 1360 - h); ctx.lineTo(535, 1360 - h); ctx.closePath(); ctx.fill();
    const leaves = [[540, 1180, 72, 28.1], [492, 1215, 52, 28.25], [590, 1212, 54, 28.35], [540, 1132, 50, 28.45]];
    for (const [x, y, r, st] of leaves) {
      const k = eback(prog(t, st, st + 0.45));
      if (k <= 0) continue;
      ctx.fillStyle = C.green; ctx.beginPath(); ctx.arc(x, y, r * k, 0, 6.283); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.beginPath(); ctx.arc(x - r * 0.3 * k, y - r * 0.3 * k, r * 0.35 * k, 0, 6.283); ctx.fill();
    }
    // sparkles
    const sk = prog(t, 28.7, 29.8);
    if (sk > 0 && sk < 1) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 10; i++) { const an = i * 0.628 + 0.3, rr = 110 + 90 * eout(sk); glow(540 + Math.cos(an) * rr, 1175 + Math.sin(an) * rr * 0.8, 16, '255,200,61', (1 - sk)); }
      ctx.restore();
    }
  }
}

function render(t) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  background(t);
  // distant stars for the zoom-out (S2), fading as Earth arrives
  const zf = lerp(1.7, 1.0, eio(prog(t, 4.0, 5.3)));
  starfield(t, env(t, 4.0, 5.0, 9.6, 10.6), zf);
  sceneGalaxy(t);
  dotDrop(t);
  sceneEarth(t);
  counter2(t);
  sceneSplit(t);
  counter5(t);
  sceneOutro(t);
  for (const h of TL.headlines) headline(h, t);
  captions(t);
  const fin = prog(t, 29.75, 30); // tiny fade at the very end
  if (fin > 0) { ctx.fillStyle = `rgba(0,0,0,${fin * 0.6})`; ctx.fillRect(0, 0, W, H); }
}
window.render = render;
