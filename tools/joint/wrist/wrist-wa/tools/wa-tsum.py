# 图像撕裂汇总：python3 tools/wa-tsum.py  → summary-tear.md
# 每姿势 4 机位：[左前臂上方, 左前臂下方, 右前臂上方, 右前臂下方] / [左外侧, 左前方, 右外侧, 右前方]。左 = 机位 0+1，右 = 2+3。
# 报告 tear 原值与「减静止」值（静止姿势本身就有的鞋底缝线、手指褶等特征线 = 噪声底）
import json, statistics as st
P = {p['id']: p for p in json.load(open('wa-tear-poses.json'))}
R = {}
for o in ['ss', 'hull']:
    for m in ['v5', 'r3c15']: R[(o, m)] = json.load(open(f'out/tear-{o}-{m}.json'))
def side(v, S): return v[0]['tear'] + v[1]['tear'] if S == 'L' else v[2]['tear'] + v[3]['tear']
G = [('W1', lambda p: p['set'] == 'W1'), ('W2', lambda p: p['set'] == 'W2'), ('W3', lambda p: p['set'] == 'W3'), ('W4', lambda p: p['set'] == 'W4'), ('W-all', lambda p: p['set'][0] == 'W'),
     ('A1', lambda p: p['set'] == 'A1'), ('A2', lambda p: p['set'] == 'A2'), ('A-ui(背屈≤30)', lambda p: p['set'][0] == 'A' and p['A']['pf'] >= -30), ('A-背屈>30', lambda p: p['set'][0] == 'A' and p['A']['pf'] < -30), ('A-all', lambda p: p['set'][0] == 'A')]
same = {o: R[(o, 'v5')] == R[(o, 'r3c15')] for o in ['ss', 'hull']}
print('# W/A 图像撕裂基线（沙箱 swiftshader，W=360，R=5，TAU=3 cm；%d 姿势 × 4 机位）\n' % (len(P) - 2))
print('v5 与 r3c15 tear 逐姿势逐机位完全相同：屏幕空间描边 %s，外壳描边 %s（屏幕空间描边的 ink 有 ±2 像素差，推测是 r3 站点 DQS 着色器分支的浮点差；tear 不受影响）\n' % (all(R[('ss','v5')][k][i]['tear']==R[('ss','r3c15')][k][i]['tear'] for k in R[('ss','v5')] for i in range(4)), same['hull']))
print('注意：下面第一部分的踝数字含鞋面自带缝线/鞋底线（机位随小腿走、脚转了鞋线可见量就变），不反映蒙皮，只作记录；踝请看最后一节「鞋不算关注区」。\n')
for o in ['ss', 'hull']:
    print('## %s（静止噪声底：腕 左/右 %s，踝 左/右 %s）\n' % ({'ss': '屏幕空间描边（r3 站点默认）', 'hull': '外壳描边 ?ssol=0'}[o],
          [side(R[(o, 'v5')]['REST-W'], S) for S in 'LR'], [side(R[(o, 'v5')]['REST-A'], S) for S in 'LR']))
    print('| 组 | n | 模型 | 左 均值/最大 | 右 均值/最大 | 合 均值/最大 | 合（减静止）均值/最大 |\n|---|---|---|---|---|---|---|')
    for g, f in G:
        ids = [k for k, p in P.items() if not k.startswith('REST') and f(p)]
        for m in ['v5', 'r3c15']:
            d = R[(o, m)]; rest = d['REST-W' if g[0] == 'W' else 'REST-A']
            L = [side(d[k], 'L') for k in ids]; Rr = [side(d[k], 'R') for k in ids]; A = L + Rr
            Ad = [side(d[k], S) - side(rest, S) for k in ids for S in 'LR']
            print(f'| {g} | {len(ids)} | {m} | {st.mean(L):.0f} / {max(L)} | {st.mean(Rr):.0f} / {max(Rr)} | {st.mean(A):.0f} / {max(A)} | {st.mean(Ad):.0f} / {max(Ad)} |')
    print()
    for kind in 'WA':
        rows = sorted(((side(R[(o, 'v5')][k], S) - side(R[(o, 'v5')]['REST-' + kind], S), k, S) for k in P if P[k]['set'][0] == kind for S in 'LR'), reverse=True)[:10]
        print(f'最差 10（{kind}，{o}，v5，减静止）：' + '；'.join(f'{k} {S} {v}' for v, k, S in rows) + '\n')

# 踝（鞋不算关注区）：out/tear-<o>-<m>-ank.json
PA = {p['id']: p for p in json.load(open('wa-tear-poses-ank.json'))}
print('## 踝（鞋面像素不算关注区，只看 裤/袜；SKIPMAT）\n')
for o in ['ss', 'hull']:
    RA = {m: json.load(open(f'out/tear-{o}-{m}-ank.json')) for m in ['v5', 'r3c15']}
    print('### %s：v5 与 r3c15 完全相同 %s；静止噪声底 左/右 %s\n' % (o, RA['v5'] == RA['r3c15'], [side(RA['v5']['REST-A'], S) for S in 'LR']))
    print('| 组 | n | 模型 | 左 均值/最大 | 右 均值/最大 | 合 均值/最大 | 合（减静止）均值/最大 |\n|---|---|---|---|---|---|---|')
    for g, f in G:
        if g[0] != 'A': continue
        ids = [k for k, p in PA.items() if not k.startswith('REST') and f(p)]
        for m in ['v5', 'r3c15']:
            d = RA[m]; rest = d['REST-A']
            L = [side(d[k], 'L') for k in ids]; Rr = [side(d[k], 'R') for k in ids]; A = L + Rr; Ad = [side(d[k], S) - side(rest, S) for k in ids for S in 'LR']
            print(f'| {g} | {len(ids)} | {m} | {st.mean(L):.0f} / {max(L)} | {st.mean(Rr):.0f} / {max(Rr)} | {st.mean(A):.0f} / {max(A)} | {st.mean(Ad):.0f} / {max(Ad)} |')
    rows = sorted(((side(RA['v5'][k], S) - side(RA['v5']['REST-A'], S), k, S) for k in PA if not k.startswith('REST') for S in 'LR'), reverse=True)[:10]
    print(f'\n最差 10（A，{o}，鞋除外，v5，减静止）：' + '；'.join(f'{k} {S} {v}' for v, k, S in rows) + '\n')
