# 穿插 / 缝 / 开哥姿势 对比：python3 tools/xcmp.py base new
import json,sys,os
b,n=sys.argv[1:3]; L=lambda f: json.load(open(f))
X0,X1=L(f'out/xs3-{b}.json'),L(f'out/xs3-{n}.json'); bad=[]; s=[0,0,0,0]
for p in X1:
  if p not in X0: continue
  for i,k in enumerate(['sp','ss']):
    s[2*i]+=X0[p][k]; s[2*i+1]+=X1[p][k]
    if X1[p][k]-X0[p][k]>6: bad.append(f'xs3 {p} {k} {X0[p][k]}→{X1[p][k]}')
print(f'xs3 sns111：衬衫×裤 总 {s[0]}→{s[1]}，衬衫×皮肤 总 {s[2]}→{s[3]}，单姿势 >+6：{len(bad)}'); print('\n'.join(bad))
S0,S1=L(f'out/seam-{b}.json'),L(f'out/seam-{n}.json')
w0=max(v['waist'][0] for v in S0.values()); w1=max(v['waist'][0] for v in S1.values()); a1=max(v['all'][0] for v in S1.values()); a0=max(v['all'][0] for v in S0.values())
print(f'缝 waist max {w0}→{w1} mm；all max {a0}→{a1} mm')
if os.path.exists(f'out/kx-{b}.json'):
  K0={r['id']:r for r in L(f'out/kx-{b}.json')}; K1={r['id']:r for r in L(f'out/kx-{n}.json')}
  for i in K1: print('kx',i,{k:(K0[i].get(k),K1[i].get(k)) for k in ['isect','local','fold','xs']}, {s:(K0[i][s]['D'],K1[i][s]['D'],K0[i][s]['S15'],K1[i][s]['S15']) for s in ['left','right'] if s in K1[i]})
  Y0,Y1=L(f'out/xs3k-{b}.json'),L(f'out/xs3k-{n}.json'); print('xs3k',{p:(Y0.get(p),Y1[p]) for p in Y1})
