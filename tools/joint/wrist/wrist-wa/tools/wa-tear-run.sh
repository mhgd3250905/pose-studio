#!/bin/bash
# 一段（≤ ~100 s，可重复续跑）W-A 图像撕裂扫描：bash tools/wa-tear-run.sh <r3c15|wa> <ss|hull> <wrist|w5>
#   r3c15 = 仓库现网站点 pose-studio-repo/site（只读服务）；wa = wrist-wa/site。端口 8961，单浏览器。
cd "$(dirname "$0")/.."; source ../tools/env.sh
M=$1; O=$2; SET=$3
if [ "$M" = wa ]; then SITE=$PWD/site; else SITE=${PS_REPO:?}/site; fi
X=""; [ "$O" = hull ] && X="ssol=0"
if [ "$SET" = w5 ]; then PF=qa/w5-tear-poses.json; else PF=qa/w14-tear-poses.json; fi
SITE=$SITE XQ=$X TMAX=${TMAX:-90000} PORT=8961 timeout 112 node tools/wa-tearscan.mjs v6j=$SITE/model/coach-v6j.glb $PF qa/out/tear-$O-$M-$SET.json
