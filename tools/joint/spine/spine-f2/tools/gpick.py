# 结点增益选择：每结点在 {0,.5,.75,1} 中选；约束：各计数 ≤ base×1.1+3、secMin 降 ≤ 0.015（比验收判据 ×1.2+5 / 0.02 留余量）；目标 min(L总 + 0.2·n总)，平手取大 g
import json,sys
B=json.load(open('out/nd-base.json')); G={g:json.load(open(f'out/nd-g{g}.json')) for g in ['0.5','0.75','1']}
P={p['id']:p for p in json.load(open('out/poses-nodes.json'))}
K=['n','L','F','F90','Fl','Cr']
def ok(b,r):
  for reg in ['Lu','Th']:
    for k in K:
      if r[reg][k] > b[reg][k]*1.1+3: return False
    if b[reg]['secMin']-r[reg]['secMin']>0.015: return False
  return True
cost=lambda r: r['Lu']['L']+r['Th']['L']+0.2*(r['Lu']['n']+r['Th']['n'])
out={'1':{},'2':{}}
for pid,b in B.items():
  if pid=='REST': continue
  k,kind,x,yz=P[pid]['node']; key=f"{x:g},{yz:g},0" if kind=='xy' else f"{x:g},0,{yz:g}"
  best=('0',cost(b))
  for g,R in G.items():
    r=R[pid]
    if ok(b,r) and cost(r)<=best[1]+1e-9: best=(g,cost(r))
  out[str(k)][key]=float(best[0])
  print(pid.ljust(20),'base L',b['Lu']['L']+b['Th']['L'],'F',b['Lu']['F']+b['Th']['F'],' | ',' '.join(f"g{g}: L{R[pid]['Lu']['L']+R[pid]['Th']['L']} F{R[pid]['Lu']['F']+R[pid]['Th']['F']}{'' if ok(b,R[pid]) else '✗'}" for g,R in G.items()),' →',best[0])
json.dump(out,open('out/gains.json','w'),indent=1)
