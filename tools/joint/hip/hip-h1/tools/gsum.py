# python3 tools/gsum.py base.json cand.json：几何（isect/local/fold/xs）汇总与变差项（new > base×1.2+5）+ 凹陷/截面变差项
import json, sys
B = {r['id']: r for r in json.load(open(sys.argv[1]))}; C = {r['id']: r for r in json.load(open(sys.argv[2]))}
ids = [i for i in C if i in B]
for k in ('isect', 'local', 'fold', 'xs'):
    if k not in C[ids[0]]: continue
    b = [B[i][k] for i in ids]; c = [C[i][k] for i in ids]
    print('%-6s 均 %.1f → %.1f  最大 %d → %d' % (k, sum(b)/len(b), sum(c)/len(c), max(b), max(c)))
bad = []
for i in ids:
    for k in ('isect', 'local', 'fold'):
        if k in C[i] and C[i][k] > B[i][k] * 1.2 + 5: bad.append((i, k, B[i][k], C[i][k]))
    for s in ('left', 'right'):
        if s not in C[i]: continue
        x, y = B[i][s], C[i][s]
        if y['D'] > x['D'] * 1.2 + 5: bad.append((i, s, 'D', x['D'], y['D']))
        for kk in ('S10', 'S15', 'S20'):
            if y.get(kk) is not None and x.get(kk) is not None and y[kk] < x[kk] - 0.02: bad.append((i, s, kk, x[kk], y[kk]))
print('变差项', len(bad))
for b_ in bad: print(' ', b_)
