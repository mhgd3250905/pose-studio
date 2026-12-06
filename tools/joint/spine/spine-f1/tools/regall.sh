#!/bin/bash
# 回归全套（单进程顺序，可续跑：已有输出跳过）：bash tools/regall.sh <tag> <glb>
cd ${PS_JOINT:?}/spine-f1; T=$1; G=$2; export NODE_NO_WARNINGS=1
[ -f out/sns-$T.json ] && [ $(python3 -c "import json;print(len(json.load(open('out/sns-$T.json'))))") -ge 111 ] || WA=1 WAMODE=sepa node tools/snsscan.mjs $G out/poses-sns111.json out/sns-$T.json > out/sns-$T.log 2>&1
ONLY=SL,ST,SF node tools/ascan.mjs $G out/poses-spine.json out/sp-$T.json > /dev/null 2>&1
node tools/xs3.mjs $G out/poses-sns111.json out/xs3-$T.json > /dev/null 2>&1
node tools/seamscan.mjs $G out/poses-sns111.json out/seam-$T.json > /dev/null 2>&1
GEO=1 node tools/dscan.mjs $G out/poses-kaigeX.json out/kx-$T.json > /dev/null 2>&1
node tools/xs3.mjs $G out/poses-kaigeX.json out/xs3k-$T.json > /dev/null 2>&1
echo REGDONE $T
