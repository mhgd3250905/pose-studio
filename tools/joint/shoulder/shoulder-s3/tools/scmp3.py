# S 组 420 对比：python3 tools/scmp2.py base new [file-prefix=sns]   判据 new > base×1.2+5（L n F Fl Cr 腋Fl）或 截面降 >0.02
import os
import json, sys
from collections import Counter
A=sys.argv[1:]; pre=os.environ.get('PRE','sns')
import os
P = {p['id']: p for p in json.load(open(os.environ.get('PF','out/poses-sns.json')))}
TP = json.load(open('out/angles.json'))['out']
def load(t): return json.load(open(f'out/{pre}-{t}.json'))
def axil(g): return sum(v for k, v in g['zFl'].items() if '腋窝' in k)
def line(t, R):
    rows=[R[p][k] for p in R if (p.startswith('S-') or p.startswith('G-')) for k in ('ShL','ShR')]; n=len(rows)
    f=lambda key:(sum(g[key] for g in rows)/n, max(g[key] for g in rows)); sec=[g['secMin'] for g in rows]; ax=[axil(g) for g in rows]
    L,nn,F,Fl,Cr=f('L'),f('n'),f('F'),f('Fl'),f('Cr')
    return f"{t:8s} n={n} L {L[0]:5.2f}/{L[1]:3d}  n {nn[0]:6.2f}/{nn[1]:3d}  F {F[0]:4.2f}/{F[1]:3d}  Fl {Fl[0]:5.2f}/{Fl[1]:4d}  Cr {Cr[0]:5.2f}/{Cr[1]:3d}  sec {sum(sec)/n:.4f}/{min(sec):.3f}  腋碎褶 {sum(1 for a in ax if a>0)}/{n} 均{sum(ax)/n:.2f} 最差{max(ax)}"
B=load(A[0]); print(line(A[0],B))
for t in A[1:]:
    R=load(t); print(line(t,R)); worse=[]; better=0
    for pid in R:
        if not (pid.startswith('S-') or pid.startswith('G-')): continue
        for k in ('ShL','ShR'):
            a,b=B[pid][k],R[pid][k]
            for key in ('L','n','F','Fl','Cr'):
                if b[key]>a[key]*1.2+5: worse.append((pid,k,key,a[key],b[key]))
                if a[key]>b[key]*1.2+5: better+=1
            if axil(b)>axil(a)*1.2+5: worse.append((pid,k,'ax',axil(a),axil(b)))
            if b['secMin']<a['secMin']-0.02: worse.append((pid,k,'sec',a['secMin'],b['secMin']))
    print(f"   变差项 vs {A[0]}: {len(worse)} {dict(Counter(w[2] for w in worse))}  变好项(同判据反向) {better}")
    for w in worse: print('    ',w, P[w[0]].get('A',{}), 'θφψ', TP.get(w[0],{}).get('left' if w[1]=='ShL' else 'right'))
