import os
# 对比 s4c-deploy pagecheck 与底版（merge-a5f2/qa/pagecheck.txt 31 姿势 + shoulder-s4/qa/pagecheck-site-base.txt 其余）
import re,sys
V=(os.environ['PS_JOINT']+'')
def parse(f):
    R={}
    for L in open(f):
        m=re.match(r'^(\S+) corrS w page .*?cpu−page max (\S+) (.*)$',L)
        if m:
            pid=m.group(1); pr=re.findall(r'prim(\d) raw (\S+) \| minusREST max (\S+) mean (\S+) mm',m.group(3))
            R.setdefault(pid,{})['prim']={p:(float(a),float(b)) for p,_,a,b in pr}; R[pid]['ws']=float(m.group(2)); continue
        m=re.match(r'^(\S+) XG组 \[非零数, cpu−page\] (\{.*\})',L)
        if m:
            import json; R.setdefault(m.group(1),{})['xg']=json.loads(m.group(2))
    return R
N=parse(V+'/ol-s4c-deploy/qa/pagecheck.txt'); B=parse(V+'/merge-a5f2/qa/pagecheck.txt'); B2=parse(V+'/shoulder-s4/qa/pagecheck-site-base.txt')
for k,v in B2.items(): B.setdefault(k,v)
bad=0; maxw=0
for pid,n in N.items():
    b=B.get(pid); xs={k:v for k,v in n.get('xg',{}).items()}; w=max([float(v[1]) for v in xs.values()]+[n['ws']]); maxw=max(maxw,w)
    sf=xs.get('corrSF',[None])[0]
    d=[]; 
    for p,(mx,mn) in n['prim'].items():
        bm=b['prim'].get(p,(None,))[0] if b else None
        d.append(f'p{p} {mx:.3f}' + ('' if bm is None else ('' if abs(bm-mx)<1e-9 else f'(底{bm:.3f})')))
        if bm is not None and abs(bm-mx)>1e-9: bad+=1
        if bm is None and p in '124' and mx>0: bad+=1
    print(f'{pid:22s} corrSF非零 {sf} wmax {w:.1e} | '+' '.join(d))
print('poses',len(N),'与底版不同的图元值',bad,'XG/corrS 权重 cpu−page 最大',f'{maxw:.1e}')
