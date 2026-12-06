# twist-fix2

> 部位：twist｜状态：at1+ft1b 已上 joint 预览（现行）；tf1/sh1 未成｜部署：c887cb34（#42）
> 摘要：扭转第二轮：踝 at1、前臂 ft1b；躯干门 tf1 两次失败停、肩 sh1 未过
> 脚本与参数：`tools/joint/twist/twist-fix2/`（数据与候选 glb 在原沙箱版本目录，见 `docs/ARTIFACTS.md`）
> 以下为原版本目录 README / PATCH / REPORT / progress 原文汇总（沙箱绝对路径已换成 `$PS_*` 环境变量名）。


---

## 原文：README.md

### twist-fix2：全关节扭转体检第二轮（2026-12-06）——候选 at1、ft1b；未部署、未提交、未推送

底版 = st1 + nt2（twist-audit/site-nt2：glb **ef06d3e0**、jointtwist-neck.js **9313e2b4**、jointfix.js 7146664）。CPU 蒙皮 = 页面同算法（`lib/rig.mjs` = twist-audit/cpu/lib/rig.mjs + 本轮快试开关；WA = wristfix-r3 sepa）。合并方法见 **PATCH.md**；逐步记录见 **progress.txt**。

#### 0. 结论
| # | 题目 | 结果 | 关键数字（底版 → 候选） |
|---|---|---|---|
| 1 | 躯干残留：st1 门改「接收带自身摆角」 | **没做成（同一问题两次失败，停）** | 目标姿势确实好（腰屈 20 + 扭 30：Lu L 251→37），但 sns111 变差 24、加「腰带弯时只挪一半」仍 23。原因见 §1 |
| 2 | 踝/足自转 | **at1 ✓** | 足 Y 25°：踝带梯度 **8.2→4.9 °/cm**、环 **0.95→0.98**；膝带收 10°（2.0 °/cm、0.993）；腿部 136 姿势变差 0 |
| 3 | 前臂旋前 | **ft1b ✓**（ft1a 失败） | 旋前 90：梯度 **10.3→8.8 °/cm**（−15%）、环 0.983→0.975；旋前 90 + 手 25：13.2→11.6；手臂 92 姿势变差 0（含肘部轮廓尖点） |
| 4a | 屈膝 90 + 扭转 35 | 没做（结构性） | 见 §4 |
| 4b | 肩内外旋 Cr 40–66 | 试了没过（不出候选） | adapt.swing：剖面 Cr 40→3、131→22，但 S420 变差 70、开哥 ca 2 姿势 n 0→6 |
| — | nt2 补测 | 页面 = CPU ✓；nkscan **cusp 变差 3**（全在颈 ±60 旧 UI） | 见 §5 |

全部修正都是关节角的连续函数（clamp/max/smoothstep），全范围生效；不看姿势名、不查表、无开关、不靠描边；不改骨骼、权重、分享码、手脚位置，不加 morph 槽；glb 只动 JSON（BIN 逐字节同 st1/nt2：68824776…）。

#### 1. 躯干残留（tf1）——没做成
- 做法（`src/jointtwist-spine.js` 里的 `bandGated`，cfg.gateBand）：先按 st1 同式（g = 1）算满额挪动，再按接收带分别打折：胸椎下段|胸廓带收的量 × g_T（胸廓自身摆角），腰椎|胸椎下段带增量 × g_U（胸椎下段自身摆角），腰带取余量。g_T = g_U = 1 时与 st1 逐式相同。
- v1（门 15→22°）：torso 集 15 个姿势 φ 变化——目标姿势明显好，但同时增加压扁/局部相交：

  | 姿势（Lu 区 n / L / Cr / 截面） | 不分摊（st1 门关前） | st1 | tf1 v1 |
  |---|---|---|---|
  | 腰屈 20 + 扭 30（FLX-SL20-Y30） | 364 / 251 / 316 / 0.988 | 303 / 251 / 375 / 0.994 | **37 / 37** / 465 / 0.982 |
  | 腰侧屈 25 + 扭 30（LAT-OLD-YL） | 142 / 61 / 75 / 0.904 | 同左 | 106 / 106 / **189** / **0.982** |
  | 侧屈 20 + 扭 8（LAT-SL20-Y8） | 1 / 1 / 138 / 0.982 | 0 / 0 / 134 / 0.986 | 7 / 7 / 103 / 0.993 |

  sns111（51 个 φ 变化）变差 **24**：全是弯着的腰带（屈 25/50、伸 30、侧屈 25）+ 扭转——Cr（如 SL-x25-y-30-z12.5 148→354）、截面（SL-x-30-y-30-z12.5 0.919→0.867）。均值 Lu.n 142→99、L 80→57（局部相交大降），但压扁三角形、截面变差。
