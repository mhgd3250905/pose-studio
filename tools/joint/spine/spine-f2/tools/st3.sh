cd ${PS_JOINT:?}/spine-f2; export NODE_NO_WARNINGS=1
for t in "$@"; do bash tools/b.sh $t
 s=$(date +%s); ONLY=ST,SF,SL node tools/ascan.mjs $t/coach-v6j.glb out/poses-spine.json out/sp-$t.json > out/sp-$t.log 2>&1
 ONLY=ST,SF node tools/ascan.mjs $t/coach-v6j.glb out/poses-sp-tf.json out/sptf-$t.json > /dev/null 2>&1
 echo "$(date -u +%T)Z scan $t $(( $(date +%s)-s ))s" >> out/builds.log; done
echo ST3DONE "$@" >> out/builds.log
