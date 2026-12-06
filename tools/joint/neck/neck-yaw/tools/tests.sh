#!/bin/bash
D=${PS_JOINT:?}/neck-yaw; T=${PS_JOINT:?}/ol-s4c-deploy; source $T/tools/env.sh
echo "$(date -u +%TZ) tests start" >> $D/progress.txt
SITE=$D/site-nt OUT=$D/qa/tests $T/tools/run.sh fullg jointr3 jointr1 smoke jointfab side1 side2
echo "$(date -u +%TZ) suite done" >> $D/progress.txt
cd ${PS_REPO:?}; mkdir -p $D/qa/heap
for i in 1 2 3; do waitfree; while ! awk '{exit !($1<0.8)}' /proc/loadavg; do sleep 15; done; touch /tmp/pose-browser-test.busy; PORT=8971 timeout 900 node $T/tools/heapdef.mjs $D/site-nt 8971 nt1 > $D/qa/heap/heap-$i.log 2>&1; rm -f /tmp/pose-browser-test.busy; echo "$(date -u +%TZ) heap#$i $(grep -o '"heapPeakMB":[0-9.]*,"heapFinalMB":[0-9.]*' $D/qa/heap/heap-$i.log)" >> $D/progress.txt; done
echo "$(date -u +%TZ) TESTSDONE" >> $D/progress.txt
