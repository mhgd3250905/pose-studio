#!/bin/bash
# 后台串行：bash tools/chain.sh "<tag>:<STW>:<poses>:<out>" ...（单进程 nice 19；内存 <2 GB 暂停；进度写 progress.txt）
cd ${PS_JOINT:?}/spine-twist; export NODE_NO_WARNINGS=1 WA=1 WAMODE=sepa REGS=Lu,Th
for job in "$@"; do IFS=: read tag stw pf of <<< "$job"; s=$(date +%s)
  while [ $(awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo) -lt 2048 ]; do sleep 20; done
  STW=$stw nice -n 19 node tools/snsscan.mjs site/model/coach-v6j.glb $pf $of > /dev/null 2>&1
  echo "$(date -u +%H:%M:%SZ) chain $tag $(basename $of) $(( $(date +%s)-s ))s n=$(python3 -c "import json;print(len(json.load(open('$of'))))")" >> progress.txt; done
echo "$(date -u +%H:%M:%SZ) CHAINDONE $*" >> progress.txt
