#!/bin/bash
# 浏览器段（nt2 页面=CPU）：/tmp/pose-browser-test.busy 不存在 + 无其他 chrome + 内存 ≥2GB 才开始；暂停（SIGSTOP）自己的扫描进程，用完 rm busy、SIGCONT
W=${PS_JOINT:?}/twist-fix2; cd $W; source ../merge-a5f2/tools/env.sh
lg() { echo "$(date -u +%H:%M:%SZ) pb $1" >> progress.txt; }
[ -e /tmp/pose-browser-test.busy ] && { lg "busy 存在，不跑"; exit 1; }; pgrep -x chrome >/dev/null && { lg "有别的 chrome，不跑"; exit 1; }
touch /tmp/pose-browser-test.busy; echo $$ > /tmp/tf2-pb.pid; lg "busy acquired"
MY=$(pgrep -f "node tools/(auditscan|nkscan|tprof|snsscan|vdiff).mjs" | tr '\n' ' '); [ -n "$MY" ] && kill -STOP $MY
( WA=1 WAMODE=sepa TMO=600 bash tools/run.sh pagecheck.mjs $W/../twist-audit/site-nt2 1 out/poses-pc-nt2.json ${IDS:-REST,n45,n60,n45h-15,h45-same,n30,n-45,n45-nod15-same,n45h45-same,STAND} 8994 > qa/pagecheck-nt2.txt 2>&1; echo "exit $?" >> qa/pagecheck-nt2.txt )
lg "pagecheck nt2 $(tail -1 qa/pagecheck-nt2.txt)"
[ -n "$MY" ] && kill -CONT $MY; rm -f /tmp/pose-browser-test.busy; lg PBDONE
