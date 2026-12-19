"""Synthesize music + SFX from timeline.json and mix with the VO lines.
Usage: python3 mix.py <vo_wav_dir> <out.wav>"""
import json, sys, os
import numpy as np
import soundfile as sf
from scipy.signal import butter, sosfilt, fftconvolve, resample_poly

SR = 48000
HERE = os.path.dirname(os.path.abspath(__file__))
TL = json.load(open(os.path.join(HERE, 'timeline.json')))
VO = json.load(open(os.path.join(HERE, 'vo_timings.json')))
DUR = TL['duration']; N = SR * DUR
rng = np.random.default_rng(11)
tt = np.arange(N) / SR

def mtof(m): return 440 * 2 ** ((m - 69) / 12)
def place(buf, sig, t, gain=1.0):
    i = int(t * SR)
    if i >= len(buf) or i + len(sig) <= 0: return
    if i < 0: sig = sig[-i:]; i = 0
    j = min(len(buf), i + len(sig)); buf[i:j] += sig[: j - i] * gain
def lp(x, fc, o=2): return sosfilt(butter(o, fc, 'low', fs=SR, output='sos'), x)
def hp(x, fc, o=2): return sosfilt(butter(o, fc, 'high', fs=SR, output='sos'), x)
def bp(x, lo, hi): return sosfilt(butter(2, [lo, hi], 'band', fs=SR, output='sos'), x)
def reverb(x, secs=2.2, wet=0.3):
    n = int(secs * SR)
    ir = lp(rng.standard_normal(n) * np.exp(-np.arange(n) / SR * 6.9 / secs), 6000)
    ir /= np.sqrt(np.sum(ir ** 2))
    return x * (1 - wet) + fftconvolve(x, ir)[: len(x)] * wet * 0.6
def seg(dur): n = int(dur * SR); return n, np.arange(n) / SR
def adsr(st, dur, a=0.02, r=0.2):
    return np.clip(st / a, 0, 1) * np.clip((dur - st) / r, 0, 1)

# ================= MUSIC A: Hijaz desert ambience (0-15s, returns 26-30s) =================
D = 50  # D3
HIJAZ = [0, 1, 4, 5, 7, 8, 10, 12]  # D Eb F# G A Bb C D

# drone: D2 + A2 + D3 with slow beating, tanpura-ish buzz
drone = np.zeros(N)
for m, g in [(D - 12, 1.0), (D - 5, 0.6), (D, 0.45)]:
    f = mtof(m)
    for h in range(1, 9):
        drone += g / h ** 1.3 * np.sin(2 * np.pi * f * h * tt * (1 + 0.0015 * (h % 3)) + h)
drone = lp(drone, 1800) * (0.85 + 0.15 * np.sin(2 * np.pi * 0.2 * tt))
drone_env = np.interp(tt, [0, 1.2, 14.0, 15.3, 26.0, 26.8, 29.4, 30], [0, 0.55, 0.65, 0, 0, 0.45, 0.45, 0])

def ney(m, dur):
    n, st = seg(dur)
    vib = 1 + 0.006 * np.sin(2 * np.pi * 5.2 * st) * np.clip(st / 0.3, 0, 1)
    ph = 2 * np.pi * np.cumsum(mtof(m) * vib) / SR
    tone = np.sin(ph) + 0.25 * np.sin(2 * ph) + 0.08 * np.sin(3 * ph)
    breath = bp(rng.standard_normal(n), mtof(m) * 0.8, min(mtof(m) * 3, 9000)) * 0.35
    return (tone + breath) * adsr(st, dur, 0.09, 0.25)

melody = np.zeros(N)
# phrases: (start time, [(scale degree index, beats)]) at ~96 bpm
beat = 60 / 96
PHRASES = [
    (0.6, [(4, 1), (5, 0.5), (4, 0.5), (2, 1), (1, 1), (0, 2)]),
    (5.3, [(0, 0.5), (1, 0.5), (2, 1), (3, 0.5), (4, 1.5), (3, 0.5), (2, 0.5), (1, 1.5)]),
    (10.2, [(4, 0.5), (5, 0.5), (6, 1), (5, 0.5), (4, 0.5), (2, 1), (1, 0.5), (0, 2)]),
    (26.6, [(4, 1), (2, 0.5), (1, 0.5), (0, 2)]),
]
for start, notes in PHRASES:
    t0 = start
    for deg, b in notes:
        d = b * beat
        place(melody, ney(D + 12 + HIJAZ[deg], d * 1.05), t0, 0.5)
        t0 += d

# frame drum: doum (low) / tek (high), 4.0-15 and 26.3-29.5
def doum():
    n, st = seg(0.4)
    return np.sin(2 * np.pi * np.cumsum(70 + 60 * np.exp(-st * 30)) / SR) * np.exp(-st * 9)
