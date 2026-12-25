"""LOW FOLD sound: narration, sound design and score, everything synthesised (numpy/scipy, seeded).
  python3 mix.py cues                 rebuild src/cues.json from src/narration.json
  python3 mix.py <0-8|all> <outDir>   write ch<N>.wav: 48 kHz stereo 24 bit, exactly frames/24 seconds
MIX_STEMS=1 also writes ch<N>_voice.wav and ch<N>_bed.wav for level checks."""
import json, os, sys
for k in ('OMP_NUM_THREADS', 'OPENBLAS_NUM_THREADS', 'MKL_NUM_THREADS'): os.environ[k] = '1'
import numpy as np
import soundfile as sf
from scipy.ndimage import maximum_filter1d, minimum_filter1d
from scipy.signal import butter, fftconvolve, resample_poly, sosfilt, sosfiltfilt

SR = 48000
TAU = 2 * np.pi
ROOT = os.environ.get('LF_ROOT') or os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')   # LF_ROOT: a recut (tools/recut.py)
NAR = json.load(open(f'{ROOT}/src/narration.json'))
START = np.cumsum([0] + [c['frames'] / 24 for c in NAR])   # film time at which each chapter begins

# ======================================================================================= cues
def build_cues():
    L = {l['id']: l for c in NAR for l in c['lines']}
    a = lambda i, k=0: L[i]['subs'][k][0]      # start of phrase k of line i
    b = lambda i, k=-1: L[i]['subs'][k][1]     # its end
    t0 = lambda i: L[i]['t0']
    t1 = lambda i: L[i]['t1']
    D = [c['frames'] / 24 for c in NAR]
    C = [dict() for _ in NAR]
    C[0] = dict(firstDot=[0.3], whirr=[[0.3, t1('0.5') + 0.95]], beeps=[t1('0.5') + 1.35], titleHit=[t1('0.5') + 4.1], titleGone=[D[0] - 1.0],
                corner=[a('0.3', 1)], notBlurred=[t0('0.4')])
    arrive = b('1.5', 0) + 0.2
    C[1] = dict(van=[[0.0, arrive]], drone=[[1.2, D[1]]], houseSeen=[a('1.5', 1)], vanStops=[arrive], engineOff=[arrive + 1.1], vanDoor=[t0('1.8') + 1.0], caseOut=[b('1.8', 0) - 0.2],
                slate=[a('1.8', 1) + 1.55], key=[t1('1.8') + 0.3], latch=[t1('1.8') + 1.1], doorOpens=[t1('1.8') + 1.3], doorCloses=[t1('1.8') + 2.75])
    al = b('2.9') + 0.75; full = b('2.10')
    C[2] = dict(caseDown=[1.1], noDoors=[t0('2.2')], frontDoor=[a('2.4', 1)], mirrorsSeen=[t0('2.5')], glassSwell=[[t1('2.4') + 0.2, t0('2.6') + 3]], chairSeen=[t0('2.7')], sitDown=[b('2.9') + 0.35],
                mirrorsAlign=[al + (full - al) * k / 13 for k in range(14)], heldNote=[[al + 0.3, D[2]]], allAligned=[full], getUp=[t1('2.13') + 0.35])
    s0, s1 = a('3.8', 1) + 0.1, t1('3.8') + 2.45; jit = [0, .05, -.04, .06, 0, -.05, .04, .02, -.04, .05, -.02, .04, -.03, 0]
    C[3] = dict(whirr=[[0.0, t1('3.0') + 0.1], [a('3.2', 1) + 1.4, t1('3.2') - 0.12], [a('3.9') + 1.2, t1('3.9') - 0.12], [t0('3.10') + 0.5, t1('3.11') + 0.05], [a('3.13', 1) - 0.1, a('3.13', 3) - 0.2]],
                beeps=[t1('3.0') + 0.45, t1('3.2') + 0.05, t1('3.9') + 0.05, t1('3.11') + 0.35, t1('3.13') + 0.05], startTablet=[a('3.2', 1) + 1.3], tooManyRooms=[t0('3.4')], falseRooms=[[t0('3.4'), t1('3.5')]],
                mirrorScrape=[s0 + (s1 - s0) * k / 13 + jit[k] for k in range(14)], heldNote=[[0.0, s1 + 0.15]], torchOn=[b('3.9', 2) - 1.9], roomsDone=[a('3.9', 3), a('3.9', 5), a('3.9', 7)],
                board=[t1('3.11') + 1.45, t1('3.14') + 0.9])
    C[4] = dict(whirr=[[0.0, D[4]]], mug=[1.3], tabletStart=[a('4.0', 6) + 0.9], dustHouse=[[t0('4.1'), t1('4.2')]], roofLift=[[a('4.2'), b('4.2', 0)]], coatStand=[a('4.2', 1)], zoomIn=[[t0('4.4'), t1('4.4') + 0.5], [t0('4.9'), t1('4.9')]],
                clickFloor=[b('4.5', 3) - 1.85], clickTop=[b('4.5', 3) - 0.45], measured=[a('4.5', 4)], bentNeck=[t0('4.7')], bentSwell=[[t1('4.7') + 0.1, t0('4.8') + 0.6]], ghostApart=[a('4.8', 3)],
                scanSnap=[t1(f'4.{k}') + 0.07 for k in (12, 13, 14, 15)], shapeInScan=[a('4.13', 2), a('4.14', 2), a('4.15', 2), a('4.16', 2)], turnedToScanner=[t1('4.18')], farPiano=[t1('4.18') + 1.1])
    ws = t1('5.18') + 4.2
    C[5] = dict(whirr=[[0.0, ws]], tableKnock=[0.35], flaskFalls=[0.55], flaskRoll=[[1.5, b('5.0', 1) - 0.4]], flaskStops=[b('5.0', 1) - 0.38], notebookSeen=[a('5.0', 2)], untie=[a('5.1', 1) - 0.1],
                pageTurn=[t1('5.1') + 0.1, t1('5.8') + 0.1, t0('5.12') - 0.55, a('5.12', 1) - 0.05], entries=[t0('5.3'), t0('5.4'), t0('5.5'), t0('5.6'), t0('5.7')], kitchenLine=[a('5.7', 1)], farPiano=[t1('5.7') + 0.6],
                sightLines=[[t1('5.13') + 0.8, t1('5.15')]], everythingElseDrops=[[t0('5.18'), t1('5.18') + 0.4]], beeps=[ws + 0.4], silence=[[ws + 0.86, D[5]]])
    st = t1('6.3') + 0.3
    C[6] = dict(board=[t1('6.1') + 0.7], pressStart=[st], whirr=[[st + 0.15, t1('6.13') + 0.15]], scanStripes=[[t0('6.4'), t1('6.6')]], stripeFireplace=[a('6.4', 2)], stripeWindow=[a('6.4', 3)], stripeWall=[a('6.4', 4)], stripeDoorway=[a('6.4', 5)],
                inTheDoorway=[t0('6.5')], battery=[t0('6.7')], slide=[[t0('6.9'), t1('6.10')]], smear=[[t0('6.10'), t1('6.10')]], mirrorTurnedBack=[b('6.12', 1) - 1.4], latch=[t1('6.12') + 0.12], frontDoorOpens=[t0('6.13') + 0.3],
                whirrDies=[t1('6.13') + 0.15], torchTurns=[a('6.15', 0) + 1.3], behindChair=[a('6.16', 1)], walkBack=[[t0('6.18') + 0.9, b('6.18', 1)]], vanDoor=[b('6.18', 2) - 1.0], engineStart=[b('6.18', 2) + 0.05], headlights=[a('6.18', 3) + 1.95],
                reverse=[[t0('6.19'), D[6]]], laneBends=[t0('6.20')], houseHidden=[[t1('6.20') + 0.4, t1('6.20') + 3.8]], emptyDoorway=[t1('6.20') + 2.6])
    C[7] = dict(traffic=[[0.0, D[7]]], board=[t1('7.2') + 0.6], fridgeStops=[t1('7.3') + 0.5], itWalked=[t0('7.4')], doorOff=[b('7.5', 0) - 0.95], mirrorsUp=[a('7.5', 1) + 0.35, a('7.5', 1) + 0.95], chairDown=[b('7.5', 2) - 0.25],
                hallwayHeld=[[t0('7.6'), t1('7.7')]], phoneCall=[t0('7.9')], scanSent=[a('7.9', 2) + 1.4], coatStandAnswer=[t0('7.10')], looksUp=[a('7.11')], hallEmpty=[a('7.11', 1)], flatDoorOpen=[[t1('7.10') + 0.3, b('7.13', 3)]],
                backAgain=[a('7.13', 4)], drone=[[t1('7.11'), D[7]]], farPiano=[t1('7.15') + 0.9])
    ws = t1('8.14') + 2.7
    C[8] = dict(whirr=[[0.0, ws]], lastLine=[t0('8.1')], pushEnds=[t0('8.7')], iDontKnowYou=[t0('8.7')], recallWindow=[a('8.8', 2)], recallStairsMirror=[a('8.8', 3)], recallKitchenDoorway=[a('8.8', 4)], itWalks=[a('8.10')], iDid=[t0('8.13')],
                beeps=[ws + 2.2], black=[ws + 2.65], silence=[[ws + 2.85, D[8]]])
    r = lambda x: [round(float(v), 3) for v in x] if isinstance(x, list) else round(float(x), 3)
    out = {'about': 'Chapter-local seconds. Every value is a list; a number is a moment, a pair is [start, end]. beeps = onset of the first of the two; the second starts secondBeep later, both are over after beepsLength. mirrorScrape and mirrorsAlign follow the order of MIRRORS in plan.js.',
           'secondBeep': 0.2, 'beepsLength': 0.31, 'chapters': [dict(ch=i, dur=round(D[i], 4), **{k: [r(v) for v in vs] for k, vs in c.items()}) for i, c in enumerate(C)]}
    for c in out['chapters']:
        for k, vs in c.items():
            if isinstance(vs, list): assert all(0 <= x <= c['dur'] + 0.001 for v in vs for x in (v if isinstance(v, list) else [v])), (c['ch'], k, vs)
    s = json.dumps(out); s = s.replace('"chapters": [', '"chapters": [\n').replace('}, {"ch"', '},\n{"ch"')
    open(f'{ROOT}/src/cues.json', 'w').write(s + '\n')
    return out
