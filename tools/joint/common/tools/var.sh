#!/bin/bash
# r3h 变体：bash tools/var.sh <name> '<json patch for hip>'  → build/var/p-<name>.json, raw-<name>.glb, qa/sweep/ds-<name>.json
set -e; cd "$(dirname "$0")/.."; n=$1
python3 -c "
import json,sys;p=json.load(open('build/var/p-g2.json'));p['hip'].update(json.loads(sys.argv[1]));json.dump(p,open('build/var/p-$n.json','w'))" "$2"
node tools/build-v7.mjs build/var/raw-$n.glb build/var/p-$n.json >/dev/null
for i in 1 2 3; do node tools/sweep3.mjs build/var/raw-$n.glb qa/sweep-poses.json qa/sweep/ds-$n.json ds 50 | tail -1; done
