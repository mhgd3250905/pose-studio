#!/bin/bash
# merge-r3 入库准备：bash tools/prep-repo.sh <部署号前8位>
# 1) 收集本轮 5 个目录 + merge-r3 的可复用 tools（7d14a98 同规则）→ stage/joint，路径改环境变量（pose-archive/rewrite.py）
# 2) 脱敏：*.py 里写死的账号 ID 改读 CF_ACCOUNT_ID
# 3) 同步到仓库：site/（不删）、tests/rom.mjs + fixtures、tools/joint/<部位>/<目录>、deploy/md5/<id>-r3m.MD5SUMS
set -euo pipefail
ID=${1:?deploy id}
V=${PS_JOINT:?}; M=$V/merge-r3; R=${PS_REPO:?}
cd $M
rm -rf stage/joint; nice -n 19 python3 tools/collect-r3.py stage/joint
nice -n 19 python3 ${PS_WORK:?}/pose-archive/rewrite.py stage/joint tools/part-r3.json
# 写死的 32 位十六进制账号 ID（A="…"）改读环境变量 CF_ACCOUNT_ID
for f in $(grep -rlE 'A="[0-9a-f]{32}"' stage/joint --include=*.py || true); do
  python3 - "$f" <<'PY'
import sys,re
p=sys.argv[1]; s=open(p).read()
s=re.sub(r'A="[0-9a-f]{32}"','A=os.environ["CF_ACCOUNT_ID"]',s)
if not re.search(r'^import os\b|^import .*\bos\b',s,re.M): s='import os\n'+s
open(p,'w').write(s)
PY
done
# 站点：只增/改，不删
cp -r --no-preserve=links snap/site-final/. $R/site/
# 测试
cp $V/rom-r2/tests/rom.mjs $R/tests/rom.mjs
cp $V/rom-r2/tests/fixtures/rom-conflicts.json $R/tests/fixtures/rom-conflicts.json
cmp -s $V/rom-r2/tests/fixtures/kaige-airchair-a-01.txt $R/tests/fixtures/kaige-airchair-a-01.txt || cp $V/rom-r2/tests/fixtures/kaige-airchair-a-01.txt $R/tests/fixtures/
# 工具
for part in $(ls stage/joint); do mkdir -p $R/tools/joint/$part; cp -r stage/joint/$part/. $R/tools/joint/$part/; done
# 部署清单
cp snap/site-final.MD5SUMS $R/deploy/md5/$ID-r3m.MD5SUMS
(cd $R/site && md5sum -c --quiet $R/deploy/md5/$ID-r3m.MD5SUMS) && echo "repo site = snap MD5SUMS OK"
