#!/bin/bash
# 续跑：bash tools/run.sh <tag> <STW|0> <posesfile> <outfile>  —— 单进程、nice 19、TMAX 100 s/次，内存 <2 GB 暂停
cd ${PS_JOINT:?}/spine-twist; export NODE_NO_WARNINGS=1 WA=1 WAMODE=sepa
while [ $(awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo) -lt 2048 ]; do sleep 20; done
STW=$2 TMAX=80 timeout 118 nice -n 19 node tools/snsscan.mjs site/model/coach-v6j.glb $3 $4
