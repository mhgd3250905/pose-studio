cd ${PS_JOINT:?}/spine-f1/merge-a5f1; export NODE_NO_WARNINGS=1; V=../..; O=../out
G=build/merge.glb
node tools/vdiff.mjs build/a5e-d178ef0b.glb $G out/vd-a5e-merge.json $O/pose-stand.json $V/seam-shoe/out/poses-h108.json $V/hip-h1/out/poses-abd.json $O/poses-S420.json $V/shoulder-s3/out/poses-scap.json $V/shoulder-s3/out/poses-ga.json $O/poses-kaigeX.json $O/poses-N151.json > out/vd-a5e-merge.log 2>&1
WA=1 WAMODE=sepa node tools/snsscan.mjs $G $O/poses-sns111.json out/sns-merge.json > out/sns-merge.log 2>&1
ONLY=SL,ST,SF node tools/ascan.mjs $G $O/poses-spine.json out/sp-merge.json > /dev/null 2>&1
node tools/seamscan.mjs $G $O/poses-sns111.json out/seam-merge.json > /dev/null 2>&1
GEO=1 node tools/dscan.mjs $G $O/poses-kaigeX.json out/kx-merge.json > /dev/null 2>&1
node tools/xs3.mjs $G $O/poses-sns111.json out/xs3-merge.json > /dev/null 2>&1
echo REGM >> out/done.log
