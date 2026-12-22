"""Synthesize music + SFX from timeline.json and mix them with the VO lines.
Usage: python3 mix.py <vo_wav_dir> <out.wav>"""
import json, sys, os
import numpy as np
import soundfile as sf
from scipy.signal import butter, sosfilt, fftconvolve, resample_poly

SR = 48000
HERE = os.path.dirname(os.path.abspath(__file__))
TL = json.load(open(os.path.join(HERE, 'timeline.json')))
VO = json.load(open(os.path.join(HERE, 'vo_timings.json')))
DUR = TL['duration']
N = SR * DUR
rng = np.random.default_rng(5)
tt = np.arange(N) / SR

def ease_out(k): return 1 - (1 - k) ** 3
def ease_io(k): return np.where(k < 0.5, 4 * k ** 3, 1 - (-2 * k + 2) ** 3 / 2)
def mtof(m): return 440 * 2 ** ((m - 69) / 12)
def place(buf, sig, t, gain=1.0):
    i = int(t * SR)
    if i >= len(buf): return
    j = min(len(buf), i + len(sig))
    buf[i:j] += sig[: j - i] * gain
def lp(x, fc, order=2): return sosfilt(butter(order, fc, 'low', fs=SR, output='sos'), x)
def hp(x, fc, order=2): return sosfilt(butter(order, fc, 'high', fs=SR, output='sos'), x)
def bp(x, lo, hi): return sosfilt(butter(2, [lo, hi], 'band', fs=SR, output='sos'), x)
def reverb(x, secs=2.2, wet=0.3):
    n = int(secs * SR)
    ir = rng.standard_normal(n) * np.exp(-np.arange(n) / SR * 6.9 / secs)
    ir = lp(ir, 6000)
    ir /= np.sqrt(np.sum(ir ** 2))
    return x * (1 - wet) + fftconvolve(x, ir)[: len(x)] * wet * 0.6

# ---------------- music: ambient pad ----------------
# (start, end, midi notes)
CHORDS = [
    (0.0, 4.0, [57, 60, 64]),   # Am
    (4.0, 7.0, [53, 57, 60]),   # F
    (7.0, 10.0, [55, 59, 62]),  # G
    (10.0, 13.0, [60, 64, 67, 72]),  # C  (reveal)
    (13.0, 16.0, [53, 57, 60, 65]),  # F
    (16.0, 17.75, [57, 60, 64]), (17.75, 19.5, [53, 57, 60]), (19.5, 21.25, [60, 64, 67]), (21.25, 23.0, [55, 59, 62, 67]),
    (23.0, 25.0, [57, 60, 64]),   # Am (kicker)
    (25.0, 27.0, [53, 57, 60]),   # F
    (27.0, 30.0, [60, 64, 67, 72]),  # C (resolve)
]
pad = np.zeros(N)
bright = np.interp(tt, [0, 4, 9.9, 10, 16, 23, 25, 27, 30], [0.25, 0.4, 0.7, 1.0, 0.9, 1.0, 0.6, 0.8, 0.7])
for (a, b, notes) in CHORDS:
    i0, i1 = int(max(0, a - 0.3) * SR), int(min(DUR, b + 0.9) * SR)
    seg_t = np.arange(i1 - i0) / SR
    envl = np.clip((seg_t) / 0.6, 0, 1) * np.clip((b + 0.9 - (a - 0.3) - seg_t) / 1.2, 0, 1)
    sig = np.zeros(i1 - i0)
    br = bright[i0:i1]
    for m in notes:
        f = mtof(m)
        for det in (-0.0025, 0.0025):
            for h in range(1, 7):
                amp = (1 / h ** 1.6) * (br if h > 1 else 1)
                sig += amp * np.sin(2 * np.pi * f * (1 + det) * h * seg_t + rng.random() * 6.28)
    pad[i0:i1] += sig * envl / len(notes)
