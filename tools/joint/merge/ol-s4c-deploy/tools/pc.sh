#!/bin/bash
# ol-s4c-deploy 页面=CPU 抽查（REST 首 + STAND、S-x0-y-135-z0、S-KAIGE），单浏览器端口 8981（由 bg.sh 调用：等无 chrome、内存≥2GB、busy 标记）
D=${PS_JOINT:?}/ol-s4c-deploy; cd $D
WA=1 NODE_NO_WARNINGS=1 node tools/pagecheck.mjs site 1 build/poses-page.json REST,STAND,S-x0-y-135-z0,S-KAIGE 8981 > qa/pagecheck.txt 2>&1; echo "exit $?" >> qa/pagecheck.txt
