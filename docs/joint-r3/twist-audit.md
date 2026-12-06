# twist-audit

> 部位：twist｜状态：nt2 已上 joint 预览（现行）｜部署：c887cb34（#41）
> 摘要：全关节扭转体检（分级表）+ 候选 nt2：颈自身扭转双向分摊
> 脚本与参数：`tools/joint/twist/twist-audit/`（数据与候选 glb 在原沙箱版本目录，见 `docs/ARTIFACTS.md`）
> 以下为原版本目录 README / PATCH / REPORT / progress 原文汇总（沙箱绝对路径已换成 `$PS_*` 环境变量名）。


---

## 原文：README.md

### twist-audit：全关节「拧糖纸」体检 + 排名第一的候选 nt2（2026-12-06）——未部署、未提交、未推送

底版：spine-twist 合并 st1 后（glb **b4f8812f**，jointfix.js 7146664，jointtwist-neck.js fdee5fb9 = nt1）。rom-r2/site 现在这三个文件与之同 md5（只读核对，没改 rom-r2/、neck-yaw/、spine-twist/）。
CPU 蒙皮 = 页面同算法（`cpu/lib/rig.mjs` = spine-twist/lib/rig.mjs + 一个 NT2 快试开关；WA = wristfix-r3 sepa）。

#### 0. 结论（按影响排序）
| # | 关节 / 情形 | 级 | 关键数字（底版） | 处理 |
|---|---|---|---|---|
| 1 | **颈自身转头**（只动「颈·转头」滑块；nt1 只把头的扭转往下挪，颈自己的扭转全压在颈根带） | **A** | 颈 45（生理上限）：颈根环面积 **0.857**、梯度 7.2 °/cm，带宽约 4 cm（s 1→5）；颈 60（旧 UI）：**0.755**、L 15 | **候选 nt2 已做**（§3）：45 → 0.934，60 → 0.857、L 15→0；变差 0 |
| 2 | 颈：转头 + 低头/仰头/侧歪，或颈屈 + 转头（nt1 门关掉的区域）；颈 45 + 头 45（生理满程 90） | **A（结构性）** | 头 45 + 仰 25：颈头带环 **0.791**、梯度 19.4、L 66（单仰头 L 0）；头 45 + 点头 15：L 72；颈屈 20 + 头 45：L 81；颈侧屈 30 + 头 45：L 93；颈 45 + 头 45：0.857 / 21.4 °/cm / L 93 | 只靠代理骨挪扭转已经到头（两条带都满、或带在弯，nt1 v3 历程已证实往弯带里挪会变差）。根因是颈→头权重带只有约 2 cm。要改需动颈头权重带宽（模型权重数据），**请开哥定**；本轮没做 |
| 3 | 躯干残留（st1 门控区：侧屈/屈伸 ≥ 22° 时扭转不分摊） | 生理内 **B**；限位关 **A** | 生理满程侧屈+扭转（腰20/胸12/廓8 + 8/15/25）：截面 0.956→0.888、腰带 6°、梯度 4.2；伸展满程+扭转：Lu L 17→47。限位关：腰侧屈 25 + 扭转 30：腰带 20.7°、梯度 10.2、环 0.896、Lu L 28→61；腰屈 20 + 扭转 30：环 0.884、Lu L 21→251 | 候选思路（未做）：st1 的门从「三骨摆角之和」改成「接收带自己的摆角」——这些姿势里弯的是腰带，上面两条接收带是直的 |
| 4 | 踝/足自转（足 Y「外展/内收」） | **B+** | 25°（生理内收）：带宽 **3 cm**（静止 y 0.14→0.11，袜子），梯度 8.2、环 0.95；30°（旧 UI）：9.9 °/cm、0.93–0.94；L 0、衣物交叉 0（右 −30 裤×袜 0→1） | 思路（未做）：把一部分足扭转经小腿代理骨挪到膝带（5 cm，±10° 时只 2 °/cm） |
| 5 | 膝/小腿扭转 | 直膝 **C**；屈膝 **B** | 直膝 ±10（旧 UI）：2.0 °/cm、0.993；屈 90 + 35（生理，滑块 ±10 到不了，gizmo/IK 可到）：带宽 4–5 cm，**7.5–8.2 °/cm、0.94**，Cr 25（单屈 6），L 0 | 思路（未做）：分一部分到大腿，但要和髋 HipBlend 链一起设计 |
| 6 | 前臂旋前旋后（含手扭转） | **B** | 90（生理）：扭转只落在 s 9→17 cm（前臂长 23 cm；前臂骨权重盖住 s −3..9.4，Twist1 权重从 7.8 起），**10.3 °/cm**，环 0.983，L 0；前臂 90 + 手 25（旧 UI 115）：13.2 °/cm、0.972 | 截面几乎不缩，是剪切集中。思路（未做）：前臂代理骨分一点 φ、或链份额按各扭转骨权重中心重排 |
| 7 | 肩/上臂自转 | **B** | T 位 ±90：自适应过渡带 β=0.5 让 Blend1/2 = 0，扭转从 s≈1 cm 才开始，s 2 处 12 °/cm，环 0.97–0.99，L 0；手臂下垂内旋 90 / 前平举外旋 90（生理）：上臂中段（s 14，Blend3|UpperArm 重叠）环 **0.918 / 0.922**（同摆动不扭 0.973 / 0.941），Cr 40–66（不扭 0–4）；前平举内旋 110：Cr 131，L 0；袖×皮 0 | 中段面积降来自 Blend3 按整个四元数 slerp（摆动+扭转混插）。本轮没做 |
| 8 | 髋/大腿自转 | 纯扭转 **C**；屈髋+内旋 **B（不是糖纸）** | 外旋 50 / 内旋 45：≤ 2.4 °/cm、环 ≥ 0.957、L ≤ 6；HipBlend 链把扭转摊在 s −10..+18 cm（约 28 cm）。屈 90 + 内旋 45：髋区 n 213、L 71、环 0.84（单屈 0）——试了 HipBlend 摆动/扭转拆分（adapt.swing），n 213→181、L 71→85，基本不变 → 是大腿内侧挤进腹股沟的体积碰撞，不是扭转分布问题 | 不在本题；如要处理另开 |
| 9 | 腕/手自转 | **C** | 手 ±25：2.9 °/cm、0.999（6 节链从肘到腕分）；手 25 + 屈腕 60：手区 n 34 = 单屈腕 36，扭转不加 | — |
| 10 | 肘（上臂扭转经肘带 / 前臂代理） | **C** | 上臂自转 90：肘带扭转差 ≈ 0（前臂随上臂整根转）；屈肘 90 + 旋前 90：肘区 n 185 = 单屈肘 186，扭转不加 | — |
| 11 | 锁骨/肩胛 X（「旋转」±15） | **C** | 整条手臂从肩关节外侧刚性转 14.9°，过渡落在躯干|ShoulderBlend1（s −11..−5）；肩区 n 0、Cr 0 | — |
| 12 | 颈：只转头（nt1 已修） | **C/B** | 头 45：10.2 °/cm、0.963、L 4；开哥 83°：19.1、0.877、L 36（= nt1 结果） | nt2 下逐位不变 |

