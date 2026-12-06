#!/bin/bash
# merge-sk2 顺序单浏览器：heapcheck → jointr3 → jointr1 → smoke → jointfab → side1 → side2 → full；端口 8960–8964（占用则 8967–8969）
V=${PS_JOINT:?}; T=$V/merge-sk2; S=$T/site; O=$T/qa/tests; mkdir -p $O
source ${PS_V4TEST:?}/env.sh; export CHROMIUM_PATH=${PS_CHROME:?}
cd ${PS_REPO:?}
free_port() { for p in "$@"; do python3 -c "import socket,sys;s=socket.socket();s.bind(('127.0.0.1',$p))" 2>/dev/null && { echo $p; return; }; done; echo 8969; }
memok() { local a=$(awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo); [ $a -lt 2048 ] && { echo "$(date +%T) STOP mem ${a}MB" >> $O/progress.log; exit 3; }; }
run() { local n=$1 want=$2; shift 2; memok; local port=$(free_port $want 8967 8968 8969); echo "$(date +%T) start $n port $port mem $(awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo)MB" >> $O/progress.log; PORT=$port node "${@/PORTX/$port}" > $O/$n.log 2>&1; echo "$(date +%T) end $n exit $?" >> $O/progress.log; }
# heap 已在首轮跑过（qa/tests/heap.log），续跑跳过
# run3：从 jointr1 续跑（jointr1 断言按 s1a 自适应改），最后重跑 jointr3 确认
run jointr1  8963 tests/jointr1.mjs  $S $O/jointr1
run smoke    8964 tests/smoke.mjs    $S $O/smoke
run jointfab 8960 tests/jointfab.mjs $S $O/jointfab
run side1    8961 tests/side.mjs     $S $O/side 1
run side2    8962 tests/side.mjs     $S $O/side 2
run full     8963 tests/full.mjs     $S $O/full
run jointr3  8962 tests/jointr3.mjs  $S $O/jointr3b
echo ALLDONE > $O/done.log
