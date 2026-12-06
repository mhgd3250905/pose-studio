# 结点目标选择（G1 腰，含松弛候选）：候选 = 无修正(g0) / V5 份额 g0.5,0.75,1 / 松弛 rg0,rg0.5,rg1
# 约束：各计数 ≤ base×1.1+3、secMin 降 ≤ 0.015；目标 min(L + 0.2·n)，平手取先列者。输出 out/pick2.json：{key: [g, relax]}
import json,os
B=json.load(open('out/nd-base.json')); P={p['id']:p for p in json.load(open('out/poses-nodes.json'))}
C=[('0',False,None),('0.5',False,'out/nd-g0.5.json'),('0.75',False,'out/nd-g0.75.json'),('1',False,'out/nd-g1.json'),('0',True,'out/rs-g0.json'),('0.5',True,'out/rs-g0.5.json'),('1',True,'out/rs-g1.json')]
D={f:json.load(open(f)) for _,_,f in C if f and os.path.exists(f)}
K=['n','L','F','F90','Fl','Cr']
def ok(b,r): return all(r[g][k]<=b[g][k]*1.1+3 for g in ['Lu','Th'] for k in K) and all(b[g]['secMin']-r[g]['secMin']<=0.015 for g in ['Lu','Th'])
cost=lambda r: r['Lu']['L']+r['Th']['L']+0.2*(r['Lu']['n']+r['Th']['n'])
out={}
for pid,b in B.items():
  if not pid.startswith('N1-'): continue
  k,kind,x,yz=P[pid]['node']; key=f"{x:g},{yz:g},0" if kind=='xy' else f"{x:g},0,{yz:g}"
  best=(('0',False),cost(b)); row=[]
  for g,rx,f in C[1:]:
    if f not in D or pid not in D[f]: continue
    r=D[f][pid]; o=ok(b,r); row.append(f"{'r' if rx else ''}g{g}:L{r['Lu']['L']+r['Th']['L']}{'' if o else '✗'}")
    if o and cost(r)<best[1]-1e-9: best=((g,rx),cost(r))
  out[key]=[float(best[0][0]),best[0][1]]; print(pid.ljust(18),'base L',b['Lu']['L'],' '.join(row),'→',best[0])
json.dump(out,open('out/pick2.json','w'),indent=1)
