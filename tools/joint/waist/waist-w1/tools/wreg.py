# usage: python3 tools/wreg.py tag...  （读 out/stand-<tag>.bin，调用 wcont）
import json,subprocess,sys,os
B='../merge-sk2h/site/model/coach-v6j.glb'; tags=sys.argv[1:]; os.chdir((os.environ['PS_JOINT']+'/waist-w1'))
for (a,b,nm) in [(1.035,1.19,'侧腰'),(0.995,1.035,'下摆')]:
  for y in ['0','25','-25']:
    out=subprocess.run(['node','tools/wcont.mjs',B,y]+['stand-'+t for t in tags],env={**os.environ,'RY0':str(a),'RY1':str(b)},capture_output=True,text=True).stdout
    d=json.loads(out); print(f"{nm} y{y:>3}: "+'  '.join(f"{t}:{abs(d['stand-'+t]['L']['Emax']):.1f}/{abs(d['stand-'+t]['R']['Emax']):.1f}" for t in tags))
for t in tags:
  c=json.load(open(f'out/cont-stand-{t}.json'))['stand-'+t]; print('官方 sideTorso',t,{s:(abs(c[s]['sideTorso']['Emax']),c[s]['sideTorso']['atE'][1]) for s in 'LR'})
