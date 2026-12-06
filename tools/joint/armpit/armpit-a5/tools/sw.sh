#!/bin/bash
# tools/sw.sh <tag> '<shape>' → 站姿模拟：新增 Cr L/R、翻转、R 腋点、种子
cd ${PS_JOINT:?}/armpit-a5; T=$1
NODE_NO_WARNINGS=1 node tools/rsim.mjs build/base.glb out/standn-base.bin out/standn-base.nbin "$2" out/stand-$T | awk '{printf "%s dmax %s | ",$1,$4}'
node tools/crx.mjs out/standn-base.bin out/stand-$T.bin out/rest-base.bin | awk '{printf "Cr L/R %s 翻转 %s | ",$3,$9}'
cp out/stand-base.json out/stand-$T.json; node tools/contour.mjs build/base.glb 0 stand-$T > out/cont-$T.json; node tools/contour.mjs build/base.glb 25 stand-$T > out/cont25-$T.json
for v in 0 25 m0 m25; do NBIN=out/stand-$T.nbin NODE_NO_WARNINGS=1 node tools/ssol.mjs build/base.glb out/stand-$T.bin $v qa/t-$T-$v 230,330,120,200 > /dev/null; done; python3 tools/qsum.py $T | sed 's/^[^ ]* *//'
