import os
# 姿势集：髋 108（hip-h1）、audit H 组（38）、双屈髋扫描 D（f 0..150 步 10 × a -30..60）、不对称深屈 A（fL,fR ∈ 60..150 × aL,aR ∈ {-30,0,30,60}）
import json, math
V=(os.environ['PS_JOINT']+'')
def qarc(d0, d):  # 从 d0 到 d 的最短弧（只摆动，无扭转）
    c=[d0[1]*d[2]-d0[2]*d[1], d0[2]*d[0]-d0[0]*d[2], d0[0]*d[1]-d0[1]*d[0]]; w=1+sum(a*b for a,b in zip(d0,d)); n=math.sqrt(sum(x*x for x in c)+w*w); return [round(c[0]/n,6),round(c[1]/n,6),round(c[2]/n,6),round(w/n,6)]
D0={'left':[0.00103,-1,0.00296],'right':[-0.00103,-1,0.00296]}; SG={'left':1,'right':-1}
def leg(s,f,a):
    f,a=math.radians(f),math.radians(a); d=[SG[s]*math.sin(a), -math.cos(a)*math.cos(f), math.cos(a)*math.sin(f)]; d0=D0[s]; n=math.sqrt(sum(x*x for x in d0)); return qarc([x/n for x in d0], d)
h108=json.load(open(f'{V}/hip-h1/out/poses-hip108.json')); json.dump(h108,open('out/poses-h108.json','w'))
H=[p for p in json.load(open(f'{V}/audit-a1/out/poses-audit.json')) if p['set']=='H']; json.dump(H,open('out/poses-auditH.json','w'))
D=[{'id':f'D-f{f}-a{a}','q':{'leftThigh':leg('left',f,a),'rightThigh':leg('right',f,a)}} for f in range(0,151,10) for a in (-30,-15,0,15,30,60)]
json.dump(D,open('out/poses-D.json','w'))
A=[]; FS=(60,90,105,120,135,150); AS=(-30,0,30,60)
for fl in FS:
  for fr in FS:
    for al in AS:
      for ar in AS:
        if (fl,al)>=(fr,ar): continue  # 左右镜像另一半由对称覆盖：只取 L<R 的一半，另加镜像
        A.append({'id':f'A-L{fl}_{al}-R{fr}_{ar}','q':{'leftThigh':leg('left',fl,al),'rightThigh':leg('right',fr,ar)}})
        A.append({'id':f'A-L{fr}_{ar}-R{fl}_{al}','q':{'leftThigh':leg('left',fr,ar),'rightThigh':leg('right',fl,al)}})
json.dump(A,open('out/poses-A.json','w'))
print(len(h108),len(H),len(D),len(A))
