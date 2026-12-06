#!/bin/bash
# 降采样 108 髋扫描（2 进程并行，可续跑）：bash tools/c2-ds.sh <glb> <name>  → qa/c2/ds-<name>.json
source tools/env.sh; G=$1; N=$2; mkdir -p qa/c2
rm -f /tmp/ds-$2-0.json /tmp/ds-$2-1.json
node tools/c2-sweep.mjs $G qa/sweep-poses.json /tmp/ds-$N-0.json ds 100 0/2 > /dev/null &
node tools/c2-sweep.mjs $G qa/sweep-poses.json /tmp/ds-$N-1.json ds 100 1/2 > /dev/null; wait
python3 -c "
import json,sys; a={}
for k in (0,1): a.update(json.load(open('/tmp/ds-$N-%d.json'%k)))
json.dump(a,open('qa/c2/ds-$N.json','w')); print(len(a))"
