#!/bin/bash
# usage: tools/try.sh <name> '<R json>' [poses=flex] [flex grid] [extra top-level json]
export WA=1 WAMODE=sepa NODE_NO_WARNINGS=1
k=$1; R=$2; PS=${3:-flex}; FL=${4:-[30,60,90,120,150]}; EX=${5:-}
echo "{\"flex\":$FL,\"R\":$R $EX}" > build/exp/$k.json
node tools/e1-build.mjs ../wrist-wb/wb3/site/model/coach-v6j.glb build/exp/$k.json build/exp/$k.glb build/exp/$k-rep.json | head -12
rm -f build/exp/$PS-$k.json; node tools/ekscan.mjs elbow build/exp/$k.glb out/poses-$PS.json build/exp/$PS-$k.json >/dev/null
echo "== $k"; python3 tools/ecmp.py out/elbow-wb3.json build/exp/$PS-$k.json | grep -v "^| 旋" | awk '/全部|屈(45|60|90|120|135|150) /' ; python3 tools/ecmp.py out/elbow-wb3.json build/exp/$PS-$k.json | sed -n '/变差项/,$p' | head -${NB:-12}