分级口径：A = 在生理范围内（或旧 UI 默认就能摆到）环面积比 < 0.9 或局部相交明显增加，肉眼糖纸；B = 梯度高（≥ 7 °/cm）但截面 ≥ 0.92、无新增局部相交，或只在限位关/特殊组合出现；C = 梯度低、截面 ≥ 0.95、无新增相交。参照：st1 修前腰带 30° = 9.4 °/cm / 0.941（判 A），修后 60° = 5.4 / 0.953。

#### 1. 方法与工具（全部 CPU，无浏览器）
- `tools/tprof.mjs` + `tools/joints.mjs`：每个关节沿静止骨轴每 1 cm 取一个垂直截面环（指定图元、离轴 ≤ rmax、按侧取 x 符号），姿势后变到近端参考骨的静止系，环做刚体拟合（Horn 四元数）→ 摆动·扭转分解得环扭转；报：总扭转、**过渡带**（总扭转 10%→90% 的 s 位置与宽度）、**最大扭转梯度 °/cm**、**最小环面积比**、环拟合残差、**区域局部相交** n/L（扣静止相交，L = 静止重心距 < 5 cm）+ Cr（面积 < 25%）、**衣物交叉**（两图元间，跳过共焊点）、**各分摊骨扭转**与权重重心（out/base.json 的 `__wc.*`）。左右都测（右 = 镜像姿势）。
  - 剖面：肩（UpperArm→Forearm，皮肤+衬衫，参考 torso）、前臂/腕（Forearm→Hand，皮肤+手，参考 UpperArm）、髋（Thigh→Shin，裤，参考 pelvis）、膝（Shin→Foot，裤，参考 Thigh）、踝（Shin→Foot 轴、足枢轴为原点，裤+袜，参考 Shin）、颈（neck→head，皮肤，参考 torso）。
  - 姿势：每关节 生理上限（rom-r2 表）/ 旧 UI 最大 / 参考（同摆动不扭），外加摆动+扭转组合（屈肘、屈髋、屈膝、下垂/前平举、仰头/点头、颈屈）。