def tek():
    n, st = seg(0.08)
    return bp(rng.standard_normal(n), 1500, 5000) * np.exp(-st * 60) * 0.8
drums = np.zeros(N)
pattern = [(0, 'D'), (1, 'T'), (1.5, 'T'), (2, 'D'), (3, 'T')]  # maqsum-like, 4 beats
for (a, b, g) in [(4.0, 14.6, 1.0), (26.3, 29.4, 0.8)]:
    bar = a
    while bar < b:
        for off, kind in pattern:
            t = bar + off * beat
            if t < b: place(drums, doum() if kind == 'D' else tek(), t, (0.55 if kind == 'D' else 0.3) * g)
        bar += 4 * beat
musicA = reverb(drone * drone_env * 0.35 + melody * np.interp(tt, [0, 14.6, 15.2, 26.3, 30], [1, 1, 0, 1, 1]), 2.4, 0.35) + drums * 0.8

# ================= MUSIC B: cinematic space swell (15-26s) =================
CH = [(15.0, 18.0, [50, 53, 57, 62]), (18.0, 21.0, [46, 50, 53, 58]), (21.0, 24.0, [41, 48, 53, 57, 60]), (24.0, 26.8, [48, 52, 55, 60])]
pad = np.zeros(N)
for (a, b, notes) in CH:
    i0, i1 = int(a * SR), int(min(DUR, b + 1.2) * SR)
    st = np.arange(i1 - i0) / SR
    e = np.clip(st / (0.5 if a > 15 else 1.2), 0, 1) * np.clip((b + 1.2 - a - st) / 1.4, 0, 1)
    sig = np.zeros(i1 - i0)
    for m in notes:
        for det in (-0.004, 0, 0.004):  # supersaw-ish strings
            f = mtof(m) * (1 + det)
            for h in range(1, 10):
                sig += (1 / h) * np.sin(2 * np.pi * f * h * st + rng.random() * 6.28)
    pad[i0:i1] += sig * e / len(notes)
cut = np.interp(tt, [15, 20.9, 21, 26.8], [600, 2600, 3800, 1500])
padf = np.zeros(N)
for lo, hi in [(0, 18), (18, 21), (21, 24), (24, 30)]:  # piecewise filter sweep
    i0, i1 = int(lo * SR), int(min(hi, DUR) * SR)
    fc = float(np.mean(cut[i0:i1]))
    padf[i0:i1] = lp(pad, fc)[i0:i1]
padf *= np.interp(tt, [14.6, 15.4, 20.8, 21.0, 25.6, 26.8], [0, 0.6, 0.85, 1.0, 0.8, 0])
# twinkling high arpeggio
tw = np.zeros(N)
for i, t in enumerate(np.arange(15.4, 26.2, 0.19)):
    notes = [74, 77, 81, 86, 81, 77] if t < 21 else [77, 81, 84, 89, 84, 81]
    n, st = seg(0.6)
    tw_note = np.sin(2 * np.pi * mtof(notes[i % 6]) * st) * np.exp(-st * 7)
    place(tw, tw_note, t, 0.12)
sub = np.zeros(N)
for (a, b, notes) in CH:
    i0, i1 = int(a * SR), int(min(DUR, b + 0.3) * SR); st = np.arange(i1 - i0) / SR
    sub[i0:i1] += np.sin(2 * np.pi * mtof(notes[0] - 12) * st) * np.clip(st / 0.3, 0, 1) * np.clip((b + 0.3 - a - st) / 0.4, 0, 1)
sub *= np.interp(tt, [15, 17, 21, 26, 26.8], [0, 0.4, 0.55, 0.5, 0])
musicB = reverb(padf * 0.45 + tw, 3.2, 0.45) + sub * 0.4

# riser into 15s
n, st = seg(1.6)
riserA = hp(rng.standard_normal(n), 3000) * (st / 1.6) ** 3
music = musicA + musicB
place(music, riserA, 15.0 - 1.6, 0.12)

# ================= SFX =================
sfx = np.zeros(N)
def thud():
    n, st = seg(0.5)
    body = np.sin(2 * np.pi * np.cumsum(55 + 90 * np.exp(-st * 25)) / SR) * np.exp(-st * 11)
    grit = lp(rng.standard_normal(n), 900) * np.exp(-st * 30) * 0.6
    return body + grit
p = TL['pyramid']; rows = p['rows']; total = p['blocks']
idx = 0
for r in range(rows):
    idx += rows - r
    bt = p['t0'] + ((idx - 1) / total) * (p['t1'] - p['t0'])
    place(sfx, thud(), bt + 0.2, 0.55 + 0.03 * r)

