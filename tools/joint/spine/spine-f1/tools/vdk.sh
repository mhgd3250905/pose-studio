cd ${PS_JOINT:?}/spine-f1; export NODE_NO_WARNINGS=1; V=..
node tools/vdiff.mjs build/base-098b646d.glb f1k/coach-v6j.glb out/vd-f1k.json out/pose-stand.json $V/seam-shoe/out/poses-h108.json $V/hip-h1/out/poses-abd.json out/poses-S420.json $V/shoulder-s3/out/poses-scap.json $V/shoulder-s3/out/poses-ga.json out/poses-kaigeX.json > out/vd-f1k.log 2>&1
node tools/xs3.mjs ${PS_WORK:?}/versions/v5-2026-11-18/model/coach-v3r3-wristfix.glb out/poses-xs9.json out/xs3-v5.json > out/xs3-v5.log 2>&1
echo VDK >> out/f1k.log