- 躯干残留：spine-twist 的 `stprof.mjs`（腰带/各带扭转、梯度、环面积）+ `snsscan.mjs`（Lu/Th 区）跑 `out/poses-torso.json`（35 个侧屈/屈伸 × 扭转组合，tools/mktorso.mjs）。
- 衣物：上臂 袖×皮肤、腕 手×前臂皮肤、髋 衬衫×裤、踝 裤×袜 / 袜×鞋 / 裤×鞋、颈 领口×皮肤。
- 数据：`out/base.json`（全部剖面，含左右）、`out/audit-table.md`（逐姿势逐侧总表，tools/summ.py 生成）、`out/torso-prof-st1.json`、`out/torso-sns-st1.json`、`out/hipsw.json`（髋摆动/扭转拆分试验）。
- 注：髋剖面窗口 s 0..36，HipBlend 链在 s < 0 还有约一半扭转，表里「过渡带」是窗口内的下限估计，实际更宽；颈剖面 s < 0 的环点太少被丢（颈根带实际从约 s −2 起）。

#### 2. 关键分布（底版）
- 颈：颈根带（躯干|颈）权重 s −0.1..9.8（颈骨），颈→头带 s 7.4 起（头骨）；颈 45 时扭转全在 s 0→6，颈头带 0。
- 前臂：Forearm 骨 s 3.8（−3..9.4），Twist1–6 权重中心 9.5 / 11.4 / 12.9 / 14.4 / 16.2 / 19.1，WristBend 20.7 / 23.3，手 32.9。
- 肩：Scapula s −10，Blend1 −5，Blend2 −0.9，Blend3 7.2（0.9..15），UpperArm 16.3（4.6..26.8）。T 位扭转 90：Blend3 44.8°、UpperArm 89.7°、Blend1/2 0；下垂内旋 90：Blend1 2 / Blend2 28 / Blend3 59 / UpperArm 98.5。
- 髋：HipBlend1–5 中心 −7.2 / −3.8 / 0.2 / 4.2 / 10，Thigh 25.2，按 k/6 线性分（crease κ=1）。
- 膝：Thigh 权重到 s 2.5、Shin 从 −2 起，**一条约 5 cm 的带**，没有辅助骨。
- 踝：Shin 到 s −2.9、Foot 从 −5.5 起，**约 3 cm**；鞋刚性跟足，裤脚在 y 0.15 刚性跟小腿。

