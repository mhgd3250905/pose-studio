#!/bin/bash
# 后台串行 QA（单进程 nice 19；内存 <2 GB 暂停）
cd ${PS_JOINT:?}/spine-twist; export NODE_NO_WARNINGS=1; unset STW; V=${PS_JOINT:?}
B=site-base/model/coach-v6j.glb; C=st1/coach-v6j.glb
memw() { while [ $(awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo) -lt 2048 ]; do sleep 20; done; }
lg() { echo "$(date -u +%H:%M:%SZ) qa $1" >> progress.txt; }
memw; REGS=Lu,Th WA=1 WAMODE=sepa nice -n 19 node tools/snsscan.mjs $C out/poses-tw.json out/tw-st1.json > /dev/null 2>&1; lg "snsscan tw-st1"
memw; nice -n 19 node --max-old-space-size=1800 tools/vdiff.mjs $B $C out/vd-st1.json out/pose-stand.json out/poses-S420.json $V/shoulder-s3/out/poses-scap.json $V/shoulder-s3/out/poses-ca.json out/poses-kaigeX.json $V/shoulder-s3/out/poses-ga.json $V/spine-f2/out/poses-N151.json $V/seam-shoe/out/poses-h108.json $V/hip-h1/out/poses-abd.json $V/neck-yaw/out/poses-yawscan2.json out/poses-s276-y0.json out/poses-sns111-y0.json out/poses-sns111.json out/poses-s276.json out/poses-tw.json > out/vd-st1.log 2>&1; lg "vdiff"
for t in base st1; do G=$B; [ $t = st1 ] && G=$C; for s in sns111 tw kaigeX; do memw; nice -n 19 node tools/xs3.mjs $G out/poses-$s.json out/xs3-$s-$t.json > /dev/null 2>&1; memw; nice -n 19 node tools/seamscan.mjs $G out/poses-$s.json out/seam-$s-$t.json > /dev/null 2>&1; lg "xs3+seam $s $t"; done; done
lg QADONE
