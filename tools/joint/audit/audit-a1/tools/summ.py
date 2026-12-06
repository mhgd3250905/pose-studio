# 扫描汇总：python3 tools/summ.py out/scan.json > out/summary.md
import json, sys, collections
R = json.load(open(sys.argv[1])); REST = R['REST']
GROUP = {'S': '肩', 'SP': '肩过顶路径', 'N': '颈', 'SL': '腰', 'ST': '胸', 'SF': '全躯干', 'E': '肘/前臂', 'W': '腕/前臂旋', 'H': '髋', 'K': '膝', 'F': '踝', 'G': '站姿'}
def regs(v): return {k: g for k, g in v.items() if isinstance(g, dict) and 'L' in g}
print('# auditscan 汇总（329 姿势；口径见 tools/auditscan.mjs 头注释）\n')
# REST/站姿 cusp 基线
print('## 各组（区域合并左右，均值/最差）\n')
print('| 组 | 姿势数 | L 均/最大 | n 均/最大 | F 均/最大 | Fl 均/最大 | Cr 均/最大 | 截面最小 均/最小 | BF 像素 最大(视角) | 缝最大 mm | ΔEcav 最差 |')
print('|---|---|---|---|---|---|---|---|---|---|---|')
rows_all = []
for s, gname in GROUP.items():
    P = {pid: v for pid, v in R.items() if v.get('set') == s}
    if not P: continue
    acc = collections.defaultdict(list); worst = {}
    for pid, v in P.items():
        for rk, g in regs(v).items():
            ref = REST[rk]['ras']
            bfm = max((g['ras'][vn]['bf'], vn) for vn in g['ras'])
            dE = min(g['ras'][vn]['Ecav'] - ref[vn]['Ecav'] for vn in g['ras'])
            row = dict(pid=pid, rk=rk, L=g['L'], n=g['n'], F=g['F'], Fl=g['Fl'], Cr=g['Cr'], sec=g['secMin'], bf=bfm[0], bfv=bfm[1], seam=v['seam']['mm'], dE=dE, cls=g['cls'], atL=g.get('atL'), atF=g.get('atF'), atFl=g.get('atFl'),
                       bfat=[g['ras'][vn]['at'] for vn in g['ras'] if g['ras'][vn]['bf'] == bfm[0]][0], cav=min(((g['ras'][vn]['Ecav'] - ref[vn]['Ecav'], vn, g['ras'][vn]['atCav']) for vn in g['ras'])), set=s)
            rows_all.append(row)
            for k in ('L', 'n', 'F', 'Fl', 'Cr', 'sec', 'bf', 'seam', 'dE'): acc[k].append(row[k])
    f = lambda k, mx=True: f"{sum(acc[k])/len(acc[k]):.1f}/{(max(acc[k]) if mx else min(acc[k])):.{3 if k=='sec' else 0}f}"
    print(f"| {gname} | {len(P)} | {f('L')} | {f('n')} | {f('F')} | {f('Fl')} | {f('Cr')} | {sum(acc['sec'])/len(acc['sec']):.3f}/{min(acc['sec']):.3f} | {max(acc['bf'])} | {max(acc['seam']):.2f} | {min(acc['dE']):.1f} |")
print()
def top(key, n=12, rev=True, filt=lambda r: True, title=''):
    L = sorted([r for r in rows_all if filt(r)], key=lambda r: r[key], reverse=rev)[:n]
    print(f'## {title}\n'); print('| 姿势 | 区 | L | n | F | Fl | Cr | 截面 | BF(视角)@位置 | 缝 mm | 相交归类 | 位置(L/F) |'); print('|---|---|---|---|---|---|---|---|---|---|---|---|')
    for r in L: print(f"| {r['pid']} | {r['rk']} | {r['L']} | {r['n']} | {r['F']} | {r['Fl']} | {r['Cr']} | {r['sec']:.3f} | {r['bf']}({r['bfv']})@{r['bfat']} | {r['seam']} | {json.dumps(r['cls'], ensure_ascii=False)} | {r['atL']} / {r['atF']} |")
    print()
top('L', title='局部自相交 L 最差 15', n=15)
top('F', title='翻折边 F 最差 15', n=15)
top('Fl', title='法线翻转 Fl 最差 12')
top('Cr', title='压扁三角形 Cr 最差 12')
top('sec', rev=False, title='截面最小 最差 15', n=15)
top('bf', title='背面可见（破洞/翻面）像素 最差 15', n=15)
top('seam', title='缝线分离 最大 10', n=10)
# 衣×皮 / 跨图元相交
def xcls(r): return sum(v[0] for k, v in r['cls'].items() if len(set(k.split('×'))) > 1)
for r in rows_all: r['x'] = xcls(r)
top('x', title='跨图元相交（衣×皮/裤×衬/鞋×裤等）最多 12')
print('## 轮廓去趋势尖点：相对 REST 同区同视角 最凹变化 最差 15\n')
print('| 姿势 | 区 | ΔEcav | 视角 | 位置 |'); print('|---|---|---|---|---|')
for r in sorted(rows_all, key=lambda r: r['cav'][0])[:15]: print(f"| {r['pid']} | {r['rk']} | {r['cav'][0]:.1f} | {r['cav'][1]} | {r['cav'][2]} |")
# 肩过顶路径连续性（各指标沿 z 的跳变）
print('\n## 肩过顶路径 SP（z 70→100 步 2.5）\n')
for y in (0, -45, -90):
    seq = [(f'SP-y{y}-z{70+2.5*i}', R.get(f'SP-y{y}-z{70+2.5*i}')) for i in range(13)]
    line = []
    for pid, v in seq:
        if not v: continue
        g = v['ShL']; line.append(f"z{pid.split('-z')[1]}:L{g['L']}/F{g['F']}/Fl{g['Fl']}/Cr{g['Cr']}/s{g['secMin']:.2f}/bf{max(x['bf'] for x in g['ras'].values())}")
    print(f'- y{y}: ' + ' '.join(line))
