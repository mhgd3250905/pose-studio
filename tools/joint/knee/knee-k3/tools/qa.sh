#!/bin/bash
# knee-k3 页面核对 + 同机位对比图（单浏览器，env.sh 锁：等全机无其他 chrome 且内存 ≥2GB；端口 8981/8982/8983）
T=${PS_JOINT:?}/knee-k3; cd $T; source $T/tools/env.sh; export NODE_NO_WARNINGS=1
waitfree; echo "$(date -u +%T)Z pagecheck start" >> qa/qa.log
WA=1 WAMODE=sepa node tools/pagecheck.mjs k3a/site 1 out/poses-page.json $(python3 -c "import json;print(','.join(p['id'] for p in json.load(open('out/poses-page.json'))))") 8981 > qa/pagecheck-k3a.txt 2>&1
echo "$(date -u +%T)Z pagecheck end $?" >> qa/qa.log
waitfree; echo "$(date -u +%T)Z shots start" >> qa/qa.log
node tools/pshots.mjs build/jobs-compare.json qa/shots old=$T/../merge-a5f2/site:8982 new=$T/k3a/site:8983 > qa/shots.log 2>&1
echo "$(date -u +%T)Z shots end $? QADONE" >> qa/qa.log
