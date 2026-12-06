# 降采样对比 r3a：python3 tools/dscmp2.py qa/sweep/ds-v5.json ds-r3c1.json ds-x.json ...（第一个当基线）
import json,sys
P={p['id']:p for p in json.load(open('qa/sweep-poses.json'))}
F=[(f.split('/')[-1][3:-5],json.load(open(f))) for f in sys.argv[1:]]
fl=lambda p: max(p['L'][0], p.get('R',[0,0])[0]); ab=lambda p: max(p['L'][1], p.get('R',[0,0])[1])
def add(p): return p['L'][1]<0 or ('R' in p and p['R'][1]<0)
groups=[('全部',lambda p:True),('H2',lambda p:p['set']=='H2'),('>45 无内收',lambda p:(fl(p)>45 or ab(p)>45) and not add(p)),('屈≥120',lambda p:fl(p)>=120),('屈≥120 H2 外展≥30',lambda p:fl(p)>=120 and p['set']=='H2' and p['L'][1]>=30),('屈≤90',lambda p:fl(p)<=90 and not add(p)),('内收',add)]
print('组 | 指标 | '+' | '.join(n for n,_ in F))
for g,sel in groups:
  for k,lab in [('hipL','local'),('hipF','fold')]:
    row=[]
    for n,d in F:
      ids=[i for i in d if i in P and sel(P[i])]; v=[d[i][k] for i in ids]
      row.append(f'{sum(v)/len(v):.0f}/max{max(v)}' if v else '-')
    print(f'{g} | {lab} | '+' | '.join(row))
b=F[0][1]
for n,d in F[1:]:
  w=[i for i in d if i in b and any(d[i][k]>1.2*b[i][k]+5 for k in ('hipL','hipF'))]
  print(n,'比基线差>20%(+5) 的姿势', len(w),'/',len(d))
