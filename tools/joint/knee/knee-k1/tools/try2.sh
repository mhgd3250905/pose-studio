#!/bin/bash
# 简表：tools/try2.sh <name> '<R>' '<extra>'  (flex [40,60,90,120,150], rot [-30,0,30])
k=$1; NL=1 tools/try.sh $k "$2" "${4:-[40,60,90,120,150]}" ",\"rot\":${5:-[-30,0,30]}$3" >/dev/null 2>&1; echo "== $k"; python3 tools/kcmp.py out/knee-base.json build/exp/knee-h0-$k.json | grep "全部\|屈135\|屈150\|变差项"
