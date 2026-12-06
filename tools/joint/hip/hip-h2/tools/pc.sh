#!/bin/bash
D=${PS_JOINT:?}/merge-a5f2; cd $D; source tools/env.sh; waitfree
ids=$(python3 -c "import json;print(','.join(p['id'] for p in json.load(open('build/poses-page.json'))))")
WA=1 NODE_NO_WARNINGS=1 node tools/pagecheck.mjs site 1 build/poses-page.json $ids 8971 > qa/pagecheck.txt 2>&1; echo "exit $?" >> qa/pagecheck.txt
