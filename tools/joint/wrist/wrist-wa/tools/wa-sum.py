# 汇总：python3 tools/wa-sum.py out/geo-v5.json out/geo-r3c15.json > summary-geo.md
import json, sys, statistics as st
P = {p['id']: p for p in json.load(open('wa-poses.json'))}
D = {f.split('geo-')[1][:-5]: json.load(open(f)) for f in sys.argv[1:]}
STA = [-0.1, 0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.95]
IDX = [i for i, s in enumerate(STA) if s <= 0.9]
def derived(d, pid, S):
    r = d[pid]; rest = d['REST']; o = {}
    if 'tw' + S in r:
        rat = [r['tw' + S][i] / rest['tw' + S][i] for i in IDX]
        o['twMin'] = min(rat); o['twAt'] = STA[IDX[rat.index(min(rat))]]
        o['twElb'] = min(rat[:3]); o['twWr'] = min(rat[-2:]); o['ws'] = r['ws' + S] / rest['ws' + S]
        for k in ['wrist', 'elbow']: o[k + 'N'] = r[k + S]; o[k + 'L'] = r[k + S + 'L']; o[k + 'F'] = r[k + S + 'F']
    if 'ankle' + S in r:
        o['ankN'] = r['ankle' + S]; o['ankL'] = r['ankle' + S + 'L']; o['ankX'] = r['ankle' + S + 'X']; o['ankF'] = r['ankle' + S + 'F']
    return o
def score(o):  # 综合差度（用于排序最差姿势）：局部相交 + 5×翻折 + 体积损失 ×300
    if 'twMin' in o: return o['wristL'] + o['elbowL'] + 5 * (o['wristF'] + o['elbowF']) + 300 * (1 - o['twMin']) + 300 * max(0, 1 - o['ws'])
    return o['ankL'] + 5 * o['ankF']
models = list(D)
same = all(json.dumps(D[models[0]][k], sort_keys=True) == json.dumps(D[m][k], sort_keys=True) for m in models[1:] for k in D[models[0]])
print(f'# W/A 全范围几何基线（沙箱 CPU，{len(P)-1} 姿势 × 左右；模型 {", ".join(models)}）\n')
print(f'**{models[0]} 与 {"/".join(models[1:])} 逐姿势逐指标完全相同：{same}**\n')
print('噪声底（REST 静止，左/右）：', {m: {k: D[m]['REST'][k] for k in ['wristL', 'wristR', 'ankleL', 'ankleR']} for m in models}, '\n')
groups = ['W1', 'W2', 'W3', 'W4', 'W-all', 'A1', 'A2', 'A-ui', 'A-dorsi>30']
def inG(k, g):
    p = P[k]
    if g == 'W-all': return p['set'][0] == 'W'
    if g == 'A-ui': return p['set'][0] == 'A' and p['A']['pf'] >= -30
    if g == 'A-dorsi>30': return p['set'][0] == 'A' and p['A']['pf'] < -30
    return p['set'] == g
WK = [('wristL', '腕区 局部相交'), ('wristF', '腕区 翻折边'), ('elbowL', '肘区 局部相交'), ('elbowF', '肘区 翻折边'), ('twMin', '前臂截面面积比 最小（1=不损失）'), ('twElb', '肘段 s≤0.1 面积比'), ('twWr', '腕段 s 0.8–0.9 面积比'), ('ws', '腕截面面积比')]
AK = [('ankN', '踝区 姿势新增相交'), ('ankL', '踝区 局部相交'), ('ankX', '踝区 跨衣层相交（袜/裤/鞋互穿）'), ('ankF', '踝区 翻折边')]
for m in models:
    print(f'## {m}\n\n| 组 | n | 指标 | 左 均值/最大 | 右 均值/最大 | 合 均值/最大(最差) |\n|---|---|---|---|---|---|')
    for g in groups:
        ids = [k for k in D[m] if inG(k, g)]
        for key, lab in (WK if g[0] == 'W' else AK):
            row = []
            vals = {}
            for S in 'LR':
                v = [derived(D[m], k, S)[key] for k in ids]; vals[S] = v
            worse_is_min = key.startswith('tw') or key == 'ws'
            f = lambda v: f'{st.mean(v):.3f} / {(min(v) if worse_is_min else max(v)):.3f}' if worse_is_min else f'{st.mean(v):.1f} / {max(v)}'
            allv = vals['L'] + vals['R']
            print(f'| {g} | {len(ids)} | {lab} | {f(vals["L"])} | {f(vals["R"])} | {f(allv)} |')
    print()
# 最差 10
for kind in ['W', 'A']:
    print(f'## 最差 10 个姿势（{kind} 组，按综合差度；{models[0]}，各模型相同时只列一次）\n')
    rows = []
    for k in D[models[0]]:
        if P[k]['set'][0] != kind: continue
        for S in 'LR':
            o = derived(D[models[0]], k, S); rows.append((score(o), k, S, o))
    rows.sort(key=lambda x: -x[0])
    for sc, k, S, o in rows[:10]:
        print(f'- {k} {S}：综合 {sc:.0f}；' + '，'.join(f'{a}={(round(b,3) if isinstance(b,float) else b)}' for a, b in o.items()))
    print()
# 翻折位置分布
for kind, regs in [('W', ['wrist', 'elbow']), ('A', ['ankle'])]:
    Z = {}
    for k, r in D[models[0]].items():
        if P[k]['set'][0] != kind: continue
        for reg in regs:
            for S in 'LR':
                for z, c in (r.get(reg + S + 'Fz') or {}).items(): Z[reg + ':' + z] = Z.get(reg + ':' + z, 0) + c
    print(f'翻折边位置分布（{kind}，{models[0]}，全组合计）：', dict(sorted(Z.items(), key=lambda x: -x[1])), '\n')
