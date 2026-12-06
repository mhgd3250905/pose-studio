#!/bin/bash
# merge-a5f2 核对：非胸组姿势集 vdiff 对 a5e；胸组集合 sp/sns111/xs3/seam/kx 对 f2a-C（同工具重跑两者）
cd ${PS_JOINT:?}/merge-a5f2; export NODE_NO_WARNINGS=1; V=..; O=$V/spine-f2/out
memw() { while [ $(awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo) -lt 2048 ]; do echo "$(date -u +%T)Z memwait" >> progress.txt; sleep 30; done; }
G=build/merge.glb
memw; node tools/vdiff.mjs build/a5e-d178ef0b.glb $G out/vd-a5e-merge.json $O/pose-stand.json $V/seam-shoe/out/poses-h108.json $V/hip-h1/out/poses-abd.json $O/poses-S420.json $V/shoulder-s3/out/poses-scap.json $V/shoulder-s3/out/poses-ga.json $O/poses-kaigeX.json $O/poses-N151.json > out/vd-a5e-merge.log 2>&1
echo "$(date -u +%T)Z vdiff done" >> out/regm.log
for t in merge f2aC; do [ $t = merge ] && g=$G || g=build/f2aC-9f6e8d85.glb
 memw; ONLY=SL,ST,SF node tools/ascan.mjs $g $O/poses-spine.json out/sp-$t.json > /dev/null 2>&1
 memw; WA=1 WAMODE=sepa node tools/snsscan.mjs $g $O/poses-sns111.json out/sns-$t.json > out/sns-$t.log 2>&1
 memw; node tools/seamscan.mjs $g $O/poses-sns111.json out/seam-$t.json > /dev/null 2>&1
 memw; GEO=1 node tools/dscan.mjs $g $O/poses-kaigeX.json out/kx-$t.json > /dev/null 2>&1
 memw; node tools/xs3.mjs $g $O/poses-sns111.json out/xs3-$t.json > /dev/null 2>&1
 echo "$(date -u +%T)Z scans $t done" >> out/regm.log
done
echo REGM >> out/regm.log
