cd ${PS_JOINT:?}/spine-f2
while pgrep -f regall.sh > /dev/null; do sleep 10; done
node tools/ascan.mjs site/model/coach-v6j.glb out/poses-c1.json out/c1-base.json
GRP=1 GAIN=1 HOOK=$PWD/tools/hook-oracle.mjs node tools/ascan.mjs site/model/coach-v6j.glb out/poses-c1.json out/c1-g1.json
GRP=1 GAIN=0.5 HOOK=$PWD/tools/hook-oracle.mjs node tools/ascan.mjs site/model/coach-v6j.glb out/poses-c1.json out/c1-g0.5.json
R6=$(cat out/R6.json)
G=0.5 RX="$R6" HOOK=$PWD/tools/hook-relax.mjs node tools/ascan.mjs site/model/coach-v6j.glb out/poses-c1.json out/c1-rg0.5.json 2>/dev/null
G=0 RX="$R6" HOOK=$PWD/tools/hook-relax.mjs node tools/ascan.mjs site/model/coach-v6j.glb out/poses-c1.json out/c1-rg0.json 2>/dev/null
echo CSDONE
