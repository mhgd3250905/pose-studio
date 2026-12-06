#!/bin/bash
# 深屈小外展子集（24 姿势）快速评估：bash tools/vdeep.sh <name> '<hip json patch，基于 p-h19>'
set -e; cd "$(dirname "$0")/.."; n=$1
python3 -c "
import json,sys;p=json.load(open('build/var/p-h19.json'));p['hip'].update(json.loads(sys.argv[1]));json.dump(p,open('build/var/p-$n.json','w'))" "$2"
node tools/build-v7.mjs build/var/raw-$n.glb build/var/p-$n.json >/dev/null
node tools/sweep3.mjs build/var/raw-$n.glb qa/deep-poses.json qa/sweep/deep-$n.json all 50 | tail -1
python3 - $n <<'P'
import json,sys
n=sys.argv[1]; v=json.load(open('qa/sweep/deep-v5.json')); d=json.load(open(f'qa/sweep/deep-{n}.json')); ids=list(v)
print(n, 'L mean/max', round(sum(d[i]['hipL'] for i in ids)/24), max(d[i]['hipL'] for i in ids), 'F mean/max', round(sum(d[i]['hipF'] for i in ids)/24), max(d[i]['hipF'] for i in ids), 'worse', sum(any(d[i][k]>1.2*v[i][k]+5 for k in ('hipL','hipF')) for i in ids))
P
