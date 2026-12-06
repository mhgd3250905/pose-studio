import json,sys
n=sys.argv[1]
for yaw,fn in (('0',f'out/cont-{n}.json'),('25',f'out/cont25-{n}.json')):
  d=json.load(open(fn))[f'stand-{n}']
  for s in 'LR':
    v=d[s]; f=lambda r: '-' if not v.get(r) else f"{abs(v[r]['Emax']):.1f}"
    print(f"{n:10s} y{yaw:2s} {s} capTop {f('capTop'):>5s} capOut {f('capOut'):>5s} pit {f('armpit'):>5s} side {f('sideTorso'):>5s} waist {f('waistband'):>5s} ob {v['elbowLines']['outerBend']} gapTop {v['gapTop']}")
