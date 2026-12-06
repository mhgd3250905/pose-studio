# python3 tools/acmp.py base.json cand.json [regs] [-v]：auditscan 结果对照（n L F F90 Fl Cr secMin seam BF）；变差 = new > base×1.2+5 或 sec 降 >0.02 或 seam 增 >1 mm
import json,sys
B=json.load(open(sys.argv[1])); C=json.load(open(sys.argv[2])); V='-v' in sys.argv; REGS=[a for a in sys.argv[3:] if not a.startswith('-')]
K=['n','L','F','F90','Fl','Cr']; bad=[]; agg={}; cnt=0; same=0
def bfsum(r): return sum(v.get('bf',0) if isinstance(v,dict) else 0 for v in (r.get('ras') or {}).values())
def cav(r): return round(-min([v.get('Ecav',0) for v in (r.get('ras') or {}).values()] or [0]),1)
def cvx(r): return round(max([v.get('Ecvx',0) for v in (r.get('ras') or {}).values()] or [0]),1)
FN={'BF':bfsum,'cav':cav,'cvx':cvx}
for p,b in B.items():
  if p=='REST' or p.startswith('__') or p not in C: continue
  c=C[p]; cnt+=1; eq=True
  regs=REGS or [k for k in b if isinstance(b[k],dict) and 'n' in b[k]]
  for rg in regs:
    if rg not in b: continue
    x,y=b[rg],c[rg]
    for k in K+['BF','cav','cvx']:
      a=FN[k](x) if k in FN else x[k]; d=FN[k](y) if k in FN else y[k]; s=agg.setdefault(f'{rg}.{k}',[0,0]); s[0]+=a; s[1]+=d
      if a!=d: eq=False
      if d>a*1.2+5: bad.append(f'{p} {rg}.{k} {a}->{d}')
    a,d=x.get('secMin',1),y.get('secMin',1); s=agg.setdefault(f'{rg}.sec',[0,0]); s[0]+=a; s[1]+=d
    if a!=d: eq=False
    if a-d>0.02: bad.append(f'{p} {rg}.sec {a:.3f}->{d:.3f}')
  sa,sb=b.get('seam',{}).get('mm',0) if isinstance(b.get('seam'),dict) else b.get('seam',0), c.get('seam',{}).get('mm',0) if isinstance(c.get('seam'),dict) else c.get('seam',0)
  if isinstance(sa,(int,float)) and isinstance(sb,(int,float)) and sb>sa+1: bad.append(f'{p} seam {sa}->{sb}')
  same+=eq
  if V: print(p, {rg:[b[rg][k] for k in K] for rg in regs if rg in b}, '→', {rg:[c[rg][k] for k in K] for rg in regs if rg in c})
print(sys.argv[2],'姿势',cnt,'逐值同',same,'变差',len(bad)); print('  均值',{k:(round(a/max(cnt,1),2),round(d/max(cnt,1),2)) for k,(a,d) in agg.items()})
for x in bad: print('  ✗',x)
