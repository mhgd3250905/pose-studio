# C2 降采样对比：python3 tools/c2-cmp.py <ds-v5> <ds-h19> <ds-x> ...（第一个 = V5 基线，第二个 = r3h19）
import json,sys
P={p['id']:p for p in json.load(open('qa/sweep-poses.json'))}
F=[(f.split('/')[-1][3:-5],json.load(open(f))) for f in sys.argv[1:]]
fl=lambda p: max(p['L'][0], p.get('R',[0,0])[0]); ab=lambda p: max(p['L'][1], p.get('R',[0,0])[1])
def add(p): return p['L'][1]<0 or ('R' in p and p['R'][1]<0)
G=[('H1',lambda p:p['set']=='H1'),('H2',lambda p:p['set']=='H2'),('H3',lambda p:p['set']=='H3'),('>45 无内收',lambda p:(fl(p)>45 or ab(p)>45) and not add(p)),('屈≥120',lambda p:fl(p)>=120),('屈150 外展≤30(H2)',lambda p:p['set']=='H2' and fl(p)==150 and 0<=p['L'][1]<=30),('内收',add),('全部',lambda p:True)]
print('| 组 | 指标 | '+' | '.join(n for n,_ in F)+' |'); print('|---|---|'+'---|'*len(F))
for g,sel in G:
  for k,lab in [('hipL','局部'),('hipF','翻折')]:
    row=[]
    for n,d in F:
      v=[d[i][k] for i in d if i in P and sel(P[i])]; row.append(f'{sum(v)/len(v):.1f} / {max(v)}' if v else '-')
    print(f'| {g} | {lab} | '+' | '.join(row)+' |')
v5=F[0][1]; h=F[1][1]
bad=lambda d,b,i: any(d[i][k]>1.2*b[i][k]+5 for k in ('hipL','hipF'))
for n,d in F[1:]:
  w=[i for i in d if i in v5 and bad(d,v5,i)]; wh=[i for i in d if i in h and bad(d,h,i)] if n!=F[1][0] else []
  worst=sorted(d,key=lambda i:-(d[i]['hipL']+d[i]['hipF']-v5[i]['hipL']-v5[i]['hipF']))[:5]
  print(f'{n}: 比 V5 差(>1.2x+5) {len(w)}/108；比 r3h19 差 {len(wh)}；最差5(局部/翻折 vs V5): '+'; '.join(f"{i} {d[i]['hipL']}/{d[i]['hipF']} (V5 {v5[i]['hipL']}/{v5[i]['hipF']})" for i in worst))
