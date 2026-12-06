#!/bin/bash
# 逐文件回读 joint 预览 md5（派生自 merge-a5f2/tools/readback.sh）：bash tools/readback.sh [base_url] [out]
# index.html 从 / 读；_headers 以响应头核对；不一致的 10 s 后再读，最多 3 次（CDN 传播延迟）。写 deploy-MD5SUMS（远端 md5，与本地清单同格式）。
M=${PS_JOINT:?}/merge-r3; B=${1:-https://joint.pose-studio.pages.dev}; O=${2:-$M/qa/deploy}; mkdir -p $O; O=$(readlink -f $O)
cd $M/snap/site-final; ok=0; bad=0; : > $O/readback.txt; : > $O/deploy-MD5SUMS
get() { local u="$B/$1"; [ "$1" = "index.html" ] && u="$B/"; curl -sfL --max-time 60 "$u?rb=$RANDOM$RANDOM" | md5sum | cut -d' ' -f1; }
while read -r f; do
  [ "$f" = "_headers" ] && continue
  l=$(md5sum "$f" | cut -d' ' -f1); r=$(get "$f"); n=0
  while [ "$r" != "$l" ] && [ $n -lt 3 ]; do sleep 10; r=$(get "$f"); n=$((n+1)); echo "retry$n $f $r" >> $O/readback.txt; done
  echo "$r  ./$f" >> $O/deploy-MD5SUMS
  if [ "$r" = "$l" ]; then ok=$((ok+1)); else bad=$((bad+1)); echo "MISMATCH $f local $l remote $r" >> $O/readback.txt; fi
done < <(find . -type f | sed 's|^\./||' | sort)
H=$(curl -sI --max-time 30 "$B/?rb=$RANDOM" | tr -d '\r' | grep -i '^x-robots-tag'); R=$(curl -sfL --max-time 30 "$B/robots.txt?rb=$RANDOM" | tr -d '\r')
echo "ok $ok bad $bad | $H | robots: $(printf "%s" "$R" | tr "\n" " ")" >> $O/readback.txt; tail -1 $O/readback.txt
