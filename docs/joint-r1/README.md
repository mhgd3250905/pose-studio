# 人体模型关节优化 r1（coach-v6j，候选，只在预览分支 joint）

分支 `model-joint-r1`（基于 main = v4r6-jointfab）。生产（v3r7）与 main 都没动。

## 为什么
摆 Breaking 定格时发现两处模型缺陷：
1. 肩膀衔接处即使正常姿态也偏窄、像缺一块三角肌；手腕也会缩（Pose Studio 一直用的是不带腕修复的 coach-v3r3）。
2. 大腿根在大角度（freeze 大开胯/屈髋）出现尖折、锐角。

目标：像机器人关节那样各角度都圆润，同时分享码/姿势不用转换。

## 改了什么
| 项 | 说明 |
|---|---|
| 模型 `site/model/coach-v6j.glb` | 基于 V5 `coach-v3r3-wristfix.glb`（= coach-v3r3 + 每侧 6 根前臂扭转骨 + 2 根腕弯辅助骨）。V5 的 38 根骨骨名、静止位置、逆绑定矩阵、层级逐值不变；另加 12 根运行时辅助骨 |
| 肩/髋半跟随辅助骨 | 每侧 `xxShoulderBlend1..3`（挂 xxScapula，肩枢轴）、`xxHipBlend1..3`（挂 pelvis，髋枢轴）；`Blend_k = slerp(I, 上臂/大腿局部旋转, k/4)`；过渡带里 (Scapula,UpperArm)/(pelvis,Thigh) 的权重按子骨份额映射到相邻两节 |
| 过渡带权重平滑 | 份额按静止位置做高斯平滑（2 cm），带边缘自动退为 0；衣服与皮肤同一函数 |
| 按顶点混合 DQS | 顶点属性 `_DQS`（只在肩/髋过渡带非 0；裆部内侧渐退）；`site/jointfix.js` 改写 three r170 的 skinbase/skinnormal/skinning 片段：结果 = mix(LBS, DQS, _DQS)；CPU 取样（贴地/重心/支撑面）同算法 |
| 静止补三角肌 | 只动肩衔接区：上衣肩头最多外扩 8 mm、袖口外上臂皮肤 ≤1.7 mm，沿离上臂轴的径向（上/外侧最多、腋下 0）；法线随面法线旋转 |
| 腕修复 | 带上 V5 的 `wristfix-r2.js` + `toon-r6.js`（以前只在 Hub 渲染里用） |

## 怎么切换
- 预览默认新模型（`body=v6j`）。顶栏「模型 关节r1」按钮（手机在「更多」菜单）一键切到 V5，再点切回；姿势、相机、标注、当前文档由草稿保留。
- `?body=v6j | v5 | v3r3`（v3r3 = v3r7 线上模型，无腕修复）；`?model=v6j`、`?model=v5` 是简写。
- 回滚 = 用 V5（按钮或 `?body=v5`），或不合并本分支。

## 指标（V5 → v6j，CPU 蒙皮，与页面同算法）
- 肩部静止：上臂外 3 cm 截面周长 33.0 → 34.4 cm（+4.2%），站姿双三角肌宽 49.5 → 50.5 cm。
- 肩部转动截面面积损失：air chair A 左肩 63% → −1%，双手倒立 36% → 4%，举手过头 20% → 1%，参考图 1 同款撑地肩 54% → 7%；过渡带半径收缩（最大）23–73% → 0。
- 髋：过渡带半径收缩 p95：参考图 2 同类 50% → 9%，团身 55% → 3.5%，大开胯 35% → 2%，屈 140°+外展 45° 60% → 5%。
- 肘、膝、腕不变（与 V5 相同）。
- 代价：髋内侧折缝里的表面互相穿插（折叠三角形）增多（例：团身 5 → 115），体积不再被压扁，挤进折缝；外面基本看不到，个别机位可能看到折缝里的细黑线。

## 测试
`tests/jointr1.mjs`（新增）：默认 v6j、按钮切 V5 再切回（姿势保留）、两边分享码同格式、辅助骨 = 上臂旋转的一半、CPU 取样有限值、`?model=` 简写、手机菜单入口。现有 smoke / jointfab / full / side 照跑。

## 测试结果（2026-12-04，本地无头 Chromium / swiftshader，分支 site/）
| 套件 | 结果 |
|---|---|
| `jointr1` 第 1 部分 | 11/11 PASS |
| `jointr1` 第 2 部分 | 5/5 PASS |
| `full` | 44 项 0 失败 |
| `jointfab` | 18 项 0 失败 |
| `side` 1 / 2 | 12 / 4 项 0 失败 |
| `smoke` | 报错 0 |

## 部署
- 预览 https://joint.pose-studio.pages.dev/ ，Cloudflare 部署 `3b54fcd5`（2026-12-04 01:11 CST，deploy success），54 个文件回读 md5 与本分支 `site/` 一致。
- 生产 pose.uuugk.win（v3r7，dda405b3）、预览 v4（7d995509）未动。

## 对比图（三列：v3r3 线上现用 / V5 带腕修复 / v6j）
- `img/01-ref1-shoulder-wrist.jpg`：参考图 1 同款 air chair——肩头饱满、不再缺三角肌；手腕 v3r3 的缩口在 V5/v6j 上没有。
- `img/02-ref2-hip.jpg`：参考图 2 同类大角度屈髋（后/侧视）——大腿根的尖折变成圆弧。
- `img/03-regular-poses.jpg`：举手过头、深蹲、站姿——常规姿势轮廓不变。

![肩+腕](img/01-ref1-shoulder-wrist.jpg)
![髋](img/02-ref2-hip.jpg)
![常规姿势](img/03-regular-poses.jpg)

## 未解决与风险
1. 髋（及少量肩）内侧折缝里的面互相穿插增多；个别机位能看到折缝/肩前一条细黑描边线（air chair A 左肩近景最明显）。
2. 极端角度修正形变（corrective shape）未做，等看完预览再定。
3. 肘、膝未改。
4. 只在无头 Chromium 测过，真机（iOS Safari / 安卓 Chrome）渲染与帧率待确认。
5. 本分支默认 v6j（旧 `?model=v3r3` 链接也是 v6j）；合 main 前需决定生产默认模型。