if __name__ == '__main__' and sys.argv[1] == 'cues': build_cues(); sys.exit()

# ======================================================================================= small tools
_rng = np.random.default_rng(803)
def seeded(k): global _rng; _rng = np.random.default_rng(k)
def noise(n): return _rng.standard_normal(n)
def db(x): return 10 ** (x / 20)
def seg(d): n = int(d * SR); return n, np.arange(n) / SR
def filt(x, kind, fc, o=2): return sosfilt(butter(o, fc, kind, fs=SR, output='sos'), x)
def lp(x, fc, o=2): return filt(x, 'low', fc, o)
def hp(x, fc, o=2): return filt(x, 'high', fc, o)
def bp(x, lo, hi, o=2): return filt(x, 'band', [lo, hi], o)
def ramp(st, a, b): return np.sin(np.clip((st - a) / max(b - a, 1e-6), 0, 1) * np.pi / 2) ** 2   # 0 before a, 1 after b
def edges(st, d, a, r): return ramp(st, 0, a) * (1 - ramp(st, d - r, d))
def sweep(f): return np.sin(TAU * np.cumsum(f) / SR)
def unit(x): return x / np.max(np.abs(x))
def smooth(x, k): h = np.hanning(int(k) + 2)[1:-1]; return fftconvolve(np.pad(x, (len(h) // 2, len(h) - 1 - len(h) // 2), 'edge'), h / h.sum(), 'valid')
def stereo(m, pan=0.0): a = (pan + 1) * np.pi / 4; return np.stack([m * np.cos(a), m * np.sin(a)]) * np.sqrt(2)

# K weighting (ITU-R BS.1770, 48 kHz) and gated loudness
KS = np.array([[1.53512485958697, -2.69169618940638, 1.19839281085285, 1, -1.69065929318241, 0.73248077421585], [1, -2, 1, 1, -1.99004745483398, 0.99007225036621]])
def kpow(x, step=480): y = sosfilt(KS, x, axis=-1) ** 2; y = y.sum(axis=0) if y.ndim > 1 else 2 * y; return y[: len(y) // step * step].reshape(-1, step).mean(axis=1)
def lufs(x):   # x (2, n), or mono meaning the same in both channels
    p = kpow(np.atleast_1d(x)); w = np.convolve(p, np.ones(40) / 40, 'valid')[::10]; L = lambda q: -0.691 + 10 * np.log10(np.mean(q) + 1e-20)
    g = w[w > 10 ** ((-70 + 0.691) / 10)]
    if not len(g): return -99.0
    return L(g[g > 10 ** ((L(g) - 10 + 0.691) / 10)])
def level(x, target): return x * db(target - lufs(x))   # set a steady sound to a loudness

# ======================================================================================= rooms (impulse responses)
def room(rt, bright, pre, early, lo=150, seed=1, n_early=14, spread=0.03, width=1.0):
    seeded(seed); n = int((pre + rt * 1.1) * SR); out = np.zeros((2, n)); i0 = int(pre * SR)
    for c in (0, 1):
        m = n - i0; st = np.arange(m) / SR; y = noise(m) * np.exp(-6.9 * st / rt) * ramp(st, 0, 0.02)
        out[c, i0:] = hp(lp(y, bright, 1), lo)
    if width < 1: mid = out.mean(axis=0); out = mid + (out - mid) * width
    out /= np.sqrt(np.sum(out ** 2) / 2)
    for k in range(n_early):
        i = i0 + int(spread * SR * (k + _rng.random()) / n_early); out[_rng.integers(0, 2), min(i, n - 1)] += early * _rng.choice([-1, 1]) * (1 - k / n_early)
    out = np.stack([lp(out[0], bright, 1), lp(out[1], bright, 1)])
    return out / np.sqrt(np.sum(out ** 2) / 2)
ROOMS = {   # impulse response, dry gain, wet gain, tone of the dry part
    'close': (lambda: room(0.35, 5200, 0.002, 0.5, seed=11), 1.0, 0.16, None),
    'hall': (lambda: room(1.25, 3600, 0.008, 0.6, seed=12, spread=0.06), 0.8, 0.42, 6500),          # bare stone, no doors
    'across': (lambda: room(1.1, 2600, 0.014, 0.6, seed=13, spread=0.05), 0.30, 0.8, 2600),          # the next room, seen through two doorways
    'upstairs': (lambda: room(1.4, 2500, 0.02, 0.5, seed=14, spread=0.07), 0.42, 0.75, 2800),
    'far': (lambda: room(1.8, 1700, 0.035, 0.4, seed=15, spread=0.09), 0.10, 0.9, 1700),
    'flat': (lambda: room(0.28, 3000, 0.002, 0.5, seed=16, spread=0.012), 0.9, 0.22, 7000),
    'out': (lambda: room(0.5, 2500, 0.03, 0.2, seed=17, spread=0.1), 1.0, 0.06, None),
    'space': (lambda: room(3.6, 2300, 0.03, 0.2, seed=18, spread=0.12), 0.35, 0.75, 3000),
}
_ir = {}
def ir(name):
    if name not in _ir: _ir[name] = ROOMS[name][0]()
    return _ir[name]
def inroom(m, name, pan=0.0):
    h = ir(name); _, dg, wg, tone = ROOMS[name]; n = len(m) + h.shape[1]; out = np.zeros((2, n)); d = lp(m, tone, 1) if tone else m
    out[:, :len(m)] = stereo(d, pan) * dg
    w = stereo(m, pan * 0.4)
    for c in (0, 1): out[c, :n - 1] += fftconvolve(w[c], h[c]) * wg
    out[:, -480:] *= np.linspace(1, 0, 480)
    return out

# ======================================================================================= loops: seamless, always read by film time, so two chapters meet sample-exactly
def loop_noise(T, pts, seed, ch=2):   # circular noise with a drawn spectrum: pts = [(Hz, dB)]
    r = np.random.default_rng(seed); n = int(T * SR); f = np.fft.rfftfreq(n, 1 / SR); lg = np.interp(np.log(np.maximum(f, 1)), np.log([p[0] for p in pts]), [p[1] for p in pts], left=-120, right=-120)
    out = np.stack([np.fft.irfft(db(lg) * (r.standard_normal(len(f)) + 1j * r.standard_normal(len(f))), n) for _ in range(ch)])
    return out / np.sqrt(np.mean(out ** 2))
def slow(T, seed, kmax=8, depth=1.0):   # slow periodic wander, mean 0, about -1..1
    r = np.random.default_rng(seed); x = np.arange(int(T * SR)) / (T * SR) * TAU; y = sum(np.sin(k * x + r.random() * TAU) / np.sqrt(k) for k in range(1, kmax + 1)); return depth * y / np.max(np.abs(y))
def circ(x, h): n = x.shape[-1]; H = np.zeros((2, n)); [np.add.at(H[c], np.arange(h.shape[1]) % n, h[c]) for c in (0, 1)]; return np.fft.irfft(np.fft.rfft(x) * np.fft.rfft(H), n)
_loops = {}
def loop(name):
    if name not in _loops: _loops[name] = LOOPS[name]()
    return _loops[name]
def read(name, T0, n):   # n samples of a loop from film time T0
    x = loop(name); i = int(round(T0 * SR)) % x.shape[1]; k = (i + np.arange(n)) % x.shape[1]; return x[:, k]

T_W = 12.0
def whirr_dry():   # THE WHIRR: one small motor, a little air, one faint flutter per turn of the head
    n = int(T_W * SR); x = np.arange(n) / SR; q = lambda f: round(f * T_W) / T_W; rot = q(2.5)
    wob = 0.9 * np.sin(TAU * q(0.42) * x) + 0.5 * np.sin(TAU * q(1.08) * x + 1); s = np.zeros((2, n))
    for h, g in ((1, .55), (2, 1.0), (3, .62), (4, .4), (5, .2), (6, .13), (8, .06)):
        for c, dp in ((0, 0.0), (1, 0.7)): s[c] += g * (np.sin(TAU * q(238) * h * x + h * wob * 0.35 + dp * h) + 0.35 * np.sin(TAU * q(239.4) * h * x + 1.3 * h + dp))
    s *= 1 + 0.10 * np.sin(TAU * rot * 2 * x)
    air = loop_noise(T_W, [(250, -30), (500, -10), (900, 0), (1500, -1), (2600, -6), (4200, -16), (7000, -34)], 21)
    air *= 1 + 0.34 * np.stack([np.sin(TAU * rot * x), np.sin(TAU * rot * x - 0.9)]) + 0.10 * np.sin(TAU * rot * 3 * x + 0.5)
    y = s / np.sqrt(np.mean(s ** 2)) * 0.55 + air * 0.8
    return y / np.sqrt(np.mean(y ** 2))
def whirr_in(name):
    x = loop('whirr'); _, dg, wg, tone = ROOMS[name]; d = x
    if tone: N = x.shape[1]; f = np.fft.rfftfreq(N, 1 / SR); d = np.fft.irfft(np.fft.rfft(x) / np.sqrt(1 + (f / tone) ** 2), N)
    y = d * dg + circ(x, ir(name)) * wg; return level(np.tile(y, 2), -30)[:, : y.shape[1]]
def tone_house():   # wind over the chimney, air through a house with no doors
    T = 47.0; y = 0.5 * loop_noise(T, [(60, -14), (120, -4), (250, 0), (600, -9), (1500, -20), (4000, -34), (9000, -50)], 31)
    for i, (f, g) in enumerate(((205, .9), (318, .8), (455, .55), (702, .28))): y += g * loop_noise(T, [(f * .84, -40), (f * .95, -3), (f, 0), (f * 1.06, -3), (f * 1.2, -40)], 32 + i) * np.clip(0.42 + 0.62 * np.stack([slow(T, 40 + i, 9), slow(T, 40 + i, 9) * .7 + .3 * slow(T, 50 + i, 9)]), 0.02, None) ** 1.6
    return level(y, -30)
def tone_wind():   # outside, over fields
    T = 53.0; y = 0.35 * loop_noise(T, [(50, -10), (100, -2), (220, 0), (600, -7), (1400, -15), (4000, -30), (9000, -46)], 61)
    for i, (f, g) in enumerate(((160, .9), (290, 1), (520, .7), (980, .35))): y += g * loop_noise(T, [(f * .6, -30), (f * .85, -4), (f, 0), (f * 1.2, -4), (f * 1.7, -30)], 62 + i) * np.clip(0.45 + 0.6 * np.stack([slow(T, 70 + i, 12), slow(T, 80 + i, 12)]), 0.02, None) ** 1.5
    return level(y, -30)
def tone_drizzle():
    T = 23.0; n = int(T * SR); y = loop_noise(T, [(500, -26), (1200, -10), (2500, -2), (4500, 0), (7000, -5), (12000, -18), (16000, -40)], 91) * (1 + 0.15 * slow(T, 92)); r = np.random.default_rng(93)
    m, st = seg(0.02); drops = np.zeros((2, n))
    for _ in range(700):
        f = r.uniform(1200, 4200); i = r.integers(0, n); g = r.random() ** 3 * 5; a = r.random(); k = (i + np.arange(m)) % n; s = np.sin(TAU * f * st) * np.exp(-st * 380) * ramp(st, 0, 0.0008) * g; drops[0, k] += s * np.sqrt(a); drops[1, k] += s * np.sqrt(1 - a)
    return level(y + drops, -30)
def tone_traffic():   # a street with a few cars, heard through double glazing
    T = 41.0; n = int(T * SR); x = np.arange(n) / SR; y = 0.35 * loop_noise(T, [(50, -6), (110, 0), (300, -5), (700, -12), (1500, -22), (4000, -44)], 101); r = np.random.default_rng(102)
    for i, c in enumerate((3.5, 11.2, 16.8, 25.0, 30.3, 37.6)):
        d = np.abs((x - c + T / 2) % T - T / 2); w = r.uniform(1.0, 1.9); e = np.exp(-(d / w) ** 2) + 0.35 * np.exp(-(d / (w * 2.6)) ** 2); p = np.clip(((x - c + T / 2) % T - T / 2) / w / 2, -1, 1) * r.choice([-1, 1])
        y += r.uniform(0.7, 1.3) * loop_noise(T, [(80, -12), (170, -2), (420, 0), (900, -5), (1900, -18), (4000, -40)], 103 + i) * e * np.sqrt(np.stack([1 - .6 * p, 1 + .6 * p]))
    return level(y, -30)
def tone_fridge():
    T = 9.0; x = np.arange(int(T * SR)) / SR; y = sum(g * np.sin(TAU * f * x + f) for f, g in ((50, .5), (100, 1), (150, .35), (200, .6), (300, .4), (400, .28), (500, .15), (700, .08))) * (1 + 0.06 * np.sin(TAU * 10 / 9 * x)); return level(np.stack([y, np.roll(y, 57)]) + 0.05 * loop_noise(T, [(200, -6), (500, 0), (1500, -18), (3000, -40)], 111), -30)
def tone_neighbours():   # a television through a wall: the rhythm of talk, no words
    T = 37.0; n = int(T * SR); r = np.random.default_rng(121); e = np.zeros(n); i = 0
    while i < n:
        if r.random() < 0.16: i += int(r.uniform(0.6, 2.2) * SR); continue
        m = int(r.uniform(0.10, 0.26) * SR); e[i:i + m] += (np.sin(np.pi * np.arange(m) / m) ** 2 * r.uniform(0.4, 1))[: max(0, n - i)]; i += int(m * 0.85)
    y = loop_noise(T, [(120, -20), (190, 0), (330, -1), (520, -6), (900, -20), (1800, -46)], 122); x = np.arange(n) / SR
    y = y * 0.6 + sum(np.sin(TAU * round(122 * h * T) / T * x + 2.2 * h * slow(T, 123, 30)) / h for h in (1, 2, 3, 4)); return level(y * e, -30)
def tone_drone():   # score: a low, slowly turning chord of three pitches; the upper partials are what a phone can carry
    T = 60.0; x = np.arange(int(T * SR)) / SR; q = lambda f: round(f * T) / T; y = np.zeros((2, len(x)))
    for i, (f, g) in enumerate(((73.42, 1), (73.61, .8), (110.0, .7), (110.31, .5), (146.9, .4), (174.5, .32), (220.4, .20), (293.3, .13), (349.6, .08), (440.9, .05))):
        for c in (0, 1): y[c] += g * np.sin(TAU * q(f) * x + i * 1.7 + c * 0.9) * (0.62 + 0.38 * slow(T, 130 + i + 20 * c, 7))
    y += 0.10 * loop_noise(T, [(60, -10), (150, 0), (300, -6), (800, -24), (2000, -50)], 139); return level(y, -30)
def tone_held():   # THE HELD NOTE: bowed glass on one pitch, two bows that never quite agree
    T = 60.0; x = np.arange(int(T * SR)) / SR; q = lambda f: round(f * T) / T; y = np.zeros((2, len(x))); f0 = 440.0
    for i, (r, g) in enumerate(((1, 1), (1.0008, .32), (0.5, .30), (2.0, .13), (2.0025, .06), (3.01, .035), (1.4983, .05))):
        for c in (0, 1): y[c] += g * np.sin(TAU * q(f0 * r) * x + i * 2.1 + c * 1.1) * (0.8 + 0.2 * slow(T, 150 + i + 20 * c, 20))
    y += 0.10 * loop_noise(T, [(380, -40), (425, -4), (440, 0), (456, -4), (520, -40)], 159); return level(y, -30)
LOOPS = {'whirr': whirr_dry, 'house': tone_house, 'wind': tone_wind, 'drizzle': tone_drizzle, 'traffic': tone_traffic, 'fridge': tone_fridge, 'neighbours': tone_neighbours, 'drone': tone_drone, 'held': tone_held}
for _s in ('close', 'hall', 'across', 'upstairs'): LOOPS['whirr_' + _s] = (lambda s: lambda: whirr_in(s))(_s)

# ======================================================================================= one-shots (mono, peak about 1)
def beep_pair():   # THE TWO BEEPS: the same samples every time
    n, st = seg(0.34); out = np.zeros(n); m, s2 = seg(0.105); e = edges(s2, 0.105, 0.005, 0.022)
    p = (np.sin(TAU * 1865 * s2) + 0.10 * np.sin(TAU * 3730 * s2) + 0.035 * np.sin(TAU * 5595 * s2)) * e
    for o in (0.0, 0.2): i = int(o * SR); out[i:i + m] += p
    return unit(out)
def board():   # THE BOARD: takes the weight, holds it, gives it back
    seeded(201); n, st = seg(3.0); out = np.zeros(n)
    def body(scale, d=0.09):
        _, s = seg(d); return sum(g * np.sin(TAU * f * scale * s + p) * np.exp(-s * k) for f, g, k, p in ((236, .5, 38, 0), (418, .9, 48, .4), (655, 1, 60, 1.1), (1040, .8, 80, 2), (1610, .5, 110, .3), (2480, .28, 150, 1), (3500, .12, 200, 2)))
    def creak(a, d, r0, r1, r2, g, tight):   # stick and slip: clicks through the grain of the wood, their rate is the pitch of the creak
        t, ph = a, 0.0
        while t < a + d:
            u = (t - a) / d; rate = r0 + (r1 - r0) * np.sin(np.pi * u ** 0.8) + (r2 - r0) * u; t += 1 / max(rate, 6) * _rng.uniform(0.88, 1.13); u = min((t - a) / d, 1)
            i = int(t * SR); s = body(tight * (1 + 0.10 * np.sin(np.pi * u))) * g * np.sin(np.pi * min(u * 0.94 + 0.05, 1)) ** 0.7 * _rng.uniform(0.55, 1); j = min(n, i + len(s))
            if j > i: out[i:j] += s[: j - i]
    n2, s2 = seg(0.25); thud = (np.sin(TAU * 118 * s2) * np.exp(-s2 * 26) + 0.5 * np.sin(TAU * 310 * s2) * np.exp(-s2 * 45) + 0.25 * bp(noise(n2), 300, 1200) * np.exp(-s2 * 60)) * ramp(s2, 0, 0.012) * (1 - ramp(s2, 0.18, 0.25))
    out[:n2] += thud * 0.7; creak(0.06, 0.62, 24, 74, 40, 0.8, 1.0); creak(1.15, 1.35, 9, 38, 11, 0.42, 0.86)
    return unit(lp(hp(out, 90), 5200) * (1 - ramp(st, 2.7, 3.0)))
def metal(fs, d, dec, seed, hit=0.3):
    seeded(seed); n, st = seg(d); s = sum(g * np.sin(TAU * f * st + _rng.random() * 6) * np.exp(-st * dec * (0.6 + f / 3000)) for f, g in fs); return unit((s + hit * bp(noise(n), 1200, 5000) * np.exp(-st * 220)) * edges(st, d, 0.0012, 0.03))
def key(seed=211):
    n, st = seg(0.7); out = np.zeros(n)
    for t, g, f in ((0, .5, 3900), (.05, .3, 4700), (.11, .55, 3500), (.24, .4, 4300), (.33, 1, 1900), (.52, .8, 1450)): s = metal([(f, 1), (f * 1.47, .6), (f * 2.1, .3)], 0.12, 34, int(seed + f)); i = int(t * SR); out[i:i + len(s)] += s[: n - i] * g
    return unit(out)
def latch():
    n, st = seg(0.5); out = np.zeros(n)
    for t, g, f in ((0, .7, 900), (.09, 1, 640), (.13, .4, 1500)): s = metal([(f, 1), (f * 1.7, .7), (f * 2.76, .4), (f * .42, .6)], 0.22, 30, int(220 + f), 0.6); i = int(t * SR); out[i:i + len(s)] += s[: n - i] * g
    return unit(out)
def hinge(d=1.0, seed=231):   # a dry old hinge, low and short
    seeded(seed); n, st = seg(d); f = 330 * (1 + 0.25 * np.sin(np.pi * st / d)) * (1 + 0.012 * lp(noise(n), 30) * 40); s = sweep(f) * 0.6 + 0.5 * sweep(f * 2.02) + 0.3 * sweep(f * 3.4); r = 0.5 + 0.5 * np.sign(sweep(np.full(n, 41.0) + 18 * st)); return unit(bp(s * smooth(r, 90) + 0.15 * noise(n), 250, 2600) * edges(st, d, 0.2, 0.35))
def thump(f=95, d=0.6, dec=13, seed=241, knock=0.6):
    seeded(seed); n, st = seg(d); return unit((np.sin(TAU * f * st) * np.exp(-st * dec) + 0.6 * np.sin(TAU * f * 2.3 * st + 1) * np.exp(-st * dec * 1.7) + 0.35 * np.sin(TAU * f * 4.7 * st) * np.exp(-st * dec * 3) + knock * bp(noise(n), 250, 1500) * np.exp(-st * 55)) * edges(st, d, 0.004, 0.1))
def scrape(k, d=0.30):   # a screw bracket turning, a little glass in it
    seeded(300 + k); n, st = seg(d); f = _rng.uniform(1150, 1500); g = 0.5 + 0.5 * np.sin(TAU * np.cumsum(38 + 22 * st / d + 6 * lp(noise(n), 40) * 20) / SR); s = 0.6 * sweep(f * (1 + 0.12 * st / d)) + 0.35 * sweep(f * 1.93 * (1 + 0.1 * st / d)) + 0.9 * bp(noise(n), 900, 3400)
    out = s * (0.25 + 0.75 * g ** 2) * edges(st, d, 0.05, 0.12); t = metal([(1700, .6), (2600, .4), (610, 1)], 0.1, 50, 330 + k); i = n - len(t); out[i:] += t * 0.7; return unit(out)
def slate():
    seeded(251); n, st = seg(0.6); return unit(bp(noise(n), 500, 3800) * (0.4 + 0.6 * np.abs(sweep(27 + 20 * st))) * edges(st, 0.6, 0.15, 0.3) + 0.6 * np.concatenate([np.zeros(n - 4800), metal([(980, 1), (1730, .7), (2700, .4)], 0.1, 60, 252)]))
def page(seed):
    seeded(seed); n, st = seg(0.75); e = np.exp(-((st - .16) / .09) ** 2) + 0.8 * np.exp(-((st - .43) / .12) ** 2); cr = np.zeros(n); i = _rng.integers(int(.08 * SR), int(.6 * SR), 60); cr[i] = _rng.standard_normal(60) * 9
    return unit((bp(noise(n), 1100, 5200) * 0.8 + bp(cr, 900, 4500) * 3) * e * edges(st, 0.75, 0.02, 0.1))
def flask_fall():
    n, st = seg(1.3); out = np.zeros(n); t, dt, g = 0.0, 0.31, 1.0
    for k in range(8):
        s = metal([(720 + 13 * k, 1), (1190, .7), (1874, .5), (2960, .3), (4300, .12), (265, .8)], 0.32, 15, 260 + k, 0.6); i = int(t * SR); j = min(n, i + len(s)); out[i:j] += s[: j - i] * g; t += dt; dt *= 0.62; g *= 0.62
    return unit(out)
def flask_roll(d):   # slower and slower over the boards
    seeded(271); n, st = seg(d); u = st / d; rate = 2.7 * (1 - u) ** 0.9 + 0.35; ph = np.cumsum(rate) / SR; lump = 0.55 + 0.45 * np.cos(TAU * ph) + 0.2 * np.cos(2 * TAU * ph + 1)
    s = bp(noise(n), 280, 1500) * 0.7 + 0.35 * bp(noise(n), 690, 760) * 3 + 0.25 * bp(noise(n), 1150, 1230) * 3; out = s * lump * (0.35 + 0.65 * rate / 3)
    for j in np.flatnonzero(np.diff(np.floor(ph * 1.6)) > 0): t = metal([(720, 1), (1190, .5), (330, .8)], 0.08, 55, 272, 0.5) * (0.5 + 1.2 * rate[j] / 3); m = min(n, j + len(t)); out[j:m] += t[: m - j]
    return unit(out * edges(st, d, 0.25, 0.5))
def chair_creak(seed=281, d=0.7):
    seeded(seed); n, st = seg(d); out = np.zeros(n); t = 0.03
    while t < d - 0.12:
        m, s = seg(0.05); f = 520 * _rng.uniform(.95, 1.05); i = int(t * SR); out[i:i + m] += (np.sin(TAU * f * s) + .6 * np.sin(TAU * f * 2.4 * s) + .3 * np.sin(TAU * f * 4.1 * s)) * np.exp(-s * 90) * np.sin(np.pi * t / d) * _rng.uniform(.5, 1); t += _rng.uniform(0.018, 0.04) * (1 + t / d)
    return unit(out)
def click(f=2100, d=0.05): _, st = seg(d); return unit(np.sin(TAU * f * st) * np.exp(-st * 150) * ramp(st, 0, .001) + 0.4 * np.sin(TAU * f * .47 * st) * np.exp(-st * 90) * ramp(st, 0, .001))
def switch(): n = int(.12 * SR); o = np.zeros(n); a = metal([(1500, 1), (2700, .5), (640, .6)], .05, 90, 291, .8); o[:len(a)] += a * .6; i = int(.045 * SR); o[i:i + len(a)] += a; return unit(o)
def drip(k): seeded(400 + k); _, st = seg(0.16); f = _rng.uniform(780, 1050); return unit(sweep(f * (1 + 0.5 * st / .16)) * np.exp(-st * 34) * ramp(st, 0, .003) + .3 * metal([(2300, 1)], .16, 60, 401))
def piano(m, d=6.0):   # far away, soft, one hammer
    _, st = seg(d); f = 440 * 2 ** ((m - 69) / 12); s = sum(np.sin(TAU * f * h * np.sqrt(1 + .0004 * h * h) * (1 + dt) * st + h) * np.exp(-st * (0.55 + 0.35 * h)) / h ** 1.5 for h in range(1, 8) for dt in (-.0004, .0005)); return unit(s * edges(st, d, .008, 1.5))
def bowed(d, f, seed, metalish=False, att=0.45, rel=0.5):   # a bowed glass or metal swell, slightly out with itself
    seeded(seed); n, st = seg(d); rs = ((1, 1), (2.76, .35), (5.40, .10), (1.51, .25)) if metalish else ((1, 1), (2.0, .16), (2.32, .22), (4.25, .05)); s = 0
    for r, g in rs:
        for dt in (-.0035, .0, .0042): s = s + g * np.sin(TAU * f * r * (1 + dt) * st + _rng.random() * TAU) * (0.75 + 0.25 * np.sin(TAU * _rng.uniform(.15, .5) * st + _rng.random() * TAU))
    return unit((s + 0.10 * bp(noise(n), f * .97, f * 1.03) * 6) * edges(st, d, d * att, d * rel))
def low_hit(f=65.4, d=2.4, full=1.0):   # one soft low hit; its upper partials (200 to 900 Hz) are the part a phone can play
    seeded(501); n, st = seg(d); gl = 1 + 0.25 * np.exp(-st * 30); s = sum(g * sweep(f * r * gl) * np.exp(-st * k) for r, g, k in ((1, .8, 2.0), (2, .8, 2.6), (3.02, .6 * full, 3.2), (4.1, .55 * full, 3.8), (6.3, .42 * full, 4.6), (8.2, .28 * full, 5.5), (11.4, .15 * full, 7)))
    return unit((s + 0.9 * bp(noise(n), 200, 1100) * np.exp(-st * 20)) * edges(st, d, .012, .5))
def title_hit():
    seeded(511); n, st = seg(5.4); s = sum(g * np.sin(TAU * 55 * r * st + _rng.random() * TAU) * np.exp(-st * k) * (1 + .2 * np.sin(TAU * w * st)) for r, g, k, w in ((1, 1, .55, .2), (2.003, .9, .6, .31), (2.99, .6, .75, .4), (4.21, .5, .8, .5), (5.43, .45, .85, .7), (7.9, .36, .95, .6), (10.6, .25, 1.1, .8), (14.9, .14, 1.5, 1)))
    return unit((s + .8 * bp(noise(n), 100, 700) * np.exp(-st * 12)) * edges(st, 5.4, .035, 1.8))
def engine(d, rev):   # rev: array of firing rate in Hz
    seeded(521); n = len(rev); ph = np.cumsum(rev) / SR; s = sum(g * np.sin(TAU * ph * h + h * h) for h, g in ((.5, .3), (1, 1), (1.5, .35), (2, .8), (3, .55), (4, .42), (6, .28), (8, .16), (11, .08))); return unit(s * (1 + .25 * lp(noise(n), 18) * 25) + .5 * bp(noise(n), 90, 500) * (0.7 + .3 * np.sin(TAU * ph)))
def tyres(n, seed=531):   # wet grit
    seeded(seed); g = np.zeros((2, n)); k = n // 260; i = _rng.integers(0, n, (2, k)); g[0, i[0]] = _rng.standard_normal(k); g[1, i[1]] = _rng.standard_normal(k); y = np.stack([bp(noise(n), 350, 2600) * .5 + bp(g[c], 700, 4200) * 7 for c in (0, 1)]); m = bp(noise(n), 300, 1800) * .45; return level(y + m, -30)
def step(seed):
    seeded(seed); n, st = seg(.34); g = np.zeros(n); i = _rng.integers(0, int(.22 * SR), 90); g[i] = _rng.standard_normal(90); return unit((bp(g, 600, 4200) * 6 + bp(noise(n), 300, 1600) * .35) * np.sin(np.pi * np.clip(st / .3, 0, 1)) ** .8 * edges(st, .34, .02, .1))
def van_door():
    n, st = seg(1.0); s = np.zeros(n); seeded(541); m = int(.55 * SR); s2 = np.arange(m) / SR; s[:m] += (bp(noise(m), 200, 1500) * edges(s2, .55, .2, .1)) * .5; t = thump(88, .42, 14, 542, 1.0); s[m:m + len(t)] += t[: n - m]; return unit(s)

# ======================================================================================= voice
VOICE_LUFS = -16.4
def shelf(x, f, g): y = sosfiltfilt(butter(1, f, 'low', fs=SR, output='sos'), x); return x + y * (db(g) - 1)
def compress(x, thr, ratio, att, rel):   # rms compressor on a 1 kHz control track
    q = SR // 1000; m = len(x) // q; p = 10 * np.log10((np.pad(x, (0, 0))[: m * q] ** 2).reshape(m, q).mean(axis=1) + 1e-12); p = 10 * np.log10(np.convolve(10 ** (p / 10), np.ones(12) / 12, 'same') + 1e-12)
    want = np.minimum(0, (thr - p) * (1 - 1 / ratio)); g = np.empty(m); c = 0.0; ka, kr = np.exp(-1 / att), np.exp(-1 / rel)
    for i, w in enumerate(want): k = ka if w < c else kr; c = w + (c - w) * k; g[i] = c
    return x * db(np.interp(np.arange(len(x)), np.arange(m) * q + q / 2, g))
def voice(ch, n):   # close, dry, warm; one level for the whole film
    lines = []
    for l in ch['lines']:
        a, sr = sf.read(f"{ROOT}/voice/{l['file']}"); a = resample_poly(a, SR // sr, 1); k = int(.004 * SR); a[:k] *= np.linspace(0, 1, k); a[-k:] *= np.linspace(1, 0, k)
        lines.append((int(round(l['t0'] * SR)), a, lufs(a) if len(a) > SR else None))
    mean = np.median([v for *_, v in lines if v is not None]); v = np.zeros(n)
    for i, a, g in lines:   # even out half of the difference between paragraphs, at most 2 dB
        a = a * db(mean * 0 + np.clip(0.5 * (mean - (g if g is not None else mean)), -2, 2)); v[i:i + len(a)] += a[: n - i]
    v = hp(v, 72); v *= db(-20 - lufs(v))
    v = shelf(v, 210, 2.2); v = v - 0.16 * sosfiltfilt(butter(1, [2600, 4600], 'band', fs=SR, output='sos'), v)   # chest up, edge down
    es = bp(v, 5200, 10500); e = np.sqrt(smooth(es ** 2, .012 * SR).clip(0)); v = v - es * np.clip(1 - 0.022 / (e + 1e-9), 0, 0.55)   # softer s
    v = compress(v, -24, 2.4, 6, 140); v = np.tanh(1.5 * v + 0.05) / 1.5; v = hp(v - v.mean(), 40)   # slow squeeze, a trace of even harmonics
    seeded(601); h = np.zeros((2, int(.07 * SR)))   # a very small room: a handful of early reflections, no tail
    for c in (0, 1):
        for _ in range(16): h[c, int(_rng.uniform(.0025, .06) * SR)] += _rng.choice([-1, 1]) * _rng.uniform(.3, 1)
        h[c] = lp(h[c] * np.exp(-np.arange(h.shape[1]) / SR / .02), 3200, 1)
    h /= np.sqrt((h ** 2).sum(axis=1, keepdims=True)); y = np.stack([v + db(-19) * fftconvolve(v, h[c])[:n] for c in (0, 1)])
    y *= db(VOICE_LUFS - lufs(y)); return limit(y, -2.6)
def limit(y, ceil):   # look-ahead peak limiter, oversampled detector
    p = np.max([np.abs(resample_poly(y[c], 4, 1)).reshape(-1, 4).max(axis=1) for c in (0, 1)], axis=0); g = np.minimum(1, db(ceil) / np.maximum(p, 1e-9)); w = int(.003 * SR) | 1
    g = minimum_filter1d(g, 2 * w + 1); return y * smooth(g, w * 2 - 1).clip(None, 1)

# ======================================================================================= one chapter
class Mix:
    def __init__(s, c, cues):
        s.c, s.q, s.n, s.T0 = c, cues, NAR[c]['frames'] * SR // 24, START[c]; s.tt = np.arange(s.n) / SR; s.D = s.n / SR
        s.amb, s.fol, s.sig, s.wh, s.free = (np.zeros((2, s.n)) for _ in range(5))   # free: sits in real gaps of the voice, never turned down
    def env(s, pts): v = np.interp(s.tt, [p[0] for p in pts], [p[1] for p in pts]); return np.where(v <= -79, 0, db(v + 30))   # points in LUFS; -80 is off
    def tone(s, name, pts, bus='amb'): getattr(s, bus)[:] += read(name, s.T0, s.n) * s.env(pts)
    def put(s, x, t, peak, space='hall', pan=0.0, bus='fol'):   # x mono; peak in dBFS of the dry hit
        y = (inroom(x, space, pan) if space else stereo(x, pan)); y = y * db(peak) / np.max(np.abs(y)); i = int(round(t * SR)); j = min(s.n, i + y.shape[1])
        if j < i + y.shape[1]: k = min(int(.25 * SR), j - i); y = y[:, : j - i].copy(); y[:, -k:] *= np.linspace(1, 0, k)
        getattr(s, bus)[:, i:j] += y[:, : j - i]
    def beeps(s, space='hall', g=0.0):
        for t in s.q['beeps']: s.put(beep_pair(), t, -15.5 + g, space, 0, 'free')
    def whirr(s, span, space, pts, up=0.9, down=0.32, fade_in=0.02, fade_out=0.02, pan=0.0):
        """The motor reads its loop by film time; it only leaves that clock while it spins up or down (up=None / down=None: it was / stays running)."""
        a, b = span; x = loop('whirr_' + space); n = s.n; rate = np.ones(n); g = ((s.tt >= a) & (s.tt <= b + (down or 0))).astype(float)
        if up: rate = np.where(s.tt < a + up, 0.35 + 0.65 * ramp(s.tt, a - 0.05, a + up), rate); g *= ramp(s.tt, a, a + up * 0.7)
        else: g *= ramp(s.tt, a, a + fade_in) if fade_in else 1
        if down: rate = np.where(s.tt > b, 1 - 0.72 * ramp(s.tt, b, b + down), rate); g *= 1 - ramp(s.tt, b, b + down)
        elif fade_out: g *= 1 - ramp(s.tt, b - fade_out, b)
        ph = np.cumsum(rate); m = min(int((a + (up or 0) + .5) * SR), n - 1); ph = ph - ph[m] + (s.T0 * SR + m); i0 = np.floor(ph + 1e-6); f = np.where(np.abs(ph - np.round(ph)) < 1e-5, 0, ph - i0); L = x.shape[1]; k = (i0.astype(np.int64)) % L
        y = x[:, k] * (1 - f) + x[:, (k + 1) % L] * f; s.wh += y * g * s.env(pts) * np.array([[np.sqrt(1 - pan)], [np.sqrt(1 + pan)]])
    def pull(s, *w):   # everything but the whirr, beeps and boards goes to nothing: (from, back at, seconds to return)
        for t, back, r in w: g = 1 - ramp(s.tt, t - .30, t - .02); g = np.maximum(g, ramp(s.tt, back, back + r)) if back is not None else g; s.amb *= g; s.fol *= g

def ch0(m, q):
    w0, w1 = q['whirr'][0]; m.whirr((w0, w1), 'close', [(0, -29), (3, -29), (5, -33), (50, -33), (52.2, -29), (m.D, -28)], up=1.6); m.beeps('close')
    m.put(title_hit(), q['titleHit'][0], -9, 'space', 0, 'sig'); m.put(bowed(5.0, 196, 610, True, .3, .6), q['titleHit'][0] + .3, -25, 'space', .3)
def ch1(m, q):
    van0, stop, off, close = 0, q['vanStops'][0], q['engineOff'][0], q['doorCloses'][0]; D = m.D
    cut = lambda pts, end=-80: pts + [(close + .28, pts[-1][1]), (close + .42, end), (D, end)]
    m.tone('wind', cut([(0, -80), (.02, -60), (1.0, -40), (stop, -40), (stop + 3, -35), (75, -34)])); m.tone('drizzle', cut([(0, -80), (.02, -60), (1, -41), (stop + 2, -39)]))
    m.tone('drone', [(0, -80), (1.2, -60), (6, -40), (60, -38), (84, -39), (close, -42), (D, -80)]); m.tone('house', [(0, -80), (close, -80), (close + .4, -41), (D, -39)])
    n = m.n; t = m.tt; drive = 1 - ramp(t, stop - 3.2, stop); vol = np.interp(t, [0, 1.5, 3.8, 5.2, 41, 42, stop - 3, stop], [-42, -30, -28, -33, -34, -32, -31, -50]); m.fol += tyres(n) * db(vol + 30) * (drive > .001) * np.sqrt(drive) * ramp(t, 0, .8)
    rev = 21 + 17 * drive * (1 + .10 * np.sin(TAU * t / 9.7) + .05 * np.sin(TAU * t / 3.9)); e = engine(D, rev); m.fol += level(stereo(e), -30) * db(np.interp(t, [0, 2, 4, 6, stop, off], [-13, -4, -3, -7, -7, -6])) * ramp(t, 0, 1.2) * (1 - ramp(t, off, off + .35))
    m.put(van_door(), q['vanDoor'][0], -15, 'out', .3); m.put(thump(110, .4, 16, 702), q['caseOut'][0], -20, 'out', .2); m.put(slate(), q['slate'][0], -18, 'out', -.2); m.put(key(), q['key'][0], -15, 'out', .1); m.put(latch(), q['latch'][0], -13, 'out', .1); m.put(hinge(1.1), q['doorOpens'][0], -24, 'hall', .1)
    m.put(thump(82, .7, 9, 703, 3), close + .25, -10, 'hall', .1); m.put(latch(), close + .34, -15, 'hall', .1)
def ch2(m, q):
    D = m.D; f = q['allAligned'][0]; m.tone('house', [(0, -39), (1, -37), (60, -38), (86, -40), (f, -42), (D, -41)]); m.tone('drone', [(0, -80), (14, -50), (19, -40), (80, -39), (f - 4, -38), (f, -50), (f + 1, -80), (D, -80)])
    m.tone('held', [(0, -80), (q['heldNote'][0][0], -80), (q['heldNote'][0][0] + .2, -55), (f, -31), (f + 4, -34), (116, -36), (D - 2, -33), (D, -33)])
    c = thump(92, .6, 12, 710, 3.5)   # the case goes down, and every room answers
    for dt, g, sp, p in ((0, -11, 'hall', 0), (.19, -19, 'across', -.8), (.33, -21, 'across', .8), (.55, -24, 'upstairs', -.4), (.78, -27, 'far', .4)): m.put(c, q['caseDown'][0] + dt, g, sp, p)
    a, b = q['glassSwell'][0]; m.put(bowed(b - a, 311.1, 711), a, -27, 'space', -.4); m.put(bowed(4.4, 293.7, 712), 64.2, -30, 'space', .4)
    m.put(chair_creak(), q['sitDown'][0], -16, 'hall'); m.put(chair_creak(282, .5), q['getUp'][0], -18, 'hall')
    for k, t in enumerate(q['mirrorsAlign']): m.put(metal([(2093 + 41 * k, 1), (3310 + 60 * k, .3)], .5, 9, 720 + k, 0), t, -29, 'hall', .8 * np.sin(k * 2.3))
def ch3(m, q):
    B, W, S, D = q['beeps'], q['whirr'], q['mirrorScrape'], m.D; off = q['heldNote'][0][1]
    m.tone('house', [(0, -41), (76, -41), (off, -41), (off + 1.5, -37), (110, -37), (D, -40)]); m.tone('held', [(0, -33), (3, -37), (36, -37), (76.5, -37), (78, -34), (off - .5, -31), (off - .03, -31), (off + .10, -80), (D, -80)])
    m.whirr(W[0], 'close', [(0, -31), (2.6, -31), (4, -32), (D, -30)], up=None, fade_in=.25); m.whirr(W[1], 'close', [(0, -34), (D, -34)])
    m.whirr(W[2], 'across', [(0, -34), (D, -34)]); m.whirr(W[3], 'upstairs', [(0, -34), (105, -34), (109, -31), (D, -31)]); m.whirr(W[4], 'upstairs', [(0, -34), (D, -34)], up=1.2)
    for t, sp, g in zip(B, ('close', 'close', 'across', 'upstairs', 'upstairs'), (0, 0, -1, -.5, -.5)): m.put(beep_pair(), t, -15.5 + g, sp, 0, 'free')
    m.put(bowed(4.2, 277.2, 731), 38.2, -29, 'space', .5); m.put(bowed(4.6, 261.6, 732), 64.9, -29, 'space', -.4)
    for k, t in enumerate(S): m.put(scrape(k), t, -14 - .75 * k, ('hall', 'hall', 'hall', 'across', 'across', 'across', 'upstairs')[min(6, k // 2)] if k < 12 else 'far', .75 * np.sin(1.1 + k * 1.9), 'sig')
    m.put(switch(), q['torchOn'][0], -17, 'hall'); m.pull((B[0], 15.8, 4), (B[1], 31.6, 3), (B[2], 96.6, 3), (B[3], D, 1), (B[4], D, 1))
    m.tone('house', [(0, -80), (114.5, -80), (118, -41), (B[4] - .5, -41), (B[4], -80), (129.8, -80), (D, -40)])   # the air comes back only once each board has settled
    for t, g in zip(q['board'], (-12, -11)): m.put(board(), t, g, 'upstairs', .35, 'sig')
def taps(m, a, b, peak, space='across', pan=-.3):
    k = int(np.ceil((m.T0 + a) / 3.71))
    while k * 3.71 - m.T0 < b: m.put(drip(k % 7), k * 3.71 - m.T0 + .11 * np.sin(k * 5), peak, space, pan); k += 1
def ch4(m, q):
    D = m.D; m.whirr((0, D), 'across', [(0, -34), (3, -35), (25, -38), (45, -37), (113, -37), (D - 4, -35), (D, -34)], up=None, down=None, fade_in=.6, fade_out=0, pan=.25); m.tone('house', [(0, -40), (25, -41), (113, -40), (D, -40)]); taps(m, .8, 24, -25, 'hall'); taps(m, 45, D - .5, -28, 'hall')
    m.put(thump(210, .25, 30, 740, 1.0), q['mug'][0], -17, 'close', -.2); m.put(click(1500), q['tabletStart'][0], -22, 'close')
    m.tone('drone', [(0, -80), (40, -80), (46, -44), (74, -40), (81, -41), (112, -39), (140, -38), (147, -41), (D - .3, -80), (D, -80)])
    a, b = q['dustHouse'][0]; r = np.random.default_rng(741)   # the house as dust: a very small glitter
    for _ in range(150): t = r.uniform(a, b); f = r.choice([1760, 2217, 2637, 3136]) * r.uniform(.99, 1.01); m.put(metal([(f, 1)], .22, 22, 742, 0), t, -36 - 6 * r.random(), 'space' if r.random() < .25 else None, r.uniform(-.8, .8))
    m.put(bowed(4.2, 146.8, 743, True), q['roofLift'][0][0] - .4, -26, 'space'); m.put(click(2100), q['clickFloor'][0], -21, 'close', .1, 'free'); m.put(click(2100), q['clickTop'][0], -21, 'close', .1, 'free')
    m.put(bowed(4.0, 233.1, 744), 44.3, -28, 'space', .3); a, b = q['bentSwell'][0]; m.put(bowed(b - a + .8, 185, 745, True), a, -22, 'space', -.3); m.put(bowed(4.0, 174.6, 746, True), 111.4, -25, 'space', .3)
    for k, t in enumerate(q['scanSnap']): m.put(low_hit(65.4, 2.4, .7 + .15 * k), t, -13 + .8 * k, 'space' if k < 3 else 'hall', 0, 'sig')
    m.put(bowed(4.6, 185, 747, True), 136.2, -24, 'space', -.2); m.put(piano(62), q['farPiano'][0], -21, 'far', .3)
def ch5(m, q):
    D = m.D; w1 = q['whirr'][0][1]; d0, d1 = q['everythingElseDrops'][0]
    m.whirr((0, w1), 'across', [(0, -34), (3, -36), (60, -38), (92, -37), (d0, -35), (d1, -30), (w1 - .5, -26.5), (D, -26.5)], up=None, pan=.25, fade_in=0)
    m.tone('house', [(0, -40), (20, -40), (88, -39), (d0, -41), (d1, -80), (D, -80)]); taps(m, 13, d0 - 2, -29); m.tone('drone', [(0, -80), (36, -80), (42, -42), (70, -42), (88, -38), (106, -38), (112, -42), (d0, -44), (d1, -80), (D, -80)])
    m.put(thump(120, .4, 18, 750, 1.2), q['tableKnock'][0], -13, 'hall', -.5); m.put(flask_fall(), q['flaskFalls'][0], -10, 'hall', -.4)
    a, b = q['flaskRoll'][0]; r = flask_roll(b - a); u = np.linspace(-.5, .1, len(r)); y = np.stack([r * np.sqrt(1 - u), r * np.sqrt(1 + u)]); i = int(a * SR); lv = np.linspace(0, -3, len(r)); y = y * db(-19 + lv); m.sig[:, i:i + len(r)] += y; m.put(r, a, -31, 'hall', -.2)
    m.put(metal([(720, 1), (1190, .6), (330, .8)], .3, 20, 751, .8), q['flaskStops'][0], -19, 'hall', .1, 'free'); m.put(chair_creak(283, .4), q['flaskStops'][0] + .03, -25, 'hall', .1); m.put(page(752), q['untie'][0], -27, 'close')
    for k, t in enumerate(q['pageTurn']): m.put(page(753 + k), t, -19, 'close', .1)
    m.put(piano(57), q['farPiano'][0], -20, 'far', -.3); a = q['sightLines'][0][0]; m.put(bowed(9, 220, 760), a - .6, -27, 'space', -.5); m.put(bowed(9, 329.6, 761), a + 4.5, -30, 'space', .5); m.put(bowed(4.2, 164.8, 762, True), 107.3, -27, 'space'); m.beeps('across', .0)
def ch6(m, q):
    D = m.D; w0, w1 = q['whirr'][0]; o = q['frontDoorOpens'][0]
    m.tone('house', [(0, -80), (.3, -52), (6, -42), (11, -44), (12, -80), (15, -80), (19, -45), (60, -41), (o, -41), (o + 2, -44), (137, -42), (141, -80), (D, -80)]); m.put(board(), q['board'][0], -9.5, 'hall', -.35, 'sig'); m.put(click(1500), q['pressStart'][0], -18, 'close', .1, 'sig')
    m.whirr((w0, w1), 'close', [(0, -29), (25.4, -29), (27, -33), (59, -33), (84, -34), (o, -34), (104.5, -32), (D, -30)], up=1.0, down=1.5, pan=-.2)
    m.tone('drone', [(0, -80), (34, -80), (40, -40), (62, -39), (84, -37), (100, -44), (o, -80), (124, -80), (128, -38), (144, -41), (150, -80), (D, -80)]); m.put(bowed(5.0, 155.6, 770, True), 37.9, -21, 'space', -.4); m.put(bowed(4.6, 146.8, 771, True), 57.6, -26, 'space', .3); m.put(bowed(4.4, 207.7, 772), 83.4, -28, 'space', -.3)
    seeded(773); a, b = q['slide'][0]; n, st = seg(b - a); cl = np.interp(st, np.linspace(0, b - a, 60), _rng.random(60) ** 2); m.fol[:, int(a * SR):int(a * SR) + n] += level(stereo(bp(noise(n), 300, 2200) * cl * edges(st, b - a, .5, .5), .2), -39)   # a coat along a wall
    m.put(scrape(21, .55), q['mirrorTurnedBack'][0], -16, 'hall', .5, 'sig'); t = q['mirrorTurnedBack'][0]; m.tone('held', [(0, -80), (t, -80), (t + .1, -50), (t + 1.6, -36), (o, -40), (o + 1, -80), (D, -80)])
    m.put(latch(), q['latch'][0], -14, 'hall', .1); m.put(hinge(1.2), o, -20, 'hall', .1); m.tone('wind', [(0, -80), (o, -80), (o + 1.0, -39), (112, -38), (137, -37), (141, -34), (147, -36), (D - .8, -36), (D, -80)]); m.tone('drizzle', [(0, -80), (o + .2, -80), (o + 1.4, -42), (137, -41), (141, -38), (144, -41), (D - .8, -41), (D, -80)])
    m.put(switch(), q['torchTurns'][0], -18, 'hall'); m.put(bowed(6.5, 138.6, 774, True), 125.0, -22, 'space', .2); a, b = q['walkBack'][0]; k = 0
    while a + k * .62 < b: m.put(step(780 + k), a + k * .62 + .03 * np.sin(k * 7), -20, 'out', .1 * (-1) ** k); k += 1
    m.put(van_door(), q['vanDoor'][0], -15, 'out', -.2); es, (r0, r1) = q['engineStart'][0], q['reverse'][0]; t = m.tt; rev = np.interp(t, [0, es, es + .5, es + 1, r0, r0 + 2, 156, 159, D], [11, 11, 13, 25, 22, 33, 34, 28, 31]) * (1 + .03 * np.sin(TAU * t / 2.9))
    m.fol += level(stereo(engine(D, rev)), -30) * db(np.interp(t, [0, r0, r0 + 2, 156, 160, D], [-5, -6, -4, -4, -3, -5])) * ramp(t, es, es + .5) * (1 - ramp(t, D - 1.2, D)); whine = sweep(rev * 17.3) + .4 * sweep(rev * 34.6); m.fol += stereo(whine) * db(-47) * ramp(t, r0, r0 + 1.5) * (1 - ramp(t, D - 1.5, D))
    m.fol += tyres(m.n) * db(np.interp(t, [0, r0, r0 + 2, 156, 160, D], [-20, -10, -3, -3, 0, -3])) * ramp(t, r0, r0 + 1.2) * (1 - ramp(t, D - 1.2, D)); m.put(click(700, .06), q['headlights'][0], -18, 'close', 0)
    m.put(bowed(4.5, 130.8, 775, True, .5, .45), q['emptyDoorway'][0] - 1.6, -24, 'space')
def ch7(m, q):
    D = m.D; fr, bd, e = q['fridgeStops'][0], q['board'][0], q['flatDoorOpen'][0]; m.tone('traffic', [(0, -80), (.02, -60), (1.2, -34), (5, -36), (bd - .6, -36), (bd - .05, -48), (bd + 2, -47), (fr, -42), (fr + .3, -52), (36, -44), (43, -40), (66, -39), (80, -40), (e[0], -46), (e[0] + 2, -36), (89, -36), (e[1], -40), (108, -37), (117, -37), (D - 2, -46), (D, -80)])
    m.tone('fridge', [(0, -80), (.02, -60), (1, -42), (bd - .6, -42), (bd, -46), (fr, -42), (fr + .06, -80), (102.9, -80), (104, -46), (118, -44), (D - 1, -52), (D, -80)]); m.put(thump(75, .4, 14, 790, .4), fr - .02, -26, 'flat', -.5)
    m.tone('neighbours', [(0, -80), (1, -60), (3, -40), (16, -42), (22, -44), (24, -80), (43, -80), (47, -48), (64, -46), (80, -80), (107, -80), (110, -43), (117, -46), (120, -80), (D, -80)]); m.put(thump(70, .5, 11, 791, .2), 15.9, -27, 'flat', .6)
    m.put(board(), bd, -10.5, 'flat', .1, 'sig'); m.put(hinge(.6, 232), q['doorOff'][0] - .5, -24, 'flat'); m.put(thump(88, .5, 13, 792, .8), q['doorOff'][0], -16, 'flat', -.2)
    for k, t in enumerate(q['mirrorsUp']): m.put(scrape(k + 3), t, -18, 'flat', .4 * (-1) ** k)
    m.put(thump(140, .3, 22, 793, 1.1), q['chairDown'][0], -15, 'flat'); m.put(chair_creak(284, .4), q['chairDown'][0] + .1, -22, 'flat'); m.put(click(1500), q['scanSent'][0], -22, 'close')
    m.tone('drone', [(0, -80), (87, -80), (94, -44), (106, -41), (112, -45), (118, -41), (D - 2, -42), (D, -80)]); m.put(bowed(4.4, 164.8, 794, True), 85.8, -25, 'space', .3); m.put(piano(62), q['farPiano'][0], -21, 'far', .2)
def ch8(m, q):
    D = m.D; w1 = q['whirr'][0][1]; k = q['iDontKnowYou'][0]; m.whirr((0, w1), 'across', [(0, -36), (4, -38), (60, -38), (62.5, -34), (66, -36), (95, -36), (105, -34), (110, -31), (w1, -28), (D, -28)], up=None, down=.4, fade_in=2.0)
    m.tone('house', [(0, -80), (.02, -60), (2.5, -41), (50, -42), (k - .5, -44), (k + .3, -80), (66, -80), (72, -44), (96, -46), (103, -80), (D, -80)]); taps(m, 2, 48, -31); m.tone('drone', [(0, -80), (22, -80), (27, -43), (47, -40), (k - 1, -44), (k, -80), (68, -80), (76, -42), (92, -40), (103, -80), (D, -80)])
    m.put(piano(69), 23.4, -23, 'far', -.2); m.put(piano(65), 47.6, -23, 'far', .2); m.put(bowed(6, 220, 801), 29.0, -31, 'space', .4); m.put(bowed(4.2, 146.8, 802, True), 84.2, -26, 'space', -.2); m.beeps('close'); m.pull((q['beeps'][0], None, 0))
CH = [ch0, ch1, ch2, ch3, ch4, ch5, ch6, ch7, ch8]

def guard(v, bed, under=11.5):   # in every quarter second in which someone is speaking, the bed stays this far below the voice (K weighted)
    w = lambda p: np.convolve(np.pad(p, (12, 12)), np.ones(25) / 25, 'valid'); pv, pb = w(kpow(v)), kpow(bed); ref = 10 ** ((VOICE_LUFS + .691) / 10); need = np.where(pv > ref * 10 ** -.95, pv * 10 ** (-under / 10), 1e9); lg = np.zeros(len(pb))
    for _ in range(300):
        over = .5 * np.log(np.minimum(1, need / (w(pb * np.exp(2 * lg)) + 1e-15)))
        if over.min() > -.01: break
        lg += .35 * np.convolve(np.pad(minimum_filter1d(over, 25), 8, 'edge'), np.hanning(19)[1:-1] / np.hanning(19)[1:-1].sum(), 'valid')
    return lg
def build(c, out, cues):
    m = Mix(c, cues['chapters'][c]); v = voice(NAR[c], m.n); CH[c](m, m.q); p = kpow(v); act = (p > 10 ** ((VOICE_LUFS - 20) / 10)).astype(float)
    act = maximum_filter1d(minimum_filter1d(maximum_filter1d(act, 91), 91), 35); d = np.interp(np.arange(m.n), np.arange(len(act)) * 480 + 240, np.convolve(np.pad(act, 20, 'edge'), np.hanning(43)[1:-1] / np.hanning(43)[1:-1].sum(), 'valid'))
    duck = lambda g: db(-g * d); bed = m.amb * duck(3.5) + m.fol * duck(8) + m.wh * duck(3.5) + m.sig
    lg = guard(v, bed); bed = bed * np.exp(np.interp(np.arange(m.n), np.arange(len(lg)) * 480 + 240, lg)) + m.free; y = limit(v + bed, -2.0); os.makedirs(out, exist_ok=True)
    save = lambda name, x: sf.write(f'{out}/{name}.wav', x.T, SR, subtype='PCM_24'); save(f'ch{c}', y)
    if os.environ.get('MIX_STEMS'): save(f'ch{c}_voice', v); save(f'ch{c}_bed', bed)
    print(f'ch{c} {m.n / SR:.4f}s  {lufs(y):.1f} LUFS  peak {20 * np.log10(np.abs(y).max()):.1f} dBFS  guard at most {8.686 * lg.min():.1f} dB, more than 3 dB for {100 * np.mean(lg < -.345):.1f}% of the time', flush=True)
if __name__ == '__main__':
    q = json.load(open(f'{ROOT}/src/cues.json')) if os.environ.get('LF_ROOT') else build_cues(); [build(c, sys.argv[2], q) for c in (range(9) if sys.argv[1] == 'all' else [int(sys.argv[1])])]
