#!/bin/bash
# 对照：默认页 / 堆峰/终值，空闲(load1<0.5)下交替 base/s4c 各 3 次，单浏览器端口 8971
V=${PS_JOINT:?}; T=$V/s4c-deploy; O=$T/qa/ab; mkdir -p $O; source $T/tools/env.sh
BASE=$V/merge-a5f2/site; NEW=$T/site
idle() { waitfree; while ! awk '{exit !($1<0.5)}' /proc/loadavg; do sleep 15; done; }
cd ${PS_REPO:?}; i=0
for lab in base s4c base s4c base s4c; do i=$((i+1)); S=$BASE; [ $lab = s4c ] && S=$NEW
  idle; echo "$(date -u +%TZ) ab heap#$i $lab start load $(cut -d' ' -f1-3 /proc/loadavg)" >> $T/progress.txt
  PORT=8971 node $T/tools/heapdef.mjs $S 8971 $lab > $O/heap-$i-$lab.log 2>&1
  echo "$(date -u +%TZ) ab heap#$i $lab end $(grep -o '"heapPeakMB":[0-9.]*,"heapFinalMB":[0-9.]*' $O/heap-$i-$lab.log)" >> $T/progress.txt
done
echo "$(date -u +%TZ) ab heap ALLDONE" >> $T/progress.txt; echo HEAPDONE > $O/done
