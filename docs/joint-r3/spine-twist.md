# spine-twist

> 部位：spine｜状态：并入 rom-r2 上预览 → 过程版｜部署：84d2f2eb（#42 前置）；现行 c887cb34
> 摘要：躯干扭转糖纸：st1 腰椎/胸椎下段代理骨沿脊柱链分摊
> 脚本与参数：`tools/joint/spine/spine-twist/`（数据与候选 glb 在原沙箱版本目录，见 `docs/ARTIFACTS.md`）
> 以下为原版本目录 README / PATCH / REPORT / progress 原文汇总（沙箱绝对路径已换成 `$PS_*` 环境变量名）。


---

## 原文：README.md

### spine-twist：躯干轴向扭转「拧糖纸」（2026-12-06，开哥反馈）——候选 st1，未部署、未提交、未推送

底版：现网 joint d735c8d7（= neck-yaw/site-nt；glb b7226d33，jointfix dbd4ff32，jointtwist-neck fdee5fb9）。`site-base/` = 底版拷贝，`site-st/` = 候选。合并方法见 **PATCH.md**。

#### 1. 轴与 UI（app.js）
- 骨盆 pelvis：lim null（±180，滑块 = 骨盆朝向）；腰椎 spineLower lim Y ±30；胸椎下段 spineUpper Y ±30；胸廓 torso Y ±25（rom-r2 起滑块标签「左转(+)/右转」，判定改由 rom.js swing-twist：腰 8 / 下胸 15 / 胸廓 25）。
- 「转下身」（invKey(pelvis) = spineLower）：转骨盆世界朝向，腰椎局部反向补偿（腰以上世界不动），再平移骨盆让腰椎枢轴回原位；受限位时腰椎被夹 → 骨盆也只能转到腰椎限位（生理限位开 = 8°）。选胸椎「转下身」同理（扭转落在胸椎自己的带上）。
- 蒙皮只看局部四元数，所以「转下身 α」与「腰椎扭转 −α」在躯干上的变形相同（只差整体朝向）——复现与量化都用这两种写法。

#### 2. 根因（CPU 复现：tools/twinfo.mjs、tools/stprof.mjs、tools/snsscan.mjs、tools/cshot.mjs）
- 躯干没有皮肤（prim0 只有领口/手臂），躯干 = 衬衫 prim1 + 裤子 prim2；两者用同一套骨，衬衫下摆与裤腰在 0.99–1.03 m 重叠，权重相近（out/twinfo.txt）。
- 三条权重过渡带（静止高度）：**骨盆|腰椎 ≈ 0.99–1.04（约 5 cm，正好是裤腰/衬衫下摆）**；腰椎|胸椎下段 1.04–1.17（约 13 cm）；胸椎下段|胸廓 1.13–1.25+（肩辅助骨跟胸廓走）。躯干 _DQS = 0（纯 LBS）。
- **每根骨的扭转全压在它自己那条带里，不沿链分摊**；「转下身」转骨盆 = 全部扭转压进最窄的腰带。LBS 在带中央截面按 cos²(Δ/2) 收缩，且带越窄梯度越大 → 腰带拧糖纸；胸椎 30° 在 13 cm 带里也有轻度收缩。
- 复现数字（底版，左右对称，详见 out/summary.md、out/prof-base.txt）：
  - 转下身 15/30/45/60°：腰带（0.97→1.03）承担 10.5/21.1/31.9/42.9°，最大扭转梯度 4.6/9.4/14.3/19.6 °/cm（都在 1.01），最小环面积比 0.981/0.941/0.872/0.781（1.02），环内离散 3.4/6.9/10.7/14.9°；Lu 局部相交 L（左转）18/50/142/158、（右转）0/52/146/195。
  - 胸椎 30：梯度 3.23 °/cm（1.09），环面积 0.926（1.10），Lu L 10/9。胸廓 25：2.18 °/cm、0.953、L 0。
  - 限位内（生理）：腰 8 → 2.47 °/cm；8/15/25 合计 48° → 3.07 °/cm，右转 Lu L 23（腰侧下摆）。
  - 模型本身左右不完全对称（同角度左/右 L 不同），候选两侧都量了。
- 与衣物权重不同步无关：衬衫×皮肤相交全程 0，腰缝（衬衫|裤共焊点）分离全程 0 mm；问题是骨的扭转不分摊。

