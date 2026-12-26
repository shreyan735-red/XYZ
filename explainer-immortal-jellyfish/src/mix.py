"""The immortal jellyfish: synthesize music + SFX from timeline.json and mix them under the VO lines.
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
rng = np.random.default_rng(4500)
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

# ================= MUSIC: shimmering underwater waltz-free groove at 104 bpm; warm D major, sinking to B minor, a sunny leaf, home again =================
wet, dry = bus(), bus()
SC, CU = TL['scenes'], TL['cues']; q = 60 / 104.0; T0 = 0.02
at = lambda k: T0 + k * q
D_, Bm, G, A_, Em, Fs, C_ = [38, 62, 66, 69], [35, 59, 62, 66], [43, 59, 62, 67], [33, 57, 61, 64], [40, 59, 64, 67], [42, 57, 61, 66], [36, 60, 64, 67]
PARTS = [(0, [D_, Bm, G, A_]), (SC['floor'][0], [Bm, G, Em, Fs]), (11.9, [G, D_, Em, A_]), (SC['day'][0], [C_, G, C_, G]), (SC['reef'][0], [Bm, Em, Fs, Bm]), (SC['wheel'][0] - 0.1, [G, A_, Bm, D_]), (24.55, [D_, G, D_, D_])]
def chord(t): s, seq = [p for p in PARTS if p[0] <= t + 0.05][-1]; return seq[int((t + 0.05 - s) / q) // 2 % len(seq)]
def kick():
    _, st = seg(0.26); return sweep(54 + 90 * np.exp(-st * 40)) * np.exp(-st * 13) * edges(st, 0.26, 0.004, 0.07)
def drop(m, d=0.22):   # water-drop pluck: pitch flicks upwards
    _, st = seg(d); f = mtof(m) * (1 + 0.55 * np.exp(-st * 60) * -1 + 0.0); return sweep(f) * np.exp(-st * 16) * edges(st, d, 0.003, 0.05)
def glass(m, dur=0.9):   # soft glassy key
    _, st = seg(dur); f = mtof(m); return (np.sin(TAU * f * st) + 0.30 * np.sin(TAU * 2.005 * f * st) * np.exp(-st * 4) + 0.12 * np.sin(TAU * 4.01 * f * st) * np.exp(-st * 9)) * np.exp(-st * 4.2) * edges(st, dur, 0.005, 0.15)
KEND = int((25.6 - T0) / q)
for k in range(KEND):
    t = at(k); ch = chord(t); sunny = SC['day'][0] <= t < SC['reef'][0] - .1; sink = SC['floor'][0] <= t < 11.8; big = t >= SC['wheel'][0] - .1
    place(dry, bass(ch[0] + (12 if ch[0] < 36 else 0) + (0, 7)[k % 2], 0.55), t, 0.42)
    if not sink: place(dry, kick(), t, 0.40 if k % 2 == 0 else 0.20)
    if not sink:
        for o in (0, 0.5): place(dry, shaker(0.06), at(k + o), 0.05 if o else 0.022, -0.35)
    tones = [ch[1] + 12, ch[2] + 12, ch[3] + 12, ch[1] + 24]
    for j, o in enumerate((0, .25, .5, .75) if not sink else (0, .5)):
        n_ = tones[(k * 3 + j * (1 if not sink else 2)) % 4]
        place(wet, (pizz(n_, 0.32) if sunny else glass(n_, 0.8)), at(k + o), 0.12 if big or t < 3.4 else 0.095, 0.6 * np.sin(k * 1.3 + j * 1.7))
edgesP = [(0, 7.2), (7.1, 12.0), (11.9, 17.0), (16.9, 20.0), (19.9, 22.2), (22.1, 25.9)]
for i in range(0, KEND, 2):
    t = at(i); wide(wet, chord(t)[1:], 2 * q + 0.45, t, 0.15 if t < 7 or t > 22 else 0.17, att=0.25, rel=0.45, harm=4)
for t, m, d in ((3.6, 78, .5), (3.6 + q, 81, .5), (3.6 + 2 * q, 86, 1.2), (12.1, 74, .4), (12.6, 78, .4), (13.1, 81, 1.0), (24.6, 78, .4), (24.6 + q / 2, 81, .4), (24.6 + q, 86, 1.4)): place(wet, bell(m, 1.4, 1.2), t, 0.10, 0.3)
TE = at(KEND)
for k, m in enumerate((62, 66, 69, 74, 81)): place(wet, glass(m, 1.2), TE + 0.03 * k, 0.17, -0.5 + 0.25 * k)
place(dry, bass(38, 0.9), TE, 0.46)
music = hp(reverb(wet, 1.8, 0.32) + dry, 38) * 1.35

# ================= SFX =================
sfx, hits = bus(), bus()   # hits push the music down a little
def thump(f=70, d=0.35):
    n, st = seg(d); return (sweep(f * (1 + 1.2 * np.exp(-st * 35))) * np.exp(-st * 11) + 0.3 * air(n, 150, 700) * np.exp(-st * 30)) * edges(st, d, 0.003, 0.08)
def rush(d, lo=250, hi=2400, peak=0.7):
    n, st = seg(d); k = st / d; e = np.where(k < peak, (k / peak) ** 2, ((1 - k) / (1 - peak)) ** 1.3); return (air(n, lo, hi * 0.5) + 0.5 * air(n, hi * 0.5, hi) * k) * e
def bub(f=500, d=0.09):   # one bubble: a short rising chirp
    n, st = seg(d); return sweep(f * (1 + 1.1 * st / d)) * np.sin(np.pi * st / d) ** 1.4
def bubbles(a, z, n, g, lo=350, hi=1100):
    for i in range(n): place(sfx, bub(lo * (hi / lo) ** rng.random(), 0.05 + 0.06 * rng.random()), a + (z - a) * (i + rng.random()) / n, g * (0.4 + 0.6 * rng.random()), rng.uniform(-0.8, 0.8))
def sparkle(a, z, n, g, base=86):
    for i in range(n): place(sfx, bell(base + int(rng.choice([0, 3, 5, 8, 12])), 0.5, 2.2), a + (z - a) * (i + rng.random()) / n, g * (0.5 + 0.5 * rng.random()), rng.uniform(-0.9, 0.9))
bubbles(0.0, 26.6, 60, 0.05)
place(sfx, rush(0.7, 300, 2600, 0.12), 0.0, 0.14); sparkle(0.0, 0.7, 7, 0.07)
for i in range(16):   # the clock ticks, then races backwards
    t = 0.3 + 0.36 * i
    if t < CU['rewind'][0]: place(sfx, knock(1500 if i % 2 else 1150, 70), t, 0.13, 0.3 if i % 2 else -0.3)
a, z = CU['rewind']
for i in range(22): k = (i + .5) / 22; place(sfx, knock(1000 + 700 * k, 80), a + (z - a) * (0.5 - 0.5 * np.cos(np.pi * k) if k < 1 else 1), 0.16 * np.sin(np.pi * k) + .05, 0.7 * np.sin(i))
n, st = seg(0.75); place(sfx, sweep(1100 * np.exp(-st * 1.9)) * np.sin(np.pi * st / 0.75) ** 2, a, 0.10); place(hits, thump(80, 0.4), 2.72, 0.5); sparkle(2.6, 3.2, 12, 0.10)
place(sfx, rush(0.8, 200, 1800, 0.6), CU['pull'][0], 0.20); place(hits, thump(60, 0.5), 6.0, 0.5); place(sfx, bell(81, 0.9, 1.6), 6.2, 0.10)
place(sfx, rush(0.65, 200, 2200, 0.55), CU['push'][0] - .05, 0.26)
n, st = seg(2.6); place(sfx, sweep(420 * np.exp(-st * 0.45)) * np.sin(np.pi * st / 2.6) ** 2, 7.6, 0.07); place(sfx, air(n, 120, 500) * np.sin(np.pi * st / 2.6) ** 2, 7.5, 0.05)
n, st = seg(0.95); place(sfx, sweep(700 * np.exp(-st * 1.4) * (1 + 0.05 * np.sin(TAU * 11 * st))) * np.sin(np.pi * st / 0.95) ** 1.5, CU['shrink'][0], 0.11); place(hits, thump(90, 0.3), 10.86, 0.55); place(sfx, bub(300, 0.16), 10.88, 0.35)
bubbles(12.0, 14.2, 26, 0.16, 300, 900); n, st = seg(2.0); place(sfx, sweep(220 * 2 ** (1.3 * st / 2.0)) * np.sin(np.pi * st / 2.0) ** 2, 12.05, 0.07)
for i, h in enumerate((12.75, 13.0, 13.2, 13.45, 13.65, 13.85, 14.0)): place(sfx, drop(74 + (0, 4, 7, 9, 12, 16, 19)[i]), h, 0.16, -0.6 + 0.2 * i)
for i in range(9): place(sfx, bub(420 + 45 * i, 0.10), 14.6 + 0.05 * i, 0.12, -0.6 + 0.15 * i); place(sfx, bub(650 + 60 * i, 0.09), 15.36 + 0.055 * i, 0.34, 0.6 - 0.15 * i); place(sfx, bell(81 + (0, 2, 5, 7, 9, 12, 14, 17, 19)[i], 0.7, 1.8), 15.38 + 0.055 * i, 0.07, -0.6 + 0.15 * i)
place(sfx, rush(0.55, 300, 3000, 0.6), CU['iris1'][0] - .1, 0.24); sparkle(17.0, 17.7, 8, 0.07, 88)
for i in range(9): place(sfx, rush(0.12, 250, 1000, 0.4), 17.15 + 0.11 * i, 0.10, 0.4 * (-1) ** i)   # wing beats
a, z = CU['morph']; n, st = seg(z - a); place(sfx, sweep(300 * 2 ** (1.6 * st / (z - a)) * (1 + .03 * np.sin(TAU * 14 * st))) * np.sin(np.pi * st / (z - a)) ** 1.5, a, 0.12); place(hits, thump(85, 0.35), z, 0.65); sparkle(z - .1, z + .5, 10, 0.09, 88)
for i in range(6): place(sfx, knock(420 + 60 * (i % 2), 60), 19.05 + 0.12 * i, 0.10, -0.2 + .1 * i)   # little feet
place(sfx, rush(0.5, 300, 2600, 0.6), CU['iris2'][0] - .08, 0.24)
place(sfx, rush(0.6, 120, 900, 0.8), 20.02, 0.24, 0.6); place(hits, knock(190, 26), 20.66, 1.0); place(hits, thump(70, 0.4), 20.66, 0.9); place(sfx, rush(0.6, 200, 1800, 0.3), 20.7, 0.26, -0.4); bubbles(20.65, 21.3, 16, 0.22, 400, 1400)
n, st = seg(0.7); place(sfx, sweep(520 * np.exp(-st * 0.9) * (1 + 0.05 * np.sin(TAU * 7 * st))) * np.sin(np.pi * st / 0.7) ** 1.3, 21.1, 0.12, -0.4)
a, z = CU['spin']
for i in range(24): k = i / 24; place(sfx, bell((74, 78, 81, 86, 90, 93)[i % 6], 0.4, 2.6), a + 0.25 + (z - a - .3) * (0.35 * k + 0.65 * (1 - (1 - k) ** 1.8)), 0.06 + 0.04 * k, 0.7 * np.sin(i * 1.05))
place(sfx, rush(1.2, 250, 2600, 0.8), 23.3, 0.14); place(hits, thump(58, 0.7), 24.95, 0.8); sparkle(24.8, 25.7, 14, 0.09)
def pop(k):
    _, st = seg(0.1); return sweep(420 + 40 * (k % 5) + 480 * np.exp(-st * 70)) * np.exp(-st * 45) * edges(st, 0.1, 0.003, 0.03)
for k, t in enumerate(w[1] for h in TL['headlines'] for l in h['lines'] for w in l if w[1] >= 0): place(sfx, pop(k), t, 0.28)
def whoosh(dur):
    n, st = seg(dur); k = st / dur; x = noise(n); out = np.zeros(n)
    for i, (lo, hi) in enumerate([(180, 450), (450, 1000), (1000, 2200), (2200, 4500)]): out += (1 - 0.13 * i) * bp(x, lo, hi) * np.clip(1 - np.abs(np.sin(np.pi * k) * 2.6 - i), 0, 1)
    return out * np.sin(np.pi * k) ** 2
for t in TL['wipes']:
    w = lp(whoosh(0.7), 2600); p = (np.linspace(-0.5, 0.5, len(w)) + 1) * np.pi / 4; place(sfx, np.stack([w * np.cos(p), w * np.sin(p)]), t - 0.35, 1.0); bubbles(t - 0.25, t + 0.4, 24, 0.26, 350, 1500)
for k, m in enumerate([81, 86, 90, 93]): place(sfx, bell(m, 1.3, 0.9), TL['chime'] + k * 0.08, 0.18, -0.45 + 0.3 * k)
sfx, hits = reverb(sfx, 1.2, 0.20), reverb(hits, 1.0, 0.16)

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
need = np.where((vr > ref * 10 ** (-14 / 20)) | (word & (vr > ref * 10 ** (-19 / 20))), vr * 10 ** (-11 / 20), 1e3)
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
