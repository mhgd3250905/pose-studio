#!/bin/bash
# 一段续跑（单 node 进程：flock 互斥，已有一段在跑就直接退出；node 自身套 timeout 防孤儿）：bash tools/seg.sh <glb> <poses> <out> [GEO]
# 中间结果放本地 /tmp（工作区 juicefs 属性缓存 30 s，紧接着读会读到旧文件），完成后拷回 <out>
exec 9>/tmp/h1seg.lock; flock -n 9 || { echo "busy"; exit 0; }
T=/tmp/h1seg-$(basename $3); [ -f $T ] || { [ -f $3 ] && cp $3 $T; }
r=$(NODE_NO_WARNINGS=1 GEO=$4 RESUME=1 BUD=${BUD:-60} timeout -s KILL 100 node tools/dscan.mjs $1 $2 $T 2>&1 | tail -1); cp $T $3; echo "$(date +%T) $r"
