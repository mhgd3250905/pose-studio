# 网格表：python3 tools/gtab.py tagA [tagB] [key=L]  → 每 (θ, φ) 一格：ψ −60/0/60 的 key 值（取左右最大）
import json,sys
args=[a for a in sys.argv[1:] if '=' not in a]; kw=dict(a.split('=') for a in sys.argv[1:] if '=' in a); key=kw.get('key','L'); pf=kw.get('pf','poses-grid')
R=[json.load(open(f'out/g-{t}-{pf}.json')) for t in args]
TH=sorted({v['A']['th'] for k,v in R[0].items() if k!='REST'}); PH=sorted({v['A']['ph'] for k,v in R[0].items() if k!='REST'}); PS=sorted({v['A']['ps'] for k,v in R[0].items() if k!='REST'})
def val(g): return g['secMin'] if key=='sec' else g[key]
print(f'key={key}  每格 = ψ {PS}，' + ' | '.join(args))
print('θ\\φ  '+''.join(f'{p:>{12*len(R)}}' for p in PH))
for th in TH:
  line=f'{th:4} '
  for ph in PH:
    cell=[]
    for r in R:
      vals=[]
      for ps in PS:
        g=r[f'G-t{th}-p{ph}-s{ps}']; v=max(val(g['ShL']),val(g['ShR'])) if key!='sec' else min(val(g['ShL']),val(g['ShR'])); vals.append(f'{v:.2f}' if key=='sec' else str(v))
      cell.append('/'.join(vals))
    line+=''.join(f'{c:>12}' for c in cell)
  print(line)
