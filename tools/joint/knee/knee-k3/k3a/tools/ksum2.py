# 汇总：屈 >165 姿势（h0）L/F 合计、最差、变差项数（对 base）
import json,sys
b=json.load(open(sys.argv[1]))
for f in sys.argv[2:]:
  r=json.load(open(f)); Ls=Fs=0; Lw=0; wk=None; worse=0; rng={}
  for k,v in r.items():
    if k=='REST' or 'h0-' not in k: continue
    kn=float(k.split('-k')[1].split('-r')[0]);
    for S in 'LR':
      x,y=b[k][S],v[S]
      if y['L']>x['L']*1.2+5 or y['n']>x['n']*1.2+5 or y['F']>x['F']*1.2+5 or y['secMin']<x['secMin']-0.02: worse+=1
      if kn>165:
        Ls+=y['L']; Fs+=y['F']
        if y['L']>Lw: Lw=y['L']; wk=(k,S)
        g=rng.setdefault(kn,[0,0]); g[0]+=y['L']; g[1]+=y['F']
  print(f.split('/')[-1].ljust(14),'>165 ΣL',Ls,'ΣF',Fs,'最差L',Lw,wk,'变差',worse,' 每档ΣL/ΣF',{k:v for k,v in sorted(rng.items())})