- v2（腰带自己弯时只挪一半，gateDonor 15→22、留 0.5）：dev1（sns111 变化 51 + torso 15）变差 **23**。→ 同一问题第二次失败，按规则停，不出候选。
- 附测 gateDonor 15→22、留 0（= 腰带弯时同 st1，只在「上面两条带弯、腰带直」时放开）：变差 0，但 φ 改动 < 2°，没有实际意义，不出。
- 原因：腰带（裤腰/下摆，约 5 cm）弯的时候，扭转让屈曲折痕沿斜向摊开；把扭转挪走后折痕集中在正前/侧面一条线上 → 局部相交少了，压扁三角形和截面反而变差。两类指标在这里此消彼长，代理骨挪扭转达不到「变差 0」。要再推进需要换思路（例如腰带弯时配合衣物修正形状，或改裤腰权重带宽——都超出本轮约束）。数据：`out/torso-sns-{off,st1,tf1a}.json`、`out/sns111-tf1a.json`、`out/dev1-*.json`。

#### 2. 候选 at1：足自转分一部分给小腿（踝）
##### 2.1 做法（`src/jointtwist-limb.js` = `site-at1/jointtwist-limb.js`；`at1/params.json`）
- 小腿骨权重整根均匀、没有辅助骨，**不改权重就不可能只扭「小腿下段」**；能做的是经小腿代理骨把一部分扭转挪到膝带（Thigh|Shin，约 5 cm，比踝带 3 cm 宽）：小腿整段跟着转 φ，踝带只剩 θ − φ。
- θ = 足局部四元数的 Euler XYZ Y 分量（= 滑块「外展/内收」，只屈伸/内外翻时恒为 0，1e-5 rad 连续软死区）；t = 小腿自身 Y 扭转。
- φ = g · clamp(0.4·θ, −R − t, R − t)，R = max(|t|, 10°)（膝带新扭转不超过 10° = 旧 UI 小腿扭转上限，那时 2.0 °/cm、0.993 已判 C）；g = 1 − smoothstep(20°, 45°, 屈膝摆角)（屈膝时膝带是弯的，不往里加）。代理骨 = R(axis, φ)，axis = 足→小腿静止方向。
- 例：足 25 → φ 10（踝 15 / 膝 10）；足 30 → 10（20/10）；小腿 −10 + 足 25 → 10（膝带 0）；小腿 +10 + 足 25 → 0（膝带已满）；屈膝 35 + 足 25 → 3.52；屈膝 ≥ 45 → 0。
##### 2.2 前后表（tprof 踝/膝剖面，左侧；右侧镜像同量级，全表 `out/at1-table.md`）
| 姿势 | 档 | 踝带扭转° | 最大梯度 °/cm | 最小环面积 | 膝带（KA-*）扭转 / 梯度 / 环 |
|---|---|---|---|---|---|
| 足 Y 15 | 生理 | 15→9 | 4.87→**2.92** | 0.987→0.996 | — |
| 足 Y 25 | 生理 | 24.9→14.9 | 8.18→**4.86** | 0.96→**0.987** | 0→10 / 0→2.03 / 1→0.993 |
| 足 Y −25 | 生理 | 24.9→14.9 | 8.22→**4.88** | 0.95→**0.981** | 0→10 / 2.02 / 0.992 |
| 足 Y 30 | 旧 UI | 29.9→19.9 | 9.85→6.5 | 0.942→0.976 | 0→10 / 2.03 / 0.993 |
| 背屈 20 + 足 25 | 生理 | 24.6→14.6 | 8.17→4.72 | 0.863→0.893 | — |
| 跖屈 40 + 足 25 | 生理 | 25.6→15.6 | 8.29→5.47 | 0.998→1 | 0→10 / 2.02 / 0.992 |
| 内翻 20 + 足 25 | 生理 | 26.1→16.1 | 8.48→5.47 | 0.959→0.982 | — |
| 小腿 −10 + 足 25 | 旧 UI | 24.9→14.9 | 8.18→4.86 | 0.96→0.987 | 膝带 10→0 |
| 屈膝 20 / 35 / 45 + 足 25 | 生理 | 15 / 21.4 / 24.9 | 4.87 / 7.0 / 8.18（门渐关） | 0.987 / 0.971 / 0.96 | 屈膝 20：0.985→0.979 |
##### 2.3 验收
- 变差门槛（new > base×1.2+5 或截面降 > 0.02）：**腿部全量 leg 136 个 φ≠0 姿势变差 0**（足 Y ±15/25/30 × 屈膝 0/20/35/60/90 × 踝屈伸 × 内外翻 + 小腿扭转 ±10 + audit-a1 F 集 18 + 开哥 2；膝/踝四区 n L F F90 Fl Cr、BF 背面像素、轮廓尖点 cusp、截面、缝分离）；降采样 legds 46 变差 0；剖面 92 侧变差 0。均值 AnL.F 1.93→1.62、F90 2.9→2.4、Cr 0.56→0.43。
- sns111 / s276（躯干集）：at1 下 φ 恒为 0，顶点逐位同（vdiff 0），变差 0。
- 无关姿势顶点差 0（vdiff nt2↔ft1b glb，含 at1）：站姿、sns111 111、s276 277、torso 35、yawscan2 56、neck 123、full 152、ga 101、h108 108、S420 211 全 0；只有开哥 3 作品（abd 集里的 2 个同姿势）> 0（它们本来带足 Y −0.8° 与前臂旋前），这 3 个做全区 auditscan 变差 0。
- 页面 = CPU（`qa/pagecheck-ft1b.txt`，at1+ft1b 累积站点）：小腿 φ 页面 = CPU（10 / −10 / −3.52 / −0.3 …）；12 姿势各图元静止无偏移顶点 cpu−page **0.0000 mm**（开哥 airchair 0.034 mm 是底版既有，`qa/pagecheck-nt2-kaige.txt` 同值）；手位置差 0；errs []。
- 构建两次 md5 相同 **7840d330…**（BIN 同 nt2）；glb 直读 = 环境变量快试（剖面逐值同）。
- 截图（CPU 网格图，静止空间每 1 cm 纬线、绕小腿轴每 15° 经线；上行底版 / 下行 at1）：`qa/cmp-ankle-at1.png`（足 Y 25、30；正 / 3/4 / 侧 / 后）。单张 `qa/shots/{base,at1}/LG-*.png`。自审：踝口经线从「袜口一圈急弯」变成袜口与小腿各分一段，差别不大但不再集中；裤腿没有新褶。

