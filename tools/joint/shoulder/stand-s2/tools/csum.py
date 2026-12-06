import json,sys
d=json.load(open(sys.argv[1]))
regs=['capTop','capOut','armpit','sideTorso','waistband','elbowOut','elbowIn']
for side in ['L','R']:
  print('== side',side)
  print('%-12s'%'tag'+''.join('%-26s'%r for r in regs)+' gapTop elbowLines')
  for t,v in d.items():
    s=v[side]; row='%-12s'%t
    for r in regs:
      m=s.get(r); row+='%-26s'%('-' if not m else 'K%6.1f E%6.1f cv%5.1f cc%6.1f'%(m['Kmax'],m['Emax'],m['Ecvx'],m['Ecav']))[:25]+' ' if False else ('%-26s'%('-' if not m else 'K%.1f E%.1f(+%.1f/%.1f)'%(m['Kmax'],m['Emax'],m['Ecvx'],m['Ecav'])))
    el=s['elbowLines']; row+=' %s ob%s ib%s bone%s/%s'%(s['gapTop'],el['outerBend'],el['innerBend'],el['boneUp'],el['boneLo'])
    print(row)
