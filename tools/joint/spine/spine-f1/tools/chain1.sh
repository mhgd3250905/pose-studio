cd ${PS_JOINT:?}/spine-f1
while ! grep -q REGF1H out/f1h.log; do sleep 10; done
bash tools/f1i.sh
