# 比较两次 snsscan（S/肩区）：变差判据 new > base×1.2+5（n/L/F/F90/Fl/Cr）或 secMin 降 > 0.02；打印目标姿势与变差项、Cr/sec 均值
import json,sys
b=json.load(open(sys.argv[1])); n=json.load(open(sys.argv[2])); focus=sys.argv[3] if len(sys.argv)>3 else 'S-x0-y-135-z0'
worse=[]; agg={}
for pid,r0 in b.items():
  if pid=='REST' or pid not in n: continue
  r1=n[pid]
  for reg in ['ShL','ShR','Nk','Lu','Th']:
    if reg not in r0 or not isinstance(r0[reg],dict): continue
    for k in ['n','L','F','F90','Fl','Cr']:
      vb,vn=r0[reg][k],r1[reg][k]; a=agg.setdefault(k,[0,0]); a[0]+=vb; a[1]+=vn
      if vn>vb*1.2+5: worse.append(f'{pid} {reg}.{k} {vb}→{vn}')
    vb,vn=r0[reg]['secMin'],r1[reg]['secMin']; a=agg.setdefault('secMin',[0,0]); a[0]+=vb; a[1]+=vn
    if vb-vn>0.02: worse.append(f'{pid} {reg}.secMin {vb}→{vn}')
if focus in n:
  for reg in ['ShL','ShR']:
    r0=b[focus][reg]; r1=n[focus][reg]; print(f"{focus} {reg}: sec {r0['sec']}→{r1['sec']} min {r0['secMin']}→{r1['secMin']}  Cr {r0['Cr']}→{r1['Cr']} Fl {r0['Fl']}→{r1['Fl']} L {r0['L']}→{r1['L']} n {r0['n']}→{r1['n']} F {r0['F']}→{r1['F']}")
print('合计', {k:(round(x,2),round(y,2)) for k,(x,y) in agg.items()}); print('变差', len(worse)); print('\n'.join(worse[:40]))
