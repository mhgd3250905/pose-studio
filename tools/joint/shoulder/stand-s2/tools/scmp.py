import os
# S 组对比：python3 tools/scmp.py tag...   base = s1a（判据 new > base×1.2+5；截面降 >0.02），另列现网前 k1b
import json, sys
from collections import Counter
SD=(os.environ['PS_JOINT']+'/shoulder-s1/')
P = {p['id']: p for p in json.load(open(SD+'out/poses-sns.json'))}
def load(t):
    if t=='s1a': return json.load(open(SD+'s1a/sns-s1a.json'))
    if t=='k1b': return json.load(open(SD+'out/sns-base.json'))
    return json.load(open(f'out/sns-{t}.json'))
def axil(g): return sum(v for k, v in g['zFl'].items() if '腋窝' in k)
def stats(R):
    rows = [R[pid][k] for pid in R if pid.startswith('S-') for k in ('ShL', 'ShR') if k in R[pid]]
    n = len(rows); f = lambda key: (sum(g[key] for g in rows) / n, max(g[key] for g in rows))
    sec = [g['secMin'] for g in rows]; ax = [axil(g) for g in rows]
    return n, f('L'), f('n'), f('F'), f('Fl'), f('Cr'), (sum(sec) / n, min(sec)), (sum(1 for a in ax if a > 0), sum(ax) / n, max(ax))
def line(t, R):
    n, L, nn, F, Fl, Cr, sec, ax = stats(R)
    return f"{t:10s} n={n:3d} L {L[0]:5.1f}/{L[1]:3d}  n {nn[0]:6.1f}/{nn[1]:3d}  F {F[0]:4.1f}/{F[1]:3d}  Fl {Fl[0]:5.1f}/{Fl[1]:4d}  Cr {Cr[0]:5.1f}/{Cr[1]:3d}  sec {sec[0]:.3f}/{sec[1]:.3f}  腋碎褶 {ax[0]}/{n} 均{ax[1]:.1f} 最差{ax[2]}"
B = load('s1a'); print(line('k1b', load('k1b'))); print(line('s1a', B))
for t in sys.argv[1:]:
    R = load(t); print(line(t, R)); worse = []
    for pid in R:
        if not pid.startswith('S-') or pid not in B: continue
        for k in ('ShL', 'ShR'):
            a, b = B[pid][k], R[pid][k]
            for key in ('L', 'n', 'F', 'Fl', 'Cr'):
                if b[key] > a[key] * 1.2 + 5: worse.append((pid, k, key, a[key], b[key]))
            if axil(b) > axil(a) * 1.2 + 5: worse.append((pid, k, 'ax', axil(a), axil(b)))
            if b['secMin'] < a['secMin'] - 0.02: worse.append((pid, k, 'sec', a['secMin'], b['secMin']))
    print(f"   变差项(vs s1a) {len(worse)}：", dict(Counter(w[2] for w in worse)))
    for w in sorted(worse, key=lambda w: -(w[4] - w[3]) if w[2] != 'sec' else -(w[3] - w[4]) * 1000)[:int(sys.argv[0:1] and 8)]: print('    ', w, P[w[0]]['A'].get('tags'), 'th', P[w[0]]['A'].get('th'), 'ph', P[w[0]]['A'].get('ph'))