def whoosh(dur):
    n, st = seg(dur); k = st / dur
    noise = rng.standard_normal(n); out = np.zeros(n)
    bands = [(250, 600), (600, 1400), (1400, 3200), (3200, 7000)]
    for i, (lo, hi) in enumerate(bands):
        w = np.clip(1 - np.abs(k * (len(bands) - 1) - i), 0, 1); out += bp(noise, lo, hi) * w
    return out * np.sin(np.pi * k) ** 2
for (t, d) in TL['whoosh']: place(sfx, whoosh(d), t, 0.55)

def tick(g=1.0):
    n, st = seg(0.016)
    return np.sign(np.sin(2 * np.pi * 2400 * st)) * np.exp(-st * 280) * 0.5 * g
def eio(k): return np.where(k < 0.5, 4 * k ** 3, 1 - (-2 * k + 2) ** 3 / 2)
for c in TL['counters']:
    ks = np.linspace(0, 1, 6000); vals = eio(ks) * c['to']; nxt = 50
    for k, v in zip(ks, vals):
        if v >= nxt: place(sfx, tick(), c['t0'] + k * (c['t1'] - c['t0']), 0.22); nxt += 50

def clack():
    n, st = seg(0.12)
    return (bp(rng.standard_normal(n), 900, 4000) * np.exp(-st * 50) + np.sin(2 * np.pi * 420 * st) * np.exp(-st * 40))
for t in TL['tags'].values(): place(sfx, clack(), t + 0.28, 0.35)

# rocket rumble
a, b = TL['rumble']; n, st = seg(b - a)
rum = lp(rng.standard_normal(n), 220, 4) * 3.0 + lp(rng.standard_normal(n), 1200) * 0.5
renv = np.interp(st, [0, 0.15, 0.5, 1.4, b - a], [0, 0.8, 1.0, 0.6, 0])
place(sfx, rum * renv * (1 + 0.3 * np.sin(2 * np.pi * 13 * st)), a, 0.7)
# flag plant
n, st = seg(0.3); place(sfx, np.sin(2 * np.pi * 180 * st) * np.exp(-st * 25), TL['flag'], 0.3)

# bass hit at the reveal
n, st = seg(2.4)
boom = np.sin(2 * np.pi * np.cumsum(36 + 50 * np.exp(-st * 7)) / SR) * np.exp(-st * 1.8)
impact = lp(rng.standard_normal(n), 2500) * np.exp(-st * 5)
place(sfx, boom * 1.0 + impact * 0.3, TL['hit'], 0.75)
# mammoth footsteps
for t in np.arange(26.4, 27.7, 0.33):
    n, st = seg(0.25); place(sfx, np.sin(2 * np.pi * 60 * st) * np.exp(-st * 18) + lp(rng.standard_normal(n), 300) * np.exp(-st * 30) * 0.4, t, 0.35)
# shimmer on the hook question mark, bell on the outro
def bell(f0, dur=2.5):
    n, st = seg(dur); s = np.zeros(n)
    for ratio, amp, dec in [(1, 1, 2.2), (2.76, 0.45, 3.5), (5.4, 0.25, 5), (8.93, 0.12, 7)]:
        s += amp * np.sin(2 * np.pi * f0 * ratio * st) * np.exp(-st * dec)
    return s * np.clip(st / 0.004, 0, 1)
place(sfx, bell(mtof(86), 2.0), 0.62, 0.12)
place(sfx, bell(mtof(74), 2.4), 28.6, 0.25); place(sfx, bell(mtof(81), 2.4), 28.75, 0.2)
sfx = reverb(sfx, 1.2, 0.18)

# ================= VO + mix =================
vo = np.zeros(N)
for line in VO:
    a_, sr = sf.read(os.path.join(sys.argv[1], line['wav']))
    if a_.ndim > 1: a_ = a_.mean(axis=1)
    place(vo, resample_poly(a_, SR, sr), line['at'])
vo = hp(vo, 80); vo = vo / (np.max(np.abs(vo)) + 1e-9) * 0.9
vo = np.tanh(vo * 1.6) / np.tanh(1.6)
win = int(0.25 * SR)
envv = np.convolve(np.abs(vo), np.ones(win) / win, mode='same')
duck = 1 - 0.55 * np.clip(envv / (envv.max() * 0.25), 0, 1)
duck = np.convolve(duck, np.ones(win) / win, mode='same')
m = music * duck * 0.45
sduck = 1 - 0.5 * (1 - duck) / 0.55  # SFX dip ~5 dB under the voice
sfx = sfx * sduck
d = int(0.012 * SR)
L = vo + m + sfx * 0.9
R = vo.copy(); R[d:] += m[:-d]; R += sfx * 0.9
out = np.stack([L, R], axis=1) * np.clip((DUR - tt) / 0.5, 0, 1)[:, None]
out /= max(1.0, np.max(np.abs(out)) / 0.95)
sf.write(sys.argv[2], out.astype(np.float32), SR)
print('wrote', sys.argv[2])