#### 3. 方案 st1：扭转沿脊柱链分摊（运行时，关节角的连续函数）
- 新模块 `jointtwist-spine.js`（页面 jointfix.js 与 CPU lib/rig.mjs 共用，= src/jointtwist-spine.js）。
- 扭转量 t = 滑块同一分解（Euler XYZ）的 Y 分量，`asin(2(xz+yw))`，对四元数处处连续；加连续软死区 1e-5 rad（吃掉 6 位小数四元数的 ~1e-7 伪扭转）→ 滑块扭转 = 0 的姿势逐位不变。
- 腰椎、胸椎下段在蒙皮里换成同名代理骨（挂真骨下、位置 0、局部 R(Y, φ)；q·R(Y,φ) = 摆动·扭转(τ+φ)，只改扭转）。骨盆、胸廓（肩胛/手臂/颈挂在上面）严格不动，真骨不动 → 分享码、手脚位置、各修正形状驱动都不变。衬衫、裤子、皮肤同一套骨 → 衣物同算法同步。
- 累计扭转 C_L = t_L、C_U = t_L + t_U、T = Σt，朝目标 share·T 挪（share = [0.08, 0.4792]；0.4792 = 生理累计比例 23/48，腰带只有 5 cm 宽，取生理 8/48 的一半）：
  1. cap：只往上挪（|累计| 朝目标减小、不越过 0），不往腰带加；
  2. 接收上限：腰椎|胸椎下段带 ≤ max(|t_U|, 20°)，胸椎下段|胸廓带 ≤ max(|t_T|, 25°)——已经扭够的带不再加（三骨都转满 30/30/25 时原样不动）；
  3. 腰带不增；
  4. 摆角门 g = 1 − smoothstep(15°, 22°, 三骨摆角和)：屈伸/侧屈大时连续退回底版（弯着的带再挪扭转会压扁凹侧，sns111 实测）。
- 例（腰,胸下,胸廓 → 三条带）：腰 30 → 2.4/12/15.6；转下身 60 → 15/20/25；胸下 30 → 0/14.4/15.6；胸廓 25 → 不变；8/15/25 → 3.8/19.2/25；30/30/25 → 不变。
- 无按姿势开关、无查表、无描边遮挡；不改权重、不加 morph 槽。glb 只在 JSON 写 extras.jointFix.spineTwist（st1/params.json），BIN 逐字节同 b7226d33。

