#!/bin/bash
cd ${PS_JOINT:?}/knee-k3; export NODE_NO_WARNINGS=1
node tools/xk.mjs build/base-1ec689a1.glb out/poses-changed.json out/xk-base.json 2> out/xk.log
node tools/xk.mjs k3a/coach-v6j.glb out/poses-changed.json out/xk-k3a.json 2>> out/xk.log
echo XKDONE >> out/xk.log
