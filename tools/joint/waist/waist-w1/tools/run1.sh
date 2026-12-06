#!/bin/bash
# usage: tools/run1.sh <name> '<params>'  建模 + 站姿 + 腰侧指标，落盘 progress.txt
cd ${PS_JOINT:?}/waist-w1; B=${BASE:-../merge-sk2h/site/model/coach-v6j.glb}; N=$1; PJ=$2
[ -f build/$N.glb ] || NODE_NO_WARNINGS=1 node tools/w-build.mjs $B "$PJ" build/$N.glb build/$N-rep.json > /tmp/w1-$N.txt || { echo "$(date -u +%TZ) $N build 失败" >> progress.txt; exit 1; }
python3 -c "import json;d=json.load(open('build/$N-rep.json'));print('$N',{k:d.get(k) for k in ['moved','maxDisp_mm','inward','pantsClamped','cg','vol','quantErr_mm']})"
WA=1 WAMODE=sepa NODE_NO_WARNINGS=1 node tools/pose.mjs build/$N.glb out/pose-stand.json out/stand-$N >/dev/null; r=$(tools/wsum.sh stand-$N); echo "$r"; echo "$(date -u +%TZ) $N $PJ ${r:15}" >> progress.txt
