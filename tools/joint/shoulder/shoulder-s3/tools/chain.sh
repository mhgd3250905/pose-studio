#!/bin/bash
# tools/chain.sh <name> <pa.json> <pb.json>  → build/r/<name>-a.glb, -b.glb, <name>.glb（s3-corr arm → s3-corr scap → s3-fade 270 90），完成写 build/r/<name>.done
cd ${PS_JOINT:?}/shoulder-s3; N=$1; O=build/r
NODE_NO_WARNINGS=1 node tools/s3-corr.mjs site/model/coach-v6j.glb $2 $O/$N-a.glb $O/$N-a-rep.json > $O/$N-a.log 2>&1 || { echo FAIL-a > $O/$N.done; exit 1; }
NODE_NO_WARNINGS=1 node tools/s3-corr.mjs $O/$N-a.glb $3 $O/$N-b.glb $O/$N-b-rep.json > $O/$N-b.log 2>&1 || { echo FAIL-b > $O/$N.done; exit 1; }
NODE_NO_WARNINGS=1 node tools/s3-fade.mjs $O/$N-b.glb 270 90 $O/$N.glb > $O/$N-f.log 2>&1 || { echo FAIL-f > $O/$N.done; exit 1; }
md5sum $O/$N-a.glb $O/$N-b.glb $O/$N.glb > $O/$N.done
