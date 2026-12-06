# 图像撕裂 r3c15 / W-A / W-B：python3 tools/tcmp3.py > qa/summary-tear.md （每姿势每侧 2 机位之和；扫描机位随前臂骨走）
import json, statistics as st
L = lambda f: json.load(open(f))
P = {p['id']: p for p in L('../wrist-wa/qa/w14-tear-poses.json') + L('../wrist-wa/qa/w5-tear-poses.json')}
side = lambda r, S: sum(o['tear'] for o in (r[:2] if S == 'L' else r[2:]))
src = lambda m, O, SET: L(f'../wrist-wa/qa/out/tear-{O}-{ "r3c15" if m == "r3c15" else "wa"}-{SET}.json') if m != 'W-B' else L(__import__('os').environ.get('TWB', 'qa/out') + f'/tear-{O}-wb-{SET}.json')
RR = L('qa/out/tear-ss-wb-rest-rot.json')
print('# 手腕 W-B 图像撕裂（swiftshader，W=360，R=5，TAU=3 cm；扫描机位 = 左/右前臂上方、下方，随前臂骨走；每姿势每侧 2 机位之和）\n')
print('| 描边 | 组 | n | r3c15 均值/最大 | W-A | W-B |\n|---|---|---|---|---|---|')
for O, nm in [('ss', '屏幕空间'), ('hull', '外壳')]:
    for SET, groups in [('wrist', ['W1', 'W2', 'W3', 'W4', 'W1–W4']), ('w5', ['W5-e45', 'W5-e90', 'W5-e135', 'W5'])]:
        D = {m: src(m, O, SET) for m in ['r3c15', 'W-A', 'W-B']}
        for g in groups:
            ids = [k for k in D['r3c15'] if k in P and P[k]['set'] != 'REST' and ((P[k]['set'] in ('W1', 'W2', 'W3', 'W4')) if g == 'W1–W4' else (P[k]['set'] == 'W5' and P[k]['A']['elb'] == int(g[4:])) if g.startswith('W5-') else P[k]['set'] == g)]
            cell = lambda m: (lambda v: f'{st.mean(v):.0f} / {max(v)}')([side(D[m][k], S) for k in ids for S in 'LR'])
            print(f'| {nm} | {g} | {len(ids)} | {cell("r3c15")} | {cell("W-A")} | {cell("W-B")} |')
print('\n## 逐姿势：W-B 比 r3c15 变差项（某侧 2 机位之和 new > base×1.2+5）；括号 = 静止姿势把同一机位绕前臂转同样角度（REST-rot）时的读数\n')
n = 0
for O in ['ss', 'hull']:
    for SET in ['wrist', 'w5']:
        A, W, B = src('r3c15', O, SET), src('W-A', O, SET), src('W-B', O, SET)
        for k in A:
            for S in 'LR':
                a, w, b = side(A[k], S), side(W[k], S), side(B[k], S)
                if b > a * 1.2 + 5:
                    n += 1; p = P[k]['A'].get('pron', 0); rr = RR.get(f'REST-rot{p}') if O == 'ss' and P[k]['set'] != 'W5' and p else None
                    print(f'- {O} {k} {S}：r3c15 {a} → W-A {w} → W-B {b}' + (f'（REST-rot{p} 同侧 {side(rr, S)}）' if rr else ''))
print(f'\n共 {n} 项。')
