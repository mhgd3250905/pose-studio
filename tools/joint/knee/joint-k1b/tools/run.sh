#!/bin/bash
# 顺序单浏览器：heapcheck(k1b, wb3) → jointr3 → jointr1 → smoke → jointfab → side1 → side2 → full；端口 8960–8964
V=${PS_JOINT:?}; T=$V/joint-k1b; S=$T/site; O=$T/qa/tests; mkdir -p $O
source ${PS_V4TEST:?}/env.sh; export CHROMIUM_PATH=${PS_CHROME:?}
cd ${PS_REPO:?}
run() { local n=$1 port=$2; shift 2; echo "$(date +%T) start $n" >> $O/progress.log; PORT=$port node "$@" > $O/$n.log 2>&1; echo "$(date +%T) end $n exit $?" >> $O/progress.log; }
run heap-k1b 8960 $T/tools/heapcheck.mjs $S 8960 k1b
run heap-wb3 8961 $T/tools/heapcheck.mjs $V/wrist-wb/site 8961 wb3
run jointr3  8962 tests/jointr3.mjs  $S $O/jointr3
run jointr1  8963 tests/jointr1.mjs  $S $O/jointr1
run smoke    8964 tests/smoke.mjs    $S $O/smoke
run jointfab 8960 tests/jointfab.mjs $S $O/jointfab
run side1    8961 tests/side.mjs     $S $O/side 1
run side2    8962 tests/side.mjs     $S $O/side 2
run full     8963 tests/full.mjs     $S $O/full
echo ALLDONE > $O/done.log