#### 3. 候选 ft1b：前臂旋前沿扭转链按权重重排（ft1a 失败）
##### 3.1 做法（`site-ft1b/wristfix-r3.js` r3b+ft1；`ft1b/params.json`）
- 6 节前臂扭转骨不动，只改它们分摊旋前 φ 的份额（用户偏好的「只改分摊权重函数」）：原 s_k = k/6，扭转实际落在 s 9→17 cm（Forearm|Twist1 交界附近空、中段 10.3 °/cm）。
- 新 s_k = **[0.208, 0.368, 0.508, 0.65, 0.805, 1]**，由 `tools/ftfit.mjs` 按皮肤权重拟合（同轴 LBS 近似：点转角 = atan2(Σw sinα, Σw cosα)，最小化最大相邻环梯度 + 半径损失罚项；该模型复现底版 10.32 °/cm 与失败版 13.69 °/cm）。
- 门 g = 1 − smoothstep(20°, 45°, 屈肘摆角)，s_k' = (1−g)·k/6 + g·s_k：屈肘时连续退回原份额（屈肘 + 旋前的肘区本来就有 n 185 的折叠，不动它）。手自身扭转 θh 仍按 k/6；腕弯骨、手、前臂代理（s0 = 0）都不变 → 手的世界位姿不变。
- 参数放在 glb 节点 extras（GLTFLoader 放进骨的 userData），wristfix-r3.js 没有这些 extras 时与 r3b 逐行为相同。
##### 3.2 前后表（tprof 前臂剖面，左侧；全表 `out/ft1b-table.md`）
| 姿势 | 档 | 最大梯度 °/cm | 最小环面积 | 过渡带 cm | 区域相交 / 衣物交叉 |
|---|---|---|---|---|---|
| 旋前 45 | 参考 | 5.15→4.40 | 0.996→0.994 | 8→9 | 不变 |
| 旋前 60 | 生理 | 6.87→5.86 | 0.992→0.989 | 8→9 | 不变 |
| 旋前 ±90 | 生理 | **10.31→8.78** | 0.983→0.975 | 8→9 | 不变 |
| 屈肘 15 + 旋前 90 | 生理 | 10.36→8.82 | 0.982→0.975 | | 不变 |
| 屈肘 25 / 35 + 旋前 90 | 生理（门过渡） | 10.39→9.0 / 10.43→9.87 | 0.973→0.973 / 0.967→0.967 | | 不变 |
| 屈肘 50 / 90 + 旋前 90 | 生理 | 不变（门关） | 不变 | | 不变 |
| 旋前 65 + 手 25 | 生理 | 10.29→9.17 | 0.983→0.978 | | 不变 |
| 旋前 90 + 手 25 | 旧 UI | 13.16→11.62 | 0.972→0.963 | | 不变 |
| 旋前 90 + 屈腕 60 | 生理 | 10.84→9.28 | 0.981→0.973 | | 不变 |
| 只手扭转 25 | 生理 | 不变 2.86 | 不变 | | 不变 |
- 代价：截面最小环面积降 ≤ 0.009（门槛 0.02）。
##### 3.3 验收
- 变差：**手臂 92 姿势变差 0**（旋前 ±30/60/90 × 屈肘 0/15/30 × 手 无/屈腕 ±60/手扭 25/尺偏 40 + 屈肘 90 对照；腕/肘四区 n L F F90 Fl Cr、BF、cusp、截面）；剖面 44 侧变差 0；开哥 3 作品全区 auditscan 变差 0。
- sns111 / s276：ft1b 不影响躯干（顶点逐位同），变差 0。无关集顶点差 0（同 §2.3）。
- 页面 = CPU（`qa/pagecheck-ft1b.txt`）：wristfix rev `r3b+ft1`，门值 页面 1 / 0.661 / 0（直臂 / 屈 30 / 屈 90）；静止无偏移顶点 0.0000 mm；手位置差 0.0000 mm。
- 构建两次 md5 相同 **9d2e74db…**；glb 直读 = 环境变量快试（剖面逐值同）。
- 截图：`qa/cmp-forearm-ft1b.png`（旋前 ±90；正 / 俯 / 后 / 斜下）。自审：底版经线在前臂中段一处急拐，ft1b 拐弯更平缓、分布到更长一段；无新褶。
##### 3.4 失败记录 ft1a（`ft1a/`、`site-ft1a/`，不要合）
- v1（按各扭转骨权重重心线性分，s0 = 0）：梯度 10.3→13.7、环 0.983→0.922——Forearm|Twist1 交界跳角。只在剖面快试，没出 glb。
- ft1a（前臂代理分 s0 = 0.172，拟合链份额，同门）：剖面最好（10.31→7.28），但手臂 92 姿势里**肘部轮廓尖点 cusp 变差 10**（直臂旋前 90 ElL.cav 12.3→20.8、屈 15 旋前 60 12.3→20、屈 30 门过渡 cvx 80→106）——s0 把约 15° 放进肘带，肘部轮廓变尖。改成 s0 = 0 即 ft1b（两次失败原因不同，按 nt2 的口径未触发停止；ft1b 一次通过）。

