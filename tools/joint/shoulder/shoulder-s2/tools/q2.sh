#!/bin/bash
cd ${PS_JOINT:?}/shoulder-s2; for t in "$@"; do G=build/$t.glb; [ -f $G ] || G=$t; rm -f out/q2-$t.json; NODE_NO_WARNINGS=1 node tools/snsscan.mjs $G out/poses-q2.json out/q2-$t.json S > /dev/null
python3 - $t <<'P'
import json,sys
t=sys.argv[1]; R=json.load(open(f'out/q2-{t}.json'))
print(t,' '.join(f"{pid[:16]}{s[-1]}:{v[s]['L']}/{v[s]['n']}/{v[s]['Fl']}/{v[s]['Cr']}" for pid,v in R.items() if pid!='REST' for s in ('ShL','ShR')))
P
done
