# 用法：python3 tools/sum.py out/a.json out/b.json ...  （脊柱组 Lu/Th 的 n/L/F/secMin + 衬衫×衬衫等）
import json,sys
F=[json.load(open(f)) for f in sys.argv[1:]]; names=[f.split('/')[-1][:-5] for f in sys.argv[1:]]
ids=[k for k in F[0] if k!='REST' and all(k in x for x in F)]
def g(r,reg,k): v=r.get(reg,{}); return v.get(k)
print('pose'.ljust(20),' | '.join(f'{n:>22s}' for n in names)); print(' '*20,' | '.join(f'{"LuL/F ThL/F sec":>22s}' for n in names))
agg={}
for i in ids:
  row=[]
  for n,x in zip(names,F):
    r=x[i]; s=f"{g(r,'Lu','L'):4d}/{g(r,'Lu','F'):3d} {g(r,'Th','L'):4d}/{g(r,'Th','F'):3d} {min(g(r,'Lu','secMin'),g(r,'Th','secMin')):.3f}"; row.append(f'{s:>22s}')
    a=agg.setdefault((n,r['set']),[0,0,0,0,0]); a[0]+=g(r,'Lu','L'); a[1]+=g(r,'Th','L'); a[2]+=g(r,'Lu','F')+g(r,'Th','F'); a[3]+=1; a[4]+=g(r,'Lu','n')+g(r,'Th','n')
  print(i.ljust(20),' | '.join(row))
for (n,s),a in sorted(agg.items(),key=lambda t:(t[0][1],t[0][0])): print(f'{s} {n:12s} LuL均 {a[0]/a[3]:.1f} ThL均 {a[1]/a[3]:.1f} F均 {a[2]/a[3]:.1f} n均 {a[4]/a[3]:.1f}')
