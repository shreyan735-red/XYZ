"""Oxford vs the Aztec Empire: synthesize music + SFX from timeline.json and mix them under the VO lines.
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
rng = np.random.default_rng(1096)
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
def harp(m, dur=1.2, lute=0):   # plucked gut string; lute = shorter, a little brighter, with a finger noise
    n, st = seg(dur); f = mtof(m)
    s = sum(np.sin(TAU * h * f * (1 + 0.0002 * h * h) * st) * np.sin(np.pi * h * (0.24 - 0.07 * lute)) / h * np.exp(-st * (2.4 + 1.8 * lute + 1.2 * h)) for h in range(1, 11))
    return (s + 0.12 * lute * bp(noise(n), 700, 2200) * np.exp(-st * 90)) * edges(st, dur, 0.003, 0.15)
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
def conch(m, dur):   # shell-horn-like tone: scoops up to pitch, opens as it swells, a little air around it
    n, st = seg(dur); k = st / dur; f = mtof(m) * 2 ** (-2.2 * np.exp(-st * 14) / 12) * (1 + 0.003 * np.sin(TAU * 5 * st) * prog(st, 0.3, 0.6)); ph = TAU * np.cumsum(f) / SR
    glow = np.sin(np.pi * k ** 0.7)
    return (sum(np.sin(h * ph + 0.4 * h) / h ** (2.1 - 0.9 * glow) for h in range(1, 8)) + 0.25 * bp(noise(n), 350, 1100)) * edges(st, dur, 0.09, 0.3) * 0.6
def spicc(m, dur=0.2):   # short string stab
    _, st = seg(dur); f = mtof(m)
    s = sum(np.sin(TAU * f * (1 + d) * h * st + h * 1.7 + d * 900) / h ** 1.25 for h in range(1, 10) for d in (-0.004, 0.004))
    return s * np.exp(-st * 11) * edges(st, dur, 0.008, 0.05) * 0.5
def kick():
    _, st = seg(0.3); return sweep(50 + 95 * np.exp(-st * 38)) * np.exp(-st * 12) * edges(st, 0.3, 0.002, 0.05)
def taiko(big=1.0):
    n, st = seg(0.7); return (sweep(64 + 80 * np.exp(-st * 26)) * np.exp(-st * 6.5 / big) + 0.5 * np.sin(TAU * 172 * st) * np.exp(-st * 15) + 0.5 * bp(noise(n), 200, 900) * np.exp(-st * 26)) * edges(st, 0.7, 0.003, 0.15)
def knock(f, dec=38):   # wood or stone tap
    n, st = seg(0.14); return (np.sin(TAU * f * st) + 0.45 * np.sin(TAU * 2.63 * f * st) * np.exp(-st * 30) + 0.5 * bp(noise(n), f, f * 2.4) * np.exp(-st * 50)) * np.exp(-st * dec) * edges(st, 0.14, 0.002, 0.03)
def clap():
    n, st = seg(0.16); return bp(noise(n), 900, 2600) * sum(np.exp(-np.maximum(st - d, 0) * 42) * prog(st, d, d + 0.003) for d in (0, 0.011, 0.022)) * 0.5 * edges(st, 0.16, 0.002, 0.05)
def shaker(d=0.07):
    n, st = seg(d); return bp(noise(n), 3500, 8000) * edges(st, d, 0.02, 0.045)
def bell(m, dur=1.6, dec=1.0):
    n, st = seg(dur); s = np.zeros(n)
    for ratio, amp, d in [(1, 1, 3.0), (2.0, 0.35, 4), (2.76, 0.22, 6), (5.4, 0.07, 10)]: s += amp * np.sin(TAU * mtof(m) * ratio * st) * np.exp(-st * d * dec)
    return s * edges(st, dur, 0.004, 0.15)
def tower(m, dur=3.0):   # big church bell: hum, prime, minor third, fifth, octave and above
    _, st = seg(dur)
    return sum(a * np.sin(TAU * mtof(m) * r * st + r) * np.exp(-st * d) for r, a, d in ((0.5, 0.6, 0.9), (1, 0.8, 1.3), (1.183, 0.6, 1.6), (1.506, 0.25, 2.2), (2, 0.8, 2.4), (2.51, 0.22, 4), (3.01, 0.2, 5), (4.17, 0.08, 8))) * edges(st, dur, 0.008, 0.6)

# ================= MUSIC: D major outside, D dorian for the old days, D minor for the fall =================
wet, dry = bus(), bus()
SC = TL['scenes']; YR = TL['years']; END = VO[-1]['words'][-1]['t1'] + 0.05
T_OLD, T_LAKE, T_FOUND, T_CITY, T_FALL, T_NOW = SC['old'][0], SC['island'][0], SC['found'][0], SC['city'][0], TL['fall'][0], SC['today'][0]
D, Bm, G, Asus = [50, 57, 62, 66, 69], [47, 59, 62, 66, 71], [43, 55, 62, 67, 71], [45, 57, 61, 64, 69]

# --- the motif, eight beats: strings and bells first, and again at the end with a modern rhythm section
TUNE = [(0, 74), (0.5, 78), (1, 81), (2, 83), (3, 81), (3.5, 78), (4, 79), (4.5, 83), (5, 86), (6, 85), (7, 81), (7.5, 76)]
def motif(A, q, modern):
    for i, ch in enumerate((D, Bm, G, Asus)):
        t0 = A + 2 * i * q
        wide(wet, ch[1:], 2 * q + 0.45, t0, 0.24, att=0.05 if i == 0 else 0.14, rel=0.45, harm=8, tilt=1.45)
        if modern:
            for o, d, g in ((0, 0.45, 0.34), (0.75, 0.2, 0.2), (1.5, 0.3, 0.28)): place(dry, bass(ch[0], d), t0 + o * q, g)
            for b in (0, 1):
                place(dry, kick(), t0 + b * q, 0.36 if b == 0 else 0.26)
                for j, m in enumerate(ch[1:]): place(wet, keys(m, 0.6), t0 + (b + 0.5) * q + j * 0.006, 0.09, -0.4 + 0.27 * j)
            place(dry, clap(), t0 + q, 0.12, 0.1)
            for k in range(8): place(dry, shaker(), t0 + k * q / 4, 0.045 if k % 4 == 2 else 0.018, 0.5)
        else:
            wide(wet, [ch[0], ch[0] + 12], 2 * q + 0.35, t0, 0.2, att=0.06, rel=0.4, harm=6)
            place(dry, taiko(1.1), t0, 0.32 if i % 2 == 0 else 0.2)
            for k in range(4): place(wet, spicc(ch[1 + (k * 2 + i) % 4], 0.2), t0 + k * q / 2, 0.10, 0.5 * (-1) ** k)
    for b, m in TUNE:
        place(wet, bell(m, 1.4), A + b * q, 0.19, 0.35 * np.sin(b * 2)); place(wet, pluck(m - 12, 0.7) if modern else harp(m - 12, 1.0), A + b * q, 0.2 if modern else 0.26, -0.3)
motif(0.0, T_OLD / 8, False)

# --- 1096: a lute dance in three over an open drone, one harp underneath, a tower bell far away
e = (T_LAKE - T_OLD) / 14
wide(wet, [38, 45, 50, 57], T_LAKE - T_OLD + 0.5, T_OLD, 0.13, att=0.3, rel=0.7, harm=5)
for k, m, g in [(0, 69, 1), (1, 72, .7), (2, 74, .8), (3, 76, 1), (5, 74, .7), (6, 77, 1), (7, 76, .7), (8, 74, .8), (9, 72, 1), (10, 69, .7), (11, 67, .8), (12, 69, 1)]: place(wet, harp(m, 0.9, 1), T_OLD + k * e, 0.40 * g, 0.25)
for k, ch in [(0, (50, 57, 62)), (3, (48, 55, 64)), (6, (50, 57, 65)), (9, (45, 57, 60)), (12, (50, 57, 62))]:
    for j, m in enumerate(ch): place(wet, harp(m, 1.6), T_OLD + (k + (j if k < 12 else 0.25 * j)) * e, 0.32, -0.45)
    place(dry, taiko(0.5), T_OLD + k * e, 0.15); place(dry, taiko(0.35), T_OLD + (k + 2) * e, 0.07, 0.3)
far = bus()
for t, g in ((T_OLD + 0.12, 0.7), (4.93, 1.0), (7.46, 0.9)): place(far, tower(62), t, 0.17 * g, 0.55)
far = lp(far, 2200)

# --- the empty lake: wide open chords, a slow flute, single harp drops
for t0, d, ch in [(T_LAKE - 0.1, 3.1, [50, 57, 64, 69]), (10.35, 2.9, [46, 58, 65, 69, 72])]: wide(wet, ch, d, t0, 0.17, att=0.8, rel=1.0, harm=4)
for t0, m, d in [(7.98, 74, 1.0), (8.85, 76, 0.8), (9.5, 69, 1.2), (10.5, 72, 0.7), (11.05, 74, 1.4), (12.3, 69, 0.9)]: place(wet, flute(m, d), t0, 0.15, -0.25)
for t0, m in [(8.75, 81), (10.56, 86), (10.72, 84), (12.0, 81), (12.75, 76)]: place(wet, harp(m, 1.4), t0, 0.24, 0.5)

# --- a city rises: four bars, each busier than the last, drum roll into the next scene
b = (T_CITY - T_FOUND) / 4; s16 = b / 8
climb = bus()
for i, ch in enumerate((G, Asus, Bm, [45, 57, 64, 67, 73])):
    t0 = T_FOUND + i * b
    wide(climb, ch[1:], b + 0.4, t0, 0.18, att=0.2, rel=0.4, harm=5 + i)
    for q in (0, 2.5): place(dry, bass(ch[0], 0.45), t0 + q * b / 4, 0.24 + 0.03 * i)
    for q, g in ((0, 0.3), (1.5, 0.14), (2, 0.22), (3, 0.14), (3.5, 0.12)):
        if i or q in (0, 2): place(dry, taiko(0.7), t0 + q * b / 4, g * (0.75 + 0.18 * i), 0.2 * (-1) ** int(q))
    n = 4 if i == 0 else 8; tones = ch[1:] + [m + 12 for m in ch[1:]]
    for k in range(n): place(climb, pluck(tones[k * 8 // n] + 12 * (tones[k * 8 // n] < 64), 0.5), t0 + k * b / n, 0.16 + 0.04 * (k % 4 == 0), -0.6 + 1.2 * k / n)
    for k in range(8):
        if i > 1 or k % 2: place(dry, knock((620, 780, 930)[(k + i) % 3]), t0 + k * s16, 0.07 + 0.02 * i, 0.55 * (-1) ** k)
wet += climb * curve([(0, 0.85), (T_FOUND, 0.85), (T_CITY, 1.3), (DUR, 1.3)])
for k in range(7): place(dry, taiko(0.6), T_CITY - (7 - k) * 0.065, 0.06 + 0.035 * k, 0.3 * (-1) ** k)

# --- the capital at its height: broad drums and a shell horn, D - C - G
q = (T_FALL - T_CITY) / 6
for i, ch in enumerate(([38, 50, 57, 62, 66, 69], [36, 48, 55, 60, 64, 67], [43, 50, 55, 59, 62, 67])):
    t0 = T_CITY + 2 * i * q
    wide(wet, ch[1:], 2 * q + 0.4, t0, 0.27, att=0.04, rel=0.4, harm=9, tilt=1.4); place(dry, bass(ch[0] + 12 * (ch[0] < 40), 0.9), t0, 0.34)
for beat, g, big in [(0, 0.85, 1.7), (0.75, 0.2, 0.6), (1, 0.38, 1), (1.5, 0.26, 0.8), (2, 0.6, 1.4), (3, 0.36, 1), (3.5, 0.24, 0.7), (3.75, 0.24, 0.7), (4, 0.6, 1.4), (4.75, 0.2, 0.6), (5, 0.36, 1), (5.5, 0.2, 0.7)]: place(dry, taiko(big), T_CITY + beat * q, g, 0.25 * np.sin(beat * 3))
for k in range(12): place(dry, shaker(0.09), T_CITY + k * q / 2, 0.05 if k % 2 == 0 else 0.028, -0.45)
for t0, m, d, g, p in ((T_CITY + 0.03, 62, 1.15, 0.42, -0.35), (T_CITY + 0.09, 57, 1.1, 0.24, 0.45), (19.35, 60, 0.8, 0.26, 0.4), (20.26, 62, 0.75, 0.42, -0.35)): place(wet, conch(m, d), t0, g, p)

# --- the fall: low drone, a line that sinks to the dominant, slow muffled drum
low = bus()
wide(low, [38, 45, 50, 53], T_NOW - T_FALL + 0.15, T_FALL - 0.1, 0.36, att=0.5, rel=0.4, harm=7)
for t0, m, d in ((21.0, 65, 1.1), (21.95, 64, 0.8), (22.6, 62, 0.8), (23.3, 61, 0.85)): wide(low, [m, m - 12], d, t0, 0.2, att=0.2, rel=0.35, harm=5)
for t0 in (21.1, 22.02, 22.7): place(low, taiko(1.2), t0, 0.28)
wet += lp(low, 850)

# --- today: the motif comes home, last chord as the voice finishes
motif(T_NOW, (END - T_NOW) / 8, True)
wide(wet, [50, 57, 62, 66, 69, 74], 2.0, END, 0.36, att=0.02, rel=1.6, harm=7, tilt=1.5); place(dry, bass(38 + 12, 1.4), END, 0.4); place(dry, kick(), END, 0.4); place(dry, taiko(1.2), END, 0.22)
for k, m in enumerate([62, 66, 69, 74, 78]): place(wet, keys(m, 1.7), END + k * 0.05, 0.18, -0.5 + 0.25 * k)
music = hp(reverb(wet, 1.8, 0.3) + reverb(far, 2.6, 0.65) + dry, 38) * curve([(0, 1.35), (0.5, 1.35), (1.0, 1), (T_LAKE, 1), (T_LAKE + 0.5, 1.4), (12.6, 1.4), (13.2, 1), (T_FALL, 1), (T_FALL + 0.4, 1.2), (T_NOW - 0.1, 1.2), (T_NOW, 1), (END, 0.85), (DUR, 0.85)])

# ================= SFX =================
sfx, hits = bus(), bus()   # hits = the big accent that pushes the music down

def pop(k):
    _, st = seg(0.1); return sweep(420 + 40 * (k % 5) + 480 * np.exp(-st * 70)) * np.exp(-st * 45) * edges(st, 0.1, 0.003, 0.03)
for k, t in enumerate(w[1] for h in TL['headlines'] for l in h['lines'] for w in l if w[1] >= 0): place(sfx, pop(k), t, 0.42)

def whoosh(dur):
    n, st = seg(dur); k = st / dur; x = noise(n); out = np.zeros(n)
    for i, (lo, hi) in enumerate([(180, 450), (450, 1000), (1000, 2200), (2200, 4500)]): out += (1 - 0.13 * i) * bp(x, lo, hi) * np.clip(1 - np.abs(np.sin(np.pi * k) * 2.6 - i), 0, 1)
    return out * np.sin(np.pi * k) ** 2
for t in TL['wipes']:   # loudest as the wipe crosses the middle
    w = whoosh(0.7) * (1.5 if t in (TL['wipes'][0], T_CITY) else 1.1); p = (np.linspace(-0.7, 0.7, len(w)) + 1) * np.pi / 4; i = int((t - 0.35) * SR)
    sfx[0, i:i + len(w)] += w * np.cos(p) * 0.6; sfx[1, i:i + len(w)] += w * np.sin(p) * 0.6

# calendar: same clock as year() in core.js, one tick per step of years, a bell when it lands
y = np.full(N, float(YR[0][2]))
for a, z, v in YR[1:]: y = np.where(tt < a, y, y + (v - y) * esin(prog(tt, a, z)))
def tick(f):   # escapement: a dry click with a small wooden body
    _, st = seg(0.045); return (np.sin(TAU * f * st) * np.exp(-st * 170) + 0.5 * np.sin(TAU * f * 0.37 * st) * np.exp(-st * 90)) * edges(st, 0.045, 0.0015, 0.012)
j = 0
for (a, z, v), step, f, g in zip(YR[1:], (40, 12, 8, 8), (1500, 1650, 1650, 1150), (0.36, 0.30, 0.26, 0.22)):
    for i in np.flatnonzero((np.diff(np.floor(np.abs(y - v) / step + 1e-6)) != 0) & (tt[1:] > a) & (tt[1:] <= z + 0.01)): place(sfx, tick(f * (1.14 if j % 2 else 1)), (i + 1) / SR, g, 0.2 * (-1) ** j); j += 1
for (a, z, v), m, g in zip(YR[1:4], (81, 83, 86), (0.30, 0.26, 0.24)): place(sfx, bell(m, 1.2), z, g)

# lake: slow lapping, a few drops
def lap(d): n, st = seg(d); k = st / d; return (bp(noise(n), 200, 700) * 0.8 + bp(noise(n), 700, 2200) * np.clip(k * 2 - 0.4, 0, 1) * 0.45) * np.sin(np.pi * k ** 0.8) ** 2
for t, d, g in ((7.75, 1.9, 0.17), (9.3, 1.9, 0.15), (10.2, 1.5, 0.2), (11.4, 1.8, 0.15), (12.3, 1.3, 0.12)):
    for p in (-0.7, 0.7): place(sfx, lap(d), t + 0.06 * p, 1.6 * g, p)
def drop(f, d=0.09): _, st = seg(d); return sweep(f * (1 + 1.1 * (st / d) ** 1.5)) * np.exp(-st * 3.4 / d) * edges(st, d, 0.005, d * 0.3)
for t in (7.95, 8.05, 9.02, 9.86, 10.6, 10.68, 10.83, 11.7, 12.62, 12.94): place(sfx, drop(rng.uniform(420, 900)), t, 0.32, rng.uniform(-0.7, 0.7))

# eagle: seven soft wing beats, slowing as it lands
t = 13.12
for k in range(7):
    d = 0.11 + 0.008 * k; n, st = seg(d); place(sfx, (bp(noise(n), 160, 520) + 0.45 * bp(noise(n), 520, 1500)) * np.sin(np.pi * (st / d) ** 0.6) ** 2, t, 0.62 * (0.55 + 0.45 * np.sin(np.pi * (k + 1) / 8)), -0.5 + 0.12 * k); t += 0.088 + 0.009 * k

# building: stone and timber taps, thickest in the middle of cityGrow
g0, g1 = TL['cityGrow']
for u in np.sort(rng.random(46)):
    t = g0 + (g1 - g0) * np.arccos(1 - 2 * (0.04 + 0.92 * u)) / np.pi; place(sfx, knock(rng.uniform(330, 900), rng.uniform(32, 60)), t, 0.2 * rng.uniform(0.4, 1), rng.uniform(-0.8, 0.8))

# the fall: a fire a long way off, a slow rumble, one deep hit as the year lands
f0, f1 = TL['fall']; fire = bus()
for u in rng.random(120):
    d = rng.uniform(0.012, 0.04); n, st = seg(d); f = rng.uniform(500, 1900); place(fire, (0.6 * np.sin(TAU * f * st) + bp(noise(n), f * 0.7, f * 1.6)) * np.exp(-st * 4.5 / d) * edges(st, d, 0.0015, 0.008), f0 + 0.1 + (T_NOW - f0 - 0.25) * u, 0.34 * rng.uniform(0.25, 1) ** 1.5, rng.uniform(-0.7, 0.7))
for c in (0, 1): fire[c] += bp(noise(N), 110, 420) * (0.6 + 0.4 * np.sin(TAU * 0.9 * tt + 2 * c) * np.sin(TAU * 2.3 * tt + c)) * 0.16 * np.minimum(prog(tt, f0, f0 + 0.6), 1 - prog(tt, T_NOW - 0.35, T_NOW + 0.05))
sfx += lp(fire, 2600)
n, st = seg(1.5); place(hits, (sweep(46 + 90 * np.exp(-st * 15)) * np.exp(-st * 3) * 1.2 + 0.5 * np.sin(TAU * 110 * st) * np.exp(-st * 4) + bp(noise(n), 60, 340) * np.exp(-st * 5) * 1.3) * edges(st, 1.5, 0.003, 0.7), YR[4][1], 1.2)

# bicycle bell in the pause after "Oxford?": two thumb strokes
def ring():
    d = 0.34; _, st = seg(d); s = np.zeros(len(st))
    for h in range(5): x = np.maximum(st - h * 0.034, 0); s += (np.sin(TAU * 2090 * x) + 0.5 * np.sin(TAU * 2127 * x) + 0.25 * np.sin(TAU * 3480 * x)) * np.exp(-x * 15) * prog(st, h * 0.034, h * 0.034 + 0.002) * (0.7 + 0.3 * (h % 2))
    return s * edges(st, d, 0.003, 0.12)
bike = next(w['t1'] for w in VO[-1]['words'] if w['w'].startswith('Oxford'))
place(sfx, ring(), bike - 0.02, 0.13, 0.45); place(sfx, ring(), bike + 0.19, 0.10, 0.6)

for k, m in enumerate([81, 86, 90, 93]): place(sfx, bell(m, 1.3, 0.9), TL['chime'] + k * 0.08, 0.20, -0.45 + 0.3 * k)
sfx, hits = reverb(sfx, 1.0, 0.16), reverb(hits, 1.6, 0.16)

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
