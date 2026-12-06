import json,sys
B=json.load(open(sys.argv[1])); K=['n','L','F','F90','Fl','Cr']
for f in sys.argv[2:]:
  d=json.load(open(f))
  for pid,r in d.items():
    if pid=='REST' or pid not in B: continue
    for reg in ['Lu','Th']:
      b=B[pid][reg]; x=r[reg]; bad=[k for k in K if x[k]>b[k]*1.2+5]+(['sec'] if b['secMin']-x['secMin']>0.02 else [])
      if reg=='Th' and not any(b[k] or x[k] for k in K): continue
      print(f.split('/')[-1][:-5].ljust(10),pid.ljust(18),reg,'base',[b[k] for k in K],round(b['secMin'],3),'→',[x[k] for k in K],round(x['secMin'],3),'✗'+','.join(bad) if bad else 'OK')
