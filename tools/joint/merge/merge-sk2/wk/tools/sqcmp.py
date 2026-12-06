# python3 tools/sqcmp.py base.json cand.json → 每姿势 Xcalf/Xmid/secMin 对比 + 变差（Xcalf/Xmid > base×1.2+5；secMin 降 > 0.02）
import json, sys
B = json.load(open(sys.argv[1])); C = json.load(open(sys.argv[2])); bad = []; tb = {'Xc':[0,0],'Xm':[0,0]}
for k in C:
    if k == 'REST' or k not in B: continue
    row = []
    for S in 'LR':
        b, c = B[k][S], C[k][S]
        row.append(f"{S} Xc {b['Xcalf']}→{c['Xcalf']} Xm {b['Xmid']}→{c['Xmid']} sec {b['secMin']:.3f}→{c['secMin']:.3f} [{' '.join(f'{x:.2f}' for x in c['sec'])}]")
        tb['Xc'][0]+=b['Xcalf']; tb['Xc'][1]+=c['Xcalf']; tb['Xm'][0]+=b['Xmid']; tb['Xm'][1]+=c['Xmid']
        for x in ['Xcalf','Xmid']:
            if c[x] > b[x]*1.2+5: bad.append(f'{k} {S} {x} {b[x]}→{c[x]}')
        for i,(x,y) in enumerate(zip(b['sec'],c['sec'])):
            if x-y > 0.02: bad.append(f'{k} {S} sec[{i}] {x:.3f}→{y:.3f}')
    if '-q' not in sys.argv: print(k, ' | '.join(row))
print('合计 Xcalf', tb['Xc'], 'Xmid', tb['Xm']); print('变差项', len(bad)); print('\n'.join(bad[:20]))
