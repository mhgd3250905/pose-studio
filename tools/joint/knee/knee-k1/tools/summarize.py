# 汇总：python3 tools/summarize.py → out/summary.json + out/summary.md
import json, statistics as st, collections, os
os.chdir(os.path.join(os.path.dirname(__file__), '..'))
def bucket(j, k):
    a, b = k.split('×')
    seg = lambda z: z.split('-')[0]
    sa, sb = sorted([seg(a), seg(b)])
    if j == 'elbow':
        if 'Shirt' in (sa, sb) or 'Hand' in (sa, sb): return '其他（衬衫/手）'
        if sa == sb == 'ElbowBand': return '肘带自身折叠（肘窝/鹰嘴褶）' if ('post' not in k or 'ant' in k) else '鹰嘴侧折叠（ElbowBand-post）'
        if {sa, sb} == {'Forearm', 'UpperArm'}: return 'Forearm×UpperArm 接触（前臂×上臂）'
        return '肘带×上臂/前臂（肘窝边缘挤入）'
    if sa == sb == 'KneeBand': return '膝带自身折叠（腘窝褶）'
    if {sa, sb} == {'Calf', 'Thigh'}: return '腘窝 Calf×Thigh 挤压'
    return '膝带×大腿/小腿（腘窝边缘挤入）'
OUT = {}; md = []
for j, ax in [('elbow', ('elb', 'pron')), ('knee', ('knee', 'rot'))]:
    for m in ['r3c15', 'v5']:
        R = json.load(open(f'out/{j}-{m}.json')); rows = []
        for pid, v in R.items():
            if pid == 'REST': continue
            for S in 'LR':
                e = v[S]; rows.append(dict(id=pid, side=S, A=v['A'], n=e['n'], L=e['L'], F=e['F'], sec=e['secMin'], mit=e['sec']['mit'], cls=e['cls'], Fz=e['Fz'], secd=e['sec']))
        groups = {'全部': rows}
        if j == 'knee': groups['屈髋0'] = [r for r in rows if r['A']['hip'] == 0]; groups['屈髋90'] = [r for r in rows if r['A']['hip'] == 90]
        groups['左'] = [r for r in rows if r['side'] == 'L']; groups['右'] = [r for r in rows if r['side'] == 'R']
        res = {}
        for g, rr in groups.items():
            res[g] = dict(N=len(rr), L_mean=round(st.mean(r['L'] for r in rr), 1), L_max=max(r['L'] for r in rr), n_mean=round(st.mean(r['n'] for r in rr), 1), n_max=max(r['n'] for r in rr),
                          F_mean=round(st.mean(r['F'] for r in rr), 2), F_max=max(r['F'] for r in rr), sec_mean=round(st.mean(r['sec'] for r in rr), 3), sec_min=round(min(r['sec'] for r in rr), 3))
        # 按屈曲角
        byf = collections.defaultdict(list)
        for r in rows: byf[r['A'][ax[0]]].append(r)
        flex = {f: dict(L_mean=round(st.mean(r['L'] for r in rr), 1), L_max=max(r['L'] for r in rr), n_mean=round(st.mean(r['n'] for r in rr), 1), F_max=max(r['F'] for r in rr), sec_min=round(min(r['sec'] for r in rr), 3)) for f, rr in sorted(byf.items())}
        byr = collections.defaultdict(list)
        for r in rows: byr[r['A'][ax[1]]].append(r)
        rot = {f: dict(L_mean=round(st.mean(r['L'] for r in rr), 1), sec_min=round(min(r['sec'] for r in rr), 3), sec_mean=round(st.mean(r['sec'] for r in rr), 3)) for f, rr in sorted(byr.items())}
        worst = sorted(rows, key=lambda r: (-r['L'], -r['n']))[:5]
        worstn = sorted(rows, key=lambda r: -r['n'])[:5]
        worstsec = sorted(rows, key=lambda r: r['sec'])[:5]
        worstF = sorted(rows, key=lambda r: -r['F'])[:5]
        B = collections.Counter(); BL = collections.Counter()
        for r in rows:
            for k, (c, cl) in r['cls'].items(): B[bucket(j, k)] += c; BL[bucket(j, k)] += cl
        FZ = collections.Counter()
        for r in rows:
            for z, c in r['Fz'].items(): FZ[z] += c
        pick = lambda r: dict(id=r['id'], side=r['side'], L=r['L'], n=r['n'], F=r['F'], sec=r['sec'], top=sorted(r['cls'].items(), key=lambda x: -x[1][0])[:3])
        OUT[f'{j}-{m}'] = dict(groups=res, flex=flex, rot=rot, worstL=[pick(r) for r in worst], worstN=[pick(r) for r in worstn], worstSec=[pick(r) for r in worstsec], worstF=[pick(r) for r in worstF],
                               buckets={k: [B[k], BL[k]] for k in B}, flipZones=dict(FZ.most_common()))
json.dump(OUT, open('out/summary.json', 'w'), ensure_ascii=False, indent=1)
for k, v in OUT.items():
    md.append(f'## {k}\n| 组 | 姿势×侧 | 局部相交 L 均值/最差 | 区域相交 n 均值/最差 | 翻折 均值/最差 | 截面比 均值/最小 |\n|---|---|---|---|---|---|')
    for g, r in v['groups'].items(): md.append(f"| {g} | {r['N']} | {r['L_mean']}/{r['L_max']} | {r['n_mean']}/{r['n_max']} | {r['F_mean']}/{r['F_max']} | {r['sec_mean']}/{r['sec_min']} |")
    md.append('\n按屈曲角：' + '；'.join(f"{f}° L {x['L_mean']}/{x['L_max']} n {x['n_mean']} F≤{x['F_max']} 截面≥{x['sec_min']}" for f, x in v['flex'].items()))
    md.append('\n按旋转角：' + '；'.join(f"{f}° L {x['L_mean']} 截面 {x['sec_mean']}/{x['sec_min']}" for f, x in v['rot'].items()))
    md.append('\n最差 5（按 L）：' + '；'.join(f"{w['id']}{w['side']} L{w['L']} n{w['n']} F{w['F']} 截面{w['sec']}" for w in v['worstL']))
    md.append('\n最差 5（按 n）：' + '；'.join(f"{w['id']}{w['side']} n{w['n']} L{w['L']}" for w in v['worstN']))
    md.append('\n最差 5（截面）：' + '；'.join(f"{w['id']}{w['side']} {w['sec']}" for w in v['worstSec']))
    md.append('\n最差 5（翻折）：' + '；'.join(f"{w['id']}{w['side']} F{w['F']}" for w in v['worstF']))
    md.append('\n部位归类（对数合计 / 其中局部）：' + '；'.join(f"{k} {a}/{b}" for k, (a, b) in sorted(v['buckets'].items(), key=lambda x: -x[1][0])))
    md.append('\n翻折位置：' + '；'.join(f"{z} {c}" for z, c in v['flipZones'].items()) + '\n')
open('out/summary.md', 'w').write('\n'.join(md)); print('\n'.join(md))