#### 4. 指标
##### 4.1 复现集 tw（27 姿势，out/summary.md；底版 → st1）
| 姿势 | 腰带扭转° | 最大梯度 °/cm | 最小环面积 | Lu L | Lu 截面 |
|---|---|---|---|---|---|
| 腰 8（= 限位内转下身） | 5.6→0.6 | 2.47→0.50 | 0.989→0.988 | 0→0 | 0.996→0.996 |
| 转下身 15 L/R | 10.5→1.0 | 4.64→0.93 | 0.981→0.979 | 18→0 / 0→0 | 0.994→0.991 |
| 转下身 30 L/R | 21.1→2.1 | 9.38→1.86 | 0.941→0.971 | 50→0 / 52→0 | 0.957→0.982 |
| 转下身 45 L/R | 31.9→3.1 | 14.3→2.8 | 0.872→0.958 | 142→0 / 146→0 | 0.89→0.97 |
| 转下身 60 L/R | 42.9→11.1 | 19.6→5.4 | 0.781→0.953 | 158→33 / 195→17 | 0.80→0.96 |
| 胸椎 30 L/R | 1.0→0.5 | 3.23→1.88 | 0.926→0.967 | 10→0 / 9→0 | 0.98→0.98 |
| 胸椎 15 | 0.5→0.3 | 1.59→0.93 | 0.968→0.978 | 0→0 | — |
| 生理满程 8/15/25 L/R | 6.1→3.3 | 3.07→2.33 | 0.953→0.953 | 2→5 / 23→11 | 0.955→0.953 |
| 胸廓 25、旧满程 30/30/25 | 不变（设计如此） | | | | |
- tw 集里的「变差」（只在限位外）：转下身 45/60 的 Th 截面 0.994→0.97、Th.F90 0→7/8——扭转从腰带挪进胸段的代价；同姿势 Lu 截面 0.80–0.89 → 0.96–0.97。
##### 4.2 变差门槛（new > base×1.2+5 或截面降 >0.02）
| 集合 | 姿势 | 变差 | 逐值同底版 |
|---|---|---|---|
| 降采样 sns111 | 110 | **0** | 98 |
| 全量 s276 | 276 | **0** | 243 |
- 均值（底版 → st1）sns111 Lu.L 68.9→66.7、Lu.Fl 686→683；s276 Lu.L 61.4→59.4，Th 全部逐值同。
##### 4.3 不该变的不变（tools/vdiff.mjs，out/vd-st1.log）
- 站姿、S420、肩胛 85、ca 3、开哥 3、ga 101、N151、髋 108、外展 149、颈 yawscan2 56、s276 无扭转 26、sns111 无扭转 14：**顶点差全 0**。
- 页面同机位截图：站姿 8 机位、胸廓 25（φ=0）0 px 差（qa/pxdiff.txt）。
##### 4.4 衣物
- 衬衫×裤（xs3，sns111）：和 3831→3788，变差 0（只有 SL-x25-y30-z-12.5 69→71）；tw 154→49；开哥 3 姿势 324→324。衬衫×皮肤全程 0→0。
- 腰缝（衬衫|裤共焊点）最大分离 0→0 mm（sns111、tw、开哥 3）。
##### 4.5 页面 = CPU（qa/pagecheck-site-st.txt，对照 qa/pagecheck-site-base.txt）
- 页面 φ = CPU φ（12 姿势，如转下身 60 [45, 25]、胸椎右 30 [0, 15.62]、满程 [±4.16, 0]、屈+扭 [-0.44, -0.25]）。
- 静止无偏移顶点 cpu−page 0.0000 mm（带手臂的 C-romR-STAND 0.31 mm 底版同值）；version r3a+nt1+st1，errs []。
##### 4.6 构建
- st-build 两次 md5 相同：**b4f8812fca0d623f28a4ab69f010a1ce**（10 419 684 B，比底版多 JSON 568 B）。jointfix.js 714666423a34a0f1a4a97f5253f73570；jointtwist-spine.js a538c284735f78aabd6e85a9efec9abe。

#### 5. 截图
- 页面同机位（左 现网 d735c8d7 / 右 st1；toon）：qa/cmp-pv-waist.png（转下身 30/60 腰特写）、qa/cmp-pv-body.png（转下身 30/60 正/侧/后/俯）、qa/cmp-rom.png（限位内：腰 8、转下身 15、胸椎 15/30、满程）、qa/cmp-stand-other.png（站姿、胸廓 25、旧满程、45°）。单张 qa/shots/{base,st1}/。
- CPU 网格图（静止空间纬线每 2 cm、绕脊柱经线每 15°，扭转直接可见；上 底版 / 下 st1）：qa/cgrid-PV-R60.png、cgrid-PV-L30.png、cgrid-SU-yR30.png、cgrid-C-romR.png、cgrid-SL-yL8.png。
- 自审：转下身 30–60 底版腰带勒紧、下摆翻起/离开裤腰，st1 经线变成从腰到胸的连续螺旋，下摆贴住裤腰；60° 时 st1 后腰仍有一小段密集褶线（腰带剩 11°）。toon 图里差别比网格图小：主要是腰侧的小钩线/凹口减少。限位内腰 8 两版几乎看不出差别（底版本来就轻）。

#### 6. 历程（progress.txt）
| 版本 | 规则 | sns111 变差 |
|---|---|---|
| v1 | 全分摊 φ = share·T − C（无 cap、无门） | 95（大 T 截面；屈/侧屈+扭） |
| v2 | + cap | 92；+门 10–30：6 |
| v3 | + 接收上限 ρ [15,25] + 腰带不增 | 无门 29；门 0–15 0；5–20 1；10–30 2；**15–22 0**（s276 0） |
| **v4 = st1** | share 腰 0.08、ρ1 20 | **0**（s276 0）；生理满程右转 L 23→11 |
- 门值 g≈0.5 附近（SL-x0-y-30-z-12.5）Cr 28→48 而 g=1/g≈0 都过：非单调，门取 15→22 让该姿势 g=1。

