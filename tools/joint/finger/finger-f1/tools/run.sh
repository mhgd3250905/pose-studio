#!/bin/bash
# 分批续跑：tools/run.sh <glb> <poses.json> <out.json> [batch=6]
# 每批前：/tmp/pose-browser-test.busy 存在则等；MemAvailable <2000 MB 则等。批内 node 进程退出即释放内存（等待期间不常驻，避免被别路浏览器挤 OOM）。
cd ${PS_JOINT:?}/finger-f1
G=$1; P=$2; O=$3; B=${4:-6}; LOG=${O%.json}.log
while true; do
  while [ -e /tmp/pose-browser-test.busy ] || [ $(awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo) -lt 2000 ]; do sleep 15; done
  BATCH=$B nice -n 19 node tools/fscan.mjs $G $P $O >> $LOG 2>&1; rc=$?
  [ $rc -eq 3 ] && continue
  echo "$(date -u +%FT%TZ) run.sh end rc=$rc $O" >> progress.txt; break
done
