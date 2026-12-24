"""Lightning, five times hotter than the Sun's surface: synthesize music + SFX from timeline.json and mix them under the VO lines.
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
rng = np.random.default_rng(30000)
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
def pad(notes, dur, att=0.6, rel=0.8, harm=6, tilt=1.6):
    n, st = seg(dur); s = np.zeros(n)
    for m in notes:
        for det in (-0.003, 0.003):
            for h in range(1, harm + 1): s += np.sin(TAU * mtof(m) * (1 + det) * h * st + rng.random() * TAU) / h ** tilt
    return s / len(notes) * edges(st, dur, att, rel)
def wide(buf, notes, dur, t, gain, **kw):   # two independent pad takes, spread left and right
    for p in (-0.6, 0.6): place(buf, pad(notes, dur, **kw), t, gain * 0.7, p)
def horn(m, dur, att=0.5, rel=0.5):   # warm low brass: scoops up to pitch and opens as it swells
    _, st = seg(dur); glow = np.sin(np.pi * np.clip(st / dur, 0, 1) ** 0.8); s = np.zeros(len(st))
    for det, o in ((-0.0025, 0), (0.0022, 0.05)):
        ph = TAU * np.cumsum(mtof(m) * (1 + det) * 2 ** (-0.7 * np.exp(-np.maximum(st - o, 0) * 9) / 12) * (1 + 0.002 * np.sin(TAU * 4.6 * st + 9 * o))) / SR
        s += sum(np.sin(h * ph + 0.5 * h) / h ** (2.3 - 1.05 * glow) for h in range(1, 10))
    return s * edges(st, dur, att, rel) * 0.4
def spicc(m, dur=0.2):   # short low string stab
    _, st = seg(dur); f = mtof(m)
    return sum(np.sin(TAU * f * (1 + d) * h * st + h * 1.7 + d * 900) / h ** 1.25 for h in range(1, 10) for d in (-0.004, 0.004)) * np.exp(-st * 13) * edges(st, dur, 0.008, 0.05) * 0.5
def boom(big=1.0):   # deep soft drum
    n, st = seg(0.8); return (sweep(50 + 62 * np.exp(-st * 24)) * np.exp(-st * 6 / big) + 0.35 * np.sin(TAU * 118 * st) * np.exp(-st * 12) + 0.16 * air(n, 120, 520) * np.exp(-st * 24)) * edges(st, 0.8, 0.005, 0.2)
def glass(m, dur, att=0.8, rel=0.8):   # bowed glass
    _, st = seg(dur); f = mtof(m); return (np.sin(TAU * f * st) + 0.6 * np.sin(TAU * 1.0032 * f * st) + 0.10 * np.sin(TAU * 3.01 * f * st)) * edges(st, dur, att, rel)
def bell(m, dur=1.6, dec=1.0):
    n, st = seg(dur); s = np.zeros(n)
    for ratio, amp, d in [(1, 1, 3.0), (2.0, 0.35, 4), (2.76, 0.22, 6), (5.4, 0.07, 10)]: s += amp * np.sin(TAU * mtof(m) * ratio * st) * np.exp(-st * d * dec)
    return s * edges(st, dur, 0.004, 0.15)

# ================= MUSIC: D minor storm, a warm Bb - C - D at the Sun, open fifths in slow motion, D major from space =================
wet, dry = bus(), bus()
SC = TL['scenes']; STRIKES, HEAT, SHOCK, BLINK = TL['strikes'], TL['heat'], TL['shock'], TL['blink']
T_BOLT, T_SUN, T_CH, T_TH, T_EARTH = (SC[k][0] for k in ('bolt', 'sun', 'channel', 'thunder', 'earth')); END = VEND + 0.06
steps = lambda a, z, q: (max(1, round((z - a) / q)), (z - a) / max(1, round((z - a) / q)))   # whole number of steps of about q seconds

# --- storm: low drone that breathes, tense string pulse in three-three-two, a slow drum
drone = bus()
wide(drone, [26, 38, 45], T_SUN + 0.5, -0.1, 0.52, att=0.05, rel=0.8, harm=9, tilt=1.25)
wide(drone, [38, 45, 53], T_BOLT + 0.3, -0.1, 0.22, att=0.05, rel=0.5, harm=6); wide(drone, [46, 50, 53], (T_SUN - T_BOLT) / 2 + 0.4, T_BOLT, 0.26, att=0.4, rel=0.6, harm=6)
wide(drone, [45, 49, 52, 58], (T_SUN - T_BOLT) / 2 + 0.3, (T_BOLT + T_SUN) / 2, 0.28, att=0.5, rel=0.4, harm=7)   # the dominant leans into the Sun
breathe = 0.5 + 0.5 * np.sin(TAU * 0.23 * tt - 1); wet += lp(drone, 420) * (1 - 0.6 * breathe) + lp(drone, 1100) * 0.6 * breathe
def pulse(a, z, line, g0, g1, q=0.247):
    n, q = steps(a, z, q)
    for k in range(n):
        acc = k % 8 in (0, 3, 6); g = (g0 + (g1 - g0) * k / n) * (1 if acc else 0.5); m = line[k * len(line) // n] + (1 if k % 16 == 14 else 0)
        place(wet, spicc(m, 0.2), a + k * q, g, 0.35 * (-1) ** k)
        if acc and k > n / 3: place(wet, spicc(m + 12, 0.16), a + k * q, 0.45 * g, -0.35 * (-1) ** k)
        if k % 8 == 0: place(dry, boom(0.8), a + k * q, 0.9 * g)
pulse(0, T_BOLT, [38, 38, 41, 37], 0.34, 0.44); pulse(T_BOLT, T_SUN, [38, 38, 34, 34, 33, 33, 33, 34], 0.34, 0.60)

# --- the Sun: three warm brass chords, each wider than the last
sun = bus(); b = (T_CH - T_SUN) / 3
for i, (ch, g) in enumerate((([34, 46, 53, 58, 62], 0.30), ([36, 48, 55, 60, 64], 0.31), ([38, 50, 57, 62, 66, 69], 0.33))):
    t0 = T_SUN + i * b - 0.05; d = b + 0.4
    for j, m in enumerate(ch): place(sun, horn(m, d, 0.32, 0.4), t0, g * (0.8 if j == 0 else 0.55), -0.7 + 1.4 * j / (len(ch) - 1))
    wide(sun, ch[1:], d, t0, 0.24, att=0.3, rel=0.4, harm=7, tilt=1.5)
    place(dry, boom(1.5), T_SUN + i * b, 0.34)
wet += lp(sun, 2600)

# --- inside the channel: time stretches. High glass that hardly moves, one long falling tone, a slow heart; all of it stops at the blink
still = bus(); L = BLINK[0] - T_CH
for j, m in enumerate((69, 74, 76, 81, 83, 88)):
    _, st = seg(L + 0.6); place(still, glass(m, L + 0.6, 0.7 + 0.25 * j, 0.3) * (0.7 + 0.3 * np.sin(TAU * (1.5 - 0.9 * st / L + 0.23 * j) * st + 1.7 * j)), T_CH - 0.1, (0.15, 0.13, 0.10, 0.075, 0.055, 0.035)[j], -0.85 + 0.34 * j)
wide(still, [45, 52, 57, 64], L + 0.5, T_CH - 0.1, 0.30, att=0.5, rel=0.2, harm=4)
_, st = seg(1.5); place(still, sweep(110 + 330 * np.exp(-st * 2.4)) * np.exp(-st * 1.6) * edges(st, 1.5, 0.05, 0.6), T_CH - 0.05, 0.20)   # the slow-down
for k in range(4): place(still, boom(1.6), T_CH + 0.35 + k * L / 4.1, 0.26)
for k, m in enumerate((93, 88, 95, 90, 93, 86, 95, 88, 100, 93, 88)):   # sparks hanging in the air, a little nearer each time
    t = T_CH + 0.5 + (L - 0.7) * k / 11
    for e in range(3): place(still, bell(m - 12, 1.1, 1.3), t + 0.23 * e, 0.075 * 0.5 ** e, 0.7 * (-1) ** (k + e))

# --- up to the clap: the pulse returns, faster and higher
rise = T_TH; strike = SHOCK[0]
n = 15; ts = rise + (strike - 0.12 - rise) * (1 - (1 - np.arange(n) / n) ** 1.35)
for k, t in enumerate(ts): place(wet, spicc(38 + (k * 7) // n, 0.18), t, 0.30 + 0.022 * k, 0.4 * (-1) ** k); place(dry, boom(0.5), t, 0.10 + 0.016 * k) if k % 2 == 0 else None
wide(wet, [38, 45, 50, 51], strike - rise + 0.02, rise - 0.15, 0.36, att=1.2, rel=0.06, harm=8, tilt=1.4)
wide(wet, [26, 38, 45], T_EARTH - strike + 0.5, strike + 0.15, 0.42, att=0.8, rel=0.9, harm=8, tilt=1.3)

# --- from space: slow open chords, a few high notes, home as the voice finishes
space = bus(); b = (END - T_EARTH) / 4
for i, ch in enumerate(([38, 50, 57, 61, 66, 69], [43, 50, 59, 62, 66, 73], [40, 52, 59, 62, 67, 71], [45, 52, 57, 62, 64, 71])): wide(space, ch, b + 1.1, T_EARTH + i * b - 0.15, 0.30, att=0.7, rel=0.9, harm=5, tilt=1.7)
wide(space, [38, 45, 50, 57, 62, 66, 69, 76], DUR - END, END, 0.42, att=0.25, rel=1.5, harm=5, tilt=1.6)
for i, m in enumerate((81, 78, 85, 83, 81, 90, 88, 86)):
    t = T_EARTH + (i + 0.5) * b / 2
    for e in range(3): place(space, bell(m - 12, 1.8, 0.8), t + 0.42 * e, 0.10 * 0.45 ** e, 0.65 * (-1) ** (i + e))
for j, m in enumerate((62, 66, 69, 74, 78)): place(space, bell(m, 2.3, 0.6), END + 0.09 * j, 0.10, -0.6 + 0.3 * j)

hush = curve([(0, 1), (BLINK[0] - 0.02, 1), (BLINK[0] + 0.07, 0.015), (T_TH - 0.3, 0.015), (T_TH, 1), (strike - 0.09, 1), (strike - 0.03, 0.1), (strike + 0.2, 0.1), (strike + 0.7, 1), (DUR, 1)])   # the blink cuts everything; one held breath before the clap
music = hp(reverb(wet, 1.9, 0.28) + reverb(still, 2.6, 0.45) + reverb(space, 3.2, 0.5) + dry, 30) * hush
music *= curve([(0, 1.25), (T_BOLT, 1.1), (T_SUN - 0.1, 1.2), (T_SUN + 0.2, 1.3), (T_CH - 0.1, 1.3), (T_CH, 1.05), (T_CH + 0.5, 1.7), (BLINK[1], 1.7), (T_TH, 1.1), (T_EARTH, 1.0), (T_EARTH + 0.6, 1.85), (END, 1.85), (END + 0.4, 1.3), (DUR, 1.3)])

# ================= SFX =================
sfx, hits = bus(), bus()   # hits = the thunder, which pushes the music down

# rain: a soft wide hiss with gusts, and single drops close by
wetness = np.maximum(env(-1, -0.5, T_SUN - 0.5, T_SUN + 0.15), 0.6 * env(T_TH - 0.15, T_TH + 0.4, T_EARTH - 0.4, T_EARTH + 0.2)); wetness *= 1 - 0.45 * env(HEAT[0], HEAT[1], T_SUN - 0.3, T_SUN)
gust = 1 + 0.22 * np.sin(TAU * 0.31 * tt) + 0.13 * np.sin(TAU * 0.83 * tt + 1)
rain = np.stack([0.75 * air(N, 450, 2600, 1) + 0.45 * air(N, 160, 500, 1) for _ in (0, 1)])
drops = bus()
for t in np.sort(rng.random(520)) * T_EARTH:
    d = rng.uniform(0.012, 0.03); _, st = seg(d); f = rng.uniform(900, 2600); place(drops, sweep(f * (1 + 0.25 * st / d)) * np.exp(-st * 4 / d) * edges(st, d, 0.0015, 0.006), t, 0.16 * rng.uniform(0.2, 1) ** 2, rng.uniform(-0.9, 0.9))
sfx += lp(0.115 * rain * gust + drops, 4200) * wetness

# thunder: a tearing crack, then rolls that get duller as they travel; surges put extra weight on given moments
def thunder(dur, near=1.0, surges=(), fall=1.0):
    n, st = seg(dur); roll, tear = np.zeros(n), np.zeros(n)
    bumps = [(0.01, 1.0), (0.20, 0.75)] + [(u, rng.uniform(0.35, 0.9) * np.exp(-fall * u)) for u in dur * 0.8 * rng.random(int(3.2 * dur)) ** 1.2] + list(surges)
    for u, a in bumps: x = np.maximum(st - u, 0); roll += a * (1 - np.exp(-x * 24)) * np.exp(-x * rng.uniform(2.4, 4.6))
    for u in np.concatenate([[0], np.sort(rng.random(7)) * 0.17]): x = np.maximum(st - u, 0); tear += rng.uniform(0.45, 1) * np.minimum(x / 0.002, 1) * np.exp(-x * rng.uniform(26, 60))
    dull = np.exp(-st * 2.6) + 0.12 * np.exp(-st * 0.7)
    return np.stack([(0.8 * air(n, 32, 120) + 0.85 * air(n, 90, 380) * (0.35 + 0.65 * np.exp(-st * 0.9)) + 0.5 * air(n, 350, 1300) * dull) * roll + near * 0.85 * air(n, 600, 3400) * tear for _ in (0, 1)]) * edges(st, dur, 0.002, 0.8)
def surge(t, z): return [(p - t, 0.6 * np.exp(-0.25 * (p - t))) for p, _ in pauses(t, z)]   # rolls swell again where the voice pauses
for t, k in STRIKES:
    if t == strike: continue
    d = 2.9; place(hits, thunder(d, 0.45 + 0.75 * (k - 0.6) / 0.4, surge(t, t + d - 0.6)), t, 0.26 * k)
# the big one: hit on the flash, the front rolls outward for as long as TL.shock runs, and the pauses let it through
d = SHOCK[1] - strike + 2.0; big = thunder(d, 1.5, [(0.05, 1.3)] + [(u, 1.25 * a) for u, a in surge(strike, strike + d - 0.8)] + [(SHOCK[1] - strike + 0.05, 1.3)], 0.5); place(hits, big, strike, 0.52)
n, st = seg(1.8); place(hits, (sweep(38 + 95 * np.exp(-st * 11)) * np.exp(-st * 2.4) + 0.45 * np.sin(TAU * 98 * st) * np.exp(-st * 4)) * edges(st, 1.8, 0.004, 0.7), strike, 0.8)
n, st = seg(SHOCK[1] - strike); k = st / st[-1]   # pressure front: a band of air that sinks and spreads from the middle to both sides
for s in (-1, 1): p = (s * k ** 0.6 + 1) * np.pi / 4; w = sum(air(n, lo, hi) * np.clip(1 - np.abs((1 - k) * 2.4 - i), 0, 1) for i, (lo, hi) in enumerate(((70, 180), (180, 480), (480, 1200)))) * np.exp(-k * 1.6) * edges(st, st[-1], 0.03, 0.8); place(hits, np.stack([w * np.cos(p), w * np.sin(p)]), strike, 0.20)

def updraft(d, bands, shape=1.0):   # noise that climbs through its bands
    n, st = seg(d); k = (st / d) ** shape; return sum(g * air(n, lo, hi) * np.clip(1 - np.abs(k * (len(bands) - 1) - i), 0, 1) for i, (lo, hi, g) in enumerate(bands))
# heat: a sizzle that climbs through TL.heat and hangs on until the Sun takes over
h0, h1 = HEAT; d = T_SUN - h0 + 0.1; n, st = seg(d); top = (h1 - h0) / d; lift = np.interp(st / d, [0, top, 1], [0, 1, 0.8]); loud = np.interp(st, [0, h1 - h0, h1 - h0 + 0.25, d - 0.15, d], [0, 1, 0.8, 0.45, 0]) ** 1.4
for p in (-0.6, 0.6):
    fizz = np.clip(lp(np.abs(noise(n)) ** 3, 60, 1), 0, None); fizz = 0.35 + 0.65 * fizz / fizz.max()
    s = sum(g * air(n, lo, hi) * np.clip(1 - np.abs(lift * 3 - i), 0, 1) for i, (lo, hi, g) in enumerate(((300, 700, 0.8), (700, 1500, 0.9), (1400, 2800, 0.8), (2400, 4200, 0.6))))
    place(sfx, s * fizz * loud, h0, 0.30, p)
place(sfx, (sweep(130 * 2 ** (1.6 * lift)) + 0.35 * sweep(262 * 2 ** (1.6 * lift))) * loud * (0.8 + 0.2 * np.sin(TAU * 11 * st)), h0, 0.10)
for u in rng.random(70):   # crackles thicken with the heat
    t = h0 + (h1 - h0 + 0.5) * u ** 0.55; d = rng.uniform(0.008, 0.025); n, st = seg(d); f = rng.uniform(900, 2800); place(sfx, (np.sin(TAU * f * st) + 0.4 * air(n, f * 0.7, f * 1.5)) * np.exp(-st * 4.5 / d) * edges(st, d, 0.0015, 0.006), t, 0.22 * rng.uniform(0.3, 1), rng.uniform(-0.8, 0.8))

# the Sun: a deep roar that boils slowly, loudest where nobody talks
glow = env(T_SUN - 0.25, T_SUN + 0.35, T_CH - 0.35, T_CH + 0.15)
for c in (0, 1):
    boil = lambda f, a: np.clip(1 + a * lp(noise(N), f) * np.sqrt(SR / 2 / f), 0.2, 2.2)
    sfx[c] += (0.55 * air(N, 34, 110) * boil(2.2, 0.4) + 0.62 * air(N, 95, 280) * boil(3.1, 0.45) + 0.34 * air(N, 260, 750) * boil(4.5, 0.6) + 0.10 * air(N, 700, 1700) * boil(7, 0.7)) * glow * 0.21

# the blink: a tiny downward zip shuts the picture off
d = 0.16; _, st = seg(d); place(sfx, sweep(1500 * 2 ** (-3.2 * st / d)) * edges(st, d, 0.01, 0.07), BLINK[0] - 0.04, 0.24)
# air rushing up to the clap
d = strike - T_TH - 0.02; _, st = seg(d); w = updraft(d, ((140, 320, 0.8), (320, 750, 0.9), (750, 1700, 0.8), (1700, 3400, 0.55)), 1.3) * (st / d) ** 1.6 * edges(st, d, 0.2, 0.04)
for p in (-0.5, 0.5): place(sfx, w if p < 0 else np.roll(w, 700), T_TH, 0.26, p)

# lightning over the globe: soft ticks far away, 44 a second while the number is spoken
said = next((w['t0'] for w in WORDS if w['w'].startswith('44')), T_EARTH + 2.7); far = bus(); t = T_EARTH + 0.4
while t < 28.9:
    d = rng.uniform(0.006, 0.02); n, st = seg(d); f = rng.uniform(1100, 3300); place(far, (np.sin(TAU * f * st) + 0.5 * air(n, f * 0.7, f * 1.4)) * np.exp(-st * 4.5 / d) * edges(st, d, 0.0015, 0.005), t, 0.11 * rng.uniform(0.25, 1) ** 1.5, rng.uniform(-0.95, 0.95))
    t += rng.exponential(1 / np.interp(t, [said - 0.6, said, said + 1.8, said + 2.6, 28.9], [16, 44, 44, 16, 5]))
sfx += reverb(lp(far, 3600), 1.6, 0.4)

def pop(k):
    _, st = seg(0.1); return sweep(420 + 40 * (k % 5) + 480 * np.exp(-st * 70)) * np.exp(-st * 45) * edges(st, 0.1, 0.003, 0.03)
for k, t in enumerate(w[1] for h in TL['headlines'] for l in h['lines'] for w in l if w[1] >= 0): place(sfx, pop(k), t, 0.40)

def whoosh(dur):
    n, st = seg(dur); k = st / dur; x = noise(n); out = np.zeros(n)
    for i, (lo, hi) in enumerate([(180, 450), (450, 1000), (1000, 2200), (2200, 4500)]): out += (1 - 0.13 * i) * bp(x, lo, hi) * np.clip(1 - np.abs(np.sin(np.pi * k) * 2.6 - i), 0, 1)
    return out * np.sin(np.pi * k) ** 2
for t in TL['wipes']:   # loudest as the wipe crosses the middle
    w = whoosh(0.7); p = (np.linspace(-0.7, 0.7, len(w)) + 1) * np.pi / 4; place(sfx, np.stack([w * np.cos(p), w * np.sin(p)]), t - 0.35, 0.55)

for k, m in enumerate([78, 81, 86, 90]): place(sfx, bell(m, 1.5, 0.9), TL['chime'] + k * 0.08, 0.19, -0.45 + 0.3 * k)
sfx, hits = reverb(sfx, 1.0, 0.14), reverb(hits, 2.4, 0.2, 2200)
hits *= curve([(0, 1), (T_CH - 0.4, 1), (T_CH + 0.1, 0), (strike - 0.2, 0), (strike - 0.1, 1), (DUR, 1)])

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
