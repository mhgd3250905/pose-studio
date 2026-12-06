#!/bin/bash
# 对比图原图：bash tools/wa-fig-run.sh <r3c15|wa>（出图机位 FIGVIEWS=1，每机位存「原图|撕裂标紫」到 qa/fig/img，屏幕空间描边）
cd "$(dirname "$0")/.."; source ../tools/env.sh; M=$1
if [ "$M" = wa ]; then SITE=$PWD/site; else SITE=${PS_REPO:?}/site; fi
SITE=$SITE FIGVIEWS=1 ALLIMG=1 DBGDIR=qa/fig/img PORT=8961 timeout 112 node tools/wa-tearscan.mjs $M=$SITE/model/coach-v6j.glb qa/fig-poses.json qa/fig/tear-fig-$M.json
