#!/bin/bash
# 快试：bash tools/dev1.sh <tag> <STB> → out/dev1-<tag>.json + 对照（sns111-base ∪ torso-sns-st1）
cd ${PS_JOINT:?}/twist-fix2
[ -f out/dev1-base.json ] || python3 -c "
import json; a=json.load(open('out/sns111-base.json')); b=json.load(open('out/torso-sns-st1.json')); a.update({k:v for k,v in b.items() if k!='REST'}); json.dump(a,open('out/dev1-base.json','w'))"
REGS=Lu,Th WA=1 WAMODE=sepa STB=$2 TMO=110 bash tools/run.sh snsscan.mjs /tmp/tf2/glb/nt2.glb out/poses-dev1.json out/dev1-$1.json > /dev/null 2>&1
python3 tools/cmp.py out/dev1-base.json out/dev1-$1.json | head -${N:-12}
