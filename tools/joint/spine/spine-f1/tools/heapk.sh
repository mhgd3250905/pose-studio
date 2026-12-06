cd ${PS_JOINT:?}/spine-f1; source tools/penv.sh
V=${PS_JOINT:?}
SITE=$V/seam-shoe-deploy/site OUT=$V/spine-f1/qa/heap-base bash tools/run.sh heap
SITE=$V/spine-f1/site OUT=$V/spine-f1/qa/heap-f1k bash tools/run.sh heap
echo HEAPDONE >> out/f1k.log
