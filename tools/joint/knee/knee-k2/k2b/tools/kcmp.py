# usage: python3 tools/kcmp.py base.json cand.json [--all]  → 汇总表 + 变差项（new > base×1.2+5 于 L/n/F；截面比降 > 0.02）
import json, sys
B = json.load(open(sys.argv[1])); C = json.load(open(sys.argv[2]))
ks = [k for k in C if k != 'REST' and k in B]
def agg(sel, d):
    r = [d[k][S] for k in ks if sel(d[k]['A']) for S in 'LR']
    if not r: return None
    f = lambda x: (sum(v[x] for v in r) / len(r), max(v[x] for v in r))
    return len(r), f('L'), f('n'), f('F'), (sum(v['secMin'] for v in r) / len(r), min(v['secMin'] for v in r))
def fmt(a): return f"{a[0]} | {a[1][0]:.1f} / {a[1][1]} | {a[2][0]:.1f} / {a[2][1]} | {a[3][0]:.1f} / {a[3][1]} | {a[4][0]:.3f} / {a[4][1]:.3f}"
G = [('全部', lambda A: True)] + [(f'屈{f}', (lambda f: lambda A: A['knee'] == f)(f)) for f in sorted({d['A']['knee'] for d in C.values() if 'knee' in d.get('A',{})})] + [(f'旋{r}', (lambda r: lambda A: A['rot'] == r)(r)) for r in sorted({d['A']['rot'] for d in C.values() if 'rot' in d.get('A',{})})] + [(f'屈髋{h}', (lambda h: lambda A: A['hip'] == h)(h)) for h in [0, 90]]
print('| 组 | 姿势×侧 | 基线 L 均/最差 | n | F | 截面 均/最小 | → 候选 L | n | F | 截面 |')
for nm, s in G:
    a, b = agg(s, B), agg(s, C)
    if a and b: print(f'| {nm} | {fmt(a)} | → {fmt(b)[len(str(b[0]))+3:]} |')
bad = []
for k in ks:
    for S in 'LR':
        b, c = B[k][S], C[k][S]; why = []
        for x in ['L', 'n', 'F']:
            if c[x] > b[x] * 1.2 + 5: why.append(f'{x} {b[x]}→{c[x]}')
        if b['secMin'] - c['secMin'] > 0.02: why.append(f"sec {b['secMin']:.3f}→{c['secMin']:.3f}")
        if why: bad.append(f'{k} {S}: ' + ', '.join(why))
print(f'变差项 {len(bad)}'); print('\n'.join(bad if '--all' in sys.argv else bad[:15]))
