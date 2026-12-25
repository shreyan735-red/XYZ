// Word-by-word captions on the 2D canvas, kept flat and crisp so they stay readable over the 3D picture.
import { VO, C, clamp, prog, eout } from './core.js';
const SIZE = 54, Y = 1482, MAXW = 880, FONT = `700 ${SIZE}px Outfit`;
let CH = null;
function build(ctx) {
  ctx.font = FONT; CH = [];
  const stop = w => /[,.]$/.test(w.w);
  VO.forEach((line, li) => {
    let cur = []; const flush = () => { if (cur.length) { cur.li = li; CH.push(cur); } cur = []; };
    line.words.forEach(w => {
      const wide = ctx.measureText([...cur, w].map(x => x.w).join('  ')).width > MAXW;
      if (wide || (cur.length >= 4 && !(cur.length === 4 && stop(w)))) flush(); // a lone last word stays with its group
      cur.push(w); if (stop(w)) flush();
    });
    flush();
  });
  CH.forEach((c, i) => {
    const n = CH[i + 1], end = c[c.length - 1].t1 + 0.4; c.start = c[0].t0 - 0.06;
    c.joinNext = !!(n && n.li === c.li); // groups inside one line hand over at full strength; only line ends fade
    c.end = c.joinNext ? n[0].t0 - 0.06 : (n ? Math.min(end, n[0].t0 - 0.06) : end);
    if (c.joinNext) n.joinPrev = true;
  });
}
export function captions(ctx, t) {
  if (!CH) build(ctx);
  const c = CH.find(q => t >= q.start && t < q.end); if (!c) return;
  ctx.save(); ctx.font = FONT;
  const sp = ctx.measureText(' ').width * 1.9, ws = c.map(w => ctx.measureText(w.w).width), tot = ws.reduce((p, q) => p + q, 0) + sp * (c.length - 1);
  const pin = c.joinPrev ? 1 : eout(prog(t, c.start, c.start + 0.14)), a = pin * (c.joinNext ? 1 : 1 - prog(t, c.end - 0.1, c.end)), y = Y + (1 - pin) * 16;
  ctx.globalAlpha = a; ctx.fillStyle = 'rgba(12,6,26,0.74)'; ctx.beginPath(); ctx.roundRect(540 - tot / 2 - 32, y - 52, tot + 64, 104, 30); ctx.fill();
  ctx.strokeStyle = 'rgba(255,246,229,0.14)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  let x = 540 - tot / 2;
  c.forEach((w, i) => {
    const nx = i < c.length - 1 ? c[i + 1].t0 : c.end + 1, on = t >= w.t0 - 0.03 && t < nx - 0.03;
    if (on) {
      const k = eout(prog(t, w.t0 - 0.03, w.t0 + 0.05));
      ctx.save(); ctx.globalAlpha = a * k; ctx.translate(x + ws[i] / 2, y); ctx.scale(0.85 + 0.15 * k, 0.85 + 0.15 * k);
      ctx.fillStyle = C.gold; ctx.beginPath(); ctx.roundRect(-ws[i] / 2 - 9, -37, ws[i] + 18, 74, 15); ctx.fill(); ctx.restore();
      ctx.fillStyle = k > 0.4 ? C.ink : C.cream;
    } else ctx.fillStyle = t >= w.t0 ? C.cream : 'rgba(255,246,229,0.72)';
    ctx.fillText(w.w, x, y + 2); x += ws[i] + sp;
  });
  ctx.restore();
}
export function note(ctx, s, x, y, size, a) {
  if (a <= 0) return;
  ctx.save(); ctx.globalAlpha = clamp(a); ctx.font = `700 ${size}px Outfit`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const nw = ctx.measureText(s).width + 44, nh = size * 1.55; ctx.fillStyle = 'rgba(12,6,26,0.62)'; ctx.beginPath(); ctx.roundRect(x - nw / 2, y - nh / 2 - 2, nw, nh, nh / 2); ctx.fill(); ctx.fillStyle = C.cream; ctx.fillText(s, x, y); ctx.restore();
}
