"""A cloud weighs as much as 100 elephants: synthesize music + SFX from timeline.json and mix them under the VO lines.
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
DUR = TL['duration']; OUT = round(DUR * TL['fps']) * SR // TL['fps']; N = -(-OUT // 48) * 48   # exact frame count; worked in whole milliseconds
rng = np.random.default_rng(500)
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

# ================= MUSIC: light, bouncy D major at 116 bpm: plucks, soft keys and pads; it thins out inside the cloud and lands on D =================
wet, dry = bus(), bus()
SC, CU = TL['scenes'], TL['cues']; q = 60 / 116.0; T0 = 0.0
at = lambda k: T0 + k * q
D_, Bm, G_, A7, Em, Fm = [38, 57, 62, 66], [35, 54, 62, 66], [43, 55, 59, 62], [33, 57, 61, 67], [40, 55, 59, 64], [42, 57, 61, 66]
SEQ = [D_, D_, G_, D_, Bm, G_, Em, A7, D_, G_, A7, A7, Bm, G_, Em, A7, D_, G_, D_, A7, G_, Bm, D_, A7, D_]   # a new chord every two beats
def kick():
    _, st = seg(0.24); return sweep(58 + 110 * np.exp(-st * 42)) * np.exp(-st * 15) * edges(st, 0.24, 0.003, 0.06)
def clap():
    n, st = seg(0.14); return bp(noise(n), 1100, 3200) * np.exp(-st * 45) * edges(st, 0.14, 0.003, 0.04)
def keys(m, dur):   # soft electric piano
    _, st = seg(dur); f = mtof(m); return (np.sin(TAU * f * st + 1.3 * np.exp(-st * 6) * np.sin(TAU * f * st)) + 0.18 * np.sin(TAU * 4 * f * st) * np.exp(-st * 14)) * np.exp(-st * 2.6) * edges(st, dur, 0.005, 0.08)
KEND = 46
for k in range(KEND):
    t = at(k); ch = SEQ[k // 2]; calm = 12.4 <= t < 15.4; end = t > 22.6
    if k % 2 == 0: place(dry, bass(ch[0] + (12 if ch[0] < 36 else 0), 0.7), t, 0.42)
    elif not calm: place(dry, bass(ch[0] + (19 if ch[0] < 36 else 7), 0.4), t, 0.30)
    if not calm: place(dry, kick(), t, 0.42 if k % 2 == 0 else 0.18)
    if k % 2 and not calm: place(wet, clap(), t, 0.16, 0.15)
    for o in (0, 0.5): place(dry, shaker(0.05), at(k + o), (0.045 if o else 0.022) * (0.5 if calm else 1), -0.4)
    for j, m in enumerate(ch[1:]): place(wet, keys(m + (12 if end or calm else 0), 0.4), at(k + 0.5), 0.12, -0.5 + 0.5 * j)
    for j, o in enumerate((0, 0.5) if calm else (0, 0.25, 0.5, 0.75)): place(wet, pizz(ch[1 + (k + j) % 3] + 12, 0.28), at(k + o), 0.11, 0.5 - 0.33 * j)
for i in range(0, len(SEQ) - 1): wide(wet, [m + (0 if j else 12) for j, m in enumerate(SEQ[i])], 2 * q + 0.35, at(2 * i), 0.13, att=0.2, rel=0.35, harm=5)
for b, m, d in ((8, 78, .5), (9.5, 81, .4), (10, 83, .6), (12, 81, .8), (13.5, 78, .4), (14, 76, .8), (33, 74, .4), (34, 78, .5), (35, 81, .7), (44, 86, 1)): place(wet, bell(m, 1.0, 1.4), at(b), 0.09, 0.3)
for k, m in enumerate((50, 62, 66, 69, 74, 78)): place(wet, keys(m, 1.1), at(KEND) + 0.02 * k, 0.16, -0.5 + 0.2 * k)
place(dry, bass(38, 0.9), at(KEND), 0.46)
music = hp(reverb(wet, 1.4, 0.25) + dry, 38) * 1.35

# ================= SFX =================
sfx, hits = bus(), bus()   # hits push the music down a little
def flick(f=1.0, d=0.035):   # one card edge snapping past a thumb
    n, st = seg(d + 0.02); return (bp(noise(n), 900 * f, 4200 * f) * np.exp(-st * 150) + 0.35 * np.sin(TAU * 420 * f * st) * np.exp(-st * 110)) * edges(st, d + 0.02, 0.001, 0.015)
def flutter(a, z, n, g, p0=-0.5, p1=0.5, up=0.0, shape=1.0):   # many cards in a row
    for i in range(n): k = (i + 0.5) / n; place(sfx, flick(0.85 + up * k + 0.12 * rng.random()), a + (z - a) * k ** shape, g * (0.7 + 0.5 * np.sin(np.pi * k)), p0 + (p1 - p0) * k)
def thump(f=70, d=0.35):
    n, st = seg(d); return (sweep(f * (1 + 1.2 * np.exp(-st * 35))) * np.exp(-st * 11) + 0.3 * air(n, 150, 700) * np.exp(-st * 30)) * edges(st, d, 0.003, 0.08)
def rush(d, lo=250, hi=2400, peak=0.7):
    n, st = seg(d); k = st / d; e = np.where(k < peak, (k / peak) ** 2, ((1 - k) / (1 - peak)) ** 1.3); return (air(n, lo, hi * 0.5) + 0.5 * air(n, hi * 0.5, hi) * k) * e
def creak(d, f0, f1):   # wooden plank
    n, st = seg(d); f = np.interp(st / d, [0, 1], [f0, f1]) * (1 + 0.03 * np.sin(TAU * 11 * st)); return (np.sin(TAU * np.cumsum(f) / SR) ** 5 + 0.3 * bp(noise(n), 400, 1500)) * (0.5 + 0.5 * np.sin(TAU * 23 * st)) * edges(st, d, 0.05, 0.15)
def toot(f, d=0.42):   # cute little trunk toot
    _, st = seg(d); fr = f * (0.8 + 0.35 * np.sin(np.pi * np.clip(st / d * 1.15, 0, 1))) * (1 + 0.02 * np.sin(TAU * 24 * st)); ph = TAU * np.cumsum(fr) / SR; return sum(np.sin(h * ph) / h ** 1.1 for h in range(1, 9)) * edges(st, d, 0.03, 0.1) * 0.35
def drip(f, d=0.12):   # water plink with a rising tail
    _, st = seg(d); return sweep(f * (1 + 0.55 * (st / d) ** 1.5)) * np.exp(-st * 32) * edges(st, d, 0.002, 0.03)
def shimmer(a, z, n, g, lo=78, up=12, shape=1.0):
    for i in range(n): k = (i + rng.random()) / n; place(sfx, bell(lo + int(rng.choice([0, 2, 4, 7, 9])) + int(up * k), 0.4, 3), a + (z - a) * k ** shape, g * (0.6 + 0.6 * rng.random()), rng.uniform(-0.9, 0.9))
def drips(a, z, n, g, f0=700, f1=1500, shape=1.0):
    for i in range(n): k = (i + rng.random()) / n; place(sfx, drip((f0 + (f1 - f0) * k) * rng.uniform(0.75, 1.3)), a + (z - a) * k ** shape, g * rng.uniform(0.5, 1), rng.uniform(-0.8, 0.8))
# seesaw tips level, elephants hop and toot
place(sfx, rush(0.5, 250, 1800, 0.2), 0.0, 0.16); place(sfx, creak(0.95, 150, 230), 0.15, 0.22); place(hits, thump(74, 0.45), 1.12, 0.85); place(sfx, creak(0.5, 220, 170), 1.35, 0.10)
for t, f, p in ((1.25, 420, 0.5), (2.45, 470, 0.3), (2.62, 560, 0.6), (2.95, 390, -0.1), (3.12, 500, 0.4)): place(sfx, toot(f), t, 0.20, p)
for i in range(16): place(sfx, knock(150 + 60 * rng.random(), 30), 2.35 + i * 0.066, 0.20, rng.uniform(-0.2, 0.8))
place(sfx, rush(0.75, 200, 2200, 0.75), 2.85, 0.24)
# rulers draw across and up
for c, z, m in (('wide', 5.4, 81), ('tall', 6.8, 86)): a = CU[c][0]; n, st = seg(z - a); place(sfx, sweep(np.interp(st, [0, z - a], [320, 760] if c == 'wide' else [420, 1080])) * edges(st, z - a, 0.05, 0.08), a, 0.10, 0.2); place(sfx, bell(m, 1.1, 1.3), z - 0.02, 0.18)
# the cloud turns to glass and its water gathers
shimmer(7.45, 8.0, 14, 0.07, 81, 7); drips(8.0, 9.4, 46, 0.24, 1500, 600); place(sfx, rush(1.3, 200, 1500, 0.9), 8.05, 0.20)
for i in range(1, 40): t = CU['count'][0] + (CU['count'][1] - CU['count'][0]) * (1 - (1 - i / 40) ** (1 / 3)); _, st = seg(0.05); place(sfx, np.sin(TAU * mtof(72 + (0, 2, 4, 7, 9)[i % 5] + 12 * (i // 20)) * st) * np.exp(-st * 90) * edges(st, 0.05, 0.002, 0.015), t, 0.12, 0.5 * np.sin(i))
place(hits, thump(60, 0.55), 9.40, 0.9); place(sfx, bell(74, 1.4, 1.1), 9.74, 0.18)
place(hits, thump(110, 0.3), 10.42, 0.7); drips(10.42, 10.9, 24, 0.22, 700, 1700); place(sfx, rush(0.55, 300, 2600, 0.25), 10.42, 0.24)
# it drops, and stops with a jolt
_, st = seg(0.3); place(sfx, sweep(900 - 1900 * st) * edges(st, 0.3, 0.03, 0.04), 11.10, 0.20); place(hits, thump(52, 0.6), 11.39, 1.2); _, st = seg(0.5); place(sfx, sweep(150 * (1 + 0.35 * np.sin(TAU * 9 * st) * np.exp(-st * 6))) * np.exp(-st * 6) * edges(st, 0.5, 0.01, 0.1), 11.42, 0.30)
place(sfx, rush(0.75, 200, 2400, 0.8), 11.85, 0.28)
# droplets, the hair
shimmer(12.5, 13.6, 30, 0.055, 83, 5); drips(12.5, 13.6, 18, 0.16, 900, 1600); place(sfx, rush(0.6, 150, 1100, 0.7), 13.55, 0.26); place(hits, thump(66, 0.4), 14.12, 0.55); place(sfx, bell(90, 0.9, 1.6), 13.95, 0.12); shimmer(14.3, 15.1, 10, 0.05, 78, 7)
def bloop(t, up=1):   # a scene opens inside a water lens
    _, st = seg(0.5); place(sfx, sweep(240 + (700 if up else 500) * (st / 0.5) ** 2) * edges(st, 0.5, 0.03, 0.12), t - 0.24, 0.24); drips(t - 0.1, t + 0.35, 8, 0.2, 800, 1500)
bloop(15.5); bloop(19.2)
drips(15.8, 16.8, 9, 0.17, 1500, 850)
n, st = seg(2.6); place(sfx, np.stack([air(n, 250, 1300), air(n, 250, 1300)]) * (0.6 + 0.4 * np.sin(TAU * 0.9 * st)) * edges(st, 2.6, 0.7, 0.7), 16.6, 0.10); shimmer(16.9, 18.3, 22, 0.06, 74, 14)
# a million droplets merge, fall, splash
drips(19.25, 20.9, 110, 0.22, 600, 1700, 0.8); n, st = seg(1.75); place(sfx, sweep(110 + 260 * (st / 1.75) ** 2) * (st / 1.75) * edges(st, 1.75, 0.1, 0.06), 19.2, 0.22); place(hits, thump(80, 0.45), 20.94, 0.7); place(sfx, bell(86, 1.2, 1.3), 20.95, 0.14)
_, st = seg(0.9); place(sfx, sweep(1250 * np.exp(-st * 1.6)) * edges(st, 0.9, 0.08, 0.03), 21.03, 0.12); place(sfx, rush(0.92, 250, 2600, 0.94), 21.02, 0.30)
place(hits, thump(68, 0.6), 21.95, 1.2); n, st = seg(0.75); place(hits, np.stack([air(n, 350, 3200), air(n, 350, 3200)]) * np.exp(-st * 6.5) * edges(st, 0.75, 0.004, 0.25), 21.95, 0.36); drips(22.05, 22.7, 26, 0.26, 700, 1700); shimmer(22.0, 22.6, 14, 0.08, 78, 12)
for t, f, p in ((23.5, 470, 0.5), (23.72, 560, 0.6)): place(sfx, toot(f), t, 0.18, p)
def pop(k):
    _, st = seg(0.1); return sweep(420 + 40 * (k % 5) + 480 * np.exp(-st * 70)) * np.exp(-st * 45) * edges(st, 0.1, 0.003, 0.03)
for k, t in enumerate(w[1] for h in TL['headlines'] for l in h['lines'] for w in l if w[1] >= 0): place(sfx, pop(k), t, 0.34)
def whoosh(dur):
    n, st = seg(dur); k = st / dur; x = noise(n); out = np.zeros(n)
    for i, (lo, hi) in enumerate([(180, 450), (450, 1000), (1000, 2200), (2200, 4500)]): out += (1 - 0.13 * i) * bp(x, lo, hi) * np.clip(1 - np.abs(np.sin(np.pi * k) * 2.6 - i), 0, 1)
    return out * np.sin(np.pi * k) ** 2
for t in TL['wipes']:
    w = lp(whoosh(0.7), 2600); p = (np.linspace(-0.7, 0.7, len(w)) + 1) * np.pi / 4; place(sfx, np.stack([w * np.cos(p), w * np.sin(p)]), t - 0.35, 1.1)
for k, m in enumerate([78, 81, 86, 90]): place(sfx, bell(m, 1.3, 0.9), TL['chime'] + k * 0.08, 0.18, -0.45 + 0.3 * k)
sfx, hits = reverb(sfx, 0.9, 0.14), reverb(hits, 1.0, 0.16)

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
sf.write(sys.argv[2], ((voice + bed) * scale).T[:OUT], SR, subtype='PCM_24')
if len(sys.argv) > 3:
    os.makedirs(sys.argv[3], exist_ok=True)
    for name, x in (('voice', voice), ('bed', bed)): sf.write(os.path.join(sys.argv[3], name + '.wav'), (x * scale).T[:OUT], SR, subtype='PCM_24')
print('wrote', sys.argv[2])
if os.environ.get('MIX_DEBUG'): np.savez(os.environ['MIX_DEBUG'], music=music.astype(np.float32), sfx=sfx.astype(np.float32), hits=hits.astype(np.float32), lg=lg, duck=duck, push=push)   # unducked parts, for level checks
