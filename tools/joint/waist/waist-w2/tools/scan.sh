#!/bin/bash
# usage: tools/scan.sh tag [sns|h108|abd|all]  → out/{sns,h108,abd}-tag.json（build/tag.glb；单进程顺序）
cd ${PS_JOINT:?}/waist-w2; t=$1; w=${2:-all}; G=build/$t.glb
if [ $w = sns -o $w = all ]; then NODE_NO_WARNINGS=1 node tools/snsscan.mjs $G out/poses-sns-sub.json out/sns-$t.json > /dev/null 2>>out/scan-err.txt; fi
if [ $w = h108 -o $w = all ]; then [ -f out/h108-$t.json ] || GEO=1 NODE_NO_WARNINGS=1 node tools/dscan.mjs $G out/poses-h108-sub.json out/h108-$t.json 2>>out/scan-err.txt; fi
if [ $w = abd -o $w = all ]; then [ -f out/abd-$t.json ] || GEO=1 NODE_NO_WARNINGS=1 node tools/dscan.mjs $G out/poses-abd-sub.json out/abd-$t.json 2>>out/scan-err.txt; fi
echo "$(date -u +%TZ) scan $t $w 完成" >> progress.txt
