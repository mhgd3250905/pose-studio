#!/bin/bash
V=${PS_JOINT:?}; T=$V/merge-w2; O=$T/qa/fps.log
source ${PS_V4TEST:?}/env.sh; export CHROMIUM_PATH=${PS_CHROME:?}
cd ${PS_REPO:?}
for r in s2:$V/merge-s2/site w2:$T/site s2:$V/merge-s2/site w2:$T/site; do node $T/tools/fps.mjs ${r#*:} 8961 ${r%%:*} >> $O 2>&1; done
echo FPSDONE >> $O
