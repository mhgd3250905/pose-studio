# 肩胛组合 84×2 对比（同 scmp2 判据）：python3 tools/scmpP.py base new...  → 变差总数 / 界面限位内（p≤25）数 + 明细
import json, sys
B=json.load(open(f'out/scap-{sys.argv[1]}.json')); P={p['id']:p for p in json.load(open('out/poses-scap.json'))}
for t in [x for x in sys.argv[2:] if x!="-q"]:
    R=json.load(open(f'out/scap-{t}.json')); W=[]
    for pid in R:
        if not pid.startswith('S-'): continue
        for k in ('ShL','ShR'):
            a,b=B[pid][k],R[pid][k]
            for key in ('L','n','F','Fl','Cr'):
                if b[key]>a[key]*1.2+5: W.append((pid,k,key,a[key],b[key]))
            ax=lambda g: sum(v for kk,v in g['zFl'].items() if '腋窝' in kk)
            if ax(b)>ax(a)*1.2+5: W.append((pid,k,'ax',ax(a),ax(b)))
            if b['secMin']<a['secMin']-0.02: W.append((pid,k,'sec',a['secMin'],b['secMin']))
    inl=[w for w in W if P[w[0]]['A']['p']<=25]
    print(f"{t}: 变差 {len(W)}  限内 {len(inl)}  限外 {len(W)-len(inl)}")
    if "-q" not in sys.argv:
        for w in W: print('   ', '限内' if w in inl else '超限', *w)