#### 7. 未做 / 已知
- 未部署、未提交、未推送；未跑全套页面测试（交合并后统一跑）。
- 胸廓自己 25°（2.18 °/cm、0.953）不变；屈伸/侧屈 ≥ 22° 时扭转不分摊（门）。
- 「同一问题第二次失败即停」：没有触发（每轮失败原因不同，均已记录）。

#### 文件
- 页面候选 `site-st/`（diff -rq site-base 只有 jointfix.js、jointtwist-spine.js、model/coach-v6j.glb）；源 `src/jointtwist-spine.js`；`st1/params.json`、`st1/coach-v6j.glb`。
- CPU：`lib/rig.mjs`（= neck-yaw 版 + spineTw；环境变量 STW=sL,sU,g0,g1,ρ1,ρ2 快试；skinAll 多返回 S）。
- 工具：`tools/st-build.mjs`、`stprof.mjs`（逐环扭转/面积/离散）、`twinfo.mjs`（权重带）、`cshot.mjs`（CPU 网格出图）、`snsscan.mjs`（+TW 组、REGS、法线参考用实际蒙皮矩阵）、`cmp.py`、`summ.py`、`mkposes.py`、`chain.sh`、`qa.sh`/`qa1b.sh`/`qa2.sh`、`pagecheck.mjs`（+spinePhi）、`pshots.mjs`、`pb.sh`/`pbnow.sh`、`sheet3.py`、`grid.py`。
- 数据：out/（prof-*、tw-*、sns-*、s276-*、xs3-*、seam-*、vd-st1.*、summary.md）。


---

## 原文：PATCH.md

### spine-twist st1 合并说明（候选，未部署、未提交、未推送）

底版：现网 joint d735c8d7（= neck-yaw/site-nt；glb b7226d33，jointfix.js dbd4ff32，jointtwist-neck.js fdee5fb9）。
候选目录：`spine-twist/site-st/`（`site-base/` 的硬链接副本，只换下面 3 个文件）。`diff -rq site-base site-st` 只有这 3 项。

#### 改动的文件（3 个，全部与 rom-r2 不重叠）
| 文件 | 底版 md5 | 候选 md5 | 内容 |
|---|---|---|---|
| `jointfix.js` | dbd4ff32677ba7c8378e8a431b32de29 | 714666423a34a0f1a4a97f5253f73570 | 版本 st1+nt1+…；`import { spineTwistAngles } from './jointtwist-spine.js'`；安装时给 spineLower、spineUpper 各建一个同名代理骨（挂真骨下、位置 0、静止局部 = 单位）并替换各 Skeleton 骨骼表；`update()` 里按 `spineTwistAngles` 设代理骨 R(Y, φ)；`info.spineTwist`（skeletons / share / phiDeg()）。模型没有 `extras.jointFix.spineTwist` 时与 nt1 逐行为相同。写法与 nt1 颈代理骨相同。 |
| `jointtwist-spine.js`（新增） | — | a538c284735f78aabd6e85a9efec9abe | φ 函数（页面与 CPU `lib/rig.mjs` 共用，= `src/jointtwist-spine.js`）。 |
| `model/coach-v6j.glb` | b7226d336b0f83f4c9874fc880a2c4b3 | b4f8812fca0d623f28a4ab69f010a1ce | 只在 JSON 块 `extras.jointFix` 写 `spineTwist`（`st1/params.json`）并把 version 加 `+st1`；**BIN 块逐字节同 b7226d33**（+568 B JSON，10 419 684 B）。 |

rom-r2 改的是 `app.js`、`index.html`、`mobile.js`、`style.css`、新增 `rom.js`，其 `jointfix.js`、`jointtwist-neck.js`、`model/coach-v6j.glb` 与现网同 md5（dbd4ff32 / fdee5fb9 / b7226d33），所以**直接把上面 3 个文件拷进 rom-r2/site 即可，无需手工合并**：

