"""Neutron star: synthesize music + SFX from timeline.json and mix them under the VO lines.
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
DUR = TL["duration"]; N = int(round(SR * DUR / 48)) * 48   # whole milliseconds, for the control track
rng = np.random.default_rng(716)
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
def pluck(m, dur=0.5, br=1.0):   # glassy synth pluck
    n, st = seg(dur); f = mtof(m); s = np.zeros(n)
    for h in range(1, 9):
        if h * f < 7000: s += np.sin(TAU * h * f * st + 0.3 * h) / h ** (1.5 / br) * np.exp(-st * (5 + 3.2 * h))
    return s * edges(st, dur, 0.003, 0.08)
def bass(m, dur=0.4):
    n, st = seg(dur); f = mtof(m); ph = TAU * f * st
    return np.tanh(1.5 * (np.sin(ph) + 0.55 * np.sin(2 * ph) * np.exp(-st * 6) + 0.32 * np.sin(3 * ph) * np.exp(-st * 9) + 0.18 * np.sin(5 * ph) * np.exp(-st * 14))) * edges(st, dur, 0.006, 0.09) * np.exp(-st * 2.2)
def kick():
    n, st = seg(0.28); return sweep(48 + 110 * np.exp(-st * 42)) * np.exp(-st * 13) * edges(st, 0.28, 0.002, 0.06)
def hat(d=0.05):
    n, st = seg(d); return hp(noise(n), 6500) * np.exp(-st * 70) * edges(st, d, 0.002, 0.02)
def clap():
    n, st = seg(0.18); return bp(noise(n), 900, 3200) * (np.exp(-st * 28) + 0.6 * np.exp(-((st - 0.018) / 0.006) ** 2)) * edges(st, 0.18, 0.002, 0.05)
def knock(f, dec=38):
    n, st = seg(0.14); return (np.sin(TAU * f * st) + 0.45 * np.sin(TAU * 2.63 * f * st) * np.exp(-st * 30) + 0.5 * bp(noise(n), f, f * 2.4) * np.exp(-st * 50)) * np.exp(-st * dec) * edges(st, 0.14, 0.002, 0.03)
def pad(notes, dur, att=0.6, rel=0.8, harm=6, tilt=1.6):
    n, st = seg(dur); s = np.zeros(n)
    for m in notes:
        for det in (-0.004, 0.004):
            for h in range(1, harm + 1): s += np.sin(TAU * mtof(m) * (1 + det) * h * st + rng.random() * TAU) / h ** tilt
    return s / len(notes) * edges(st, dur, att, rel)
def wide(buf, notes, dur, t, gain, **kw):
    for p in (-0.7, 0.7): place(buf, pad(notes, dur, **kw), t, gain * 0.7, p)
def bell(m, dur=1.6, dec=1.0):
    n, st = seg(dur); s = np.zeros(n)
    for ratio, amp, d in [(1, 1, 3.0), (2.0, 0.35, 4), (2.76, 0.22, 6), (5.4, 0.07, 10)]: s += amp * np.sin(TAU * mtof(m) * ratio * st) * np.exp(-st * d * dec)
    return s * edges(st, dur, 0.004, 0.15)
def boom(f0=44, d=1.6, dec=3.0, grit=0.5):   # deep impact with an audible knock on top
    n, st = seg(d); return (np.tanh(1.8 * sweep(f0 + 120 * np.exp(-st * 22))) * np.exp(-st * dec) + grit * air(n, 90, 700) * np.exp(-st * dec * 1.6) + 0.5 * grit * air(n, 700, 3500) * np.exp(-st * 11)) * edges(st, d, 0.003, 0.4)

# ================= MUSIC: 116 bpm space groove in A minor, brightening to C major at the end =================
wet, dry = bus(), bus()
SC, CU = TL['scenes'], TL['cues']; q = 60 / 116
Am, F, C, G, Dm, E = [33, 57, 60, 64], [29, 57, 60, 65], [36, 55, 60, 64], [31, 55, 59, 62], [38, 57, 62, 65], [40, 56, 59, 64]
BARS = [Am, F, C, G, Am, F, Dm, E, Am, F, C, G]   # one chord every two beats * 2
NB = int(DUR / q); BOOM = CU['boom'][0]; T_END = 23.0
def full(t): return not (5.45 < t < BOOM + 0.35 or t > T_END)   # the band drops out before the explosion
for k in range(NB + 1):
    t = k * q
    if t > DUR - 0.2: break
    ch = BARS[(k // 4) % len(BARS)]
    if full(t):
        place(dry, kick(), t, 0.60)
        if k % 2 and t > 3.0: place(dry, clap(), t, 0.13, 0.1)
        for o, g in ((0, 0.30), (0.5, 0.42), (0.75, 0.22)): place(dry, bass(ch[0] + (12 if o == 0.75 else 0), 0.3), t + o * q, g)
        for o in (0.5, 0.25, 0.75): place(dry, hat(), t + o * q, 0.10 if o == 0.5 else 0.04, 0.4 if o != 0.5 else -0.2)
    if t < T_END and not 5.7 < t < BOOM + 0.3:
        arp = [ch[1] + 12, ch[3] + 12, ch[2] + 12, ch[3] + 24]
        for j in range(4): place(wet, pluck(arp[(j + k) % 4], 0.5, 1.25 if t > SC['pulsar'][0] else 1.0), t + j * q / 4, 0.16 if j % 2 == 0 else 0.11, 0.6 * np.sin(k * 1.3 + j * 1.9))
for b in range(0, NB, 4):
    t = b * q
    if t < T_END - 0.3: wide(wet, BARS[(b // 4) % len(BARS)][1:], min(4 * q + 0.4, T_END + 0.2 - t), t, 0.24, att=0.08 if b == 0 else 0.35, rel=0.5, harm=7)
def lead(t, m, d, g=0.2):
    _, st = seg(d); f = mtof(m) * (1 + 0.005 * np.sin(TAU * 5.4 * st) * np.clip(st / 0.3, 0, 1)); ph = TAU * np.cumsum(f) / SR
    place(wet, sum(np.sin(h * ph) / h ** 1.7 for h in range(1, 7)) * edges(st, d, 0.03, 0.12), t, g, -0.1)
for b0, notes in ((int(np.ceil(SC['pulsar'][0] / q)), [(0, 69, 1), (1, 72, 1), (2, 76, 1.5), (3.5, 74, .5), (4, 72, 1), (5, 69, 1), (6, 67, 2), (8, 69, 1), (9, 72, 1), (10, 76, 1)]), (int(np.ceil(7.2 / q)), [(0, 64, 1.5), (2, 69, 1.5), (4, 65, 1.5), (6, 64, 1)])):
    for b, m, d in notes: lead((b0 + b) * q, m, d * q * 0.95)
# final chord, held to the end
wide(wet, [48, 55, 60, 64, 67], DUR - T_END + 0.1, T_END, 0.36, att=0.03, rel=0.9, harm=7); place(dry, bass(36, 1.2), T_END, 0.5); place(dry, kick(), T_END, 0.6)
for j, m in enumerate((72, 76, 79, 84, 88, 91)): place(wet, pluck(m, 0.8, 1.3), T_END + 0.5 + j * q / 4, 0.17, -0.5 + 0.2 * j)
music = hp(reverb(wet, 1.7, 0.30) + dry, 36) * 1.15

# ================= SFX =================
sfx, hits = bus(), bus()
def whoosh(dur, lo=1.0):
    n, st = seg(dur); k = st / dur; x = noise(n); out = np.zeros(n)
    for i, (a, b) in enumerate([(180, 450), (450, 1000), (1000, 2200), (2200, 4500)]): out += (1 - 0.13 * i) * bp(x, a * lo, b * lo) * np.clip(1 - np.abs(np.sin(np.pi * k) * 2.6 - i), 0, 1)
    return out * np.sin(np.pi * k) ** 2
def tick(f):
    _, st = seg(0.03); return np.sin(TAU * f * st) * np.exp(-st * 170) * edges(st, 0.03, 0.0015, 0.01)
# balance: a bright metal ring on the first frame, small creaks and chain clinks while it swings, a ding when level
for f, g in ((523, 1), (1290, 0.5), (2110, 0.25)): _, st = seg(1.5); place(sfx, np.sin(TAU * f * st) * np.exp(-st * 4) * edges(st, 1.5, 0.002, 0.3), 0.0, 0.34 * g, -0.3)
place(hits, boom(60, 0.7, 7, 0.4), 0.0, 0.5, -0.4)
for t in np.arange(0.35, 2.3, 0.17): place(sfx, bell(96 + rng.integers(0, 7), 0.18, 5), t + rng.uniform(0, 0.06), 0.06 * rng.uniform(0.5, 1), rng.uniform(-0.7, 0.7))
for t in (0.55, 1.5): n, st = seg(0.35); place(sfx, sweep(310 + 90 * np.sin(np.pi * st / 0.35)) * (0.5 + 0.5 * np.sign(np.sin(TAU * 34 * st))) * np.sin(np.pi * st / 0.35) ** 2, t, 0.07, 0.2)
place(sfx, bell(81, 1.2, 1.2), 2.3, 0.22, 0.1)
# inside the cube: bubbling hum
a, z = SC['inside']; d = z - a + 0.3; n, st = seg(d); place(sfx, (0.5 * np.sin(TAU * 110 * st) + 0.35 * np.sin(TAU * 165.6 * st) + 0.3 * air(n, 300, 900)) * (0.7 + 0.3 * np.sin(TAU * 6 * st)) * edges(st, d, 0.3, 0.3), a, 0.20)
t = a + 0.2
while t < z: place(sfx, knock(rng.uniform(500, 1300), 60), t, 0.10, rng.uniform(-0.8, 0.8)); t += rng.uniform(0.05, 0.12)
# the star swells: a rising rumble and tone, then a breath of silence, then the blast
a = CU['swell'][0]; d = BOOM - a - 0.04; n, st = seg(d); k = st / d; place(sfx, (0.8 * sweep(70 * 2 ** (2.6 * k ** 2)) + 0.35 * sweep(140.7 * 2 ** (2.6 * k ** 2)) + 0.5 * air(n, 200, 1400) * k ** 2) * k ** 1.6 * edges(st, d, 0.1, 0.03), a, 0.62)
place(hits, boom(38, 2.4, 1.9, 0.9), BOOM, 1.15); n, st = seg(1.3)
for p in (-0.7, 0.7): place(hits, air(n, 260, 5200) * np.exp(-st * 3.6) * edges(st, 1.3, 0.004, 0.4), BOOM, 0.34, p)
for j in range(14): place(sfx, bell(84 + (0, 3, 7, 10, 12)[j % 5], 0.7, 2), BOOM + 0.25 + 0.045 * j, 0.07, rng.uniform(-0.9, 0.9))
# the Sun: warm roar; the squeeze: pitch shoots up while everything tightens, then a hard thump
a, z = 7.0, CU['press'][0]; d = z - a + 0.2; n, st = seg(d); place(sfx, (air(n, 90, 420) + 0.4 * air(n, 420, 1100)) * (0.75 + 0.25 * np.sin(TAU * 1.3 * st)) * edges(st, d, 0.4, 0.2), a, 0.24)
a, z = CU['press']; d = z - a; n, st = seg(d); k = st / d; place(sfx, (0.6 * sweep(120 * 2 ** (3 * k ** 1.5)) + 0.3 * sweep(181 * 2 ** (3 * k ** 1.5)) + 0.5 * air(n, 500, 3000) * k) * np.sin(np.pi * np.clip(k * 0.9 + 0.1, 0, 1)) ** 0.7 * edges(st, d, 0.06, 0.05), a, 0.42)
place(hits, boom(50, 1.0, 5, 0.6), z - 0.04, 0.95); place(sfx, bell(88, 1.4, 1), z, 0.2)
for p, o in ((-0.6, 0), (0.6, 0.06)): n, st = seg(0.45); place(sfx, sweep(1500 * 2 ** (-1.2 * st / 0.45)) * np.sin(np.pi * st / 0.45) ** 2, CU['width'][0] + o, 0.12, p)
# scale: whistle down, clang, spring; ratchet as the needle runs; pinned with a ding and stone cracking
a, z = CU['land']; n, st = seg(0.42); place(sfx, sweep(1500 * 2 ** (-1.4 * st / 0.42)) * edges(st, 0.42, 0.12, 0.03), z - 0.44, 0.16)
place(hits, boom(58, 0.9, 6, 0.8), z, 0.95); 
for f, g in ((410, 1), (1013, 0.6), (1740, 0.35)): _, st = seg(0.9); place(hits, np.sin(TAU * f * st * (1 + 0.004 * np.sin(TAU * 17 * st))) * np.exp(-st * 7) * edges(st, 0.9, 0.002, 0.2), z, 0.24 * g, 0.15)
a, z = CU['count']; j = 0; t = a
while t < z: k = (t - a) / (z - a); place(sfx, tick(800 + 1300 * k), t, 0.42, 0.3 * (-1) ** j); t += 0.075 - 0.04 * k; j += 1
place(sfx, bell(84, 1.5, 1), z, 0.30); place(sfx, bell(91, 1.5, 1), z + 0.07, 0.22); place(hits, boom(46, 1.1, 5, 0.7), z, 0.8)
for j in range(16): place(hits, knock(rng.uniform(170, 700), 45), z + 0.03 + 0.7 * (j / 16) ** 1.3 + rng.uniform(0, 0.02), 0.34 * (1 - j / 22), rng.uniform(-0.7, 0.7))
# pulsar: ignition, then a low sweep each time a beam comes round (same angle as the picture)
a = CU['beams'][0]; n, st = seg(0.9); place(hits, (0.7 * sweep(90 + 500 * (1 - np.exp(-st * 6))) + 0.35 * air(n, 400, 3000)) * np.exp(-st * 4.5) * edges(st, 0.9, 0.03, 0.3), a, 0.6); place(hits, boom(48, 0.9, 6, 0.4), a, 0.6)
s0, s1 = CU['spin']; W0, W1 = 0.32, 0.72; kk = np.clip((tt - s0) / (s1 - s0), 0, 1); turns = W0 * (tt - 15) + (W1 - W0) * (kk ** 3 - kk ** 4 / 2) * (s1 - s0) + (W1 - W0) * np.clip(tt - s1, 0, None)
sw = (0.5 + 0.5 * np.cos(2 * TAU * turns)) ** 3; g = env(15.3, 15.9, 20.2, 20.5); nz = lp(air(N, 160, 900), 1200)
for c, s in ((0, 1), (1, -1)): sfx[c] += (0.26 * nz * sw + 0.16 * np.sin(TAU * 82.4 * tt) * sw + 0.05 * np.sin(TAU * 659 * tt) * sw ** 3) * g * (1 + 0.45 * s * np.sin(TAU * turns))
j = 1; last = 0
for j in range(1, 37):   # counter: same ease-out as the number on screen
    t = s0 + (s1 - s0) * (1 - (1 - j / 36) ** (1 / 3))
    if t - last > 0.032: place(sfx, tick(1150 * (1.12 if j % 2 else 1) + 18 * j), t, 0.32, 0.25 * (-1) ** j); last = t
for m, o in ((81, 0), (88, 0.08), (93, 0.16)): place(sfx, bell(m, 1.4, 1), s1 + o, 0.20)
# blender: a motor that spins up, chatters and winds down as the star takes over
a, z = CU['blend']; a -= 0.0; d = z - a + 0.8; n, st = seg(d); r = np.interp(st, [0, 0.45, z - a, d], [0.25, 1, 1, 0.2]); r = smooth0 = np.convolve(np.pad(r, 2400, 'edge'), np.ones(4801) / 4801, 'valid'); ph = np.cumsum(118 * r) / SR
mot = sum(np.sin(TAU * h * ph + h) / h ** 0.8 for h in range(1, 12)) * 0.45 + 0.45 * air(n, 700, 3200) * (0.6 + 0.4 * np.sin(TAU * 2 * ph)); place(sfx, mot * (0.8 + 0.2 * np.sin(TAU * 11 * st)) * r * edges(st, d, 0.1, 0.35), a, 0.22, 0.45)
place(sfx, knock(900, 70), a + 0.05, 0.4, 0.4)
for t in np.arange(20.9, 22.2, 0.11): place(sfx, knock(rng.uniform(500, 900), 60), t + rng.uniform(0, 0.03), 0.10, 0.5)
_, st = seg(0.16); place(sfx, sweep(300 * (0.6 + 1.1 * (1 - np.exp(-st * 40)))) * np.exp(-st * 16) * edges(st, 0.16, 0.003, 0.05), 21.76, 0.5, 0.45); place(sfx, knock(330, 30), 22.43, 0.34, 0.5)
n, st = seg(0.9); place(sfx, whoosh(0.9), 22.35, 0.8)

def pop(k):
    _, st = seg(0.1); return sweep(460 + 40 * (k % 5) + 520 * np.exp(-st * 70)) * np.exp(-st * 45) * edges(st, 0.1, 0.003, 0.03)
for k, t in enumerate(w[1] for h in TL['headlines'] for l in h['lines'] for w in l if w[1] >= 0): place(sfx, pop(k), t, 0.36)
for t in TL['wipes']:
    w = lp(whoosh(0.66), 4200); p = (np.linspace(-0.7, 0.7, len(w)) + 1) * np.pi / 4; place(sfx, np.stack([w * np.cos(p), w * np.sin(p)]), t - 0.34, 1.25)
for k, m in enumerate([79, 84, 88, 91, 96]): place(sfx, bell(m, 1.5, 0.8), TL['chime'] + k * 0.075, 0.22, -0.45 + 0.22 * k)
for j in range(16): place(sfx, bell(rng.choice([96, 100, 103, 108]), 0.6, 2.4), TL['chime'] + 0.35 + 0.075 * j, 0.05, rng.uniform(-0.9, 0.9))
sfx, hits = reverb(sfx, 1.2, 0.18), reverb(hits, 1.6, 0.20)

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
# safety ceiling: in every 250 ms window of active speech both bed channels stay 11.5 dB under the voice. Active = voice within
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
need = np.where((vr > ref * 10 ** (-14 / 20)) | (word & (vr > ref * 10 ** (-24 / 20))), vr * 10 ** (-11.5 / 20), 1e3)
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