pad = lp(pad, 2400)
# slow tremolo for movement
pad *= 0.85 + 0.15 * np.sin(2 * np.pi * 0.25 * tt)
# overall build: quiet start, swell to the reveal
pad *= np.interp(tt, [0, 1.5, 9.8, 10.0, 22.5, 23.2, 27, 29.4, 30], [0.0, 0.35, 0.7, 1.0, 0.95, 0.65, 0.75, 0.8, 0.0])

# sub bass from the reveal on
bass = np.zeros(N)
for (a, b, notes) in CHORDS:
    if a < 10: continue
    i0, i1 = int(a * SR), int(min(DUR, b + 0.2) * SR)
    st = np.arange(i1 - i0) / SR
    e = np.clip(st / 0.08, 0, 1) * np.clip((b + 0.2 - a - st) / 0.3, 0, 1)
    bass[i0:i1] += np.sin(2 * np.pi * mtof(notes[0] - 24) * st) * e
bass *= np.interp(tt, [0, 10, 23, 23.5, 27, 29.5, 30], [0, 0.55, 0.55, 0.35, 0.45, 0.4, 0])

# soft plucked arpeggio during the number scene (16-23) for energy
arp = np.zeros(N)
step = 60 / 104 / 2
for (a, b, notes) in CHORDS:
    if not (16 <= a < 23): continue
    k = 0; t0 = a
    while t0 < b - 0.01:
        m = notes[k % len(notes)] + 12
        n = int(0.5 * SR); st = np.arange(n) / SR
        pl = np.sin(2 * np.pi * mtof(m) * st) * np.exp(-st * 9) + 0.3 * np.sin(4 * np.pi * mtof(m) * st) * np.exp(-st * 14)
        place(arp, pl, t0, 0.22); t0 += step; k += 1
music = reverb(pad * 0.5 + arp, 2.6, 0.4) + bass * 0.35

# ---------------- SFX ----------------
sfx = np.zeros(N)

def pop(pitch=1.0):
    n = int(0.09 * SR); st = np.arange(n) / SR
    f = (300 + 650 * np.exp(-st * 60)) * pitch
    ph = 2 * np.pi * np.cumsum(f) / SR
    return np.sin(ph) * np.exp(-st * 45) * 0.9

for h in TL['headlines']:
    k = 0
    for line in h['lines']:
        for w in line:
            place(sfx, pop(0.9 + 0.05 * (k % 4)), h['t0'] + k * h['iv'] + 0.02, 0.32)
            k += 1

def tick(g=1.0):
    n = int(0.018 * SR); st = np.arange(n) / SR
    return np.sign(np.sin(2 * np.pi * 2300 * st)) * np.exp(-st * 260) * 0.5 * g

c2 = TL['counter2']; c4 = TL['counter4']; c5 = TL['counter5']
def crossing_ticks(t0, t1, total, step, fn):
    ts = np.linspace(0, 1, 4000); vals = fn(ts) * total
    out = []; nxt = step
    for x, v in zip(ts, vals):
        if v >= nxt: out.append(t0 + x * (t1 - t0)); nxt += step
    return out
for t in crossing_ticks(c2['t0'], c2['t1'], c2['to'], 10e9, ease_out): place(sfx, tick(), t, 0.25)
for t in crossing_ticks(c4['t0'], c4['t1'], c4['to'], 75e9, ease_io): place(sfx, tick(), t, 0.25)
for t in np.arange(c5['t0'], c5['t1'], 0.16): place(sfx, tick(0.8), t, 0.22)

def whoosh(dur, up=True):
    n = int(dur * SR); st = np.arange(n) / SR
    noise = rng.standard_normal(n)
    k = st / dur
    out = np.zeros(n)
    # sweep by blending a few band-passed copies
    bands = [(200, 500), (500, 1200), (1200, 2800), (2800, 6000)]
    pos = k if up else 1 - k
    for i, (lo, hi) in enumerate(bands):
        w = np.clip(1 - np.abs(pos * (len(bands) - 1) - i), 0, 1)
        out += bp(noise, lo, hi) * w
    envl = np.sin(np.pi * np.clip(k, 0, 1)) ** 2 * (k ** 0.5 if up else 1)
    return out * envl
