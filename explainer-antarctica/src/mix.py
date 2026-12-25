"""The biggest desert has almost no sand: synthesize music + SFX from timeline.json and mix them under the VO lines.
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
DUR = TL['duration']; N = round(DUR * TL['fps']) * SR // TL['fps']
rng = np.random.default_rng(1820)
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

# ================= instruments =================
def bassoon(m, dur, slide=0.0):   # double reed: weak fundamental, strong partials around 480 and 1150 Hz, a small chiff
    n, st = seg(dur); f = mtof(m) * 2 ** (slide * np.exp(-st * 16) / 12) * (1 + 0.004 * np.sin(TAU * 5.2 * st) * prog(st, 0.18, 0.4)); ph = TAU * np.cumsum(f) / SR; f0 = mtof(m)
    s = sum((0.30 + 1.0 * np.exp(-((h * f0 - 480) / 230) ** 2) + 0.35 * np.exp(-((h * f0 - 1150) / 260) ** 2)) / h ** 0.55 * np.sin(h * ph + 0.7 * h) for h in range(1, 25) if h * f0 < 2600)
    return (0.55 * s + 0.12 * air(n, 300, 1100) * np.exp(-st * 40)) * edges(st, dur, 0.022, min(0.08, dur * 0.4)) * (0.75 + 0.25 * np.exp(-st * 6))
def pizz(m, dur=0.45):   # plucked strings
    n, st = seg(dur); f = mtof(m); ph = TAU * np.cumsum(f * (1 + 0.012 * np.exp(-st * 45))) / SR; d = 4.5 + 0.045 * f ** 0.8
    s = sum(np.sin(h * ph) * np.sin(np.pi * h * 0.21) / h * np.exp(-st * (d + 2.6 * h)) for h in range(1, 9) if h * f < 6000)
    return (1.5 * s + 0.10 * air(n, 250, 1100) * np.exp(-st * 80)) * edges(st, dur, 0.003, 0.08)
def bass(m, dur=0.5):   # plucked double bass, with upper partials that small speakers can carry
    n, st = seg(dur); f = mtof(m)
    return (sum(a * np.sin(TAU * h * f * st) * np.exp(-st * (3 + 1.6 * h)) for h, a in ((1, 1), (2, 0.65), (3, 0.38), (4, 0.2), (5, 0.1))) + 0.10 * air(n, 200, 800) * np.exp(-st * 70)) * edges(st, dur, 0.005, 0.08)
def knock(f, dec=38):   # wood or stone tap
    n, st = seg(0.14); return (np.sin(TAU * f * st) + 0.45 * np.sin(TAU * 2.63 * f * st) * np.exp(-st * 30) + 0.5 * bp(noise(n), f, f * 2.4) * np.exp(-st * 50)) * np.exp(-st * dec) * edges(st, 0.14, 0.002, 0.03)
def shaker(d=0.07):
    n, st = seg(d); return bp(noise(n), 3300, 7000) * edges(st, d, 0.02, 0.045)
def pad(notes, dur, att=0.6, rel=0.8, harm=6, tilt=1.6):
    n, st = seg(dur); s = np.zeros(n)
    for m in notes:
        for det in (-0.003, 0.003):
            for h in range(1, harm + 1): s += np.sin(TAU * mtof(m) * (1 + det) * h * st + rng.random() * TAU) / h ** tilt
    return s / len(notes) * edges(st, dur, att, rel)
def wide(buf, notes, dur, t, gain, **kw):   # two independent pad takes, spread left and right
    for p in (-0.6, 0.6): place(buf, pad(notes, dur, **kw), t, gain * 0.7, p)
def brass(m, dur):   # small, slightly pompous trumpet
    _, st = seg(dur); f0 = mtof(m); f = f0 * 2 ** (-0.8 * np.exp(-st * 40) / 12) * (1 + 0.004 * np.sin(TAU * 5.5 * st) * prog(st, 0.25, 0.5)); ph = TAU * np.cumsum(f) / SR; glow = 0.55 + 0.45 * np.exp(-st * 5)
    return sum(np.sin(h * ph + 0.4 * h) / h ** (1.95 - 0.75 * glow) for h in range(1, 10) if h * f0 < 5200) * edges(st, dur, 0.015, min(0.12, dur * 0.4)) * 0.45
def bell(m, dur=1.6, dec=1.0):
    n, st = seg(dur); s = np.zeros(n)
    for ratio, amp, d in [(1, 1, 3.0), (2.0, 0.35, 4), (2.76, 0.22, 6), (5.4, 0.07, 10)]: s += amp * np.sin(TAU * mtof(m) * ratio * st) * np.exp(-st * d * dec)
    return s * edges(st, dur, 0.004, 0.15)

# ================= MUSIC: one pulse all through; a warm desert mode that freezes into glass, then opens up for the penguins =================
wet, dry = bus(), bus()
SC, CU = TL['scenes'], TL['cues']; Q8 = 60 / 104 / 2   # eighth notes at 104 bpm
def oud(m, dur=0.7):   # plucked, short, a little nasal
    n, st = seg(dur); f = mtof(m); ph = TAU * np.cumsum(f * (1 + 0.010 * np.exp(-st * 40))) / SR
    return (sum(np.sin(h * ph) * np.sin(np.pi * h * 0.13) / h ** 0.8 * np.exp(-st * (3.4 + 1.5 * h)) for h in range(1, 13) if h * f < 7000) + 0.12 * air(n, 500, 1800) * np.exp(-st * 90)) * edges(st, dur, 0.002, 0.1)
def drum(f=92, d=0.3, sl=0.0):   # hand drum
    n, st = seg(d); return (sweep(f * (1 + 0.6 * np.exp(-st * 60))) * np.exp(-st * 13) + (0.10 + sl) * air(n, 700, 2600) * np.exp(-st * 60)) * edges(st, d, 0.002, 0.08)
def glass(m, dur=1.4):   # icy celesta
    _, st = seg(dur); f = mtof(m); return (np.sin(TAU * f * st) * np.exp(-st * 3.2) + 0.32 * np.sin(TAU * 3.01 * f * st) * np.exp(-st * 7) + 0.12 * np.sin(TAU * 5.9 * f * st) * np.exp(-st * 14)) * edges(st, dur, 0.002, 0.2)
at = lambda k: k * Q8 * 1.0
K = lambda t: int(round(t / Q8))
kG, kB, kM, kC, kF, kP = (K(SC[n][0]) for n in ('globe', 'gauges', 'maps', 'cut', 'fly', 'coast')); K_END = int(np.ceil((VEND + 0.20) / Q8))
# desert: D with a flat second and a sharp third
for k, m in enumerate([62, 63, 66, 67, 69, 67, 66, 63, 62, 63, 66]):
    if k < kG: place(wet, oud(m), at(k), 0.30, -0.25); 
    if k < kG and k % 2 == 0: place(wet, oud(m - 12, 0.5), at(k), 0.16, 0.3)
for k in range(kG): place(dry, drum(88 if k % 4 == 0 else 150, 0.3, 0.12 if k % 2 else 0), at(k), [0.55, 0.16, 0.28, 0.24][k % 4], 0.15)
wide(wet, [50, 57, 62], at(kG) + 0.3, 0, 0.16, att=0.05, rel=0.7, harm=5)
# from here on: chords per bar of four eighths, [bass, three notes]
Bb, F, Gm, Dm, C_, Am = [46, 58, 62, 65], [41, 57, 60, 65], [43, 58, 62, 67], [38, 57, 62, 65], [48, 60, 64, 67], [45, 57, 60, 64]
def part(k0, k1, seq, style):
    for k in range(k0, k1):
        j = k - k0; ch = seq[min(j // 4, len(seq) - 1)]; t = at(k); end = k1 - k <= 1
        if j % 4 == 0: wide(wet, ch[1:], min(4, k1 - k) * Q8 + 0.4, t, 0.15 if style != 'dry' else 0.08, att=0.08, rel=0.4, harm=5)
        arp = [1, 2, 3, 2, 3, 1, 2, 3][j % 8]
        if style == 'ice': place(wet, glass(ch[arp] + 24), t, 0.13, -0.6 + 0.4 * arp); place(dry, bass(ch[0] if j % 4 < 2 else ch[0] + 12, 0.5), t, 0.30 if j % 2 == 0 else 0.0)
        if style == 'dry': place(wet, pizz(ch[arp] + 12, 0.35), t, 0.20, -0.5 + 0.35 * arp); place(dry, knock(720 if j % 2 else 560), t, 0.06, 0.45); place(dry, bass(ch[0], 0.4), t, 0.36 if j % 4 in (0, 3) else 0.0); place(dry, shaker(), t, 0.025, -0.4)
        if style == 'big': place(wet, glass(ch[arp] + 24), t, 0.10, -0.5 + 0.35 * arp); place(wet, pizz(ch[arp] + 12, 0.4), t, 0.14, 0.4 - 0.3 * arp); place(dry, bass(ch[0], 0.5), t, 0.40 if j % 2 == 0 else 0.18); place(dry, drum(80 if j % 4 == 0 else 150, 0.3, 0.1 if j % 4 == 2 else 0), t, [0.42, 0.10, 0.26, 0.16][j % 4], 0.1); place(dry, shaker(), t, 0.03, -0.4)
part(kG, kB, [Dm, Bb], 'ice'); part(kB, kM, [Gm, Dm, C_, F, Gm, Bb, C_], 'dry'); part(kM, kC, [F, C_, Bb], 'big'); part(kC, kF, [Dm, Bb], 'ice'); part(kF, kP, [C_, C_], 'ice'); part(kP, K_END, [F, Bb, C_], 'big')
# melody: brass for the size, bassoon for the waddle
def tune(k0, notes, ins, g, pan=-0.1):
    for b, m, d in notes: place(wet, ins(m, d * Q8 * 0.94), at(k0 + b), g, pan)
tune(kM, [(0, 60, 1), (1, 65, 1), (2, 69, 2), (4, 67, 1), (5, 64, 1), (6, 67, 2), (8, 70, 1.8)], brass, 0.19, -0.2)
tune(kP, [(0, 53, .7), (1, 57, .7), (2, 60, .7), (3, 57, .7), (4, 58, .7), (5, 62, .7), (6, 65, .7), (7, 62, .5), (8, 60, .7), (9, 64, .7), (10, 67, 1.0)], bassoon, 0.24)
T = at(K_END); wide(wet, [53, 57, 60, 65, 69], 1.35, T, 0.22, att=0.02, rel=0.9, harm=5); place(dry, bass(41, 0.9), T, 0.46); place(dry, drum(80, 0.4), T, 0.5)
for j, m in enumerate((77, 81, 84, 89)): place(wet, glass(m), T + 0.05 * j, 0.16, -0.5 + 0.33 * j)
for j, m in enumerate((60, 65, 69)): place(wet, brass(m, 0.5), T, 0.13, -0.3 + 0.3 * j)
for o, m, d in ((0.42, 60, 0.12), (0.57, 62, 0.12), (0.72, 65, 0.3)): place(wet, bassoon(m, d), T + o, 0.26)
music = hp(reverb(wet, 1.5, 0.26) + dry, 38) * 1.3

# ================= SFX =================
sfx, hits = bus(), bus()   # hits push the music down a little
def whoosh(dur):
    n, st = seg(dur); k = st / dur; x = noise(n); out = np.zeros(n)
    for i, (lo, hi) in enumerate([(180, 450), (450, 1000), (1000, 2200), (2200, 4500)]): out += (1 - 0.13 * i) * bp(x, lo, hi) * np.clip(1 - np.abs(np.sin(np.pi * k) * 2.6 - i), 0, 1)
    return out * np.sin(np.pi * k) ** 2
def pan_lr(w, a=-0.7, b=0.7): p = (np.linspace(a, b, len(w)) + 1) * np.pi / 4; return np.stack([w * np.cos(p), w * np.sin(p)])
# wind: outdoors, softly gusting
wind = np.stack([lp(bp(noise(N), 220, 900), 1500), lp(bp(noise(N), 220, 900), 1500)]) * (0.6 + 0.4 * np.sin(TAU * 0.31 * tt + 1) * np.sin(TAU * 0.83 * tt))
sfx += wind * 0.16 * np.maximum.reduce([env(-1, -0.5, 2.8, 3.2), 0.4 * env(5.4, 5.8, 12.6, 13), env(15.7, 16, 16.7, 17.4), env(18.1, 18.4, 19.4, 20), 0.45 * env(19.6, 20.2, 23.8, 24.4)])
# the sand is blown away: a grainy gust, then ice crackles into place
a, z = CU['whisk']; d = z - a + 0.5; n, st = seg(d); w = (whoosh(d) + 0.5 * air(n, 2200, 5200) * np.sin(np.pi * st / d) ** 2 * (0.6 + 0.4 * np.clip(lp(np.abs(noise(n)), 60, 1) * 2, 0, 1.4))); place(hits, pan_lr(w), a - 0.25, 1.35)
def crack(f): n, st = seg(0.09); return (np.sin(TAU * f * st) * 0.6 + 0.8 * bp(noise(n), f, f * 2.2)) * np.exp(-st * 75) * edges(st, 0.09, 0.0015, 0.02)
def crackle(a, z, num, g):
    for t in np.sort(rng.uniform(a, z, num)): place(sfx, crack(rng.uniform(900, 2600)), t, g * rng.uniform(0.4, 1), rng.uniform(-0.8, 0.8))
crackle(a + 0.45, z + 0.25, 22, 0.30); place(sfx, glass(86), z - 0.2, 0.16, 0.2); place(sfx, glass(93), z - 0.05, 0.12, -0.3)
# cross: two quick strokes; globe spin and shine
for o in (0, 0.14): place(sfx, whoosh(0.16) * 1.1, CU['cross'][0] + o - 0.05, 0.9, -0.3 + 0.6 * (o > 0)); place(sfx, knock(210, 30), CU['cross'][0] + o + 0.05, 0.4)
place(sfx, pan_lr(whoosh(0.8), 0.6, -0.6), CU['spin'][0], 0.9)
for j, m in enumerate((74, 81, 86)): place(sfx, bell(m, 1.4, 0.9), CU['land'][0] + 0.06 * j, 0.17, -0.4 + 0.4 * j)
# thermometer climbs, shakes, gets shoved off and clatters; the gauge glass rings
a, z = CU['heat']; d = z - a; _, st = seg(d); place(sfx, sweep(260 * 2 ** (1.4 * esin(st / d))) * edges(st, d, 0.06, 0.12) * (0.8 + 0.2 * np.sin(TAU * 14 * st)), a, 0.16, 0.2)
for j in range(8): place(sfx, knock(900, 60), 6.04 + 0.075 * j, 0.16, 0.3 * (-1) ** j)
a = CU['push'][0]; place(sfx, whoosh(0.5), a - 0.1, 1.0, -0.4); place(hits, knock(240, 22), a + 0.12, 0.55); place(hits, bell(84, 0.7, 2.2), a + 0.12, 0.22)
for o, f in ((0.44, 180), (0.56, 260), (0.66, 210)): place(hits, knock(f, 26), a + o, 0.42, 0.6)
def plip(f): _, st = seg(0.16); return sweep(f * (0.7 + 0.9 * np.clip(st / 0.05, 0, 1) ** 2)) * np.exp(-st * 26) * edges(st, 0.16, 0.003, 0.05)
for t, p in ((8.18, 0), (8.32, 0.1), (8.46, -0.1), (10.96, 0.4), (11.24, 0.45), (12.44, 0.4)): place(sfx, plip(620 + 300 * (t % 0.7)), t, 0.40, p)
for t, p in ((9.0, 0.1), (9.18, -0.1), (9.28, 0), (11.25, -0.4), (11.5, -0.45), (11.7, -0.4), (12.75, -0.4)): place(sfx, bell(96, 0.6, 2.4), t, 0.07, p)
a, z = CU['freeze']; crackle(a, z + 0.1, 26, 0.34); place(sfx, pan_lr(whoosh(0.8), -0.9, 0), a - 0.05, 0.8); place(sfx, glass(88), z, 0.13, -0.3)
_, st = seg(0.4); place(sfx, sweep(300 + 500 * esin(st / 0.4)) * edges(st, 0.4, 0.05, 0.1), CU['rise'][0], 0.18, -0.4)
_, st = seg(0.45); place(sfx, sweep(700 + 600 * esin(st / 0.45)) * edges(st, 0.45, 0.05, 0.15), CU['level'][0], 0.10); place(sfx, bell(86, 1.0, 1.2), CU['level'][1], 0.16)
# slabs land with weight, the smaller one hops on top
for t, f, p in ((CU['drop1'][0] + 0.25, 92, -0.2), (CU['drop1'][0] + 0.5, 120, 0.2), (CU['over'][1], 100, 0)): place(hits, drum(f, 0.4, 0.25), t, 0.8, p); place(hits, knock(f * 2.4, 24), t, 0.3, p)
place(sfx, whoosh(0.6), CU['over'][0], 0.9); place(sfx, bell(81, 1.0, 1.2), CU['size'][0], 0.16)
# down the ice face: a deep groan; then seven drops light up one by one
a, z = CU['descend']; d = z - a + 0.5; n, st = seg(d); k = st / d; place(hits, (sweep(130 - 55 * k) + 0.5 * sweep(262 - 100 * k) + 0.4 * air(n, 160, 500)) * np.sin(np.pi * k) ** 2, a, 0.20)
f0, f1 = 16.6, 17.75
for j in range(7): t = f0 + (f1 - f0) * (j + 0.5) / 7.02; place(sfx, plip(560 * 2 ** ((0, 2, 4, 7, 9, 12, 14)[j] / 12)), t, 0.36, -0.6 + 0.17 * j); place(sfx, glass(77 + (0, 2, 4, 7, 9, 12, 14)[j], 0.8), t, 0.10, -0.6 + 0.17 * j)
crackle(18.35, 19.3, 16, 0.24)
# penguins: soft feet, a belly slide, a splash, happy honks
def paw(f): n, st = seg(0.13); return (sweep(f * (1 + 0.8 * np.exp(-st * 50))) * np.exp(-st * 28) + 0.35 * air(n, 900, 2800) * np.exp(-st * 45)) * edges(st, 0.13, 0.004, 0.05)
t = CU['walk'][0] + 0.1; j = 0
while t < CU['walk'][1]: place(sfx, paw(150 if j % 2 else 180), t, 0.42, -0.6 + 0.9 * (t - 19.7) / 1.5); t += 1 / 4.6; j += 1
d = 1.2; n, st = seg(d); place(sfx, air(n, 500, 1900) * np.sin(np.pi * st / d) ** 1.5, CU['walk'][0] + 0.1, 0.13, 0.2)
a, z = CU['leap']; d = 0.8; n, st = seg(d); place(hits, (air(n, 350, 1500) + 0.7 * air(n, 1500, 4200)) * np.clip(st / 0.03, 0, 1) * np.exp(-st * 6.5) * edges(st, d, 0.01, 0.2), a, 0.42, 0.5); place(sfx, paw(110), z, 0.7, 0.2)
def honk(m, d=0.17): _, st = seg(d); return bassoon(m, d, 3.0) * (0.75 + 0.25 * np.sin(TAU * 38 * st))
for j, (t, m) in enumerate(((22.98, 69), (23.2, 72), (23.42, 67), (23.62, 74), (23.86, 71))): place(sfx, honk(m), t, 0.26, -0.5 + 0.25 * j)
for i in range(5):
    t = 22.13 + 0.11 * i + 0.434
    while t < 24.0: place(sfx, paw(140 + 12 * i), t, 0.26, -0.5 + 0.25 * i); t += 0.62

def pop(k):
    _, st = seg(0.1); return sweep(420 + 40 * (k % 5) + 480 * np.exp(-st * 70)) * np.exp(-st * 45) * edges(st, 0.1, 0.003, 0.03)
for k, t in enumerate(w[1] for h in TL['headlines'] for l in h['lines'] for w in l if w[1] >= 0): place(sfx, pop(k), t, 0.34)
for t in TL['wipes']: place(sfx, pan_lr(lp(whoosh(0.7), 3200)), t - 0.35, 1.2)
for k, m in enumerate([77, 81, 84, 89]): place(sfx, bell(m, 1.3, 0.9), TL['chime'] + k * 0.08, 0.18, -0.45 + 0.3 * k)
sfx, hits = reverb(sfx, 1.0, 0.15), reverb(hits, 1.0, 0.16)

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
Q = SR // 1000; pw = lambda x: np.pad(x ** 2, (0, -len(x) % Q)).reshape(-1, Q).mean(axis=1)
def win(p): c = np.cumsum(np.concatenate([np.zeros(126), p, np.zeros(125)])); return np.sqrt(np.maximum(c[250:] - c[:-250], 0)[: len(p)] / 250) + 1e-9
def ease(x, k): h = np.hanning(k + 2)[1:-1]; return np.convolve(np.pad(x, k // 2, 'edge'), h / h.sum(), 'valid')
pv, bl, br, mono = pw(vo), pw(bed[0]), pw(bed[1]), pw(bed.mean(axis=0)); vr = win(pv); ms = np.arange(len(vr)) / 1000
span = [(int(l['words'][0]['t0'] * 1000), int(l['words'][-1]['t1'] * 1000)) for l in VO]
near = np.argmin([np.maximum(np.maximum(a / 1000 - ms, ms - z / 1000), 0) for a, z in span], axis=0)
ref = np.array([np.sqrt(np.mean(pv[a:z])) for a, z in span])[near]
word = np.zeros(len(vr), bool)
for w in WORDS: word[int(w['t0'] * 1000): int(w['t1'] * 1000) + 1] = True
need = np.where((vr > ref * 10 ** (-14 / 20)) | word, vr * 10 ** (-9.8 / 20), 1e3)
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
