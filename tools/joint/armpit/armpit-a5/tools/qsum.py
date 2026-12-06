import json,sys,os
for t in sys.argv[1:]:
  c=json.load(open(f'out/cont-{t}.json'))[f'stand-{t}']; c25=json.load(open(f'out/cont25-{t}.json'))[f'stand-{t}']
  pit=lambda d,s: abs(d[s]['armpit']['Emax']) if d[s].get('armpit') else None
  def hook(f):
    if not os.path.exists(f): return None
    S={(a[0],a[1]) for a in json.load(open(f))['seeds']}; seen=set(); best=[]
    for q in S:
      if q in seen: continue
      st=[q]; seen.add(q); comp=[]
      while st:
        a=st.pop(); comp.append(a)
        for dx in (-2,-1,0,1,2):
          for dy in (-2,-1,0,1,2):
            b=(a[0]+dx,a[1]+dy)
            if b in S and b not in seen: seen.add(b); st.append(b)
      if len(comp)>len(best): best=comp
    if not best: return 0
    top=min(y for _,y in best); xs=[x for x,y in best if y<top+10]; return max(xs)-min(xs)+1
  hk=[hook(f'qa/t-{t}-{v}.json') for v in ('0','25','m0','m25')]
  seeds=[json.load(open(f'qa/t-{t}-{v}.json'))['nSeeds'] if os.path.exists(f'qa/t-{t}-{v}.json') else None for v in ('0','25','m0','m25')]
  print(f"{t:16s} pit0 L {pit(c,'L'):.2f} R {pit(c,'R'):.2f} pit25R {pit(c25,'R'):.2f} gapR {c['R']['gapTop']} seeds L0/L25/R0/R25 {seeds} 钩宽 {hk}")
