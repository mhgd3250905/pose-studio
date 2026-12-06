cd ${PS_JOINT:?}/spine-f2
R6='{"band":[0.82,0.05,1.10,0.05],"r0":0.3,"r1":0.8,"dil":2,"pushSm":3,"pushStep":0.002,"pushLap":3,"lam":0.5,"K":10,"pushR":0,"pushAfter":6,"infl":{"it":10,"rT":0.3,"step":0.001}}'
echo "$R6" > out/R6.json
for g in 0 0.5 1; do G=$g RX="$R6" HOOK=$PWD/tools/hook-relax.mjs node tools/ascan.mjs site/model/coach-v6j.glb out/poses-n1.json out/rs-g$g.json 2>/dev/null; done
echo RSDONE
