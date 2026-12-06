# 关键统计：现网 / 候选 / V5（sp-*.json，ascan 口径 = audit-a1 同口径）
import json,sys
F={'现网':'out/sp-base.json','V5':'../audit-a1/out/scan-v5.json'}
for a in sys.argv[1:]: F[a]=f'out/sp-{a}.json'
D={k:json.load(open(v)) for k,v in F.items()}
def g(d,p,reg,k): return d[p][reg][k] if p in d and reg in d[p] else None
def _g(d,p,reg,k): return d[p][reg][k] if p in d and reg in d[p] else None
def sec(d,p,reg):
  if p not in d: return float('nan')
  r=d[p].get(reg,{}); return min(r['secMin'], d[p]['Th']['secMin'])
rows=[('腰前屈25° SL-x25-y0 Lu.L','SL-x25-y0-z0','Lu','L'),('腰前屈25°+扭30 SL-x25-y30 Lu.L','SL-x25-y30-z0','Lu','L'),('同 y-30 Lu.L','SL-x25-y-30-z0','Lu','L'),
 ('全躯干前屈 SF-max Lu.L','SF-max-0-0','Lu','L'),('SF-max Lu.F','SF-max-0-0','Lu','F'),('SF-max Lu.Cr','SF-max-0-0','Lu','Cr')]
print('项'.ljust(34),' '.join(f'{k:>8s}' for k in D))
for name,p,reg,k in rows: print(name.ljust(34),' '.join(f'{str(g(d,p,reg,k)):>8s}' for d in D.values()))
print('SF-max 截面 min(Lu,Th)'.ljust(34),' '.join(f'{sec(d,"SF-max-0-0","Lu"):8.3f}' for d in D.values()))
print('SF-max 截面 Lu'.ljust(34),' '.join(f'{d["SF-max-0-0"]["Lu"]["secMin"] if "SF-max-0-0" in d else float("nan"):8.3f}' for d in D.values()))
def mean(d,pre,reg,k): xs=[d[p][reg][k] for p in d if p.startswith(pre) and reg in d[p]]; return sum(xs)/len(xs) if xs else None
for pre,reg,k in [('ST','Th','L'),('ST','Th','n'),('ST','Th','F'),('SL','Lu','L'),('SL','Lu','F'),('SL','Lu','Cr'),('SF','Lu','L'),('SF','Th','L')]:
  print(f'{pre} 组 {reg}.{k} 均'.ljust(34),' '.join(f'{mean(d,pre,reg,k):8.1f}' for d in D.values()))
