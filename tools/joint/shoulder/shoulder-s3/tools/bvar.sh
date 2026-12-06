#!/bin/bash
# tools/bvar.sh <a.glb> name...  → build/r/b-<name>.glb（scap 段 out/pb-<name>.json）+ fade；完成写 build/r/bvar.done
cd ${PS_JOINT:?}/shoulder-s3; A=$1; shift
for N in "$@"; do NODE_NO_WARNINGS=1 node tools/s3-corr.mjs $A out/pb-$N.json build/r/b-$N-pre.glb build/r/b-$N-rep.json > build/r/b-$N.log 2>&1 && NODE_NO_WARNINGS=1 node tools/s3-fade.mjs build/r/b-$N-pre.glb 270 90 build/r/b-$N.glb >> build/r/b-$N.log 2>&1; done; echo DONE > build/r/bvar.done
