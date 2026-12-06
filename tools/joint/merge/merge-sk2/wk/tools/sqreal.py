# 「真实损失」：候选截面 < min(1, k1b) − 0.02（k1b >1 的部分是穿模/过度补宽造成的虚胖，不计）
import json,sys
B=json.load(open(sys.argv[1]));C=json.load(open(sys.argv[2])); ST=['大腿0.3','大腿0.4','大腿0.5','大腿0.6','大腿0.7','小腿0.3','小腿0.4','小腿0.5','小腿0.6','小腿0.7']
out={}
for k in C:
  if k=='REST':continue
  kn=C[k]['A']['knee']
  for S in 'LR':
    for i,(x,y) in enumerate(zip(B[k][S]['sec'],C[k][S]['sec'])):
      if y < min(1,x)-0.02: out.setdefault(kn,[]).append(f"{k[2:]}{S} {ST[i]} {x:.3f}→{y:.3f}")
for kn in sorted(out): print(f"屈{kn}: {len(out[kn])} 项；最差", sorted(out[kn], key=lambda s: float(s.split('→')[1]))[:4])
