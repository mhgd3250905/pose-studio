#!/bin/bash
# 浏览器项（全机只一个 Chromium：等无 chrome 进程再起；只关自己的）
cd ${PS_JOINT:?}/spine-f2; source tools/penv.sh; L=out/browse.log
waitc() { while pgrep -x chrome > /dev/null || pgrep -f chrome-linux/chrome > /dev/null; do sleep 15; done; }
memw() { while [ $(awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo) -lt 2048 ]; do sleep 30; done; }
IDS=$(python3 -c "import json;print(','.join(p['id'] for p in json.load(open('out/poses-pc.json'))))")
true # pc C 已完成（15:33:46Z）
for i in 1 2 3 4 5 6 7 8; do waitc; memw; CAND=$PWD/site-f2a-A TMAX=95 node tools/shots.mjs out/jobs-all.json qa/shots-f2a >> out/shots-f2a.log 2>&1; echo "$(date -u +%T)Z shots A pass $i $(ls qa/shots-f2a/*/ | grep -c '\-t.png')" >> $L
  [ $(ls qa/shots-f2a/cand | grep -c '\-t.png') -ge 26 ] && [ $(ls qa/shots-f2a/base | grep -c '\-t.png') -ge 26 ] && [ $(ls qa/shots-f2a/v5 | grep -c '\-t.png') -ge 26 ] && break; done
for t in base v5; do cp -n qa/shots-f2a/$t/* qa/shots-f2aC/$t/; done
for i in 1 2 3 4; do waitc; memw; CAND=$PWD/site-f2a-C TMAX=95 node tools/shots.mjs out/jobs-all.json qa/shots-f2aC cand >> out/shots-f2aC.log 2>&1; echo "$(date -u +%T)Z shots C pass $i" >> $L
  [ $(ls qa/shots-f2aC/cand | grep -c '\-t.png') -ge 26 ] && break; done
echo BROWSEDONE >> $L
