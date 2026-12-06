#!/bin/bash
# tools/scanchg.sh <set> <tag> <glb>：只扫 φ 变化的姿势（out/chg-<set>.txt），nkscan 续跑 → out/<set>-<tag>.json
s=$1; tag=$2; g=$3; ONLY=$(cat out/chg-$s.txt) ; [ -z "$ONLY" ] && { echo "$s 无变化"; exit 0; }
IDS=$ONLY TMAX=${TMAX:-55} TMO=${TMO:-115} tools/run.sh nkscan.mjs $g out/poses-$s.json out/$s-$tag.json
