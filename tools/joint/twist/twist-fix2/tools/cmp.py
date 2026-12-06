# python3 tools/cmp.py base.json cand.json [-v]：Lu/Th 区 n L F F90 Fl Cr 与 secMin；变差 = new > base×1.2+5 或 secMin 降 >0.02
import json,sys
B=json.load(open(sys.argv[1])); N=json.load(open(sys.argv[2])); V='-v' in sys.argv; K=['n','L','F','F90','Fl','Cr']
bad=[]; agg={}; cnt=0; same=0
for p,r0 in B.items():
  r1=N.get(p)
  if not r1 or p=='REST': continue
  cnt+=1; eq=True
  for reg in ['Lu','Th']:
    if reg not in r0: continue
    for k in K:
      a,b=r0[reg][k],r1[reg][k]; s=agg.setdefault(f'{reg}.{k}',[0,0]); s[0]+=a; s[1]+=b
      if a!=b: eq=False
      if b>a*1.2+5: bad.append(f'{p} {reg}.{k} {a}->{b}')
    a,b=r0[reg]['secMin'],r1[reg]['secMin']; s=agg.setdefault(f'{reg}.sec',[0,0]); s[0]+=a; s[1]+=b
    if a!=b: eq=False
    if a-b>0.02: bad.append(f'{p} {reg}.sec {a:.3f}->{b:.3f}')
  same+=eq
  if V: print(p.ljust(20),' '.join(f"{reg}:{[r0[reg][k] for k in K]}{r0[reg]['secMin']:.3f}→{[r1[reg][k] for k in K]}{r1[reg]['secMin']:.3f}" for reg in ['Lu','Th'] if reg in r0))
print(sys.argv[2],'姿势',cnt,'逐值同',same,'变差',len(bad)); print('  均值', {k:(round(a/cnt,2),round(b/cnt,2)) for k,(a,b) in agg.items()})
for x in bad: print('  ✗',x)