#### 3. 候选 nt2：颈自身扭转也沿颈链分摊（排名第一）
##### 3.1 做法（`nt2/src/jointtwist-neck.js`，mode `cap2`；`nt2/params.json`）
- 在 nt1 `cap` 上加「往上挪」一支，仍是颈代理骨 R(Y, φ)，不改骨骼、权重、morph、分享码、手脚位置：
  1. 往下（头的扭转挪进颈根带）= nt1 逐式相同：φ1 = clamp(g·t, [min(0,θh), max(0,θh)])，t = 0.5·θh − 0.5·θn，g = nt1 门（颈 5→25°、头 10→30°）。
  2. 往上（颈自己的扭转挪进颈头带）只取超出 nt1 区间的那部分：φ2 = clamp(g_up·t, [min(0,θh,−θn), max(0,θh,−θn)])，ext = φ2 − clamp(φ2, [min(0,θh), max(0,θh)])。g_up = gate(颈摆角; **2→10°**)·gate(头摆角; **2→8°**)——比 nt1 门窄得多：颈根带或颈头带只要弯一点就不往上挪。
  3. 颈头带接收上限：|θh − φ| ≤ max(|θh|, **ρ = 15°**)（nt1 历程 v2 失败原因「窄带不该再加」——本版只让 2 cm 的颈头带最多收 15°）。
  - φ = clamp(φ1 + ext, [θh − M, θh + M])，M = max(|θh|, ρ)。全部是 clamp/max/smoothstep 的连续组合；不看姿势名、不查表、无开关、不靠描边。
  - θn = 0（只转头）或 g_up = 0 时 ext = 0 → **与 nt1 逐位相同**（开哥 83° 分享码、yawscan2 的 54/55、kaige 3 个作品都逐位不变）。
  - 例（颈, 头 → φ）：颈 45 → −15（颈根 30 / 颈头 15）；颈 60 → −15；颈 30 → −15（15/15）；颈 45 + 头 −15 → −30（15/15）；颈 45 + 头 45、颈 60 + 头 30、颈 45 + 点头 15、颈屈 20 + 颈 45 → 与 nt1 同。
- 与「同一问题第二次失败就停」的关系：nt1 的 v2（双向对半、无接收上限、无窄门）失败过；本轮第一版（双向 + ρ 15 + nt1 原门）在 nkchg 上变差 35 项（全是「颈扭 + 头点/仰/侧歪」或颈侧屈——往弯着的颈头带里加扭转），第二版加窄门 g_up 后 0 项。原因不同、各一次，未触发停止条件。ρ 试过 10 / 15 / 22.5（out/nt2-r*.json）：22.5 时颈 45 的颈区 Cr 6→21 超门槛，取 15。

##### 3.2 前后表（out/nt2-table.md；环/梯度 = tprof 颈剖面，L/Fl/F90/Cr = snsscan Nk 区）
| 姿势 | 档 | 颈根环最小面积比 | 最大扭转梯度 °/cm | Nk L | Fl | F90 | Cr |
|---|---|---|---|---|---|---|---|
| 颈 30 | 生理 | 0.934→**0.983** | 4.76→7.01 | 0→0 | 3→0 | 9→0 | 1→3 |
| 颈 45 | 生理上限 | 0.857→**0.934** | 7.24→7.02 | 0→0 | 12→3 | 19→9 | 6→4 |
| 颈 −45 | 生理上限 | 0.858→**0.935** | 7.27→7.02 | 0→0 | 3→1 | 7→3 | 2→5 |
| 颈 60 | 旧 UI | 0.755→**0.857** | 9.83→7.24 | **15→0** | 51→12 | 37→19 | 23→9 |
| 颈 −60 | 旧 UI | 0.757→**0.858** | 9.89→7.27 | **12→0** | 30→3 | 24→8 | 19→7 |
| 颈 45 + 头 −15 | 生理 | 0.934→0.983 | 4.76→7.13 | 0→0 | 3→1 | 9→3 | 1→1 |
| 颈 45 + 点头 15 | 生理 | 0.857（门关，同底版） | 7.24 | 0 | 12 | 20 | 22 |
| 颈屈 20 + 颈 45 | 生理 | 0.829（门关，同底版） | 7.62 | 0 | 37 | 18 | 10 |
| 头 45 / 颈 45+头 45 / 开哥 83 | | 逐位同底版 | | | | | |
- 代价：颈头带多收 ≤ 15°，那里的梯度从 4.8 升到约 7（仍低于 nt1 已接受的「头 45」10.2 °/cm）；Cr 个别 +2～3，在门槛内。
##### 3.3 变差门槛（new > base×1.2+5 或截面降 >0.02）
- 改动只经颈代理角 φ；先用同一函数逐姿势算 φ(nt1) 与 φ(nt2)（tools/phidiff.mjs），φ 相同的姿势颈代理矩阵逐位相同 → 蒙皮逐位相同（§3.4 实测确认）。
- φ 有变化的姿势全部扫（snsscan Nk 区：n、L、F、F90、Fl、Cr、secMin；out/nkchg-base.json vs out/nkchg-nt2b.json，tools/cmpnk.py）：

