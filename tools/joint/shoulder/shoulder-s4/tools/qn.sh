#!/bin/bash
# tools/qn.sh <tag>：建 glb + 非零权重 30 姿势肩区扫描，对 base（S420/scap/ga 全量结果中的同名姿势）比较
cd ${PS_JOINT:?}/shoulder-s4; export NODE_NO_WARNINGS=1 WA=1 WAMODE=sepa; t=$1
[ -f build/$t.glb ] || node tools/s4-corr.mjs build/base-1ec689a1.glb params/$t.json build/$t.glb build/$t-rep.json > build/$t-log.txt 2>&1
rm -f out/nz-$t.json; node tools/snsscan.mjs build/$t.glb out/poses-nz2.json out/nz-$t.json S > /dev/null 2>&1
python3 - $t <<'P'
import json,sys; t=sys.argv[1]; B={}
for s in ['S420','scap','ga']: B.update(json.load(open(f'out/{s}-base.json')))
json.dump({k:B[k] for k in json.load(open(f'out/nz-{t}.json'))},open('out/nz-base.json','w'))
P
python3 tools/cmp.py out/nz-base.json out/nz-$t.json
