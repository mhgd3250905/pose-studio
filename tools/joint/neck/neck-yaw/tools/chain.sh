#!/bin/bash
# tools/chain.sh "<tag> <nktw> <poses>" ... 依次跑
cd ${PS_JOINT:?}/neck-yaw
for job in "$@"; do set -- $job; while [ $(awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo) -lt 2048 ]; do echo "$(date -u +%TZ) 内存<2GB 等待" >> progress.txt; sleep 30; done; tools/scan.sh $1 $2 $3; done
