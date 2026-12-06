import json
R=json.load(open('qa/metrics.json'))
rows=[('ref1-kaige-airchair-a-01','lShoulder','参考图1 同款（左肩胛 79°+举臂）'),('ref1-kaige-airchair-a-01','rShoulder','参考图1 同款（撑地右肩）'),('bboy-airchair-a','lShoulder','air chair A 左肩'),('bboy-handstand','lShoulder','双手倒立 左肩'),('fit-overhead','lShoulder','举手过头 左肩'),('fit-stand','lShoulder','站姿 左肩'),('fit-lateral-raise','lShoulder','侧平举 左肩'),
('ref2-hip-highleg','lHip','参考图2 同类（高抬腿 屈髋122°）'),('ref2-hip-highleg','rHip','参考图2 同类（屈膝腿）'),('ref1-kaige-airchair-a-01','lHip','参考图1 宽分腿 左髋'),('ref2c-tuck','lHip','团身 屈髋140°'),('ref2b-straddle','lHip','大开胯 屈90°+外展60°'),('bboy-sanjiaocheng','rHip','三角撑 右髋 134°'),('sweep-hip-flex140-abd45','lHip','扫描 屈140°+外展45°'),('fit-squat','lHip','深蹲 左髋'),('fit-lunge','lHip','弓步 前腿髋'),
('fit-squat','lKnee','深蹲 左膝（未改，对照）'),('ref1-kaige-airchair-a-01','lElbow','参考图1 左肘（未改，对照）'),('bboy-sanjiaocheng','lWrist','三角撑 左腕（V5 腕修复，对照）')]
o=['| 姿势 / 关节 | 截面面积损失 % | 过渡带半径收缩 p95 % | 过渡带半径收缩 最大 % | 折叠三角形（穿插代理） |','|---|---|---|---|---|']
for pid,k,nm in rows:
    r=R['poses'][pid][k]; a,b=r['v5'],r['v6j']
    g=lambda d,x: '—' if x not in d else d[x]
    o.append(f"| {nm} | {g(a,'area')} → **{g(b,'area')}** | {g(a,'p95')} → **{g(b,'p95')}** | {g(a,'max')} → **{g(b,'max')}** | {a['flips']} → {b['flips']} |")
rs=R['restShoulder']
o.insert(0,f"肩部静止（T 字）：上臂枢轴外 3 cm 截面周长 {rs['v5']['girth3cm']} → **{rs['v6j']['girth3cm']} cm**（+{(rs['v6j']['girth3cm']/rs['v5']['girth3cm']-1)*100:.1f}%）；该截面顶部离上臂轴 {rs['v5']['capHeight3cm']} → **{rs['v6j']['capHeight3cm']} cm**；站姿双三角肌宽 {rs['v5']['bideltoid']} → **{rs['v6j']['bideltoid']} cm**\n")
open('qa/summary.md','w').write('\n'.join(o)+'\n'); print('\n'.join(o))
