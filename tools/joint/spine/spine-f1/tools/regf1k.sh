cd ${PS_JOINT:?}/spine-f1; export NODE_NO_WARNINGS=1
node tools/sp-corr.mjs site/model/coach-v6j.glb f1k/params.json f1k/coach-v6j.glb f1k/rep.json > f1k/build.log 2>&1
GEO=1 node tools/dscan.mjs f1k/coach-v6j.glb out/poses-kaigeX.json out/kx-f1k.json > /dev/null 2>&1
bash tools/regall.sh f1k f1k/coach-v6j.glb
echo REGF1K >> out/f1k.log