#### 4. 第 4 项
- **屈膝 90 + 扭转 35**：没做。扭转发生在弯着的膝带（5 cm）里；挪到大腿需要大腿代理骨绕「小腿轴」转，而屈膝 90 时小腿轴与大腿轴垂直——大腿皮肤会被绕水平轴甩动，几何上不成立；挪到小腿下段又没有权重可接（同踝）。只能靠加宽膝带权重或加膝辅助骨（改模型数据），不在本轮约束内。
- **肩内外旋 Cr 40–66（sh1 试验）**：根因如体检所说是 Blend3 对整个四元数 slerp。页面已有 `adapt.swing`（摆动/扭转分别 slerp），只改 glb JSON 就能开。快试（`ADAPT` 环境变量，nt2 glb）：
  - 剖面（`out/sh1-prof-table.md`）：下垂内旋 90 Cr 40→3、环 0.918→0.932；前平举内旋 110 Cr 131→22、环 0.971→0.993；前平举外旋 90 Cr 66→32；梯度 +5%；变差 0。
  - 但肩区 snsscan：**S420 变差 70**（x−90/y−135 等大角度组合 Fl/F/截面，如 S-x-90-y-135-z33 ShR.Fl 37→137），ga 变差 18（G-t50-p-40-s-60 等），**开哥 ca 2 姿势 ShL n/L 0→6**；scap 0。均值很好（S420 ShL.Cr 52→25、n 3.2→0.1）。
  - 结论：全开不行；要按摆角/扭转量做连续混合（slerp ↔ swing·twist）再验，本轮不做，不出候选。数据 `out/sh-{S420,ga,scap,ca}-{base,sh1}.json`。
- 髋扭转、颈 + 头弯曲组合：按要求跳过。

