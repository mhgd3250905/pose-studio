#!/bin/bash
# merge-r3 页面 = CPU：用 twist-fix2 的 pagecheck.mjs + lib/rig.mjs（/tmp/tf2 本地镜像，只读用，不回拷），站点 = merge-r3/site。
# bash tools/pc.sh <poses.json（twist-fix2/out 下文件名）> <ids> <out.txt> [port]
# 规则：/tmp/pose-browser-test.busy 不存在 + 无别的 chrome + 内存 ≥ 2 GB 才开始；touch busy，结束（含异常）rm；nice 19。
V=${PS_JOINT:?}; W=$V/twist-fix2; M=$V/merge-r3; R=/tmp/tf2/twist-fix2
source $V/merge-a5f2/tools/env.sh
while [ -e /tmp/pose-browser-test.busy ]; do sleep 15; done; waitfree
touch /tmp/pose-browser-test.busy; trap 'rm -f /tmp/pose-browser-test.busy' EXIT
[ -d /tmp/ta/st/node_modules/three ] || { mkdir -p /tmp/ta/st/node_modules; cp -rL ${PS_NODE_MODULES:?}/three /tmp/ta/st/node_modules/; }
mkdir -p $R/out; for d in lib src tools; do mkdir -p $R/$d; cp $W/$d/* $R/$d/ 2>/dev/null; done; ln -sfn . $R/cpu; ln -sfn /tmp/ta/st/node_modules $R/node_modules; cp $W/out/$1 $R/out/
OUTF=$(readlink -f $3); cd $R; export NODE_NO_WARNINGS=1 WA=1 WAMODE=sepa
timeout 900 nice -n 19 node tools/pagecheck.mjs $M/site 1 out/$1 $2 ${4:-8995} > $OUTF 2>&1; echo "exit $?" >> $OUTF
