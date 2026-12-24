"""The animal that poops cubes: synthesize music + SFX from timeline.json and mix them under the VO lines.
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
rng = np.random.default_rng(2019)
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

# ================= MUSIC: a D minor prowl. The whole piece runs on the gut's clock: squeeze() in core.js peaks on every even beat =================
wet, dry = bus(), bus()
SC, CU, HZ = TL['scenes'], TL['cues'], TL['squeezeHz']; q = 0.5 / HZ
at = lambda k: (k + 0.5) * q + 0.10 * q * np.sin(np.pi * (k % 1)) ** 2   # time of beat k; off-beats swing
beat = lambda t: t / q - 0.5
K_MEET, K_GUT, K_ROCKS, K_AWARD = (int(round(beat(SC[k][0]))) for k in ('meet', 'gut', 'rocks', 'award')); K_END = int(np.ceil(beat(VEND + 0.35)))   # the last chord waits for the voice
Dm, Gm, A7, Bb, Eb = [38, 57, 62, 65], [43, 58, 62, 67], [45, 55, 61, 64], [46, 58, 62, 65], [39, 58, 63, 67]
CHORDS = {}   # beat -> chord
def lay(k0, k1, seq):   # one chord every two beats, the last one holds
    for k in range(k0, k1): CHORDS[k] = seq[min((k - k0) // 2, len(seq) - 1)]
lay(-1, K_MEET, [Dm, Dm, A7]); lay(K_MEET, K_GUT, [Dm, Gm, A7]); lay(K_GUT, K_ROCKS, [Dm, Dm, Eb, Dm, Bb, A7]); lay(K_ROCKS, K_AWARD, [Dm, Gm, Eb, Bb, A7])

place(wet, pizz(57, 0.4), 0.0, 0.2, 0.3); place(dry, bass(45, 0.4), 0.0, 0.38)
for k in range(0, K_AWARD):   # tiptoe: bass on the beat, pizzicato off it, a woodblock now and then
    ch = CHORDS[k]; soft = 0.75 if K_GUT <= k < K_ROCKS else 1.0
    place(dry, bass(ch[0] + (7 if k % 2 else 0) - (12 if k % 2 and ch[0] > 42 else 0)), at(k), 0.40 * soft)
    for j, m in enumerate(ch[1:]): place(wet, pizz(m, 0.3), at(k + 0.5), 0.15 * soft, -0.5 + 0.5 * j)
    place(dry, knock(740 if k % 2 else 590), at(k + 0.5), 0.085, 0.5); place(dry, shaker(), at(k + 0.5), 0.030, -0.4)
    if k % 4 == 3:
        for o, f in ((0.25, 590), (0.75, 880)): place(dry, knock(f), at(k + o), 0.075, 0.5 - o)

def lead(k0, notes, limit, g=0.30):   # (beat, note, length in beats)
    for b, m, d in notes:
        if b < limit: place(wet, bassoon(m, d * q * 0.92, -1.0 if d > 0.7 else 0), at(k0 + b), g, -0.12); place(wet, pizz(m + 12, 0.35), at(k0 + b), 0.10, 0.35)
lead(-1, [(0.5, 45, .4), (1, 50, .5), (1.5, 53, .5), (2, 57, .4), (2.5, 56, .5), (3, 57, .9), (4, 51, .5), (4.5, 53, .4), (5, 49, .8)], K_MEET + 1)
lead(K_MEET, [(0, 50, .4), (0.5, 53, .4), (1, 56, .5), (1.5, 57, .4), (2, 58, .5), (2.5, 55, .4), (3, 50, .9), (4, 49, .4), (4.5, 52, .4), (5, 55, .5), (5.5, 49, .4)], K_GUT - K_MEET)
lead(K_ROCKS, [(0, 50, .5), (0.5, 57, .4), (1, 56, .5), (1.5, 53, .4), (2, 55, .9), (3, 58, .4), (3.5, 55, .4), (4, 51, .5), (4.5, 55, .4), (5, 58, .8), (6, 57, .4), (6.5, 53, .4), (7, 50, .4), (7.5, 46, .4), (8, 45, .8)], K_AWARD - K_ROCKS)
wide(wet, [50, 57, 62], at(K_GUT) + 0.3, 0, 0.12, att=0.1, rel=0.6, harm=4); wide(wet, [50, 58, 62, 67], (K_AWARD - K_ROCKS) * q, at(K_ROCKS), 0.12, att=0.5, rel=0.5, harm=4)

# --- the gut: a rubber bass that yawns open on every squeeze and answers in between; the melody only peeps in
def rubber(m, dur, open_=1.0, bend=5):   # clean elastic 'wow': partials lit by one formant that opens and closes, pitch gives and springs back
    _, st = seg(dur); k = st / dur; f = mtof(m) * 2 ** (bend * (np.exp(-st * 11) - 0.35 * np.sin(np.pi * k) ** 2) / 12); ph = TAU * np.cumsum(f) / SR; mouth = 220 + 900 * open_ * np.sin(np.pi * k ** 0.75) ** 2
    return (sum(np.sin(h * ph) / h ** 0.7 * (0.12 + np.exp(-((h * f - mouth) / (150 + 0.25 * mouth)) ** 2)) for h in range(1, 18)) * 0.7 + 0.7 * np.sin(ph)) * edges(st, dur, 0.02, 0.10) * np.exp(-1.2 * k)
def squelch(d=0.26, f=1.0):   # a small wet gulp and a bubble closing over it
    n, st = seg(d); k = st / d; u = np.clip(k * 1.8 - 0.6, 0, 1)
    return sweep(f * (260 + 420 * k ** 2)) * np.sin(np.pi * k ** 0.5) ** 2 * 0.8 + 0.5 * sweep(f * (420 + 700 * u ** 1.5)) * np.sin(np.pi * u) ** 2 + 0.22 * air(n, 450, 1500) * np.sin(np.pi * k) ** 2 * (0.5 + 0.5 * np.sin(TAU * 31 * st))
gut = bus()
for k in range(K_GUT, K_ROCKS):
    m = CHORDS[k][0]
    if k % 2 == 0:   # the squeeze, and its wave travelling left to right
        place(gut, rubber(m, 0.62, 1.0, 5), at(k) - 0.09, 0.40); place(gut, squelch(0.28, 1.0), at(k) - 0.10, 0.40, -0.45); place(gut, squelch(0.2, 1.35), at(k + 0.5), 0.24, 0.05); place(gut, squelch(0.17, 1.7), at(k + 1), 0.15, 0.5)
    else: place(gut, rubber(m + 7, 0.3, 0.6, -4), at(k), 0.24, 0.2); place(gut, rubber(m + 12, 0.24, 0.8, 3), at(k + 0.5), 0.20, -0.2)
wet += gut
lead(K_GUT, [(2.5, 62, .3), (3, 63, .3), (3.5, 60, .4), (6.5, 56, .3), (7, 57, .5)], K_ROCKS - K_GUT, 0.17)

# --- a tiny triumph: trumpets and pizzicato in D major, a pompous pause, and one last tiptoe home
D, G, A, Em = [38, 57, 62, 66], [43, 59, 62, 67], [45, 57, 61, 64], [40, 59, 64, 67]; L = K_END - K_AWARD
for b, m, d, under in [(0, 62, .22, 57), (0.25, 62, .2, 57), (0.5, 66, .4, 62), (1, 69, .9, 66), (2, 71, .4, 67), (2.5, 67, .4, 62), (3, 69, .45, 64), (3.5, 73, .4, 69), (4, 74, 1.1, 69), (5.25, 71, .2, 67), (5.5, 74, .4, 67), (6, 69, .4, 64), (6.5, 73, .35, 67)]:
    if b < L: place(wet, brass(m, d * q), at(K_AWARD + b), 0.24, -0.25); place(wet, brass(under, d * q), at(K_AWARD + b), 0.16, 0.3)
for b in range(L):
    k = K_AWARD + b; ch = [D, D, G, A, D, Em, A][min(b, 6)]; place(dry, bass(ch[0]), at(k), 0.42)
    for j, m in enumerate(ch[1:]): place(wet, pizz(m + 12, 0.3), at(k + 0.5), 0.12, -0.5 + 0.5 * j)
    place(wet, bassoon(ch[0] + 12, 0.42 * q), at(k), 0.18, -0.1); place(dry, knock(740 if b % 2 else 590), at(k + 0.5), 0.08, 0.5); place(dry, shaker(), at(k + 0.5), 0.04, -0.4)
for u in range(6): place(dry, shaker(0.05), at(K_AWARD) - (6 - u) * 0.06, 0.02 + 0.012 * u, 0.2 * (-1) ** u)
T = at(K_END); wide(wet, [50, 57, 62, 66, 69], 1.4, T, 0.20, att=0.03, rel=1.0, harm=5); place(dry, bass(38, 0.9), T, 0.46)
for j, m in enumerate((62, 66, 69, 74)): place(wet, brass(m, 0.5), T, 0.13, -0.5 + 0.33 * j); place(wet, pizz(m + 12, 0.7), T + 0.02 * j, 0.16, 0.5 - 0.33 * j)
for o, m, d in ((0.40, 57, 0.13), (0.55, 56, 0.13), (0.70, 57, 0.2), (1.0, 50, 0.32)): place(wet, bassoon(m, d), T + o, 0.28, -0.1)
place(dry, bass(38, 0.5), T + 1.0, 0.36); place(wet, pizz(74, 0.4), T + 1.0, 0.2, 0.3); place(dry, knock(590), T + 1.0, 0.12, 0.4)
music = hp(reverb(wet, 1.2, 0.22) + dry, 38) * 1.35

# ================= SFX =================
sfx, hits = bus(), bus()   # hits = the stone and the applause, which push the music down a little
# crickets: faint, outdoors only
night = np.maximum(env(-1, -0.5, SC['gut'][0] - 0.4, SC['gut'][0] + 0.1), env(SC['rocks'][0] - 0.2, SC['rocks'][0] + 0.5, 28.6, 29.4)); crick = bus()
for f, per, g, p, t in ((3650, 0.83, 1.0, -0.8, 0.12), (4050, 1.07, 0.8, 0.75, 0.55), (3350, 1.41, 0.6, 0.2, 0.9)):
    while t < 29.4:
        for j in range(3): d = 0.032; _, st = seg(d); place(crick, np.sin(TAU * f * st) * np.sin(np.pi * st / d) ** 2, t + 0.043 * j, 0.080 * g, p)
        t += per * rng.uniform(0.92, 1.12)
sfx += crick * night

# waddle: padded feet on the half beats, a second foot just behind
def paw(f): n, st = seg(0.15); return (sweep(f * (1 + 0.8 * np.exp(-st * 50))) * np.exp(-st * 26) + 0.30 * air(n, 260, 900) * np.exp(-st * 38) + 0.10 * air(n, 1200, 2800) * np.exp(-((st - 0.03) / 0.02) ** 2)) * edges(st, 0.15, 0.005, 0.05)
a, z = CU['walk']; k = np.ceil(beat(a) * 2) / 2
while at(k) < z: s = int(round(k * 2)) % 2; place(sfx, paw(96 if s else 112), at(k), 0.65, -0.35 if s else 0.35); place(sfx, paw(135), at(k) + 0.11, 0.28, 0.2 if s else -0.2); k += 0.5

# cubes: one comic pop each and a small landing, every one a little higher
def cork(f): _, st = seg(0.13); return (sweep(f * (0.55 + 0.75 * (1 - np.exp(-st * 55)))) * np.exp(-st * 24) + 0.35 * np.sin(TAU * 2.1 * f * st) * np.exp(-st * 60)) * edges(st, 0.13, 0.003, 0.04)
a, z = CU['drop']; CUBES = 7
for j in range(CUBES): t = a + (z - a) * j / CUBES; place(sfx, cork(330 * 2 ** ((0, 2, 4, 5, 7, 9, 11)[j % 7] / 12)), t, 0.50, 0.25 * (-1) ** j); place(sfx, knock(400 + 22 * j, 45), t + 0.15, 0.26, 0.25 * (-1) ** j)
def tick(f):
    _, st = seg(0.03); return np.sin(TAU * f * st) * np.exp(-st * 170) * edges(st, 0.03, 0.0015, 0.01)
a, z = CU['count']; last = 0
for j in range(1, 26):   # same ease-out as the number on screen
    t = a + (z - a) * (1 - (1 - j / 25) ** (1 / 3))
    if t - last > 0.03: place(sfx, tick(1250 * (1.12 if j % 2 else 1) + 14 * j), t, 0.26, 0.25 * (-1) ** j); last = t
place(sfx, bell(81, 1.0, 1.3), z, 0.18)

# stiff: three dry taps; stretchy: a band pulled long, then let go
for o, f in ((0, 520), (0.13, 520), (0.26, 690)): place(sfx, knock(f, 55), CU['stiff'][0] + o, 0.42, -0.45)
d = 0.55; _, st = seg(d); f = 150 * 2 ** (1.5 * np.sin(np.pi * st / d * 0.62) ** 2); place(sfx, (sweep(f) + 0.45 * sweep(2 * f) + 0.2 * sweep(3 * f)) * (0.8 + 0.2 * np.sin(TAU * 19 * st)) * edges(st, d, 0.06, 0.1), CU['stretchy'][0] - 0.02, 0.30, 0.45)
_, st = seg(0.4); place(sfx, sweep(210 * (1 + 0.16 * np.sin(TAU * 13 * st) * np.exp(-st * 9))) * np.exp(-st * 10) * edges(st, 0.4, 0.004, 0.1), CU['stretchy'][0] + 0.53, 0.32, 0.45)
# corners form: crisp blocks click into place on every beat, climbing
a, z = CU['form']; k = int(np.ceil(beat(a))); j = 0
while at(k) < z + 0.05:
    for o in (0, 0.09): place(sfx, knock(430 * 2 ** (j / 12) * (1 + 0.5 * (o > 0)), 42), at(k) + 0.05 + o, 0.55, 0.4 * (-1) ** j)
    k += 1; j += 1

# rocks: something heavy is dragged half a turn, then a round one rattles away and slows down
a, z = CU['roll']; d = 0.75; n, st = seg(d); k = st / d; grit = 0.35 + 0.65 * np.clip(lp(np.abs(noise(n)), 34, 1) * 3 - 1.4, 0, 1.6)
place(hits, (0.55 * air(n, 130, 420) + 0.4 * air(n, 380, 1200) * grit + 0.12 * air(n, 1200, 2600) * grit) * np.sin(np.pi * k ** 0.7) ** 1.5 * (0.8 + 0.2 * np.sin(TAU * 23 * st)), a - 0.05, 0.30, -0.35); place(hits, knock(165, 26), a + 0.62, 0.42, -0.35)
t = a + 0.35; gap = 0.055; j = 0
while t < z:
    u = (t - a) / (z - a); place(hits, knock(rng.uniform(250, 390) * (1 + 0.25 * (j % 3 == 0)), 40), t, (0.30 if j % 3 == 0 else 0.17) * np.sin(np.pi * (0.12 + 0.86 * u)) ** 0.7, -0.5 + 1.2 * u); t += gap; gap *= 1.065; j += 1
place(hits, knock(210, 24), z + 0.03, 0.34, 0.6)

# award: a sprinkle of small hands
a, z = CU['award']; t = a - 0.1
while t < z + 1.3:
    n, st = seg(0.07); f = rng.uniform(700, 1500); place(hits, air(n, f, f * 1.9) * np.exp(-st * 70) * edges(st, 0.07, 0.002, 0.02), t, 0.10 * rng.uniform(0.4, 1), rng.uniform(-0.9, 0.9))
    t += rng.exponential(1 / np.interp(t, [a - 0.1, a + 0.5, z, z + 1.3], [8, 60, 48, 5]))

def pop(k):
    _, st = seg(0.1); return sweep(420 + 40 * (k % 5) + 480 * np.exp(-st * 70)) * np.exp(-st * 45) * edges(st, 0.1, 0.003, 0.03)
for k, t in enumerate(w[1] for h in TL['headlines'] for l in h['lines'] for w in l if w[1] >= 0): place(sfx, pop(k), t, 0.42)

def whoosh(dur):
    n, st = seg(dur); k = st / dur; x = noise(n); out = np.zeros(n)
    for i, (lo, hi) in enumerate([(180, 450), (450, 1000), (1000, 2200), (2200, 4500)]): out += (1 - 0.13 * i) * bp(x, lo, hi) * np.clip(1 - np.abs(np.sin(np.pi * k) * 2.6 - i), 0, 1)
    return out * np.sin(np.pi * k) ** 2
for t in TL['wipes']:   # loudest as the wipe crosses the middle
    w = lp(whoosh(0.7), 3200); p = (np.linspace(-0.7, 0.7, len(w)) + 1) * np.pi / 4; place(sfx, np.stack([w * np.cos(p), w * np.sin(p)]), t - 0.35, 1.3)

for k, m in enumerate([78, 81, 86, 90]): place(sfx, bell(m, 1.3, 0.9), TL['chime'] + k * 0.08, 0.20, -0.45 + 0.3 * k)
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
sf.write(sys.argv[2], ((voice + bed) * scale).T, SR, subtype='PCM_24')
if len(sys.argv) > 3:
    os.makedirs(sys.argv[3], exist_ok=True)
    for name, x in (('voice', voice), ('bed', bed)): sf.write(os.path.join(sys.argv[3], name + '.wav'), (x * scale).T, SR, subtype='PCM_24')
print('wrote', sys.argv[2])
if os.environ.get('MIX_DEBUG'): np.savez(os.environ['MIX_DEBUG'], music=music.astype(np.float32), sfx=sfx.astype(np.float32), hits=hits.astype(np.float32), lg=lg, duck=duck, push=push)   # unducked parts, for level checks
