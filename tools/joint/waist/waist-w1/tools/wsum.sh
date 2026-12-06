#!/bin/bash
# usage: tools/wsum.sh tag...  → 腰侧 |E|/K（正面、转±25°）+ 官方 sideTorso（contour.mjs 正面）
cd ${PS_JOINT:?}/waist-w1; B=../merge-sk2h/site/model/coach-v6j.glb
for t in "$@"; do for y in 0 25 -25; do RY1=${RY1:-1.19} node tools/wcont.mjs $B $y $t > out/wc-$t-y$y.json; done
node tools/contour.mjs $B 0 $t > out/cont-$t.json
python3 - $t <<'P'
import json,sys; t=sys.argv[1]; o=[]
for y in ['0','25','-25']:
  d=json.load(open(f'out/wc-{t}-y{y}.json'))[t]; o.append(f"y{y}: E {abs(d['L']['Emax']):.1f}/{abs(d['R']['Emax']):.1f} K {abs(d['L']['Kmax']):.1f}/{abs(d['R']['Kmax']):.1f} @{d['L']['atE'][1]:.3f}/{d['R']['atE'][1]:.3f}")
c=json.load(open(f'out/cont-{t}.json'))[t]; st=lambda s,k: f"{abs(c[s][k]['Emax']):.1f}" if c[s].get(k) else '-'
print(t.ljust(14),' | '.join(o),'| 官方 sideTorso',st('L','sideTorso')+'/'+st('R','sideTorso'),'waistband',st('L','waistband')+'/'+st('R','waistband'))
P
done
