#!/bin/bash
# merge-sk2 顺序单浏览器：heapcheck → jointr3 → jointr1 → smoke → jointfab → side1 → side2 → full；端口 8960–8964（占用则 8967–8969）
V=${PS_JOINT:?}; T=$V/merge-sk2; S=$T/site; O=$T/qa/tests; mkdir -p $O
source ${PS_V4TEST:?}/env.sh; export CHROMIUM_PATH=${PS_CHROME:?}
cd ${PS_REPO:?}
free_port() { for p in "$@"; do python3 -c "import socket,sys;s=socket.socket();s.bind(('127.0.0.1',$p))" 2>/dev/null && { echo $p; return; }; done; echo 8969; }
memok() { local a=$(awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo); [ $a -lt 2048 ] && { echo "$(date +%T) STOP mem ${a}MB" >> $O/progress.log; exit 3; }; }
run() { local n=$1 want=$2; shift 2; memok; local port=$(free_port $want 8967 8968 8969); echo "$(date +%T) start $n port $port mem $(awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo)MB" >> $O/progress.log; PORT=$port node "${@/PORTX/$port}" > $O/$n.log 2>&1; echo "$(date +%T) end $n exit $?" >> $O/progress.log; }
# heap 已在首轮跑过（qa/tests/heap.log），续跑跳过
# rerun：run3 中 jointfab、full 崩溃（超时），各原样重跑一次
run jointfab 8960 tests/jointfab.mjs $S $O/jointfab
run full     8963 tests/full.mjs     $S $O/full
echo ALLDONE > $O/done-rerun.log
