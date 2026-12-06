#!/bin/bash
# 末尾重跑：等主套件 ALLDONE → 等 load1<0.5 且 load5<1.0、无 chrome、内存≥2GB → full（qa/tests-r2）→ heap s4c 与底版各一次（qa/tests-r2/heap-*.log）
V=${PS_JOINT:?}; T=$V/s4c-deploy; O=$T/qa/tests-r2; mkdir -p $O; source $T/tools/env.sh
until grep -q ALLDONE $T/qa/tests/done.log 2>/dev/null; do sleep 10; done
idle() { waitfree; while ! awk '{exit !($1<0.5 && $2<1.0)}' /proc/loadavg; do sleep 15; done; }
cd ${PS_REPO:?}
idle; echo "$(date -u +%TZ) full-r2 start load $(cut -d' ' -f1-3 /proc/loadavg)" >> $T/progress.txt
PORT=8971 node tests/full.mjs $T/site $O/full > $O/full.log 2>&1; echo "$(date -u +%TZ) full-r2 end exit $? $(grep SUMMARY $O/full.log)" >> $T/progress.txt
idle; PORT=8971 node $V/joint-k1b/tools/heapcheck.mjs $T/site 8971 s4c > $O/heap-s4c.log 2>&1
idle; PORT=8971 node $V/joint-k1b/tools/heapcheck.mjs $V/merge-a5f2/site 8971 base6bd > $O/heap-base.log 2>&1
echo "$(date -u +%TZ) heap-r2 done" >> $T/progress.txt; echo RERUNDONE >> $O/done.log
