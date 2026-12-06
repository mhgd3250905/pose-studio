# r3c15 / W-A / W-B 几何对比：python3 tools/cmp3.py > qa/summary-geo.md
import json, statistics as st, sys
P = {p['id']: p for p in json.load(open('../wrist-wa/qa/wrist-poses.json'))}
M = [('r3c15', '../wrist-wa/qa/out/geo-r3c15.json'), ('W-A', '../wrist-wa/qa/out/geo-wa.json'), ('W-B', __import__('os').environ.get('GEOWB', 'qa/out/geo-wb3.json'))]
D = {n: json.load(open(f)) for n, f in M}
def der(d, k, S):
    r, z = d[k], d['REST']; rat = [r['tw' + S][i] / z['tw' + S][i] for i in range(11)]
    return {'twMin': min(rat), 'twElb': min(rat[:3]), 'twWr': min(rat[-2:]), 'ws': r['ws' + S] / z['ws' + S], 'wristL': r['wrist' + S + 'L'], 'wristF': r['wrist' + S + 'F'], 'elbowL': r['elbow' + S + 'L'], 'elbowF': r['elbow' + S + 'F']}
G = [('W1 屈伸×偏', lambda p: p['set'] == 'W1'), ('W2 旋前旋后×屈伸', lambda p: p['set'] == 'W2'), ('W3 三轴', lambda p: p['set'] == 'W3'), ('W4 手扭转×旋前旋后', lambda p: p['set'] == 'W4'), ('W1–W4', lambda p: p['set'] in ('W1', 'W2', 'W3', 'W4')),
     ('W5 e0', lambda p: p['set'] == 'W5' and p['A']['elb'] == 0), ('W5 e45', lambda p: p['set'] == 'W5' and p['A']['elb'] == 45), ('W5 e90', lambda p: p['set'] == 'W5' and p['A']['elb'] == 90), ('W5 e135', lambda p: p['set'] == 'W5' and p['A']['elb'] == 135), ('W5 全部', lambda p: p['set'] == 'W5')]
K = [('twMin', '前臂截面比最小'), ('twElb', '肘段 s≤0.1'), ('twWr', '腕段 s0.8–0.9'), ('ws', '腕截面比'), ('wristL', '腕区局部相交'), ('wristF', '腕区翻折'), ('elbowL', '肘区局部相交'), ('elbowF', '肘区翻折')]
low = lambda k: k.startswith('tw') or k == 'ws'
print('# 手腕 W-B 几何（CPU，lib/rig.mjs WA=1 WAMODE=sepa + W-B 模型（GEOWB，默认 wb3） = 页面逐顶点一致；左右合计，均值 / 最差）\n')
print('| 组 | n | ' + ' | '.join(lab for _, lab in K) + ' |\n|---|---|' + '---|' * len(K))
for g, f in G:
    ids = [k for k in D['r3c15'] if k in P and P[k]['set'] != 'REST' and f(P[k])]
    for n, _ in M:
        cells = []
        for k, _ in K:
            v = [der(D[n], i, S)[k] for i in ids for S in 'LR']
            if g.startswith('W5 e135') and k in ('twMin', 'twElb'): cells.append('—'); continue
            cells.append(f'{st.mean(v):.3f}/{min(v):.3f}' if low(k) else f'{st.mean(v):.1f}/{max(v)}')
        print(f'| {g} {n} | {len(ids)} | ' + ' | '.join(cells) + ' |')
print('\n（W5 e135 的 s≤0.1 截面在屈 135° 时穿进上臂，不可比，记 —。）\n')
print('## 逐姿势：W-B 比 r3c15 变差项（计数类：new > base×1.2+5；截面比类：new < base−0.02）\n')
n = 0; rows = []
for k in D['r3c15']:
    if k not in P or P[k]['set'] == 'REST': continue
    for S in 'LR':
        a, b, w = der(D['r3c15'], k, S), der(D['W-B'], k, S), der(D['W-A'], k, S); msg = []
        for kk in ['wristL', 'wristF', 'elbowL', 'elbowF']:
            if b[kk] > a[kk] * 1.2 + 5: msg.append(f'{kk} {a[kk]}→{b[kk]}（W-A {w[kk]}）')
        for kk in ['twMin', 'twElb', 'twWr', 'ws']:
            if P[k]['set'] == 'W5' and P[k]['A']['elb'] == 135 and kk in ('twMin', 'twElb'): continue
            if b[kk] < a[kk] - 0.02: msg.append(f'{kk} {a[kk]:.3f}→{b[kk]:.3f}（W-A {w[kk]:.3f}）')
        if msg: n += 1; print(f'- {k} {S}：' + '；'.join(msg))
print(f'\n共 {n} 项（姿势×侧，184 姿势×2 侧中）。\n')
print('## 同规则：W-A 比 r3c15 变差项数（对照）\n')
m = 0
for k in D['r3c15']:
    if k not in P or P[k]['set'] == 'REST': continue
    for S in 'LR':
        a, w = der(D['r3c15'], k, S), der(D['W-A'], k, S)
        if any(w[kk] > a[kk] * 1.2 + 5 for kk in ['wristL', 'wristF', 'elbowL', 'elbowF']) or any(w[kk] < a[kk] - 0.02 for kk in ['twMin', 'twElb', 'twWr', 'ws'] if not (P[k]['set'] == 'W5' and P[k]['A']['elb'] == 135 and kk in ('twMin', 'twElb'))): m += 1
print(f'W-A：{m} 项。')
