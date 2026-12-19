// Procedural renderer: "Cleopatra lived closer to the Moon landing than to the Great Pyramid".
// render(t) draws the frame at time t (s) onto #c. TL (timeline.json) and VO (word timings) are globals.
/* global TL, VO */
const W = 1080, H = 1920;
const cv = document.getElementById('c');
const ctx = cv.getContext('2d');

const C = {
  sand: [233, 201, 139], space: [10, 10, 20],
  gold: '#D4A017', goldL: '#F0C445', goldD: '#A97E0C', lapis: '#1F4E9C', lapisL: '#3D7BE0',
  white: '#FFFFFF', red: '#FF4D4D', ink: '#0A0A14',
};
const HEAD = 'Bebas Neue', BODY = 'Inter';

// ---------- math ----------
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, k) => a + (b - a) * k;
const prog = (t, a, b) => clamp((t - a) / (b - a));
const eio = k => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const eout = k => 1 - Math.pow(1 - k, 3);
const ein = k => k * k * k;
const eback = k => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2); };
const env = (t, a, b, c, d) => Math.min(prog(t, a, b), c == null ? 1 : 1 - prog(t, c, d));
function rng(seed) { return () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; }; }
const mixc = (a, b, k) => a.map((v, i) => Math.round(lerp(v, b[i], k)));
const rgb = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

// ---------- world / camera ----------
const PX = 1.2; // px per year
const yx = y => (y + 2560) * PX; // year -> world x
const X = { pyr: yx(-2560), cleo: yx(-69), moon: yx(1969) - PX /* no year 0 */ };
const LINE_Y = 1180;
const SAND_END = X.cleo + 320, SPACE_START = X.moon - 650;

// camera keyframes: [time, worldX, zoom]
const CAM = [
  [4.0, -40, 1], [9.2, 0, 1],
  [12.6, X.cleo, 1], [15.2, X.cleo + 20, 1],
  [18.3, X.moon, 1], [20.9, X.moon + 15, 1],
  [22.1, (X.pyr + X.moon) / 2, 0.16], [26.0, (X.pyr + X.moon) / 2, 0.168],
  [26.9, 700, 0.42], [30, 690, 0.45],
];
function cam(t) {
  if (t <= CAM[0][0]) return { x: CAM[0][1], z: CAM[0][2] };
  for (let i = 0; i < CAM.length - 1; i++) {
    const [t0, x0, z0] = CAM[i], [t1, x1, z1] = CAM[i + 1];
    if (t <= t1) {
      const moving = Math.abs(x1 - x0) > 60 || Math.abs(z1 - z0) > 0.05;
      const k = moving ? eio(prog(t, t0, t1)) : prog(t, t0, t1);
      return { x: lerp(x0, x1, k), z: Math.exp(lerp(Math.log(z0), Math.log(z1), k)) };
    }
  }
  const l = CAM[CAM.length - 1]; return { x: l[1], z: l[2] };
}
let CAMX = 0, CAMZ = 1, ISC = 1; // current camera, icon scale
const sx = wx => 540 + (wx - CAMX) * CAMZ;
// darkness of the background at screen x (0 sand .. 1 space)
const darkAt = scrX => { const wx = CAMX + (scrX - 540) / CAMZ; return clamp((wx - SAND_END) / (SPACE_START - SAND_END)); };
const inkFor = d => (d < 0.5 ? C.ink : C.white);
const accentFor = d => (d < 0.5 ? C.lapis : C.gold);

