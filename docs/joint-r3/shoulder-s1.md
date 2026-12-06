# shoulder-s1

> 部位：shoulder｜状态：已上 joint 预览 → 过程版｜部署：bc7e629a（#35，经 merge-sk2h）
> 摘要：肩 S1 s1a：肩权重按极角重布 + 自适应过渡带
> 脚本与参数：`tools/joint/shoulder/shoulder-s1/`（数据与候选 glb 在 Drive 存档，见 `docs/ARTIFACTS.md`）
> 以下为原版本目录 README / REPORT / progress 原文汇总（沙箱绝对路径已换成 `$PS_*` 环境变量名）。


---

## 原文：README.md

### 肩/腋下修正 S1（2026-12-05 00:12–01:2x CST；沙箱候选，未部署、未提交、未推送）

底：现网 joint site `coach-v6j.glb` **94547d22**（e1a+k1b），jointfix 041cd529。CPU 库 = knee-k1/merged/lib 副本 + 本次改动（`lib/rig.mjs`）。

#### 结论
| 快照 | 内容 | glb md5 | 大小 |
|---|---|---|---|
| **s1a/**（推荐先上预览） | 步骤 A：肩部权重重布 + 自适应过渡带驱动（不加骨、不加 morph，jointfix.js 不用改） | **bdc727e8db15f4786196e92dc69577b1** | 4.16 MB |
| s1b/ | s1a + 步骤 B corrS 修正形状（上衣 38 个 morph，θ×φ 连续驱动） | **13b6696a9ea9027fcf1d4cc02088de2c** | 5.42 MB |
两者都可同输入重建、md5 逐字节一致（已复核）。

#### 肩组 420（姿势×侧）对比现网（均值 / 最差）
| | L 局部 | n 区域 | F | Fl 法线翻转 | Cr 压扁 | 截面 均/最小 | 腋下碎褶 有/420 · 腋 Fl 均/最差 |
|---|---|---|---|---|---|---|---|
| 现网 | 51.4 / 243 | 170.0 / 608 | 12.0 / 53 | 151.3 / 1438 | 92.3 / 395 | 0.897 / 0.607 | 204 · 21.5 / 266 |
| **s1a** | **2.0** / 115 | 2.9 / 190 | 2.6 / 54 | **4.4** / 122 | 44.0 / 398 | 0.883 / **0.762** | **36** · 0.5 / 83 |
| s1b | 2.0 / 115 | 3.2 / 190 | 2.7 / 54 | 4.5 / 122 | 43.9 / 398 | 0.899 / 0.763 | 36 · 0.5 / 83 |
目标：L<10 ✓、Fl 均值<30 ✓、腋下碎褶明显下降 ✓；**截面最小 >0.8 ✗（0.76，10 个姿势×侧 <0.8，全是 Y−135 水平交叉内收 / 后伸极限的 0.15–0.25 臂长站）**。
变差项（new > base×1.2+5；截面降 >0.02）：s1a 264 = 截面 198、Cr 58、L 3、n 2、Fl 2、F 1；s1b 221 = 截面 155、Cr 57、L 3、n 2、Fl 2、F 2。全表 `qa/worse-items.md`，汇总 `qa/s1-vs-base.txt`。
- 截面变差主要是 0.25/0.4 臂长两站（三角肌区在大角度下比上臂略滞后，截面凸包面积均值降 0.05–0.07）；Cr 变差集中在 Y−135 交叉内收（肩前/肩顶受压）。

#### 开哥姿势（`out/poses-kaige.json`：00:36 新给的 air chair 资产码 + kaige-tear；`qa/kaige-poses.txt`）
| 姿势 / 侧 | 肩区 L / n / Fl / Cr / 截面最小 | 腋区 局部相交 / Fl / Cr |
|---|---|---|
| airchair 左（有问题那侧，即箭头所指撑地侧）现网 | 67 / 276 / 73 / 87 / 0.885 | 65 / 60 / 59 |
| airchair 左 s1a | **0 / 0 / 3** / 26 / 0.919 | **0 / 0** / 26 |
| airchair 左 s1b | 0 / 0 / 3 / 26 / 0.937 | 0 / 0 / 26 |
| airchair 右 现网 → s1a / s1b | 0/0/1/0/0.996 → 0/0/0/0/0.963 / 0.979 | 全 0 |
| kaige-tear 右 现网 | 56 / 265 / 235 / 89 / 0.783 | 25 / 82 / 18 |
| kaige-tear 右 s1a / s1b | 0 / 0 / 2 / 59 / 0.795 / 0.822 | 0 / 0 / 10 |
| kaige-tear 左 | 全 0（截面 0.987 → 0.974 / 0.986） | 0 |

#### 做法（连续函数，不看姿势名、不查表）
**步骤 A `tools/s1-build.mjs`（权重 + 驱动配置）**：第一性原理同髋 r3-B，凹侧雅可比 = 1 − θ·|∂s/∂φ|，不翻折 ⇔ 过渡带角宽 > 转角。现网肩带 φ≈20°→100°（约 80°），前屈/下垂/过顶 90–170° 必折。
- 份额 s = 离上臂静止骨轴极角 φ 的 C1 坡（5°→170°，圆角 15°），离枢轴 14→22 cm 径向渐退回原份额、x 7→11 cm 向颈根渐退（颈不动）；链 = 父系（原分布保留）→ ShoulderBlend1–3 → UpperArm；带前臂/腿骨权重的顶点不动；只改皮肤 prim0 / 上衣 prim1 的 JOINTS/WEIGHTS/_DQS 三类 view（_DQS 场内取 max(原值, 渐退)）。**不加骨、不改骨序**。
- 驱动：模型 extras 写 `adapt.leftShoulder/rightShoulder`（span 165、bmin 0.5、c 1.5，自适应过渡带 β = clamp(1.5·θ/165, 0.5, 1)；swing 关、crease 关），复用 jointfix.js 现有 adapt 段 → **页面代码不改**。
- 宽带的代价是拖动胸/背：不加自适应时（实验 w7）垂手 67° 侧胸平均被拖 49 mm；加 β 后（s1a）同姿势侧胸 10 mm、胸前 4 mm、背 3 mm（`qa/drag-s1b.txt`）。
- 试过且更差（`out/sns-*.json`，`tools/ssum.py`）：只改驱动不改权重（d1 摆动/扭转拆分、d2 折缝集中：L 51→51/75）；腋下方向收窄角宽 w9/w11（L 39/7.6）；上臂段刚性保护 w2（L 13.9）；摆动/扭转拆分 + 扭转只进上臂侧 w3（L 43.6）；折缝集中 w5（L 16.4）；β 更激进 w10（L 41）。
**步骤 B `tools/s1-corr.mjs`（corrS）**：驱动 `site/jointcorr-shoulder.js`：上臂方向 d=q·d0（扭转不影响）→ 抬起角 θ（0 下垂、180 过顶）× 平面角 φ（周期），帐篷函数权重；θ 网格 0/45/90/135/180（0、180 为极点结点），φ −150/−90/−30/30/90/150；r0 把静止骨轴转到正侧方，使 T 姿势恰在 (90,90) 结点（该结点形状 = 0）。左右各 19 个，共 38，挂上衣 prim1，offset 78（髋 18 + 肘 30 + 膝 30 之后）。
- 目标形状只保留「截面补体积」：上臂近端（静止极角 <45°）到当前骨轴垂距不足静止值时外推（只外推）。加松弛（c1）或把补体积扩到 φ 70°（c4）都让腋下相交变多（开哥 airchair 腋区 L 0→63 / 6），已弃用。
- **corrS 收益小**（截面均值 0.883→0.899、截面变差 198→155，最小值不变），代价：模型 +1.26 MB，加载时 GLTFLoader 给 8 个图元每个 morph 槽分配临时数组，槽数 78→116，临时约 135k 顶点 × 116 × 12 B ≈ 188 MB（现网约 127 MB）；安装后上衣 morph 纹理 28,571×38×16 B ≈ 17 MB。
**第 3 条 手臂×躯干接触压扁：没做。** s1a 的非局部相交已从 170 降到 2.9（宽带让侧胸随臂让开，不是真正的接触处理）；Y−135 交叉内收的肩前受压（Cr）和截面 <0.8 仍在，需要真正的接触压扁层，留作 S2。

#### 验收
- 回归（CPU，8 个图元全部顶点，WA=1 sepa；`qa/regress-s1a.txt`、`qa/regress-s1b.txt`；肩/上臂区 = 离任一肩枢轴 ≤22 cm 或有 UpperArm/ShoulderBlend 权重）：肘组 78、W1 45、W2–W4 54、W5 84、膝组 111、髋降采样 108 **全部顶点差 0**；常规 fit 8 个里 5 个有变化，**区外 0**，区内最大 69.7 mm；开哥 tear + airchair **区外 0**，区内最大 85.8 mm；非辅助骨世界位置差 0。
- 页面 = CPU（`qa/pagecheck-s1b.txt`，无头 Chromium 只开 1 个，端口 8965/8966，swiftshader，站点副本 `site-full/` = 现网站点 + s1b glb + 新 jointfix + jointcorr-shoulder）：6 个肩姿势（交叉内收、过顶交叉、下垂扭转、过顶后伸、垂手 67°）皮肤/上衣/裤子 ≤0.001 mm，手位置 0；airchair 上衣 0.034 mm、皮肤 44.587 mm，**与现网站点同一姿势读数一致**（`qa/pagecheck-base-airchair.txt`，腕部既有差异，不是本次引入）；页面无报错。s1a 走的是同一段 adapt 代码。
- ±180 连续性（`qa/cont-s1b.txt`，`tools/contcheck.mjs`）：左上臂 X/Y/Z 单轴 −180→180、两条斜线，单步最大位移与现网相同；corrS 权重单步 Σ|Δw| ≤0.065（φ 跨 ±180、极点连续）。
  **如实说明：一处既有接缝被放大**——上臂总转角恰到 180° 时（界面限位内可达，例：X −90、Y −135、Z≈45），辅助骨 slerp(I,q,f) 取 q 的半球会跳变：现网就有，单步跳 125 mm；s1a/s1b 因带更宽变成 255 mm（摆动/扭转拆分版 w15 为 267 mm，不能解决）。只在这一角落出现，根治要换成按上臂方向连续选半球的驱动，未做。
- 没跑全套测试、没出图（按要求）。

#### 要换的文件（相对仓库当前站点）
| 方案 | 文件 | 现 md5 | 新 md5 |
|---|---|---|---|
| s1a | site/model/coach-v6j.glb | 94547d22… | bdc727e8db15f4786196e92dc69577b1 |
| s1b | site/model/coach-v6j.glb | 94547d22… | 13b6696a9ea9027fcf1d4cc02088de2c |
| s1b | site/jointfix.js | 041cd529… | ee88cf1055b2a8f0cfcdb42e97fd52f1（只加 corrS 组：import + GROUPS 一行 + info/返回值） |
| s1b | site/jointcorr-shoulder.js | （新增） | 98ed1edbe1e61246d8be36d0d2ae7b9f |
s1a 只换 glb。旧模型没有 `adapt.leftShoulder` / `corrS` 时行为不变。

#### 与 E2 上臂扭转骨（merge-e2k/m1、e2b）、K2、hip-h1 的叠加
- s1-build 只改 prim0/1 的 JOINTS/WEIGHTS/_DQS view + extras（`adapt.*Shoulder`、肩辅助骨 `x/ad`、`shoulderS1`），**不加骨**；输入已有 S1 配置会拒绝。s1-corr 在上衣 prim1 追加 morph（offset = 输入已有槽数），输入已有 corrS 会拒绝。
- **合并顺序：wb3 → s1-build → ua-build（E2 上臂扭转骨）→ e1-build（肘）→ k1/k2-build（膝）→ s1-corr（corrS 放最后）**。
  - S1 必须在 ua-build 之前：ua-build 只按上臂轴参数 t 拆 xxUpperArm 那份权重（t0=0.1，近肩处份额 0），S1 改过的近肩权重对它透明；反过来先 ua 再 S1，S1 会把 UpperArm 那份当链末端，与扭转骨顺序不一致。s1-build 已把 UpperArmTwist 列入「不动」骨，保护误用。
  - 交互：E2 扭转骨分摊前臂绕上臂轴的扭转（ψ），S1 辅助骨分摊上臂自身旋转（slerp(I,q_UpperArm,f)），两者作用于不同来源；S1 在肩带，E2 在上臂 10–90% 段，重叠只在上臂近端 t≈0.1 附近一圈。
  - corrS 结点姿势只转上臂、前臂不扭 → 扭转骨在结点处为单位，求出的 morph 与有无 E2 无关；放最后叠一次即可（槽位按输入数自动接上）。
  - jointfix：e2b/k1/k2 若各自改 jointfix，把本版 corrS 那 4 处 diff 带过去（`diff $PS_REPO/site/jointfix.js s1b/site/jointfix.js`）。
- 另外 hip-h1 目录也在改同一个 glb（髋）；s1-build 不碰 prim2 裤子和髋辅助骨。
- 内存：s1b 和 K2、E2 一起上时 morph 槽会更多（k2b 36 个膝 + corrS 38），加载临时内存要先算。

#### 文件
- `s1a/`、`s1b/`：glb、参数、构建报告、扫描结果（sns-*.json、kaige-*.json）、lib/tools/site 副本；`MD5SUMS`。
- `tools/`：s1-build、s1-corr、jfpatch（只改驱动的实验）、snsscan（基线扫描器改 import）、ssum.py / ksum.py、regress-s、contcheck、pagecheck、drag、winsp。
- `build/exp/`：实验 d1 d2 w1–w15 c1 c3 c4；`out/`：扫描 JSON；`qa/`；`site-full/`（页面核对用站点副本）；`progress.txt`（UTC）。


---

## 原文：s1b/README.md

### 肩/腋下修正 S1（2026-12-05 00:12–01:2x CST；沙箱候选，未部署、未提交、未推送）

底：现网 joint site `coach-v6j.glb` **94547d22**（e1a+k1b），jointfix 041cd529。CPU 库 = knee-k1/merged/lib 副本 + 本次改动（`lib/rig.mjs`）。

#### 结论
| 快照 | 内容 | glb md5 | 大小 |
|---|---|---|---|
| **s1a/**（推荐先上预览） | 步骤 A：肩部权重重布 + 自适应过渡带驱动（不加骨、不加 morph，jointfix.js 不用改） | **bdc727e8db15f4786196e92dc69577b1** | 4.16 MB |
| s1b/ | s1a + 步骤 B corrS 修正形状（上衣 38 个 morph，θ×φ 连续驱动） | **13b6696a9ea9027fcf1d4cc02088de2c** | 5.42 MB |
两者都可同输入重建、md5 逐字节一致（已复核）。

#### 肩组 420（姿势×侧）对比现网（均值 / 最差）
| | L 局部 | n 区域 | F | Fl 法线翻转 | Cr 压扁 | 截面 均/最小 | 腋下碎褶 有/420 · 腋 Fl 均/最差 |
|---|---|---|---|---|---|---|---|
| 现网 | 51.4 / 243 | 170.0 / 608 | 12.0 / 53 | 151.3 / 1438 | 92.3 / 395 | 0.897 / 0.607 | 204 · 21.5 / 266 |
| **s1a** | **2.0** / 115 | 2.9 / 190 | 2.6 / 54 | **4.4** / 122 | 44.0 / 398 | 0.883 / **0.762** | **36** · 0.5 / 83 |
| s1b | 2.0 / 115 | 3.2 / 190 | 2.7 / 54 | 4.5 / 122 | 43.9 / 398 | 0.899 / 0.763 | 36 · 0.5 / 83 |
目标：L<10 ✓、Fl 均值<30 ✓、腋下碎褶明显下降 ✓；**截面最小 >0.8 ✗（0.76，10 个姿势×侧 <0.8，全是 Y−135 水平交叉内收 / 后伸极限的 0.15–0.25 臂长站）**。
变差项（new > base×1.2+5；截面降 >0.02）：s1a 264 = 截面 198、Cr 58、L 3、n 2、Fl 2、F 1；s1b 221 = 截面 155、Cr 57、L 3、n 2、Fl 2、F 2。全表 `qa/worse-items.md`，汇总 `qa/s1-vs-base.txt`。
- 截面变差主要是 0.25/0.4 臂长两站（三角肌区在大角度下比上臂略滞后，截面凸包面积均值降 0.05–0.07）；Cr 变差集中在 Y−135 交叉内收（肩前/肩顶受压）。

#### 开哥姿势（`out/poses-kaige.json`：00:36 新给的 air chair 资产码 + kaige-tear；`qa/kaige-poses.txt`）
| 姿势 / 侧 | 肩区 L / n / Fl / Cr / 截面最小 | 腋区 局部相交 / Fl / Cr |
|---|---|---|
| airchair 左（有问题那侧，即箭头所指撑地侧）现网 | 67 / 276 / 73 / 87 / 0.885 | 65 / 60 / 59 |
| airchair 左 s1a | **0 / 0 / 3** / 26 / 0.919 | **0 / 0** / 26 |
| airchair 左 s1b | 0 / 0 / 3 / 26 / 0.937 | 0 / 0 / 26 |
| airchair 右 现网 → s1a / s1b | 0/0/1/0/0.996 → 0/0/0/0/0.963 / 0.979 | 全 0 |
| kaige-tear 右 现网 | 56 / 265 / 235 / 89 / 0.783 | 25 / 82 / 18 |
| kaige-tear 右 s1a / s1b | 0 / 0 / 2 / 59 / 0.795 / 0.822 | 0 / 0 / 10 |
| kaige-tear 左 | 全 0（截面 0.987 → 0.974 / 0.986） | 0 |

#### 做法（连续函数，不看姿势名、不查表）
**步骤 A `tools/s1-build.mjs`（权重 + 驱动配置）**：第一性原理同髋 r3-B，凹侧雅可比 = 1 − θ·|∂s/∂φ|，不翻折 ⇔ 过渡带角宽 > 转角。现网肩带 φ≈20°→100°（约 80°），前屈/下垂/过顶 90–170° 必折。
- 份额 s = 离上臂静止骨轴极角 φ 的 C1 坡（5°→170°，圆角 15°），离枢轴 14→22 cm 径向渐退回原份额、x 7→11 cm 向颈根渐退（颈不动）；链 = 父系（原分布保留）→ ShoulderBlend1–3 → UpperArm；带前臂/腿骨权重的顶点不动；只改皮肤 prim0 / 上衣 prim1 的 JOINTS/WEIGHTS/_DQS 三类 view（_DQS 场内取 max(原值, 渐退)）。**不加骨、不改骨序**。
- 驱动：模型 extras 写 `adapt.leftShoulder/rightShoulder`（span 165、bmin 0.5、c 1.5，自适应过渡带 β = clamp(1.5·θ/165, 0.5, 1)；swing 关、crease 关），复用 jointfix.js 现有 adapt 段 → **页面代码不改**。
- 宽带的代价是拖动胸/背：不加自适应时（实验 w7）垂手 67° 侧胸平均被拖 49 mm；加 β 后（s1a）同姿势侧胸 10 mm、胸前 4 mm、背 3 mm（`qa/drag-s1b.txt`）。
- 试过且更差（`out/sns-*.json`，`tools/ssum.py`）：只改驱动不改权重（d1 摆动/扭转拆分、d2 折缝集中：L 51→51/75）；腋下方向收窄角宽 w9/w11（L 39/7.6）；上臂段刚性保护 w2（L 13.9）；摆动/扭转拆分 + 扭转只进上臂侧 w3（L 43.6）；折缝集中 w5（L 16.4）；β 更激进 w10（L 41）。
**步骤 B `tools/s1-corr.mjs`（corrS）**：驱动 `site/jointcorr-shoulder.js`：上臂方向 d=q·d0（扭转不影响）→ 抬起角 θ（0 下垂、180 过顶）× 平面角 φ（周期），帐篷函数权重；θ 网格 0/45/90/135/180（0、180 为极点结点），φ −150/−90/−30/30/90/150；r0 把静止骨轴转到正侧方，使 T 姿势恰在 (90,90) 结点（该结点形状 = 0）。左右各 19 个，共 38，挂上衣 prim1，offset 78（髋 18 + 肘 30 + 膝 30 之后）。
- 目标形状只保留「截面补体积」：上臂近端（静止极角 <45°）到当前骨轴垂距不足静止值时外推（只外推）。加松弛（c1）或把补体积扩到 φ 70°（c4）都让腋下相交变多（开哥 airchair 腋区 L 0→63 / 6），已弃用。
- **corrS 收益小**（截面均值 0.883→0.899、截面变差 198→155，最小值不变），代价：模型 +1.26 MB，加载时 GLTFLoader 给 8 个图元每个 morph 槽分配临时数组，槽数 78→116，临时约 135k 顶点 × 116 × 12 B ≈ 188 MB（现网约 127 MB）；安装后上衣 morph 纹理 28,571×38×16 B ≈ 17 MB。
**第 3 条 手臂×躯干接触压扁：没做。** s1a 的非局部相交已从 170 降到 2.9（宽带让侧胸随臂让开，不是真正的接触处理）；Y−135 交叉内收的肩前受压（Cr）和截面 <0.8 仍在，需要真正的接触压扁层，留作 S2。

#### 验收
- 回归（CPU，8 个图元全部顶点，WA=1 sepa；`qa/regress-s1a.txt`、`qa/regress-s1b.txt`；肩/上臂区 = 离任一肩枢轴 ≤22 cm 或有 UpperArm/ShoulderBlend 权重）：肘组 78、W1 45、W2–W4 54、W5 84、膝组 111、髋降采样 108 **全部顶点差 0**；常规 fit 8 个里 5 个有变化，**区外 0**，区内最大 69.7 mm；开哥 tear + airchair **区外 0**，区内最大 85.8 mm；非辅助骨世界位置差 0。
- 页面 = CPU（`qa/pagecheck-s1b.txt`，无头 Chromium 只开 1 个，端口 8965/8966，swiftshader，站点副本 `site-full/` = 现网站点 + s1b glb + 新 jointfix + jointcorr-shoulder）：6 个肩姿势（交叉内收、过顶交叉、下垂扭转、过顶后伸、垂手 67°）皮肤/上衣/裤子 ≤0.001 mm，手位置 0；airchair 上衣 0.034 mm、皮肤 44.587 mm，**与现网站点同一姿势读数一致**（`qa/pagecheck-base-airchair.txt`，腕部既有差异，不是本次引入）；页面无报错。s1a 走的是同一段 adapt 代码。
- ±180 连续性（`qa/cont-s1b.txt`，`tools/contcheck.mjs`）：左上臂 X/Y/Z 单轴 −180→180、两条斜线，单步最大位移与现网相同；corrS 权重单步 Σ|Δw| ≤0.065（φ 跨 ±180、极点连续）。
  **如实说明：一处既有接缝被放大**——上臂总转角恰到 180° 时（界面限位内可达，例：X −90、Y −135、Z≈45），辅助骨 slerp(I,q,f) 取 q 的半球会跳变：现网就有，单步跳 125 mm；s1a/s1b 因带更宽变成 255 mm（摆动/扭转拆分版 w15 为 267 mm，不能解决）。只在这一角落出现，根治要换成按上臂方向连续选半球的驱动，未做。
- 没跑全套测试、没出图（按要求）。

#### 要换的文件（相对仓库当前站点）
| 方案 | 文件 | 现 md5 | 新 md5 |
|---|---|---|---|
| s1a | site/model/coach-v6j.glb | 94547d22… | bdc727e8db15f4786196e92dc69577b1 |
| s1b | site/model/coach-v6j.glb | 94547d22… | 13b6696a9ea9027fcf1d4cc02088de2c |
| s1b | site/jointfix.js | 041cd529… | ee88cf1055b2a8f0cfcdb42e97fd52f1（只加 corrS 组：import + GROUPS 一行 + info/返回值） |
| s1b | site/jointcorr-shoulder.js | （新增） | 98ed1edbe1e61246d8be36d0d2ae7b9f |
s1a 只换 glb。旧模型没有 `adapt.leftShoulder` / `corrS` 时行为不变。

#### 与 E2 上臂扭转骨（merge-e2k/m1、e2b）、K2、hip-h1 的叠加
- s1-build 只改 prim0/1 的 JOINTS/WEIGHTS/_DQS view + extras（`adapt.*Shoulder`、肩辅助骨 `x/ad`、`shoulderS1`），**不加骨**；输入已有 S1 配置会拒绝。s1-corr 在上衣 prim1 追加 morph（offset = 输入已有槽数），输入已有 corrS 会拒绝。
- **合并顺序：wb3 → s1-build → ua-build（E2 上臂扭转骨）→ e1-build（肘）→ k1/k2-build（膝）→ s1-corr（corrS 放最后）**。
  - S1 必须在 ua-build 之前：ua-build 只按上臂轴参数 t 拆 xxUpperArm 那份权重（t0=0.1，近肩处份额 0），S1 改过的近肩权重对它透明；反过来先 ua 再 S1，S1 会把 UpperArm 那份当链末端，与扭转骨顺序不一致。s1-build 已把 UpperArmTwist 列入「不动」骨，保护误用。
  - 交互：E2 扭转骨分摊前臂绕上臂轴的扭转（ψ），S1 辅助骨分摊上臂自身旋转（slerp(I,q_UpperArm,f)），两者作用于不同来源；S1 在肩带，E2 在上臂 10–90% 段，重叠只在上臂近端 t≈0.1 附近一圈。
  - corrS 结点姿势只转上臂、前臂不扭 → 扭转骨在结点处为单位，求出的 morph 与有无 E2 无关；放最后叠一次即可（槽位按输入数自动接上）。
  - jointfix：e2b/k1/k2 若各自改 jointfix，把本版 corrS 那 4 处 diff 带过去（`diff $PS_REPO/site/jointfix.js s1b/site/jointfix.js`）。
- 另外 hip-h1 目录也在改同一个 glb（髋）；s1-build 不碰 prim2 裤子和髋辅助骨。
- 内存：s1b 和 K2、E2 一起上时 morph 槽会更多（k2b 36 个膝 + corrS 38），加载临时内存要先算。

#### 文件
- `s1a/`、`s1b/`：glb、参数、构建报告、扫描结果（sns-*.json、kaige-*.json）、lib/tools/site 副本；`MD5SUMS`。
- `tools/`：s1-build、s1-corr、jfpatch（只改驱动的实验）、snsscan（基线扫描器改 import）、ssum.py / ksum.py、regress-s、contcheck、pagecheck、drag、winsp。
- `build/exp/`：实验 d1 d2 w1–w15 c1 c3 c4；`out/`：扫描 JSON；`qa/`；`site-full/`（页面核对用站点副本）；`progress.txt`（UTC）。


---

## progress 结尾（progress.txt，共 34 行，末 25 行）

```
16:27:43Z w3.glb S: 165 姿势已完成（本次 166 个，80 s） budget
16:28:19Z w3.glb S: 210 姿势已完成（本次 45 个，23 s）
16:30:14Z w5.glb S: 186 姿势已完成（本次 187 个，100 s） budget
16:30:33Z w5.glb S: 210 姿势已完成（本次 24 个，12 s）
16:31:48Z w6.glb S: 150 姿势已完成（本次 151 个，70 s） budget
16:32:23Z w6.glb S: 210 姿势已完成（本次 60 个，28 s）
16:32:24Z 驱动/权重实验 d1 d2 w1–w6 完成（w1 最好：L 6.8 Fl 23.6 sec 0.728）
16:34:06Z w7.glb S: 210 姿势已完成（本次 211 个，92 s）
16:35:47Z w8.glb S: 210 姿势已完成（本次 211 个，94 s）
16:38:27Z w9.glb S: 208 姿势已完成（本次 209 个，95 s） budget
16:38:36Z w9.glb S: 210 姿势已完成（本次 2 个，1 s）
16:38:40Z w9.glb S: 210 姿势已完成（本次 0 个，0 s）
16:39:36Z 开哥 00:36 新反馈：airchair 资产码加入验收集 out/poses-kaige.json（+kaige-tear）；w6/w7 airchair 左肩 L 67→0
16:41:06Z w10.glb S: 185 姿势已完成（本次 186 个，85 s） budget
16:41:25Z w10.glb S: 210 姿势已完成（本次 25 个，12 s）
16:43:26Z w12.glb S: 210 姿势已完成（本次 211 个，93 s）
16:45:04Z w11.glb S: 210 姿势已完成（本次 211 个，92 s）
16:47:01Z w14.glb S: 210 姿势已完成（本次 211 个，94 s）
16:51:14Z c1.glb S: 210 姿势已完成（本次 211 个，93 s）
16:53:22Z c3.glb S: 175 姿势已完成（本次 176 个，95 s） budget
16:53:53Z c3.glb S: 210 姿势已完成（本次 35 个，23 s）
16:55:49Z c4.glb S: 202 姿势已完成（本次 203 个，95 s） budget
16:56:02Z c4.glb S: 210 姿势已完成（本次 8 个，4 s）
16:56:02Z corrS c1（体积+松弛）变差、c3（体积 volPhi 20–45 无松弛）小幅改善截面、c4（volPhi 40–70）开哥腋下变差
17:03:21Z 快照 s1a bdc727e8（权重+adapt）/ s1b 13b6696a（+corrS 38）；回归区外 0；页面=CPU；README 完成
```
