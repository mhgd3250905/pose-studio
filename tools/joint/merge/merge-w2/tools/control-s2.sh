#!/bin/bash
# 对照：full.mjs 测现网 merge-s2/site（只读），输出到 merge-w2/qa/control-s2/
V=${PS_JOINT:?}; S=$V/merge-s2/site; O=$V/merge-w2/qa/control-s2; mkdir -p $O
source ${PS_V4TEST:?}/env.sh; export CHROMIUM_PATH=${PS_CHROME:?}
cd ${PS_REPO:?}
for p in 8961 8962 8960; do python3 -c "import socket;s=socket.socket();s.bind(('127.0.0.1',$p))" 2>/dev/null && break; done
echo "$(date +%T) start port $p load $(cut -d' ' -f1 /proc/loadavg)" > $O/progress.log
PORT=$p node tests/full.mjs $S $O/full > $O/full.log 2>&1; echo "$(date +%T) end exit $?" >> $O/progress.log
