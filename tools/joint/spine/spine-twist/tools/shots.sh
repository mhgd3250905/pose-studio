#!/bin/bash
D=${PS_JOINT:?}/neck-yaw; cd $D; source ../ol-s4c-deploy/tools/env.sh
waitfree; touch /tmp/pose-browser-test.busy; echo "$(date -u +%TZ) shots start" >> progress.txt
killtree() { for c in $(pgrep -P $1); do killtree $c; done; kill -9 $1 2>/dev/null; }
node tools/pshots.mjs out/jobs-shots.json qa/shots base=$D/site-base-ro:8974 nt1=$D/site-nt:8975 > qa/shots.log 2>&1 & pid=$!
while kill -0 $pid 2>/dev/null; do [ $(awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo) -lt 1200 ] && { echo "$(date -u +%TZ) WATCHDOG kill shots" >> progress.txt; killtree $pid; }; sleep 2; done
wait $pid; echo "$(date -u +%TZ) shots end rc=$?" >> progress.txt
WA=1 NODE_NO_WARNINGS=1 node tools/pagecheck.mjs site-nt 1 out/poses-page.json REST,STAND,S-x0-y-135-z0,S-KAIGE,KAIGE,H-y-90,H-y60,L-n25_0_0-h30_30_0,L-n0_-30_0-h0_30_0,H-x20-y75-z15,NH-n60-h30 8981 > qa/pagecheck-nt1.txt 2>&1; echo "exit $?" >> qa/pagecheck-nt1.txt
WA=1 NODE_NO_WARNINGS=1 node tools/pagecheck.mjs site-base-ro 1 out/poses-page.json REST,STAND,S-x0-y-135-z0,S-KAIGE,KAIGE,H-y-90 8981 > qa/pagecheck-base.txt 2>&1; echo "exit $?" >> qa/pagecheck-base.txt
rm -f /tmp/pose-browser-test.busy; echo "$(date -u +%TZ) pagecheck end" >> progress.txt
