"""A banana is a berry, a strawberry isn't: synthesize music + SFX from timeline.json and mix them under the VO lines.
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
rng = np.random.default_rng(200)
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
def marimba(m, dur=0.6):
    _, st = seg(dur); f = mtof(m)
    s = np.sin(TAU * f * st) * np.exp(-st * 7) + 0.3 * np.sin(TAU * 3.98 * f * st) * np.exp(-st * 24) + 0.08 * np.sin(TAU * 9.9 * f * st) * np.exp(-st * 50)
    return s * edges(st, dur, 0.004, 0.05)
def pizz(m, dur=0.5):   # plucked strings: round, short, a little finger noise, a touch sharp at the start
    n, st = seg(dur); f = mtof(m); ph = TAU * np.cumsum(f * (1 + 0.012 * np.exp(-st * 45))) / SR; d = 4.5 + 0.045 * f ** 0.8
    s = sum(np.sin(h * ph) * np.sin(np.pi * h * 0.21) / h * np.exp(-st * (d + 2.6 * h)) for h in range(1, 9) if h * f < 6000)
    return (1.5 * s + 0.10 * air(n, 250, 1100) * np.exp(-st * 80)) * edges(st, dur, 0.003, 0.08)
def bass(m, dur=0.45):   # plucked double bass, with upper partials that small speakers can carry
    n, st = seg(dur); f = mtof(m)
    return (sum(a * np.sin(TAU * h * f * st) * np.exp(-st * (3 + 1.6 * h)) for h, a in ((1, 1), (2, 0.65), (3, 0.38), (4, 0.2), (5, 0.1))) + 0.10 * air(n, 200, 800) * np.exp(-st * 70)) * edges(st, dur, 0.005, 0.08)
def celesta(m, dur=1.0, dec=1.0):
    _, st = seg(dur); f = mtof(m); return (np.sin(TAU * f * st) * np.exp(-st * 4 * dec) + 0.35 * np.sin(TAU * 2.0 * f * st) * np.exp(-st * 6 * dec) + 0.12 * np.sin(TAU * 4.1 * f * st) * np.exp(-st * 16)) * edges(st, dur, 0.004, 0.12)
def pad(notes, dur, att=0.6, rel=0.8, harm=6, tilt=1.6):
    n, st = seg(dur); s = np.zeros(n)
    for m in notes:
        for det in (-0.003, 0.003):
            for h in range(1, harm + 1): s += np.sin(TAU * mtof(m) * (1 + det) * h * st + rng.random() * TAU) / h ** tilt
    return s / len(notes) * edges(st, dur, att, rel)
def wide(buf, notes, dur, t, gain, **kw):   # two independent pad takes, spread left and right
    for p in (-0.6, 0.6): place(buf, pad(notes, dur, **kw), t, gain * 0.7, p)
def clap():   # a few hands, not quite together
    n, st = seg(0.18); return air(n, 850, 2500) * sum(a * np.exp(-np.maximum(st - d, 0) * 40) * prog(st, d, d + 0.003) for d, a in ((0, 0.7), (0.010, 0.8), (0.023, 1))) * 0.3 * edges(st, 0.18, 0.002, 0.05)
def snap():   # finger snap: dry click with a small hollow body
    n, st = seg(0.09); return (0.5 * air(n, 1300, 2900) * np.exp(-st * 75) + np.sin(TAU * 1180 * st) * np.exp(-st * 90)) * edges(st, 0.09, 0.002, 0.03)
def shaker(d=0.07):
    n, st = seg(d); return bp(noise(n), 3500, 7500) * edges(st, d, 0.02, 0.045)
def knock(f, dec=38):   # wooden tap
    n, st = seg(0.14); return (np.sin(TAU * f * st) + 0.45 * np.sin(TAU * 2.63 * f * st) * np.exp(-st * 30) + 0.5 * bp(noise(n), f, f * 2.4) * np.exp(-st * 50)) * np.exp(-st * dec) * edges(st, 0.14, 0.002, 0.03)
def bell(m, dur=1.6, dec=1.0):
    n, st = seg(dur); s = np.zeros(n)
    for ratio, amp, d in [(1, 1, 3.0), (2.0, 0.35, 4), (2.76, 0.22, 6), (5.4, 0.07, 10)]: s += amp * np.sin(TAU * mtof(m) * ratio * st) * np.exp(-st * d * dec)
    return s * edges(st, dur, 0.004, 0.15)

# ================= MUSIC: sunny F major, a tiptoe in D minor for the strawberry. Every scene holds a whole number of beats =================
wet, dry = bus(), bus()
SC, CU = TL['scenes'], TL['cues']; END = VEND + 0.06
T_FLOWER, T_SEEDS, T_STRAW, T_MACRO, T_SALAD = (SC[k][0] for k in ('flower', 'seeds', 'strawberry', 'macro', 'salad'))
F, Dm, Bb, C7, Gm, Am, A7 = [41, 60, 65, 69], [38, 62, 65, 69], [46, 58, 62, 65], [36, 58, 64, 67], [43, 58, 62, 67], [45, 57, 60, 64], [45, 55, 61, 64]
def grid(a, z, q=0.41): n = max(2, round((z - a) / q)); return n, (z - a) / n
def swing(b): return b + 0.05 * np.sin(np.pi * (b % 1)) ** 2   # off-beats lean back a little

def groove(a, z, chords, g=1.0, claps=True):   # bass on the beat, chords off it, claps on two and four
    n, q = grid(a, z); at = lambda b: a + swing(b) * q
    for b in range(n):
        ch = chords[min(b // 2, len(chords) - 1)]
        place(dry, bass(ch[0] + (7 if b % 2 else 0) - (12 if b % 2 and ch[0] > 43 else 0)), at(b), 0.34 * g)
        for j, m in enumerate(ch[1:]): place(wet, pizz(m, 0.3), at(b + 0.5), 0.13 * g, -0.5 + 0.5 * j); place(wet, marimba(m + 12, 0.3), at(b + 0.5), 0.055 * g, 0.5 - 0.5 * j)
        if b % 2 and claps: place(wet, clap(), at(b), 0.26 * g, 0.12)
        for o in (0.25, 0.5, 0.75): place(dry, shaker(0.06), at(b + o), (0.055 if o == 0.5 else 0.022) * g, 0.45)
    return n, q
def tune(a, z, notes, g=1.0, both=True, q=0.41):   # marimba and pizzicato share the melody
    n, q = grid(a, z, q)
    for b, m in notes:
        if b < n: place(wet, marimba(m, 0.6), a + swing(b) * q, 0.27 * g, 0.3 * np.sin(b * 2.3)); place(wet, pizz(m - 12 * (m > 79), 0.4), a + swing(b) * q, 0.24 * g * both, -0.25)

# --- hook: hop, hop, and a full stop where the strawberry is turned down
groove(0, T_FLOWER, [F, Dm, Bb, C7])
tune(0, T_FLOWER, [(0, 72), (0.5, 77), (1, 81), (1.5, 79), (2, 77), (2.75, 74), (3, 77), (3.5, 74), (4, 70), (4.5, 74), (5, 77), (5.5, 74), (7, 72), (7.5, 76)])

# --- flower: held chords, tiptoeing bass, and an arpeggio that grows with the bloom (same easing as cue() in core.js)
n, q = grid(T_FLOWER, T_SEEDS); FL = [Bb, [45, 60, 65, 69], Gm, C7, F, C7]
for b in range(0, n, 2):
    ch = FL[min(b // 2, 5)]; d = min(2, n - b) * q; wide(wet, ch[1:], d + 0.4, T_FLOWER + b * q, 0.26, att=0.12, rel=0.4, harm=5)
    for o, g in ((0, 0.3), (1, 0.2)):
        if b + o < n: place(dry, bass(ch[0] + 12 * (ch[0] < 40)), T_FLOWER + (b + o) * q, g)
for b in range(n): place(dry, shaker(0.06), T_FLOWER + swing(b + 0.5) * q, 0.04, 0.45)
def when(k, a, z): return a + (z - a) * ((k / 4) ** (1 / 3) if k < 0.5 else 1 - (2 * (1 - k)) ** (1 / 3) / 2)   # moment at which the eased cue reaches k
LADDER = [58, 62, 65, 67, 70, 72, 74, 77, 79, 82, 84, 86, 89, 91, 94]
for j, m in enumerate(LADDER):   # petals open: each note a step higher, answered on the other side
    t = when((j + 0.5) / len(LADDER), *CU['bloom']); g = 0.13 + 0.004 * j
    for e in range(3): place(wet, celesta(m, 0.9), t + 0.12 * e, g * 0.45 ** e, 0.65 * (-1) ** (j + e))
    place(wet, pizz(m - 12, 0.4), t, 0.10, -0.2)
for j, m in enumerate((53, 57, 60, 65, 69, 72, 77, 81, 84, 89)):   # the ovary swells: rounder and lower, landing on a warm bell
    t = when((j + 0.5) / 10, *CU['ovary']); place(wet, marimba(m, 0.8), t, 0.22, -0.5 + 0.11 * j); place(wet, celesta(m + 12 * (m < 72), 0.8), t + 0.05, 0.09, 0.5 - 0.11 * j)
place(wet, bell(77, 1.5), CU['ovary'][1], 0.12, -0.2); place(wet, bell(81, 1.4), CU['ovary'][1] + 0.05, 0.09, 0.3)
_, st = seg(CU['ovary'][1] - CU['ovary'][0]); k = st / st[-1]; place(wet, (sweep(174 * 2 ** (esin(k))) + 0.3 * sweep(349 * 2 ** (esin(k)))) * edges(st, st[-1], 0.4, 0.25), CU['ovary'][0], 0.07)

# --- seeds: the full band
groove(T_SEEDS, T_STRAW, [F, Dm, Bb, C7, F, Gm, C7, C7], 1.05)
tune(T_SEEDS, T_STRAW, [(0, 81), (0.5, 77), (0.75, 79), (1.5, 81), (2, 84), (3, 81), (3.5, 77), (4, 79), (4.5, 82), (5, 86), (5.75, 84), (6, 82), (6.5, 79), (7.5, 76), (8, 77), (8.5, 81), (9.25, 84), (9.5, 81), (10, 79), (11, 82), (11.5, 81), (12, 79), (12.75, 76), (13.5, 79), (14, 84), (14.5, 82)])

# --- strawberry: a sneaky walking bass, finger snaps, and a marimba that peeps round the corner
n, q = grid(T_STRAW, T_MACRO)
for b, m in [(0, 38), (0.5, 38), (1, 41), (2, 44), (2.5, 45), (3, 48), (3.5, 47), (4, 46), (4.5, 46), (5, 41), (6, 43), (6.5, 44), (7, 45), (7.5, 40), (8, 38), (8.5, 38), (9, 41), (10, 44), (10.5, 45), (11, 49), (11.5, 40)]:
    if b < n: place(dry, bass(m, 0.5), T_STRAW + swing(b) * q, 0.52); place(wet, pizz(m + 12, 0.35), T_STRAW + swing(b) * q, 0.24, -0.15)
for b in range(n):
    if b % 2: place(wet, snap(), T_STRAW + b * q, 0.24, 0.35)
    place(dry, shaker(0.05), T_STRAW + swing(b + 0.5) * q, 0.03, -0.45)
for b, m in [(1.5, 74), (1.75, 77), (3, 80), (5.5, 74), (5.75, 70), (7, 73), (9.5, 77), (9.75, 80), (11, 81), (11.5, 79)]:
    if b < n: place(wet, marimba(m, 0.4), T_STRAW + swing(b) * q, 0.20, 0.45); place(wet, marimba(m - 12, 0.4), T_STRAW + swing(b) * q, 0.12, 0.2)
wide(wet, [50, 57, 62, 65], (T_MACRO - T_STRAW) * 0.6, T_STRAW, 0.10, att=0.5, rel=0.8, harm=4); wide(wet, [49, 55, 61, 64], (T_MACRO - T_STRAW) * 0.45, T_STRAW + (T_MACRO - T_STRAW) * 0.55, 0.12, att=0.5, rel=0.3, harm=4)

# --- close-up: small and full of wonder, celesta over soft chords
n, q = grid(T_MACRO, T_SALAD); MC = [Bb, F, Gm, [45, 57, 60, 65], Bb, C7, C7]
for b in range(0, n, 2):
    ch = MC[min(b // 2, 6)]; d = min(2, n - b) * q; wide(wet, ch[1:], d + 0.4, T_MACRO + b * q, 0.24, att=0.12, rel=0.4, harm=5); place(dry, bass(ch[0] + 12 * (ch[0] < 40), 0.6), T_MACRO + b * q, 0.30)
    tones = ch[1:] + [ch[1] + 12, ch[2] + 12]
    for s in range(4 * min(2, n - b)):
        if s % 4 != 3: place(wet, celesta(tones[(0, 2, 4, 0, 1, 3, 2, 0)[s % 8]] + 12, 0.6), T_MACRO + swing(b + s / 4) * q, 0.10 if s % 2 else 0.14, 0.7 * np.sin(s * 2.2))
for b in range(1, n, 2): place(dry, snap(), T_MACRO + b * q, 0.09, 0.3)
tune(T_MACRO, T_SALAD, [(0.5, 74), (1, 77), (2.5, 72), (3, 69), (4.5, 74), (5, 79), (6.5, 77), (7, 72), (8.5, 74), (9, 82), (10.5, 79), (11, 76), (12, 79), (12.5, 82)], 0.7, False)

# --- salad: the band is back, ending on a cheerful roll and one last hop
groove(T_SALAD, END, [F, Bb, Gm, C7], 1.1)
tune(T_SALAD, END, [(0, 77), (0.5, 81), (1, 84), (1.5, 82), (2, 86), (2.75, 84), (3, 82), (3.5, 79), (4, 81), (4.5, 82), (5, 79), (6, 76), (6.5, 79), (7, 82), (7.5, 84)], 1.05)
q = 0.41; wide(wet, [53, 57, 60, 65, 69], 1.5, END, 0.26, att=0.02, rel=1.1, harm=6); place(dry, bass(41, 0.9), END, 0.42); place(wet, clap(), END, 0.34)
for j, m in enumerate((65, 69, 72, 77, 81, 84)): place(wet, marimba(m, 0.9), END + 0.045 * j, 0.21, -0.5 + 0.2 * j); place(wet, pizz(m - 12, 0.6), END + 0.045 * j, 0.15, 0.5 - 0.2 * j)
for b, m in [(1, 81), (1.5, 82), (2, 79), (2.5, 84)]: place(wet, marimba(m, 0.5), END + swing(b) * q, 0.21, 0.3 * np.sin(b * 3)); place(wet, pizz(m - 12, 0.4), END + swing(b) * q, 0.2, -0.25)
for m, p in ((60, -0.4), (65, 0), (69, 0.4)): place(wet, pizz(m, 0.8), END + 3.05 * q, 0.24, p); place(wet, marimba(m + 12, 0.9), END + 3.05 * q, 0.17, -p)
place(dry, bass(41, 0.7), END + 3.05 * q, 0.4); place(wet, clap(), END + 3.05 * q, 0.28)

stop = curve([(0, 1), (CU['no'][0] - 0.03, 1), (CU['no'][0] + 0.03, 0.12), (CU['no'][1] + 0.05, 0.12), (CU['no'][1] + 0.12, 1), (DUR, 1)])   # the band stops dead for the 'nope'
music = hp(reverb(wet, 1.1, 0.24) + dry, 38) * stop * curve([(0, 1.15), (T_STRAW, 1.15), (T_STRAW + 0.1, 0.8), (T_MACRO, 0.8), (T_MACRO + 0.1, 1.2), (T_SALAD, 1.15), (DUR, 1.15)])

# ================= SFX =================
sfx, hits = bus(), bus()   # hits = the salad pour, which pushes the music down
def bubble(f, d):   # rising blip: the pitch climbs as the bubble shrinks
    _, st = seg(d); return sweep(f * (1 + 0.9 * (st / d) ** 1.6)) * np.exp(-st * 3.2 / d) * edges(st, d, 0.005, d * 0.3)
def plop(f, d=0.16, body=0.5):   # something round dropping in: a dip, then the bubble closing over it, on a soft thud
    n, st = seg(d + 0.1); k = st / d; return (sweep(f * np.where(k < 0.25, 1.25 - k * 2, 0.75 + 0.95 * np.clip(k - 0.25, 0, 0.75) ** 1.3)) * np.exp(-st * 2.6 / d) + body * sweep(70 + 90 * np.exp(-st * 40)) * np.exp(-st * 20) + 0.12 * air(n, 400, 1600) * np.exp(-st * 45)) * edges(st, d + 0.1, 0.004, 0.06)
def squish(d, f=1.0, grain=26):   # wet flesh: a band of noise fluttering over a small gulp
    n, st = seg(d); k = st / d; w = 0.55 + 0.45 * np.sin(TAU * grain * st + 3 * np.sin(TAU * 7 * st)); return (0.55 * air(n, 380 * f, 1100 * f) * w + 0.35 * air(n, 1000 * f, 2400 * f) * w ** 2 * np.exp(-k * 3) + 0.5 * sweep(f * (300 - 130 * k)) * w) * np.sin(np.pi * k ** 0.6) ** 2
def slicing(t, g, f=1.0):   # blade through the skin, then the juicy part
    d = 0.16; n, st = seg(d); k = st / d; blade = sum(air(n, lo, hi) * np.clip(1 - np.abs(k * 2.2 - i), 0, 1) for i, (lo, hi) in enumerate(((900, 1800), (1600, 3000), (2600, 4200)))) * np.sin(np.pi * k) ** 1.5
    place(sfx, blade, t - 0.03, 0.30 * g, -0.25); place(sfx, knock(330 * f, 45), t + 0.10, 0.30 * g, 0.1); place(sfx, squish(0.42, f), t + 0.08, 0.55 * g, 0.1)
    for j in range(5): place(sfx, bubble(rng.uniform(420, 900) * f, rng.uniform(0.04, 0.08)), t + 0.2 + 0.07 * j + 0.03 * rng.random(), 0.26 * g, rng.uniform(-0.6, 0.6))

# yes and no
for k, m in enumerate((77, 84)): place(sfx, bell(m, 1.3, 1.1), CU['yes'][0] + 0.11 * k, 0.30, -0.3 + 0.4 * k)
def wah(m0, m1, d):   # low cartoon voice without words: pitch slides, the mouth opens and shuts
    _, st = seg(d); k = st / d; f = mtof(m0 + (m1 - m0) * k ** 1.5); ph = TAU * np.cumsum(f) / SR; mouth = 330 + 520 * np.sin(np.pi * k ** 0.7)
    return sum(np.sin(h * ph) / h ** 0.6 * np.exp(-((h * f - mouth) / 260) ** 2) for h in range(1, 14)) * edges(st, d, 0.02, 0.07) + 0.4 * np.sin(ph) * edges(st, d, 0.02, 0.07)
a, z = CU['no']; place(sfx, wah(51, 50, 0.16), a, 0.50); place(sfx, wah(46, 41, max(0.3, z - a + 0.12)), a + 0.2, 0.58)

LAND = 0.26   # a fruit falls this long after its cue before it touches down (fruit.js)
slicing(CU['slice'][0], 1.0); place(sfx, squish(0.5, 0.8, 17), CU['slice'][0] + 0.55 * (CU['slice'][1] - CU['slice'][0]), 0.22, 0.2)
a, z = CU['grapes']
for j in range(5): place(sfx, plop(rng.uniform(560, 760), 0.09, 0.15), a + LAND + 0.065 * j + 0.02 * rng.random(), 0.50, -0.6 + 0.3 * j)
place(sfx, plop(400, 0.15, 0.5), CU['tomato'][0] + LAND, 0.55, -0.2); place(sfx, plop(520, 0.08, 0), CU['tomato'][0] + LAND + 0.3, 0.2, -0.1)
place(sfx, plop(215, 0.26, 1.3), CU['melon'][0] + LAND, 0.75, 0.15); place(sfx, knock(150, 22), CU['melon'][0] + LAND, 0.4, 0.15); place(sfx, bubble(380, 0.1), CU['melon'][0] + LAND + 0.3, 0.24, 0.3)
slicing(CU['cut'][0], 0.75, 1.25); place(sfx, squish(0.6, 1.0, 14), CU['cut'][0] + 0.5, 0.2, -0.2)

# seed count: ticks follow the eased cue, a small bell when it lands
def tick(f):
    _, st = seg(0.03); return np.sin(TAU * f * st) * np.exp(-st * 170) * edges(st, 0.03, 0.0015, 0.01)
a, z = CU['count']; last = 0
for j in range(1, 33):
    t = when(j / 32, a, z)
    if t - last > 0.028: place(sfx, tick(1250 * (1.12 if j % 2 else 1) + 16 * j), t, 0.40, 0.3 * (-1) ** j); last = t
place(sfx, bell(82, 1.1, 1.2), z, 0.16)
t = CU['nut'][0]; place(sfx, knock(620, 30), t, 0.55, 0.1); place(sfx, bubble(480, 0.07), t + 0.015, 0.35, 0.1)

# pour: fruit tumbles into the bowl, big pieces first, with a few splashes
a, z = CU['pour']; d = 0.5
for j in range(24):
    u = (j + rng.random()) / 24; t = a + 0.05 + (z - a) * u ** 0.9; s = rng.random(); p = rng.uniform(-0.75, 0.75)
    place(hits, plop(230 + 420 * s, 0.2 - 0.1 * s, 0.9 - 0.7 * s), t, (0.42 - 0.18 * s) * (1 - 0.35 * u), p)
    if j % 3 == 0: place(hits, knock(rng.uniform(190, 330), 32), t + 0.02, 0.22, p)
for t, g in ((a + 0.12, 1.0), (a + 0.5, 0.75), (a + 0.95, 0.6), (z - 0.1, 0.45)):
    n, st = seg(d); s = (air(n, 500, 1500) * 0.6 + 0.35 * air(n, 1400, 3200) * np.exp(-st * 6)) * np.minimum(st / 0.03, 1) * np.exp(-st * 9) * edges(st, d, 0.01, 0.15); place(hits, s, t, 0.20 * g, rng.uniform(-0.5, 0.5))
    for j in range(6): place(hits, bubble(rng.uniform(500, 1200), rng.uniform(0.035, 0.07)), t + 0.05 + 0.3 * rng.random(), 0.13 * g, rng.uniform(-0.9, 0.9))

def pop(k):
    _, st = seg(0.1); return sweep(420 + 40 * (k % 5) + 480 * np.exp(-st * 70)) * np.exp(-st * 45) * edges(st, 0.1, 0.003, 0.03)
for k, t in enumerate(w[1] for h in TL['headlines'] for l in h['lines'] for w in l if w[1] >= 0): place(sfx, pop(k), t, 0.45)

def whoosh(dur):
    n, st = seg(dur); k = st / dur; x = noise(n); out = np.zeros(n)
    for i, (lo, hi) in enumerate([(180, 450), (450, 1000), (1000, 2200), (2200, 4500)]): out += (1 - 0.13 * i) * bp(x, lo, hi) * np.clip(1 - np.abs(np.sin(np.pi * k) * 2.6 - i), 0, 1)
    return out * np.sin(np.pi * k) ** 2
for t in TL['wipes']:   # loudest as the wipe crosses the middle
    w = lp(whoosh(0.7), 3200); p = (np.linspace(-0.7, 0.7, len(w)) + 1) * np.pi / 4; place(sfx, np.stack([w * np.cos(p), w * np.sin(p)]), t - 0.35, 1.5)

for k, m in enumerate([77, 81, 84, 89]): place(sfx, bell(m, 1.3, 0.9), TL['chime'] + k * 0.08, 0.27, -0.45 + 0.3 * k)
sfx, hits = reverb(sfx, 0.9, 0.14), reverb(hits, 0.9, 0.14)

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
