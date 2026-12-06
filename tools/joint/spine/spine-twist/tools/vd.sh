#!/bin/bash
cd ${PS_JOINT:?}/neck-yaw
nice node --max-old-space-size=1800 tools/vdiff.mjs build/base-2fb5df84.glb nt1/coach-v6j.glb out/vd-nt1.json ${PS_JOINT:?}/spine-f2/out/pose-stand.json ${PS_JOINT:?}/spine-f2/out/poses-S420.json ${PS_JOINT:?}/shoulder-s3/out/poses-scap.json ${PS_JOINT:?}/shoulder-s3/out/poses-ca.json ${PS_JOINT:?}/spine-f2/out/poses-kaigeX.json ${PS_JOINT:?}/shoulder-s3/out/poses-ga.json ${PS_JOINT:?}/spine-f2/out/poses-sns111.json ${PS_JOINT:?}/spine-f2/out/poses-N151.json ${PS_JOINT:?}/seam-shoe/out/poses-h108.json ${PS_JOINT:?}/hip-h1/out/poses-abd.json out/poses-yawscan2.json > out/vd-nt1.log 2>&1
echo "$(date -u +%TZ) vdiff 完" >> progress.txt
