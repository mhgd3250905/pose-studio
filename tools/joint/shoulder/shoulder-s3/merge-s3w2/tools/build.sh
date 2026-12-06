#!/bin/bash
# merge-s3w2 重放（规定顺序）：merge-s2(5372cac0) → s3-corr(params-s3ra) → s3-corr(params-s3rb) → s3-fade 270 90 → waist-w2 w-build(params-w1) → waist-w2 w2-corr(ref = S3 输出)
#   用法：bash tools/build.sh <outdir>   每步 md5 写 <outdir>/MD5SUMS
set -e; S=${PS_JOINT:?}/shoulder-s3; W=${PS_JOINT:?}/waist-w2; O=$1; mkdir -p $O; cd $S; export NODE_NO_WARNINGS=1
node tools/s3-corr.mjs site/model/coach-v6j.glb s3d/params-s3ra.json $O/1-s3a.glb $O/1-s3a-rep.json > $O/1.log 2>&1
node tools/s3-corr.mjs $O/1-s3a.glb s3d/params-s3rb.json $O/2-s3b.glb $O/2-s3b-rep.json > $O/2.log 2>&1
node tools/s3-fade.mjs $O/2-s3b.glb 270 90 $O/3-s3r.glb > $O/3.log 2>&1
cd $W; node tools/w-build.mjs $O/3-s3r.glb final/params-w1.json $O/4-w1.glb $O/4-w1-rep.json > $O/4.log 2>&1
node tools/w2-corr.mjs $O/4-w1.glb $O/3-s3r.glb final/params-w2d.json $O/5-merged.glb $O/5-rep.json > $O/5.log 2>&1
cd $O; md5sum 1-s3a.glb 2-s3b.glb 3-s3r.glb 4-w1.glb 5-merged.glb > MD5SUMS; echo DONE >> MD5SUMS
