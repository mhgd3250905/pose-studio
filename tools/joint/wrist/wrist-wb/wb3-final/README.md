# wb3-final（2026-12-04 22:40 CST，沙箱候选，未部署、未推送、未提交）
= wb3 原样（运行时 wristfix-r3.js r3b + 腕口权重统一 v2 模型 coach-v6j.glb 76f60519；app.js b41acd84 = W-A）+ §5 测试与连续性结果。
- 回归测试全部同 r3c15 基线：jointr3 17/17、jointr1 13/1（r1 专属 12 根辅助骨）、smoke 报错 0、jointfab 18/18、side 12+4、full 43/44（T2 悬停 400 ms）。断言未改。
- ±180° 旋前旋后连续，相邻步最大转角 ≤10.3°，wraps 0；站点 21 个动作循环播放 wraps 0。
- 上线要动的仓库文件：site/wristfix-r3.js（新增）、site/app.js（同 W-A 的 2 行）、site/model/coach-v6j.glb（换成本快照的）。
- 备份分支 wip/joint-wrist-wb3 @ 8e1538f（前一子代理推的）。对比图按开哥指示未做（他自己视觉验证）。
详见 ../README.md。
