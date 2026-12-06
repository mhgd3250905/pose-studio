#!/bin/bash
# tools/ev.sh <tag> '<shape json>'：建 glb（build/ev-<tag>.glb）→ 7 姿势肩区扫描对比 base + 站姿轮廓尖点 + CPU 描边种子
cd ${PS_JOINT:?}/armpit-a5; T=$1
python3 -c "import json,sys; p={'prims':[1],'pose':'out/pose-stand.json','shape':json.loads(sys.argv[1])}; json.dump(p,open('build/ev-$T.json','w'))" "$2"
WA=1 WAMODE=sepa NODE_NO_WARNINGS=1 node tools/sa-corr.mjs build/base.glb build/ev-$T.json build/ev-$T.glb build/ev-$T-rep.json | python3 -c "import json,sys;d=json.load(sys.stdin);print('dmax',d['shape']['dmaxMm'],'nPos',d['shape']['nPos'])"
[ -f out/chg-evbase.json ] || WA=1 WAMODE=sepa NODE_NO_WARNINGS=1 node tools/snsscan.mjs build/base.glb out/poses-ev.json out/chg-evbase.json S > /dev/null 2>&1
rm -f out/chg-ev-$T.json; WA=1 WAMODE=sepa NODE_NO_WARNINGS=1 node tools/snsscan.mjs build/ev-$T.glb out/poses-ev.json out/chg-ev-$T.json S > /dev/null 2>&1
python3 tools/ccmp.py evbase ev-$T | head -1; python3 tools/ccmp.py evbase ev-$T | sed -n 2p
NODE_NO_WARNINGS=1 node tools/rsim.mjs build/base.glb out/standn-base.bin out/standn-base.nbin "$2" out/stand-ev$T > /dev/null; cp out/stand-base.json out/stand-ev$T.json
node tools/contour.mjs build/base.glb 0 stand-ev$T > out/cont-ev$T.json; node tools/contour.mjs build/base.glb 25 stand-ev$T > out/cont25-ev$T.json
for v in 0 25 m0 m25; do NBIN=out/stand-ev$T.nbin NODE_NO_WARNINGS=1 node tools/ssol.mjs build/base.glb out/stand-ev$T.bin $v qa/t-ev$T-$v 230,330,120,200 > /dev/null; done; python3 tools/qsum.py ev$T
python3 tools/zsheet.py qa/zt-ev$T.png 220,110,340,250 1.8 qa/t-ev$T-0.png "$T L0" qa/t-ev$T-25.png "L25" qa/t-ev$T-m0.png "R0" qa/t-ev$T-m25.png "R25"
echo "$(date -u +%TZ) ev $T $2" >> progress.txt
