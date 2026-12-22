"""Synthesize music + SFX from timeline.json and mix with the VO lines.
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
DUR = TL['duration']; N = SR * DUR
rng = np.random.default_rng(450)
tt = np.arange(N) / SR
TAU = 2 * np.pi

def mtof(m): return 440 * 2 ** ((m - 69) / 12)
def bus(): return np.zeros((2, N))
def place(buf, sig, t, gain=1.0, pan=0.0):   # pan -1..1, equal power
    i = int(round(t * SR))
    if i >= N or i + len(sig) <= 0: return
    if i < 0: sig = sig[-i:]; i = 0
    j = min(N, i + len(sig)); a = (pan + 1) * np.pi / 4
    buf[0, i:j] += sig[: j - i] * gain * np.cos(a) * 1.414; buf[1, i:j] += sig[: j - i] * gain * np.sin(a) * 1.414
def lp(x, fc, o=2): return sosfilt(butter(o, fc, 'low', fs=SR, output='sos'), x)
def hp(x, fc, o=2): return sosfilt(butter(o, fc, 'high', fs=SR, output='sos'), x)
def bp(x, lo, hi, o=2): return sosfilt(butter(o, [lo, hi], 'band', fs=SR, output='sos'), x)
def seg(dur): n = int(dur * SR); return n, np.arange(n) / SR
def noise(n): return rng.standard_normal(n)
def edges(st, dur, a, r): return np.sin(np.clip(st / a, 0, 1) * np.pi / 2) ** 2 * np.sin(np.clip((dur - st) / r, 0, 1) * np.pi / 2) ** 2
def curve(pts): return np.interp(tt, [p[0] for p in pts], [p[1] for p in pts])   # piecewise-linear automation
def sweep(f): return np.sin(TAU * np.cumsum(f) / SR)
def reverb(x, secs, wet, bright=5000):   # separate left/right tails, no low mud
    out = x * (1 - wet)
    for c in (0, 1):
        n = int(secs * SR); ir = hp(lp(noise(n) * np.exp(-np.arange(n) / SR * 6.9 / secs), bright), 180); ir /= np.sqrt(np.sum(ir ** 2))
        out[c] += fftconvolve(x[c], ir)[:N] * wet * 0.7
    return out

# ================= instruments =================
def pluck(m, dur=0.6):   # marimba
    _, st = seg(dur); f = mtof(m)
    s = np.sin(TAU * f * st) * np.exp(-st * 7) + 0.3 * np.sin(TAU * 3.98 * f * st) * np.exp(-st * 24) + 0.08 * np.sin(TAU * 9.9 * f * st) * np.exp(-st * 50)
    return s * edges(st, dur, 0.004, 0.05)
def keys(m, dur=1.0):   # soft electric piano
    _, st = seg(dur); f = mtof(m)
    return np.sin(TAU * f * st + 1.1 * np.exp(-st * 5) * np.sin(TAU * f * st) + 0.25 * np.exp(-st * 16) * np.sin(TAU * 7 * f * st)) * np.exp(-st * 2.4) * edges(st, dur, 0.006, 0.12)
def pad(notes, dur, att=0.6, rel=0.8, harm=6, tilt=1.6):
    n, st = seg(dur); s = np.zeros(n)
    for m in notes:
        for det in (-0.003, 0.003):
            for h in range(1, harm + 1): s += np.sin(TAU * mtof(m) * (1 + det) * h * st + rng.random() * TAU) / h ** tilt
    return s / len(notes) * edges(st, dur, att, rel)
def wide(buf, notes, dur, t, gain, **kw):   # two independent pad takes, spread left and right
    for p in (-0.6, 0.6): place(buf, pad(notes, dur, **kw), t, gain * 0.7, p)
def bass(m, dur):   # audible upper partials so small speakers still carry the line
    _, st = seg(dur); f = mtof(m)
    return sum(a * np.sin(TAU * h * f * st) for h, a in ((1, 1), (2, 0.45), (3, 0.22), (4, 0.1))) * np.exp(-st * 1.8) * edges(st, dur, 0.01, 0.07)
def flute(m, dur):   # breathy lead
    n, st = seg(dur); f = mtof(m) * (1 + 0.004 * np.clip(st / 0.6 - 0.4, 0, 1) * np.sin(TAU * 4.8 * st)); ph = TAU * np.cumsum(f) / SR
    return (np.sin(ph) + 0.18 * np.sin(2 * ph) + 0.06 * np.sin(3 * ph) + 0.35 * bp(noise(n), mtof(m) * 0.9, mtof(m) * 1.15)) * edges(st, dur, 0.18, 0.4)
def spicc(m, dur=0.2):   # short string stab
    _, st = seg(dur); f = mtof(m)
    s = sum(np.sin(TAU * f * (1 + d) * h * st + h * 1.7 + d * 900) / h ** 1.25 for h in range(1, 10) for d in (-0.004, 0.004))
    return s * np.exp(-st * 11) * edges(st, dur, 0.008, 0.05) * 0.5
def kick():
    _, st = seg(0.3); return sweep(50 + 95 * np.exp(-st * 38)) * np.exp(-st * 12) * edges(st, 0.3, 0.002, 0.05)
def taiko(big=1.0):
    n, st = seg(0.7); return (sweep(64 + 80 * np.exp(-st * 26)) * np.exp(-st * 6.5 / big) + 0.5 * np.sin(TAU * 172 * st) * np.exp(-st * 15) + 0.5 * bp(noise(n), 200, 900) * np.exp(-st * 26)) * edges(st, 0.7, 0.003, 0.15)
def shaker(d=0.07):
    n, st = seg(d); return bp(noise(n), 3500, 8000) * edges(st, d, 0.02, 0.045)
def bell(m, dur=1.6, dec=1.0):
    n, st = seg(dur); s = np.zeros(n)
    for ratio, amp, d in [(1, 1, 3.0), (2.0, 0.35, 4), (2.76, 0.22, 6), (5.4, 0.07, 10)]: s += amp * np.sin(TAU * mtof(m) * ratio * st) * np.exp(-st * d * dec)
    return s * edges(st, dur, 0.004, 0.15)

# ================= MUSIC: D minor in the deep, F major in the warm parts =================
wet, dry = bus(), bus()
SC = TL['scenes']; EXT = TL['extinctions']; tA = EXT[-1]['t']

# --- hook: drone, slow double pulse, a sonar-like call with echoes
under = bus()
wide(under, [38, 45, 50, 57, 64], 4.1, 0, 0.36, att=0.35, rel=0.8, harm=7)
for k in range(4):
    place(under, taiko(1.2), 0.06 + k * 0.88, 0.40); place(under, taiko(0.8), 0.06 + k * 0.88 + 0.24, 0.22)
for k in range(15): place(under, bass(50, 0.2), 0.06 + k * 0.22, 0.10 + 0.05 * (k % 4 == 0), 0.4 * (-1) ** k)
wet += lp(under, 900)
for t, m in [(0.10, 81), (0.98, 77), (1.86, 76), (2.74, 69), (3.10, 72)]:
    for e in range(3): place(wet, pluck(m, 0.9), t + e * 0.33, 0.26 * 0.45 ** e, (0, -0.7, 0.7)[e])

# --- sharks: warm mid-tempo groove
def groove(A, b, chords, tune):
    for i, ch in enumerate(chords):
        t0 = A + i * 2 * b
        wide(wet, ch[1:], 2 * b + 0.5, t0, 0.20, att=0.2, rel=0.5)
        for q, d, g in [(0, 0.5, 0.36), (0.75, 0.2, 0.22), (1.5, 0.28, 0.28)]: place(dry, bass(ch[0], d), t0 + q * b, g)
        for q in (0.5, 1.25):
            for j, m in enumerate(ch[1:]): place(wet, keys(m, 0.7), t0 + q * b + j * 0.008, 0.10, -0.4 + 0.27 * j)
        place(dry, kick(), t0, 0.34); place(dry, taiko(0.6), t0 + b, 0.14)
        for k in range(8): place(dry, shaker(), t0 + k * b / 4, 0.05 if k % 4 == 2 else 0.022, 0.5)
    for q, m in tune: place(wet, pluck(m, 0.8), A + q * b, 0.24, 0.3 * np.sin(q * 2))
A = SC['sharks'][0]; S1, S2 = TL['splash']
groove(A, (SC['sharks'][1] - A) / 8, [[41, 57, 60, 64, 67], [46, 57, 58, 62, 65], [38, 57, 60, 65, 69], [48, 55, 58, 62, 64]],
       [(0, 69), (0.5, 72), (0.75, 74), (1.5, 77), (2.25, 74), (2.75, 72), (3.5, 74), (4, 77), (4.5, 81), (4.75, 79), (5.5, 77), (6, 76), (6.5, 79), (7, 84)])

# --- bare rock: open fifths, a lonely flute, almost no rhythm
for t0, d, ch in [(8.3, 3.2, [50, 57, 64, 69]), (11.0, 3.5, [48, 55, 62, 67])]: wide(wet, ch, d, t0, 0.17, att=0.9, rel=1.0, harm=4)
for t0, m, d in [(8.9, 76, 1.5), (10.35, 74, 0.9), (11.05, 69, 1.7), (12.7, 72, 0.8), (13.4, 74, 1.0)]: place(wet, flute(m, d), t0, 0.15, -0.25)
for t0, m in [(9.2, 81), (10.58, 88), (10.76, 86), (13.62, 84), (13.8, 86)]: place(wet, pluck(m, 0.8), t0, 0.12, 0.5)
for k, m in enumerate([72, 74, 79, 76, 81, 84]): place(wet, pluck(m, 0.6), TL['moss'][0] + 0.05 + k * 0.22, 0.10, 0.6 * (-1) ** k)

# --- trees: everything climbs; eighths become sixteenths
q8 = 0.22; G0 = EXT[0]['t'] - 7 * q8; A = G0 - 16 * q8   # eighth-note grid that lands on the first four extinctions
climb = bus()
for i, ch in enumerate([[46, 58, 62, 65, 69], [48, 60, 64, 67, 74], [50, 62, 65, 69, 76], [53, 65, 69, 72, 79]]):
    t0 = A + i * 4 * q8
    wide(climb, ch[1:], 4 * q8 + 0.45, t0, 0.19, att=0.18, rel=0.4, harm=5 + i)
    for q in (0, 2.5): place(dry, bass(ch[0], 0.4), t0 + q * q8, 0.26 + 0.03 * i)
    place(dry, kick(), t0, 0.22 + 0.05 * i)
    steps = 4 if i < 1 else 8; tones = ch[1:] + [m + 12 for m in ch[1:]]
    for k in range(steps): place(climb, pluck(tones[k * 8 // steps] + 12 * (tones[k * 8 // steps] < 70), 0.5), t0 + k * 4 * q8 / steps, 0.17 + 0.03 * (k % 4 == 0), -0.6 + 1.2 * k / steps)
wet += climb * curve([(0, 0.8), (A, 0.8), (G0, 1.25), (DUR, 1.25)])

# --- extinctions: driving strings and drums, a hit on each event, drop-out before the asteroid
stop = EXT[3]['t'] + 3 * q8
def chord_at(t): return [50, 57, 62, 65] if t < EXT[1]['t'] - .01 else [46, 58, 62, 65] if t < EXT[2]['t'] - .01 else [53, 57, 60, 65] if t < EXT[3]['t'] - .01 else [48, 55, 60, 64]
k = 0
while G0 + k * q8 / 2 < stop - 0.01:
    t = G0 + k * q8 / 2; ch = chord_at(t)
    if k % 4 != 3: place(wet, spicc(ch[1 + (k % 4 + k // 4) % 3] + (12 if k % 4 == 0 else 0), 0.16), t, 0.22 if k % 4 == 0 else 0.13, 0.5 * (-1) ** k)
    if k % 2 == 0: place(dry, bass(ch[0] - 12 * (ch[0] > 48), 0.2), t, 0.30)
    if k % 4 == 0: place(dry, taiko(0.8), t, 0.34)
    if k % 8 == 6: place(dry, taiko(0.5), t, 0.2, 0.4)
    if k % 2 == 1: place(dry, shaker(0.05), t, 0.03, -0.4)
    k += 1
wide(wet, [50, 57, 62, 65], EXT[0]['t'] - G0 + 0.2, G0, 0.18, att=0.1, rel=0.2, harm=8)
for i, e in enumerate(EXT[:4]):
    ch = chord_at(e['t'] + 0.02); place(dry, taiko(1.3), e['t'], 0.6)
    wide(wet, ch + [ch[2] + 12], 0.6 if i < 3 else 1.0, e['t'], 0.27, att=0.015, rel=0.35, harm=9, tilt=1.4)
wide(wet, [57, 60, 64, 69], tA - stop + 0.1, stop, 0.24, att=0.5, rel=0.06, harm=8)   # held dominant swells into the asteroid
for k in range(6): place(dry, taiko(0.6), tA - (6 - k) * q8 / 2, 0.08 + 0.05 * k, 0.3 * (-1) ** k)
place(dry, taiko(1.8), tA, 1.0); wide(wet, [38, 50, 57, 62, 65, 69, 74], 1.3, tA, 0.42, att=0.012, rel=0.5, harm=10, tilt=1.35); place(dry, bass(38, 1.0), tA, 0.5)
for i, ch in enumerate([[46, 58, 62, 65, 74], [48, 60, 64, 67, 76]]):
    t0 = tA + 0.88 + i * 0.44; wide(wet, ch, 0.44 + (0.3 if i == 0 else 0.55), t0, 0.26, att=0.03, rel=0.3, harm=8, tilt=1.45)
    place(dry, bass(ch[0], 0.42), t0, 0.36); place(dry, taiko(1.0), t0, 0.42); place(dry, taiko(0.6), t0 + q8, 0.24)
place(dry, taiko(0.8), tA + 1.65, 0.34)

# --- finale: the groove comes home, last chord as the voice finishes
E0, END = TL['bubbles'][0], VO[-1]['words'][-1]['t1'] + 0.05
groove(E0, (END - E0) / 8, [[41, 57, 60, 65, 69], [38, 57, 62, 65, 69], [46, 58, 62, 65, 70], [48, 58, 60, 64, 67]],
       [(0, 69), (0.5, 72), (0.75, 74), (1.5, 77), (2.5, 81), (3, 77), (3.75, 74), (4.5, 77), (5, 82), (5.75, 81), (6.5, 79), (7, 76), (7.5, 79)])
wide(wet, [41, 53, 60, 65, 69, 72], 1.6, END, 0.40, att=0.02, rel=1.3, harm=6); place(dry, bass(41, 1.2), END, 0.42); place(dry, kick(), END, 0.4)
for k, m in enumerate([65, 69, 72, 77, 81]): place(wet, keys(m, 1.5), END + k * 0.045, 0.2, -0.5 + 0.25 * k)
music = hp(reverb(wet, 1.7, 0.3) + dry, 38) * curve([(0, 1.35), (0.5, 1.35), (1.0, 1), (S1 - 0.2, 1), (S1 + 0.6, 1.5), (13.5, 1.5), (14.2, 1), (END - 0.02, 1), (END + 0.02, 0.85), (DUR, 0.85)])

# ================= SFX =================
sfx, hits = bus(), bus()   # hits = the five extinction accents, which push the music down
prog = lambda t, a, b: np.clip((t - a) / (b - a), 0, 1)

def bubble(f, d):   # rising blip: the pitch climbs as the bubble shrinks
    _, st = seg(d); return sweep(f * (1 + 0.9 * (st / d) ** 1.6)) * np.exp(-st * 3.2 / d) * edges(st, d, 0.006, d * 0.3)
def bubbles(a, z, n, g):
    for t in np.sort(a + (z - a) * rng.random(n)):
        p = rng.uniform(-0.8, 0.8); f = rng.uniform(260, 620)
        for j in range(int(rng.integers(1, 5))): place(sfx, bubble(f * rng.uniform(0.9, 1.6), rng.uniform(0.05, 0.12)), t + j * rng.uniform(0.05, 0.09), 1.6 * g * rng.uniform(0.5, 1), p)
bubbles(0.02, 0.4, 3, 0.26); bubbles(0.5, 3.2, 7, 0.22); bubbles(3.2, 3.7, 4, 0.24); bubbles(3.9, S1 - 0.4, 10, 0.18)
bubbles(S2 + 0.05, S2 + 0.5, 5, 0.26); bubbles(S2 + 0.7, 23.2, 7, 0.16); bubbles(E0 + 0.6, END - 0.1, 8, 0.16); bubbles(END + 0.2, END + 0.7, 2, 0.12)
for t in TL['bubbles']:   # wipe: a dense column rushing upward past the camera
    for k in range(34):
        u = rng.random() ** 0.8; place(sfx, bubble(260 + 620 * u + rng.uniform(-60, 160), rng.uniform(0.05, 0.13)), t - 0.32 + 0.75 * u, 0.20 * np.sin(np.pi * (0.12 + 0.8 * u)), rng.uniform(-0.9, 0.9))

def pop(k):
    _, st = seg(0.1); return sweep(420 + 40 * (k % 5) + 480 * np.exp(-st * 70)) * np.exp(-st * 45) * edges(st, 0.1, 0.003, 0.03)
for k, t in enumerate(w[1] for h in TL['headlines'] for l in h['lines'] for w in l if w[1] >= 0): place(sfx, pop(k), t, 0.42)

def whoosh(dur):
    n, st = seg(dur); k = st / dur; x = noise(n); out = np.zeros(n)
    for i, (lo, hi) in enumerate([(180, 450), (450, 1000), (1000, 2200), (2200, 4500)]): out += bp(x, lo, hi) * np.clip(1 - np.abs(np.sin(np.pi * k) * 2.6 - i), 0, 1)
    return out * np.sin(np.pi * k) ** 2
for t, d in TL['whoosh']:
    w = whoosh(d); p = (np.linspace(-0.7, 0.7, len(w)) + 1) * np.pi / 4; i = int(t * SR)
    sfx[0, i:i + len(w)] += w * np.cos(p) * 0.55; sfx[1, i:i + len(w)] += w * np.sin(p) * 0.55

def splash(up):   # up: breaking the surface, bright; down: plunging in, closing to a dull rush
    n, st = seg(1.0); s = np.zeros(n); x = noise(n)
    for lo, hi, d in ([(300, 900, 4), (900, 2400, 3.5), (2400, 5500, 6)] if up else [(120, 500, 3), (500, 1500, 4), (1500, 4000, 10)]): s += bp(x, lo, hi) * np.exp(-st * d)
    return (s * 0.6 + 0.8 * sweep(160 + 160 * st if up else 90 + 170 * np.exp(-st * 9)) * np.exp(-st * 9)) * edges(st, 1.0, 0.11, 0.3) * 1.5   # crests ~0.1 s in, clear of the word before it
place(sfx, splash(True), S1, 0.60, -0.15); place(sfx, splash(False), S2, 0.75, 0.1)
for k in range(12):   # droplets falling back
    _, st = seg(0.05); place(sfx, sweep(900 + 900 * rng.random() + 8000 * st) * np.exp(-st * 70) * edges(st, 0.05, 0.003, 0.02), S1 + 0.12 + 0.6 * rng.random(), 0.09, rng.uniform(-0.8, 0.8))

# counter: same million-year clock as core.js
RB, RF = TL['rollBack'], TL['rollFwd']
back = TL['sharkMa'] * (1 - (1 - prog(tt, *RB)) ** 3); fwd = (TL['sharkMa'] - TL['treeMa']) * (0.5 - 0.5 * np.cos(np.pi * prog(tt, *RF)))
def tick(f):
    _, st = seg(0.03); return np.sin(TAU * f * st) * np.exp(-st * 170) * edges(st, 0.03, 0.0015, 0.01)
for clock, step, f, g in ((back, 20, 1500, 0.34), (fwd, 3, 1800, 0.30)):
    for j, i in enumerate(np.flatnonzero(np.diff(np.floor((clock + 1e-6) / step)) > 0)): place(sfx, tick(f * (1.12 if j % 2 else 1)), (i + 1) / SR, g, 0.2 * (-1) ** j)
place(sfx, bell(81, 1.2), RB[1], 0.30); place(sfx, bell(84, 1.2), RF[1], 0.26); place(sfx, bell(89, 1.0), RF[1] + 0.08, 0.18)

# land: wind (two slow, narrow bands) and three lazy waves, between surfacing and diving
wind = bus()
for c in (0, 1):
    for lo, hi, r, ph in ((220, 480, 0.31, 0.4), (520, 1050, 0.47, 2.1)): wind[c] += bp(noise(N), lo, hi) * (0.45 + 0.55 * np.sin(TAU * r * tt + ph + 0.9 * c) ** 2) * (1 if hi < 500 else 0.55)
sfx += wind * curve([(0, 0), (S1, 0), (S1 + 0.65, 0.17), (13.9, 0.17), (15.0, 0.08), (S2 - 0.5, 0.06), (S2, 0), (DUR, 0)])
for t, d, g in ((9.5, 2.4, 0.22), (12.3, 2.4, 0.17), (15.4, 2.2, 0.10)):
    for p in (-0.7, 0.7):
        n, st = seg(d); k = st / d; place(sfx, (bp(noise(n), 200, 700) * 0.8 + bp(noise(n), 700, 2400) * np.clip(k * 2 - 0.4, 0, 1) * 0.6) * np.sin(np.pi * k ** 0.8) ** 2, t, g, p)

def crackle(a, z, n, g, lo, hi, late=1.0):   # woody ticks: tiny damped resonances
    for u in rng.random(n) ** late:
        d = rng.uniform(0.02, 0.05); m, st = seg(d); f = rng.uniform(lo, hi)
        place(sfx, (np.sin(TAU * f * st) + 0.5 * bp(noise(m), f * 0.7, f * 1.6)) * np.exp(-st * 4.5 / d) * edges(st, d, 0.0015, 0.01), a + (z - a) * u, g * rng.uniform(0.35, 1), rng.uniform(-0.8, 0.8))
crackle(*TL['moss'], 26, 0.22, 1100, 2400); crackle(*TL['treesGrow'], 85, 0.32, 380, 1500, 1.3)
for k in range(5):   # stretching trunks
    d = 0.4; _, st = seg(d); f = rng.uniform(150, 240) * (1 + 0.7 * (st / d) ** 2)
    place(sfx, sweep(f) * (0.55 + 0.45 * sweep(27 + 30 * st / d)) * edges(st, d, 0.12, 0.15), TL['treesGrow'][0] + k * 0.42, 0.13, rng.uniform(-0.6, 0.6))

# the five extinctions
def rumble(d, lo, hi, dec, a=0.02): n, st = seg(d); return bp(noise(n), lo, hi) * np.exp(-st * dec) * edges(st, d, a, 0.25)
lava = 0
for e in EXT:
    t = e['t']
    if e['kind'] == 'ice':   # a sharp split, then two smaller ones
        for o, g, p in ((0, 1, 0), (0.07, 0.55, -0.6), (0.16, 0.4, 0.6)):
            n, st = seg(0.3); s = bp(noise(n), 900, 4200) * np.exp(-st * 45) * 0.9 + sum(np.sin(TAU * f * st) * np.exp(-st * q) for f, q in ((1180, 22), (1730, 28), (2490, 34))) * 0.28 + sweep(130 + 260 * np.exp(-st * 40)) * np.exp(-st * 22)
            place(hits, s * edges(st, 0.3, 0.002, 0.1), t + o, 0.75 * g, p)
    elif e['kind'] == 'anoxia':   # murky swell, a sinking detuned moan
        d = 0.75; _, st = seg(d); f = 150 - 55 * st / d
        place(hits, (sweep(f) + sweep(f * 1.06) + 0.5 * sweep(f * 2.02)) * 0.45 * edges(st, d, 0.16, 0.4), t - 0.03, 0.75); place(hits, rumble(d, 90, 420, 2.5, 0.14), t - 0.03, 0.55)
    elif e['kind'] == 'lava':   # deep burst with spatter; the second is lower and longer
        d = 0.7 + 0.35 * lava; _, st = seg(d)
        place(hits, rumble(d, 80, 420, 4.5 - 1.5 * lava), t, 1.7, -0.3 + 0.6 * lava); place(hits, sweep((72 - 14 * lava) + 90 * np.exp(-st * 18)) * np.exp(-st * 6) * edges(st, d, 0.003, 0.2), t, 0.8)
        for k in range(12):
            m, s2 = seg(0.06); place(hits, bp(noise(m), 350, 1500) * np.exp(-s2 * 70) * edges(s2, 0.06, 0.002, 0.02), t + 0.05 + 0.4 * rng.random(), 0.9 * rng.uniform(0.3, 1), rng.uniform(-0.8, 0.8))
        lava += 1
    else:   # asteroid: rush in the pause before "even", impact, then the shock wave rolls through the pause after "dinosaurs"
        r = 1.1; n, st = seg(r); k = st / r; place(hits, (bp(noise(n), 250, 900) * k ** 1.2 + bp(noise(n), 900, 2600) * k ** 4 * 0.7 + 0.35 * sweep(620 - 380 * k) * k ** 2) * edges(st, r, 0.3, 0.03), t - r, 0.5)
        late = next(l['words'][-1]['t1'] for l in VO if l['words'][-1]['t1'] > t) + 0.32 - t
        n, st = seg(2.1); shape = np.exp(-st * 3.2) + 0.45 * np.exp(-((st - late) / 0.26) ** 2)
        place(hits, (sweep(41 + 120 * np.exp(-st * 14)) * np.exp(-st * 2.2) * 1.3 + bp(noise(n), 55, 260) * shape * 1.5 + 0.5 * np.sin(TAU * 98 * st) * shape) * edges(st, 2.1, 0.003, 0.4), t, 1.3)
        for p in (-0.8, 0.8): place(hits, bp(noise(n), 260, 1300) * (np.exp(-st * 7) + 0.3 * np.exp(-((st - late) / 0.22) ** 2)) * edges(st, 2.1, 0.003, 0.4), t, 0.6, p)

for k, m in enumerate([81, 84, 89, 93]): place(sfx, bell(m, 1.3, 0.9), TL['chime'] + k * 0.08, 0.20, -0.45 + 0.3 * k)
sfx, hits = reverb(sfx, 1.0, 0.16), reverb(hits, 1.4, 0.14)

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
for line in VO:
    for w in line['words']: talk[int((w['t0'] - 0.04) * SR): int((w['t1'] + 0.03) * SR)] = 1
speech = talk > 0
ref = np.sqrt(np.mean(vo[speech] ** 2))
# broad duck: follows the words, eases down just before them and back up in the pauses
duck = smooth(-minimum_filter1d(-talk, int(0.12 * SR)), 0.22)
push = 1 - 0.78 * np.clip(smooth(srms(hits.mean(axis=0), 0.05), 0.08) / 0.2, 0, 1)   # extinction hits push the music down
bed = music * push * (1 - 0.62 * duck) * 0.50 + sfx * (1 - 0.45 * duck) * 0.62 + hits * (1 - 0.45 * duck) * 0.62
# while someone speaks, thin out the band that carries consonants
bed -= 0.4 * duck * sosfiltfilt(butter(1, [900, 3600], 'band', fs=SR, output='sos'), bed, axis=1)
# safety ceiling: in every 250 ms window of active speech both bed channels stay 9 dB under the voice. Active = voice within
# 11 dB of its average, or centred on a word and within 16 dB; what is left are the pauses, where the bed may open up. Solved on a 1 kHz control track: windows that are too loud pull the gain down around them, repeat.
Q = SR // 1000; pw = lambda x: (x ** 2).reshape(-1, Q).mean(axis=1)
def win(p): c = np.cumsum(np.concatenate([np.zeros(126), p, np.zeros(125)])); return np.sqrt(np.maximum(c[250:] - c[:-250], 0)[: len(p)] / 250) + 1e-9
vr, bl, br = win(pw(vo)), pw(bed[0]), pw(bed[1])
word = np.zeros(len(vr), bool)
for line in VO:
    for w in line['words']: word[int(w['t0'] * 1000): int(w['t1'] * 1000) + 1] = True
need = np.where((vr > ref * 10 ** (-11 / 20)) | (word & (vr > ref * 10 ** (-16 / 20))), vr * 10 ** (-9 / 20), 1e3)
def ease(x, k): h = np.hanning(k + 2)[1:-1]; return np.convolve(np.pad(x, k // 2, 'edge'), h / h.sum(), 'valid')
lg = np.zeros(len(vr))   # log gain
for _ in range(400):
    e2 = np.exp(2 * lg); over = np.log(np.minimum(1, need / np.maximum(win(bl * e2), win(br * e2))))
    if over.min() > -0.02: break
    lg += 0.2 * ease(minimum_filter1d(over, 251), 121)   # a window can only be fixed from inside, so spread over all of it
g = np.exp(np.interp(np.arange(N), np.arange(len(lg)) * Q + Q / 2, lg))
bed = bed * g
fade = np.sin(np.clip((DUR - 0.03 - tt) / 0.6, 0, 1) * np.pi / 2) ** 2 * np.clip(tt / 0.01, 0, 1)
voice, bed = np.stack([vo, vo]) * fade, bed * fade
scale = min(1.0, 0.89 / np.max(np.abs(voice + bed)))   # about -1 dBFS
sf.write(sys.argv[2], ((voice + bed) * scale).T, SR, subtype='PCM_24')
if len(sys.argv) > 3:
    os.makedirs(sys.argv[3], exist_ok=True)
    for name, x in (('voice', voice), ('bed', bed)): sf.write(os.path.join(sys.argv[3], name + '.wav'), (x * scale).T, SR, subtype='PCM_24')
print('wrote', sys.argv[2])
if os.environ.get('MIX_DEBUG'):   # unducked parts, for level checks
    np.savez(os.environ['MIX_DEBUG'], music=music.astype(np.float32), sfx=sfx.astype(np.float32), hits=hits.astype(np.float32), g=np.maximum(g,1e-9), duck=duck, push=push)
