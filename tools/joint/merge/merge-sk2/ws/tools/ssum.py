# 肩组汇总 / 对比：python3 tools/ssum.py base 标签1 [标签2 ...]
import json, sys
P = {p['id']: p for p in json.load(open('out/poses-sns.json'))}
def load(t): return json.load(open(f'out/sns-{t}.json'))
def axil(g): return sum(v for k, v in g['zFl'].items() if '腋窝' in k)
def stats(R):
    rows = [(pid, k, R[pid][k]) for pid in R if pid.startswith('S-') for k in ('ShL', 'ShR') if k in R[pid]]
    n = len(rows); f = lambda key: (sum(g[key] for _, _, g in rows) / n, max(g[key] for _, _, g in rows))
    sec = [g['secMin'] for _, _, g in rows]; ax = [axil(g) for _, _, g in rows]
    return n, f('L'), f('n'), f('F'), f('Fl'), f('Cr'), (sum(sec) / n, min(sec)), (sum(1 for a in ax if a > 0), sum(ax) / n, max(ax))
B = load(sys.argv[1])
def line(t, R):
    n, L, nn, F, Fl, Cr, sec, ax = stats(R)
    return f"{t:14s} n={n:3d} L {L[0]:6.1f}/{L[1]:4d}  n {nn[0]:6.1f}/{nn[1]:4d}  F {F[0]:5.1f}/{F[1]:3d}  Fl {Fl[0]:6.1f}/{Fl[1]:4d}  Cr {Cr[0]:6.1f}/{Cr[1]:4d}  sec {sec[0]:.3f}/{sec[1]:.3f}  腋Fl>0 {ax[0]}/{n} 均{ax[1]:.1f} 最差{ax[2]}"
print(line(sys.argv[1], B))
for t in sys.argv[2:]:
    R = load(t); print(line(t, R))
    worse = []
    for pid in R:
        if not pid.startswith('S-') or pid not in B: continue
        for k in ('ShL', 'ShR'):
            a, b = B[pid][k], R[pid][k]
            for key in ('L', 'n', 'F', 'Fl', 'Cr'):
                if b[key] > a[key] * 1.2 + 5: worse.append((pid, k, key, a[key], b[key]))
            if b['secMin'] < a['secMin'] - 0.02: worse.append((pid, k, 'sec', a['secMin'], b['secMin']))
    from collections import Counter
    print(f"   变差项 {len(worse)}：", dict(Counter(w[2] for w in worse)))
    if '-v' in sys.argv[0:1] or len(sys.argv) == 3:
        for w in sorted(worse, key=lambda w: -(w[4] - w[3]) if w[2] != 'sec' else -(w[3] - w[4]) * 1000)[:12]: print('    ', w, P[w[0]]['A'].get('tags'), P[w[0]]['A'].get('th'), P[w[0]]['A'].get('ph'))
