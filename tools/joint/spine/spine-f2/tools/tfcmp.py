import json,sys
m=json.load(open('out/sns-m.json')); h=json.load(open('out/sns-f1h.json')); B=json.load(open('out/sp-base.json')); V=json.load(open('../audit-a1/out/scan-v5.json'))
for t in sys.argv[1:]:
  d=json.load(open(f'out/tf-{t}.json')); bad=[]
  for p,r in d.items():
    if p=='REST': continue
    for reg in ['Lu','Th']:
      for k in ['n','L','F','F90','Fl','Cr']:
        if r[reg][k]>m[p][reg][k]*1.2+5: bad.append(f'{p} {reg}.{k} {m[p][reg][k]}->{r[reg][k]}')
      if m[p][reg]['secMin']-r[reg]['secMin']>0.02: bad.append(f'{p} {reg}.sec {m[p][reg]["secMin"]:.3f}->{r[reg]["secMin"]:.3f}')
  s=json.load(open(f'out/sptf-{t}.json'))
  st=[p for p in s if p.startswith('ST')]; print(t,'变差',len(bad),bad[:8]); print('  ST审计 Th.L', {p[3:]:s[p]['Th']['L'] for p in st}, '均', sum(s[p]['Th']['L'] for p in st)/len(st), ' SF Th.L均', sum(s[p]['Th']['L'] for p in s if p.startswith('SF'))/10)
