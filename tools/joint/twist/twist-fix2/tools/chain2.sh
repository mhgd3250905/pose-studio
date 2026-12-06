#!/bin/bash
# 第二链：等第一链 CHAINDONE 后串行跑 arm 扫描、glb 直读剖面、vdiff、nt2 nkscan
W=${PS_JOINT:?}/twist-fix2; cd $W
while ! grep -q "CHAINDONE legds-base" progress.txt; do sleep 30; done
G=/tmp/tf2/glb; A=$(cat out/chg-ft1-arm.txt)
bash tools/chain.sh "arm-base|IDS=$A|auditscan.mjs|$G/nt2.glb out/poses-arm.json out/arm-base.json" "arm-ft1|IDS=$A|auditscan.mjs|$G/ft1.glb out/poses-arm.json out/arm-ft1.json" \
  "ft-glb|X=1|tprof.mjs|$G/ft1.glb out/ft-glb.json forearm" "at-glb|X=1|tprof.mjs|$G/at1.glb out/at-glb.json ankle,knee" \
  "vd-stand|X=1|vdiff.mjs|$G/nt2.glb $G/ft1.glb out/poses-stand.json out/vd-ft1-stand.json" "vd-kaigeX|X=1|vdiff.mjs|$G/nt2.glb $G/ft1.glb out/poses-kaigeX.json out/vd-ft1-kaigeX.json" \
  "vd-sns111|X=1|vdiff.mjs|$G/nt2.glb $G/ft1.glb out/poses-sns111.json out/vd-ft1-sns111.json" "vd-torso|X=1|vdiff.mjs|$G/nt2.glb $G/ft1.glb out/poses-torso.json out/vd-ft1-torso.json" \
  "vd-yawscan2|X=1|vdiff.mjs|$G/nt2.glb $G/ft1.glb out/poses-yawscan2.json out/vd-ft1-yawscan2.json" "vd-full|X=1|vdiff.mjs|$G/nt2.glb $G/ft1.glb out/poses-full.json out/vd-ft1-full.json" \
  "vd-ga|X=1|vdiff.mjs|$G/nt2.glb $G/ft1.glb out/poses-ga.json out/vd-ft1-ga.json" "vd-abd|X=1|vdiff.mjs|$G/nt2.glb $G/ft1.glb out/poses-abd.json out/vd-ft1-abd.json" \
  "vd-h108|X=1|vdiff.mjs|$G/nt2.glb $G/ft1.glb out/poses-h108.json out/vd-ft1-h108.json" "vd-S420|X=1|vdiff.mjs|$G/nt2.glb $G/ft1.glb out/poses-S420.json out/vd-ft1-S420.json"
echo "$(date -u +%H:%M:%SZ) CHAIN2DONE" >> progress.txt
