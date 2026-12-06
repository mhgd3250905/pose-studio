import json,sys
B=json.load(open(sys.argv[1]));C=json.load(open(sys.argv[2]))
print('| 姿势组 | Xcalf 基→候选 | Xmid | 截面最小(10站) 基→候选 | 截面降>0.02 站数 |')
grp={}
for k in C:
  if k=='REST':continue
  A=C[k]['A']; key=(f"屈膝{A['knee']}"+(" 扭转" if A['rot'] else ""))
  g=grp.setdefault(key,[0,0,0,0,9,9,0,0])
  for S in 'LR':
    b,c=B[k][S],C[k][S]; g[0]+=b['Xcalf'];g[1]+=c['Xcalf'];g[2]+=b['Xmid'];g[3]+=c['Xmid'];g[4]=min(g[4],b['secMin']);g[5]=min(g[5],c['secMin']); g[6]+=sum(1 for x,y in zip(b['sec'],c['sec']) if x-y>0.02); g[7]+=len(c['sec'])
for k,g in grp.items(): print(f"| {k} | {g[0]}→{g[1]} | {g[2]}→{g[3]} | {g[4]:.3f}→{g[5]:.3f} | {g[6]}/{g[7]} |")
