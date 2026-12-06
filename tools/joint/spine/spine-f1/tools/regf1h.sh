cd ${PS_JOINT:?}/spine-f1
B=site/model/coach-v6j.glb
node tools/sp-corr.mjs $B f1h/params.json f1h/coach-v6j.glb f1h/rep.json > f1h/build.log 2>&1
bash tools/regall.sh f1h f1h/coach-v6j.glb
bash tools/regall.sh m $B
echo REGF1H >> out/f1h.log
