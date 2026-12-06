#!/bin/bash
T=${PS_JOINT:?}/knee-k3; cd $T; source $T/tools/env.sh; export NODE_NO_WARNINGS=1
waitfree; echo "$(date -u +%T)Z shots3 start" >> qa/qab.log
node tools/pshots.mjs build/jobs-offplane.json qa/shots old=$T/../merge-a5f2/site:8982 new=$T/k3b/site:8983 > qa/shots3.log 2>&1
echo "$(date -u +%T)Z shots3 end $? S3DONE" >> qa/qab.log
