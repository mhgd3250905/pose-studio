#!/bin/bash
# s4c-deploy 页面=CPU（39 姿势，REST 首），单浏览器，等全机无其他无头 Chromium 且内存 ≥2GB；端口 8981
D=${PS_JOINT:?}/s4c-deploy; cd $D; source tools/env.sh; waitfree
ids=$(python3 -c "import json;print(','.join(p['id'] for p in json.load(open('build/poses-page.json'))))")
echo "$(date -u +%TZ) pagecheck start load $(cut -d' ' -f1-3 /proc/loadavg)" >> progress.txt
WA=1 NODE_NO_WARNINGS=1 node tools/pagecheck.mjs site 1 build/poses-page.json $ids 8981 > qa/pagecheck.txt 2>&1; echo "exit $?" >> qa/pagecheck.txt
echo "$(date -u +%TZ) pagecheck end" >> progress.txt
