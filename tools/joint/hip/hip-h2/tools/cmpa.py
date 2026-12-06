# 对比 auditscan 输出：python3 tools/cmpa.py base.json cand.json [regions]  —— 变差判据：new > base×1.2+5（n/L/F/F90/Fl/Cr/BF 各视角）或 截面任一站降 > 0.02
import json,sys
b=json.load(open(sys.argv[1])); c=json.load(open(sys.argv[2])); REG=sys.argv[3].split(',') if len(sys.argv)>3 else None
K=['n','L','F','F90','Fl','Cr']; worse=[]; tot={}
print(f"{'pose':24s} reg  "+' '.join(f'{k:>11s}' for k in K)+'  secMin        seam')
for pid in b:
  if pid=='REST' or pid not in c: continue
  rb,rc=b[pid],c[pid]
  for r in (REG or [k for k in rb if isinstance(rb[k],dict) and 'n' in rb[k]]):
    if r not in rb: continue
    gb,gc=rb[r],rc[r]; cells=[]
    for k in K:
      tot.setdefault((r,k),[0,0]); tot[(r,k)][0]+=gb[k]; tot[(r,k)][1]+=gc[k]
      cells.append(f'{gb[k]:>5d}>{gc[k]:<5d}')
      if gc[k]>gb[k]*1.2+5: worse.append((pid,r,k,gb[k],gc[k]))
    for v in gb['ras']:
      if gc['ras'][v]['bf']>gb['ras'][v]['bf']*1.2+5: worse.append((pid,r,'BF'+v,gb['ras'][v]['bf'],gc['ras'][v]['bf']))
    for i,(x,y) in enumerate(zip(gb['sec'],gc['sec'])):
      if x-y>0.02: worse.append((pid,r,f'sec{i}',x,y))
    print(f"{pid:24s} {r:4s} "+' '.join(cells)+f"  {gb['secMin']:.3f}>{gc['secMin']:.3f}  {rb['seam']['mm']}>{rc['seam']['mm']}")
print('合计', ' '.join(f"{r}.{k} {v[0]}>{v[1]}" for (r,k),v in tot.items() if k in ('L','Cr','n')))
print('变差', len(worse)); [print('  ',w) for w in worse]
