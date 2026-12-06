#!/bin/bash
# tools/scan.sh <tag> <NKTW 或 -> <poses> ：nkscan → out/<set>-<tag>.json
cd ${PS_JOINT:?}/neck-yaw
tag=$1; nk=$2; P=$3; set=$(basename $P .json | sed 's/poses-//')
if [ "$nk" = "-" ]; then unset NKTW; else export NKTW=$nk; fi
G=${G:-build/base-2fb5df84.glb}; PROG=progress.txt nice node --max-old-space-size=1500 tools/nkscan.mjs $G $P out/$set-$tag.json > out/$set-$tag.log 2>&1
