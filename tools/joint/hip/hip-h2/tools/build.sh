#!/bin/bash
# merge-a5f2 重放：底版 098b646d → spine builder(f2a-C params) → sa-corr(a5e.json)
set -e; export NODE_NO_WARNINGS=1
V=${PS_JOINT:?}; M=$V/merge-a5f2; tag=${1:-r1}
cd $V/spine-f2 && node tools/sp-corr.mjs build/base-098b646d.glb f2a-C/params.json $M/build/f2aC-$tag.glb > $M/build/sp-$tag.log 2>&1
cd $V/armpit-a5 && node tools/sa-corr.mjs $M/build/f2aC-$tag.glb a5e.json $M/build/merge-$tag.glb > $M/build/sa-$tag.log 2>&1
md5sum $M/build/f2aC-$tag.glb $M/build/merge-$tag.glb
