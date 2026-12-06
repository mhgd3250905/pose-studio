#!/bin/bash
# usage: tools/exp.sh <name> '<params json>' [scan]   底 = k1b 94547d22（与 s1a 同底）
cd ${PS_JOINT:?}/stand-s2; N=$1; PJ=$2; V=..; V5=${PS_WORK:?}/versions/v5-2026-11-18/model/coach-v3r3-wristfix.glb
log(){ echo "$(date -u +%TZ) $*" >> progress.txt; }
[ -f build/$N.glb ] || NODE_NO_WARNINGS=1 node tools/s1-build.mjs $V/joint-k1b/site/model/coach-v6j.glb "$PJ" build/$N.glb build/$N-rep.json > /dev/null || { log "$N build 失败"; exit 1; }
WA=1 WAMODE=sepa NODE_NO_WARNINGS=1 node tools/pose.mjs build/$N.glb out/pose-stand.json out/stand-$N > /dev/null
node tools/contour.mjs $V5 0 stand-$N > out/cont-$N.json
python3 - $N <<'P'
import json,sys
n=sys.argv[1]; d=json.load(open(f'out/cont-{n}.json'))[f'stand-{n}']
for s in 'LR':
  v=d[s]; f=lambda r: '-' if not v.get(r) else f"K{v[r]['Kmax']:.1f}/E{v[r]['Emax']:.1f}"
  print(n,s,'top',f('capTop'),'out',f('capOut'),'pit',f('armpit'),'side',f('sideTorso'),'gap',v['gapTop'],'ob',v['elbowLines']['outerBend'])
P
if [ "$3" = scan ]; then [ -f out/sns-$N.json ] || (cd ../shoulder-s1 && NODE_NO_WARNINGS=1 node tools/snsscan.mjs ../stand-s2/build/$N.glb out/poses-sns.json ../stand-s2/out/sns-$N.json S > /dev/null) ; log "$N 扫描 S 完成"; fi
log "$N 完成 $PJ"
