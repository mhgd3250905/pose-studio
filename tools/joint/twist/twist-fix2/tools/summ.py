# python3 tools/summ.py out/base.json > out/audit-table.md ：每姿势左右两侧一行（关节剖面指标 + 区域相交 + 衣物交叉 + 分摊骨扭转）
import json, sys
d = json.load(open(sys.argv[1])); rows = {}
for k, r in d.items():
    if k.startswith('__'): continue
    base = k.rsplit('.', 1)[0] if r['side'] in 'LR' else k; rows.setdefault((r['prof'], base), {})[r['side']] = r
order = ['shoulder', 'forearm', 'hip', 'knee', 'ankle', 'neck']
print('| 剖面 | 姿势 | 档 | 侧 | 总扭转° | 过渡带 s10→s90 (cm) | 最大梯度 °/cm @s | 最小环面积比 @s | 环拟合残差 mm | 区域相交 n/L/Cr | 衣物交叉 静止→姿势 | 分摊骨扭转° |')
print('|---|---|---|---|---|---|---|---|---|---|---|---|')
for p in order:
    for (pp, b), S in rows.items():
        if pp != p: continue
        for sd in ['L', 'R', 'C']:
            if sd not in S: continue
            r = S[sd]; reg = ' '.join(f"n{x['n']}/L{x['L']}/Cr{x['Cr']}" for x in r['reg']); xp = ' '.join(f"{x['p']}:{x['rest']}→{x['pose']}" for x in r['xp']) or '—'
            ct = ' '.join(f"{k.replace('left','').replace('right','')}:{v:g}" for k, v in r['chainTw'].items() if abs(v) > 0.05) or '0'
            band = f"{r['s10']}→{r['s90']} ({r['band']})" if r['band'] is not None else '—'
            print(f"| {p} | {b} | {r['grade']} | {sd} | {r['T']} | {band} | {r['gmax']} @{r['gAt']} | {r['arMin']} @{r['arAt']} | {r['rmsMax']} | {reg} | {xp} | {ct} |")
