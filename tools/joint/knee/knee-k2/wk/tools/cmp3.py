import json,sys
B=json.load(open(sys.argv[1]));C=json.load(open(sys.argv[2]))
row=[]
for k in C:
  if k=='REST' or k not in B:continue
  for S in 'LR': row.append(f"{k[5:]}{S} L{B[k][S]['L']}>{C[k][S]['L']} n{B[k][S]['n']}>{C[k][S]['n']} F{B[k][S]['F']}>{C[k][S]['F']} s{B[k][S]['secMin']:.2f}>{C[k][S]['secMin']:.2f}")
print('\n'.join(row))
