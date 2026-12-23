"""Octopus, three hearts and blue blood: synthesize music + SFX from timeline.json and mix them under the VO lines.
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
rng = np.random.default_rng(888)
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
def prog(t, a, b): return np.clip((t - a) / (b - a), 0, 1)
def esin(k): return 0.5 - 0.5 * np.cos(np.pi * k)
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
def blip(m, dur=0.3):   # glassy electronic arpeggio note
    _, st = seg(dur); f = mtof(m)
    return np.sin(TAU * f * st + 1.6 * np.exp(-st * 18) * np.sin(TAU * 2 * f * st)) * np.exp(-st * 11) * edges(st, dur, 0.003, 0.06)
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
def knock(f, dec=38):   # wood or stone tap
    n, st = seg(0.14); return (np.sin(TAU * f * st) + 0.45 * np.sin(TAU * 2.63 * f * st) * np.exp(-st * 30) + 0.5 * bp(noise(n), f, f * 2.4) * np.exp(-st * 50)) * np.exp(-st * dec) * edges(st, 0.14, 0.002, 0.03)
def shaker(d=0.07):
    n, st = seg(d); return bp(noise(n), 3500, 8000) * edges(st, d, 0.02, 0.045)
def bell(m, dur=1.6, dec=1.0):
    n, st = seg(dur); s = np.zeros(n)
    for ratio, amp, d in [(1, 1, 3.0), (2.0, 0.35, 4), (2.76, 0.22, 6), (5.4, 0.07, 10)]: s += amp * np.sin(TAU * mtof(m) * ratio * st) * np.exp(-st * d * dec)
    return s * edges(st, dur, 0.004, 0.15)

# ================= MUSIC: G major / C lydian on the heartbeat grid (beat k of core.js falls at k / bps) =================
wet, dry = bus(), bus()
SC = TL['scenes']; B = 1 / TL['bps']; P0, P1, P2, P3 = TL['pause']; BLUE, RED = TL['blood']['blue'], TL['blood']['red']
at = lambda k: k * B
def main_heart(t): return 1 - min(prog(t, P0, P1), 1 - prog(t, P2, P3))   # as in core.js: 1 beating, 0 paused
E_ = int(np.ceil((VO[-1]['words'][-1]['t1'] + 0.02) / B)); END = at(E_)   # last chord on the first beat after the voice
C, D, Em, G, Am = [48, 59, 62, 64, 67], [50, 57, 62, 66, 69], [52, 59, 62, 67, 71], [43, 59, 62, 67, 69], [45, 57, 60, 64, 71]

def echo(buf, sig, t, g, pan=0.0, n=3, d=0.75 * B, fb=0.42):   # dotted-eighth bounces, side to side
    for e in range(n): place(buf, sig, t + e * d, g * fb ** e, pan if e == 0 else 0.7 * (-1) ** e)
def murk(x, slow=0.21):   # underwater filter: drifts between a dull and a clear low-pass
    k = 0.45 + 0.35 * np.sin(TAU * slow * tt); return lp(x, 650) * (1 - k) + lp(x, 2400) * k

# --- pads for the whole piece (blood has its own)
sea = bus()
PLAN = [(0, 2, C), (2, 2, D), (4, 2, Em), (6, 2, G), (8, 2, Em), (10, 3, C), (20, 2, Em), (22, 2, C), (24, 2, G), (26, 2, D), (28, 2, C), (30, 2, G), (32, 2, Am), (34, 2, D), (36, 1, Em), (37, 1, C), (38, 1, D)]
for k, n, ch in PLAN: wide(sea, ch[1:], n * B + 0.45, at(k), 0.30 if k < 28 else 0.24, att=0.08 if k == 0 else 0.2, rel=0.45, harm=7)
wet += murk(sea)

# --- curious opening: marimba question with bubbles of echo, then the hearts take over
for q, m in [(0.25, 74), (0.5, 78), (1, 79), (1.75, 76), (2.5, 74), (3, 78), (3.5, 81), (4.5, 79), (4.75, 78), (5, 74)]: echo(wet, pluck(m, 0.7), at(q), 0.25, 0.3 * np.sin(q * 3))
for q, m in [(6.5, 71), (7, 74), (7.5, 79), (8.5, 71), (9.25, 74), (9.5, 76), (10.5, 71), (11, 74), (11.5, 78), (11.75, 79), (12.5, 83)]: echo(wet, pluck(m, 0.6), at(q), 0.20, 0.35 * np.sin(q * 3))
def line(k0, k1, pat, g):   # bass over PLAN chords; pattern in beats, two-beat loop
    for k, n, ch in PLAN:
        if k0 <= k < k1:
            for o, d in pat:
                if o < n: place(dry, bass(ch[0] - 12 * (ch[0] > 50), d * B), at(k + o), g)
line(0, 6, [(0, 0.6), (1.5, 0.4)], 0.22); line(6, 13, [(0, 0.5), (0.75, 0.3), (1.5, 0.4), (2, 0.5)], 0.26)

# --- blood: a cold glass shimmer that melts into warm keys at blood.red
cold, warm = bus(), bus(); K0, K1 = at(13), at(20)
def glass(m, dur): _, st = seg(dur); return (np.sin(TAU * mtof(m) * st) + 0.6 * np.sin(TAU * mtof(m) * 1.0035 * st) + 0.12 * np.sin(TAU * 3.01 * mtof(m) * st)) * edges(st, dur, 0.35, 0.8)
for j, m in enumerate((71, 78, 83, 86, 90)): place(cold, glass(m, RED - K0 + 0.9) * (0.7 + 0.3 * np.sin(TAU * (2.1 + 0.7 * j) * seg(RED - K0 + 0.9)[1] + j)), K0 - 0.05, (0.11, 0.09, 0.06, 0.045, 0.03)[j], -0.8 + 0.4 * j)
wide(cold, [52, 59, 66], RED - K0 + 0.7, K0, 0.17, att=0.4, rel=0.8, harm=3)
for i, m in enumerate((90, 86, 83, 78, 86, 83, 79, 78, 83)): echo(cold, bell(m, 0.9, 1.6), K0 + i * B / 2, 0.085, 0.6 * (-1) ** i)
wide(warm, [43, 55, 62, 67, 71], 1.7, RED - 0.18, 0.40, att=0.3, rel=0.5, harm=6); wide(warm, [48, 55, 64, 67, 74], K1 - at(18) + 0.4, at(18), 0.38, att=0.25, rel=0.45, harm=6)
warm = lp(warm, 1500)
for k, ch in ((17, (55, 62, 67, 71)), (18, (55, 64, 67, 74)), (19, (57, 62, 66, 72))):
    for o in (0, 0.75):
        for j, m in enumerate(ch): place(warm, keys(m, 0.9), at(k + o) + 0.012 * j, 0.13 if o == 0 else 0.08, -0.4 + 0.27 * j)
for k, m, d in ((17, 43, 0.9), (18, 48, 0.6), (19, 50, 0.6)): place(dry, bass(m, d * B), at(k), 0.28)
wet += cold * curve([(0, 1), (RED - 0.1, 1), (RED + 0.7, 0), (DUR, 0)]) + warm

# --- neurons: sixteenth arpeggios firing left and right
fire = bus()
for k, n, ch in PLAN[6:10]:
    tones = [m + 12 for m in ch[1:]] + [ch[1] + 24, ch[2] + 24]
    for s in range(4 * n):
        j = (0, 2, 4, 1, 3, 5, 2, 4)[s % 8]; acc = s % 4 == 0 or s % 8 == 3
        place(fire, blip(tones[j]), at(k + s / 4), 0.17 if acc else 0.095, 0.75 * np.sin(s * 2.4))
        if s % 8 in (3, 6): place(fire, bell(tones[(j + 2) % 6] + 12 * (tones[(j + 2) % 6] < 79), 0.7, 2.2), at(k + s / 4 + 0.125), 0.045, -0.8 * np.sin(s * 2.4))
wet += fire * curve([(0, 0.7), (at(20), 0.7), (at(22), 1), (at(28), 1.15), (DUR, 1.15)])
line(20, 28, [(0, 0.35), (0.75, 0.2), (1, 0.3), (1.75, 0.2)], 0.24)
for s in range(32): place(dry, shaker(0.05), at(20 + s / 4), 0.030 if s % 4 == 2 else 0.014, 0.4)

# --- arms: bouncy plucks, bass on the beat and chords off it
for k, n, ch in PLAN[10:14]:
    for b in range(n):
        place(dry, bass(ch[0] - 12 * (ch[0] > 50), 0.24 * B * 1.6), at(k + b), 0.32); place(dry, bass(ch[0] + (7 if b else 12) - 12 * (ch[0] > 50), 0.14), at(k + b + 0.75), 0.18)
        for o in (0.5,) if b == 0 else (0.25, 0.5):
            for j, m in enumerate(ch[1:]): place(wet, pluck(m + 12 * (m < 60), 0.3), at(k + b + o), 0.11, -0.5 + 0.33 * j)
        place(dry, shaker(), at(k + b + 0.5), 0.045, 0.5); place(dry, knock(760), at(k + b + 0.75), 0.06, -0.5)
for q, m in [(28, 79), (28.5, 76), (28.75, 79), (29.5, 83), (30, 81), (30.5, 79), (31.25, 74), (31.5, 78), (32, 79), (32.5, 76), (32.75, 72), (33.5, 76), (34, 78), (34.5, 81), (34.75, 78), (35.25, 81), (35.5, 86)]: echo(wet, pluck(m, 0.45), at(q), 0.22, 0.35 * np.sin(q * 3), n=2)

# --- jet: a run upward that is cut off by the pause; the heart brings the last chord home
for s in range(9): place(wet, blip((76, 79, 83, 84, 88, 86, 90, 93, 98)[s] - 12, 0.3), at(36 + s / 4), 0.12 + 0.01 * s, 0.6 * (-1) ** s)
line(36, 39, [(0, 0.3), (0.5, 0.3)], 0.32)
wide(wet, [50, 60, 62, 66, 69], END - P2 + 0.12, P2, 0.3, att=0.6, rel=0.12, harm=6); place(dry, bass(38 + 12, 0.8 * B), at(E_ - 1), 0.28)
wide(wet, [43, 55, 62, 66, 71, 74], 2.7, END, 0.40, att=0.03, rel=1.9, harm=6); place(dry, bass(43, 1.4), END, 0.42)
for j, m in enumerate([55, 62, 66, 71, 74]): place(wet, keys(m, 1.9), END + 0.045 * j, 0.19, -0.5 + 0.25 * j)
for q, m in [(0.5, 74), (0.75, 78), (1, 79), (1.75, 83), (2, 79)]: echo(wet, pluck(m, 0.8), END + q * B, 0.17, 0.3 * np.sin(q * 4))
hush = curve([(0, 1), (P0 - 0.04, 1), (P1 - 0.02, 0.0), (P2, 0.0), (P3 - 0.05, 1), (DUR, 1)])   # near silence while the main heart rests
music = hp(reverb(wet, 1.6, 0.3) + dry, 38) * hush ** 1.5 * curve([(0, 1.3), (0.5, 1.3), (1, 1), (SC['blood'][0], 1), (SC['blood'][0] + 0.4, 1.3), (K1 - 0.3, 1.3), (K1, 1), (END, 1), (END + 0.05, 0.9), (DUR, 0.9)])

# ================= three hearts: two light thumps lead into the deep one on the beat =================
sfx, hits, hearts = bus(), bus(), bus()   # hits = the jet, which pushes the music down
LEAD = (0.24, 0.12)   # light hearts, in beats before the deep one: around the gill hearts' squeeze at -0.14 in octopus.js
def light(f): n, st = seg(0.16); return (sweep(f + 70 * np.exp(-st * 45)) * np.exp(-st * 24) + 0.35 * np.sin(TAU * 2 * f * st) * np.exp(-st * 34)) * edges(st, 0.16, 0.005, 0.05)
def deep(): n, st = seg(0.42); return (sweep(52 + 62 * np.exp(-st * 24)) * np.exp(-st * 9) + 0.5 * np.sin(TAU * 112 * st) * np.exp(-st * 15) + 0.22 * np.sin(TAU * 196 * st) * np.exp(-st * 26) + 0.4 * bp(noise(n), 90, 420) * np.exp(-st * 30)) * edges(st, 0.42, 0.006, 0.12)
level = lambda t: np.interp(t, [0, 3.4, 3.8, 8.0, 8.6, 17.4, 22.5, 24.2, 26.2, END, 28.9, 29.4], [0.8, 0.8, 1, 1, 0.62, 0.55, 0.7, 0.62, 0.8, 0.8, 0.25, 0])
for k in range(int(DUR / B)):
    for o, f, p in zip(LEAD, (138, 122), (-0.55, 0.55)):
        t = at(k - o)
        if t >= 0: place(hearts, light(f), t, 0.34 * level(t) * (0.55 + 0.45 * main_heart(t)), p)
    place(hearts, deep(), at(k), 0.72 * level(at(k)) * main_heart(at(k)))

# ================= SFX =================
def bubble(f, d):   # rising blip: the pitch climbs as the bubble shrinks
    _, st = seg(d); return sweep(f * (1 + 0.9 * (st / d) ** 1.6)) * np.exp(-st * 3.2 / d) * edges(st, d, 0.006, d * 0.3)
def bubbles(a, z, n, g):
    for t in np.sort(a + (z - a) * rng.random(n)):
        p = rng.uniform(-0.8, 0.8); f = rng.uniform(280, 640)
        for j in range(int(rng.integers(1, 5))): place(sfx, bubble(f * rng.uniform(0.9, 1.6), rng.uniform(0.05, 0.12)), t + j * rng.uniform(0.05, 0.09), 1.6 * g * rng.uniform(0.5, 1), p)
bubbles(0.02, 0.4, 3, 0.24); bubbles(0.5, 3.2, 6, 0.18); bubbles(3.1, 3.8, 4, 0.22); bubbles(4.4, 7.8, 5, 0.14); bubbles(17.7, 22.0, 6, 0.14); bubbles(END + 0.1, 28.6, 6, 0.13)

def pop(k):
    _, st = seg(0.1); return sweep(420 + 40 * (k % 5) + 480 * np.exp(-st * 70)) * np.exp(-st * 45) * edges(st, 0.1, 0.003, 0.03)
for k, t in enumerate(w[1] for h in TL['headlines'] for l in h['lines'] for w in l if w[1] >= 0): place(sfx, pop(k), t, 0.42)

def whoosh(dur):
    n, st = seg(dur); k = st / dur; x = noise(n); out = np.zeros(n)
    for i, (lo, hi) in enumerate([(180, 450), (450, 1000), (1000, 2200), (2200, 4500)]): out += (1 - 0.13 * i) * bp(x, lo, hi) * np.clip(1 - np.abs(np.sin(np.pi * k) * 2.6 - i), 0, 1)
    return out * np.sin(np.pi * k) ** 2
for t in TL['wipes']:   # loudest as the wipe crosses the middle, with a few bubbles dragged along
    w = whoosh(0.7); p = (np.linspace(-0.7, 0.7, len(w)) + 1) * np.pi / 4; i = int((t - 0.35) * SR); g = 0.75 if t == SC['jet'][0] else 0.55
    sfx[0, i:i + len(w)] += w * np.cos(p) * g; sfx[1, i:i + len(w)] += w * np.sin(p) * g
    for k in range(14): u = rng.random(); place(sfx, bubble(280 + 560 * u, rng.uniform(0.05, 0.12)), t - 0.26 + 0.6 * u, 0.15 * np.sin(np.pi * (0.12 + 0.8 * u)), rng.uniform(-0.9, 0.9))

place(sfx, bell(83, 1.4), BLUE, 0.16, -0.3); place(sfx, bell(90, 1.2), BLUE + 0.07, 0.09, 0.4)   # copper-blue glint
place(sfx, bell(67, 1.4), RED, 0.20, 0.3); place(sfx, bell(71, 1.4), RED + 0.07, 0.15, -0.3)   # the warm answer

# neuron counter: quick at first and slowing like the count on screen, then a bell
def tick(f):
    _, st = seg(0.03); return np.sin(TAU * f * st) * np.exp(-st * 170) * edges(st, 0.03, 0.0015, 0.01)
n0, n1 = TL['neurons']
t0 = 0
for j in range(1, 26):
    t = n0 + (n1 - n0) * (1 - (1 - j / 25) ** (1 / 3))   # when the eased count passes j * 20 million
    if t - t0 > 0.03: place(sfx, tick(1450 * (1.12 if j % 2 else 1) + 14 * j), t, 0.32, 0.25 * (-1) ** j); t0 = t
place(sfx, bell(83, 1.2), n1, 0.26); place(sfx, bell(86, 1.0), n1 + 0.08, 0.15)

# arms: a wet little taste, a tap on a shell, a lid that turns
AR = TL['arms']
d = 0.2; n, st = seg(d); place(sfx, (sweep(330 + 900 * (st / d) ** 2) * 0.8 + 0.5 * bp(noise(n), 700, 2000) * (0.5 + 0.5 * np.sin(TAU * 34 * st))) * np.sin(np.pi * (st / d) ** 1.3) ** 2, AR['taste'], 0.42, -0.4); place(sfx, bubble(560, 0.09), AR['taste'] + 0.2, 0.32, -0.3)
for o, f, g in ((0, 880, 0.42), (0.13, 1040, 0.3)): place(sfx, knock(f, 30), AR['touch'] + o, g, 0.4)
for k in range(5): place(sfx, knock(420 + 55 * k, 48), AR['move'] + 0.075 * k, 0.26, -0.3 + 0.15 * k)
d = 0.42; n, st = seg(d); place(sfx, (sweep(210 + 190 * esin(st / d)) + 0.4 * sweep(420 + 380 * esin(st / d))) * (0.6 + 0.4 * np.sin(TAU * 26 * st)) * edges(st, d, 0.08, 0.15), AR['move'], 0.17, 0.2)

# the jet: a squeezed burst of water, then the wake falls behind
d = 1.0; n, st = seg(d); body = np.minimum(prog(st, 0, 0.05), np.exp(-np.maximum(st - 0.08, 0) * 4.2))
for p in (-0.6, 0.6): place(hits, (bp(noise(n), 180, 700) * 1.1 + bp(noise(n), 700, 2100) * np.exp(-st * 5) * 0.8 + 0.12 * bp(noise(n), 2100, 4200) * np.exp(-st * 11)) * body * edges(st, d, 0.02, 0.4), TL['jet'], 0.62, p)
place(hits, sweep(70 + 190 * np.exp(-st * 9)) * np.exp(-st * 6) * edges(st, d, 0.008, 0.3), TL['jet'], 0.7)
for k in range(20): u = rng.random() ** 1.4; place(hits, bubble(300 + 500 * rng.random(), rng.uniform(0.05, 0.11)), TL['jet'] + 0.06 + 0.62 * u, 0.2 * (1 - 0.7 * u), rng.uniform(-0.9, 0.9))

for k, m in enumerate([79, 83, 86, 91]): place(sfx, bell(m, 1.3, 0.9), TL['chime'] + k * 0.08, 0.20, -0.45 + 0.3 * k)
sfx = (reverb(sfx, 1.0, 0.16) + hp(reverb(hearts, 0.7, 0.10), 34)) * 1.0; hits = reverb(hits, 1.0, 0.12) * curve([(0, 1), (P0, 1), (P1 + 0.05, 0.05), (DUR, 0.05)])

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
ref = np.sqrt(np.mean(vo[talk > 0] ** 2))
# broad duck: follows the words, eases down just before them and back up in the pauses
duck = smooth(-minimum_filter1d(-talk, int(0.12 * SR)), 0.22)
push = 1 - 0.7 * np.clip(smooth(srms(hits.mean(axis=0), 0.05), 0.08) / 0.2, 0, 1)   # big accents push the music down
bed = music * push * (1 - 0.70 * duck) * 0.50 + (sfx + hits) * (1 - 0.52 * duck) * 0.62
# while someone speaks, thin out the band that carries consonants
bed -= 0.4 * duck * sosfiltfilt(butter(1, [900, 3600], 'band', fs=SR, output='sos'), bed, axis=1)
# safety ceiling: in every 250 ms window of active speech both bed channels stay 9.5 dB under the voice. Active = voice within
# 13 dB of its average, or centred on a word and within 19 dB; what is left are the pauses, where the bed may open up.
# Solved on a 1 kHz control track: windows that are too loud pull the gain down around them, repeat.
Q = SR // 1000; pw = lambda x: (x ** 2).reshape(-1, Q).mean(axis=1)
def win(p): c = np.cumsum(np.concatenate([np.zeros(126), p, np.zeros(125)])); return np.sqrt(np.maximum(c[250:] - c[:-250], 0)[: len(p)] / 250) + 1e-9
vr, bl, br = win(pw(vo)), pw(bed[0]), pw(bed[1])
word = np.zeros(len(vr), bool)
for line in VO:
    for w in line['words']: word[int(w['t0'] * 1000): int(w['t1'] * 1000) + 1] = True
need = np.where((vr > ref * 10 ** (-13 / 20)) | (word & (vr > ref * 10 ** (-19 / 20))), vr * 10 ** (-9.5 / 20), 1e3)
def ease(x, k): h = np.hanning(k + 2)[1:-1]; return np.convolve(np.pad(x, k // 2, 'edge'), h / h.sum(), 'valid')
lg = np.zeros(len(vr))   # log gain
for _ in range(400):
    e2 = np.exp(2 * lg); over = np.log(np.minimum(1, need / np.maximum(win(bl * e2), win(br * e2))))
    if over.min() > -0.02: break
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
