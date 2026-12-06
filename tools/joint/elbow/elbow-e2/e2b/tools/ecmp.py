# 肘组对比：python3 tools/ecmp.py <base.json> <new.json> [label]  —— 汇总 + 变差项（计数 new > base*1.2+5；截面比降 >0.02）
import json, sys
from collections import defaultdict
b = json.load(open(sys.argv[1])); n = json.load(open(sys.argv[2]))
ids = [k for k in n if k != 'REST' and k in b]
def agg(D, keys):
    out = {}
    for m in ['L', 'n', 'F']:
        v = [D[k][s][m] for k in keys for s in 'LR']; out[m] = (sum(v) / len(v), max(v))
    v = [D[k][s]['secMin'] for k in keys for s in 'LR']; out['sec'] = (sum(v) / len(v), min(v))
    return out
def fmt(a): return ' | '.join([f"{a[m][0]:.1f} / {a[m][1]}" for m in ['L', 'n', 'F']] + [f"{a['sec'][0]:.3f} / {a['sec'][1]:.3f}"])
print('| 组 | L 均/最差 | n 均/最差 | F 均/最差 | 截面 均/最小 |'); print('|---|---|---|---|---|')
groups = [('全部', ids)]
E = sorted({n[k]['A']['elb'] for k in ids}); P = sorted({n[k]['A']['pron'] for k in ids})
for e in E: groups.append((f'屈{e}', [k for k in ids if n[k]['A']['elb'] == e]))
for p in P: groups.append((f'旋{p}', [k for k in ids if n[k]['A']['pron'] == p]))
for name, ks in groups: print(f"| {name} base | {fmt(agg(b, ks))} |\n| {name} new | {fmt(agg(n, ks))} |")
bad = []
for k in ids:
    for s in 'LR':
        x, y = b[k][s], n[k][s]
        for m in ['L', 'n', 'F']:
            if y[m] > x[m] * 1.2 + 5: bad.append(f"{k} {s} {m} {x[m]}→{y[m]}")
        if y['secMin'] < x['secMin'] - 0.02: bad.append(f"{k} {s} sec {x['secMin']:.3f}→{y['secMin']:.3f}")
print(f"\n变差项 {len(bad)}："); [print(' ', x) for x in bad]
w = sorted([(n[k][s]['L'], k, s, n[k][s]['n'], n[k][s]['secMin']) for k in ids for s in 'LR'], reverse=True)[:6]
print('最差 L：', '; '.join(f"{k}{s} L{L} n{nn} sec{sec:.3f}" for L, k, s, nn, sec in w))
w = sorted([(n[k][s]['secMin'], k, s) for k in ids for s in 'LR'])[:4]; print('最差截面：', '; '.join(f"{k}{s} {v:.3f}" for v, k, s in w))
for k in ['X-e135-p-30-f0']:
    if k in n: print(k, 'L', b[k]['L']['L'], '→', n[k]['L']['L'], ' R', b[k]['R']['L'], '→', n[k]['R']['L'], ' n', b[k]['L']['n'], b[k]['R']['n'], '→', n[k]['L']['n'], n[k]['R']['n'])
