"""recut.py plan <masters> <work>          tighten the gaps between spoken lines: writes <work>/src/{narration,cues}.json and <work>/map<ch>.npy (old frame shown at each new frame)
recut.py picture <masters> <work> <ch>  drops the frames, lifts the shadows, writes <work>/ch<N>.mp4 (picture only)
Speech keeps its speed. Inside a gap: frames next to a cut are dropped if no sound event is there, otherwise the gap plays faster."""
import sys, json, os, subprocess, bisect, numpy as np
HERE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); FPS = 24
mode, M, W = sys.argv[1:4]; NAR = json.load(open(f'{HERE}/src/narration.json')); CUES = json.load(open(f'{HERE}/src/cues.json'))
START = {0: 2.2, 1: 1.6, 7: 1.6, 8: 1.4}; END = {0: 5.2, 1: 2.0, 2: 1.4, 3: 1.6, 4: 1.6, 5: 4.2, 6: 2.8, 7: 1.6, 8: 6.0}   # seconds kept before the first and after the last word
LIFT = [(.155, .32), (.15, .31), (.19, .43), (.205, .42), (.18, .37), (.205, .40), (.195, .385), (.175, .36), (.19, .40)]   # what 0.15 and 0.30 become, per chapter; blacks stay black
keep = lambda g: g if g <= 0.6 else min(1.3, 0.6 + 0.25 * (g - 0.6))

def cuts(c):
    w, h = 160, 90; a = np.frombuffer(subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', f'{M}/ch{c}.mp4', '-vf', f'scale={w}:{h},format=gray', '-f', 'rawvideo', '-'], capture_output=True, check=True).stdout, np.uint8).reshape(-1, h, w).astype(np.float32)
    d = np.abs(np.diff(a, axis=0)).mean((1, 2)); return [i + 1 for i in range(2, len(d) - 2) if d[i] > 5 and d[i] > 4 * max(d[i - 1], d[i + 1])]

def events(q): return sorted(x for k, v in q.items() if isinstance(v, list) for p in v for x in (p if isinstance(p, list) else [p]))

if mode == 'plan':
    os.makedirs(f'{W}/src', exist_ok=True); newN, newC, tot = [], [], 0
    for c, ch in enumerate(NAR):
        L, D, C, E = ch['lines'], ch['frames'] / FPS, cuts(c), events(CUES['chapters'][c]); gaps = []; p = 0.0
        for i, l in enumerate(L): gaps.append((p, l['t0'], min(l['t0'] - p, START.get(c, 1.0) if i == 0 else keep(l['t0'] - p)))); p = l['t1']
        gaps.append((p, D, min(D - p, END[c]))); knots = [(0.0, 0.0)]; at_cut = 0   # (old, new)
        def go(o, n): knots.append((o, n))
        for a, b, k in gaps:
            n0 = knots[-1][1] + (a - knots[-1][0]); go(a, n0); r = (b - a) - k
            if r > 0.02:
                cs = [x / FPS for x in C if a + 0.15 < x / FPS < b - 0.15]; done = False
                for x in cs:
                    after = min(r, b - x - 0.1); before = r - after
                    if before <= x - a - 0.15 and not any(x - before - 0.05 < e < x + after + 0.05 for e in E): go(x - before, n0 + x - before - a); go(x + after, n0 + x - before - a); done = True; at_cut += 1; break
                go(b, n0 + k)
        o, n = np.array(knots).T; go2 = lambda t: float(np.interp(t, o, n)); F = int(round(n[-1] * FPS)); fr = np.empty(F)
        for i in range(F):                                                    # new frame -> old time; a dropped stretch is a step in this function
            t = (i + 0.5) / FPS; j = min(max(bisect.bisect_right(list(n), t) - 1, 0), len(n) - 2)
            while n[j + 1] - n[j] < 1e-9 and j < len(n) - 2: j += 1
            fr[i] = o[j] + (t - n[j]) * (o[j + 1] - o[j]) / max(n[j + 1] - n[j], 1e-9)
        idx = np.clip(np.floor(fr * FPS + 1e-6), 0, ch['frames'] - 1).astype(int); assert (np.diff(idx) >= 0).all(); np.save(f'{W}/map{c}.npy', idx)
        r3 = lambda x: round(go2(x), 3)
        newN.append({**ch, 'dur': round(F / FPS, 4), 'frames': F, 'lines': [{**l, 't0': r3(l['t0']), 't1': r3(l['t1']), 'subs': [[r3(s[0]), r3(s[1]), s[2]] for s in l['subs']]} for l in L]})
        newC.append({k: ([[min(r3(x), F / FPS) for x in p] if isinstance(p, list) else min(r3(p), F / FPS) for p in v] if isinstance(v, list) else v) for k, v in CUES['chapters'][c].items()} | {'dur': round(F / FPS, 4)}); tot += F
        sp = np.diff(o) / np.maximum(np.diff(n), 1e-9); print(f"ch{c}: {D:.0f}s -> {F / FPS:.0f}s, {len(C)} cuts found, {at_cut} gaps trimmed at a cut, fastest passage {max([1] + [s for s, w in zip(sp, np.diff(n)) if w > .05]):.1f}x")
    json.dump(newN, open(f'{W}/src/narration.json', 'w')); json.dump({**CUES, 'chapters': newC}, open(f'{W}/src/cues.json', 'w'))
    if not os.path.exists(f'{W}/voice'): os.symlink(os.path.abspath(f'{HERE}/voice'), f'{W}/voice')
    print('total', f'{tot / FPS // 60:.0f}:{tot / FPS % 60:04.1f}')
else:
    c = int(sys.argv[4]); idx = np.load(f'{W}/map{c}.npy'); S = 1920 * 1080 * 3 // 2
    r = subprocess.Popen(['ffmpeg', '-loglevel', 'error', '-i', f'{M}/ch{c}.mp4', '-pix_fmt', 'yuv420p', '-f', 'rawvideo', '-'], stdout=subprocess.PIPE, bufsize=S)
    w = subprocess.Popen(['ffmpeg', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'yuv420p', '-s', '1920x1080', '-r', '24', '-i', '-', '-vf', f"curves=all='0/0 0.05/0.054 0.15/{LIFT[c][0]} 0.3/{LIFT[c][1]} 0.65/0.74 1/1',eq=saturation=1.1", '-c:v', 'libx264', '-preset', 'fast', '-crf', '17', '-pix_fmt', 'yuv420p', f'{W}/ch{c}.mp4'], stdin=subprocess.PIPE)
    k = -1; buf = None
    for want in idx:
        while k < want: buf = r.stdout.read(S); k += 1; assert len(buf) == S, (k, len(buf))
        w.stdin.write(buf)
    w.stdin.close(); assert w.wait() == 0; r.kill(); print('picture', c, len(idx))
