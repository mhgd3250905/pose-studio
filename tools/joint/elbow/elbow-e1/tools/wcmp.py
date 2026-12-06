import os
# 腕组对比：python3 tools/wcmp.py <base geo.json> <new geo.json>  —— W1–W5 各组均/最差，变差项（计数 new > base*1.2+5；截面比 tw/ws 最小值降 >0.02）
import json, sys
b = json.load(open(sys.argv[1])); n = json.load(open(sys.argv[2])); P = {p['id']: p for p in json.load(open((os.environ['PS_JOINT']+'/wrist-wa/qa/wrist-poses.json')))}
R0 = b['REST']; R1 = n['REST']
ids = [k for k in n if k != 'REST' and k in b]
def secmin(D, k, s, R): return min(x / y for x, y in zip(D[k]['tw' + s], R['tw' + s]))
def ws(D, k, s, R): return D[k]['ws' + s] / R['ws' + s]
sets = sorted({P[k]['set'] for k in ids})
print('| 组 | 腕区局部 base→new（均/最差） | 腕翻折 | 肘区局部 | 肘翻折 | 前臂截面最小 | 腕截面 |'); print('|---|---|---|---|---|---|---|')
for S in sets + ['全部']:
    ks = [k for k in ids if S == '全部' or P[k]['set'] == S]
    def f(D, m): v = [D[k][m.replace('#', s)] for k in ks for s in 'LR']; return f"{sum(v)/len(v):.1f}/{max(v)}"
    def g(D, R, fn): v = [fn(D, k, s, R) for k in ks for s in 'LR']; return f"{sum(v)/len(v):.3f}/{min(v):.3f}"
    print(f"| {S} ({len(ks)}) | {f(b,'wrist#L')} → {f(n,'wrist#L')} | {f(b,'wrist#F')} → {f(n,'wrist#F')} | {f(b,'elbow#L')} → {f(n,'elbow#L')} | {f(b,'elbow#F')} → {f(n,'elbow#F')} | {g(b,R0,secmin)} → {g(n,R1,secmin)} | {g(b,R0,ws)} → {g(n,R1,ws)} |")
bad = []
for k in ids:
    for s in 'LR':
        for m in ['wrist%sL', 'wrist%sF', 'elbow%sL', 'elbow%sF']:
            x, y = b[k][m % s], n[k][m % s]
            if y > x * 1.2 + 5: bad.append(f"{k} {s} {m % s} {x}→{y}")
        x, y = secmin(b, k, s, R0), secmin(n, k, s, R1)
        if y < x - 0.02: bad.append(f"{k} {s} tw {x:.3f}→{y:.3f}")
        x, y = ws(b, k, s, R0), ws(n, k, s, R1)
        if y < x - 0.02: bad.append(f"{k} {s} ws {x:.3f}→{y:.3f}")
print(f"\n变差项 {len(bad)}："); [print(' ', x) for x in bad]
same = sum(1 for k in ids if all(b[k][m % s] == n[k][m % s] for s in 'LR' for m in ['wrist%sL', 'wrist%sF'])); print(f"腕区局部/翻折逐值相同的姿势 {same}/{len(ids)}")
