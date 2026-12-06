#!/bin/bash
# 快速指标：tools/q.sh <tag> <glb>  → out/q-<tag>.json（站姿/噪点/近下垂 S 姿势/开哥 2 个）
cd ${PS_JOINT:?}/shoulder-s2; rm -f out/q-$1.json; NODE_NO_WARNINGS=1 node tools/snsscan.mjs $2 out/poses-q.json out/q-$1.json S > /dev/null
python3 - $1 <<'P'
import json,sys
t=sys.argv[1]; R=json.load(open(f'out/q-{t}.json'))
def ax(c): return sum(v[1] for k,v in c.items() if '腋窝' in k)
row=[]
for pid,v in R.items():
  if pid=='REST': continue
  for s in ('ShL','ShR'):
    g=v[s]; row.append(f"{pid[:18]}{s[-1]}:{g['L']}/{g['n']}/{g['Fl']}/{g['Cr']}/{g['secMin']:.2f}")
print(t,' '.join(row))
P