| 集合 | 姿势 | φ 变化 | 变差 |
|---|---|---|---|
| nkyaw3（本轮新增：颈 ±15..60、颈×头异号/同号、颈扭 + 颈屈/伸/侧屈、颈扭 + 头点/仰/侧歪，48） | 48 | 26 | **0** |
| yawscan2（nt1 验收集） | 55 | 1（NH-n60-h0：L 15→0） | **0** |
| neck 122（nt1 降采样） | 122 | 10 | **0** |
| full 151（nt1 全量） | 151 | 4 | **0** |
| 合计（去重 99 个变化姿势） | | | **0**（均值 n 35.3→32.6、L 27.6→25.5、Fl 86.9→81.0、Cr 19.9→19.4、sec 0.975→0.975） |
- 未重跑 nt1 用的 nkscan 的 bf（背面像素）/ cusp 两项：本机这段时间被另一路浏览器测试占满 CPU，nkscan 单姿势 20–40 s；改用 snsscan Nk 区的同口径 n/L/F/F90/Fl/Cr/sec。**如需与 nt1 完全同口径，合并前补跑 `tools/nkscan.mjs`（IDS = out/chg-*.txt）**。
##### 3.4 不该变的不变（tools/vdiff.mjs，全部 8 图元顶点，st1 glb vs nt2 glb）
| 集合 | 姿势 | 顶点差 > 0 的姿势 |
|---|---|---|
| 站姿 | 1 | 0 |
| 开哥 3 作品（kaigeX） | 3 | 0 |
| sns111（躯干/肩降采样） | 110 | 0 |
| 躯干组合 torso | 34 | 0 |
| yawscan2 | 55 | 1（= φ 变化的那 1 个） |
| neck 122 | 122 | 10（= φ 变化的 10 个） |
| full 151 | 151 | 4（= φ 变化的 4 个） |
- 截图同机位：只转头 45、颈 45 + 点头 15、颈 45 + 头 45 三个姿势 5 机位 **0 px 差**（qa/pxdiff-nt2.txt）。
##### 3.5 构建与页面
- `tools/nt2-build.mjs <st1 glb> nt2/params.json <out>` 两次 md5 相同：**ef06d3e00f3304dbfceb08b9f011b46c**（10 419 808 B）；**BIN 块逐字节同 st1**（BIN md5 68824776…，tools/binmd5.py），只多 JSON 124 B。
- jointtwist-neck.js nt2：**9313e2b46c135c46bc7ee6b375505516**（页面 `site-nt2/` 与 CPU `cpu/src/` 同一文件）。jointfix.js 不用改（它把 glb 的 neckTwist 整段传给 neckTwistAngle，`info.neckTwist.mode` 会显示 `cap2`）。
- **页面 = CPU：未跑**。/tmp/pose-browser-test.busy 一直被另一路（pose-rom-finish）持有，按规则没用浏览器。页面与 CPU 调的是同一个函数文件、同一份 glb 参数；合并前请补 `spine-twist/tools/pagecheck.mjs twist-audit/site-nt2 1 <poses> REST,…`（颈 45 / 颈 60 / 颈 45+头 −15 / 只转头 45 / 站姿），期望页面 φ = CPU φ、静止无偏移顶点 0 mm。
##### 3.6 截图（CPU 网格图：静止空间每 1 cm 纬线、绕颈轴每 15° 经线；每组上行底版 st1 / 下行 nt2；机位 正 / 3/4 / 侧 / 后 3/4 / 后）
- `qa/cmp-neck-n30_n45_n-45.png`、`qa/cmp-neck-n60_n45h-15.png`：颈根处底版经线挤成一圈急弯（领口上方「勒一圈」），nt2 拉成到下颌的连续螺旋，颈头带多了一点斜度。
- `qa/cmp-neck-h45-same_n45-nod15-same_n45h45-same.png`：不该变的三个姿势（0 px）。
- 单张：`qa/shots/{base,nt2}/<姿势>-<机位>.png`。
- 自审：颈 60 改善最明显（颈根一圈褶线变成均匀斜纹）；颈 45 正面看颈根左右两条斜褶变浅；侧面看下颌下多了约 15° 的斜纹（颈头带收的那部分），程度低于 nt1 只转头 45 的样子。

