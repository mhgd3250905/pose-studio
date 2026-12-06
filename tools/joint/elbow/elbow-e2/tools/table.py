# 肘组 154 汇总表：python3 tools/table.py r3c15.json wb3.json e1a.json e2b.json
import json, sys
names = ['r3c15', 'wb3', 'e1a', 'e2b']; D = [json.load(open(f)) for f in sys.argv[1:5]]
ids = [k for k in D[3] if k != 'REST']
def agg(d, ks):
    o = []
    for m in ['L', 'n', 'F']:
        v = [d[k][s][m] for k in ks for s in 'LR']; o.append(f"{sum(v)/len(v):.1f}/{max(v)}")
    v = [d[k][s]['secMin'] for k in ks for s in 'LR']; o.append(f"{sum(v)/len(v):.3f}/{min(v):.3f}")
    return o
print('| 组 | 模型 | L 均/最差 | n 均/最差 | 翻折 均/最差 | 截面 均/最小 |'); print('|---|---|---|---|---|---|')
E = sorted({D[3][k]['A']['elb'] for k in ids}); P = sorted({D[3][k]['A']['pron'] for k in ids})
groups = [('全部 154', ids)] + [(f'屈{e}', [k for k in ids if D[3][k]['A']['elb'] == e]) for e in E if e >= 45] + [(f'旋{p}', [k for k in ids if D[3][k]['A']['pron'] == p]) for p in P]
groups.append(('屈120–150 × 旋≠0', [k for k in ids if D[3][k]['A']['elb'] >= 120 and D[3][k]['A']['pron'] != 0]))
groups.append(('屈75–135 × 旋≠0', [k for k in ids if 75 <= D[3][k]['A']['elb'] <= 135 and D[3][k]['A']['pron'] != 0]))
for g, ks in groups:
    for nm, d in zip(names, D): print(f"| {g} | {nm} | " + ' | '.join(agg(d, ks)) + ' |')
k = 'X-e135-p-30-f0'; print(f"\n屈135×旋−30（L 左/右）：" + '，'.join(f"{nm} {d[k]['L']['L']}/{d[k]['R']['L']}" for nm, d in zip(names, D)) + "；n 左/右：" + '，'.join(f"{nm} {d[k]['L']['n']}/{d[k]['R']['n']}" for nm, d in zip(names, D)))
