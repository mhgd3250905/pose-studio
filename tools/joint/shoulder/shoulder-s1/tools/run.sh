#!/bin/bash
# tools/run.sh <标签> <模型.glb> [sets=S] —— 单 Node 进程、TMAX 预算续跑
cd "$(dirname "$0")/.."; TAG=$1; MF=$2; SETS=${3:-S}; OUT=out/sns-$TAG.json
PROG=progress.txt TMAX=${TMAX:-100} node tools/snsscan.mjs "$MF" out/poses-sns.json "$OUT" "$SETS"
