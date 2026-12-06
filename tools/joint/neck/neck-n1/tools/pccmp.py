# python3 tools/pccmp.py base.txt[,base2.txt] cand.txt → 每姿势 页面−CPU（minusREST）prim0/prim1/prim2 最大 mm 对比
import re, sys
def parse(fs):
    d = {}
    for f in fs.split(','):
        for l in open(f):
            m = re.match(r'(\S+) corrS w page .*?prim0 raw \S+ \| minusREST max (\S+) mean (\S+) mm \| prim4 raw \S+ \| minusREST max (\S+) .*?prim1 raw \S+ \| minusREST max (\S+) .*?prim2 raw \S+ \| minusREST max (\S+)', l)
            if m: d[m.group(1)] = m.groups()[1:]
    return d
a = parse(sys.argv[1]); b = parse(sys.argv[2]); bad = 0
for k in b:
    same = a.get(k) == b[k]; bad += (not same)
    print(f"{k:28s} base skin/skinMean/hand/shirt/pants {a.get(k)}  cand {b[k]}  {'同' if same else '不同'}")
print('不同', bad, '/', len(b))
