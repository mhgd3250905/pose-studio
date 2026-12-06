#!/bin/bash
# 第三链：等 CHAIN2DONE；CPU 网格出图（踝 nt2/at1、前臂 nt2/ft1）→ sh1 肩摆动/扭转拆分快试（ADAPT 环境变量，snsscan 肩区 S420/ga/scap/ca/kaigeX）→ nt2 nkscan（base st1 vs nt2，只扫 φ 变化姿势，同 nt1 口径含 bf/cusp）
W=${PS_JOINT:?}/twist-fix2; cd $W
while ! grep -q "CHAIN2DONE" progress.txt; do sleep 30; done
G=/tmp/tf2/glb; LA=LG-k0-fx0-fy25-fz0,LG-k0-fx0-fy30-fz0,LG-k20-fx0-fy-25-fz0; FA=W-f0-p90,W-f30-p90,W-f0-p60-hx25,W-f0-p-90
J=(); for s in yawscan2 neck full nkyaw3; do I=$(cat out/chg-nt2-$s.txt); J+=("nk-$s-st1|IDS=$I|nkscan.mjs|$G/st1.glb out/poses-$s.json out/nk-$s-st1.json" "nk-$s-nt2|IDS=$I|nkscan.mjs|$G/nt2.glb out/poses-$s.json out/nk-$s-nt2.json"); done
SH=(); for s in S420 ga scap ca kaigeX; do SH+=("sh-$s-base|REGS=ShL,ShR|snsscan.mjs|$G/nt2.glb out/poses-$s.json out/sh-$s-base.json" "sh-$s-sh1|REGS=ShL,ShR ADAPT=leftShoulder,rightShoulder={\"swing\":true}|snsscan.mjs|$G/nt2.glb out/poses-$s.json out/sh-$s-sh1.json"); done
bash tools/chain.sh "shot-an-base|LIMB=ankle|lshot.mjs|$G/nt2.glb out/poses-shots-c.json $LA qa/shots/base" "shot-an-at1|LIMB=ankle|lshot.mjs|$G/at1.glb out/poses-shots-c.json $LA qa/shots/at1" \
  "shot-fa-base|LIMB=forearm|lshot.mjs|$G/nt2.glb out/poses-shots-c.json $FA qa/shots/base" "shot-fa-ft1|LIMB=forearm|lshot.mjs|$G/ft1.glb out/poses-shots-c.json $FA qa/shots/ft1" "${SH[@]}" "${J[@]}"
echo "$(date -u +%H:%M:%SZ) CHAIN3DONE" >> progress.txt
