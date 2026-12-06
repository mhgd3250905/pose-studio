#!/bin/bash
# seam-shoe 重放（规定顺序）：merge-s3w2 全链（shoulder-s3/merge-s3w2/tools/build.sh：merge-s2 5372cac0 → s3-corr ra → s3-corr rb → s3-fade 270 90 → w-build params-w1 → w2-corr，得 5-merged 38a9564d）
#   → 6：seam-shoe/tools/hs-corr.mjs（只追加 corrHS 18 槽，offset 157）→ 6-hs.glb
#   用法：bash tools/build.sh <outdir> [--from-deploy]   --from-deploy：跳过 1–5，直接用 merge-s3w2-deploy/site 的 38a9564d 做第 6 步
set -e; V=${PS_JOINT:?}; T=$V/seam-shoe; O=$(realpath -m $1); mkdir -p $O; export NODE_NO_WARNINGS=1
if [ "$2" = "--from-deploy" ]; then cp $V/merge-s3w2-deploy/site/model/coach-v6j.glb $O/5-merged.glb; else bash $V/shoulder-s3/merge-s3w2/tools/build.sh $O; fi
[ "$(md5sum < $O/5-merged.glb | cut -c1-32)" = 38a9564dbb31a61748b86e51f9682edd ] || { echo "5-merged 与 38a9564d 不同" >&2; exit 2; }
cd $T; node tools/hs-corr.mjs $O/5-merged.glb $O/6-hs.glb $O/6-hs-rep.json > $O/6.log 2>&1
cd $O; md5sum 5-merged.glb 6-hs.glb > MD5SUMS-ss; echo DONE >> MD5SUMS-ss
