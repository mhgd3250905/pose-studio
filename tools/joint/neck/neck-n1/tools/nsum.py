# python3 tools/nsum.py out/scan-X.json [out/scan-Y.json] → 每姿势 Nk 指标（并列对比）
import json, sys
F = sys.argv[1:]; S = [json.load(open(f)) for f in F]
def row(r):
    g = r['Nk']; c = g['cls']; ss = c.get('shirt×skin', [0, 0]); bf = max(v['bf'] for v in g['ras'].values())
    return dict(L=g['L'], n=g['n'], F=g['F'], Fl=g['Fl'], Cr=g['Cr'], sec=g['secMin'], s=g['sec'], ss=ss[0], ssL=ss[1], bf=bf)
keys = [k for k in S[0] if k != 'REST']
agg = [dict() for _ in S]
for k in keys:
    rs = [row(s[k]) for s in S if k in s]
    line = f"{k:34s} " + ' | '.join(f"L{r['L']:4d} n{r['n']:4d} F{r['F']:3d} Fl{r['Fl']:4d} Cr{r['Cr']:4d} sec{r['sec']:.3f} ss{r['ss']:3d} bf{r['bf']:3d}" for r in rs)
    print(line)
    for a, r in zip(agg, rs):
        for kk in ('L', 'n', 'F', 'Fl', 'Cr', 'ss', 'bf'): a.setdefault(kk, []).append(r[kk])
        a.setdefault('sec', []).append(r['sec'])
for f, a in zip(F, agg):
    print(f, ' '.join(f"{k} mean {sum(v)/len(v):.1f} max {max(v)}" if k != 'sec' else f"sec mean {sum(v)/len(v):.3f} min {min(v):.3f}" for k, v in a.items()))
