#!/bin/bash
# 逐文件回读 joint 预览 md5（index.html 从 / 读；_headers 以响应头核对）
D=${PS_JOINT:?}/merge-s3w2-deploy; B=${1:-https://joint.pose-studio.pages.dev}; cd $D/site
ok=0; bad=0; : > $D/qa/readback.txt
while read -r f; do
  [ "$f" = "_headers" ] && continue
  u="$B/${f}"; [ "$f" = "index.html" ] && u="$B/"
  r=$(curl -sfL --max-time 60 "$u?rb=$RANDOM" | md5sum | cut -d' ' -f1); l=$(md5sum "$f" | cut -d' ' -f1)
  if [ "$r" = "$l" ]; then ok=$((ok+1)); else bad=$((bad+1)); echo "MISMATCH $f local $l remote $r" >> $D/qa/readback.txt; fi
done < <(find . -type f | sed 's|^\./||' | sort)
echo "ok $ok bad $bad" >> $D/qa/readback.txt; cat $D/qa/readback.txt
