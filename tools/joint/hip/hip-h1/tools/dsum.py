# python3 tools/dsum.py base.json cand.json [...]：凹陷 D（mm）与截面 S10/S15 汇总（按 a × ψ），并列变差项
import json, sys, collections
F = sys.argv[1:]; D = [ {r['id']: r for r in json.load(open(f))} for f in F]
P = {p['id']: p for p in json.load(open('out/poses-abd.json'))}
def rows(d):
    for pid, r in d.items():
        for s in ('left', 'right'):
            if s in r: yield pid, s, r[s]
print('文件', [f.split('/')[-1] for f in F])
for k, d in enumerate(D):
    v = [x['D'] for pid, s, x in rows(d) if pid.startswith(('A', 'B'))]; s10 = [x['S10'] for pid, s, x in rows(d) if pid.startswith(('A', 'B'))]
    print(F[k].split('/')[-1], 'A+B 侧次', len(v), 'D 均 %.1f 最差 %.1f  >20mm %d  S10 均 %.3f 最小 %.3f' % (sum(v)/len(v), max(v), sum(x > 20 for x in v), sum(s10)/len(s10), min(s10)))
g = collections.defaultdict(lambda: [[] for _ in D])
for k, d in enumerate(D):
    for pid, s, x in rows(d):
        if pid in P and 'L' in P[pid]: f, a, ps = P[pid]['L']; g[(P[pid]['set'], a, ps)][k].append(x['D'])
print('组(set,a,ψ)  D 均/最大 各文件')
for key in sorted(g): print(key, '  '.join('%5.1f/%5.1f' % (sum(v)/len(v), max(v)) for v in g[key]))
for pid in ('kaige-airchair', 'kaige-tear'):
    print(pid, ' | '.join(json.dumps({s: (d[pid][s]['D'], d[pid][s]['S10'], d[pid][s]['S15']) for s in ('left', 'right')}) for d in D))
if len(D) >= 2:
    b, c = D[0], D[-1]; bad = []
    for pid in c:
        for s in ('left', 'right'):
            if s not in c[pid]: continue
            x, y = b[pid][s], c[pid][s]
            if y['D'] > x['D'] * 1.2 + 5: bad.append((pid, s, 'D', x['D'], y['D']))
            for kk in ('S10', 'S15', 'S20'):
                if y[kk] is not None and x[kk] is not None and y[kk] < x[kk] - 0.02: bad.append((pid, s, kk, x[kk], y[kk]))
    print('变差项（末文件 vs 首文件）', len(bad)); [print(' ', b_) for b_ in bad[:40]]
