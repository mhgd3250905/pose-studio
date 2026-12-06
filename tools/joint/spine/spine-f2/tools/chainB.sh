cd ${PS_JOINT:?}/spine-f2
while ! grep -q CHAINA out/builds.log; do sleep 10; done
bash tools/b.sh f2b2
bash tools/reg2.sh f2b2
bash tools/reg2.sh f2a-C
echo CHAINB >> out/builds.log
