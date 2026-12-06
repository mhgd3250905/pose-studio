# python3 tools/ptab.py name...：探针集对比表（isect/local/fold/xs + 各侧 D）
import json,sys
X={n:{r['id']:r for r in json.load(open('/tmp/pr-%s.json'%n))} for n in sys.argv[1:]}
for i in X[sys.argv[1]]:
  print(i)
  for n in sys.argv[1:]:
    r=X[n][i]; print('  %-4s is %3d lo %3d fo %3d xs %4d  '%(n,r['isect'],r['local'],r['fold'],r['xs'])+' '.join('%s D %.1f S10 %.3f'%(s[0],r[s]['D'],r[s]['S10'] or 0) for s in ('left','right') if s in r))
