# r3c15 vs W-A 几何对比：python3 tools/wa-cmp.py qa/out/geo-r3c15.json qa/out/geo-wa.json qa/wrist-poses.json > qa/summary-geo.md
import json, sys, statistics as st
A, B = json.load(open(sys.argv[1])), json.load(open(sys.argv[2])); P = {p['id']: p for p in json.load(open(sys.argv[3]))}
STA = [-0.1, 0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.95]; IDX = [i for i, s in enumerate(STA) if s <= 0.9]
def der(d, k, S):
    r, z = d[k], d['REST']; rat = [r['tw' + S][i] / z['tw' + S][i] for i in IDX]
    return {'wristL': r['wrist' + S + 'L'], 'wristF': r['wrist' + S + 'F'], 'elbowL': r['elbow' + S + 'L'], 'elbowF': r['elbow' + S + 'F'], 'elbowN': r['elbow' + S],
            'twMin': min(rat), 'twElb': min(rat[:3]), 'twMid': min(rat[3:9]), 'twWr': min(rat[-2:]), 'ws': r['ws' + S] / z['ws' + S], 'rat': rat}
G = {'W1 屈伸×偏': lambda p: p['set'] == 'W1', 'W2 旋前旋后×屈伸': lambda p: p['set'] == 'W2', 'W3 三轴组合': lambda p: p['set'] == 'W3', 'W4 手扭转×旋前旋后': lambda p: p['set'] == 'W4',
     'W1–W4 全部': lambda p: p['set'] in ('W1', 'W2', 'W3', 'W4'),
     'W5 肘屈0': lambda p: p['set'] == 'W5' and p['A']['elb'] == 0, 'W5 肘屈45': lambda p: p['set'] == 'W5' and p['A']['elb'] == 45, 'W5 肘屈90': lambda p: p['set'] == 'W5' and p['A']['elb'] == 90, 'W5 肘屈135': lambda p: p['set'] == 'W5' and p['A']['elb'] == 135,
     'W5 全部': lambda p: p['set'] == 'W5', 'W5 旋前旋后=0（纯屈肘+屈腕）': lambda p: p['set'] == 'W5' and p['A']['pron'] == 0}
K = [('twMin', '前臂截面比 最小'), ('twElb', '肘段 s≤0.1'), ('twWr', '腕段 s0.8–0.9'), ('ws', '腕截面比'), ('wristL', '腕区 局部相交'), ('wristF', '腕区 翻折'), ('elbowL', '肘区 局部相交'), ('elbowF', '肘区 翻折')]
low = lambda k: k.startswith('tw') or k == 'ws'
def agg(d, ids, k):
    v = [der(d, i, S)[k] for i in ids for S in 'LR']; return st.mean(v), (min(v) if low(k) else max(v))
print('# W-A 几何对比（CPU，lib/rig.mjs WA=1 = 页面 wristfix-r3 逐顶点一致；左右合计，均值 / 最差）\n')
print('| 组 | n | 指标 | r3c15 | W-A | 变化 |\n|---|---|---|---|---|---|')
for g, f in G.items():
    ids = [k for k in A if k in P and P[k]['set'] != 'REST' and f(P[k])]
    for k, lab in K:
        a, b = agg(A, ids, k), agg(B, ids, k)
        fm = (lambda x: f'{x[0]:.3f} / {x[1]:.3f}') if low(k) else (lambda x: f'{x[0]:.1f} / {x[1]}')
        dm = b[0] - a[0]; worse = (dm < -0.005) if low(k) else (dm > 0.5)
        print(f'| {g} | {len(ids)} | {lab} | {fm(a)} | {fm(b)} | {dm:+.3f}{" **变差**" if worse else ""} |')
print('\n## 逐姿势变差项（W-A 比 r3c15：截面比最小值降 >0.02，或腕/肘区 局部相交 +>5，或翻折 +>2）\n')
n = 0
for k in A:
    if k not in P or P[k]['set'] == 'REST': continue
    for S in 'LR':
        a, b = der(A, k, S), der(B, k, S); msg = []
        for kk in ['twMin', 'twElb', 'twMid', 'twWr', 'ws']:
            if b[kk] < a[kk] - 0.02: msg.append(f'{kk} {a[kk]:.3f}→{b[kk]:.3f}')
        for kk in ['wristL', 'elbowL']:
            if b[kk] > a[kk] + 5: msg.append(f'{kk} {a[kk]}→{b[kk]}')
        for kk in ['wristF', 'elbowF']:
            if b[kk] > a[kk] + 2: msg.append(f'{kk} {a[kk]}→{b[kk]}')
        if msg: n += 1; print(f'- {k} {S}：' + '；'.join(msg))
print(f'\n共 {n} 项（姿势×侧）。\n')
print('## 关键姿势截面比 s=−0.1…0.9（左）\n')
for k in ['W2-p90-f0', 'W2-p-90-f0', 'W3-p90-f-80-d30', 'W5-e90-p90-f0', 'W5-e90-p-90-f0', 'W5-e135-p90-f0', 'W5-e135-p-90-f0', 'W5-e135-p0-f0', 'W5-e90-p0-f0']:
    if k in A: print(f'- {k}：r3c15 {[round(x, 2) for x in der(A, k, "L")["rat"]]}；W-A {[round(x, 2) for x in der(B, k, "L")["rat"]]}；腕/肘局部 {der(A,k,"L")["wristL"]}/{der(A,k,"L")["elbowL"]} → {der(B,k,"L")["wristL"]}/{der(B,k,"L")["elbowL"]}')
