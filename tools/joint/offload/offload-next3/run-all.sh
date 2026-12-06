#!/bin/bash
# 全量扫描：bash run-all.sh [模型...]   默认 v5 r1 r3（r3 需要 models/r3.glb 存在）
# 几何扫描（CPU）+ 图像撕裂扫描两种描边：tear-<m>.json = 屏幕空间描边（r3 站点默认，新基线）；tear-hull-<m>.json = 旧反向外壳描边（?ssol=0，与旧基线可比）
set -e; cd "$(dirname "$0")"; mkdir -p out
MODELS=${@:-v5 r1 r3}
for m in $MODELS; do
  if [ "$m" = v5 ]; then G=models/v5.glb; S=v5; else G=models/$m.glb; S=$m=models/$m.glb; fi
  [ -f "$G" ] || { echo "跳过 $m（没有 $G）"; continue; }
  node tools/geoscan.mjs "$G" poses/sweep-poses.json out/geo-$m.json all &
  node tools/geoscan.mjs "$G" poses/user-poses.json out/geo-user-$m.json all
  node tools/tearscan.mjs "$S" poses/user-poses.json out/tear-user-$m.json
  node tools/tearscan.mjs "$S" poses/sweep-poses.json out/tear-$m.json
  XQ=ssol=0 node tools/tearscan.mjs "$S" poses/user-poses.json out/tear-hull-user-$m.json
  XQ=ssol=0 node tools/tearscan.mjs "$S" poses/sweep-poses.json out/tear-hull-$m.json
  wait
done
node tools/summarize.mjs out/geo-*.json out/tear-*.json
