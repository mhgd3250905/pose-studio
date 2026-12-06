#!/bin/bash
# tools/summ.sh <tag> → qa/summary-<tag>.txt
cd ${PS_JOINT:?}/shoulder-s4; t=$1
{ for s in S420 scap ga ca; do echo "### $s（全量，肩区 ShL/ShR，判据 new>base×1.2+5 或 secMin 降>0.02）"; python3 tools/cmp.py out/$s-base.json out/$s-$t.json; done
  echo "### 衬衫×皮肤 真穿插对（两侧上臂枢轴 0.22 m 内，非零权重 30 姿势 + REST；站姿单列）"; python3 - $t <<'P'
import json,sys; t=sys.argv[1]
for f in ['xs','xsst']:
  a=json.load(open(f'out/{f}-base.json')); b=json.load(open(f'out/{f}-{t}.json')); d=[(k,a[k],b[k]) for k in a if a[k]!=b.get(k)]
  print(f, '姿势', len(a), '和 base', sum(v['left']+v['right'] for v in a.values()), '→', sum(v['left']+v['right'] for v in b.values()), '变化', len(d), d[:10])
P
  echo "### vdiff（全部 8 图元逐顶点，base→$t）"; cat out/vd-$t.log; } > qa/summary-$t.txt
cat qa/summary-$t.txt
