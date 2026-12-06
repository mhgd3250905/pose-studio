#!/bin/bash
T=${PS_JOINT:?}/knee-k3; cd $T; source $T/tools/env.sh; export NODE_NO_WARNINGS=1
waitfree; echo "$(date -u +%T)Z shots2 start" >> qa/qa.log
node tools/pshots.mjs build/jobs-compare.json qa/shots old=$T/../merge-a5f2/site:8982 new=$T/k3a/site:8983 > qa/shots2.log 2>&1
echo "$(date -u +%T)Z shots2 end $? S2DONE" >> qa/qa.log
