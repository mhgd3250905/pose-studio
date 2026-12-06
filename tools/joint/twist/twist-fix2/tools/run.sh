#!/bin/bash
# 本地镜像运行（juicefs 上 import 太慢）：tools/run.sh <tool.mjs> args...（cwd = /tmp/tf2/twist-fix2；out/*.json 结束后拷回）。nice 19，内存 <2 GB 等待。
V=${PS_JOINT:?}; W=$V/twist-fix2; R=/tmp/tf2/twist-fix2
[ -d /tmp/ta/st/node_modules/three ] || { echo "缺 /tmp/ta/st/node_modules/three"; mkdir -p /tmp/ta/st/node_modules; cp -rL ${PS_NODE_MODULES:?}/three /tmp/ta/st/node_modules/; }
mkdir -p $R/out $R/qa /tmp/tf2/glb; for d in lib src site tools; do mkdir -p $R/$d; cp $W/$d/* $R/$d/ 2>/dev/null; done; ln -sfn . $R/cpu; ln -sfn /tmp/ta/st/node_modules $R/node_modules
cp -u $W/out/*.json $W/out/*.txt $R/out/ 2>/dev/null
while [ $(awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo) -lt 2048 ]; do sleep 20; done
cd $R; T=$1; shift; export NODE_NO_WARNINGS=1; timeout ${TMO:-110} nice -n 19 node $NODE_OPTS tools/$T "$@"; rc=$?; cp -u $R/out/*.json $W/out/ 2>/dev/null; cp -r $R/qa/. $W/qa/ 2>/dev/null; exit $rc
