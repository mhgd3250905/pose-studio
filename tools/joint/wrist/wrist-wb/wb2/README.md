# wb2（2026-12-04 17:16 CST，沙箱候选，未部署、未推送、未提交）
= wb1 运行时 + W-B 腕口权重统一模型（site/model/coach-v6j.glb，由 tools/wb-band.mjs r3c15 75368b79 → fadeS 0.025 m、fadeH 0.01 m 生成；报告 wb-band-report.json）。
- 只改 prim0（皮肤）、prim4（手）的 JOINTS_0/WEIGHTS_0（bufferView 1/3/15/17），其余 bufferView 压缩字节逐字节不变。
- 做法：皮肤末端与手腕口重叠带（两层半径差 <0.1 mm）内两层用同一组沿前臂轴不变的权重（≈ ForearmTwist6 0.95 / WristBend1 0.05，按方位平滑），带外皮肤往肘 2.5 cm、手往手掌 1 cm smoothstep 回原权重。
- 抽样 76 姿势（W1 屈伸×偏 + W2/W3 屈伸 ±80 + 关键姿势）腕区局部相交 均值/最大 93.5/180 → 20.6/71，翻折不增（1.92→1.70，最大 8→8）。全组 W1–W5 复测待做。
