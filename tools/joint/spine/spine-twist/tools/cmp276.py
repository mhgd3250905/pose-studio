# 全量 276（SL/ST/SF 各结点外）对底版变差：python3 tools/cmp276.py <tag>...
import json,sys
B=json.load(open('out/s276-base.json'))
for t in sys.argv[1:]:
  N=json.load(open(f'out/s276-{t}.json')); bad=[]; agg={}
  for p,r0 in B.items():
    r1=N.get(p)
    if not r1 or p=='REST': continue
    for reg in ['Lu','Th']:
      for k in ['n','L','F','F90','Fl','Cr']:
        a,b=r0[reg][k],r1[reg][k]; s=agg.setdefault(f'{reg}.{k}',[0,0]); s[0]+=a; s[1]+=b
        if b>a*1.2+5: bad.append(f'{p} {reg}.{k} {a}->{b}')
      if r0[reg]['secMin']-r1[reg]['secMin']>0.02: bad.append(f'{p} {reg}.sec {r0[reg]["secMin"]:.3f}->{r1[reg]["secMin"]:.3f}')
  n=len([p for p in N if p!='REST'])
  print(t,'姿势',n,'变差',len(bad)); print('  ', {k:(round(a/n,2),round(b/n,2)) for k,(a,b) in agg.items() if k in('Lu.L','Th.L','Th.F','Th.Cr','Lu.Cr')}); print('  '+'\n  '.join(bad))