#### 5. nt2 补测（浏览器空闲时）
- **页面 = CPU**（`qa/pagecheck-nt2.txt`，twist-audit/site-nt2，10 姿势）：页面颈 φ = CPU φ（颈 30/45/60 → −15，颈 −45 → 15，颈 45 + 头 −15 → −30，只转头 45 → 22.5，颈 45 + 点头 15 / 颈 45 + 头 45 → 0）；各图元静止无偏移顶点 cpu−page ≤ 0.0002 mm；errs []；version `r3a+nt1+st1+nt2`、neckTwist.mode `cap2`。
- **nkscan**（nt1 同口径含 bf/cusp；st1 glb vs nt2 glb；只扫 φ 变化的 99 个去重姿势：yawscan2 1、neck 26、full 34、nkyaw3 44）：bf 不增（均值 1.85→1.78）；n/L 均值 35.3→32.6 / 27.6→25.6；**cusp 变差 3 个去重姿势**——只颈转 +60 cav 39.9→56、−60 cav 40.7→60（这两个在三个集里重复出现）、颈 −60 + 头 30 cvx 40.5→54.3。全部在旧 UI 的颈 ±60（生理限位 45 以外）；生理范围内 0。也就是 nt2 在颈 60 时把颈根的一圈相交（L 15→0）换成了侧面轮廓的一个凹尖。合 nt2 前请开哥知悉（限位开时到不了）。数据 `out/nk-*-{st1,nt2}.json`。

#### 6. 资源与规则
- 全程 nice 19；CPU 扫描串行（第一链/第二链/第三链，`tools/chain*.sh`），偶尔并行一个 1–2 分钟的剖面快试（同时无 chrome）。浏览器只在 /tmp/pose-browser-test.busy 不存在且无别的 chrome 时用：`tools/pb.sh` 自己 touch/rm busy，期间 SIGSTOP 自己的扫描、结束 SIGCONT（trap 保证）。共 4 次，都已释放。
- 不部署、不提交、不推送、不删文件；没改 rom-r2/、neck-yaw/、spine-twist/、twist-audit/（只读）。
- 小事故：一次把 progress 行误写到 `$PS_WORK/progress.txt`（新建文件），已 mv 到 `out/stray-workdir-progress.txt`；一次 `pkill -f` 误杀自己的 shell（没影响别的进程）。/tmp 下的镜像与临时 glb：`/tmp/tf2/`。

#### 文件
- 合并：**PATCH.md**。
- 候选：`at1/params.json`、`at1/coach-v6j.glb`（7840d330）、`site-at1/`；`ft1b/params.json`、`ft1b/coach-v6j.glb`（9d2e74db）、`site-ft1b/`（累积 at1 + ft1b）。失败记录：`ft1a/`、`site-ft1a/`。
- 源：`src/jointtwist-limb.js`（d70dbde2）、`src/jointtwist-spine.js`（+ tf1 bandGated，未出候选，页面没用）、`site-ft1b/wristfix-r3.js`（83569503）、`site-at1/jointfix.js`（3c536ed8）。
- CPU 库 `lib/rig.mjs`：环境变量快试 STB（tf1）、LTW（at1）、FTS（ft1）、ADAPT（sh1）；glb 里有 limbTwist / 节点 twistShare 时自动读。
- 工具：`tools/run.sh`（/tmp 镜像运行）、`chain.sh`/`chain2.sh`/`chain3.sh`、`pb.sh`（浏览器段）、`stphi.mjs`、`ltphi.mjs`、`ftfit.mjs`、`mkleg.mjs`、`mkarm.mjs`、`tf2-build.mjs`、`axes.mjs`、`lshot.mjs`（肢体网格出图）、`acmp.py`（auditscan 对照，含 BF/cusp）、`atcmp.py`（剖面对照）、`jfcfg.mjs`；沿用 twist-audit 的 tprof/joints/snsscan/nkscan/vdiff、spine-twist 的 cmp.py、audit-a1 的 auditscan（+IDS 过滤、法线参考用实际蒙皮矩阵）。
- 数据 `out/`：剖面 `at-*.json`、`ft-*.json`、`sh-base/sw.json`；表 `at1-table.md`、`ft1b-table.md`、`ft1a-table.md`、`sh1-prof-table.md`；扫描 `leg*-*.json`、`arm-*.json`、`kaigeG-*.json`、`torso-sns-*.json`、`sns111-tf1a.json`、`dev1-*.json`、`sh-*-*.json`、`nk-*-*.json`；vdiff `vd-ft1b-*.json`；姿势集 `poses-*.json`、变化清单 `chg-*.txt`。
- 截图：`qa/cmp-ankle-at1.png`、`qa/cmp-forearm-ft1b.png`、`qa/shots/{base,at1,ft1b,ft1}/`；页面校验 `qa/pagecheck-{nt2,nt2-kaige,ft1,ft1b}.txt`（pagecheck-ft1.txt 是 ft1a 站点的）。


