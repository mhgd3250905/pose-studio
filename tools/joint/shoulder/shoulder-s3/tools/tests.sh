#!/bin/bash
# jointr3 → jointr1（站点 site-s3，单浏览器，端口 8966）；输出 qa/tests/*.log
V=${PS_JOINT:?}; T=$V/shoulder-s3; O=$T/qa/tests
source ${PS_V4TEST:?}/env.sh; export CHROMIUM_PATH=${PS_CHROME:?}
cd ${PS_REPO:?}
PORT=8966 node tests/jointr3.mjs $T/site-s3 $O/jointr3 > $O/jointr3.log 2>&1
PORT=8966 node tests/jointr1.mjs $T/site-s3 $O/jointr1 > $O/jointr1.log 2>&1
echo DONE > $O/done.log
