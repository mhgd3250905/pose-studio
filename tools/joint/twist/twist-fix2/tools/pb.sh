#!/bin/bash
# 浏览器段（通用）：bash tools/pb.sh <site目录> <poses.json> <ids> <out.txt> [port]
# /tmp/pose-browser-test.busy 不存在且无别的 chrome 才开始；touch busy；暂停（SIGSTOP）自己的 CPU 扫描；结束（含异常）一定 SIGCONT + rm busy。
W=${PS_JOINT:?}/twist-fix2; cd $W; source ../merge-a5f2/tools/env.sh
lg() { echo "$(date -u +%H:%M:%SZ) pb $1" >> progress.txt; }
[ -e /tmp/pose-browser-test.busy ] && { lg "busy 存在，不跑 $4"; exit 1; }; pgrep -x chrome >/dev/null && { lg "有别的 chrome，不跑 $4"; exit 1; }
touch /tmp/pose-browser-test.busy; MY=$(pgrep -f "node tools/(auditscan|nkscan|tprof|snsscan|vdiff).mjs" | tr '\n' ' ')
cleanup() { [ -n "$MY" ] && kill -CONT $MY 2>/dev/null; rm -f /tmp/pose-browser-test.busy; lg "PBDONE $4（CONT + rm busy）"; }; trap cleanup EXIT
[ -n "$MY" ] && kill -STOP $MY; lg "busy acquired $4（暂停 $MY）"
WA=1 WAMODE=sepa TMO=900 bash tools/run.sh pagecheck.mjs $1 1 $2 $3 ${5:-8995} > $4 2>&1; echo "exit $?" >> $4
