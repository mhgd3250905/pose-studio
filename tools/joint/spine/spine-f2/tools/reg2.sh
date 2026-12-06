#!/bin/bash
# f2 回归：bash tools/reg2.sh <tag>（<tag>/coach-v6j.glb）；内存 <2 GB 暂停等待
cd ${PS_JOINT:?}/spine-f2; export NODE_NO_WARNINGS=1; V=..; T=$1; G=$T/coach-v6j.glb
memw() { while [ $(awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo) -lt 2048 ]; do echo "$(date -u +%T)Z memwait $T" >> out/builds.log; sleep 30; done; }
st() { echo "$(date -u +%T)Z $T $1 $(( $(date +%s)-s ))s" >> out/builds.log; s=$(date +%s); }
s=$(date +%s)
memw; [ -f out/sp-$T.json ] && [ $(python3 -c "import json;print(len(json.load(open('out/sp-$T.json'))))") -ge 42 ] || ONLY=SL,ST,SF node tools/ascan.mjs $G out/poses-spine.json out/sp-$T.json > /dev/null 2>&1; st sp
memw; WA=1 WAMODE=sepa node tools/snsscan.mjs $G out/poses-sns111.json out/sns-$T.json > out/sns-$T.log 2>&1; st sns111
memw; node tools/xs3.mjs $G out/poses-sns111.json out/xs3-$T.json > /dev/null 2>&1; st xs3
memw; node tools/seamscan.mjs $G out/poses-sns111.json out/seam-$T.json > /dev/null 2>&1; st seam
memw; GEO=1 node tools/dscan.mjs $G out/poses-kaigeX.json out/kx-$T.json > /dev/null 2>&1; node tools/xs3.mjs $G out/poses-kaigeX.json out/xs3k-$T.json > /dev/null 2>&1; st kx
memw; node tools/vdiff.mjs build/base-098b646d.glb $G out/vd-$T.json out/pose-stand.json $V/seam-shoe/out/poses-h108.json $V/hip-h1/out/poses-abd.json out/poses-S420.json $V/shoulder-s3/out/poses-scap.json $V/shoulder-s3/out/poses-ga.json out/poses-kaigeX.json > out/vd-$T.log 2>&1; st vdiff
echo "$(date -u +%T)Z REGDONE $T" >> out/builds.log
