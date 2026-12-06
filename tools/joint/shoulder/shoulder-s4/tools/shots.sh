#!/bin/bash
# 同机位出图：线上(merge-a5f2/site) / s4a / s4b / s4c，端口 8982–8985（已存在的图跳过）
D=${PS_JOINT:?}/shoulder-s4; cd $D; source tools/env.sh; waitfree
NODE_NO_WARNINGS=1 node tools/pshots.mjs out/jobs-shots.json qa/shots base=../merge-a5f2/site:8982 s4a=site-s4a:8983 s4b=site-s4b:8984 s4c=site-s4c:8985 >> qa/shots.log 2>&1; echo "exit $?" >> qa/shots.log
