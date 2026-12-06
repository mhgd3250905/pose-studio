#!/bin/bash
# 回归测试（一次一个浏览器，顺序跑）：bash tools/run-tests.sh  → qa/tests/*.log、progress.log、done.log
W=${PS_JOINT:?}/wrist-wb; S=$W/site; O=$W/qa/tests
source ${PS_V4TEST:?}/env.sh; export CHROMIUM_PATH=${PS_CHROME:?}
cd ${PS_REPO:?}
run() { local n=$1; shift; echo "$(date +%T) start $n" >> $O/progress.log; node "$@" > $O/$n.log 2>&1; echo "$(date +%T) end $n exit $?" >> $O/progress.log; }
run jointr3  tests/jointr3.mjs  $S $O/jointr3
run jointr1  tests/jointr1.mjs  $S $O/jointr1
run smoke    tests/smoke.mjs    $S $O/smoke
run jointfab tests/jointfab.mjs $S $O/jointfab
run side1    tests/side.mjs     $S $O/side 1
run side2    tests/side.mjs     $S $O/side 2
run full     tests/full.mjs     $S $O/full
echo ALLDONE > $O/done.log
