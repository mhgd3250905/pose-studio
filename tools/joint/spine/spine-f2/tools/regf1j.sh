cd ${PS_JOINT:?}/spine-f2; export NODE_NO_WARNINGS=1
node tools/sp-corr.mjs site/model/coach-v6j.glb f1j/params.json f1j/coach-v6j.glb f1j/rep.json > f1j/build.log 2>&1
GEO=1 node tools/dscan.mjs f1j/coach-v6j.glb out/poses-kaigeX.json out/kx-f1j.json > /dev/null 2>&1
node tools/xs3.mjs f1j/coach-v6j.glb out/poses-sns111.json out/xs3-f1j.json > /dev/null 2>&1
echo XS >> out/f1j.log
bash tools/regall.sh f1j f1j/coach-v6j.glb
echo REGF1J >> out/f1j.log
