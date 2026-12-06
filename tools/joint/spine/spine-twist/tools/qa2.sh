#!/bin/bash
# 软死区之后重跑（等 qa.sh 完）：tw/sns111/s276 snsscan（glb 驱动）+ vdiff + xs3/seam st1
cd ${PS_JOINT:?}/spine-twist; export NODE_NO_WARNINGS=1; unset STW; V=${PS_JOINT:?}
B=site-base/model/coach-v6j.glb; C=st1/coach-v6j.glb
memw() { while [ $(awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo) -lt 2048 ]; do sleep 20; done; }
lg() { echo "$(date -u +%H:%M:%SZ) qa2 $1" >> progress.txt; }
while ! grep -q "qa QADONE" progress.txt; do sleep 15; done
for s in tw sns111 s276; do rm -f out/$s-st1.json; memw; REGS=Lu,Th WA=1 WAMODE=sepa nice -n 19 node tools/snsscan.mjs $C out/poses-$s.json out/$s-st1.json > /dev/null 2>&1; lg "snsscan $s-st1"; done
memw; nice -n 19 node --max-old-space-size=1800 tools/vdiff.mjs $B $C out/vd-st1.json out/pose-stand.json out/poses-S420.json $V/shoulder-s3/out/poses-scap.json $V/shoulder-s3/out/poses-ca.json out/poses-kaigeX.json $V/shoulder-s3/out/poses-ga.json $V/spine-f2/out/poses-N151.json $V/seam-shoe/out/poses-h108.json $V/hip-h1/out/poses-abd.json $V/neck-yaw/out/poses-yawscan2.json out/poses-s276-y0.json out/poses-sns111-y0.json out/poses-sns111.json out/poses-s276.json out/poses-tw.json > out/vd-st1.log 2>&1; lg "vdiff"
for s in sns111 tw kaigeX; do rm -f out/xs3-$s-st1.json out/seam-$s-st1.json; memw; nice -n 19 node tools/xs3.mjs $C out/poses-$s.json out/xs3-$s-st1.json > /dev/null 2>&1; memw; nice -n 19 node tools/seamscan.mjs $C out/poses-$s.json out/seam-$s-st1.json > /dev/null 2>&1; lg "xs3+seam $s st1"; done
lg QA2DONE
