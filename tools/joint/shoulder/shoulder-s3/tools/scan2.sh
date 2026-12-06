#!/bin/bash
# tools/scan2.sh <name> <glb> <set: scap|ga|sns|kaige>  → out/<set>-<name>.json
cd ${PS_JOINT:?}/shoulder-s3; [ -f out/$3-$1.json ] || WA=1 WAMODE=sepa NODE_NO_WARNINGS=1 node tools/snsscan.mjs $2 out/poses-$3.json out/$3-$1.json S > out/$3-$1.log 2>&1
