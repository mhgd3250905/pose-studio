# 肩 S 姿势集回归：ShL/ShR/Nk/Lu/Th 各 n/L/F/F90/Fl/Cr 与 secMin，判据同 regress.py。usage: python3 tools/scmp.py base new
import json,sys
b,n=sys.argv[1:3]; A=json.load(open(f'out/S-{b}.json')); B=json.load(open(f'out/S-{n}.json')); worse=[]; agg={}; same=0; tot=0
for pid,r0 in A.items():
  r1=B.get(pid)
  if not r1: continue
  tot+=1; ident=True
  for reg in ['ShL','ShR','Nk','Lu','Th']:
    if reg not in r0: continue
    for k in ['n','L','F','F90','Fl','Cr','secMin']:
      vb,vn=r0[reg].get(k),r1[reg].get(k)
      if vb is None or vn is None: continue
      if vb!=vn: ident=False
      bad=(vb-vn>0.02) if k=='secMin' else (vn>vb*1.2+5)
      if bad: worse.append(f'{pid} {reg}.{k}: {vb}→{vn}')
      a=agg.setdefault(f'{reg}.{k}',[0,0,0]); a[0]+=vb; a[1]+=vn; a[2]+=1
  same+=ident
print(f'S 集 {b}→{n}: 姿势 {tot}，全项逐值相同 {same}')
for k,(x,y,c) in agg.items(): print(f'  {k:10s} 均 {x/c:.3f} → {y/c:.3f}')
print('变差项',len(worse)); print('\n'.join(worse[:40]))
