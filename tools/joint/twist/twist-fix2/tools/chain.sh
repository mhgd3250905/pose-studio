#!/bin/bash
# 后台串行：bash tools/chain.sh "<tag>|<ENV赋值…>|<tool.mjs>|<args…>" ...（单进程 nice 19；内存 <2 GB 等待；每步写 progress.txt；touch out/STOP 可在步间停）
W=${PS_JOINT:?}/twist-fix2; cd $W
for job in "$@"; do IFS='|' read tag envs tool args <<< "$job"; [ -f out/STOP ] && { echo "$(date -u +%H:%M:%SZ) chain STOP 在 $tag 前" >> progress.txt; exit 0; }
  s=$(date +%s); ( export $envs; TMO=${TMO:-3000} bash tools/run.sh $tool $args > out/log-$tag.txt 2>&1 ); rc=$?
  echo "$(date -u +%H:%M:%SZ) chain $tag rc=$rc $(( $(date +%s)-s ))s $(tail -1 out/log-$tag.txt | cut -c1-150)" >> progress.txt; done
echo "$(date -u +%H:%M:%SZ) CHAINDONE $(for j in "$@"; do echo -n "${j%%|*} "; done)" >> progress.txt
