# 汇总：python3 tools/summ.py > out/summary.md
import json, os
def L(f):
    return json.load(open(f)) if os.path.exists(f) else {}
TB, TS = L('out/tw-base.json'), L('out/tw-st1.json'); PB, PS = L('out/prof-base.json'), L('out/prof-v3.json')
PS = L('out/prof-st1.json') or PS
print('| 姿势 | 腰带(.97→1.03)扭转° | 最大扭转梯度 °/cm | 最小环面积比 | 环内离散° | Lu L | Lu Fl | Lu Cr | Lu 截面 | Th 截面 |')
print('|---|---|---|---|---|---|---|---|---|---|')
for k in PB:
    if k == 'REST': continue
    b, n = PB[k], PS[k]; tb, ts = TB[k], TS[k]
    print(f"| {k} | {b['wb']}→{n['wb']} | {b['gmax']}→{n['gmax']} | {b['arMin']:.3f}→{n['arMin']:.3f} | {b['sdMax']}→{n['sdMax']} | {tb['Lu']['L']}→{ts['Lu']['L']} | {tb['Lu']['Fl']}→{ts['Lu']['Fl']} | {tb['Lu']['Cr']}→{ts['Lu']['Cr']} | {tb['Lu']['secMin']:.3f}→{ts['Lu']['secMin']:.3f} | {tb['Th']['secMin']:.3f}→{ts['Th']['secMin']:.3f} |")
print()
for s in ['sns111', 'tw', 'kaigeX']:
    xb, xs = L(f'out/xs3-{s}-base.json'), L(f'out/xs3-{s}-st1.json'); sb, ss = L(f'out/seam-{s}-base.json'), L(f'out/seam-{s}-st1.json')
    if not xs: continue
    bad = [f"{p} {k} {xb[p][k]}→{xs[p][k]}" for p in xb if p in xs for k in ('sp', 'ss') if xs[p][k] > xb[p][k] * 1.2 + 5]
    worse = [f"{p} {k} {xb[p][k]}→{xs[p][k]}" for p in xb if p in xs for k in ('sp', 'ss') if xs[p][k] > xb[p][k]]
    print(f"xs3 {s}: 姿势 {len(xs)}；衬衫×裤 sp 和 {sum(v['sp'] for v in xb.values())}→{sum(v['sp'] for v in xs.values())}；衬衫×皮肤 ss 和 {sum(v['ss'] for v in xb.values())}→{sum(v['ss'] for v in xs.values())}；变差(>×1.2+5) {len(bad)} {bad[:6]}；任何增加 {len(worse)} {worse[:8]}")
    if ss: print(f"seam {s}: 腰缝 max {max(v['waist'][0] for v in sb.values())}→{max(v['waist'][0] for v in ss.values())} mm；其他缝 max {max(v['other'][0] for v in sb.values())}→{max(v['other'][0] for v in ss.values())} mm")
