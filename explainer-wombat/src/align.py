import sys, json, re, numpy as np, soundfile as sf
from scipy.signal import resample_poly
from pocketsphinx import Decoder
D, V, OUT = sys.argv[1:4]
AT = [0.5, 3.67, 7.55, 12.77, 17.0, 23.38]   # when each line's first sound starts
caps = [
"This animal poops cubes. Yes, actual cubes.",
"Meet the wombat. It can drop up to 100 of them in a single night.",
"Its intestine isn't even all the way around. Some parts are stiff, and some are stretchy.",
"As the poop dries out, those uneven squeezes likely shape the corners.",
"Wombats leave them on rocks and logs, probably as scent signals. Flat sides may help them stay put.",
"Studying it even won scientists an Ig Nobel Prize. Follow for more."
]
NUM = {"100": "a hundred"}
EXTRA = {'intestine': 'IH N T EH S T AH N', 'stretchy': 'S T R EH CH IY', 'uneven': 'AH N IY V AH N', 'squeezes': 'S K W IY Z IH Z', 'nobel': 'N OW B EH L', 'wombat': 'W AA M B AE T', 'wombats': 'W AA M B AE T S', 'ig': 'IH G', 'poops': 'P UW P S', 'eiffel': 'AY F AH L', 'botanist': 'B AA T AH N IH S T', 'strawberry': 'S T R AO B EH R IY', 'watermelons': 'W AO T ER M EH L AH N Z'}  # words the dictionary may lack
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
