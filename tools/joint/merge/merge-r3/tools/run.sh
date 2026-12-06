#!/bin/bash
# rom-r2 测试（merge-r3 版：S=merge-r3/site，O=merge-r3/qa/tests；env 用 merge-a5f2；stcheck 换 merge-r3/tools/stcheck.mjs）（派生自 ol-s4c-deploy/tools/run.sh）：顺序单浏览器；每项前等全机无其他无头 Chromium 且内存 ≥2GB；整轮 touch /tmp/pose-browser-test.busy，结束 rm；
# 看门狗只杀自己起的进程树（内存 <1.2GB）。nice -n 19。
V=${PS_JOINT:?}; T=$V/rom-r2; M=$V/merge-r3; S=${SITE:-$M/site}; O=${OUT:-$M/qa/tests}; mkdir -p $O
source $V/merge-a5f2/tools/env.sh
export HARNESS=${PS_REPO:?}/tests/harness.mjs
cd ${PS_REPO:?}
killtree() { for c in $(pgrep -P $1); do killtree $c; done; kill -9 $1 2>/dev/null; }
free_port() { for p in "$@"; do python3 -c "import socket,sys;s=socket.socket();s.bind(('127.0.0.1',$p))" 2>/dev/null && { echo $p; return; }; done; echo NOPORT; }
run() { local n=$1 want=$2; shift 2; while true; do while [ -e /tmp/pose-browser-test.busy ]; do sleep 15; done; waitfree; [ -e /tmp/pose-browser-test.busy ] || break; done; touch /tmp/pose-browser-test.busy; local port=$(free_port $want 8974 8975 8976); [ "$port" = NOPORT ] && { echo "$(date +%T) STOP noport $n" >> $O/progress.log; rm -f /tmp/pose-browser-test.busy; exit 4; }; echo "$(date +%T) start $n port $port load $(cut -d' ' -f1-3 /proc/loadavg) mem $(awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo)MB" >> $O/progress.log; PORT=$port nice -n 19 node "${@/PORTX/$port}" > $O/$n.log 2>&1 & local pid=$!; while kill -0 $pid 2>/dev/null; do [ $(awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo) -lt 1200 ] && { echo "$(date +%T) WATCHDOG lowmem kill $n" >> $O/progress.log; killtree $pid; }; sleep 2; done; wait $pid; local rc=$?; rm -f /tmp/pose-browser-test.busy; echo "$(date +%T) end $n exit $rc $(grep -h SUMMARY $O/$n.log | cut -c1-200)" >> $O/progress.log; }
items=${@:-rom axis fullg heap1 heap2 heap3 jointr3 jointr1 smoke jointfab side1 side2}
for t in $items; do case $t in
 rom)      export ROM_OLD_SITE=$V/neck-yaw/site-nt; run rom 8974 $T/tests/rom.mjs $S $O/rom page;;
 axis)     run axis     8974 $T/tools/axis.mjs $S $T/qa/axis;;
 full)     run full     8974 tests/full.mjs     $S $O/full;;
 fullg)    run fullg    8974 $V/ol-s4c-deploy/tools/full-d4guard.mjs $S $O/fullg;;
 heap[0-9]*) run $t     8974 $V/joint-k1b/tools/heapcheck.mjs $S PORTX rom;;
 jointr3)  run jointr3  8974 tests/jointr3.mjs  $S $O/jointr3;;
 jointr1)  run jointr1  8974 tests/jointr1.mjs  $S $O/jointr1;;
 smoke)    run smoke    8974 tests/smoke.mjs    $S $O/smoke;;
 jointfab) run jointfab 8974 tests/jointfab.mjs $S $O/jointfab;;
 side1)    run side1    8974 tests/side.mjs     $S $O/side 1;;
 side2)    run side2    8974 tests/side.mjs     $S $O/side 2;;
 n8diag)   run n8diag   8974 $T/tools/n8diag.mjs $S $O/n8diag;;
 vparity)  run vparity  8974 $T/tools/vparity.mjs $S $V/neck-yaw/site-nt $O/vparity;;
 vparst)   run vparst   8974 $T/tools/vparity.mjs $S $V/spine-twist/site-st $O/vparst;;
 stcheck)  run stcheck  8974 $M/tools/stcheck.mjs $S;;
 side1off) run side1off 8974 tests/side.mjs     $SOFF $O/side-off 1;;
 jointfaboff) run jointfaboff 8974 tests/jointfab.mjs $SOFF $O/jointfab-off;;
esac; done
echo "$(date +%T) ALLDONE $items" >> $O/done.log
