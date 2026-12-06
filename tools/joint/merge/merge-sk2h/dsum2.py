import json,sys
B={r['id']:r for r in json.load(open(sys.argv[1]))}; C={r['id']:r for r in json.load(open(sys.argv[2]))}; R={r['id']:r for r in json.load(open(sys.argv[3]))} if len(sys.argv)>3 else None
for nm,X in (('base',B),('new',C))+((('h1a18',R),) if R else ()):
    Ds=[X[i][s]['D'] for i in X for s in ('left','right') if s in X[i]]
    print(f'{nm}: D 均 {sum(Ds)/len(Ds):.1f} 最大 {max(Ds):.1f} n侧 {len(Ds)}', 'airchair', [X['kaige-airchair'][s]['D'] for s in ('left','right')] if 'kaige-airchair' in X else '')
if R:
    diff=[(i,s,C[i][s]['D'],R[i][s]['D']) for i in C if i in R for s in ('left','right') if s in C[i] and abs(C[i][s]['D']-R[i][s]['D'])>0.05]
    gd=[(i,k,C[i][k],R[i][k]) for i in C if i in R for k in ('isect','local','fold','xs') if k in C[i] and C[i][k]!=R[i][k]]
    print('与 h1 a18(k1b底) D 不同的侧数', len(diff), diff[:6]); print('几何不同', len(gd), gd[:6])
