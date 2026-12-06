import json,sys
STA=[-0.1,0,0.1,0.2,0.3,0.4,0.5,0.6,0.7,0.8,0.9,0.95]
fs=sys.argv[1:]; D=[json.load(open(f)) for f in fs]
print('pose side | '+' | '.join(f.split('/')[-1][4:-5] for f in fs)+'   (wristL/wristF elbowL/elbowF twMin)')
for k in D[0]:
  if k=='REST': continue
  for S in 'LR':
    row=[]
    for d in D:
      r=d[k]; z=d['REST']; rat=[r['tw'+S][i]/z['tw'+S][i] for i in range(11)]
      row.append(f"{r['wrist'+S+'L']}/{r['wrist'+S+'F']} {r['elbow'+S+'L']}/{r['elbow'+S+'F']} {min(rat):.3f}")
    print(f'{k} {S} | '+' | '.join(row))
