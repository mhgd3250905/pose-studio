#!/bin/bash
# 网格扫描：tools/gsc.sh <tag> <glb> [poses=out/poses-grid.json]
cd ${PS_JOINT:?}/shoulder-s2; PF=${3:-out/poses-grid.json}; OUT=out/g-$1-$(basename $PF .json).json; [ -f $OUT ] || NODE_NO_WARNINGS=1 node tools/snsscan.mjs $2 $PF $OUT S > /dev/null; echo $OUT
