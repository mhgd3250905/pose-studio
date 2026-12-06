#!/bin/bash
# tools/full.sh <tag...>  顺序单进程：S420/scap/ga/ca 肩区 snsscan、非零权重姿势肩区衬衫×皮肤、vdiff 全集合（底 = base）；内存 <2GB 等待
cd ${PS_JOINT:?}/shoulder-s4; export NODE_NO_WARNINGS=1 WA=1 WAMODE=sepa; V=..
memw() { while [ $(awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo) -lt 2048 ]; do echo "$(date -u +%T)Z memwait" >> progress.txt; sleep 30; done; }
for t in "$@"; do g=build/$t.glb; [ $t = base ] && g=build/base-1ec689a1.glb
 for s in S420:$V/spine-f2/out/poses-S420.json scap:$V/shoulder-s3/out/poses-scap.json ga:$V/shoulder-s3/out/poses-ga.json ca:$V/shoulder-s3/out/poses-ca.json; do n=${s%%:*}; f=${s#*:}; memw; [ -f out/$n-$t.json ] || node tools/snsscan.mjs $g $f out/$n-$t.json S > out/$n-$t.log 2>&1; done
 memw; node tools/xssh.mjs $g out/poses-nz.json out/xs-$t.json 2>>out/xs-$t.log; memw; node tools/xssh.mjs $g $V/spine-f2/out/pose-stand.json out/xsst-$t.json 2>>out/xs-$t.log
 if [ $t != base ]; then memw; node tools/vdiff.mjs build/base-1ec689a1.glb $g out/vd-$t.json $V/spine-f2/out/pose-stand.json $V/spine-f2/out/poses-S420.json $V/shoulder-s3/out/poses-scap.json $V/shoulder-s3/out/poses-ca.json $V/spine-f2/out/poses-kaigeX.json $V/shoulder-s3/out/poses-ga.json $V/spine-f2/out/poses-sns111.json $V/spine-f2/out/poses-N151.json $V/seam-shoe/out/poses-h108.json $V/hip-h1/out/poses-abd.json > out/vd-$t.log 2>&1; fi
 echo "$(date -u +%T)Z full $t done" >> progress.txt
done
