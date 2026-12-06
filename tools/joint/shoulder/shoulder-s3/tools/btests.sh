#!/bin/bash
cd ${PS_JOINT:?}/shoulder-s3; source tools/penv.sh; export CHROMIUM_PATH=$CHROME; T=$PWD; O=$T/qa/tests-r; mkdir -p $O
IDS=$(python3 -c "import json;print(','.join(p['id'] for p in json.load(open('out/poses-page-r.json'))))")
WA=1 WAMODE=sepa node tools/pagecheck.mjs $T/site-s3r 0 out/poses-page-r.json $IDS 8966 > qa/pagecheck-s3d.txt 2>&1
WA=1 WAMODE=sepa node merge-s3w2/tools/pagecheck.mjs $T/merge-s3w2/site 0 out/poses-page-r.json $IDS 8966 > merge-s3w2/qa/pagecheck-m.txt 2>&1
node tools/pageseam.mjs $T/site-s3r 8966 > qa/pageseam-s3d.txt 2>&1
node merge-s3w2/tools/pageseam.mjs $T/merge-s3w2/site 8966 > merge-s3w2/qa/pageseam-m.txt 2>&1
PORT=8966 node tools/shots.mjs $T/site-s3r out/jobs-cmp.json qa/cmp/s3r > qa/shots-s3r.log 2>&1
PORT=8966 node tools/shots.mjs $T/merge-s3w2/site out/jobs-cmp.json qa/cmp/m > qa/shots-m.log 2>&1
cd ${PS_REPO:?}
for s in s3r:$T/site-s3r m:$T/merge-s3w2/site; do n=${s%%:*}; d=${s#*:}; PORT=8966 node tests/jointr3.mjs $d $O/jointr3-$n > $O/jointr3-$n.log 2>&1; PORT=8966 node tests/jointr1.mjs $d $O/jointr1-$n > $O/jointr1-$n.log 2>&1; done
echo DONE > $O/done.log
