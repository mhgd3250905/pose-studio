#!/bin/bash
# tools/run.sh <name> <base.glb> <params.json> [scan]  → build/<name>.glb + ca 指标 + 可选 S 420 扫描（后台）
cd ${PS_JOINT:?}/shoulder-s3; N=$1; B=$2; P=$3
NODE_NO_WARNINGS=1 node tools/s3-corr.mjs $B $P build/$N.glb build/$N-rep.json > build/$N-log.txt || { echo "$(date -u +%TZ) $N build 失败" >> progress.txt; tail -3 build/$N-log.txt; exit 1; }
tail -1 build/$N-log.txt; node tools/ca.mjs build/$N.glb $N
if [ "$4" = scan ]; then rm -f out/sns-$N.json; WA=1 WAMODE=sepa NODE_NO_WARNINGS=1 node tools/snsscan.mjs build/$N.glb out/poses-sns.json out/sns-$N.json S > out/sns-$N.log 2>&1; python3 tools/scmp2.py base $N | head -${5:-4}; fi
