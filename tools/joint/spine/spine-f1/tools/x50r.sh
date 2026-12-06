cd ${PS_JOINT:?}/spine-f1
B='"band":[0.82,0.05,1.10,0.05],"r0":0.3,"r1":0.8,"dil":2,"pushSm":3,"pushStep":0.002,"pushLap":3,"lam":0.5'
G=0.75 RX="{$B,\"K\":10,\"pushR\":0,\"pushAfter\":4,\"infl\":{\"it\":15,\"rT\":0.4,\"step\":0.001}}" HOOK=$PWD/tools/hook-relax.mjs node tools/ascan.mjs site/model/coach-v6j.glb out/poses-x50b.json out/x50r5.json
G=0.75 RX="{$B,\"K\":10,\"pushR\":0,\"pushAfter\":6,\"infl\":{\"it\":10,\"rT\":0.3,\"step\":0.001}}" HOOK=$PWD/tools/hook-relax.mjs node tools/ascan.mjs site/model/coach-v6j.glb out/poses-x50b.json out/x50r6.json
G=0.5 RX="{$B,\"K\":10,\"pushR\":0,\"pushAfter\":6,\"infl\":{\"it\":10,\"rT\":0.3,\"step\":0.001}}" HOOK=$PWD/tools/hook-relax.mjs node tools/ascan.mjs site/model/coach-v6j.glb out/poses-x50b.json out/x50r7.json
echo RDONE