---

## 原文：PATCH.md

### twist-fix2 合并说明（候选，未部署、未提交、未推送）

底版 = st1 + nt2：`rom-r2/site` 现在是 st1（jointfix.js **714666…**、jointtwist-neck.js **fdee5fb9…** = nt1、model/coach-v6j.glb **b4f8812f…**）。
nt2 还没合进 rom-r2：本轮候选都建立在 nt2 上（twist-audit/site-nt2：jointtwist-neck.js **9313e2b4…**、glb **ef06d3e0…**）。所以合并顺序 = **先 nt2（twist-audit/PATCH.md）→ 再本文件**；下面也给了「一步到位」的拷贝清单。

候选（可累积，后一个包含前一个）。另有失败记录 `site-ft1a/`、`ft1a/`（前臂代理分 φ s0 = 0.172 的版本，肘部轮廓尖点变差，**不要合**）：
| 候选 | 内容 | 页面目录 | glb |
|---|---|---|---|
| **at1** | 足自转分一部分给小腿代理骨（踝） | `twist-fix2/site-at1/` | `at1/coach-v6j.glb` **7840d330…** |
| **ft1b**（含 at1） | 前臂旋前沿扭转链的份额按权重拟合重排（直臂时；屈肘连续退回原 k/6） | `twist-fix2/site-ft1b/` | `ft1b/coach-v6j.glb` **9d2e74db…** |

`diff -rq twist-audit/site-nt2 twist-fix2/site-at1`：jointfix.js、jointtwist-limb.js（新增）、model/coach-v6j.glb。
`diff -rq twist-fix2/site-at1 twist-fix2/site-ft1b`：wristfix-r3.js、model/coach-v6j.glb。

#### 文件与 md5
| 文件 | rom-r2/site 现在 | nt2 后（twist-audit/site-nt2） | at1 | ft1b（= at1 + ft1b） | 内容 |
|---|---|---|---|---|---|
| `jointfix.js` | 714666423a34a0f1a4a97f5253f73570 | 同左 | **3c536ed8ffbdc905facc7fada63623b6** | 同 at1 | + `import { limbTwistAngle } from './jointtwist-limb.js'`；`cfg.limbTwist` 时给左右小腿各建同名代理骨（挂真小腿下、静止局部 = 单位，替换各 Skeleton 骨骼表，写法同 nt1/st1）；`update()` 开头按 `limbTwistAngle` 设代理骨 R(axis, φ)；`info.limbTwist`（skeletons / share / rho / phiDeg()）。模型无 limbTwist 时与原文件逐行为相同。 |
| `jointtwist-limb.js`（新增） | — | — | **d70dbde26a42fea84e45eba2528526fb** | 同 at1 | φ 函数（页面与 CPU `twist-fix2/lib/rig.mjs` 共用，= `twist-fix2/src/jointtwist-limb.js`）。 |
| `jointtwist-neck.js` | fdee5fb97931bb09d579492682ab734b | 9313e2b46c135c46bc7ee6b375505516 | 同 nt2 | 同 nt2 | 本轮不改（nt2 的）。 |
| `wristfix-r3.js` | be2e2b85e285b310fcc17096d4344f80 | 同左 | 同左 | **8356950370a6d2cbba5da1afa3134e71** | r3b+ft1：前臂/扭转骨 userData（glb 节点 extras）有 `twistShare0`/`twistGate`/`twistShare` 时按这些份额驱动，否则与 r3b 逐行为相同（ft1b 的 glb 给 twistShare0 = 0，即前臂代理不分 φ、只重排链份额）。 |
| `model/coach-v6j.glb` | b4f8812fca0d623f28a4ab69f010a1ce | ef06d3e00f3304dbfceb08b9f011b46c | **7840d3300ae3a7a2dc86aa9e34b8331b**（10 420 396 B） | **9d2e74dbeb0e4418b2210374cfabf147** | 只改 JSON 块：at1 加 `extras.jointFix.limbTwist`（= `at1/params.json`）、version `+at1`；ft1b 再给 `left/rightForearm` 节点加 `extras.twistShare0 = 0, twistGate = [20,45]`，`left/rightForearmTwist1..6` 加 `extras.twistShare` = 0.208/0.368/0.508/0.65/0.805/1（= `ft1b/params.json`）、version `+ft1b`。**BIN 块逐字节同 st1/nt2**（BIN md5 68824776f987a46913c0bde9b6f8e6f1）。 |

