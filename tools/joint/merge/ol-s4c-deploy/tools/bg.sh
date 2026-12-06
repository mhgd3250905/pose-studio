#!/bin/bash
# 用法：bg.sh <log> <cmd...>：等全机无 chrome 且内存≥2GB → touch busy → 运行（内存看门狗：可用 <1200MB 时只杀自己这棵进程树）→ rm busy；setsid 启动以脱离 shell 超时
T=${PS_JOINT:?}/ol-s4c-deploy; source $T/tools/env.sh
log=$1; shift; waitfree; touch /tmp/pose-browser-test.busy; echo "$(date +%T) start $* load $(cut -d' ' -f1-3 /proc/loadavg)" >> $T/progress.txt
cd ${PS_REPO:?}; "$@" > $log 2>&1 & pid=$!
killtree() { for c in $(pgrep -P $1); do killtree $c; done; kill -9 $1 2>/dev/null; }
while kill -0 $pid 2>/dev/null; do m=$(awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo); if [ $m -lt 1200 ]; then echo "$(date +%T) WATCHDOG mem ${m}MB kill $pid" >> $T/progress.txt; killtree $pid; fi; sleep 2; done
wait $pid; rc=$?; rm -f /tmp/pose-browser-test.busy
echo "$(date +%T) end rc=$rc $*" >> $T/progress.txt
