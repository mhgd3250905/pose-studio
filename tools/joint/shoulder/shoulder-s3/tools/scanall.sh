#!/bin/bash
# tools/scanall.sh <name> <glb>  → scap/sns/ga/kaige/fit + ca + regress + seam（顺序单进程），完成写 out/<name>.done
cd ${PS_JOINT:?}/shoulder-s3; N=$1; G=$2
for s in scap sns ga kaige fit; do bash tools/scan2.sh $N $G $s; done
NODE_NO_WARNINGS=1 node tools/ca.mjs $G $N > out/ca-$N.log 2>&1
WA=1 WAMODE=sepa NODE_NO_WARNINGS=1 node tools/regress-s.mjs site/model/coach-v6j.glb $G > qa/regress-$N.txt 2> qa/regress-$N.err
STATE=1 NODE_NO_WARNINGS=1 node tools/seam.mjs $G out/seam-$N.json > qa/seam-$N.txt 2>&1
echo DONE > out/$N.done
