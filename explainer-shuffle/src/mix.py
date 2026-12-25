"""A shuffled deck makes history: synthesize music + SFX from timeline.json and mix them under the VO lines.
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
rng = np.random.default_rng(8067)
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

# ================= MUSIC: sly casino groove in A minor at 118 bpm; space for the cosmos, a bright A major home =================
wet, dry = bus(), bus()
SC, CU = TL['scenes'], TL['cues']; q = 60 / 118.0; T0 = 0.02
at = lambda k: T0 + (k + (0.10 if abs(k % 1 - 0.5) < 0.01 else 0)) * q   # off-beats swing
beat = lambda t: (t - T0) / q
Am, F, Dm, E7, C_, G, A_, D_ = [33, 57, 60, 64], [41, 57, 60, 65], [38, 57, 62, 65], [40, 56, 62, 64], [36, 55, 60, 64], [43, 55, 59, 62], [33, 57, 61, 64], [38, 57, 62, 66]
def chord(t):
    for z, seq in ((SC['earth'][0], [Am, Am, F, E7]), (SC['digits'][0], [Am, F, C_, G, F]), (SC['cosmos'][0], [Dm, F, Am, E7]), (SC['field'][0], [F, G, Am, C_]), (SC['deck'][0], [Dm, F, E7, E7]), (22.7, [Am, F, Dm, E7]), (99, [A_, D_, A_, E7])):
        if t < z: return seq
def at_chord(k):
    t = at(k); s = chord(t); starts = [0] + [SC[n][0] for n in ('earth', 'digits', 'cosmos', 'field', 'deck')] + [22.7]; k0 = int(round(beat(max(x for x in starts if x <= t + 0.01)))); return s[max(0, k - k0) // 2 % len(s)]
def snap():
    n, st = seg(0.12); return bp(noise(n), 1500, 3800) * np.exp(-st * 60) * edges(st, 0.12, 0.002, 0.04)
def kick():
    _, st = seg(0.24); return sweep(58 + 110 * np.exp(-st * 42)) * np.exp(-st * 15) * edges(st, 0.24, 0.003, 0.06)
def keys(m, dur):   # soft electric piano
    _, st = seg(dur); f = mtof(m); return (np.sin(TAU * f * st + 1.3 * np.exp(-st * 6) * np.sin(TAU * f * st)) + 0.18 * np.sin(TAU * 4 * f * st) * np.exp(-st * 14)) * np.exp(-st * 2.6) * edges(st, dur, 0.005, 0.08)
KEND = int(beat(25.2))
for k in range(0, KEND):
    t = at(k); ch = at_chord(k); field = SC['field'][0] <= t < SC['deck'][0]; big = t >= 22.7
    walk = ch[0] + (12 if ch[0] < 36 else 0) + (0, 7)[k % 2]; place(dry, bass(walk, 0.45), t, 0.44)
    if not field: place(dry, kick(), t, 0.42 if k % 2 == 0 else 0.22)
    if k % 2 and not field: place(wet, snap(), t, 0.22, 0.2)
    for o in (0, 0.5): place(dry, shaker(0.05), at(k + o), 0.045 if o else 0.025, -0.4)
    for j, m in enumerate(ch[1:]): place(wet, keys(m + (12 if big else 0), 0.34), at(k + 0.5), 0.13, -0.5 + 0.5 * j)
    if t < SC['earth'][0] or 8.2 <= t < 11.7 or SC['deck'][0] <= t:   # quick plucked runs, like cards ticking past
        for j, o in enumerate((0, 0.25, 0.5, 0.75)): place(wet, pizz(ch[1 + (k + j) % 3] + 12, 0.25), T0 + (k + o) * q, 0.10, 0.5 - 0.33 * j)
for a, z, ns, g in ((3.5, 8.3, [57, 64, 69, 72], .17), (11.7, 14.9, [53, 60, 65, 69], .15), (14.95, 16.6, [45, 57, 64, 71, 76], .26), (16.2, 19.6, [50, 57, 62, 65], .2), (22.7, 25.8, [57, 61, 64, 69], .16)): wide(wet, ns, z - a, a, g, att=0.25, rel=0.7, harm=5)
for b, m, d in ((0, 69, .5), (1.5, 72, .4), (2, 71, .5), (3, 64, .8), (4.5, 67, .4), (5, 69, .9)): place(wet, bell(m + 12, 1.0, 1.4), at(int(beat(3.8)) + b), 0.10, 0.3)
for k, m in enumerate((69, 73, 76, 81)): place(wet, brass(m - 12, 0.55), 22.75 + 0.012 * k, 0.20, -0.5 + 0.33 * k)
TE = at(KEND)
for k, m in enumerate((57, 61, 64, 69, 76)): place(wet, keys(m, 0.8), TE + 0.02 * k, 0.16, -0.5 + 0.25 * k)
place(dry, bass(45, 0.7), TE, 0.46)
music = hp(reverb(wet, 1.3, 0.24) + dry, 38) * 1.35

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
flutter(0.0, 0.5, 14, 0.5, 0.6, -0.6); place(sfx, rush(0.6, 300, 2600, 0.15), 0.0, 0.16)
flutter(*CU['gather'], 26, 0.42, -0.7, 0.7)
for r, b, s in (('riffle', 'bridge', 'square'), ('riffle2', 'bridge2', 'square2')):
    flutter(*CU[r], 52, 0.62, -0.35, 0.35, 0.25); a, z = CU[b]; flutter(a + 0.42 * (z - a), z, 48, 0.55, 0.3, -0.3, -0.2, 0.9); place(sfx, knock(210, 40), CU[s][1] - 0.05, 0.6); place(sfx, flick(0.7), CU[s][1] - 0.02, 0.6)
place(hits, thump(62, 0.5), 2.86, 0.8); place(sfx, bell(81, 1.2, 1.2), 2.9, 0.14)
flutter(3.24, 4.05, 40, 0.42, -0.6, 0.6, 0.5); place(sfx, rush(0.8, 300, 2800, 0.6), 3.2, 0.20)
flutter(4.95, 5.75, 36, 0.40, 0.7, -0.7, 0.2)
place(sfx, rush(0.6, 150, 1100, 0.7), 5.75, 0.20); place(sfx, bell(69, 1.4, 1.0), 6.05, 0.14)
for i in range(60): u = rng.random() ** 1.3; place(sfx, bell(88 + int(rng.choice([0, 3, 5, 8, 12])), 0.35, 3), 6.98 + 1.05 * u, 0.035 * (1.2 - u), rng.uniform(-0.9, 0.9))
place(sfx, rush(0.75, 300, 2400, 0.95), 8.25, 0.22); place(hits, thump(52, 0.7), CU['eight'][1] - 0.02, 1.0); place(sfx, bell(57, 1.4, 1.3), CU['eight'][1], 0.16)
a, z = 9.35, 10.75
for i in range(1, 68): t = a + (z - a) * i / 68; _, st = seg(0.05); place(sfx, np.sin(TAU * mtof(69 + (0, 3, 5, 7, 10)[i % 5] + 12 * (i // 34)) * st) * np.exp(-st * 90) * edges(st, 0.05, 0.002, 0.015), t, 0.15, 0.6 * np.sin(i * 0.65))
place(sfx, rush(0.6, 200, 2200, 0.8), 10.42, 0.22); place(hits, thump(66, 0.4), 10.93, 0.55)
for s in range(12, 15):   # everybody shuffles once a second
    for i in range(26): place(sfx, flick(0.9 + 0.5 * rng.random()), s - 0.27 + 0.28 + 0.36 * rng.random(), 0.20, rng.uniform(-1, 1))
    place(sfx, knock(900, 60), s - 0.02, 0.16, 0.3)
n, st = seg(0.75); place(hits, (sweep(900 * np.exp(-st * 3.2)) * 0.25 + 0.6 * air(n, 300, 1800)) * (st / 0.75) ** 2 * edges(st, 0.75, 0.05, 0.02), 14.17, 0.34)
place(hits, thump(40, 1.0), 14.93, 1.5); n, st = seg(1.3); place(hits, np.stack([air(n, 90, 900), air(n, 90, 900)]) * np.exp(-st * 3.2) * edges(st, 1.3, 0.004, 0.3), 14.93, 0.42)
flutter(CU['cover'][0], CU['cover'][1], 34, 0.34, -0.6, 0.6, 0.6)
for c, f in (('zoom1', 1.0), ('zoom2', 1.25)):
    a, z = CU[c]; d = z - a + 0.15; n, st = seg(d); place(hits, (0.7 * air(n, 150 * f, 1300 * f) + 0.35 * sweep(320 * f * np.exp(-st * 2.4))) * np.sin(np.pi * (st / d) ** 0.7) ** 1.5, a - 0.05, 0.34); place(sfx, bell(76 if c == 'zoom1' else 69, 1.0, 1.6), z, 0.12)
flutter(20.88, 21.9, 44, 0.32, 0.6, -0.6, 0.4); flutter(22.45, 22.78, 40, 0.42, -0.6, 0.0, 0.6)
place(hits, thump(55, 0.8), CU['helix'][0] * 0 + 22.78, 1.1); place(sfx, bell(81, 1.6, 0.8), 22.8, 0.16); place(sfx, bell(88, 1.6, 0.8), 22.86, 0.10)
flutter(23.4, 24.3, 14, 0.30, -0.7, 0.7); flutter(CU['burst'][0], 25.95, 30, 0.45, -0.2, 0.7, 0.3); place(sfx, rush(0.6, 300, 2600, 0.6), 25.35, 0.18)
def pop(k):
    _, st = seg(0.1); return sweep(420 + 40 * (k % 5) + 480 * np.exp(-st * 70)) * np.exp(-st * 45) * edges(st, 0.1, 0.003, 0.03)
for k, t in enumerate(w[1] for h in TL['headlines'] for l in h['lines'] for w in l if w[1] >= 0): place(sfx, pop(k), t, 0.34)
def whoosh(dur):
    n, st = seg(dur); k = st / dur; x = noise(n); out = np.zeros(n)
    for i, (lo, hi) in enumerate([(180, 450), (450, 1000), (1000, 2200), (2200, 4500)]): out += (1 - 0.13 * i) * bp(x, lo, hi) * np.clip(1 - np.abs(np.sin(np.pi * k) * 2.6 - i), 0, 1)
    return out * np.sin(np.pi * k) ** 2
for t in TL['wipes']:
    w = lp(whoosh(0.7), 3200); p = (np.linspace(-0.7, 0.7, len(w)) + 1) * np.pi / 4; place(sfx, np.stack([w * np.cos(p), w * np.sin(p)]), t - 0.35, 1.2); flutter(t - 0.3, t + 0.3, 16, 0.26, -0.7, 0.7)
for k, m in enumerate([81, 85, 88, 93]): place(sfx, bell(m, 1.3, 0.9), TL['chime'] + k * 0.08, 0.18, -0.45 + 0.3 * k)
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
