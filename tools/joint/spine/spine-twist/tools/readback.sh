#!/bin/bash
# 逐文件回读 md5：tools/readback.sh <base_url> <outfile>（index.html 从 / 读）
D=${PS_JOINT:?}/neck-yaw; B=$1; OUTF=$2; ok=0; bad=0; : > $OUTF
while read -r l f; do u="$B/$f"; [ "$f" = "index.html" ] && u="$B/"
  r=$(curl -sfL --max-time 60 "$u?rb=$RANDOM" | md5sum | cut -d' ' -f1)
  if [ "$r" = "$l" ]; then ok=$((ok+1)); else bad=$((bad+1)); echo "MISMATCH $f local $l remote $r" >> $OUTF; fi
done < $D/deploy-MD5SUMS
echo "$B ok $ok bad $bad" >> $OUTF; tail -1 $OUTF
