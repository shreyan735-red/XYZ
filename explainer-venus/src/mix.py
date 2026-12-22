"""Synthesize music + SFX from timeline.json and mix with the VO lines.
Usage: python3 mix.py <vo_wav_dir> <out.wav> [stem_dir]   (stem_dir: also write voice-only and bed-only stems at mix level)"""
import json, sys, os
import numpy as np
import soundfile as sf
from scipy.ndimage import minimum_filter1d
from scipy.signal import butter, sosfilt, fftconvolve, resample_poly

SR = 48000
HERE = os.path.dirname(os.path.abspath(__file__))
TL = json.load(open(os.path.join(HERE, 'timeline.json')))
VO = json.load(open(os.path.join(HERE, 'vo_timings.json')))
DUR = TL['duration']; N = SR * DUR
rng = np.random.default_rng(29)
tt = np.arange(N) / SR
BEAT = 60 / 112

def mtof(m): return 440 * 2 ** ((m - 69) / 12)
def place(buf, sig, t, gain=1.0):
    i = int(round(t * SR))
    if i >= len(buf) or i + len(sig) <= 0: return
    if i < 0: sig = sig[-i:]; i = 0
    j = min(len(buf), i + len(sig)); buf[i:j] += sig[: j - i] * gain
def lp(x, fc, o=2): return sosfilt(butter(o, fc, 'low', fs=SR, output='sos'), x)
def hp(x, fc, o=2): return sosfilt(butter(o, fc, 'high', fs=SR, output='sos'), x)
def bp(x, lo, hi): return sosfilt(butter(2, [lo, hi], 'band', fs=SR, output='sos'), x)
def seg(dur): n = int(dur * SR); return n, np.arange(n) / SR
def noise(n): return rng.standard_normal(n)
def reverb(x, secs, wet):
    n = int(secs * SR)
    ir = lp(noise(n) * np.exp(-np.arange(n) / SR * 6.9 / secs), 6500); ir /= np.sqrt(np.sum(ir ** 2))
    return x * (1 - wet) + fftconvolve(x, ir)[: len(x)] * wet * 0.6

# ================= instruments =================
def pluck(m, dur=0.55):  # marimba-like: fundamental + fast-decaying 4th/10th partials
    n, st = seg(dur); f = mtof(m)
    s = np.sin(2 * np.pi * f * st) * np.exp(-st * 7) + 0.35 * np.sin(2 * np.pi * 3.98 * f * st) * np.exp(-st * 22) + 0.12 * np.sin(2 * np.pi * 9.9 * f * st) * np.exp(-st * 45)
    return s * np.clip(st / 0.003, 0, 1) * np.clip((dur - st) / 0.03, 0, 1)
def pad(notes, dur, att=0.6, rel=0.8, harm=6):
    n, st = seg(dur); s = np.zeros(n)
    for m in notes:
        for det in (-0.003, 0.003):
            for h in range(1, harm + 1): s += np.sin(2 * np.pi * mtof(m) * (1 + det) * h * st + rng.random() * 6.28) / h ** 1.6
    return s / len(notes) * np.clip(st / att, 0, 1) * np.clip((dur - st) / rel, 0, 1)
def bass(m, dur):
    n, st = seg(dur); f = mtof(m)
    return (np.sin(2 * np.pi * f * st) + 0.3 * np.sin(4 * np.pi * f * st) + 0.12 * np.sin(6 * np.pi * f * st)) * np.clip(st / 0.01, 0, 1) * np.clip((dur - st) / 0.06, 0, 1) * np.exp(-st * 1.6)
def kick():
    n, st = seg(0.32); return np.sin(2 * np.pi * np.cumsum(46 + 95 * np.exp(-st * 38)) / SR) * np.exp(-st * 11)
def hat(d=0.05):
    n, st = seg(d); return hp(noise(n), 7000) * np.exp(-st * 3.2 / d)
def clap():
    n, st = seg(0.2); e = np.exp(-st * 28) + sum(0.6 * np.exp(-np.abs(st - o) * 400) for o in (0.0, 0.011, 0.022)); return bp(noise(n), 900, 3800) * e * 0.6

mel, rhy = np.zeros(N), np.zeros(N)   # reverberant parts, dry rhythm

# chords (MIDI), bass root listed first
Cmaj, Am, F, G, Em = [48, 64, 67, 71], [45, 60, 64, 67], [41, 60, 65, 69], [43, 59, 62, 67], [40, 59, 64, 67]

