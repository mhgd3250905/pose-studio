#!/bin/bash
# 降采样 108 姿势图像撕裂（swiftshader，单浏览器，可续跑，每次 ≤ 100 s）：bash tools/c2-tear.sh <名字> <glb 或 v5> <hull|ss>
cd "$(dirname "$0")/.."; source tools/env.sh; R=$PWD; N=$1; G=$2; K=$3; S=$N=$R/$G; [ "$G" = v5 ] && S=v5
[ "$K" = hull ] && export XQ=ssol=0
cd offload-next3 && PORT=${PORT:-8967} TMAX=95000 timeout 115 node tools/tearscan.mjs $S ../qa/c2/ds-poses.json ../qa/c2/tear$K-ds-$N.json 2>&1 | tail -1
