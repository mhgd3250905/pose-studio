#!/bin/bash
# usage: tools/try.sh <name> '<R json>' [flex grid] [extra top-level json] [poses=knee-h0]
export NODE_NO_WARNINGS=1
k=$1; R=$2; FL=${3:-[40,60,90,120,150]}; EX=${4:-}; PS=${5:-knee-h0}
echo "{\"flex\":$FL,\"R\":$R $EX}" > build/exp/$k.json
node tools/k1-build.mjs build/base-wb3.glb build/exp/$k.json build/exp/$k.glb build/exp/$k-rep.json | tail -6
rm -f build/exp/$PS-$k.json; node tools/ekscan.mjs knee build/exp/$k.glb out/poses-$PS.json build/exp/$PS-$k.json >/dev/null
echo "== $k"; python3 tools/kcmp.py out/knee-base.json build/exp/$PS-$k.json | sed -n "1,${NL:-30}p"
