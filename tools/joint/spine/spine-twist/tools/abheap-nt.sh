#!/bin/bash
# 堆峰同条件对照：base(site-base-ro = 现网 d9275ad2) / nt1(site-nt) 交替各 3 次，单浏览器端口 8971，load1<0.8 才开
V=${PS_JOINT:?}; T=$V/ol-s4c-deploy; D=$V/neck-yaw; O=$D/qa/heap-ab; mkdir -p $O; source $T/tools/env.sh
cd ${PS_REPO:?}; i=0
for lab in base nt1 base nt1 base nt1; do i=$((i+1)); S=$D/site-base-ro; [ $lab = nt1 ] && S=$D/site-nt
  waitfree; while ! awk '{exit !($1<0.8)}' /proc/loadavg; do sleep 15; done; touch /tmp/pose-browser-test.busy
  echo "$(date -u +%TZ) ab heap#$i $lab start load $(cut -d' ' -f1-3 /proc/loadavg)" >> $D/progress.txt
  PORT=8971 timeout 900 node $T/tools/heapdef.mjs $S 8971 $lab > $O/heap-$i-$lab.log 2>&1; rm -f /tmp/pose-browser-test.busy
  echo "$(date -u +%TZ) ab heap#$i $lab end $(grep -o '"heapPeakMB":[0-9.]*,"heapFinalMB":[0-9.]*' $O/heap-$i-$lab.log)" >> $D/progress.txt
done
echo "$(date -u +%TZ) ABHEAPDONE" >> $D/progress.txt
