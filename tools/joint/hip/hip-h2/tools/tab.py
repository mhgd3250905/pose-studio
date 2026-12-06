# 候选汇总表：python3 tools/tab.py base.json cand1.json ... —— 目标项 + 变差项数（判据同 cmpa：new > base×1.2+5，截面站降 > 0.02，BF 各视角）+ 合计
import json,sys
b=json.load(open(sys.argv[1])); K=['n','L','F','F90','Fl','Cr']
def worse(c):
  w=[]
  for pid in b:
    if pid=='REST' or pid not in c: continue
    for r in ['HpL','HpR','Lu']:
      gb,gc=b[pid][r],c[pid][r]
      w+=[(pid,r,k,gb[k],gc[k]) for k in K if gc[k]>gb[k]*1.2+5]
      w+=[(pid,r,'BF'+v,gb['ras'][v]['bf'],gc['ras'][v]['bf']) for v in gb['ras'] if gc['ras'][v]['bf']>gb['ras'][v]['bf']*1.2+5]
      w+=[(pid,r,f'sec{i}',x,y) for i,(x,y) in enumerate(zip(gb['sec'],gc['sec'])) if x-y>0.02]
  return w
tg=[('H3-L135_-30-R135_60','HpL','L'),('H3-L135_-30-R135_60','HpL','secMin'),('H3-L135_-30-R135_60','HpL','Cr'),('H2-f120-a0','Lu','Cr'),('H2-f120-a0','HpL','secMin')]
print('| 候选 | '+' | '.join(f'{p} {r} {k}' for p,r,k in tg)+' | 变差项 | 合计 L（HpL/HpR/Lu） | 合计 Cr | 合计 Fl | 腰缝最大 mm |')
print('|'+'---|'*(len(tg)+6))
row=lambda name,c: print(f'| {name} | '+' | '.join(str(c[p][r][k]) for p,r,k in tg)+f" | {len(worse(c)) if c is not b else '—'} | "+'/'.join(str(sum(c[p][r]['L'] for p in b if p!='REST')) for r in ['HpL','HpR','Lu'])+' | '+str(sum(c[p][r]['Cr'] for p in b if p!='REST' for r in ['HpL','HpR','Lu']))+' | '+str(sum(c[p][r]['Fl'] for p in b if p!='REST' for r in ['HpL','HpR','Lu']))+' | '+str(max(c[p]['seam']['mm'] for p in b if p!='REST'))+' |')
row('底版 1ec689a1',b)
for f in sys.argv[2:]: row(f.split('/')[-1].replace('.json',''),json.load(open(f)))
