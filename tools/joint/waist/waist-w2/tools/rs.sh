#!/bin/bash
# usage: tools/rs.sh tag poses outprefix  → 续跑 snsscan（TMAX 100 s 一段），完成返回 0，否则 1
cd ${PS_JOINT:?}/waist-w2; t=$1; P=$2; o=${3:-ramp}
TMAX=100 NODE_NO_WARNINGS=1 node tools/snsscan.mjs build/$t.glb out/$P out/$o-$t.json 2>>out/scan-err.txt | tail -1
python3 -c "import json,sys;a=len(json.load(open('out/$P')));b=len(json.load(open('out/$o-$t.json')));print(b,'/',a);sys.exit(0 if b>=a else 1)"
