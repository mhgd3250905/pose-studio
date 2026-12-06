# shoulder-s4

> 部位：shoulder｜状态：s4c 已上 joint 预览（现行）｜部署：d9275ad2（#40，经 ol-s4c-deploy）
> 摘要：体检 #13 截面保持 corrSF：s4a/s4b/s4c
> 脚本与参数：`tools/joint/shoulder/shoulder-s4/`（数据与候选 glb 在 Drive 存档，见 `docs/ARTIFACTS.md`）
> 以下为原版本目录 README / REPORT / progress 原文汇总（沙箱绝对路径已换成 `$PS_*` 环境变量名）。


---

## 原文：README.md

### shoulder-s4：体检 #13 截面保持修正 corrSF（2026-12-06，沙箱候选；未部署、未提交、未推送、没跑全套页面测试）

#### 先说明姿势
体检 #13 的姿势是 S-x0-y-135-z0。按 corrS 的驱动量出来是 θ 83.1°（上臂水平）、φ −44.7°（越过中线 45°）、ψ 19.6°，也就是「水平内收 / 交叉前屈 135°」，不是抬臂 135°。
所以「前屈 120–150° 区」按 y 角 120–150 来理解，对应水平面 φ 大约 −30 到 −60。
截面掉下来的原因：上臂前侧（骨局部 30–135° 扇区）被压在胸前，s=0.25 处的半径从 55–69 mm 压到 20–29 mm（工具：tools/secdiag.mjs）。
Cr 的压扁三角形集中在衬衫肩前，位置在静止时枢轴外 2–23 mm、前方 53–62 mm，姿势下离上臂轴只有 21–36 mm（tools/crdiag.mjs）。

#### 做法
- builder：`tools/s4-corr.mjs <in.glb> <params.json> <out.glb> [rep]`。
  - 只追加 morph 槽，新组 `extras.jointFix.corrSF`，offset 198，共 2 槽（左/右），皮肤 prim0 与衬衫 prim1 共用这 2 槽。
  - 只写 POSITION，不带 NORMAL。
  - 原 bufferView 逐字节保留（origViewMismatch 0）。
- 驱动：`corrWeightsS`（site/jointcorr-shoulder.js，不改）。
  - θ 网格 [55, 83.1, 110]，φ 周期网格 [−65, −44.7, −25, 90]，只有结点 (83.1, −44.7) 有形状，其余结点没有形状，所以结点外线性渐退到 0。
  - ψ 帐篷：tw0 19.6，tw [20, 45]。
  - 驱动是连续函数，不按姿势开关。连续性检查：15.5 万步，每 0.25° 的 Σ|Δw| 最大 0.0196（tools/contw.mjs）。
- 目标形状：在结点姿势下、含底版全部已有修正层，于焊接网格上求，然后经蒙皮线性映射求逆到绑定空间。
  - 截面保持：沿上臂离轴径向外推 h·sin²(a−c)，a 是骨局部极角。
    - 压扁方向 c（贴胸的一侧）和它的反方向不推，与之垂直的上下两侧推得最多，相当于截面被压扁时向两侧鼓、保持面积。
    - 只外推，不内收。
  - 掩码：
    - s 斜坡（沿当前上臂轴的相对长度）
    - 离轴半径斜坡 r [.06, .09]
    - 静止时在枢轴外侧 lat [−.03, 0]
    - 排除前臂和腿的权重
  - 位移场拉普拉斯平滑 5 次。
- 试过但弃用的：
  - 切向松弛 relax（按静止边长）：F/F90/Fl 上升。
  - 压扁侧也外推 hf：贴胸穿插 n 0→53–177。
  - 调大 h、加宽 s 窗：跟交叉肩胛姿势的接触对 n 变多（s4b 超门槛）。
- jointfix.js d118a071 = e74106d4 加 corrSF：GROUPS 末尾按 prims 展开（fn = corrWeightsS），info/return 加 corrSF / corrWeightsSF。模型没有 corrSF 时行为与原版逐行相同。
  - CPU 库：lib/rig.mjs 的 XG 加 ['corrSF', corrWeightsS]，lib/skinx.mjs 的 GR 加同项。

