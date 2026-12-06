#!/bin/bash
# 本地镜像运行（juicefs 上 import 太慢）：tools/run.sh <tool.mjs> args...（cwd = /tmp/ta/twist-audit；输出 out/*.json 结束后拷回）
# 镜像缺了就重建：/tmp/ta/st1.glb（spine-twist/st1）、/tmp/ta/nt2.glb（nt2/）、/tmp/ta/st/node_modules/three、/tmp/ta/st/{lib,src,site,tools}
V=${PS_JOINT:?}; W=$V/twist-audit; R=/tmp/ta/twist-audit; S=$V/spine-twist
[ -f /tmp/ta/st1.glb ] || cp $S/st1/coach-v6j.glb /tmp/ta/st1.glb
[ -f /tmp/ta/nt2.glb ] || cp $W/nt2/coach-v6j.glb /tmp/ta/nt2.glb 2>/dev/null
if [ ! -d /tmp/ta/st/node_modules/three ]; then mkdir -p /tmp/ta/st/node_modules /tmp/ta/st/site /tmp/ta/st/tools; cp -r $S/lib $S/src /tmp/ta/st/; cp $S/site-base/*.js /tmp/ta/st/site/; cp -rL ${PS_NODE_MODULES:?}/three /tmp/ta/st/node_modules/; cp $S/tools/{stprof.mjs,snsscan.mjs} /tmp/ta/st/tools/; ln -sfn st /tmp/ta/spine-twist; fi
mkdir -p $R/out $R/tools $R/cpu $R/nt2/src; cp $W/tools/*.mjs $R/tools/; cp -r $W/cpu/. $R/cpu/; cp $W/nt2/src/* $R/nt2/src/ 2>/dev/null; ln -sfn /tmp/ta/st/node_modules $R/node_modules
for f in $W/out/*.json; do [ -e $R/out/$(basename $f) ] || cp $f $R/out/; done
cd $R; T=$1; shift; timeout ${TMO:-112} nice -19 node tools/$T "$@"; rc=$?; cp $R/out/*.json $W/out/ 2>/dev/null; exit $rc
