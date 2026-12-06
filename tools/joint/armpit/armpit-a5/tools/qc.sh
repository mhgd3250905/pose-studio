#!/bin/bash
# tools/qc.sh <tag> '<shape json>'：模拟（rsim）→ 轮廓尖点 + 种子（不建 glb）
cd ${PS_JOINT:?}/armpit-a5; T=$1
NODE_NO_WARNINGS=1 node tools/rsim.mjs build/base.glb out/standn-base.bin out/standn-base.nbin "$2" out/stand-$T > /dev/null || exit 1
cp out/stand-base.json out/stand-$T.json; node tools/contour.mjs build/base.glb 0 stand-$T > out/cont-$T.json; node tools/contour.mjs build/base.glb 25 stand-$T > out/cont25-$T.json; python3 tools/csum.py $T | grep "y0 \|y25 R" | awk '{print $1,$2,$3,"pit",$9,"gapTop",$NF}' | tr '\n' ' '; echo
for v in 0 25 m0 m25; do NBIN=out/stand-$T.nbin NODE_NO_WARNINGS=1 node tools/ssol.mjs build/base.glb out/stand-$T.bin $v qa/t-$T-$v 230,330,120,200 | awk '{print $1,$4}' | tr '\n' ' '; done; echo
python3 tools/zsheet.py qa/zt-$T.png 220,110,340,250 1.8 qa/t-$T-0.png "$T L0" qa/t-$T-25.png "L25" qa/t-$T-m0.png "R0" qa/t-$T-m25.png "R25"
