#!/bin/bash
# 浏览器段：等 qa.sh 完 + /tmp/pose-browser-test.busy 不存在 + 无其他 chrome + 内存 ≥2GB；用时 touch busy，完毕 rm
D=${PS_JOINT:?}/spine-twist; cd $D; source ../ol-s4c-deploy/tools/env.sh; unset STW
lg() { echo "$(date -u +%H:%M:%SZ) pb $1" >> progress.txt; }
kill -STOP 4326 5451; lg "qa2 暂停(STOP)让浏览器先跑"
lg "wait browser"
while true; do while [ -e /tmp/pose-browser-test.busy ]; do sleep 20; done; waitfree; [ -e /tmp/pose-browser-test.busy ] || break; done
touch /tmp/pose-browser-test.busy; echo $$ > /tmp/st-pb.pid; lg "busy acquired"
for s in site-st site-base; do WA=1 NODE_NO_WARNINGS=1 nice -n 19 node tools/pagecheck.mjs $s 1 out/poses-page.json REST,SL-yL8,PV-L60,PV-R30,SU-yR30,C-romR,C-romL,T-yL25,SL-x25-y30-z-12.5,SL-x0-y-30-z-12.5,SF-0-max-0,C-romR-STAND 8991 > qa/pagecheck-$s.txt 2>&1; echo "exit $?" >> qa/pagecheck-$s.txt; lg "pagecheck $s"; done
NODE_NO_WARNINGS=1 nice -n 19 node tools/pshots.mjs out/jobs-shots.json qa/shots base=site-base:8992 st1=site-st:8993 > qa/shots.log 2>&1; lg "shots rc=$?"
rm -f /tmp/pose-browser-test.busy; kill -CONT 5451 4326; lg "PBDONE qa2 继续"
