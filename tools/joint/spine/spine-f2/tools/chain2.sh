cd ${PS_JOINT:?}/spine-f2; source tools/penv.sh
while ! grep -q HEAPDONE out/f1k.log; do sleep 10; done
for i in 1 2 3 4 5 6 7 8; do TMAX=600 node tools/shots.mjs out/jobs-shots.json qa/shots-f1k base cand v5 >> out/shots-f1k.log 2>&1; n=$(ls qa/shots-f1k/*/*-t.png 2>/dev/null | wc -l); [ $n -ge 30 ] && break; done
echo SHOTSDONE >> out/f1k.log
OUT=${PS_JOINT:?}/spine-f2/qa/tests-f1k bash tools/run.sh
echo TESTSDONE >> out/f1k.log