页面版本串：`r3a+nt1+st1+nt2+at1+ft1b`。

#### 拷贝（已合 nt2 后）
```bash
V=$PS_JOINT; S=$V/rom-r2/site; C=$V/twist-fix2
md5sum $S/jointfix.js $S/jointtwist-neck.js $S/wristfix-r3.js $S/model/coach-v6j.glb   # 应为 714666… / 9313e2b4… / be2e2b85… / ef06d3e0…（否则先停下核对）
### 只要 at1：
cp $C/site-at1/jointfix.js $C/site-at1/jointtwist-limb.js $S/
rm $S/model/coach-v6j.glb && cp $C/at1/coach-v6j.glb $S/model/coach-v6j.glb        # 先 rm：防硬链接连带改别的目录
### at1 + ft1b：
cp $C/site-ft1b/jointfix.js $C/site-ft1b/jointtwist-limb.js $C/site-ft1b/wristfix-r3.js $S/
rm $S/model/coach-v6j.glb && cp $C/ft1b/coach-v6j.glb $S/model/coach-v6j.glb
md5sum $S/jointfix.js $S/jointtwist-limb.js $S/wristfix-r3.js $S/model/coach-v6j.glb  # 3c536ed8… / d70dbde2… / 83569503…（at1 时 be2e2b85…）/ 9d2e74db…（at1 时 7840d330…）
```
- 一步到位（rom-r2 还是 st1、没合 nt2）：在上面基础上再 `cp $V/twist-audit/site-nt2/jointtwist-neck.js $S/`（glb 已含 nt2 参数）。
- glb 可重放：`node twist-fix2/tools/tf2-build.mjs twist-audit/nt2/coach-v6j.glb twist-fix2/at1/params.json <at1.glb>`，再 `node twist-fix2/tools/tf2-build.mjs <at1.glb> twist-fix2/ft1b/params.json <ft1b.glb>`（各两次 md5 相同：7840d330… / 9d2e74db…）。
- **js 与 glb 要一起换**：只换 js 不换 glb → 与底版逐行为相同（无 limbTwist、无节点 extras）；只换 glb 不换 js → 页面不认 limbTwist / twistShare，等于没改（不会出错，但没效果）。
- `app.js`、`_headers` 不用改（jointfix.js、wristfix-r3.js 都是 app.js 动态 import 的）。rom-r2 改过的 app.js/index.html/mobile.js/style.css/rom.js 与这 4 个文件不重叠。

#### 与 rom-r2 的交互
- at1 只读足、小腿局部四元数（滑块 Euler XYZ 的 Y 分量 + 摆角），只写小腿代理骨；ft1b 只改扭转链分摊份额。都不改骨骼、限位、分享码、手脚世界位置（页面 = CPU 校验里手位置差 0.0000 mm）。
- rom-r2 生理限位：足外展/内收 ±25 时 at1 φ = 10°（膝带上限）；前臂旋前 90 直臂时 ft1b 生效、屈肘 ≥ 45° 时退回 r3b。

#### 合并后建议的检查
1. 页面 `?model=v6j`：`__jointFix.info.version` 含 `+at1`（+ft1b）；`info.limbTwist.skeletons` = 2；`__wristFix.stats.rev` = `r3b+ft1`（文件版本名；glb 是 ft1b 参数）。
2. 足「外展/内收」25°：`__jointFix.info.limbTwist.phiDeg()` = `{leftShin: ±10, …}`；屈膝 35 + 足 25 → ±3.52；屈膝 ≥ 45 → 0。
3. 前臂旋前 90（直臂，ft1b）：`__wristFix.stats.ftGate` = 1；屈肘 30 → 0.661；屈肘 ≥ 45 → 0。
4. 页面 = CPU：`twist-fix2/tools/pb.sh <site> out/poses-pc-c.json <ids> <out.txt>`（本轮已跑 site-ft1b：静止无偏移顶点 cpu−page 0.0000 mm，见 README §4）。
5. 全套测试（fullg / jointr3 / jointr1 / smoke / jointfab / side）——本轮没跑（按要求不部署）。

#### 回滚
文件换回上表「nt2 后」一列的 md5（删掉 jointtwist-limb.js 也可以不删：没有 limbTwist 时不被 import 之外的任何地方用到；jointfix.js 回旧版后不再 import 它）。


---

## progress 结尾（progress.txt，共 78 行，末 25 行）

