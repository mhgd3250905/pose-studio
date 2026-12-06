import json,sys
for f in sys.argv[1:]:
  C=json.load(open(f)); out=[]
  for kn in (160,165,170):
    r=[C[k][S] for k in C if k!='REST' and C[k]['A']['knee']==kn for S in 'LR']
    out.append(f"{kn}: L {sum(x['L'] for x in r)/len(r):.0f}/{max(x['L'] for x in r)} F {sum(x['F'] for x in r)/len(r):.0f}/{max(x['F'] for x in r)} s {sum(x['secMin'] for x in r)/len(r):.2f}/{min(x['secMin'] for x in r):.2f}")
  print(f.split('/')[-1], ' | '.join(out))
