#!/bin/bash
# 页面 = CPU（neck-n1）：等全机无其他无头 Chromium 且内存 ≥2GB；端口 8981。IDS=覆盖姿势（首个须 REST），SUF=输出后缀
D=${PS_JOINT:?}/neck-n1; cd $D; source tools/env.sh; waitfree
ids=$IDS; [ -z "$ids" ] && ids=$(python3 -c "import json;print(','.join(p['id'] for p in json.load(open('out/poses-pc.json'))))")
for s in ${@:-site-n1a}; do WA=1 NODE_NO_WARNINGS=1 timeout 110 node tools/pagecheck.mjs $s 1 out/poses-pc.json $ids 8981 > qa/pagecheck-$s$SUF.txt 2>&1; echo "exit $?" >> qa/pagecheck-$s$SUF.txt; done
