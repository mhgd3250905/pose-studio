#!/bin/bash
cd ${PS_JOINT:?}/shoulder-s3; while [ ! -f out/s3d.done ]; do sleep 10; done
bash merge-s3w2/tools/build.sh $PWD/merge-s3w2/build/r1 || echo FAIL >> merge-s3w2/build/r1/MD5SUMS
bash merge-s3w2/tools/build.sh $PWD/merge-s3w2/build/r2 || echo FAIL >> merge-s3w2/build/r2/MD5SUMS
