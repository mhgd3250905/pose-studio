# 图像撕裂对比 r3c15 vs W-A：python3 tools/wa-tcmp.py > qa/summary-tear.md （每姿势每侧 2 机位之和，减 REST-W；左右分列再合计）
import json, statistics as st
def L(f): return json.load(open(f))
P = {p['id']: p for p in L('qa/w14-tear-poses.json') + L('qa/w5-tear-poses.json')}
out = []
def side(r, S): return sum(o['tear'] for o in (r[:2] if S == 'L' else r[2:]))
print('# W-A 图像撕裂对比（swiftshader，W=360，R=5，TAU=3 cm；腕 4 机位 = 左/右前臂上方、下方；每姿势每侧 2 机位之和）\n')
base = L('../qa/wa-baseline/out/tear-ss-r3c15.json'); rr = L('qa/out/tear-ss-r3c15-wrist.json')
same = all(base[k] == rr[k] for k in rr); print(f'r3c15 在仓库现网站点上重跑 = 基线（offload-next3 站点）逐姿势逐机位相同：{same}\n')
rows = []
for O, nm in [('ss', '屏幕空间描边'), ('hull', '外壳描边')]:
    for SET, G in [('wrist', ['W1', 'W2', 'W3', 'W4']), ('w5', ['W5'])]:
        A, B = L(f'qa/out/tear-{O}-r3c15-{SET}.json'), L(f'qa/out/tear-{O}-wa-{SET}.json')
        for g in G + (['W1–W4'] if SET == 'wrist' else ['W5-e45', 'W5-e90', 'W5-e135']):
            ids = [k for k in A if k in P and P[k]['set'] != 'REST' and (P[k]['set'] in ('W1', 'W2', 'W3', 'W4') if g == 'W1–W4' else (P[k]['set'] == 'W5' and P[k]['A']['elb'] == int(g[4:])) if g.startswith('W5-') else P[k]['set'] == g)]
            a = [side(A[k], S) for k in ids for S in 'LR']; b = [side(B[k], S) for k in ids for S in 'LR']
            rows.append((nm, g, len(ids), st.mean(a), max(a), st.mean(b), max(b)))
print('| 描边 | 组 | n 姿势 | r3c15 均值 / 最大 | W-A 均值 / 最大 | 均值变化 |\n|---|---|---|---|---|---|')
for nm, g, n, am, ax, bm, bx in rows: print(f'| {nm} | {g} | {n} | {am:.0f} / {ax} | {bm:.0f} / {bx} | {bm-am:+.0f}{" **变差**" if bm - am > 10 else ""} |')
print('\n## 逐姿势变差项（某侧 2 机位之和 W-A 比 r3c15 多 >30 像素）\n')
n = 0
for O in ['ss', 'hull']:
    for SET in ['wrist', 'w5']:
        A, B = L(f'qa/out/tear-{O}-r3c15-{SET}.json'), L(f'qa/out/tear-{O}-wa-{SET}.json')
        for k in A:
            for S in 'LR':
                a, b = side(A[k], S), side(B[k], S)
                if b - a > 30: n += 1; print(f'- {O} {k} {S}：{a} → {b}')
print(f'\n共 {n} 项。\n\n## 最差（W-A）\n')
for O in ['ss', 'hull']:
    allr = []
    for SET in ['wrist', 'w5']:
        A, B = L(f'qa/out/tear-{O}-r3c15-{SET}.json'), L(f'qa/out/tear-{O}-wa-{SET}.json')
        for k in B:
            for S in 'LR': allr.append((side(B[k], S), side(A[k], S), k, S))
    allr.sort(reverse=True); print(f'- {O}：' + '；'.join(f'{k} {S} {b}（r3c15 {a}）' for b, a, k, S in allr[:6]))
