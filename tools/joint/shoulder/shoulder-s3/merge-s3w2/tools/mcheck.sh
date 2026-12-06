#!/bin/bash
# 合并候选 CPU 核对（单进程顺序）：bash tools/mcheck.sh  → qa/*.txt、out/*-m.json、w2/out/*-m.*
cd ${PS_JOINT:?}/shoulder-s3/merge-s3w2; G=$PWD/build/r1/5-merged.glb; W=${PS_JOINT:?}/waist-w2; B0=${PS_JOINT:?}/merge-s2/site/model/coach-v6j.glb; export NODE_NO_WARNINGS=1
mkdir -p qa
node tools/w2-rpcmp.mjs $G $W/final/coach-v6j.glb build/r1/3-s3r.glb > qa/rpcmp.txt 2>&1
node tools/poscmp.mjs build/r1/3-s3r.glb $G > qa/poscmp-s3r-vs-m.txt 2>&1
node tools/standdiff.mjs $W/final/coach-v6j.glb $G > qa/stand-w2d-vs-m.txt 2>&1
node tools/standdiff.mjs $B0 $G > qa/stand-base-vs-m.txt 2>&1
for s in scap sns ga kaige fit; do [ -f out/$s-m.json ] || WA=1 WAMODE=sepa node tools/snsscan.mjs $G out/poses-$s.json out/$s-m.json S > out/$s-m.log 2>&1; done
node tools/ca.mjs $G m > out/ca-m.log 2>&1
STATE=1 node tools/seam.mjs $G out/seam-m.json > qa/seam-m.txt 2>&1
cd w2; WA=1 WAMODE=sepa node ../tools/w2-pose.mjs $G out/pose-stand.json out/stand-m > /dev/null 2>&1
( for a in "1.035 1.19" "0.995 1.035"; do set -- $a; for y in 0 25 -25; do for t in base m; do echo -n "$t RY $1-$2 yaw $y: "; RY0=$1 RY1=$2 node ../tools/w2-wcont.mjs $B0 $y stand-$t | python3 -c "import json,sys;d=list(json.load(sys.stdin).values())[0];print(f\"{abs(d['L']['Emax']):.1f}/{abs(d['R']['Emax']):.1f}\")"; done; done; done ) > ../qa/stand-w2-m.txt 2>&1
node ../tools/w2-snsscan.mjs $G out/poses-sns-sub.json out/sns-m.json > /dev/null 2>&1
GEO=1 node ../tools/w2-dscan.mjs $G out/poses-h108-sub.json out/h108-m.json > /dev/null 2>&1
GEO=1 node ../tools/w2-dscan.mjs $G out/poses-abd-sub.json out/abd-m.json > /dev/null 2>&1
python3 ../tools/w2-regress.py w2d m > ../qa/w2regress-w2d-vs-m.txt 2>&1; python3 ../tools/w2-regress.py base m > ../qa/w2regress-base-vs-m.txt 2>&1
echo DONE > ../qa/mcheck.done