#### 4. 未做 / 已知
- 第 2 项（颈：转头 + 弯，颈 45 + 头 45）是本轮最严重但**代理骨挪扭转解决不了**的：两条带一条满、一条弯。可选方向：加宽颈→头权重过渡带（现 2 cm；要改模型权重，属模型数据，需开哥同意），或给颈加一根中段扭转辅助骨（同前臂 Twist 链思路，也是改模型）。
- 第 3–7 项只给了思路没做候选（时间与 CPU：另一路浏览器测试全程占 1.5–2 核）。建议下一轮顺序：躯干门改「接收带摆角」（st1 小改，只影响限位关）→ 踝分摊到膝带 → 前臂代理分 φ。
- 不部署、不提交、不推送、不删别人的文件。本轮自己建的临时文件只在 twist-audit/ 与 /tmp/ta、/tmp/nt2*.glb。另：开始时误把一个探针脚本拷到 `versions/model-joint-r3-2026-12-04/ta_info.mjs`，已 mv 到 `twist-audit/tools/info0.mjs`（根目录不留东西）。

#### 文件
- 合并说明：**PATCH.md**。
- 候选：`nt2/params.json`、`nt2/coach-v6j.glb`（ef06d3e0）、`nt2/src/jointtwist-neck.js`（9313e2b4）；页面候选 `site-nt2/`（= spine-twist/site-st 拷贝，`diff -rq` 只差 jointtwist-neck.js 与 model/coach-v6j.glb）。
- CPU 库：`cpu/lib/rig.mjs`（+ NT2=ρ[,n0,n1,h0,h1] 快试；NT2=off 关颈代理）、`cpu/src/`、`cpu/site/`（jointcorr*.js 拷贝）。
- 工具：`tools/tprof.mjs`、`joints.mjs`（剖面+姿势）、`summ.py`、`mktorso.mjs`、`mknkyaw3.mjs`、`phidiff.mjs`、`snsscan.mjs`（cpu 库版）、`nkscan.mjs`（cpu 库版 + IDS 过滤）、`cmpnk.py`、`vdiff.mjs`、`nt2-build.mjs`、`binmd5.py`、`nshot.mjs`（颈网格出图）、`mkshotposes.mjs`、`grid.py`、`run.sh`（/tmp 本地镜像运行，juicefs 上 import 太慢）、`scanchg.sh`/`step.sh`（nkscan 续跑，未跑完，见 §3.3）。
- 数据：`out/base.json`、`out/audit-table.md`、`out/nt2-prof.json`、`out/nt2-table.md`、`out/nkchg-{base,nt2b,v2,nt2}.json`（nt2 = 第一版无窄门，变差 35 的那次）、`out/chg-*.txt`、`out/vd-nt2-*.json`、`out/torso-*.json`、`out/hipsw.json`、`out/poses-*.json`。


---

## 原文：PATCH.md

### nt2 合并说明（候选，未部署、未提交、未推送）

底版：st1 合并后（= rom-r2/site 当前、spine-twist/site-st）：jointfix.js **7146664…**、jointtwist-neck.js **fdee5fb9…**（nt1）、model/coach-v6j.glb **b4f8812f…**。
候选目录 `twist-audit/site-nt2/`（spine-twist/site-st 的拷贝）；`diff -rq spine-twist/site-st twist-audit/site-nt2` 只有下面 2 个文件。

