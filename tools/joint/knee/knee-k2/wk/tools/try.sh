#!/bin/bash
# tools/try.sh <name> '<params json>'  → build on e1a, squat quick + knee-h0 vs k1b
export NODE_NO_WARNINGS=1; k=$1; echo "$2" > ../build/exp/$k.json
node tools/k2-build.mjs ../build/base-e1a.glb ../build/exp/$k.json ../build/exp/$k.glb ../build/exp/$k-rep.json | tail -1
node tools/squat2.mjs ../build/exp/$k.glb ../out/poses-${SQ:-sq-q}.json ../build/exp/sq-$k.json >/dev/null
echo "== $k squat"; python3 tools/sqcmp.py ../out/sqq-k1b.json ../build/exp/sq-$k.json ${SQV:--q}
if [ -z "$NOK" ]; then rm -f ../build/exp/kh0-$k.json; node tools/ekscan.mjs knee ../build/exp/$k.glb ../out/poses-knee-h0.json ../build/exp/kh0-$k.json >/dev/null
echo "== $k knee-h0"; python3 tools/kcmp.py ../out/knee-k1b.json ../build/exp/kh0-$k.json | grep "全部\|屈135\|屈150\|变差项" ; python3 tools/kcmp.py ../out/knee-k1b.json ../build/exp/kh0-$k.json | sed -n '/变差项/,$p' | sed -n 2,12p; fi