for (t, d, kind) in TL['whoosh']: place(sfx, whoosh(d, kind == 'up'), t, 0.5)

# riser into the reveal, then the hit at 10.0
n = int(1.4 * SR); st = np.arange(n) / SR
riser = hp(rng.standard_normal(n), 2500) * (st / 1.4) ** 2.5
place(sfx, riser, TL['hit'] - 1.4, 0.18)
n = int(2.0 * SR); st = np.arange(n) / SR
boom = np.sin(2 * np.pi * np.cumsum(38 + 45 * np.exp(-st * 6)) / SR) * np.exp(-st * 2.2)
crash = lp(rng.standard_normal(n), 3500) * np.exp(-st * 4)
place(sfx, boom * 0.9 + crash * 0.25, TL['hit'], 0.7)

# landing shimmer
def bell(f0, dur=2.5, g=1.0):
    n = int(dur * SR); st = np.arange(n) / SR
    s = np.zeros(n)
    for ratio, amp, dec in [(1, 1, 2.2), (2.76, 0.45, 3.5), (5.4, 0.25, 5), (8.93, 0.12, 7)]:
        s += amp * np.sin(2 * np.pi * f0 * ratio * st) * np.exp(-st * dec)
    return s * np.clip(st / 0.004, 0, 1) * g
place(sfx, bell(mtof(84), 1.6, 0.25), TL['land'])
# sprout sparkles
for t in np.sort(rng.uniform(TL['sprout'][0], TL['sprout'][1], 26)):
    place(sfx, pop(2.2 + rng.random()), t, 0.07)
# end chime: two notes, major third
place(sfx, bell(mtof(76), 3.0), TL['chime'], 0.32)
place(sfx, bell(mtof(80), 3.0), TL['chime'] + 0.14, 0.26)
place(sfx, bell(mtof(83), 3.0), TL['chime'] + 0.28, 0.2)
sfx = reverb(sfx, 1.4, 0.22)

# ---------------- VO ----------------
vo = np.zeros(N)
vdir = sys.argv[1]
for line in VO:
    a, sr = sf.read(os.path.join(vdir, line['wav']))
    if a.ndim > 1: a = a.mean(axis=1)
    a = resample_poly(a, SR, sr)
    place(vo, a, line['at'])
vo = hp(vo, 80)
vo = vo / (np.max(np.abs(vo)) + 1e-9) * 0.9
# gentle compression-ish: soft clip
vo = np.tanh(vo * 1.6) / np.tanh(1.6)

# duck music under VO
envv = np.abs(vo)
win = int(0.25 * SR)
envv = np.convolve(envv, np.ones(win) / win, mode='same')
duck = 1 - 0.55 * np.clip(envv / (envv.max() * 0.25), 0, 1)
duck = np.convolve(duck, np.ones(win) / win, mode='same')

sfx = sfx * (1 - 0.5 * (1 - duck) / 0.55)  # SFX dip ~5 dB under the voice
mix_m = music * duck * 0.42 + sfx * 0.9
L = vo * 1.0 + mix_m
R = vo * 1.0 + mix_m
# a little stereo width on music only
d = int(0.012 * SR)
R[d:] = vo[d:] + music[:-d] * duck[d:] * 0.42 + sfx[d:] * 0.9
out = np.stack([L, R], axis=1)
fade = np.clip((DUR - tt) / 0.6, 0, 1)[:, None]
out *= fade
out /= max(1.0, np.max(np.abs(out)) / 0.95)
sf.write(sys.argv[2], out.astype(np.float32), SR)
print('wrote', sys.argv[2], out.shape)
