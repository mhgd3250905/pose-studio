#!/bin/bash
# 构建一个候选：bash tools/b.sh <dir>（dir/params.json → dir/coach-v6j.glb）
cd ${PS_JOINT:?}/spine-f2; export NODE_NO_WARNINGS=1; D=$1; IN=${IN:-build/base-098b646d.glb}
s=$(date +%s); node tools/sp-corr.mjs $IN $D/params.json $D/coach-v6j.glb $D/rep.json > $D/build.log 2>&1; e=$?
echo "$(date -u +%T)Z build $D exit $e $(( $(date +%s)-s ))s md5 $(md5sum $D/coach-v6j.glb 2>/dev/null | cut -c1-8)" >> out/builds.log
