# usage: python3 tools/rcmp.py prefix base new [new2 ...]  → 按 Θ 档（@T4/7/10 或 sub 全集）统计 Lu/Th 变差（new > base×1.2+5 / 截面降 > 0.02）与均值
import json,sys,re
pre,b=sys.argv[1],sys.argv[2]; A=json.load(open(f'out/{pre}-{b}.json'))
for n in sys.argv[3:]:
  B=json.load(open(f'out/{pre}-{n}.json')); G={}
  for pid,r0 in A.items():
    if pid=='REST' or 'Lu' not in r0 or pid not in B: continue
    m=re.search(r'@T(\d+)',pid); g=m.group(1) if m else 'all'; e=G.setdefault(g,{'w':[], 's':{}, 'c':0}); e['c']+=1
    for reg in ['Lu','Th']:
      for k in ['n','L','F','F90','Fl','Cr']:
        vb,vn=r0[reg][k],B[pid][reg][k]; s=e['s'].setdefault(f'{reg}.{k}',[0,0]); s[0]+=vb; s[1]+=vn
        if vn>vb*1.2+5: e['w'].append(f'{pid} {reg}.{k} {vb}→{vn}')
      vb,vn=r0[reg]['secMin'],B[pid][reg]['secMin']
      if vb-vn>0.02: e['w'].append(f'{pid} {reg}.secMin {vb}→{vn}')
  for g,e in sorted(G.items()):
    print(f'{b}→{n} T{g} ({e["c"]}): 变差 {len(e["w"])} | '+' '.join(f'{k} {x/e["c"]:.1f}→{y/e["c"]:.1f}' for k,(x,y) in e['s'].items() if k.startswith('Lu')))
    for w in e['w'][:12]: print('   ',w)