#### 候选（底 1ec689a1，jointfix e74106d4）
| 候选 | params | glb md5 | 大小 B（+增量） | 目标 L/R secMin（0.769/0.762） | 目标 L/R Cr（308/200） | 变差项（全量） | 衬衫×皮肤（xs3 ss，31 个非零权重姿势） |
|---|---|---|---|---|---|---|---|
| s4a | h 7 mm、c 60、s[−.05,.05,.35,.55] | efc20e905b5986d0006804eaa1df8bca | 10,446,368（+88,724） | 0.849 / 0.842 | 248 / 177 | 0（S-P25-E30-cross R n 24→33 离门槛 0.8；目标 R F90 5→11 刚好在门槛上） | 6 个姿势增加，其中 S-x-45-y-135-z-33 是 0→1（右袖口缝新增 1 对） |
| s4b | h 8 mm、c 80、s 同 s4a | 5dd03e146ef16d28284dfbd56dd5f781 | 10,446,924（+89,280） | 0.878 / 0.881 | 259 / 191 | **1**：scap S-P25-E30-cross R n 24→34（门槛 33.8） | 6 个姿势增加，同样有 0→1 |
| **s4c** | h 7 mm、c 70、s[−.05,.05,.28,.40] | **2fb5df8421d047b781dcf6d1562c55cc** | 10,418,640（+60,996） | **0.858 / 0.864** | **253 / 183** | **0**（离门槛最近的是目标 R F90 5→8，只用到门槛余量的一半） | 只有 S-P46.7-E0-cross 变了：2122→2134 |

s4c 衬衫×皮肤说明：S-P46.7-E0-cross 是肩胛前伸 46.7°，超出界面限位。这个姿势底版就已经有 2122 对贴颈肩穿插，s4c 改动后新增 370 对、消失 438 对，都在 y≈1.398、x≈±0.17–0.18，属于原有塌陷区内部的变动。其余 30 个姿势、REST、站姿完全不变；sp（衬衫×裤子）全部 0→0。

##### 全量验收（判据：new > base×1.2+5，或截面降 > 0.02）
- 覆盖：S420 共 211 姿势 × 左右；肩胛 85；交叉内收 3（S-KAIGE = 开哥 crossarm 姿势，源自 audit-a1/out/pose-crossarm-raw.json）；ga 101。逐候选写在 `qa/summary-<候选>.txt`。
- 非零权重的姿势只有 24 个：S420 3 个、scap「cross」12 个、ga 9 个。
- vdiff（8 个图元逐顶点）下面这些集合的顶点差全 0，三个候选都一样：
  - 站姿 1
  - 开哥 kaigeX 3（含 airchair / tear）
  - 交叉内收 ca 3（corrSF 权重 0）
  - sns111、N151、h108、abd149
- s4c 各集合合计（base → s4c）：
  - S420：Cr 18448→18342，secMin 和 371.17→371.53，n/L 不变
  - scap：Cr 5352→4800，secMin 151.37→152.57，n 1117→1117
  - ga：Cr 8521→8434
  - ca：不变
- 降采样（y135 子集 38 姿势，`out/y135-*.json`，与全量分开）：s4a/s4b/s4c 变差都是 0，secMin 均值 0.827→0.831/0.833/0.832。

##### 其他门槛（s4c，s4a/s4b 同样做过）
- 站姿顶点差 0；站姿肩区衬衫×皮肤 0→0。
- 页面 = CPU（`qa/pagecheck-site-s4c.txt`，11 个姿势：REST、站姿、3 个 S、2 个 scap cross、2 个 ga、S-x0-y-90、S-KAIGE）：
  - corrSF 权重 cpu−page 为 0。
  - 各图元 minusREST 在目标姿势 ≤ 0.001 mm。
  - S-KAIGE 衬衫 0.023 mm，底版站点同值（`qa/pagecheck-site-base.txt`）。
  - errs []。
- 重放两次 md5 相同：build/s4c-r1/r2 都是 2fb5df84（s4a efc20e90 ×2，s4b 5dd03e14 ×2）。
- 结点自检：结点姿势下的位置与目标差 0.008 mm。

#### 显存与内存估算（没跑浏览器 heap）
- 共 200 槽（原 198 + 2）。
- jointfix 只保留有组的图元：skin 74、shirt 86、pants 84，合计 244（原 240）。
- morph 纹理：
  - 皮肤：25,861 × 2 × 16 B ≈ 0.83 MB（皮肤没有 NORMAL 槽，按 1 列算）。
  - 衬衫：28,571 × 2 × 2 × 16 B ≈ 1.83 MB（衬衫已有 NORMAL 槽，按 2 列算）。
  - 合计约 **+2.7 MB 显存**。
