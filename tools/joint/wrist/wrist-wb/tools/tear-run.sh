#!/bin/bash
# 一段（≤ ~100 s，可续跑）图像撕裂扫描：bash tools/tear-run.sh <r3c15|wa|wb|名字=站点目录> <ss|hull> <wrist|w5|文件.json> [输出名]
#   r3c15 = 仓库现网站点（只读）；wa = wrist-wa/site；wb = wrist-wb/site。端口 8961，单浏览器。
cd "$(dirname "$0")/.."; source ../tools/env.sh
M=$1; O=$2; SET=$3
case "$M" in wa) SITE=$PWD/../wrist-wa/site;; wb) SITE=$PWD/site;; r3c15) SITE=${PS_REPO:?}/site;; *=*) SITE=${M#*=}; M=${M%%=*};; esac
X=""; [ "$O" = hull ] && X="ssol=0"
case "$SET" in w5) PF=../wrist-wa/qa/w5-tear-poses.json;; wrist) PF=../wrist-wa/qa/w14-tear-poses.json;; *) PF=$SET; SET=$(basename $SET .json);; esac
SITE=$SITE XQ=$X TMAX=${TMAX:-90000} PORT=8961 timeout 112 node tools/tearscan.mjs v6j=$SITE/model/coach-v6j.glb $PF qa/out/tear-$O-$M-$SET.json
