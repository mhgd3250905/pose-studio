#!/bin/bash
# s4c-deploy（复制自 merge-a5f2）merge-a5f2（复制自 a5e-deploy）（沿 seam-shoe/tools/run.sh）顺序单浏览器；每项前等全机无其他无头 Chromium（pgrep -x chrome）且内存 ≥2GB；端口 8971–8973
V=${PS_JOINT:?}; T=$V/s4c-deploy; S=${SITE:-$T/site}; O=${OUT:-$T/qa/tests}; mkdir -p $O
source $T/tools/env.sh
cd ${PS_REPO:?}
free_port() { for p in "$@"; do python3 -c "import socket,sys;s=socket.socket();s.bind(('127.0.0.1',$p))" 2>/dev/null && { echo $p; return; }; done; echo NOPORT; }
run() { local n=$1 want=$2; shift 2; waitfree; local port=$(free_port $want 8971 8972 8973); [ "$port" = NOPORT ] && { echo "$(date +%T) STOP noport $n" >> $O/progress.log; exit 4; }; echo "$(date +%T) start $n port $port load $(cut -d' ' -f1-3 /proc/loadavg) mem $(awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo)MB" >> $O/progress.log; PORT=$port node "${@/PORTX/$port}" > $O/$n.log 2>&1; echo "$(date +%T) end $n exit $?" >> $O/progress.log; }
items=${@:-full heap jointr3 jointr1 smoke jointfab side1 side2}
for t in $items; do case $t in
 full)     run full     8971 tests/full.mjs     $S $O/full;;
 heap)     run heap     8971 $V/joint-k1b/tools/heapcheck.mjs $S PORTX s4c;;
 jointr3)  run jointr3  8973 tests/jointr3.mjs  $S $O/jointr3;;
 jointr1)  run jointr1  8971 tests/jointr1.mjs  $S $O/jointr1;;
 smoke)    run smoke    8972 tests/smoke.mjs    $S $O/smoke;;
 jointfab) run jointfab 8971 tests/jointfab.mjs $S $O/jointfab;;
 side1)    run side1    8972 tests/side.mjs     $S $O/side 1;;
 side2)    run side2    8973 tests/side.mjs     $S $O/side 2;;
esac; done
echo "$(date +%T) ALLDONE $items" >> $O/done.log
