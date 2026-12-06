#!/bin/bash
cd ${PS_JOINT:?}/knee-k3; export NODE_NO_WARNINGS=1
node tools/xk.mjs build/base-1ec689a1.glb out/poses-kzx.json out/xkz-base.json 2>> qa/qab.log
node tools/xk.mjs k3b/coach-v6j.glb out/poses-kzx.json out/xkz-k3b.json 2>> qa/qab.log
echo "$(date -u +%T)Z XKZDONE" >> qa/qab.log
