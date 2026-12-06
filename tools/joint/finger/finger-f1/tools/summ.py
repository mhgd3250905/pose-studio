# 汇总 fscan 结果：python3 tools/summ.py out/scan.json > out/summary.md
import json, sys
R = json.load(open(sys.argv[1]))
ref = {s: R['STAND'][s] for s in 'LR'} if 'STAND' in R else None
rest = {s: R['REST'][s] for s in 'LR'}
K = ['rig', 'self', 'selfF', 'L', 'Lw', 'F', 'Fl', 'FlF', 'Cr', 'ct', 'ctF', 'dep', 'depF']
print('| 姿势 | 侧 | ' + ' | '.join(K) + ' | sec | ctBy |'); print('|' + '---|' * (len(K) + 4))
for pid, r in R.items():
    for s in 'LR':
        g = r[s]; print(f"| {pid} | {s} | " + ' | '.join(str(g.get(k)) for k in K) + f" | {g.get('sec')} | {g.get('ctBy')} |")
print()
print('## 汇总')
for k in K:
    vals = [(R[p][s][k], p, s) for p in R for s in 'LR' if isinstance(R[p][s].get(k), (int, float))]
    vals.sort(reverse=True); print(f"- {k}: REST L/R {rest['L'][k]}/{rest['R'][k]}" + (f"，STAND {ref['L'][k]}/{ref['R'][k]}" if ref else '') + f"，最大 {vals[0][0]}（{vals[0][1]} {vals[0][2]}），前 5 {[(v, p + ' ' + s) for v, p, s in vals[:5]]}")
secs = [(min(R[p][s].get('sec') or [1]), p, s) for p in R for s in 'LR']; secs.sort(); print(f"- sec 最小 {secs[:3]}")
