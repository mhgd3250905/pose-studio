#!/bin/bash
D=${PS_JOINT:?}/neck-yaw; cd $D; source ../ol-s4c-deploy/tools/env.sh; waitfree; touch /tmp/pose-browser-test.busy
for s in site-nt site-base-ro; do WA=1 NODE_NO_WARNINGS=1 node tools/pagecheck.mjs $s 1 out/poses-page.json REST,STAND,S-KAIGE,KAIGE,H-y-90,H-y60,L-n0_-30_0-h0_30_0,NH-n60-h30 8981 > qa/pagecheck2-$s.txt 2>&1; echo "exit $?" >> qa/pagecheck2-$s.txt; done
rm -f /tmp/pose-browser-test.busy; echo "$(date -u +%TZ) pagecheck2 end" >> progress.txt
