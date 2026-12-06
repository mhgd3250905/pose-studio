cd ${PS_JOINT:?}/spine-f2; export NODE_NO_WARNINGS=1

for t in base f2a-A f2a-C; do G=$t/coach-v6j.glb; [ $t = base ] && G=build/base-098b646d.glb; s=$(date +%s)
 while [ $(awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo) -lt 2048 ]; do sleep 30; done
 WA=1 WAMODE=sepa node tools/snsscan.mjs $G out/poses-s276.json out/s276-$t.json > out/s276-$t.log 2>&1
 echo "$(date -u +%T)Z s276 $t $(( $(date +%s)-s ))s" >> out/builds.log; done
echo CHAINC2 >> out/builds.log
