# python3 tools/atcmp.py base.json cand.json：踝/膝剖面逐姿势对照（梯度、带宽、环面积、区域相交、衣物交叉）
import json,sys
B=json.load(open(sys.argv[1])); C=json.load(open(sys.argv[2]))
print('| 剖面 | 姿势.侧 | 档 | 总扭转° | 过渡带 cm | 最大梯度 °/cm | 最小环面积 | 区域 n/L/Cr | 衣物交叉 |'); print('|---|---|---|---|---|---|---|---|---|')
bad=[]
for k,b in B.items():
  if k.startswith('__') or k not in C: continue
  c=C[k]; rg=lambda r:' '.join(f"{x['n']}/{x['L']}/{x['Cr']}" for x in r['reg']); xp=lambda r:' '.join(f"{x['pose']}" for x in r['xp']) or '—'
  print(f"| {b['prof']} | {k} | {b['grade']} | {b['T']}→{c['T']} | {b['band']}→{c['band']} | {b['gmax']}→{c['gmax']} | {b['arMin']}→{c['arMin']} | {rg(b)}→{rg(c)} | {xp(b)}→{xp(c)} |")
  for x,y in zip(b['reg'],c['reg']):
    for m in ['n','L','Cr']:
      if y[m]>x[m]*1.2+5: bad.append(f'{k} reg {m} {x[m]}->{y[m]}')
  for x,y in zip(b['xp'],c['xp']):
    if y['pose']>x['pose']*1.2+5: bad.append(f"{k} xp {x['p']} {x['pose']}->{y['pose']}")
  if b['arMin']-c['arMin']>0.02: bad.append(f"{k} ar {b['arMin']}->{c['arMin']}")
print('\n变差', len(bad)); [print('  ✗',x) for x in bad]
