#!/bin/bash
cd ${PS_JOINT:?}/shoulder-s3; source tools/penv.sh; export CHROMIUM_PATH=$CHROME; V=..
S="s2=$V/merge-s2/site w2=$V/merge-w2/site m=$PWD/merge-s3w2/site w2nn=$PWD/perf/w2-nonorm s3r=$PWD/site-s3r mnn=$PWD/perf/m-nonorm"
R="s2=$V/merge-s2/site w2=$V/merge-w2/site m=$PWD/merge-s3w2/site w2nn=$PWD/perf/w2-nonorm mnn=$PWD/perf/m-nonorm"
rm -f qa/perf.jsonl; cd ${PS_REPO:?}/tests/..; cd ${PS_JOINT:?}/shoulder-s3
node tools/perf.mjs 8966 $S > qa/perf.log 2>&1; node tools/perf.mjs 8966 $R >> qa/perf.log 2>&1; echo DONE >> qa/perf.log