```
16:09:26Z chain sh-ga-base rc=0 47s nt2.glb all: 100 姿势已完成（本次 101 个，45 s）
16:10:12Z chain sh-ga-sh1 rc=0 46s nt2.glb all: 100 姿势已完成（本次 101 个，44 s）
16:10:51Z chain sh-scap-base rc=0 39s nt2.glb all: 84 姿势已完成（本次 85 个，37 s）
16:11:30Z chain sh-scap-sh1 rc=0 39s nt2.glb all: 84 姿势已完成（本次 85 个，37 s）
16:11:34Z chain sh-ca-base rc=0 4s nt2.glb all: 2 姿势已完成（本次 3 个，2 s）
16:11:37Z chain sh-ca-sh1 rc=0 3s nt2.glb all: 2 姿势已完成（本次 3 个，1 s）
16:11:39Z chain sh-kaigeX-base rc=1 2s Node.js v22.23.5
16:11:41Z chain sh-kaigeX-sh1 rc=1 2s Node.js v22.23.5
16:12:04Z chain nk-yawscan2-st1 rc=0 23s auditscan: 1 姿势已完成（本次 2，11 s）
16:12:17Z vdiff nt2↔ft1b（含 at1）12 个无关集：只有开哥 3 作品（abd 里 2 个同姿势）顶点差 >0（最大 3.49 mm），其余全 0
16:12:26Z chain nk-yawscan2-nt2 rc=0 22s auditscan: 1 姿势已完成（本次 2，10 s）
16:12:32Z sh1 肩摆动/扭转拆分（adapt.swing 全开，ADAPT 快试）：剖面 Cr 40→3 等明显好，但 S420 变差 70（x−90/y−135 等大角度 Fl/F/sec，均值 Cr 52→25）、ga 变差 18、开哥 ca 2 姿势 ShL n/L 0→6；scap 0。不出候选（需按扭转量/摆角做连续混合再试，本轮不做）
16:13:02Z chain nk-neck-st1 rc=0 36s auditscan: 26 姿势已完成（本次 27，24 s）
16:13:39Z chain nk-neck-nt2 rc=0 37s auditscan: 26 姿势已完成（本次 27，25 s）
16:14:04Z pb busy acquired qa/pagecheck-ft1b.txt（暂停 16372 16373 ）
16:15:09Z pb PBDONE （CONT + rm busy）
16:15:28Z chain nk-full-st1 rc=0 109s auditscan: 34 姿势已完成（本次 35，96 s）
16:15:59Z 页面=CPU site-ft1b（at1+ft1b，12 姿势）：小腿 φ、ft 门值 页面 = CPU；静止无偏移顶点 0.0000 mm（kaige 0.034 = 底版同值）；errs []（qa/pagecheck-ft1b.txt）；出图 qa/cmp-ankle-at1.png、qa/cmp-forearm-ft1b.png
16:16:10Z chain nk-full-nt2 rc=0 42s auditscan: 34 姿势已完成（本次 35，30 s）
16:16:56Z chain nk-nkyaw3-st1 rc=0 46s auditscan: 44 姿势已完成（本次 45，33 s）
16:17:43Z chain nk-nkyaw3-nt2 rc=0 47s auditscan: 44 姿势已完成（本次 45，34 s）
16:17:43Z CHAINDONE shot-an-base shot-an-at1 shot-fa-base shot-fa-ft1 sh-S420-base sh-S420-sh1 sh-ga-base sh-ga-sh1 sh-scap-base sh-scap-sh1 sh-ca-base sh-ca-sh1 sh-kaigeX-base sh-kaigeX-sh1 nk-yawscan2-st1 nk-yawscan2-nt2 nk-neck-st1 nk-neck-nt2 nk-full-st1 nk-full-nt2 nk-nkyaw3-st1 nk-nkyaw3-nt2 
16:17:43Z CHAIN3DONE
16:18:32Z nt2 nkscan（st1 vs nt2，nt1 同口径含 bf/cusp，99 个去重 φ 变化姿势）：bf 不增（均值 1.85→1.78），n/L 均值 35.3→32.6 / 27.6→25.6；但 cusp 变差 3 个去重姿势——只颈转 ±60（旧 UI，超生理 45）cav 39.9→56 / 40.7→60、颈 −60 + 头 30 cvx 40.5→54.3；生理范围内 0。数据 out/nk-*-{st1,nt2}.json
16:20:01Z DONE：交付 at1（7840d330）、ft1b（9d2e74db，累积 at1）；tf1 两次失败停；ft1a 失败记录；sh1 不出；nt2 页面=CPU ✓、nkscan cusp 变差 3（颈 ±60 旧 UI）。README/PATCH 写好。未部署未提交未推送
```