```bash
V=$PS_JOINT
md5sum $V/rom-r2/site/jointfix.js $V/rom-r2/site/model/coach-v6j.glb   # 应为 dbd4ff32… / b7226d33…（否则先停下核对）
cp $V/spine-twist/site-st/jointfix.js $V/spine-twist/site-st/jointtwist-spine.js $V/rom-r2/site/
rm $V/rom-r2/site/model/coach-v6j.glb && cp $V/spine-twist/st1/coach-v6j.glb $V/rom-r2/site/model/coach-v6j.glb   # 先 rm：防硬链接把别的目录一起改了
md5sum $V/rom-r2/site/jointfix.js $V/rom-r2/site/jointtwist-spine.js $V/rom-r2/site/model/coach-v6j.glb   # 7146664… / a538c28… / b4f8812…
```
- glb 可由参数重放：`node spine-twist/tools/st-build.mjs <b7226d33.glb> spine-twist/st1/params.json <out.glb>`（两次 md5 都是 b4f8812f…）。
- `_headers`、页面其他文件不用改；jointfix.js 是 app.js 动态 import 的，无缓存版本号要改。

#### 与 rom-r2 的交互
- 本改动只读各脊柱骨的局部四元数（滑块 Euler XYZ 的 Y 分量 = 「扭转」），不改骨骼、不改分享码/存储。rom-r2 的生理限位、「转下身」反解骨盆都只是写四元数，两者正交。
- 生理限位开时（腰 8 / 下胸 15 / 胸廓 25），只转腰椎或「转下身」转骨盆（被夹到 8°）也会摊到整条链；三者都转满（8/15/25）时，蒙皮会把一部分腰带扭转再往上挪（腰带 6.1° → 3.3°）。

#### 合并后建议的检查
1. 页面打开 `?model=v6j`：`window.__jointFix.info.version` = `r3a+nt1+st1`，`info.spineTwist.skeletons` = 2（2 根骨 × 1 个 Skeleton；本目录页面实测）。
2. 选骨盆 →「转下身」转 30°（关限位）：`__jointFix.info.spineTwist.phiDeg()` = `[27.6, 15.62]`（或镜像为负），腰带不再拧。
3. 全套测试（fullg / jointr3 / jointr1 / smoke / jointfab / side）。本任务没跑全套（按要求）。
4. CPU 复核：`spine-twist/tools/pagecheck.mjs <site> 1 out/poses-page.json REST,…`（本目录已跑：页面 φ = CPU φ，静止无偏移顶点 0.0000 mm；见 qa/pagecheck-site-st.txt）。

#### 回滚
三个文件换回底版 md5 即可（glb 回 b7226d33 时 jointfix.js 新版也会自动不生效）。


---

## progress 结尾（progress.txt，共 50 行，末 25 行）

```
13:13:53Z chain v4 s276-v4.json 127s n=277
13:13:53Z CHAINDONE v4:0.08,0.4792,15,22,20,25:out/poses-tw.json:out/tw-v4.json v4:0.08,0.4792,15,22,20,25:out/poses-sns111.json:out/sns-v4.json v4:0.08,0.4792,15,22,20,25:out/poses-s276.json:out/s276-v4.json
13:15:36Z qa snsscan tw-st1
13:16:41Z qa vdiff
13:18:28Z vdiff（旧码）：站姿/S420/肩胛85/ca3/开哥3/ga101/N151/髋108/外展149/yawscan2 全 0；s276-y0 2 个、sns111-y0 1 个 1.6e-7 mm（6 位小数四元数的伪扭转）→ twistY 加连续软死区 EPS 1e-5 rad，之后重跑 tw/sns/s276/vdiff
13:21:51Z qa xs3+seam sns111 base
13:23:02Z qa xs3+seam tw base
13:23:15Z qa xs3+seam kaigeX base
13:23:15Z qa QADONE
13:23:36Z qa2 snsscan tw-st1
13:24:33Z qa2 snsscan sns111-st1
13:26:49Z qa2 snsscan s276-st1
13:27:53Z qa2 vdiff
13:30:47Z pb qa2 暂停(STOP)让浏览器先跑
13:30:47Z pb wait browser
13:31:27Z pb busy acquired
13:33:06Z pb pagecheck site-st
13:34:18Z pb pagecheck site-base
13:41:52Z pb shots rc=0
13:41:52Z pb PBDONE qa2 继续
13:44:19Z qa2 xs3+seam sns111 st1
13:45:34Z qa2 xs3+seam tw st1
13:45:50Z qa2 xs3+seam kaigeX st1
13:45:50Z qa2 QA2DONE
13:48:25Z st1 完成：README/PATCH 写好；sns111 0、s276 0 变差；无扭转集顶点差 0；页面=CPU 0；glb 两次 b4f8812f；快照 snap/st1.tar.gz；未部署未提交未推送 DONE
```
