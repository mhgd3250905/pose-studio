#!/bin/bash
# 收尾：等 pagecheck 进程结束 → SIGCONT 自己的扫描、rm busy、记日志
W=${PS_JOINT:?}/twist-fix2; cd $W
while pgrep -f "node tools/pagecheck.mjs" >/dev/null; do sleep 5; done
echo "exit(after) " >> qa/pagecheck-nt2.txt; cp -u /tmp/tf2/twist-fix2/qa/* qa/ 2>/dev/null
for p in $(pgrep -f "node tools/(auditscan|nkscan|tprof|snsscan|vdiff).mjs"); do kill -CONT $p; done; for p in $(pgrep -f "timeout .* node tools/"); do kill -CONT $p; done
rm -f /tmp/pose-browser-test.busy; echo "$(date -u +%H:%M:%SZ) pb pagecheck 结束 $(grep -c . qa/pagecheck-nt2.txt) 行；CONT + rm busy；PBDONE" >> progress.txt
