import json,statistics as st,sys
for f in sys.argv[1:]:
  D=json.load(open(f))
  v=[D[k]['wrist'+S+'L'] for k in D if k!='REST' for S in 'LR']; F=[D[k]['wrist'+S+'F'] for k in D if k!='REST' for S in 'LR']
  tw=[min(D[k]['tw'+S][i]/D['REST']['tw'+S][i] for i in range(9,11)) for k in D if k!='REST' for S in 'LR']
  ws=[D[k]['ws'+S]/D['REST']['ws'+S] for k in D if k!='REST' for S in 'LR']
  print(f.split('/')[-1], 'wristL %.1f/%d  F %.2f/%d  wristSeg %.3f/%.3f ws %.3f/%.3f'%(st.mean(v),max(v),st.mean(F),max(F),st.mean(tw),min(tw),st.mean(ws),min(ws)))
