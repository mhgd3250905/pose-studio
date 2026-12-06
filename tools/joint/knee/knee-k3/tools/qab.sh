#!/bin/bash
T=${PS_JOINT:?}/knee-k3; cd $T; source $T/tools/env.sh; export NODE_NO_WARNINGS=1; V=..; O=$V/spine-f2/out
node tools/vdiff.mjs build/base-1ec689a1.glb k3b/coach-v6j.glb out/vd-k3b.json $O/pose-stand.json $V/seam-shoe/out/poses-h108.json $V/hip-h1/out/poses-abd.json $O/poses-sns111.json $O/poses-S420.json $V/shoulder-s3/out/poses-scap.json $V/shoulder-s3/out/poses-ga.json $O/poses-kaigeX.json $O/poses-N151.json out/poses-knee.json out/poses-squat.json out/poses-k165.json out/poses-kaige.json out/poses-k3.json out/poses-kzall.json > qa/vdiff-k3b.log 2>&1
echo "$(date -u +%T)Z vdiff end" >> qa/qab.log
waitfree; echo "$(date -u +%T)Z pagecheck start" >> qa/qab.log
WA=1 WAMODE=sepa node tools/pagecheck.mjs k3b/site 1 out/poses-page-b.json $(python3 -c "import json;print(','.join(p['id'] for p in json.load(open('out/poses-page-b.json'))))") 8981 > qa/pagecheck-k3b.txt 2>&1
echo "$(date -u +%T)Z pagecheck end $?" >> qa/qab.log
node tools/xk.mjs build/base-1ec689a1.glb out/poses-kzx.json out/xkz-base.json 2>> qa/qab.log
node tools/xk.mjs k3b/coach-v6j.glb out/poses-kzx.json out/xkz-k3b.json 2>> qa/qab.log
echo "$(date -u +%T)Z QABDONE" >> qa/qab.log