# --- 0-3.5 s: sparse pluck + pad (starts on a hint of lydian F#: curious)
place(mel, pad([48, 55, 64, 71], 3.9, 0.25, 0.9), 0, 0.16)
for b, m in [(0, 76), (1.5, 79), (2, 83), (3, 78), (4.5, 79), (5, 74), (5.75, 76)]: place(mel, pluck(m, 0.8), 0.05 + b * BEAT, 0.34)

# --- 3.5-9 s: light groove
A = 3.5
for i, ch in enumerate([Cmaj, Am, F]):
    t0 = A + i * 4 * BEAT; d = min(4 * BEAT, 9.0 - t0)
    if d <= 0: break
    place(mel, pad(ch[1:], d + 0.5, 0.3, 0.6), t0, 0.13)
    for b in (0, 1.5, 2.5, 3):
        if b * BEAT < d: place(rhy, bass(ch[0], 0.42), t0 + b * BEAT, 0.34)
    for k in range(8):
        if k * BEAT / 2 < d:
            if k % 8 in (0, 1, 3, 4, 6, 7): place(mel, pluck(ch[1 + (k * 2) % 3] + (12 if k % 2 else 0) + 0), t0 + k * BEAT / 2, 0.24)
            place(rhy, hat(), t0 + k * BEAT / 2 + BEAT / 4, 0.05)
    for b in (0, 2): 
        if b * BEAT < d: place(rhy, kick(), t0 + b * BEAT, 0.42)

# --- 9-14.4 s: half-time, sleepy, low-passed
sleepy, A = np.zeros(N), 9.0
for i, ch in enumerate([[41, 57, 60, 64], [45, 55, 60, 64], [43, 57, 62, 65]]):
    t0 = A + i * 4 * BEAT; d = min(4 * BEAT, 14.45 - t0)
    if d <= 0: break
    place(sleepy, pad(ch[1:], d + 0.6, 0.7, 0.7), t0, 0.26); place(sleepy, bass(ch[0], min(d, 1.6)), t0, 0.36)
    for b, idx in [(0.5, 1), (2, 3), (3, 2)]:
        if b * BEAT < d: place(sleepy, pluck(ch[idx] + 12, 0.9), t0 + b * BEAT, 0.3)
    place(sleepy, kick(), t0, 0.3)
mel += lp(sleepy, 850)

# --- 14.4-19.5 s: the race. four-on-the-floor, 16th hats, climbing arpeggio
A, B = 14.4, 19.5
for i, ch in enumerate([Am, F, G]):
    t0 = A + i * 4 * BEAT
    if t0 >= B: break
    place(mel, pad(ch[1:], min(4 * BEAT, B - t0) + 0.3, 0.1, 0.3, 8), t0, 0.11)
