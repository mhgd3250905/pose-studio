cd ${PS_JOINT:?}/spine-f2; export NODE_NO_WARNINGS=1
for t in s1 s2 s3; do node tools/sp-corr.mjs site/model/coach-v6j.glb f1i-$t/params.json f1i-$t/coach-v6j.glb f1i-$t/rep.json > f1i-$t/build.log 2>&1
 WA=1 WAMODE=sepa node tools/snsscan.mjs f1i-$t/coach-v6j.glb out/poses-sns-tf.json out/tf-$t.json > /dev/null 2>&1
 ONLY=ST,SF node tools/ascan.mjs f1i-$t/coach-v6j.glb out/poses-sp-tf.json out/sptf-$t.json > /dev/null 2>&1; echo $t >> out/f1i.log; done
echo F1IDONE >> out/f1i.log
