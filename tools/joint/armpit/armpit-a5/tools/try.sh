#!/bin/bash
# tools/try.sh <tag> '<params>'  → qa/t-<tag>-{0,25}.png + seeds；sheet qa/zt-<tag>.png
cd ${PS_JOINT:?}/armpit-a5; T=$1
NODE_NO_WARNINGS=1 node tools/rsim.mjs build/base.glb out/stand-base.bin out/stand-base.nbin "$2" out/t-$T || exit 1
for v in 0 25 m0 m25; do NBIN=out/t-$T.nbin NODE_NO_WARNINGS=1 node tools/ssol.mjs build/base.glb out/t-$T.bin $v qa/t-$T-$v 230,330,120,200; done
python3 tools/zsheet.py qa/zt-$T.png 220,110,340,250 2.2 qa/t-$T-0.png "$T L0" qa/t-$T-25.png "L25" qa/t-$T-m0.png "R0" qa/t-$T-m25.png "R25"
echo "$(date -u +%TZ) try $T $2" >> progress.txt
