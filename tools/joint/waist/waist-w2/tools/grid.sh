#!/bin/bash
# usage: tools/grid.sh name 'json'  → 静止修形变体（W1 builder）+ 站姿 → 输出侧腰/下摆尖点
cd ${PS_JOINT:?}/waist-w2; n=$1; p=$2; B=../merge-s2/site/model/coach-v6j.glb
[ -f build/rest-$n.glb ] || NODE_NO_WARNINGS=1 node tools/w-build.mjs $B "$p" build/rest-$n.glb build/rest-$n-rep.json >/dev/null 2>&1 || { echo fail $n; exit 1; }
[ -f out/stand-rest-$n.bin ] || WA=1 WAMODE=sepa NODE_NO_WARNINGS=1 node tools/pose.mjs build/rest-$n.glb out/pose-stand.json out/stand-rest-$n >/dev/null
r=$(for a in "1.035 1.19" "0.995 1.035"; do set -- $a; for y in 0 25 -25; do RY0=$1 RY1=$2 node tools/wcont.mjs $B $y stand-rest-$n | python3 -c "import json,sys;d=list(json.load(sys.stdin).values())[0];print(f\"{abs(d['L']['Emax']):.1f}/{abs(d['R']['Emax']):.1f}\",end=' ')"; done; echo -n '| '; done)
echo "$n $r $(python3 -c "import json;d=json.load(open('build/rest-$n-rep.json'));print(d['maxDisp_mm'],d['xfix'])") $p" | tee -a out/grid.txt
