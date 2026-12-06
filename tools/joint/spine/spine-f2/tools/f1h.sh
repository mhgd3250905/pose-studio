cd ${PS_JOINT:?}/spine-f2; export NODE_NO_WARNINGS=1
for t in h25 h25n; do node tools/sp-corr.mjs site/model/coach-v6j.glb f1h-$t/params.json f1h-$t/coach-v6j.glb f1h-$t/rep.json > f1h-$t/build.log 2>&1; done
for t in h0 h25 h25n; do WA=1 WAMODE=sepa node tools/snsscan.mjs f1h-$t/coach-v6j.glb out/poses-p1.json out/p1-$t.json > out/p1-$t.log 2>&1; done
echo F1HDONE >> out/f1h.log
