#!/bin/bash
# 对照诊断：空闲(load1<0.5)下交替 full：base→s4c→base→s4c→base→s4c→base→s4c；再交替默认页 heap 各 3 次。单浏览器、端口 8971
V=${PS_JOINT:?}; T=$V/s4c-deploy; O=$T/qa/ab; mkdir -p $O; source $T/tools/env.sh
BASE=$V/merge-a5f2/site; NEW=$T/site
idle() { waitfree; while ! awk '{exit !($1<0.5)}' /proc/loadavg; do sleep 15; done; }
cd ${PS_REPO:?}
i=0
for lab in base s4c base s4c base s4c base s4c; do i=$((i+1)); S=$BASE; [ $lab = s4c ] && S=$NEW
  idle; echo "$(date -u +%TZ) ab full#$i $lab start load $(cut -d' ' -f1-3 /proc/loadavg)" >> $T/progress.txt
  PORT=8971 node tests/full.mjs $S $O/full-$i-$lab 2>&1 | while IFS= read -r l; do echo "$(date +%s.%3N) $l"; done > $O/full-$i-$lab.log
  echo "$(date -u +%TZ) ab full#$i $lab end $(grep -o 'SUMMARY.*' $O/full-$i-$lab.log)" >> $T/progress.txt
done
i=0
for lab in base s4c base s4c base s4c; do i=$((i+1)); S=$BASE; [ $lab = s4c ] && S=$NEW
  idle; echo "$(date -u +%TZ) ab heap#$i $lab start load $(cut -d' ' -f1-3 /proc/loadavg)" >> $T/progress.txt
  PORT=8971 node $T/tools/heapdef.mjs $S 8971 $lab > $O/heap-$i-$lab.log 2>&1
  echo "$(date -u +%TZ) ab heap#$i $lab end $(cat $O/heap-$i-$lab.log | tr -d '\n' | cut -c1-120)" >> $T/progress.txt
done
echo "$(date -u +%TZ) ab ALLDONE" >> $T/progress.txt; echo ALLDONE > $O/done
