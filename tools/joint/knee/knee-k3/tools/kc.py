# 对比两个 ekscan 输出：每姿势 L/F/sec 两侧；变差判据 new > base*1.2+5（L、n、F）或 secMin 降 > 0.02
import json,sys
a=json.load(open(sys.argv[1])); b=json.load(open(sys.argv[2])); flt=sys.argv[3] if len(sys.argv)>3 else ''; quiet=len(sys.argv)>4
worse=[]; rows=[]
for k in a:
  if k=='REST' or k not in b or flt not in k: continue
  r=[]
  for S in 'LR':
    x,y=a[k][S],b[k][S]
    for m in ('L','n','F'):
      if y[m]>x[m]*1.2+5: worse.append((k,S,m,x[m],y[m]))
    if y['secMin']<x['secMin']-0.02: worse.append((k,S,'sec',x['secMin'],y['secMin']))
    r.append(f"{S} L{x['L']:4d}>{y['L']:4d} F{x['F']:4d}>{y['F']:4d} s{x['secMin']:.3f}>{y['secMin']:.3f}")
  rows.append(k.ljust(20)+'  '.join(r))
if not quiet: print('\n'.join(rows))
print('变差项',len(worse)); [print('  ',w) for w in worse[:60]]
