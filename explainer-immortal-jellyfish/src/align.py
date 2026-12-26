import sys, json, re, numpy as np, soundfile as sf
from scipy.signal import resample_poly
from pocketsphinx import Decoder
D, V, OUT = sys.argv[1:4]
AT = [0.3, 3.571, 7.324, 11.905, 16.979, 19.977]   # when each line's first sound starts
caps = [
"This jellyfish can turn from an adult, back into a baby.",
"It's called the immortal jellyfish, and it's smaller than your fingernail.",
"When it's injured or starving, it sinks down, and shrinks into a tiny blob.",
"That blob grows into a polyp, its younger stage, and buds brand new jellyfish.",
"It's like a butterfly, turning back into a caterpillar.",
"It can still get eaten, or sick. But in theory, it could start over again and again. Follow for more."
]
NUM = {}
EXTRA = {'jellyfish': 'JH EH L IY F IH SH', 'polyp': 'P AA L IH P', 'droplets': 'D R AA P L AH T S', 'raindrop': 'R EY N D R AA P', 'caterpillar': 'K AE T ER P IH L ER', 'fingernail': 'F IH NG G ER N EY L', 'immortal': 'IH M AO R T AH L', 'starving': 'S T AA R V IH NG', 'antarctica': 'AE N T AA R K T IH K AH', 'sahara': 'S AH HH AE R AH', 'neutron': 'N UW T R AA N', 'blender': 'B L EH N D ER', 'shuffled': 'SH AH F AH L D', 'shuffling': 'SH AH F L IH NG', 'shuffle': 'SH AH F AH L', 'billionth': 'B IH L Y AH N TH', 'intestine': 'IH N T EH S T AH N', 'stretchy': 'S T R EH CH IY', 'uneven': 'AH N IY V AH N', 'squeezes': 'S K W IY Z IH Z', 'nobel': 'N OW B EH L', 'wombat': 'W AA M B AE T', 'wombats': 'W AA M B AE T S', 'ig': 'IH G', 'poops': 'P UW P S', 'eiffel': 'AY F AH L', 'botanist': 'B AA T AH N IH S T', 'strawberry': 'S T R AO B EH R IY', 'watermelons': 'W AO T ER M EH L AH N Z'}  # words the dictionary may lack
out = []
for i, c in enumerate(caps):
    a, sr = sf.read(f"{D}/{V}_{i}.wav")
    act = np.abs(a) > 0.02 * np.max(np.abs(a)); on = np.argmax(act) / sr; off = (len(a) - np.argmax(act[::-1])) / sr
    pad = np.zeros(int(0.3 * 16000)); x = np.concatenate([pad, resample_poly(a, 2, 3), pad])
    pcm = (x / np.max(np.abs(x)) * 0.8 * 32767).astype(np.int16).tobytes()
    groups = [NUM.get(w.strip('.,'), re.sub(r"[^\w']", '', w).lower()).split() for w in c.split()]
    d = Decoder(samprate=16000, bestpath=False, loglevel='FATAL')
    for w, p in EXTRA.items():
        if not d.lookup_word(w): d.add_word(w, p, True)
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
