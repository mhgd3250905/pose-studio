# python3 tools/ncmp.py base.json cand.json [--list]  → 颈扫描对比：均值/最大、目标姿势、变差（new > base×1.2+5 或 sec 降 >0.02），分 限位内/全部
import json, sys
B = json.load(open(sys.argv[1])); C = json.load(open(sys.argv[2])); LIST = '--list' in sys.argv
KS = ['L', 'n', 'F', 'F90', 'Fl', 'Cr']
def v(r):
    g = r['Nk']; o = {k: g[k] for k in KS}; o['ss'] = g['cls'].get('shirt×skin', [0, 0])[0]; o['bf'] = max(x['bf'] for x in g['ras'].values()); o['sec'] = g['secMin']; o['secR'] = g.get('secR')
    return o
agg = {}; worse = []; inl = []
for k in B:
    if k == 'REST' or k not in C: continue
    b, c = v(B[k]), v(C[k]); lim = B[k]['A'].get('inLim') if 'A' in B[k] and B[k]['A'] else None
    for kk in KS + ['ss', 'bf']:
        a = agg.setdefault(kk, [0, 0, 0, 0]); a[0] += b[kk]; a[1] += c[kk]; a[2] = max(a[2], b[kk]); a[3] = max(a[3], c[kk])
        if c[kk] > b[kk] * 1.2 + 5: worse.append(f'{k} {kk} {b[kk]}→{c[kk]}')
    a = agg.setdefault('sec', [0, 0, 9, 9]); a[0] += b['sec']; a[1] += c['sec']; a[2] = min(a[2], b['sec']); a[3] = min(a[3], c['sec'])
    if b['sec'] - c['sec'] > 0.02: worse.append(f'{k} sec {b["sec"]}→{c["sec"]}')
    if b.get('secR') is not None and c.get('secR') is not None:
        a = agg.setdefault('secR', [0, 0, 9, 9]); a[0] += b['secR']; a[1] += c['secR']; a[2] = min(a[2], b['secR']); a[3] = min(a[3], c['secR'])
        if b['secR'] - c['secR'] > 0.02: worse.append(f'{k} secR {b["secR"]}→{c["secR"]}')
n = sum(1 for k in B if k != 'REST' and k in C)
print(f'{sys.argv[2]}  n={n}  ' + '  '.join(f'{kk} {a[0]/n:.3g}→{a[1]/n:.3g} (max {a[2]}→{a[3]})' if kk not in ('sec', 'secR') else f'{kk} {a[0]/n:.3f}→{a[1]/n:.3f} (min {a[2]:.3f}→{a[3]:.3f})' for kk, a in agg.items()))
for k in ['N-x50-y0-z0', 'N-x0-y-60-z35', 'N-x0-y60-z-35', 'N-x-45-y-60-z35', 'N-x50-y60-z0', 'N-x-60-y80-z0']:
    if k in C: b, c = v(B[k]), v(C[k]); print('  ', k, ' '.join(f'{kk} {b[kk]}→{c[kk]}' for kk in ['L', 'F', 'Fl', 'Cr', 'ss', 'sec', 'secR'] if b.get(kk) is not None))
print(f'  变差 {len(worse)} 项（限位内 {sum(1 for w in worse if B[w.split()[0]]["A"].get("inLim"))}）')
if LIST: print('   ' + '\n   '.join(worse))