- GLTFLoader 加载时临时内存约 +3.2 MB（135,136 顶点 × 2 槽 × 12 B）。
- s4c 皮肤槽的数据为空（s 窗在袖口前结束），实际稀疏顶点只有衬衫 3459 + 2170 个。

#### 对比图（同机位，线上 1ec689a1 / s4a / s4b / s4c，tools/pshots.mjs，swiftshader）
- `qa/compare-s4.png`：14 个机位全集。
- 分组图：`qa/cmp-a.png`、`qa/cmp-b.png`、`qa/cmp-c.png`、`qa/cmp-d.png`。
- 放大图：`qa/zoom-s4-sleeve.png`、`qa/zoom-under-hem.png`、`qa/zoom-Lside.png`、`qa/zoom-9-ga90p40-L45.png`、`qa/zoom-2-x0y135-L45.png`、`qa/zoom-7-x45z33-L45.png`。
- 单张：`qa/shots/{base,s4a,s4b,s4c}/`。
- 自审结论：
  - 目标姿势上臂近肩处的袖子上下缘略饱满，侧面看袖顶靠颈侧的凹口变浅。
  - 没有新的暗斑、断线或鼓包。袖口下缘描边连续，仅随鼓起略弯。
  - ga90/p−40 的袖底双笔碎线底版就有，s4c 没有变多。
  - 站姿、开哥交叉背面、背面三张与线上逐像素相同。

#### 文件
- 快照：`s4a/`、`s4b/`、`s4c/`，各含 params.json、coach-v6j.glb、jointfix.js、build-rep.json、summary、MD5SUMS。
- 站点：`site-s4a/`、`site-s4b/`、`site-s4c/` = merge-a5f2/site 加上述两个文件（硬链接副本）。
- 工具：
  - 扫描、汇总、出图：tools/full.sh、summ.sh、cmp.py、q.sh、qn.sh、pc.sh、shots.sh、montage.py。
  - 诊断与检查：secdiag、crdiag、wts、contw、xssh、xsloc。
- 过程：progress.txt。


---

## progress 结尾（progress.txt，共 9 行，末 25 行）

```
18:00:35Z 开始 shoulder-s4（体检 #13）；底 1ec689a1（merge-a5f2 site 副本，jointfix e74106d4）；lib/site/tools 复制自 merge-a5f2
18:15:13Z 快照 s4a = f1（corrSF 2 槽 offset 198：θ[55,83.1,110]×φ[-65,-44.7,-25,90] 结点 (83.1,-44.7) ψ tw0 19.6 tw[20,45]；截面保持外推 h 7 mm × sin²(a−60)，s[-.05,.05,.35,.55] r[.06,.09] lat[-.03,0] sm5）efc20e90；s4b = e1（同，h 8 mm、c 80）5dd03e14；各重放两次 md5 同。试过：切向松弛 relax（F/Fl 升）、压扁侧外推 hf（贴胸穿插 n 0→53–177）→ 弃。开始 full 扫描
18:19:09Z full base done
18:24:33Z full s4a done
18:29:29Z full s4b done
18:34:57Z full s4a/s4b 完成：s4a 变差 0（最接近门槛 S-P25-E30-cross R n 24→33、目标 R F90 5→11 = 门槛）；s4b scap S-P25-E30-cross R n 24→34 超门槛 → s4b 不过。追加 c1–c7（窄 s 窗、c、sm、r）：快照 s4c = c5（s[-.05,.05,.28,.40]、h 7 mm、c 70、r[.06,.09]、sm5）2fb5df84，重放两次同；开始 s4c full
18:40:31Z full s4c done
S4CDONE
18:52:53Z s4c 全量：变差 0（最近门槛：目标 R F90 5→8，用了余量 0.5）；目标 secMin 0.858/0.864、Cr 253/183；vdiff 站姿/kaigeX/ca/sns111/N151/h108/abd 全 0；xs3 ss 只有 S-P46.7-E0-cross 2122→2134（超限 46.7° 原有塌陷区内 +370/−438），其余 30 姿势不变；s4a 有 S-x-45-y-135-z-33 ss 0→1（右袖口缝）。pagecheck s4a/b/c corrSF cpu−page 0、minusREST ≤0.001 mm（S-KAIGE 0.023 = 底版同值）。出图 qa/compare-s4.png、cmp-a..d、zoom-*：无可见瑕疵。README 完成（未部署、未提交、未推送）
```
