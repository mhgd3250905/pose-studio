# f2：tf 子集（sns-tf 69 姿势）对现网 sns-m 变差 + ST 审计角点 Th.L：python3 tools/tfcmp2.py <tag>...
import json,sys
m=json.load(open('out/sns-m.json'))
for t in sys.argv[1:]:
  try: d=json.load(open(f'out/tf-{t}.json'))
  except: d=json.load(open(f'out/sns-{t}.json'))
  bad=[]
  for p,r in d.items():
    if p=='REST' or p not in m: continue
    for reg in ['Lu','Th']:
      for k in ['n','L','F','F90','Fl','Cr']:
        if r[reg][k]>m[p][reg][k]*1.2+5: bad.append(f'{p} {reg}.{k} {m[p][reg][k]}->{r[reg][k]}')
      if m[p][reg]['secMin']-r[reg]['secMin']>0.02: bad.append(f'{p} {reg}.sec {m[p][reg]["secMin"]:.3f}->{r[reg]["secMin"]:.3f}')
  try:
    s=json.load(open(f'out/sptf-{t}.json')); st=[p for p in s if p.startswith('ST')]
    au={p[3:]:s[p]['Th']['L'] for p in st}; avg=sum(au.values())/len(st)
  except Exception as e: au,avg={},None
  print(t,'姿势',len(d),'变差',len(bad),bad[:8]); print('  ST审计 Th.L',au,'均',avg)
