"""The Eiffel Tower gets taller every summer: synthesize music + SFX from timeline.json and mix them under the VO lines.
Usage: python3 mix.py <vo_wav_dir> <out.wav> [stem_dir]   (stem_dir: also write voice.wav and bed.wav as they sit in the mix)"""
import json, sys, os
import numpy as np
import soundfile as sf
from scipy.ndimage import minimum_filter1d
from scipy.signal import butter, sosfilt, sosfiltfilt, fftconvolve, resample_poly

SR = 48000
HERE = os.path.dirname(os.path.abspath(__file__))
TL = json.load(open(os.path.join(HERE, 'timeline.json')))
VO = json.load(open(os.path.join(HERE, 'vo_timings.json')))
DUR = TL['duration']; N = int(SR * DUR)
rng = np.random.default_rng(1889)
tt = np.arange(N) / SR
TAU = 2 * np.pi

def mtof(m): return 440 * 2 ** ((m - 69) / 12)
def bus(): return np.zeros((2, N))
def place(buf, sig, t, gain=1.0, pan=0.0):   # pan -1..1, equal power; a stereo signal is added as it is
    i = int(round(t * SR)); s = sig if sig.ndim == 2 else sig * np.array([[np.cos((pan + 1) * np.pi / 4)], [np.sin((pan + 1) * np.pi / 4)]]) * 1.414
    if i < 0: s = s[:, -i:]; i = 0
    j = min(N, i + s.shape[1])
    if j > i: buf[:, i:j] += s[:, : j - i] * gain
def lp(x, fc, o=2): return sosfilt(butter(o, fc, 'low', fs=SR, output='sos'), x)
def hp(x, fc, o=2): return sosfilt(butter(o, fc, 'high', fs=SR, output='sos'), x)
def bp(x, lo, hi, o=2): return sosfilt(butter(o, [lo, hi], 'band', fs=SR, output='sos'), x)
def seg(dur): n = int(dur * SR); return n, np.arange(n) / SR
def noise(n): return rng.standard_normal(n)
def air(n, lo, hi, o=2): return bp(noise(n + 4800), lo, hi, o)[4800:] * np.sqrt(SR / 2 / (hi - lo))   # band of noise at about unit level
def edges(st, dur, a, r): return np.sin(np.clip(st / a, 0, 1) * np.pi / 2) ** 2 * np.sin(np.clip((dur - st) / r, 0, 1) * np.pi / 2) ** 2
def curve(pts): return np.interp(tt, [p[0] for p in pts], [p[1] for p in pts])   # piecewise-linear automation
def sweep(f): return np.sin(TAU * np.cumsum(f) / SR)
def prog(t, a, b): return np.clip((t - a) / (b - a), 0, 1)
def esin(k): return 0.5 - 0.5 * np.cos(np.pi * k)
def env(a, b, c, d): return esin(np.minimum(prog(tt, a, b), 1 - prog(tt, c, d)))
def reverb(x, secs, wet, bright=5000):   # separate left/right tails, no low mud
    out = x * (1 - wet)
    for c in (0, 1):
        n = int(secs * SR); ir = hp(lp(noise(n) * np.exp(-np.arange(n) / SR * 6.9 / secs), bright), 180); ir /= np.sqrt(np.sum(ir ** 2))
        out[c] += fftconvolve(x[c], ir)[:N] * wet * 0.7
    return out
WORDS = [w for line in VO for w in line['words']]
def pauses(a, z, least=0.25):   # gaps between words that start in a..z
    return [(p['t1'], q['t0']) for p, q in zip(WORDS, WORDS[1:] + [{'t0': DUR}]) if a <= p['t1'] < z and q['t0'] - p['t1'] >= least]
VEND = WORDS[-1]['t1']   # last word is over

