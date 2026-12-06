#!/bin/bash
# 推进一步：按顺序找第一个没扫完的 (set, tag) 跑一轮 scanchg（每轮 ≤ ~115 s）
cd ${PS_JOINT:?}/twist-audit
for s in nkyaw3 yawscan2 neck full; do n=$(tr ',' '\n' < out/chg-$s.txt | grep -c .); for t in base:../st1.glb nt2:../nt2.glb; do tag=${t%%:*}; g=${t#*:}
  have=$(python3 -c "import json,os;f='out/$s-$tag.json';print(len([k for k in json.load(open(f)) if k!='REST']) if os.path.exists(f) else 0)")
  if [ $have -lt $n ]; then echo "run $s $tag ($have/$n)"; tools/scanchg.sh $s $tag $g >/dev/null 2>&1; have=$(python3 -c "import json;print(len([k for k in json.load(open('out/$s-$tag.json')) if k!='REST']))"); echo "  → $have/$n"; exit 0; fi; done; done; echo ALLDONE
