#!/bin/bash
# usage: tools/exp.sh <name> '<params json>' [scan]   底 = BASE（默认 s1a bdc727e8，= stand-s2 的 s1a-re）
cd ${PS_JOINT:?}/shoulder-s2; N=$1; PJ=$2; V=..; V5=${PS_WORK:?}/versions/v5-2026-11-18/model/coach-v3r3-wristfix.glb; BASE=${BASE:-$V/shoulder-s1/s1a/coach-v6j.glb}
log(){ echo "$(date -u +%TZ) $*" >> progress.txt; }
[ -f build/$N.glb ] || NODE_NO_WARNINGS=1 node tools/s2-corr.mjs $BASE "$PJ" build/$N.glb build/$N-rep.json > build/$N-log.txt || { log "$N build 失败"; exit 1; }
for P in stand noise; do WA=1 WAMODE=sepa NODE_NO_WARNINGS=1 node tools/pose.mjs build/$N.glb out/pose-$P.json out/$P-$N > /dev/null; done
node tools/contour.mjs $V5 0 stand-$N > out/cont-$N.json
node tools/contour.mjs $V5 25 stand-$N > out/cont25-$N.json
python3 tools/csum.py $N
if [ "$3" = scan ]; then [ -f out/sns-$N.json ] || NODE_NO_WARNINGS=1 node tools/snsscan.mjs build/$N.glb out/poses-sns.json out/sns-$N.json S > /dev/null; [ -f out/k-$N.json ] || NODE_NO_WARNINGS=1 node tools/snsscan.mjs build/$N.glb out/poses-kaige.json out/k-$N.json S > /dev/null; log "$N 扫描 S+开哥 完成"; fi
log "$N 完成 $PJ"
