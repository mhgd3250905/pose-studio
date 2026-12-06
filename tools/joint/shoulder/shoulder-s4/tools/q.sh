#!/bin/bash
# tools/q.sh <tag> → build/<tag>.glb + out/y135-<tag>.json + 对比
cd ${PS_JOINT:?}/shoulder-s4; export NODE_NO_WARNINGS=1 WA=1 WAMODE=sepa; t=$1
node tools/s4-corr.mjs build/base-1ec689a1.glb params/$t.json build/$t.glb build/$t-rep.json > build/$t-log.txt 2>&1 || { cat build/$t-log.txt; exit 1; }
rm -f out/y135-$t.json; node tools/snsscan.mjs build/$t.glb out/poses-y135.json out/y135-$t.json S > /dev/null 2>&1
python3 tools/cmp.py out/y135-base.json out/y135-$t.json
