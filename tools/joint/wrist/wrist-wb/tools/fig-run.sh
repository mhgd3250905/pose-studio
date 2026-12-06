#!/bin/bash
# §6 对比图原图：bash tools/fig-run.sh <r3c15|wa|wb>（出图机位 FIGVIEWS=1，1.0 m；每机位存「原图|撕裂标紫」到 qa/fig/img；屏幕空间描边；端口 8961，单浏览器，可续跑）
cd "$(dirname "$0")/.."; source ../tools/env.sh; M=$1
case "$M" in wa) SITE=$PWD/../wrist-wa/site;; wb) SITE=$PWD/site;; r3c15) SITE=${PS_REPO:?}/site;; esac
SITE=$SITE FIGVIEWS=1 ALLIMG=1 DBGDIR=qa/fig/img PORT=8961 timeout 112 node tools/tearscan.mjs $M=$SITE/model/coach-v6j.glb qa/fig-poses-wb.json qa/fig/tear-fig-$M.json
