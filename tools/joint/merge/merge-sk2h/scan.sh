#!/bin/bash
# merge-sk2h CPU 扫描：单 node 进程顺序跑；中间件 /tmp/sk2h-*，完成后拷回 qa/scan
V=${PS_JOINT:?}; H=$V/merge-sk2h; Q=$H/qa/scan; cd $V/hip-h1
BASE=$V/merge-sk2/site/model/coach-v6j.glb; NEW=$H/site/model/coach-v6j.glb
log(){ echo "$(date -u +%TZ) $*" >> $H/progress.txt; }
for g in abd:abdg hip108:h108g fit:fitg off:offg; do P=${g%%:*}; N=${g##*:}
  for m in base:$BASE new:$NEW; do tag=${m%%:*}; glb=${m#*:}; out=$Q/$N-$tag.json; [ -f $out ] && continue
    T=/tmp/sk2h-$N-$tag.json; NODE_NO_WARNINGS=1 GEO=1 RESUME=1 node tools/dscan.mjs $glb out/poses-$P.json $T 2>/tmp/sk2h-err.txt; rc=$?
    if [ $rc -ne 0 ]; then log "扫描 $N $tag 失败 rc=$rc: $(tail -3 /tmp/sk2h-err.txt)"; exit 1; fi
    cp $T $out; log "扫描 $N $tag 完成 $(tail -1 /tmp/sk2h-err.txt)"; done; done
[ -f $Q/regress.txt ] || { NODE_NO_WARNINGS=1 node tools/regress-h1.mjs $BASE $NEW > /tmp/sk2h-regress.txt 2>/tmp/sk2h-err.txt || { log "regress 失败: $(tail -3 /tmp/sk2h-err.txt)"; exit 1; }; cp /tmp/sk2h-regress.txt $Q/regress.txt; log "regress 完成"; }
echo DONE > $Q/done.txt; log "扫描全部完成"
