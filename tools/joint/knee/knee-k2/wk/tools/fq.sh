#!/bin/bash
# tools/fq.sh name '<R extra json fields>' '<nodeR json>'  → quick 135/150 scan vs k1b (L F secMin per pose/side)
export NODE_NO_WARNINGS=1; k=$1
echo "{\"flex\":${FLEX:-[40,60,90,120,135,150]},\"rot\":[-30,0,30],\"nodeR\":$3,\"R\":{\"dqs\":\"outer\",\"H\":0.02,\"sqSm\":10,\"oc2\":0.03,\"radSq\":[0.25,0.30],\"secK\":1,\"smax\":2.0,\"secIt\":2,\"bhFade\":1,\"secTri\":1$2}}" > ../build/exp/$k.json
node tools/k2-build.mjs ../build/base-e1a.glb ../build/exp/$k.json ../build/exp/$k.glb > /dev/null
rm -f ../build/exp/kq-$k.json; node tools/ekscan.mjs knee ../build/exp/$k.glb ../out/poses-k150.json ../build/exp/kq-$k.json >/dev/null
python3 - ../build/exp/kq-$k.json <<'PY'
import json,sys
B=json.load(open('../out/knee-k1b.json'));C=json.load(open(sys.argv[1]))
row=[]
for k in C:
  if k=='REST':continue
  for S in 'LR': row.append(f"{k[5:]}{S} F{B[k][S]['F']}>{C[k][S]['F']} L{C[k][S]['L']} s{C[k][S]['secMin']:.3f}")
print('  '.join(row)); print('sumF', sum(C[k][S]['F'] for k in C if k!='REST' for S in 'LR'), 'k1b', sum(B[k][S]['F'] for k in C if k!='REST' for S in 'LR'))
PY
