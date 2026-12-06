#!/bin/bash
# 页面=CPU：tools/pc.sh <site目录名...>（单浏览器顺序；等全机无其他无头 Chromium 且内存 ≥2GB；端口 8981）
D=${PS_JOINT:?}/shoulder-s4; cd $D; source tools/env.sh
ids=$(python3 -c "import json;print(','.join(p['id'] for p in json.load(open('out/poses-page.json'))))")
for s in "$@"; do waitfree; WA=1 NODE_NO_WARNINGS=1 node tools/pagecheck.mjs $s 1 out/poses-page.json $ids 8981 > qa/pagecheck-$s.txt 2>&1; echo "exit $?" >> qa/pagecheck-$s.txt; done
