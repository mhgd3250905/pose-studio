cd ${PS_JOINT:?}/spine-f2; export NODE_NO_WARNINGS=1
for t in "$@"; do bash tools/b.sh $t; s=$(date +%s)
 WA=1 WAMODE=sepa node tools/snsscan.mjs $t/coach-v6j.glb out/poses-sns-tf.json out/tf-$t.json > /dev/null 2>&1
 ONLY=ST,SF node tools/ascan.mjs $t/coach-v6j.glb out/poses-sp-tf.json out/sptf-$t.json > /dev/null 2>&1
 echo "$(date -u +%T)Z tf $t $(( $(date +%s)-s ))s" >> out/builds.log; done; echo TFDONE "$@" >> out/builds.log
