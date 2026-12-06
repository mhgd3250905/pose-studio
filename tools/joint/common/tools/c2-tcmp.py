# 图像撕裂对比（降采样 108，每姿势 = 4 机位 tear 之和）：python3 tools/c2-tcmp.py <tear-a.json> <tear-b.json> ...
import json,sys
P={p['id']:p for p in json.load(open('qa/sweep-poses.json'))}
F=[(f.split('/')[-1].replace('.json',''),json.load(open(f))) for f in sys.argv[1:]]
fl=lambda p: max(p['L'][0], p.get('R',[0,0])[0])
def add(p): return p['L'][1]<0 or ('R' in p and p['R'][1]<0)
G=[('H1',lambda p:p['set']=='H1'),('H2',lambda p:p['set']=='H2'),('H3',lambda p:p['set']=='H3'),('屈≥120',lambda p:fl(p)>=120),('内收',add),('全部',lambda p:True)]
print('| 组 | '+' | '.join(n for n,_ in F)+' |'); print('|---|'+'---|'*len(F))
for g,sel in G:
  row=[]
  for n,d in F:
    v=[sum(x['tear'] for x in d[i]) for i in d if i in P and sel(P[i])]; row.append(f'{sum(v)/len(v):.1f} / {max(v)}' if v else '-')
  print(f'| {g} | '+' | '.join(row)+' |')
b=F[0][1]
for n,d in F[1:]:
  s=lambda dd,i: sum(x['tear'] for x in dd[i]); w=[i for i in d if i in b and s(d,i)>1.2*s(b,i)+5]; better=[i for i in d if i in b and s(b,i)>1.2*s(d,i)+5]
  print(n,'比',F[0][0],'差(>1.2x+5)',len(w),'好',len(better),'；差的:',', '.join(f'{i} {s(b,i)}→{s(d,i)}' for i in sorted(w,key=lambda i:s(b,i)-s(d,i))[:8]))
