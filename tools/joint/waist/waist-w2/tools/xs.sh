#!/bin/bash
cd ${PS_JOINT:?}/waist-w2; TMAX=${TMAX:-100} NODE_NO_WARNINGS=1 node tools/xscan.mjs build/$1.glb out/${2:-poses-x.json} out/${3:-x}-$1.json 2>>out/scan-err.txt
