#!/bin/bash
# usage: tools/mini.sh tag（build/<tag>.glb；base = 现网）→ sns 迷你集（SF + 变差姿势）扫描并对比
cd ${PS_JOINT:?}/shoulder-s1; W=../waist-w1; t=$1; G=$W/build/$t.glb; [ $t = base ] && G=../merge-sk2h/site/model/coach-v6j.glb
[ -f $W/out/snsm-$t.json ] || NODE_NO_WARNINGS=1 node tools/snsscan.mjs $G $W/out/poses-sns-mini.json $W/out/snsm-$t.json > /dev/null 2>&1
cd $W; python3 - $t <<'P'
import json,sys; t=sys.argv[1]; a=json.load(open('out/snsm-base.json')); b=json.load(open(f'out/snsm-{t}.json')); w=0; s={}
for pid,r0 in a.items():
  if 'Lu' not in r0 or pid=='REST': continue
  for k in ['n','L','F','F90','Fl','Cr']:
    vb,vn=r0['Lu'][k],b[pid]['Lu'][k]; s[k]=s.get(k,0)+vn-vb
    if vn>vb*1.2+5: w+=1
print(t,'迷你集 Lu 变差',w,'Σ增量',s)
P