# ================= clocks, as in core.js =================
SC, HEAT, LEAN = TL['scenes'], TL['heat'], TL['lean']
season = np.full(N, float(TL['season'][0][2]))   # 1 = hot summer, 0 = deep winter
for a, z, s in TL['season']: season = np.where(tt < a, season, season + (s - season) * (1.0 if z == a else esin(prog(tt, a, z))))
lean = esin(prog(tt, *LEAN[:2])) * (1 - esin(prog(tt, *LEAN[2:])))
def glide(x, w): k = int(w * SR) | 1; h = np.hanning(k + 2)[1:-1]; return fftconvolve(np.pad(x, k // 2, 'edge'), h / h.sum(), 'valid')
WARM = np.clip(glide(season, 0.16), 0, 1)   # hard cuts in the clock become short crossfades under the wipe
now = lambda x, t: float(x[min(N - 1, max(0, int(t * SR)))])

# ================= instruments =================
def accordion(m, dur, bright=1.0, att=0.035):   # three reeds a few cents apart, slow bellows, no sharp top
    n, st = seg(dur); f0 = mtof(m); s = np.zeros(n); bell_ = 0.82 + 0.18 * np.sin(np.pi * np.clip(st / dur, 0, 1))
    for c, a in ((0, 1.0), (9, 0.75), (-8, 0.55)):
        f = f0 * 2 ** (c / 1200); ph = rng.random() * TAU
        s += a * sum(np.sin(TAU * h * f * st + h * ph) / h ** (1.45 - 0.15 * bright) * (1.25 if h % 2 else 0.8) for h in range(1, 13) if h * f < 5000)
    return s * bell_ * edges(st, dur, att, min(0.09, dur * 0.35)) * 0.32
def bass(m, dur=0.6):   # plucked double bass, with upper partials that small speakers can carry
    n, st = seg(dur); f = mtof(m)
    return (sum(a * np.sin(TAU * h * f * st) * np.exp(-st * (2.6 + 1.4 * h)) for h, a in ((1, 1), (2, 0.65), (3, 0.38), (4, 0.2), (5, 0.1))) + 0.10 * air(n, 200, 800) * np.exp(-st * 70)) * edges(st, dur, 0.005, 0.1)
def guitar(m, dur=0.45):   # small chord pluck
    n, st = seg(dur); f = mtof(m)
    return (sum(np.sin(TAU * h * f * st) * np.sin(np.pi * h * 0.19) / h * np.exp(-st * (5 + 2 * h)) for h in range(1, 10) if h * f < 5000) + 0.05 * air(n, 500, 1800) * np.exp(-st * 90)) * 1.4 * edges(st, dur, 0.003, 0.08)
def brush(d, lo=1100, hi=4200):   # wire brush stroke
    n, st = seg(d); k = st / d; return air(n, lo, hi, 1) * np.sin(np.pi * k ** 0.55) ** 2 * 0.25
def icicle(m, dur=1.1):   # cold glass: pure, with a shimmer beside it
    _, st = seg(dur); f = mtof(m); return (np.sin(TAU * f * st) + 0.55 * np.sin(TAU * 1.004 * f * st) * np.exp(-st * 1.5) + 0.16 * np.sin(TAU * 2.76 * f * st) * np.exp(-st * 9)) * np.exp(-st * 3.2) * edges(st, dur, 0.004, 0.2) * 0.7
def tine(m, dur=0.9):   # old music box: a plucked steel tine, very slightly flat, with the pin's click
    n, st = seg(dur); f = mtof(m - 0.12); return (np.sin(TAU * f * st) * np.exp(-st * 5) + 0.35 * np.sin(TAU * 2.02 * f * st) * np.exp(-st * 9) + 0.07 * np.sin(TAU * 5.9 * f * st) * np.exp(-st * 40) + 0.05 * air(n, 1200, 3200) * np.exp(-st * 160)) * edges(st, dur, 0.003, 0.12)
def pad(notes, dur, att=0.6, rel=0.8, harm=6, tilt=1.6):
    n, st = seg(dur); s = np.zeros(n)
    for m in notes:
        for det in (-0.003, 0.003):
            for h in range(1, harm + 1): s += np.sin(TAU * mtof(m) * (1 + det) * h * st + rng.random() * TAU) / h ** tilt
    return s / len(notes) * edges(st, dur, att, rel)
def wide(buf, notes, dur, t, gain, **kw):   # two independent pad takes, spread left and right
    for p in (-0.6, 0.6): place(buf, pad(notes, dur, **kw), t, gain * 0.7, p)
def bell(m, dur=1.6, dec=1.0):
    n, st = seg(dur); s = np.zeros(n)
    for ratio, amp, d in [(1, 1, 3.0), (2.0, 0.35, 4), (2.76, 0.22, 6), (5.4, 0.07, 10)]: s += amp * np.sin(TAU * mtof(m) * ratio * st) * np.exp(-st * d * dec)
    return s * edges(st, dur, 0.004, 0.15)

# ================= MUSIC: a waltz in G. Every melody note is played twice, by the accordion and by ice, and season() fades between them =================
warm, cold, dry, box = bus(), bus(), bus(), bus()
T_IRON, T_GROW, T_LEAN, T_WINTER, T_OUT = (SC[k][0] for k in ('iron', 'grow', 'lean', 'winter', 'outro'))
W0 = T_OUT + 2 * 1.05; NB = int(np.ceil((VEND + 0.05 - W0) / 1.02)); BAR = 1.0; END = W0 + NB * BAR   # music box for two bars, full waltz from W0, last chord on the first bar line after the voice
G, Em, C, D7, Am, B7, Cm, Bm = [43, 59, 62, 67], [40, 59, 64, 67], [48, 60, 64, 67], [38, 60, 62, 66], [45, 60, 64, 69], [47, 57, 63, 66], [48, 60, 63, 67], [47, 59, 62, 66]
def waltz(a, z, chords, g=1.0, pluck=True, heavy=False):   # oom - pah - pah, one chord a bar
    b = (z - a) / len(chords)
    for i, ch in enumerate(chords):
        t = a + i * b; root = ch[0]; place(dry, bass(root, 0.7), t, 0.44 * g)
        if i % 2 and not heavy: place(dry, bass(root + (7 if root < 43 else -5), 0.35), t + 2 * b / 3, 0.16 * g)
        for k in (1, 2):
            tk = t + k * b / 3 - 0.012 * (k == 1)   # the second beat comes a hair early
            for j, m in enumerate(ch[1:]):
                if pluck: place(dry, guitar(m, 0.35), tk + 0.006 * j, 0.13 * g, 0.35 - 0.3 * j)
                place(warm, accordion(m, 0.55 * b / 3, 0.3), tk, 0.10 * g, -0.4 + 0.3 * j); place(cold, icicle(m + 12, 0.6), tk + 0.01 * j, 0.045 * g, 0.5 - 0.5 * j)
            place(dry, brush(0.20), tk - 0.03, 0.17 * g, 0.4)
        place(dry, brush(0.12, 500, 2200), t, 0.10 * g, 0.2)
    return b / 3
def tune(a, q, notes, g=1.0):   # (beat, note, beats)
    for b, m, d in notes:
        t = a + b * q; long = d * q
        place(warm, accordion(m, min(long * 0.96, 2.2), 1.0), t, 0.30 * g, -0.12)
        for e in range(2): place(cold, icicle(m + (12 if m < 77 else 0), 1.2), t + 0.75 * q * e, 0.20 * g * 0.4 ** e, 0.45 * (-1) ** e)

MOTIF = [(0, 74, 1.5), (1.5, 75, .5), (2, 76, 1), (3, 83, 1.5), (4.5, 81, .5), (5, 79, 1)]
# --- hook: the waltz as it should be, in full summer
q = waltz(0, T_IRON, [G, Em, D7]); tune(0, q, MOTIF + [(6, 78, .5), (6.5, 76, .5), (7, 72, 1), (8, 74, .9)])
# --- iron: heavier, in E minor, the melody in the low reeds
q = waltz(T_IRON, T_GROW, [Em, Am, Em, C, B7], 0.8, heavy=True)
tune(T_IRON, q, [(0, 71, 2), (2, 70, 1), (3, 72, 2), (5, 69, 1), (6, 67, 1.5), (7.5, 71, .5), (8, 76, 1), (9, 75, 1), (10, 76, 1), (11, 79, 1), (12, 78, 1.5), (13.5, 75, .5), (14, 71, .9)], 0.85)
wide(warm, [40, 47, 52, 59], T_GROW - T_IRON + 0.2, T_IRON, 0.20, att=0.5, rel=0.4, harm=7)
# --- growing: starts as ice, thaws with the season, each bar reaches higher
q = waltz(T_GROW, T_LEAN, [Em, C, Am, D7, G], 0.9)
tune(T_GROW, q, [(0, 71, 2), (2, 74, 1), (3, 76, 2), (5, 72, 1), (6, 76, 1), (7, 79, .5), (7.5, 78, .5), (8, 81, 1), (9, 83, 1), (10, 84, .5), (10.5, 83, .5), (11, 86, 1), (12, 91, 1.5), (13.5, 90, .5), (14, 86, .9)])
wide(cold, [52, 59, 66, 71, 74], 2.6, T_GROW - 0.1, 0.24, att=0.3, rel=1.2, harm=3); wide(warm, [55, 59, 62, 67, 71], 2.6, T_LEAN - 2.4, 0.26, att=1.0, rel=0.3, harm=6)
# --- leaning: a tipsy waltz that slides down by half steps; its pitch sways as far as the tower does
q = waltz(T_LEAN, T_WINTER, [G, [42, 60, 63, 69], [41, 59, 62, 67], C, D7])
tune(T_LEAN, q, [(0, 79, 1), (1, 78, .5), (1.5, 79, .5), (2, 83, 1), (3, 81, 1), (4, 80, .5), (4.5, 81, .5), (5, 75, 1), (6, 79, 1.5), (7.5, 77, .5), (8, 74, 1), (9, 76, 1), (10, 75, .5), (10.5, 76, .5), (11, 72, 1), (12, 74, 1), (13, 78, .5), (13.5, 81, .5), (14, 84, .9)])
# --- winter: slower, thinner, sinking as the iron shrinks
n = max(2, round((T_OUT - T_WINTER) / 1.17)); q = waltz(T_WINTER, T_OUT, [Em, Bm, C, B7][:n] + [B7] * max(0, n - 4), 0.7)
tune(T_WINTER, q, [(0, 83, 1.5), (1.5, 82, .5), (2, 79, 1), (3, 78, 2), (5, 74, 1), (6, 76, 1), (7, 72, .5), (7.5, 71, .5), (8, 67, 1), (9, 69, 1), (10, 66, 1), (11, 71, .9)])
wide(cold, [52, 59, 64, 71], (T_OUT - T_WINTER) / 2 + 0.8, T_WINTER, 0.26, att=0.5, rel=0.8, harm=3); wide(cold, [48, 55, 64, 71], (T_OUT - T_WINTER) / 2 + 0.2, (T_WINTER + T_OUT) / 2, 0.26, att=0.7, rel=0.3, harm=3)
for u in np.sort(rng.random(26)):   # snow light, only heard while it is cold
    for a, z in ((T_GROW, T_GROW + 2.6), (T_WINTER + 0.6, T_OUT)): place(cold, icicle(rng.choice([88, 91, 93, 95, 98]), 0.7), a + (z - a) * u, 0.050 * rng.uniform(0.5, 1), rng.uniform(-0.9, 0.9))
# --- since 1889: an old music box winds through the motif, then the whole band opens the doors
q = (W0 - T_OUT) / 6
for b, m, d in MOTIF: place(box, tine(m + 12, 1.1), T_OUT + b * q, 0.30, -0.1); place(box, tine(m, 0.9), T_OUT + b * q, 0.10, 0.2)
for b, m in [(0, 67), (1, 71), (1.5, 74), (2, 71), (3, 64), (4, 71), (4.5, 76), (5, 71)]: place(box, tine(m, 0.8), T_OUT + b * q, 0.15, 0.35)
for j in range(5): place(warm, accordion((62, 64, 66, 69, 72)[j], 0.16, 0.8), W0 - (5 - j) * 0.09, 0.10 + 0.03 * j, -0.12)   # bellows open: a run into the waltz
q = waltz(W0, END, ([G, Am, D7] if NB == 3 else [G, D7] if NB == 2 else [G] * max(1, NB - 2) + [Am, D7]), 1.1)
tune(W0, q, MOTIF[:3] + ([(3, 84, 1), (4, 81, .5), (4.5, 78, .5), (5, 81, .9)] if NB == 2 else MOTIF[3:]), 1.05)
for m, d in ((55, 0.13), (59, 0.13), (62, 0.15), (67, 0.13)): place(warm, accordion(m, 1.5, 0.6, 0.02), END, d, (m - 61) / 14)
place(warm, accordion(79, 1.5, 1.0), END, 0.27, -0.1); place(warm, accordion(83, 1.45, 0.7), END + 0.03, 0.14, 0.25); place(dry, bass(43, 1.2), END, 0.52); wide(warm, [55, 62, 67, 71, 74], 1.7, END, 0.24, att=0.05, rel=1.2, harm=6)
for j, m in enumerate((67, 71, 74, 79, 83, 86)): place(dry, guitar(m, 0.8), END + 0.05 * j, 0.15, -0.5 + 0.2 * j); place(box, tine(m + 12, 1.1), END + 0.5 + 0.11 * j, 0.10, 0.5 - 0.2 * j)
place(dry, bass(43, 0.4), END + 1.62, 0.30); [place(dry, guitar(m, 0.35), END + 1.62, 0.13, p) for m, p in ((59, -0.3), (62, 0), (67, 0.3))]

# tipsy: a slow sway of the tape, 0 when the tower stands straight
sway = lean * 0.0045 * (1 + np.sin(TAU * 0.8 * tt - 1)); warm = np.stack([np.interp(tt - sway, tt, c) for c in warm])
full = 0.12 + 0.88 * WARM   # winter leaves only a trace of the accordion, dulled
warm = lp(warm, 3800, 1); warm = warm * full * WARM + lp(warm, 900) * full * (1 - WARM)
cold = hp(cold, 350) * (1 - WARM) * 1.25
rhythm = dry * WARM + (hp(dry, 170, 1) * 0.55) * (1 - WARM)
music = hp(reverb(warm, 1.3, 0.22) + reverb(cold, 2.6, 0.42) + reverb(hp(lp(box, 3800, 1), 300), 0.8, 0.25) * 1.15 + rhythm, 38) * curve([(0, 1), (END - 0.02, 1), (END + 0.02, 0.72), (DUR, 0.72)])   # the last chord is thick, not loud

# ================= SFX =================
sfx, hits = bus(), bus()   # hits = the iron, which pushes the music down
# wind: two drifting resonant bands, only in winter
for c in (0, 1):
    x = noise(N); whistle = 0.5 + 0.5 * np.sin(TAU * 0.27 * tt + 1.3 * c) * np.sin(TAU * 0.11 * tt + 2 + c)
    sfx[c] += (0.60 * bp(x, 180, 480) * 9 * (0.6 + 0.4 * whistle) + 0.55 * bp(x, 520, 900) * 7 * whistle ** 1.5 + 0.10 * bp(x, 1200, 2600) * 4 * whistle ** 2) * (1 - WARM) * 0.115

# iron: struck beams ring out behind the words, lower and longer than bells
def beam(f, dur=2.2):
    n, st = seg(dur); return (sum(a * np.sin(TAU * f * r * st + r) * np.exp(-st * d) for r, a, d in ((1, 1, 1.7), (1.006, 0.6, 1.5), (2.756, 0.6, 3.0), (5.404, 0.25, 7), (8.93, 0.06, 14))) + 0.35 * air(n, 300, 1500) * np.exp(-st * 60)) * edges(st, dur, 0.004, 0.6) * 0.5
b = (T_GROW - T_IRON) / 5
for i, (f, g) in enumerate(((98, 0.7), (131, 0.4), (110, 0.55), (147, 0.45), (123.5, 0.5))): place(hits, beam(f), T_IRON + i * b + 0.02 + 0.10 * (i == 0), 0.40 * g, 0.4 * (-1) ** i); place(hits, beam(f * 1.5, 1.4), T_IRON + (i + 0.67) * b, 0.12 * g, -0.4 * (-1) ** i)

def creak(d, rate, tone, rough=0.25):   # stick and slip: short resonant ticks whose rate and pitch follow the movement
    n, st = seg(d); out = np.zeros(n + 4800); ph = np.cumsum(rate(st / d)) / SR
    m, gt = seg(0.05)
    for i in np.flatnonzero(np.diff(np.floor(ph)) > 0):
        f = tone(i / n) * (1 + 0.02 * rng.standard_normal()); out[i:i + m] += (np.sin(TAU * f * gt) * np.exp(-gt * 75) + 0.55 * np.sin(TAU * 2.32 * f * gt) * np.exp(-gt * 95) + 0.25 * np.sin(TAU * 3.87 * f * gt) * np.exp(-gt * 140)) * edges(gt, 0.05, 0.0015, 0.012) * (1 + rough * rng.uniform(-1, 1))
    return out[:n] * edges(st, d, 0.08, 0.15)
h0, h1 = HEAT; d = h1 - h0 + 0.5; heat = lambda u: esin(np.clip(u * d / (h1 - h0), 0, 1))
place(sfx, creak(d, lambda u: 13 + 26 * heat(u) + 5 * np.sin(u * 23), lambda u: 210 + 230 * heat(u)), h0, 0.34, -0.25)   # the iron stretches
n, st = seg(d); f = 98 * 2 ** (0.75 * heat(st / d)); place(sfx, sum(a * sweep(f * r) for r, a in ((1, 0.8), (2.0, 0.5), (2.76, 0.35), (4.1, 0.12))) * edges(st, d, 0.5, 0.4) * (0.85 + 0.15 * np.sin(TAU * 6 * st)), h0, 0.15, 0.2)   # and hums upwards
for k, t in enumerate(h0 + (h1 - h0) * np.array([0.2, 0.42, 0.6, 0.75, 0.88, 1.0])): place(sfx, beam(392 * 2 ** (2 * k / 12), 0.7), t, 0.15 + 0.012 * k, 0.5 * (-1) ** k)

# growing: a gentle glide up exactly as the season warms, with a harp of small steps on it; the same glide down in winter
def glissando(a, z, s0, s1, g):
    n, st = seg(z - a + 0.3); y = esin(np.clip(st / (z - a), 0, 1)); y = s0 + (s1 - s0) * y; f = 196 * 2 ** (1.25 * y)
    place(sfx, (sweep(f) + 0.4 * sweep(2.003 * f) + 0.15 * sweep(3 * f)) * (0.85 + 0.15 * np.sin(TAU * 5.2 * st)) * edges(st, st[-1], 0.5, 0.4), a, 0.13 * g, 0.0)
    steps = [55, 57, 59, 62, 64, 67, 69, 71, 74, 76, 79, 81, 83, 86, 88]; k = np.floor(np.clip(y, 0, 0.9999) * len(steps)).astype(int)
    for i in np.flatnonzero(np.diff(k)): place(sfx, icicle(steps[k[i + 1]] + 12 * (steps[k[i + 1]] < 72), 0.7), i / SR + a, 0.15 * g, 0.5 * np.sin(k[i] * 1.9))
prev = TL['season'][0][2]
for a, z, s in TL['season'][1:]:
    if z > a and s != prev: glissando(a, z, prev, s, 1.0 if s > prev else 0.75)
    prev = s
grown = next(z for a, z, s in TL['season'] if s == 1 and z > a); place(sfx, bell(79, 1.3), grown, 0.17, -0.2); place(sfx, bell(83, 1.3), grown + 0.09, 0.14, 0.3)

# leaning: a comic door-hinge creak that climbs as the tower bends, holds its breath, and springs back
a, z, a2, z2 = LEAN; d = z - a
place(sfx, creak(d * 0.42, lambda u: 16 + 34 * u ** 1.4, lambda u: 300 + 190 * u), a + 0.12 * d, 0.40, 0.25); place(sfx, creak(d * 0.36, lambda u: 24 + 52 * np.sin(np.pi * u * 0.62) ** 2, lambda u: 380 + 330 * np.sin(np.pi * u * 0.6)), a + 0.62 * d, 0.40, 0.35)
d = 0.55; _, st = seg(d); place(sfx, (sweep(190 * (1 + 0.8 * np.minimum(st / (z2 - a2), 1) + 0.12 * np.sin(TAU * 11 * st) * np.exp(-st * 6))) + 0.3 * sweep(380 * (1 + 0.8 * np.minimum(st / (z2 - a2), 1)))) * np.exp(-st * 6) * edges(st, d, 0.01, 0.15), a2, 0.36, 0.1); place(sfx, beam(262, 0.9), z2, 0.24, 0.1)

# music box: the wind-up key and its slow ratchet
def tick(f):
    _, st = seg(0.03); return np.sin(TAU * f * st) * np.exp(-st * 170) * edges(st, 0.03, 0.0015, 0.01)
for k in range(9): place(sfx, tick(1500 if k % 2 else 1250), T_OUT + 0.02 + 0.055 * k, 0.14, 0.4)
for k in range(int((W0 - T_OUT - 0.6) / 0.175)): place(sfx, tick(1050), T_OUT + 0.6 + 0.175 * k, 0.07, 0.4)

def pop(k):
    _, st = seg(0.1); return sweep(420 + 40 * (k % 5) + 480 * np.exp(-st * 70)) * np.exp(-st * 45) * edges(st, 0.1, 0.003, 0.03)
for k, t in enumerate(w[1] for h in TL['headlines'] for l in h['lines'] for w in l if w[1] >= 0): place(sfx, pop(k), t, 0.45)

def whoosh(dur):
    n, st = seg(dur); k = st / dur; x = noise(n); out = np.zeros(n)
    for i, (lo, hi) in enumerate([(180, 450), (450, 1000), (1000, 2200), (2200, 4500)]): out += (1 - 0.13 * i) * bp(x, lo, hi) * np.clip(1 - np.abs(np.sin(np.pi * k) * 2.6 - i), 0, 1)
    return out * np.sin(np.pi * k) ** 2
for t in TL['wipes']:   # loudest as the wipe crosses the middle
    w = lp(whoosh(0.7), 3200); p = (np.linspace(-0.7, 0.7, len(w)) + 1) * np.pi / 4; place(sfx, np.stack([w * np.cos(p), w * np.sin(p)]), t - 0.35, 1.3)

for k, m in enumerate([79, 83, 86, 91]): place(sfx, bell(m, 1.3, 0.9), TL['chime'] + k * 0.08, 0.22, -0.45 + 0.3 * k)
sfx, hits = reverb(sfx, 1.1, 0.16), reverb(hits, 1.8, 0.22, 3500)

# ================= VO + mix =================
vo = np.zeros(N)
for line in VO:
    a, sr = sf.read(os.path.join(sys.argv[1], line['wav']))
    if a.ndim > 1: a = a.mean(axis=1)
    i = int(round(line['at'] * SR)); a = resample_poly(a, SR, sr)[: N - i]; vo[i:i + len(a)] += a
vo = hp(vo, 80); vo = vo / np.max(np.abs(vo)) * 0.9
vo = np.tanh(vo * 1.6) / np.tanh(1.6)

def srms(x, w): k = int(w * SR); c = np.cumsum(np.concatenate([np.zeros(k // 2 + 1), x ** 2, np.zeros(k - k // 2)])); return np.sqrt(np.maximum(c[k:] - c[:-k], 0)[: len(x)] / k)
def smooth(x, w): k = int(w * SR) | 1; h = np.hanning(k + 2)[1:-1]; return fftconvolve(np.pad(x, k // 2, 'edge'), h / h.sum(), 'valid')
talk = np.zeros(N)
for w in WORDS: talk[int((w['t0'] - 0.04) * SR): int((w['t1'] + 0.03) * SR)] = 1
# broad duck: follows the words, eases down just before them and back up in the pauses
duck = smooth(-minimum_filter1d(-talk, int(0.12 * SR)), 0.22)
push = 1 - 0.7 * np.clip(smooth(srms(hits.mean(axis=0), 0.05), 0.08) / 0.2, 0, 1)   # big accents push the music down
bed = music * push * (1 - 0.70 * duck) * 0.50 + (sfx + hits) * (1 - 0.52 * duck) * 0.62
# while someone speaks, thin out the band that carries consonants
bed -= 0.4 * duck * sosfiltfilt(butter(1, [900, 3600], 'band', fs=SR, output='sos'), bed, axis=1)
# in the pauses, accents stay below the voice's own peaks
bed *= np.minimum(1, smooth(minimum_filter1d(0.62 / np.maximum(np.abs(bed).max(axis=0), 0.62), int(0.03 * SR)), 0.025))
# safety ceiling: in every 250 ms window of active speech both bed channels stay 9.8 dB under the voice. Active = voice within
# 14 dB of the average of its line, or centred on a word and within 19 dB; what is left are the pauses, where the bed may open up.
# Each line as a whole also keeps the bed 13.2 dB down (mono), so the mix is never more than 0.3 dB above the voice alone.
# Solved on a 1 kHz control track: windows that are too loud pull the gain down around them, repeat.
Q = SR // 1000; pw = lambda x: (x ** 2).reshape(-1, Q).mean(axis=1)
def win(p): c = np.cumsum(np.concatenate([np.zeros(126), p, np.zeros(125)])); return np.sqrt(np.maximum(c[250:] - c[:-250], 0)[: len(p)] / 250) + 1e-9
def ease(x, k): h = np.hanning(k + 2)[1:-1]; return np.convolve(np.pad(x, k // 2, 'edge'), h / h.sum(), 'valid')
pv, bl, br, mono = pw(vo), pw(bed[0]), pw(bed[1]), pw(bed.mean(axis=0)); vr = win(pv); ms = np.arange(len(vr)) / 1000
span = [(int(l['words'][0]['t0'] * 1000), int(l['words'][-1]['t1'] * 1000)) for l in VO]
near = np.argmin([np.maximum(np.maximum(a / 1000 - ms, ms - z / 1000), 0) for a, z in span], axis=0)
ref = np.array([np.sqrt(np.mean(pv[a:z])) for a, z in span])[near]
word = np.zeros(len(vr), bool)
for w in WORDS: word[int(w['t0'] * 1000): int(w['t1'] * 1000) + 1] = True
need = np.where((vr > ref * 10 ** (-14 / 20)) | (word & (vr > ref * 10 ** (-19 / 20))), vr * 10 ** (-9.8 / 20), 1e3)
lg = np.zeros(len(vr))   # log gain
for _ in range(600):
    e2 = np.exp(2 * lg); over = np.log(np.minimum(1, need / np.maximum(win(bl * e2), win(br * e2))))
    for a, z in span: over[a:z] += min(0, 0.5 * np.log(np.mean(pv[a:z]) * 10 ** -1.32 / np.mean((mono * e2)[a:z])))
    if over.min() > -0.015: break
    lg += 0.2 * ease(minimum_filter1d(over, 301), 201)   # a window can only be fixed from inside, so spread over all of it, gently enough not to pump
bed = bed * np.exp(np.interp(np.arange(N), np.arange(len(lg)) * Q + Q / 2, lg))
fade = np.sin(np.clip((DUR - 0.03 - tt) / 0.6, 0, 1) * np.pi / 2) ** 2 * np.clip(tt / 0.01, 0, 1)
voice, bed = np.stack([vo, vo]) * fade, bed * fade
scale = min(1.0, 0.89 / np.max(np.abs(voice + bed)))   # about -1 dBFS
sf.write(sys.argv[2], ((voice + bed) * scale).T, SR, subtype='PCM_24')
if len(sys.argv) > 3:
    os.makedirs(sys.argv[3], exist_ok=True)
    for name, x in (('voice', voice), ('bed', bed)): sf.write(os.path.join(sys.argv[3], name + '.wav'), (x * scale).T, SR, subtype='PCM_24')
print('wrote', sys.argv[2])
if os.environ.get('MIX_DEBUG'): np.savez(os.environ['MIX_DEBUG'], music=music.astype(np.float32), sfx=sfx.astype(np.float32), hits=hits.astype(np.float32), lg=lg, duck=duck, push=push)   # unducked parts, for level checks
