#!/bin/bash
# 等内存 ≥2.6GB 再跑（nkscan 自身 <2GB 停、可续跑）；用法：tools/runwait.sh <秒上限> <命令…>
lim=$1; shift; t0=$(date +%s)
while [ $(( $(date +%s) - t0 )) -lt $lim ]; do m=$(awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo); [ $m -ge 2600 ] && break; sleep 5; done
left=$(( lim - ($(date +%s) - t0) )); [ $left -lt 15 ] && { echo "wait-timeout"; exit 0; }
TMAX=$((left-10)) timeout $left "$@"
