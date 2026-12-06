#!/bin/bash
# probe <tag> '<R json>' [flex] [abd]：建候选（build/exp/<tag>.glb）+ 快扫 out/poses-q.json（5 姿势）
cd ${PS_JOINT:?}/hip-h2; export NODE_NO_WARNINGS=1; mkdir -p build/exp out/exp
tag=$1; R=$2; FL=${3:-[110,125,150,240]}; AB=${4:-[-30,15,60,90]}
echo "{\"version\":\"$tag\",\"flex\":$FL,\"abd\":$AB,\"mbits\":12,\"R\":$R}" > build/exp/$tag.json
node tools/hf-build.mjs build/base-1ec689a1.glb build/exp/$tag.json build/exp/$tag.glb build/exp/$tag-rep.json | tail -1
rm -f out/exp/q-$tag.json; node tools/auditscan.mjs build/exp/$tag.glb out/poses-q.json out/exp/q-$tag.json >/dev/null
python3 tools/cmpa.py out/q-base.json out/exp/q-$tag.json | grep -v "^ \|^变差" ; python3 tools/cmpa.py out/q-base.json out/exp/q-$tag.json | grep "^变差"
