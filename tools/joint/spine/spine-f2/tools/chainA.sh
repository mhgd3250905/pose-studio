cd ${PS_JOINT:?}/spine-f2
while ! grep -q ST3DONE out/builds.log; do sleep 10; done
bash tools/b.sh f2b
bash tools/reg2.sh f2a-A
bash tools/reg2.sh f2b
echo CHAINA >> out/builds.log
