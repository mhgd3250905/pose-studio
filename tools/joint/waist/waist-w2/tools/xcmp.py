# usage: python3 tools/xcmp.py base new...  → 衬衫×裤子(sp) / 衬衫×皮肤(ss) 相交对，按组（STAND / sns / h: / a:）Σ 与 增加的姿势
import json,sys
b=sys.argv[1]; A=json.load(open(f'out/x-{b}.json'))
grp=lambda k: 'STAND' if k=='STAND' else 'h108' if k.startswith('h:') else 'abd' if k.startswith('a:') else 'sns'
for n in sys.argv[2:]:
  B=json.load(open(f'out/x-{n}.json')); G={}
  for k,r in A.items():
    if k not in B: continue
    g=G.setdefault(grp(k),{'c':0,'sp':[0,0],'ss':[0,0],'up':[],'dn':0})
    g['c']+=1
    for m in ['sp','ss']:
      g[m][0]+=r[m]; g[m][1]+=B[k][m]
      if B[k][m]>r[m]: g['up'].append(f'{k} {m} {r[m]}→{B[k][m]}')
      if B[k][m]<r[m]: g['dn']+=1
  for gg,e in G.items(): print(f"{b}→{n} {gg}({e['c']}): 衬衫×裤子 Σ {e['sp'][0]}→{e['sp'][1]}  衬衫×皮肤 Σ {e['ss'][0]}→{e['ss'][1]}  增 {len(e['up'])} 姿势·项 / 减 {e['dn']}", ('| 最大增: '+', '.join(sorted(e['up'],key=lambda s:-int(s.split('→')[1])+int(s.split(' ')[-1].split('→')[0]))[:6])) if e['up'] else '')
