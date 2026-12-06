#!/bin/bash
# merge-w2 超时类单项重跑（各一次）：side2 → full；同 run.sh 环境与端口
V=${PS_JOINT:?}; T=$V/merge-w2; S=$T/site; O=$T/qa/tests
source ${PS_V4TEST:?}/env.sh; export CHROMIUM_PATH=${PS_CHROME:?}
cd ${PS_REPO:?}
free_port() { for p in "$@"; do python3 -c "import socket,sys;s=socket.socket();s.bind(('127.0.0.1',$p))" 2>/dev/null && { echo $p; return; }; done; echo NOPORT; }
run() { local n=$1 want=$2; shift 2; local port=$(free_port $want 8960 8961 8962); [ "$port" = NOPORT ] && { echo "$(date +%T) STOP noport $n" >> $O/progress.log; exit 4; }; echo "$(date +%T) rerun start $n port $port load $(cut -d' ' -f1 /proc/loadavg)" >> $O/progress.log; PORT=$port node "${@/PORTX/$port}" > $O/$n.log 2>&1; echo "$(date +%T) rerun end $n exit $?" >> $O/progress.log; }
for t in "$@"; do case $t in
 side2) run side2 8962 tests/side.mjs $S $O/side 2;;
 full) run full 8960 tests/full.mjs $S $O/full;;
esac; done
echo RERUNDONE >> $O/done.log
