#!/bin/bash
# 结点增益搜索：每个增益跑一遍 oracle 扫描（单进程顺序）
cd ${PS_JOINT:?}/spine-f2
node tools/ascan.mjs site/model/coach-v6j.glb out/poses-nodes.json out/nd-base.json
for g in 0.5 0.75 1; do GAIN=$g HOOK=$PWD/tools/hook-oracle.mjs node tools/ascan.mjs site/model/coach-v6j.glb out/poses-nodes.json out/nd-g$g.json; done
echo GSDONE
