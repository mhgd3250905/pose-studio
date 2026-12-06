cd ${PS_JOINT:?}/spine-f1
for v in "1 0" "1 0.5" "0.5 1" "0.75 0.5" "0.5 0.5" "0 1"; do set -- $v; GRP=1 GAIN1=$1 GAIN2=$2 HOOK=$PWD/tools/hook-oracle.mjs node tools/ascan.mjs site/model/coach-v6j.glb out/poses-x50.json out/x50-$1-$2.json; done; echo X50DONE
