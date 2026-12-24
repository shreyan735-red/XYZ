# narration.py <folder with bm_george_<ch>.wav>: cuts the read-through into one file per spoken paragraph (voice/) and writes
# src/narration.json: chapter-local start/end of every paragraph and of every subtitle phrase in it.
import sys, re, json, os, numpy as np, soundfile as sf
D = sys.argv[1]; HERE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
LEAD = [4.0, 5.0, 3.0, 3.0, 3.0, 2.5, 1.5, 5.0, 4.0]   # seconds of picture before the first word of each chapter
TAIL = [6.0, 1.5, 1.0, 1.0, 1.0, 1.0, 2.0, 1.0, 5.0]   # seconds after the last written pause (0: title card, 8: black)
text = open(f'{HERE}/SCRIPT.md').read().split('## Packaging')[0]
chs = re.split(r'^## (?=\d)', text, flags=re.M)[1:]; SR = 24000; out = []

def phrases(s):  # subtitle-sized pieces: sentences, long ones split at commas
    r = []
    for q in re.findall(r'[^.?!]+[.?!]+["”]?\s*|[^.?!]+$', s):
        q = q.strip()
        while len(q) > 78:
            cut = [m.end() for m in re.finditer(r'[,;] ', q)]; cut = [c for c in cut if 18 < c < len(q) - 14] or [m.end() for m in re.finditer(' ', q) if 30 < m.end() < len(q) - 20]
            c = min(cut, key=lambda x: abs(x - min(len(q) / 2, 66))); r.append(q[:c].strip()); q = q[c:].strip()
        r.append(q)
    return r

def times(a, ph):  # phrase starts: predicted from length, then snapped to the nearest real gap in the voice
    e = np.sqrt(np.convolve(a ** 2, np.ones(480) / 480, 'same')); quiet = e < 0.03 * e.max(); gaps = []; i = 0
    while i < len(quiet):
        if quiet[i]:
            j = i
            while j < len(quiet) and quiet[j]: j += 1
            if j - i > 0.09 * SR and i > 0 and j < len(quiet): gaps.append((i / SR, j / SR))
            i = j
        else: i += 1
    w = np.array([len(p) + (6 if p[-1] in '.?!' else 3) for p in ph], float); L = len(a) / SR; T = [0.0]
    for k in range(1, len(ph)):
        guess = T[-1] + (L - T[-1]) * w[k - 1] / w[k - 1:].sum()
        c = [g for g in gaps if g[1] > T[-1] + 0.35 and abs(g[1] - guess) < max(0.9, 0.3 * (guess - T[-1]))]
        T.append(max(c, key=lambda g: min(g[1] - g[0], 0.5) * 3 - abs(g[1] - guess))[1] - 0.04 if c else guess)
    return T + [L]

total = 0
for c, src in enumerate(chs):
    x, sr = sf.read(f'{D}/bm_george_{c}.wav', dtype='float32'); assert sr == SR
    items = []
    for l in src.split('\n')[1:]:
        l = l.strip()
        if not l or l[0] == '>' or l == '---': continue
        m = re.fullmatch(r'\[pause ([\d.]+)\]', l)
        if m: items[-1][1] += float(m[1])
        else: items.append([l, 0.0])
    pos = 0; t = LEAD[c]; lines = []; bounds = []
    z = np.flatnonzero(np.abs(x) == 0); runs = np.split(z, np.flatnonzero(np.diff(z) > 1) + 1); runs = [(r[0], r[-1] + 1) for r in runs if len(r) >= 0.545 * SR]
    want = [0.55 + p for _, p in items]; assert len(runs) == len(items), (c, len(runs), len(items))
    for i, ((s, p), (a0, a1)) in enumerate(zip(items, runs)):
        assert abs((a1 - a0) / SR - want[i]) < 0.12, (c, i, (a1 - a0) / SR, want[i])
        a = x[pos:a0]; pos = a1; f = f'{c}_{i:02d}.flac'; sf.write(f'{HERE}/voice/{f}', a, SR, subtype='PCM_16')
        ph = phrases(s); T = times(a, ph)
        lines.append({'id': f'{c}.{i}', 'file': f, 't0': round(t, 3), 't1': round(t + len(a) / SR, 3), 'text': s, 'subs': [[round(t + T[k], 2), round(t + T[k + 1], 2), ph[k]] for k in range(len(ph))]})
        t += len(a) / SR + want[i]
    dur = round((t + TAIL[c]) * 24) / 24; total += dur
    out.append({'ch': c, 'title': src.split('\n')[0].split('. ', 1)[1], 'dur': round(dur, 4), 'frames': round(dur * 24), 'lines': lines})
json.dump(out, open(f'{HERE}/src/narration.json', 'w'), indent=1)
print('total', f'{int(total // 60)}:{total % 60:04.1f}', 'frames', sum(c['frames'] for c in out))
