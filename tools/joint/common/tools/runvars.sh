#!/bin/bash
# runvars.sh <jobs.json> <outroot> var1 var2 ...（build/raw-<var>.glb）
source ${PS_V4TEST:?}/env.sh; J=$1; O=$2; shift 2
for v in "$@"; do tools/varsite.sh build/raw-$v.glb /tmp/vsite-$v; timeout 110 node tools/shots.mjs /tmp/vsite-$v $O/$v $J v6j 2>&1 | grep -v "^$" | tail -1; rm -rf /tmp/vsite-$v; done
