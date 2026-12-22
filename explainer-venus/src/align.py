import sys, json, re, numpy as np, soundfile as sf
from scipy.signal import resample_poly
from pocketsphinx import Decoder
D, V, OUT = sys.argv[1:4]
AT = [0.55, 3.75, 9.15, 14.65, 20.45, 25.55]   # when each line's first sound starts
caps = ["There's a planet where a day is longer than a year.",
"Venus races around the Sun in just 225 Earth days. That's one year.",
"But it turns so slowly that one full spin takes 243 Earth days.",
"Start them at the same time, and the year finishes first, with 18 days to spare.",
"Venus also spins backwards, so the Sun rises in the west and sets in the east.",
"You'd have a birthday before the planet finished one spin. Follow for more."]
NUM = {'225': 'two hundred twenty five', '243': 'two hundred forty three', '18': 'eighteen'}
out = []
for i, c in enumerate(caps):
    a, sr = sf.read(f"{D}/{V}_{i}.wav")
    act = np.abs(a) > 0.02 * np.max(np.abs(a)); on = np.argmax(act) / sr; off = (len(a) - np.argmax(act[::-1])) / sr
    pad = np.zeros(int(0.3 * 16000)); x = np.concatenate([pad, resample_poly(a, 2, 3), pad])
    pcm = (x / np.max(np.abs(x)) * 0.8 * 32767).astype(np.int16).tobytes()
    groups = [NUM.get(w.strip('.,'), re.sub(r"[^\w']", '', w).lower()).split() for w in c.split()]
    d = Decoder(samprate=16000, bestpath=False, loglevel='FATAL')
    d.set_align_text(' '.join(w for g in groups for w in g))
    d.start_utt(); d.process_raw(pcm, full_utt=True); d.end_utt()
    segs = [(re.sub(r'\(\d+\)$', '', s.word), s.start_frame / 100 - 0.3, (s.end_frame + 1) / 100 - 0.3) for s in d.seg() if not s.word.startswith(('<', '['))]
    flat = [w for g in groups for w in g]
    assert [s[0] for s in segs] == flat, (segs, flat)
    st = AT[i] - on; j = 0; words = []
    for w, g in zip(c.split(), groups):
        words.append({'w': w, 't0': round(st + segs[j][1], 3), 't1': round(st + segs[j + len(g) - 1][2], 3)}); j += len(g)
    out.append({'line': i, 'wav': f'{V}_{i}.wav', 'at': round(st, 3), 'dur': len(a) / sr, 'words': words})
    print(i, 'speech', round(st + on, 2), round(st + off, 2), '|', ' '.join(f"{w['w']}@{w['t0']:.2f}-{w['t1']:.2f}" for w in words))
json.dump(out, open(OUT, 'w'), indent=1)