// ---------- background ----------
const STARS = [];
{ const r = rng(3); for (let i = 0; i < 260; i++) STARS.push({ x: r() * W * 1.4, y: 260 + r() * 1300, s: 0.6 + r() * 1.9, a: 0.3 + r() * 0.7, ph: r() * 6.28, sp: 1 + r() * 3 }); }
function background(t) {
  const s1 = 1 - prog(t, 3.75, 4.25); // scene 1 uses a pure sand backdrop
  const g = ctx.createLinearGradient(sx(SAND_END), 0, sx(SPACE_START), 0);
  g.addColorStop(0, rgb(C.sand)); g.addColorStop(1, rgb(C.space));
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  if (s1 > 0) { ctx.fillStyle = rgb(C.sand, s1); ctx.fillRect(0, 0, W, H); }
  // warm sun haze on the sand side, vertical shading
  const v = ctx.createLinearGradient(0, 0, 0, H);
  v.addColorStop(0, 'rgba(255,255,255,0.10)'); v.addColorStop(0.6, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(60,30,0,0.22)');
  ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  // stars only where it is dark
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (const s of STARS) {
    const x = (((s.x - CAMX * CAMZ * 0.08) % (W * 1.4)) + W * 1.4) % (W * 1.4) - W * 0.2;
    const d = darkAt(x);
    if (d < 0.35) continue;
    const a = s.a * (d - 0.35) / 0.65 * (0.55 + 0.45 * Math.sin(t * s.sp + s.ph));
    ctx.fillStyle = `rgba(255,255,255,${a})`;
    ctx.beginPath(); ctx.arc(x, s.y, s.s, 0, 6.283); ctx.fill();
  }
  ctx.restore();
}

// ---------- icon drawings (origin = bottom centre, unit scale) ----------
function pyramid(t, build = 1) {
  // stepped pyramid of 8 rows; blocks appear one by one
  const rows = 8, bw = 52.5, bh = 32.5;
  let idx = 0; const total = 36;
  for (let r = 0; r < rows; r++) {
    const n = rows - r;
    for (let i = 0; i < n; i++) {
      const bt = TL.pyramid.t0 + (idx / total) * (TL.pyramid.t1 - TL.pyramid.t0);
      idx++;
      const k = build >= 1 ? 1 : prog(t, bt, bt + 0.22);
      if (k <= 0) continue;
      const x = (i - n / 2) * bw, y = -(r + 1) * bh;
      const drop = (1 - eout(k)) * -160;
      ctx.globalAlpha = Math.min(1, k * 3) * ctx.__a;
      const right = x + bw / 2 > 0;
      ctx.fillStyle = right ? C.goldD : C.goldL;
      ctx.fillRect(x + 1, y + drop + 1, bw - 2, bh - 2);
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fillRect(x + 1, y + drop + 1, bw - 2, 5);
    }
  }
  ctx.globalAlpha = ctx.__a;
  // capstone shine
  const cap = build >= 1 ? 1 : prog(t, TL.pyramid.t1, TL.pyramid.t1 + 0.4);
  if (cap > 0) {
    ctx.fillStyle = `rgba(255,255,255,${0.9 * cap})`;
    ctx.beginPath(); ctx.moveTo(0, -rows * bh - 26 * eback(cap)); ctx.lineTo(24, -rows * bh); ctx.lineTo(-24, -rows * bh); ctx.closePath(); ctx.fill();
  }
}

function cleopatra() {
  // stylised profile silhouette facing right, lapis with gold regalia
  ctx.fillStyle = C.lapis;
  // shoulders
  ctx.beginPath(); ctx.moveTo(-100, 0); ctx.quadraticCurveTo(-95, -62, -30, -78); ctx.lineTo(30, -78); ctx.quadraticCurveTo(95, -62, 100, 0); ctx.closePath(); ctx.fill();
  // neck
  ctx.fillRect(-12, -120, 36, 50);
  // long straight hair (behind)
  ctx.fillStyle = '#163A78';
  ctx.beginPath(); ctx.moveTo(-72, -248); ctx.lineTo(30, -262); ctx.lineTo(18, -110); ctx.lineTo(-76, -82); ctx.closePath(); ctx.fill();
  // face profile
  ctx.fillStyle = C.lapis;
  ctx.beginPath();
  ctx.moveTo(-10, -250);
  ctx.quadraticCurveTo(48, -258, 52, -212); // forehead
  ctx.lineTo(74, -178);                      // nose
  ctx.lineTo(56, -168);
  ctx.quadraticCurveTo(62, -160, 58, -154); // lips
  ctx.quadraticCurveTo(64, -146, 54, -140);
  ctx.quadraticCurveTo(52, -122, 30, -116); // chin
  ctx.lineTo(-10, -110);
  ctx.closePath(); ctx.fill();
  // hair front (bangs) over the forehead
  ctx.fillStyle = '#163A78';
  ctx.beginPath(); ctx.moveTo(-70, -250); ctx.quadraticCurveTo(-10, -278, 48, -238); ctx.lineTo(40, -212); ctx.lineTo(-30, -205); ctx.closePath(); ctx.fill();
  // eye with kohl line
  ctx.strokeStyle = C.white; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(30, -200); ctx.quadraticCurveTo(40, -206, 50, -200); ctx.lineTo(60, -203); ctx.stroke();
  // gold diadem + uraeus
  ctx.fillStyle = C.gold;
  ctx.beginPath(); ctx.moveTo(-72, -246); ctx.quadraticCurveTo(-10, -272, 50, -240); ctx.lineTo(48, -228); ctx.quadraticCurveTo(-10, -258, -72, -234); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(44, -242); ctx.quadraticCurveTo(66, -262, 54, -282); ctx.quadraticCurveTo(48, -270, 40, -262); ctx.closePath(); ctx.fill();
  // sun disc with horns
  ctx.beginPath(); ctx.arc(-12, -306, 30, 0, 6.283); ctx.fill();
  ctx.strokeStyle = C.gold; ctx.lineWidth = 9;
  ctx.beginPath(); ctx.moveTo(-58, -300); ctx.quadraticCurveTo(-56, -260, -12, -268); ctx.quadraticCurveTo(32, -260, 34, -300); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.arc(-20, -314, 9, 0, 6.283); ctx.fill();
  // usekh collar
  ctx.strokeStyle = C.gold; ctx.lineWidth = 10;
  ctx.beginPath(); ctx.arc(6, -86, 56, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
  ctx.strokeStyle = C.lapisL; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(6, -86, 44, 0.18 * Math.PI, 0.82 * Math.PI); ctx.stroke();
}

function rocket(t, flame = 0) {
  // body 70 x 220, nose up, origin = bottom of fins
  if (flame > 0) {
    const f = flame * (0.85 + 0.15 * Math.sin(t * 60));
    ctx.fillStyle = C.red; ctx.beginPath(); ctx.moveTo(-26, -16); ctx.quadraticCurveTo(0, 120 * f, 26, -16); ctx.closePath(); ctx.fill();
    ctx.fillStyle = C.goldL; ctx.beginPath(); ctx.moveTo(-16, -16); ctx.quadraticCurveTo(0, 80 * f, 16, -16); ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = C.red; // fins
  ctx.beginPath(); ctx.moveTo(-35, -70); ctx.lineTo(-62, 0); ctx.lineTo(-35, -14); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(35, -70); ctx.lineTo(62, 0); ctx.lineTo(35, -14); ctx.closePath(); ctx.fill();
  ctx.fillStyle = C.white;
  ctx.beginPath(); ctx.moveTo(-35, -14); ctx.lineTo(-35, -160); ctx.quadraticCurveTo(-30, -215, 0, -240); ctx.quadraticCurveTo(30, -215, 35, -160); ctx.lineTo(35, -14); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(10, -160, 25, 146);
  ctx.fillStyle = C.red; ctx.beginPath(); ctx.moveTo(-27, -200); ctx.quadraticCurveTo(0, -244, 27, -200); ctx.closePath(); ctx.fill();
  ctx.fillStyle = C.lapis; ctx.beginPath(); ctx.arc(0, -140, 17, 0, 6.283); ctx.fill();
  ctx.strokeStyle = '#C9D3E8'; ctx.lineWidth = 5; ctx.stroke();
  ctx.fillStyle = '#C9D3E8'; ctx.fillRect(-35, -40, 70, 8);
}

function moonFlag(k = 1, flagK = 1) {
  // moon dome sitting on the line, a flag planted on top
  const r = 110 * eout(k);
  if (r <= 0) return;
  ctx.fillStyle = '#C9CCD6';
  ctx.beginPath(); ctx.arc(0, 0, r, Math.PI, 0); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#A7ABB8';
  for (const [x, y, rr] of [[-50, -30, 16], [20, -62, 12], [55, -22, 10], [-14, -14, 8]]) { ctx.beginPath(); ctx.arc(x * r / 110, y * r / 110, rr * r / 110, 0, 6.283); ctx.fill(); }
  if (flagK > 0) {
    const f = eback(flagK);
    ctx.save(); ctx.translate(20, -r + 6); ctx.scale(1, f);
    ctx.fillStyle = '#E6E9F2'; ctx.fillRect(-3, -130, 6, 130);
    ctx.fillStyle = C.white; ctx.fillRect(3, -128, 74, 46);
    ctx.fillStyle = C.red; for (let i = 0; i < 4; i++) ctx.fillRect(3, -128 + i * 12, 74, 5);
    ctx.fillStyle = C.lapis; ctx.fillRect(3, -128, 30, 24);
    ctx.restore();
  }
}

function chariot(t) {
  ctx.fillStyle = C.ink;
  // horse (simplified)
  ctx.beginPath(); ctx.ellipse(70, -70, 46, 22, 0, 0, 6.283); ctx.fill();
  ctx.beginPath(); ctx.moveTo(100, -80); ctx.lineTo(128, -122); ctx.lineTo(146, -112); ctx.lineTo(118, -70); ctx.closePath(); ctx.fill();
  const g = Math.sin(t * 18) * 10;
  ctx.lineWidth = 8; ctx.strokeStyle = C.ink; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(42, -56); ctx.lineTo(36 + g, -2); ctx.moveTo(98, -56); ctx.lineTo(104 - g, -2); ctx.stroke();
  // car + wheel
  ctx.fillStyle = C.gold; ctx.beginPath(); ctx.moveTo(-60, -40); ctx.lineTo(-10, -40); ctx.lineTo(0, -95); ctx.lineTo(-50, -95); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = C.ink; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.moveTo(-5, -55); ctx.lineTo(30, -66); ctx.stroke();
  ctx.beginPath(); ctx.arc(-35, -32, 30, 0, 6.283); ctx.stroke();
  for (let i = 0; i < 4; i++) { const a = t * 9 + i * Math.PI / 4; ctx.beginPath(); ctx.moveTo(-35 - Math.cos(a) * 30, -32 - Math.sin(a) * 30); ctx.lineTo(-35 + Math.cos(a) * 30, -32 + Math.sin(a) * 30); ctx.stroke(); }
}
function scroll() {
  ctx.fillStyle = '#F3E2B5'; ctx.fillRect(-60, -150, 120, 120);
  ctx.fillStyle = C.goldD; ctx.beginPath(); ctx.roundRect(-72, -164, 144, 26, 13); ctx.fill(); ctx.beginPath(); ctx.roundRect(-72, -42, 144, 26, 13); ctx.fill();
  ctx.strokeStyle = 'rgba(10,10,20,0.45)'; ctx.lineWidth = 5;
  for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(-42, -120 + i * 20); ctx.lineTo(42 - (i % 2) * 22, -120 + i * 20); ctx.stroke(); }
}
function temple() {
  ctx.fillStyle = '#F7F1E3';
  ctx.beginPath(); ctx.moveTo(-110, -150); ctx.lineTo(0, -200); ctx.lineTo(110, -150); ctx.closePath(); ctx.fill();
  ctx.fillRect(-110, -150, 220, 16); ctx.fillRect(-120, -20, 240, 20);
  for (let i = 0; i < 5; i++) ctx.fillRect(-96 + i * 44, -134, 18, 114);
  ctx.fillStyle = 'rgba(10,10,20,0.15)'; ctx.fillRect(-120, -8, 240, 8);
}
function castle() {
  ctx.fillStyle = '#9AA3B8';
  ctx.fillRect(-90, -120, 180, 120);
  for (let i = 0; i < 5; i++) ctx.fillRect(-90 + i * 40, -140, 22, 22);
  ctx.fillRect(-30, -190, 60, 80);
  for (let i = 0; i < 3; i++) ctx.fillRect(-30 + i * 22, -206, 14, 18);
  ctx.fillStyle = C.ink; ctx.beginPath(); ctx.arc(0, -40, 22, Math.PI, 0); ctx.fillRect(-22, -40, 44, 40); ctx.fill();
  ctx.fillStyle = C.red; ctx.beginPath(); ctx.moveTo(0, -206); ctx.lineTo(0, -250); ctx.lineTo(34, -238); ctx.lineTo(0, -226); ctx.fill();
}
function ship() {
  ctx.fillStyle = '#7A4E2D';
  ctx.beginPath(); ctx.moveTo(-110, -50); ctx.lineTo(110, -50); ctx.lineTo(80, 0); ctx.lineTo(-80, 0); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#5B3A20'; ctx.fillRect(-4, -210, 8, 160);
  ctx.fillStyle = C.white;
  ctx.beginPath(); ctx.moveTo(6, -200); ctx.quadraticCurveTo(70, -150, 6, -70); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(-6, -180); ctx.quadraticCurveTo(-60, -140, -6, -80); ctx.closePath(); ctx.fill();
  ctx.fillStyle = C.red; ctx.fillRect(0, -226, 30, 14);
}
function bulb(t) {
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(0, -130, 10, 0, -130, 120); g.addColorStop(0, 'rgba(255,220,120,0.55)'); g.addColorStop(1, 'rgba(255,220,120,0)');
  ctx.fillStyle = g; ctx.fillRect(-120, -250, 240, 240); ctx.restore();
  ctx.fillStyle = C.goldL; ctx.beginPath(); ctx.arc(0, -140, 52, 0, 6.283); ctx.fill();
  ctx.beginPath(); ctx.moveTo(-28, -100); ctx.lineTo(28, -100); ctx.lineTo(20, -60); ctx.lineTo(-20, -60); ctx.fill();
  ctx.fillStyle = '#9AA3B8'; ctx.fillRect(-22, -60, 44, 40);
  ctx.strokeStyle = C.goldD; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(-14, -100); ctx.lineTo(-8, -150); ctx.lineTo(0, -130); ctx.lineTo(8, -150); ctx.lineTo(14, -100); ctx.stroke();
}
function mammoth(t, walk) {
  // facing right; walk = 0..1 gait amount
  const ph = t * 9;
  const legs = [[-58, 0.0], [-28, Math.PI], [30, Math.PI * 0.5], [60, Math.PI * 1.5]];
  ctx.fillStyle = '#5E3A1E';
  for (const [x, p] of legs) { const sw = Math.sin(ph + p) * 12 * walk; ctx.beginPath(); ctx.roundRect(x - 14 + sw * 0.4, -78, 28, 78 - Math.max(0, Math.cos(ph + p)) * 8 * walk, 10); ctx.fill(); }
  const bob = Math.abs(Math.sin(ph)) * 4 * walk;
  ctx.save(); ctx.translate(0, -bob);
  ctx.fillStyle = '#7A4E2D';
  ctx.beginPath(); ctx.ellipse(-5, -120, 95, 66, 0, 0, 6.283); ctx.fill();
  ctx.beginPath(); ctx.arc(72, -150, 52, 0, 6.283); ctx.fill(); // head
  ctx.beginPath(); ctx.arc(58, -196, 26, 0, 6.283); ctx.fill(); // dome
  // shaggy fringe
  ctx.fillStyle = '#5E3A1E';
  for (let i = 0; i < 8; i++) { ctx.beginPath(); ctx.moveTo(-90 + i * 22, -66); ctx.lineTo(-80 + i * 22, -44); ctx.lineTo(-70 + i * 22, -66); ctx.fill(); }
  // ear
  ctx.beginPath(); ctx.ellipse(48, -150, 18, 26, 0.2, 0, 6.283); ctx.fill();
  // trunk
  const tw = Math.sin(t * 3) * 0.15;
  ctx.strokeStyle = '#7A4E2D'; ctx.lineWidth = 24; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(108, -140); ctx.quadraticCurveTo(132, -80, 118 + tw * 60, -40); ctx.quadraticCurveTo(110, -22, 126, -18); ctx.stroke();
  // tusk
  ctx.strokeStyle = '#FFF6E0'; ctx.lineWidth = 11;
  ctx.beginPath(); ctx.moveTo(96, -118); ctx.quadraticCurveTo(140, -70, 168, -112); ctx.stroke();
  // eye
  ctx.fillStyle = C.ink; ctx.beginPath(); ctx.arc(90, -166, 6, 0, 6.283); ctx.fill();
  ctx.restore();
}

// draw an icon at a world x on the line
function icon(fn, wx, scale, alpha, dy = 0, extra) {
  if (alpha <= 0) return;
  const x = typeof wx === 'number' ? sx(wx) : wx.screen;
  if (x < -400 || x > W + 400) return;
  ctx.save(); ctx.translate(x, LINE_Y - 6 + dy); ctx.scale(scale, scale);
  ctx.globalAlpha = alpha; ctx.__a = alpha;
  fn(extra);
  ctx.restore();
}

// ---------- timeline line ----------
function timelineLine(t, a) {
  if (a <= 0) return;
  const x0 = sx(X.pyr - 520), x1 = sx(X.moon + 900);
  const reveal = prog(t, 4.0, 4.9);
  const xr = lerp(x0, Math.min(W + 50, x1), eout(reveal));
  ctx.save(); ctx.globalAlpha = a;
  ctx.shadowColor = 'rgba(212,160,23,0.9)'; ctx.shadowBlur = 26;
  ctx.strokeStyle = C.gold; ctx.lineWidth = 8; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(Math.max(-20, x0), LINE_Y); ctx.lineTo(reveal < 1 ? xr : Math.min(W + 20, x1), LINE_Y); ctx.stroke();
  ctx.shadowBlur = 0;
  // year ticks
  ctx.font = `500 ${Math.round(lerp(18, 26, clamp((CAMZ - 0.16) / 0.5)))}px ${BODY}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  for (let y = -2500; y <= 2000; y += 500) {
    const wx = yx(y === 0 ? 1 : y), x = sx(wx);
    if (x < -50 || x > W + 50 || (reveal < 1 && x > xr)) continue;
    const d = darkAt(x);
    ctx.fillStyle = d < 0.5 ? 'rgba(10,10,20,0.55)' : 'rgba(255,255,255,0.6)';
    ctx.fillRect(x - 1.5, LINE_Y + 10, 3, 16);
    const lab = y < 0 ? `${-y} BC` : y === 0 ? 'AD 1' : `AD ${y}`;
    ctx.fillText(lab, x, LINE_Y + 34);
  }
  // event dots
  for (const [wx, col] of [[X.pyr, C.gold], [X.cleo, C.lapisL], [X.moon, C.white]]) {
    const x = sx(wx);
    if (reveal < 1 && x > xr) continue;
    const p = 1 + 0.25 * Math.sin(t * 5);
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, LINE_Y, 13 * p, 0, 6.283); ctx.fill();
    ctx.strokeStyle = C.ink; ctx.lineWidth = 3; ctx.stroke();
  }
  ctx.restore();
}

// date tag dropping onto an event
function dateTag(t, label, wx, t0, heightAbove, out, clear) {
  const k = prog(t, t0, t0 + 0.5);
  const a = Math.min(clamp(k * 3), out ? 1 - prog(t, out[0], out[1]) : 1) * clamp((CAMZ - 0.45) / 0.3);
  if (a <= 0) return;
  const x = sx(wx), yEnd = LINE_Y - heightAbove;
  const y = lerp(yEnd - 260, yEnd, eback(k));
  ctx.save(); ctx.globalAlpha = a;
  ctx.font = `400 64px ${HEAD}`;
  const w = ctx.measureText(label).width + 52;
  ctx.strokeStyle = C.gold; ctx.lineWidth = 4; ctx.setLineDash([8, 8]);
  const pinEnd = LINE_Y - clear * ISC;
  if (pinEnd > y + 40) { ctx.beginPath(); ctx.moveTo(x, y + 36); ctx.lineTo(x, pinEnd); ctx.stroke(); }
  ctx.setLineDash([]);
  ctx.fillStyle = C.ink; ctx.beginPath(); ctx.roundRect(x - w / 2, y - 38, w, 76, 38); ctx.fill();
  ctx.strokeStyle = C.gold; ctx.lineWidth = 4; ctx.stroke();
  ctx.fillStyle = C.goldL; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, x, y + 4);
  ctx.restore();
}

// ---------- text ----------
function headline(h, t) {
  const outA = h.out ? 1 - prog(t, h.out[0], h.out[1]) : 1;
  if (outA <= 0 || t < h.t0) return;
  ctx.font = `400 ${h.size}px ${HEAD}`;
  const gap = h.size * 0.22, lh = h.size * 0.98;
  const icon = h.size * 0.9;
  const lines = h.lines.map(line => {
    const ws = line.map(w => (w[0] === '[' ? icon : ctx.measureText(w).width));
    return { line, ws, total: ws.reduce((a, b) => a + b, 0) + gap * (line.length - 1) };
  });
  const d = darkAt(540);
  if (h.banner) {
    // card grows with the words revealed so far, anchored to the text block
    let kk = 0, nl = 0, right = -1e9, left = 1e9;
    lines.forEach(L => {
      let x = 540 - L.total / 2, any = 0;
      L.line.forEach((_, wi) => {
        const p = eout(prog(t, h.t0 + kk * h.iv, h.t0 + kk * h.iv + 0.3)); kk++;
        if (p > 0) { right = Math.max(right, x + L.ws[wi] * p); left = Math.min(left, 540 - L.total / 2); }
        x += L.ws[wi] + gap; any = Math.max(any, p);
      });
      nl += any;
    });
    if (left > right) { left = 540 - lines[0].total / 2; right = left + h.size * 0.5; }
    const pad = 45, top = h.y - lh / 2 - 25;
    const bx = left - pad, bw = right - left + 2 * pad, bh = Math.max(1, nl) * lh + 50;
    const k = eback(prog(t, h.t0 - 0.15, h.t0 + 0.25));
    const flash = h.flash ? 0.5 + 0.5 * Math.sin((t - h.t0) * 14) : 0;
    ctx.save(); ctx.globalAlpha = outA * clamp(k);
    ctx.translate(bx + bw / 2, top + bh / 2); ctx.scale(k, k);
    ctx.fillStyle = 'rgba(10,10,20,0.92)'; ctx.beginPath(); ctx.roundRect(-bw / 2, -bh / 2, bw, bh, 30); ctx.fill();
    if (h.flash) { ctx.strokeStyle = `rgba(255,77,77,${0.4 + 0.6 * flash})`; ctx.lineWidth = 6; ctx.stroke(); }
    ctx.restore();
  }
  let k = 0;
  lines.forEach((L, li) => {
    let x = 540 - L.total / 2;
    const y = h.y + li * lh;
    L.line.forEach((w, wi) => {
      const st = h.t0 + k * h.iv; k++;
      const p = prog(t, st, st + 0.35);
      const cx = x + L.ws[wi] / 2; x += L.ws[wi] + gap;
      if (p <= 0) return;
      const s = eback(p);
      ctx.save(); ctx.translate(cx, y); ctx.scale(s, s); ctx.globalAlpha = clamp(p * 2.5) * outA;
      if (w === '[ROCKET]') { ctx.translate(0, h.size * 0.4); ctx.rotate(0.5); ctx.scale(h.size / 300, h.size / 300); rocket(t, 1); }
      else if (w === '[MAMMOTH]') { ctx.translate(-h.size * 0.15, h.size * 0.42); ctx.scale(h.size / 320, h.size / 320); mammoth(t, 0); }
      else {
        let col = h.banner ? C.white : inkFor(d);
        if ((h.accent || []).includes(w)) col = h.banner ? C.goldL : accentFor(d);
        if ((h.redw || []).includes(w)) col = C.red;
        if (h.red && !h.banner) col = C.red;
        if (h.red && h.banner) col = (h.accent || []).includes(w) ? C.white : C.red;
        ctx.fillStyle = col; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        if (!h.banner) { ctx.shadowColor = d < 0.5 ? 'rgba(255,240,210,0.5)' : 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 18; }
        ctx.fillText(w, 0, h.size * 0.04);
      }
      ctx.restore();
    });
  });
}

const commas = n => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
function counter(t, c) {
  const a = env(t, c.t0 - 0.2, c.t0 + 0.15, c.out[0], c.out[1]);
  if (a <= 0) return;
  const v = c.to * eio(prog(t, c.t0, c.t1));
  const done = prog(t, c.t1, c.t1 + 0.3);
  const d = darkAt(540);
  const s = 1 + 0.1 * Math.sin(done * Math.PI);
  ctx.save(); ctx.globalAlpha = a; ctx.translate(540, c.y); ctx.scale(s, s);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `400 220px ${HEAD}`;
  // fixed-width digits so the roll doesn't jitter
  const str = commas(v), cell = ch => (ch === ',' ? 40 : 96);
  const tot = [...str].reduce((q, ch) => q + cell(ch), 0);
  let x = -tot / 2;
  ctx.fillStyle = inkFor(d);
  ctx.shadowColor = d < 0.5 ? 'rgba(255,240,210,0.6)' : 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 20;
  for (const ch of str) { ctx.fillText(ch, x + cell(ch) / 2, 0); x += cell(ch); }
  ctx.font = `400 84px ${HEAD}`; ctx.fillStyle = accentFor(d);
  ctx.fillText('YEARS', 0, 140);
  ctx.restore();
}

// ---------- captions ----------
const CAP_SIZE = 50, CAP_Y = 1482, CAP_MAXW = 860;
const CHUNKS = [];
(function buildChunks() {
  ctx.font = `700 ${CAP_SIZE}px ${BODY}`;
  VO.forEach((line, li) => {
    let cur = [];
    const flush = () => { if (cur.length) { cur.li = li; CHUNKS.push(cur); } cur = []; };
    line.words.forEach(w => {
      const trial = [...cur, w].map(x => x.w).join(' ');
      if (cur.length >= 4 || ctx.measureText(trial).width > CAP_MAXW) flush();
      cur.push(w);
      if (/[,.]$/.test(w.w)) flush();
    });
    flush();
  });
  for (let i = 0; i < CHUNKS.length; i++) {
    const c = CHUNKS[i];
    c.start = c[0].t0 - 0.08;
    const next = CHUNKS[i + 1];
    const end = c[c.length - 1].t1 + 0.4;
    c.end = next && next[0].t0 - 0.08 < end ? next[0].t0 - 0.08 : end;
    c.joinNext = !!(next && next.li === c.li && Math.abs(c.end - (next[0].t0 - 0.08)) < 1e-6);
    if (c.joinNext) next.joinPrev = true;
  }
})();
function captions(t) {
  const c = CHUNKS.find(ch => t >= ch.start && t < ch.end);
  if (!c) return;
  ctx.font = `700 ${CAP_SIZE}px ${BODY}`;
  const sp = ctx.measureText(' ').width;
  const ws = c.map(w => ctx.measureText(w.w).width);
  const total = ws.reduce((a, b) => a + b, 0) + sp * (c.length - 1);
  const pin = c.joinPrev ? 1 : eout(prog(t, c.start, c.start + 0.14)), pout = c.joinNext ? 0 : prog(t, c.end - 0.1, c.end);
  const a = pin * (1 - pout);
  const y = CAP_Y + (1 - pin) * 16;
  ctx.save(); ctx.globalAlpha = a;
  // backing chip keeps captions legible on sand and on space
  ctx.fillStyle = 'rgba(10,10,20,0.62)';
  ctx.beginPath(); ctx.roundRect(540 - total / 2 - 30, y - 50, total + 60, 100, 26); ctx.fill();
  ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  let x = 540 - total / 2;
  c.forEach((w, i) => {
    const nextT = i < c.length - 1 ? c[i + 1].t0 : w.t1 + 0.25;
    const active = t >= w.t0 - 0.04 && t < nextT - 0.04;
    if (active) {
      const k = eout(prog(t, w.t0 - 0.04, w.t0 + 0.04));
      ctx.save(); ctx.globalAlpha = a * k; ctx.fillStyle = C.gold;
      const cx = x + ws[i] / 2, sc = 0.85 + 0.15 * k;
      ctx.translate(cx, y); ctx.scale(sc, sc);
      ctx.beginPath(); ctx.roundRect(-ws[i] / 2 - 10, -34, ws[i] + 20, 68, 12); ctx.fill();
      ctx.restore();
      ctx.fillStyle = k > 0.4 ? C.ink : C.white;
    } else ctx.fillStyle = t >= w.t0 ? C.white : 'rgba(255,255,255,0.72)';
    ctx.fillText(w.w, x, y + 2);
    x += ws[i] + sp;
  });
  ctx.restore();
}

// ---------- scenes ----------
function sceneHook(t) {
  const out = eio(prog(t, 3.7, 4.2));
  if (out >= 1) return;
  const a = 1 - out;
  const inC = eback(prog(t, 0.1, 0.6)), inR = eback(prog(t, 0.3, 0.8));
  ctx.save(); ctx.globalAlpha = a;
  // ground strip
  ctx.fillStyle = 'rgba(169,126,12,0.25)'; ctx.fillRect(0, 1250, W, 8);
  ctx.save(); ctx.translate(lerp(-300, 270, inC) - out * 400, 1250); ctx.scale(1.25, 1.25); ctx.__a = a; cleopatra(); ctx.restore();
  ctx.save(); ctx.translate(lerp(1400, 820, inR) + out * 400, 1250 - Math.sin(t * 3) * 6); ctx.scale(1.25, 1.25); rocket(t, 0.35 + 0.15 * Math.sin(t * 20)); ctx.restore();
  // pulsing question mark
  const q = eback(prog(t, 0.6, 1.0)) * (1 + 0.08 * Math.sin(t * 7));
  ctx.save(); ctx.translate(545, 990); ctx.scale(q, q);
  ctx.font = `400 340px ${HEAD}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(212,160,23,0.8)'; ctx.shadowBlur = 40 + 20 * Math.sin(t * 7);
  ctx.fillStyle = C.red; ctx.fillText('?', 0, 0);
  ctx.restore();
  ctx.restore();
}

const ZIP = [ // passing icons: [fn, year, scale, window]
  [chariot, -1500, 1.0, [8.5, 15]], [scroll, -1000, 1.0, [8.5, 15]], [temple, -450, 0.95, [8.5, 15]],
  [castle, 1200, 0.9, [14.5, 21]], [ship, 1492, 0.9, [14.5, 21]],
];

function sceneTimeline(t) {
  if (t < 3.9) return;
  const a = prog(t, 3.9, 4.4);
  timelineLine(t, a);
  // pyramid
  icon(() => pyramid(t, t > TL.pyramid.t1 + 0.4 ? 1 : 0), X.pyr, ISC, a);
  // passing icons, only while panning past them
  for (const [fn, year, sc, win] of ZIP) icon(() => fn(t), yx(year), ISC * sc * 0.8, a * env(t, win[0], win[0] + 0.3, win[1] - 0.3, win[1]));
  // Cleopatra, with optional slide in the reveal
  const slide = eio(prog(t, 23.6, 24.5));
  if (slide > 0) icon(() => cleopatra(), X.cleo, ISC, 0.25 * a); // ghost at her true date
  const cx = sx(X.cleo) + slide * 150;
  icon(() => cleopatra(), { screen: cx }, ISC * (1 + 0.1 * Math.sin(slide * Math.PI)), a * prog(t, 9.0, 9.4));
  // rocket launch then moon + flag
  const launch = prog(t, 18.35, 19.7);
  const rocketY = -ein(launch) * 1500;
  if (t < 19.8) icon(() => rocket(t, launch > 0 ? 1 : 0.0), X.moon - 140 / Math.max(ISC, 0.4), ISC, a, rocketY);
  if (launch > 0 && launch < 1) { // exhaust smoke puffs
    const r = rng(9);
    for (let i = 0; i < 14; i++) {
      const pk = clamp(launch * 1.4 - i * 0.05); if (pk <= 0) continue;
      const x = sx(X.moon) - 140 + (r() - 0.5) * 220 * pk, y = LINE_Y - 20 - r() * 40 * pk;
      ctx.fillStyle = `rgba(230,230,240,${0.7 * (1 - pk)})`; ctx.beginPath(); ctx.arc(x, y, 20 + 50 * pk, 0, 6.283); ctx.fill();
    }
  }
  const mk = prog(t, 19.0, 19.6), fk = prog(t, 19.45, 19.9);
  icon(() => moonFlag(mk, fk), X.moon, ISC, a);
  // small rocket icon hovering by the moon in the zoomed-out reveal
  const hov = env(t, 22.1, 22.5, 25.8, 26.2);
  if (hov > 0) icon(() => rocket(t, 1), { screen: sx(X.moon) + 10 }, ISC * 0.8, hov, -260 * ISC + Math.sin(t * 3) * 8);
  // mammoth walk-on in the bonus
  if (t > 26.0) {
    const wk = eio(prog(t, 26.3, 27.7));
    const target = sx(X.pyr) + 215 * ISC + 180 * ISC * 1.1 + 20;
    const xs = lerp(W + 260, target, wk);
    icon(() => { ctx.scale(-1, 1); mammoth(t, wk < 1 ? 1 : 0); }, { screen: xs }, ISC * 1.1, prog(t, 26.2, 26.5));
  }
  // date tags
  dateTag(t, '~2560 BC', X.pyr, TL.tags.pyr, 370, [8.7, 9.0], 300);
  dateTag(t, '69 BC', X.cleo, TL.tags.cleo, 440, [14.6, 14.95], 350);
  dateTag(t, '1969', X.moon, TL.tags.moon, 390, [20.7, 21.0], 262);
}

function bracket(t, xa, xb, y, col, t0, label, pulse) {
  const k = eio(prog(t, t0, t0 + 0.6));
  if (k <= 0) return;
  const a = 1 - prog(t, 25.8, 26.2);
  if (a <= 0) return;
  const xe = lerp(xa, xb, k);
  ctx.save(); ctx.globalAlpha = a;
  const pw = pulse ? 1 + 0.5 * (0.5 + 0.5 * Math.sin(t * 7)) : 1;
  ctx.strokeStyle = col; ctx.lineWidth = 10 * pw; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (pulse) { ctx.shadowColor = C.lapisL; ctx.shadowBlur = 30 * pw; }
  ctx.beginPath(); ctx.moveTo(xa, y + 30); ctx.lineTo(xa, y); ctx.lineTo(xe, y); if (k >= 1) ctx.lineTo(xb, y + 30); ctx.stroke();
  ctx.shadowBlur = 0;
  const lk = prog(t, t0 + 0.4, t0 + 0.8);
  if (lk > 0) {
    const mx = (xa + xb) / 2;
    ctx.font = `400 70px ${HEAD}`; const w = ctx.measureText(label).width + 40;
    ctx.save(); ctx.translate(mx, y - 58); ctx.scale(eback(lk) * (pulse ? 1 + 0.04 * Math.sin(t * 7) : 1), eback(lk));
    ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect(-w / 2, -40, w, 80, 18); ctx.fill();
    ctx.fillStyle = col === C.gold ? C.ink : C.white; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(label, 0, 4);
    ctx.restore();
  }
  ctx.restore();
}

function sceneReveal(t) {
  if (t < 21.3 || t > 26.3) return;
  const y = LINE_Y - 330;
  bracket(t, sx(X.pyr), sx(X.cleo), y, C.gold, TL.brackets[0], '~2,500 YRS', false);
  bracket(t, sx(X.cleo) + 8, sx(X.moon), y, C.lapisL, TL.brackets[1], '~2,040 YRS', t > TL.brackets[1] + 0.9);
}

function speedLines(t) {
  const c0 = cam(t - 1 / 60), c1 = cam(t + 1 / 60);
  const v = Math.abs(c1.x - c0.x) * 30 * c1.z; // screen px per second
  const a = clamp((v - 900) / 2200);
  if (a <= 0) return;
  const r = rng(Math.floor(t * 30));
  ctx.save();
  for (let i = 0; i < 18; i++) {
    const y = 700 + r() * 650, len = 120 + r() * 380, x = r() * W;
    const d = darkAt(x);
    ctx.strokeStyle = d < 0.5 ? `rgba(120,80,10,${0.35 * a})` : `rgba(255,255,255,${0.35 * a})`;
    ctx.lineWidth = 3 + r() * 3;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + len, y); ctx.stroke();
  }
  ctx.restore();
}

function render(t) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  const c = cam(t); CAMX = c.x; CAMZ = c.z; ISC = 0.3 + 0.7 * c.z;
  background(t);
  sceneHook(t);
  speedLines(t);
  sceneTimeline(t);
  sceneReveal(t);
  for (const k of TL.counters) counter(t, k);
  for (const h of TL.headlines) headline(h, t);
  captions(t);
  const fin = prog(t, 29.7, 30);
  if (fin > 0) { ctx.fillStyle = `rgba(0,0,0,${fin * 0.5})`; ctx.fillRect(0, 0, W, H); }
}
window.render = render;
