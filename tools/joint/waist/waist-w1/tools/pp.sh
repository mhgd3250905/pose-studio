#!/bin/bash
# usage: tools/pp.sh yaw tag... → 轮廓剖面并排（|x| mm、E）
cd ${PS_JOINT:?}/waist-w1; y=$1; shift; PROF=1 RY0=${RY0:-0.99} RY1=${RY1:-1.19} node tools/wcont.mjs ../merge-sk2h/site/model/coach-v6j.glb $y "$@" > /tmp/pp.json; python3 - <<'P'
import json; d=json.load(open('/tmp/pp.json')); T=list(d)
for s in 'LR':
  print(s,' | '.join(T)); P=[d[t][s]['prof'] for t in T]; n=min(len(p) for p in P)
  for i in range(0,n,2): print(' '.join(f"{P[k][i][1]:.3f} x{abs(P[k][i][0])*1000:6.1f} E{P[k][i][3]:6.1f} |" for k in range(len(T))))
P
