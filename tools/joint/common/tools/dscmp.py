# 降采样扫描对比：python3 tools/dscmp.py qa/sweep/ds-v5.json qa/sweep/ds-b1.json ...
import json,sys
P={p['id']:p for p in json.load(open('qa/sweep-poses.json'))}
F=[(f.split('/')[-1][3:-5],json.load(open(f))) for f in sys.argv[1:]]
def big(p): return max(p['L'][0], p.get('R',[0,0])[0])>45 or max(p['L'][1], p.get('R',[0,0])[1])>45
def add(p): return p['L'][1]<0 or ('R' in p and p['R'][1]<0)
groups=[('H1',lambda p:p['set']=='H1'),('H2',lambda p:p['set']=='H2'),('H3',lambda p:p['set']=='H3'),('>45 无内收',lambda p:big(p) and not add(p)),('内收',add)]
print('组 | 指标 | '+' | '.join(n for n,_ in F))
for g,sel in groups:
  for k,lab in [('hip','isect'),('hipL','local'),('hipF','fold')]:
    row=[]
    for n,d in F:
      ids=[i for i in d if i in P and sel(P[i])]; v=[d[i][k] for i in ids]
      row.append(f'{sum(v)/len(v):.0f} (>20:{sum(x>20 for x in v)}/{len(v)})' if v else '-')
    print(f'{g} | {lab} | '+' | '.join(row))
