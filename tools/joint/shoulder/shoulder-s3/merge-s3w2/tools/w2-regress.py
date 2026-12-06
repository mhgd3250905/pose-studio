# 回归对比：sns 腰/脊柱组（Lu/Th：n/L/F/F90/Fl/Cr、secMin）、髋 h108/abd（isect/local/fold/xs、D、S10/15/20）
# 变差判据：new > base×1.2+5（计数/凹陷）或截面降 > 0.02。usage: python3 tools/regress.py base new
import json,sys; b,n=sys.argv[1],sys.argv[2]; rows=[]; worse=[]
def cmp(tag,pid,k,vb,vn,sec=False):
  if vb is None or vn is None: return
  bad = (vb-vn>0.02) if sec else (vn>vb*1.2+5)
  if bad: worse.append(f'{tag} {pid} {k}: {vb}→{vn}')
  return bad
S0=json.load(open(f'out/sns-{b}.json')); S1=json.load(open(f'out/sns-{n}.json')); agg={}
for pid,r0 in S0.items():
  r1=S1.get(pid); 
  if not r1: continue
  for reg in ['Lu','Th']:
    if reg not in r0 or not isinstance(r0[reg],dict): continue
    for k in ['n','L','F','F90','Fl','Cr']:
      vb,vn=r0[reg].get(k),r1[reg].get(k); cmp('sns',pid,f'{reg}.{k}',vb,vn); a=agg.setdefault(f'sns {reg}.{k}',[0,0,0]); a[0]+=vb or 0; a[1]+=vn or 0; a[2]+=1
    if 'secMin' in r0[reg]: vb,vn=r0[reg]['secMin'],r1[reg]['secMin']; cmp('sns',pid,f'{reg}.secMin',vb,vn,True); a=agg.setdefault(f'sns {reg}.secMin',[0,0,0]); a[0]+=vb; a[1]+=vn; a[2]+=1
import os
for g in ['h108','abd']:
  if not (os.path.exists(f'out/{g}-{b}.json') and os.path.exists(f'out/{g}-{n}.json')): continue
  A={r['id']:r for r in json.load(open(f'out/{g}-{b}.json'))}; B={r['id']:r for r in json.load(open(f'out/{g}-{n}.json'))}
  for pid,r0 in A.items():
    r1=B.get(pid)
    if not r1: continue
    for k in ['isect','local','fold','xs']:
      cmp(g,pid,k,r0.get(k),r1.get(k)); a=agg.setdefault(f'{g} {k}',[0,0,0]); a[0]+=r0.get(k,0); a[1]+=r1.get(k,0); a[2]+=1
    for s in ['left','right']:
      if s in r0:
        cmp(g,pid,f'{s}.D',r0[s]['D'],r1[s]['D']); a=agg.setdefault(f'{g} {s}.D',[0,0,0]); a[0]+=r0[s]['D']; a[1]+=r1[s]['D']; a[2]+=1
        for q in ['S10','S15','S20']: cmp(g,pid,f'{s}.{q}',r0[s].get(q),r1[s].get(q),True)
cnt=lambda g: len(json.load(open(f'out/{g}-{n}.json'))) if os.path.exists(f'out/{g}-{n}.json') else '-'
print(f'回归 {b} → {n}：姿势 sns {len(S1)} / h108 {cnt("h108")} / abd {cnt("abd")}')
for k,(x,y,c) in agg.items(): print(f'  {k:18s} 均 {x/c:.3f} → {y/c:.3f}')
print('变差项',len(worse)); print('\n'.join(worse[:60]))
