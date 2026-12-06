#!/bin/bash
# tools/q.sh <tag> <glb>：站姿轮廓尖点（0°/25°）+ 页面法线描边种子（CPU）
cd ${PS_JOINT:?}/armpit-a5; T=$1; G=$2
WA=1 WAMODE=sepa NODE_NO_WARNINGS=1 node tools/pose.mjs $G out/pose-stand.json out/stand-$T > /dev/null
WA=1 WAMODE=sepa NODE_NO_WARNINGS=1 node tools/posen.mjs $G out/pose-stand.json out/standn-$T > /dev/null
node tools/contour.mjs build/base.glb 0 stand-$T > out/cont-$T.json; node tools/contour.mjs build/base.glb 25 stand-$T > out/cont25-$T.json; python3 tools/csum.py $T
for v in 0 25; do NBIN=out/standn-$T.nbin NODE_NO_WARNINGS=1 node tools/ssol.mjs build/base.glb out/standn-$T.bin $v qa/q-$T-$v 250,330,120,200; NBIN=out/standn-$T.nbin NODE_NO_WARNINGS=1 node tools/ssol.mjs build/base.glb out/standn-$T.bin m$v qa/q-$T-m$v 230,310,120,200 | sed 's/^/R /'; done
