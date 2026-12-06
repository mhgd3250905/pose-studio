# python3 tools/grid.py metric file1 file2 ... ：按 屈 × 旋 打 L+R 的表（metric = L | n | F | sec）
import json, sys
m = sys.argv[1]; fs = sys.argv[2:]; D = [json.load(open(f)) for f in fs]
ids = [k for k in D[0] if k != 'REST']
E = sorted({D[0][k]['A']['elb'] for k in ids}); P = sorted({D[0][k]['A']['pron'] for k in ids})
def v(d, k):
    if k not in d: return '-'
    if m == 'sec': return f"{d[k]['L']['secMin']:.2f}/{d[k]['R']['secMin']:.2f}"
    return f"{d[k]['L'][m]}/{d[k]['R'][m]}"
print('e\\p', *P, sep='\t')
for e in E:
    if e < 45: continue
    for j, d in enumerate(D):
        row = []
        for p in P:
            k = [x for x in ids if D[0][x]['A']['elb'] == e and D[0][x]['A']['pron'] == p]
            row.append(v(d, k[0]) if k else '')
        print(f"{e}{'abcdefg'[j]}", *row, sep='\t')
