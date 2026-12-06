#!/bin/bash
D=${PS_JOINT:?}/neck-yaw; cd $D; source ../ol-s4c-deploy/tools/env.sh
waitfree; touch /tmp/pose-browser-test.busy; echo "$(date -u +%TZ) postcmp start" >> progress.txt
cd ${PS_REPO:?}; timeout 1500 node $D/tools/postcmp-nt.mjs $D/out/jobs-postcmp.json $D/qa/postcmp old=https://d9275ad2.pose-studio.pages.dev new=https://d735c8d7.pose-studio.pages.dev > $D/qa/postcmp.log 2>&1; rc=$?
rm -f /tmp/pose-browser-test.busy; echo "$(date -u +%TZ) postcmp end rc=$rc" >> $D/progress.txt
