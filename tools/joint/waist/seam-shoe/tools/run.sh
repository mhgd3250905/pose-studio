#!/bin/bash
# merge-s3w2-deploy（沿 merge-w2/tools/run.sh）顺序单浏览器；full 先跑（空闲机），之后 heap → jointr3 → jointr1 → smoke → jointfab → side1 → side2；端口仅 8963–8965（seam-shoe 副本）
# 用法：run.sh [项…]（默认全部）；S 可用环境变量 SITE 覆盖、输出目录 OUT 覆盖（对照用）
V=${PS_JOINT:?}; T=$V/seam-shoe; S=${SITE:-$T/site}; O=${OUT:-$T/qa/tests}; mkdir -p $O
source ${PS_V4TEST:?}/env.sh; export CHROMIUM_PATH=${PS_CHROME:?}
cd ${PS_REPO:?}
free_port() { for p in "$@"; do python3 -c "import socket,sys;s=socket.socket();s.bind(('127.0.0.1',$p))" 2>/dev/null && { echo $p; return; }; done; echo NOPORT; }
memok() { local a=$(awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo); [ $a -lt 2048 ] && { echo "$(date +%T) STOP mem ${a}MB" >> $O/progress.log; exit 3; }; }
run() { local n=$1 want=$2; shift 2; memok; local port=$(free_port $want 8963 8964 8965); [ "$port" = NOPORT ] && { echo "$(date +%T) STOP noport $n" >> $O/progress.log; exit 4; }; echo "$(date +%T) start $n port $port load $(cut -d' ' -f1-3 /proc/loadavg) mem $(awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo)MB" >> $O/progress.log; PORT=$port node "${@/PORTX/$port}" > $O/$n.log 2>&1; echo "$(date +%T) end $n exit $?" >> $O/progress.log; }
items=${@:-full heap jointr3 jointr1 smoke jointfab side1 side2}
for t in $items; do case $t in
 full)     run full     8963 tests/full.mjs     $S $O/full;;
 heap)     run heap     8963 $V/joint-k1b/tools/heapcheck.mjs $S PORTX s3w2;;
 jointr3)  run jointr3  8965 tests/jointr3.mjs  $S $O/jointr3;;
 jointr1)  run jointr1  8963 tests/jointr1.mjs  $S $O/jointr1;;
 smoke)    run smoke    8964 tests/smoke.mjs    $S $O/smoke;;
 jointfab) run jointfab 8963 tests/jointfab.mjs $S $O/jointfab;;
 side1)    run side1    8964 tests/side.mjs     $S $O/side 1;;
 side2)    run side2    8965 tests/side.mjs     $S $O/side 2;;
esac; done
echo "ALLDONE $items" >> $O/done.log
