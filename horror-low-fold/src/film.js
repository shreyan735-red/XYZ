// The film frame shared by every chapter: a list of shots, fades between them, subtitles, title card.
// Each chN.js calls runChapter(n, async stage => shots). A shot: { t0, draw(t, u, k), in, out, look }
//   t0: first moment (chapter seconds); it lasts until the next shot's t0. u: seconds since t0; k: 0..1 through the shot.
//   draw returns passes [[scene, camera], ...] or { passes, look, over(ctx) }; in/out: seconds of fade from/to black at its edges.
import { NAR, W, H, clamp, prog, esin, FPS } from './core.js';
import { makeStage } from './stage.js';
import outfit from './outfit-latin-700-normal.woff2';

const FONT = '500 37px "Helvetica Neue", Arial, "Liberation Sans", sans-serif', Y = 982, MAXW = 1240;
export function subtitles(ctx, ch, t) {
  for (const l of NAR[ch].lines) {
    if (t < l.t0 - 0.1 || t > l.t1 + 0.5) continue;
    const i = l.subs.findIndex((s, j) => t >= s[0] - 0.06 && t < (j < l.subs.length - 1 ? l.subs[j + 1][0] - 0.06 : l.t1 + 0.35)); if (i < 0) return;
    const s = l.subs[i], last = i === l.subs.length - 1, a = Math.min(i ? 1 : prog(t, s[0] - 0.06, s[0] + 0.1), last ? 1 - prog(t, l.t1 + 0.15, l.t1 + 0.35) : 1);
    ctx.save(); ctx.font = FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    const rows = []; let cur = ''; for (const w of s[2].split(' ')) { if (cur && ctx.measureText(`${cur} ${w}`).width > MAXW) { rows.push(cur); cur = w; } else cur = cur ? `${cur} ${w}` : w; } rows.push(cur);
    ctx.globalAlpha = a * 0.94; ctx.fillStyle = '#F1EEE6'; ctx.shadowColor = 'rgba(0,0,0,0.95)'; ctx.shadowBlur = 9; ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.lineWidth = 5;
    rows.forEach((r, j) => { const y = Y + (j - rows.length + 1) * 48; ctx.strokeText(r, W / 2, y); ctx.fillText(r, W / 2, y); }); ctx.restore(); return;
  }
}
export function title(ctx, s, y, size, a, track = 0.42, color = '#E9E4D8') { // widely spaced capitals
  if (a <= 0) return; ctx.save(); ctx.globalAlpha = clamp(a); ctx.font = `700 ${size}px Outfit`; ctx.fillStyle = color; ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.shadowColor = 'rgba(207,232,255,0.35)'; ctx.shadowBlur = size * 0.35;
  const w = [...s].map(c => ctx.measureText(c).width), tot = w.reduce((p, q) => p + q, 0) + size * track * (s.length - 1); let x = W / 2 - tot / 2; [...s].forEach((c, i) => { ctx.fillText(c, x, y); x += w[i] + size * track; }); ctx.restore();
}
export function runChapter(ch, build, { subs = true } = {}) {
  window.ready = (async () => {
    document.fonts.add(await new FontFace('Outfit', outfit, { weight: '700' }).load());
    const stage = makeStage(), shots = await build(stage), dur = NAR[ch].dur;
    shots.forEach((s, i) => { s.t1 = i < shots.length - 1 ? shots[i + 1].t0 : dur; if (s.t1 <= s.t0) throw new Error(`shot ${i} (${s.name}) has no length`); });
    window.shots = shots.map(s => [s.name, s.t0, s.t1]);
    window.render = t => {
      const e = t + 0.5 / FPS * 0.01, s = shots.find((q, i) => e < q.t1 || i === shots.length - 1), u = t - s.t0, k = clamp(u / (s.t1 - s.t0)), r = s.draw(t, u, k), o = Array.isArray(r) ? { passes: r } : r, look = { ...(s.look || {}), ...(o.look || {}) };
      const fade = Math.min(s.in ? esin(prog(u, 0, s.in)) : 1, s.out ? esin(1 - prog(t, s.t1 - s.out, s.t1 - 1 / FPS)) : 1);
      const ctx = stage.draw(o.passes, t, { ...look, fade: (look.fade ?? 1) * fade }); if (o.over) { ctx.save(); ctx.globalAlpha = fade; o.over(ctx, t); ctx.restore(); }
      if (subs) subtitles(ctx, ch, t);
    };
  })();
}
// cheap handheld life for a camera: tiny smooth drift, a pure function of time
export const sway = (t, a = 1, s = 0) => [Math.sin(t * 0.53 + s) * 0.006 + Math.sin(t * 1.31 + s * 2.1) * 0.003, Math.sin(t * 0.71 + s * 1.7) * 0.005 + Math.sin(t * 1.73 + s) * 0.002, Math.sin(t * 0.43 + s * 0.6) * 0.004].map(x => x * a);