for k in range(int((B - A) / (BEAT / 4)) + 1):
    t = A + k * BEAT / 4
    if t >= B: break
    ch = [Am, F, G][min(2, int((t - A) / (4 * BEAT)))]
    place(rhy, hat(0.04), t, 0.075 if k % 4 == 2 else 0.035)
    if k % 4 == 0: place(rhy, kick(), t, 0.52)
    if k % 8 == 4: place(rhy, clap(), t, 0.13)
    if k % 2 == 0: place(rhy, bass(ch[0] + (12 if k % 4 == 2 else 0), 0.2), t, 0.3)
    place(mel, pluck(ch[1 + k % 3] + 12 * ((k // 3) % 2), 0.3), t, 0.15 + 0.05 * (k % 4 == 0))

# --- 19.5-22.5 s: everything reversed, then 22.5-25.3 s: warm sunrise swell
A = 19.5
for k, m in enumerate([76, 72, 69, 67, 74, 71, 67, 64, 72, 69, 65]):
    r = pluck(m, 0.6)[::-1]; place(mel, r, A + k * BEAT / 2 - 0.3, 0.34)   # swells up to the beat, then stops
place(mel, pad([57, 60, 64], 1.7, 1.2, 0.2)[::1], A, 0.14); place(mel, pad([53, 60, 65], 1.9, 1.4, 0.4), A + 1.5, 0.14)
rc = hp(noise(int(1.5 * SR)), 5000) * np.linspace(0, 1, int(1.5 * SR)) ** 3; place(mel, rc, TL['sunArc'][0] - 1.5, 0.05)
s0 = TL['sunArc'][0]
place(mel, pad([41, 53, 60, 65, 69, 76], 25.6 - s0, 0.9, 0.7, 8), s0 - 0.25, 0.30)
place(rhy, bass(41, 1.4), s0, 0.32); place(rhy, bass(43, 1.2), s0 + 1.45, 0.32)
for k, m in enumerate([65, 69, 72, 76, 77, 81, 84, 88]): place(mel, pluck(m, 0.8), s0 + k * 0.27, 0.15)

# --- 25.3-30 s: party, resolves to C
A = 25.3
for i, (ch, nb) in enumerate([(F, 2), (G, 2), (Cmaj, 1.35)]):
    t0 = A + i * 2 * BEAT; place(mel, pad(ch[1:], nb * BEAT + 0.4, 0.05, 0.35, 8), t0, 0.14)
for k in range(12):
    t = A + k * BEAT / 2; ch = [F, G, Cmaj][min(2, k // 4)]
    if k % 2 == 0: place(rhy, kick(), t, 0.46)
    else: place(rhy, hat(0.06), t, 0.09)
    if k % 4 == 2: place(rhy, clap(), t, 0.18)
    place(rhy, bass(ch[0] + (12 if k % 2 else 0), 0.24), t, 0.3)
    place(mel, pluck([77, 81, 84, 81, 79, 83, 86, 83, 84, 88, 91, 88][k], 0.5), t, 0.24)
end = A + 12 * BEAT / 2   # 28.51 s: final cadence, rings out
place(mel, pad([48, 55, 64, 67, 72], 30 - end, 0.04, 1.0, 7), end, 0.22); place(rhy, bass(36, 1.3), end, 0.4); place(rhy, kick(), end, 0.45)
for k, m in enumerate([72, 76, 79, 84]): place(mel, pluck(m, 1.0), end + k * 0.07, 0.26)
music = reverb(mel, 1.8, 0.32) + rhy

# ================= SFX =================
sfx = np.zeros(N)
def pop(k):
    n, st = seg(0.09); f = 420 + 40 * (k % 5)
    return np.sin(2 * np.pi * np.cumsum(f + 500 * np.exp(-st * 70)) / SR) * np.exp(-st * 48) * np.clip(st / 0.002, 0, 1)
for k, t in enumerate(w[1] for h in TL['headlines'] for l in h['lines'] for w in l): place(sfx, pop(k), t, 0.30)

def whoosh(dur):
    n, st = seg(dur); k = st / dur; x = noise(n); out = np.zeros(n); bands = [(250, 600), (600, 1400), (1400, 3200), (3200, 7000)]
    for i, (lo, hi) in enumerate(bands): out += bp(x, lo, hi) * np.clip(1 - np.abs(k * 3 - i), 0, 1)
    return out * np.sin(np.pi * k) ** 2
for t, d in TL['whoosh']: place(sfx, whoosh(d), t, 0.42)

# ticks: same Earth-day clocks as render.js, one tick per 9 days
YR, DY = TL['yearDays'], TL['dayDays']
prog = lambda t, a, b: np.clip((t - a) / (b - a), 0, 1)
esin = lambda k: 0.5 - 0.5 * np.cos(np.pi * k)
r = TL['race']
clocks = [YR * esin(prog(tt, *TL['lap'])), DY * esin(prog(tt, *TL['spin'])), YR * esin(prog(tt, r[0], r[1])) + (DY - YR) * esin(prog(tt, r[2], r[3]))]
def tick(f):
    n, st = seg(0.022); return np.sin(2 * np.pi * f * st) * np.exp(-st * 210) * np.clip(st / 0.0006, 0, 1)
for clock, f, g in zip(clocks, (2300, 1500, 2700), (0.2, 0.22, 0.18)):
    for i in np.flatnonzero(np.diff(np.floor((clock + 1e-6) / 9)) > 0): place(sfx, tick(f), (i + 1) / SR, g)

def bell(m, dur=1.6, dec=1.0):
    n, st = seg(dur); s = np.zeros(n)
    for ratio, amp, d in [(1, 1, 3.0), (2.0, 0.35, 4), (2.76, 0.3, 5), (5.4, 0.15, 8)]: s += amp * np.sin(2 * np.pi * mtof(m) * ratio * st) * np.exp(-st * d * dec)
    return s * np.clip(st / 0.003, 0, 1) * np.clip((dur - st) / 0.1, 0, 1)
place(sfx, bell(84), TL['lap'][1], 0.26)
place(sfx, bell(72), TL['spin'][1], 0.28)
place(sfx, bell(88), r[1], 0.26); place(sfx, bell(91), r[1] + 0.09, 0.22)
place(sfx, bell(67, 1.8), r[3], 0.28)
back = next(w[1] for h in TL['headlines'] for l in h['lines'] for w in l if w[0] == 'BACKWARDS')
n, st = seg(0.75); place(sfx, bp(noise(n), 700, 5000) * (st / 0.75) ** 3.5 + bell(76, 0.75)[::-1] * 0.5, back - 0.75, 0.34)
for k in range(9): place(sfx, bell(84 + [0, 4, 7, 12, 16, 19, 24, 19, 16][k], 0.7, 2), TL['sunArc'][0] + k * 0.055, 0.055)
# party pop + confetti sparkle
n, st = seg(0.25); place(sfx, bp(noise(n), 500, 6000) * np.exp(-st * 34) + np.sin(2 * np.pi * np.cumsum(120 + 500 * np.exp(-st * 60)) / SR) * np.exp(-st * 26), TL['party'], 0.5)
for k in range(22): place(sfx, bell(int(rng.integers(91, 106)), 0.3, 5), TL['party'] + 0.1 + 1.0 * rng.random() ** 1.4, 0.045)
for k, m in enumerate([84, 88, 91, 96]): place(sfx, bell(m, 1.15, 0.8), TL['chime'] + k * 0.075, 0.17)
sfx = reverb(sfx, 1.1, 0.16)

# ================= VO + mix =================
vo = np.zeros(N)
for line in VO:
    a, sr = sf.read(os.path.join(sys.argv[1], line['wav']))
    if a.ndim > 1: a = a.mean(axis=1)
    place(vo, resample_poly(a, SR, sr), line['at'])
vo = hp(vo, 80); vo = vo / np.max(np.abs(vo)) * 0.9
vo = np.tanh(vo * 1.6) / np.tanh(1.6)
def srms(x, w): k = int(w * SR); c = np.cumsum(np.concatenate([np.zeros(k // 2 + 1), x ** 2, np.zeros(k - k // 2)])); return np.sqrt(np.maximum(c[k:] - c[:-k], 0)[: len(x)] / k)
# broad duck: bed drops while someone is speaking
win = int(0.25 * SR); env = np.convolve(np.abs(vo), np.ones(win) / win, 'same')
duck = np.convolve(np.clip(env / (env.max() * 0.22), 0, 1), np.ones(win) / win, 'same')
bed_m, bed_s = music * (1 - 0.6 * duck) * 0.62, sfx * (1 - 0.5 * duck) * 0.9
# safety ceiling for the whole of each line, short pauses included: 9 dB under the word being said,
# never needing to go lower than 19 dB under the average voice level. Keeps an SFX on a word end from covering it.
vr, br = srms(vo, 0.2), srms(bed_m + bed_s, 0.2)
speech = np.zeros(N, bool)
for line in VO: speech[int((line['words'][0]['t0'] - 0.05) * SR): int((line['words'][-1]['t1'] + 0.05) * SR)] = True
ref = np.sqrt(np.mean(vo[speech] ** 2))
ceil = np.maximum(vr * 10 ** (-9 / 20), ref * 10 ** (-19 / 20))
g = np.where(speech, np.minimum(1, ceil / (br + 1e-9)), 1.0)
k = int(0.06 * SR)
g = np.convolve(minimum_filter1d(g, 2 * k), np.ones(k) / k, 'same')
bed_m, bed_s = bed_m * g, bed_s * g
d = int(0.011 * SR)
stereo = lambda m, s: np.stack([m + s, np.concatenate([np.zeros(d), m[:-d]]) + s], axis=1)
fade = np.clip((DUR - tt) / 0.35, 0, 1)[:, None]
voice, bed = np.stack([vo, vo], axis=1) * fade, stereo(bed_m, bed_s) * fade
scale = 0.92 / max(0.92, np.max(np.abs(voice + bed)))
sf.write(sys.argv[2], ((voice + bed) * scale).astype(np.float32), SR)
if len(sys.argv) > 3:
    os.makedirs(sys.argv[3], exist_ok=True)
    sf.write(os.path.join(sys.argv[3], 'voice.wav'), (voice * scale).astype(np.float32), SR); sf.write(os.path.join(sys.argv[3], 'bed.wav'), (bed * scale).astype(np.float32), SR)
print('wrote', sys.argv[2])
