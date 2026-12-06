# 开哥姿势：肩区/腋区 指标。python3 tools/ksum.py base w7 ...
import json, sys
def ax(d, key): return sum(v for k, v in d.items() if '腋窝' in k)
def axL(cls): return sum(v[1] for k, v in cls.items() if '腋窝' in k)
for t in sys.argv[1:]:
    R = json.load(open(f'out/k-{t}.json'))
    for pid in R:
        if pid == 'REST': continue
        for s in ('ShL', 'ShR'):
            g = R[pid][s]
            print(f"{t:8s} {pid[2:]:24s} {s}  肩区 L {g['L']:4d} n {g['n']:4d} Fl {g['Fl']:4d} Cr {g['Cr']:4d} 截面 {g['secMin']:.3f} {g['sec']} | 腋区 局部相交 {axL(g['cls']):4d} Fl {ax(g['zFl'],0):4d} Cr {ax(g['zCr'],0):4d}")
