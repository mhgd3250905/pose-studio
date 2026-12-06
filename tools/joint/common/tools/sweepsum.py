# 几何扫描汇总：python3 sweepsum.py geo-v5.json geo-r1.json geo-cand.json
import json,sys
P={p['id']:p for p in json.load(open('qa/sweep-poses.json'))}
F=[(f,json.load(open(f))) for f in sys.argv[1:]]
def stat(d,ids,keys,thr):
    vals=[sum(d[i].get(k,0) for k in keys) for i in ids if i in d]
    bad=sum(1 for v in vals if v>thr); return len(vals),bad,sum(vals)/max(1,len(vals)),max(vals) if vals else 0
for setn,keys in [('H1',['hip']),('H2',['hip']),('H3',['hip']),('S1',['shL','shR']),('S2',['shL','shR'])]:
    ids=[i for i in P if P[i]['set']==setn]
    for kind,kk,thr in [('isect',keys,20),('fold',[k+'F' for k in keys],20)]:
        row=[f'{setn} {kind:5s}']
        for f,d in F:
            n,b,m,mx=stat(d,ids,kk,thr); row.append(f'{f.split("/")[-1][4:-5]}: n{n} >{thr}:{b} mean{m:.0f} max{mx}')
        print(' | '.join(row))
