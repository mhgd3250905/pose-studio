# python3 tools/cmpnk.py base.json cand.json [poses.json] → Nk 区域对比：变差（new > base×1.2+5 或 sec 降 >0.02），分 限位内/全部、按来源集合
import json, sys
B = json.load(open(sys.argv[1])); C = json.load(open(sys.argv[2])); P = {p['id']: p for p in json.load(open(sys.argv[3]))} if len(sys.argv) > 3 else {}
KS = ['n', 'L', 'F', 'F90', 'Fl', 'Cr']; worse = []; agg = {k: [0, 0] for k in KS + ['secMin']}; n = 0; better = 0
for k in B:
    if k == 'REST' or k not in C: continue
    b, c = B[k]['Nk'], C[k]['Nk']; n += 1
    for kk in KS:
        agg[kk][0] += b[kk]; agg[kk][1] += c[kk]
        if c[kk] > b[kk] * 1.2 + 5: worse.append((k, kk, b[kk], c[kk]))
    agg['secMin'][0] += b['secMin']; agg['secMin'][1] += c['secMin']
    if b['secMin'] - c['secMin'] > 0.02: worse.append((k, 'sec', b['secMin'], c['secMin']))
src = lambda k: P.get(k, {}).get('src', '?'); inl = lambda k: (P.get(k, {}).get('A') or {}).get('inLim')
print(f'n={n}  ' + '  '.join(f'{kk} {a[0]/n:.3g}→{a[1]/n:.3g}' for kk, a in agg.items()))
print(f'变差 {len(worse)}（限位内 {sum(1 for w in worse if inl(w[0]))}）')
for w in worse: print('  ', src(w[0]), *w, 'inLim' if inl(w[0]) else '')
