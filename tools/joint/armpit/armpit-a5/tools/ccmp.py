# 变化姿势 base vs 候选（snsscan 肩区，判据同 scmp2：new > base×1.2+5（L n F Fl Cr 腋碎褶）或 截面降 >0.02）
import json,sys
B=json.load(open(f'out/chg-{sys.argv[1]}.json')); R=json.load(open(f'out/chg-{sys.argv[2]}.json'))
def ax(g): return sum(v for k,v in g['zFl'].items() if '腋窝' in k)
W=[]; tot={k:[0,0] for k in ('L','n','F','Fl','Cr','ax')}; secd=[]
for pid in R:
  if pid=='REST': continue
  for s in ('ShL','ShR'):
    a,b=B[pid][s],R[pid][s]
    for k in ('L','n','F','Fl','Cr'):
      tot[k][0]+=a[k]; tot[k][1]+=b[k]
      if b[k]>a[k]*1.2+5: W.append((pid,s,k,a[k],b[k]))
    tot['ax'][0]+=ax(a); tot['ax'][1]+=ax(b)
    if ax(b)>ax(a)*1.2+5: W.append((pid,s,'腋碎褶',ax(a),ax(b)))
    d=b['secMin']-a['secMin']; secd.append(d)
    if d< -0.02: W.append((pid,s,'sec',a['secMin'],b['secMin']))
print('姿势',len(R)-1,'合计 base→cand',{k:f"{v[0]}→{v[1]}" for k,v in tot.items()},'截面差 min',f"{min(secd):.4f}")
print('变差',len(W)); [print(' ',w) for w in W]
groups={}
for pid in R:
  if pid=='REST': continue
  g=pid.split(':')[0]; groups.setdefault(g,0); groups[g]+=1
print(groups)
