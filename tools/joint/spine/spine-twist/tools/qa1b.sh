#!/bin/bash
cd ${PS_JOINT:?}/spine-twist; export NODE_NO_WARNINGS=1; unset STW; B=site-base/model/coach-v6j.glb
lg() { echo "$(date -u +%H:%M:%SZ) qa $1" >> progress.txt; }
while kill -0 4004 2>/dev/null; do sleep 5; done
nice -n 19 node tools/seamscan.mjs $B out/poses-sns111.json out/seam-sns111-base.json > /dev/null 2>&1; lg "xs3+seam sns111 base"
for s in tw kaigeX; do nice -n 19 node tools/xs3.mjs $B out/poses-$s.json out/xs3-$s-base.json > /dev/null 2>&1; nice -n 19 node tools/seamscan.mjs $B out/poses-$s.json out/seam-$s-base.json > /dev/null 2>&1; lg "xs3+seam $s base"; done
lg QADONE