#### 改动的文件（2 个；jointfix.js 不动）
| 文件 | 底版 md5 | 候选 md5 | 内容 |
|---|---|---|---|
| `jointtwist-neck.js` | fdee5fb97931bb09d579492682ab734b | 9313e2b46c135c46bc7ee6b375505516 | 新增 mode `'cap2'`（双向分摊 + 颈头带接收上限 ρ + 往上挪的窄门 gateUpNeck/gateUpHead）；mode `'cap'` 与线性分支逐行同 nt1。页面与 CPU（twist-audit/cpu/src）同一文件。 |
| `model/coach-v6j.glb` | b4f8812fca0d623f28a4ab69f010a1ce | ef06d3e00f3304dbfceb08b9f011b46c | 只改 JSON 块 `extras.jointFix.neckTwist`（整段 = `nt2/params.json`：mode cap2、rho 15、gateUpNeck [2,10]、gateUpHead [2,8]，其余同 nt1）并把 version 加 `+nt2`；**BIN 块逐字节同 b4f8812f**（BIN md5 68824776f987a46913c0bde9b6f8e6f1）。10 419 808 B。 |

```bash
V=$PS_JOINT
md5sum $V/rom-r2/site/jointtwist-neck.js $V/rom-r2/site/model/coach-v6j.glb   # 应为 fdee5fb9… / b4f8812f…（否则先停下核对）
cp $V/twist-audit/site-nt2/jointtwist-neck.js $V/rom-r2/site/jointtwist-neck.js
rm $V/rom-r2/site/model/coach-v6j.glb && cp $V/twist-audit/nt2/coach-v6j.glb $V/rom-r2/site/model/coach-v6j.glb   # 先 rm：防硬链接连带改别的目录
md5sum $V/rom-r2/site/jointtwist-neck.js $V/rom-r2/site/model/coach-v6j.glb   # 9313e2b4… / ef06d3e0…
```
- glb 可重放：`node twist-audit/tools/nt2-build.mjs spine-twist/st1/coach-v6j.glb twist-audit/nt2/params.json <out.glb>`（两次 md5 都是 ef06d3e0…）。
- 只换 jointtwist-neck.js、不换 glb：页面行为与 nt1 完全相同（glb 里还是 mode cap）。只换 glb、不换 js：mode cap2 不认识 → 走线性分支（φ = 0.5·θh），**不要这样合**——两个文件一起换。

#### 与 rom-r2 的交互
- 只读颈/头局部四元数（Y 扭转 + 摆角），只写颈代理骨；不改骨骼、限位、分享码。rom-r2 的颈限位（转 ±45）开时，颈 45 → φ = −15（颈根 30 / 颈头 15）。

#### 合并后建议的检查
1. 页面 `?model=v6j`：`__jointFix.info.version` 含 `+nt2`，`info.neckTwist.mode` = `cap2`。
2. 颈「转头」45（头 0）：`__jointFix.info.neckTwist.phiDeg()` = −15（左右镜像 ±15）；只转头 45：22.5（= nt1）；颈 45 + 头 45：0。
3. **页面 = CPU（本轮没跑，浏览器被占）**：`node spine-twist/tools/pagecheck.mjs <site> 1 <poses> REST,…`，姿势用 twist-audit/out/poses-shots.json 的 n45、n60、n45h-15、h45-same（需转成 pagecheck 的姿势格式）；期望静止无偏移顶点 0 mm。
4. 全套测试（fullg / jointr3 / jointr1 / smoke / jointfab / side）。
5. 如要与 nt1 同口径（含 bf/cusp）：`IDS=$(cat out/chg-<set>.txt) node tools/nkscan.mjs <glb> out/poses-<set>.json out/<set>-<tag>.json`，base 用 st1、cand 用 nt2。

#### 回滚
两个文件换回底版 md5（fdee5fb9 / b4f8812f）。
