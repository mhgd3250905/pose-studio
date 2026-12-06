#!/bin/bash
# usage: tools/ds.sh tag h108|abd → 续跑 dscan（BUD 100 s），完成返回 0
cd ${PS_JOINT:?}/waist-w2; t=$1; g=$2
RESUME=1 BUD=${BUD:-75} GEO=1 NODE_NO_WARNINGS=1 node tools/dscan.mjs build/$t.glb out/poses-$g-sub.json out/$g-$t.json 2>&1 | tail -1
python3 -c "import json,sys;a=len(json.load(open('out/poses-$g-sub.json')));b=len(json.load(open('out/$g-$t.json')));sys.exit(0 if b>=a else 1)"
