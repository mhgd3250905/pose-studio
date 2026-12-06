# spine-f1

> 部位：spine｜状态：失败停止 / 未采用｜部署：—
> 摘要：胸/腰前屈第一轮，最终候选 f1k（glb +58%，NORMAL 槽致暗斑）
> 脚本与参数：`tools/joint/spine/spine-f1/`（数据与候选 glb 在 Drive 存档，见 `docs/ARTIFACTS.md`）
> 以下为原版本目录 README / REPORT / progress 原文汇总（沙箱绝对路径已换成 `$PS_*` 环境变量名）。


---

## 原文：README.md

### spine-f1：体检 #6 腰/胸前屈衬衫自折修正（2026-12-05，沙箱候选；未部署、未提交、未推送）

**结论：不建议上预览。** 统计数字基本做到了接近 V5，但同机位出图发现**裤子出现肉眼可见的瑕疵**，比现网差：
- 裤后腰到臀部有大片暗斑和碎描边线；
- 侧面看，裤前上沿鼓出一个方块状的包。

另外，衬衫×裤穿插在 9 个姿势上超出 ±6，两次修正都失败，已按规则停下。合并候选 merge-a5f1 已建好、数字核对过，但**没跑测试套件**（单独版验收没过）。

底版：现网 joint 预览 4015cf3c（seam-shoe-deploy/site，glb 098b646d，jointfix 90b1f83e）。

#### 最终候选 f1k
- **构成**：f1h + 胸角点 s2 + 髋屈渐退 hipFade。
- **参数**：`f1k/params.json`。
- **产物**：glb `f1k/coach-v6j.glb`，md5 639f87e9，15 427 240 B；页面目录 `site/`。

##### 做法
1. **corrSL（腰）**
   - 驱动：spineLower。作用于衬衫 prim1 和裤 prim2，共 33 槽。
   - 目标：在 5×3×3 结点网格（x −30/−15/0/25/50，y ±30，z ±25）上，取「V5 权重 × g」作为 v6j 当前位置的目标。部分结点另做压缩区松弛（R6）。
   - 插值：三线性，ANOVA 槽加角点槽，再加 5 个层级加密帽。
2. **corrST（胸）**
   - 驱动：torso。作用于衬衫，共 27 槽，结点 4×3×3。
3. **本次续跑的改动**
   - **f1h**：(50,30,12.5) 加密帽改为 g0、不做松弛。这个姿势回到现网，sns111 变差项从 1 降到 0。
   - **f1i → s2**：胸角点 (30,−25,20) 和 (30,25,−20) 设为 g1，(30,25,20) 和 (30,−25,−20) 设为 g0.5。原来四个角点都是 g0.25，审计 ST 角点的 Th.L 均值 23.6，改后降到 6.2。
   - **hipFade**（新）：corrSL 权重再乘 Π(1 − smoothstep(大腿局部总转角; 30°, 60°))。
     - 原因：结点目标是在腿中立时求的。屈髋 112° 时（开哥 air chair、撕腿）它和髋 corr 叠加，会让裤子 isect 从 4 升到 31、fold 从 19 升到 75，撕腿 local 从 122 升到 188。
     - 加上后这 3 个姿势逐值等于现网。
     - 实现：cfg.sides 里加入 leftThigh/rightThigh，页面 corrUpdate 就会读入这两根骨；整体仍是关节角的连续函数。
4. **页面与运行时**
   - `site/jointcorr-spine.js`（87b534bd）：新增 hipFade。缺省时与 f1h 逐位相同。
   - `site/jointfix.js`（ab2f811c）：GROUPS 加 corrSL 和 corrST。

##### 数字（ascan 与 audit-a1 同口径；现网 / V5 / f1k）
| 项 | 现网 | V5 | f1k |
|---|---|---|---|
| 腰前屈 25° SL-x25-y0 Lu.L | 73 | 0 | **0** |
| 腰前屈 25° + 扭转 30 SL-x25-y30 Lu.L | 305 | 11 | **11** |
| 同上，扭转 −30 | 209 | 34 | 35 |
| 全躯干前屈 SF-max L / F / Cr | 312 / 119 / 76 | 178 / 198 / 497 | **154 / 93 / 71** |
| SF-max 截面 | 0.578 | 0.726 | 0.676 |
| 胸前屈组 ST Th.L 均值 | 51.2 | 0.5 | **6.2** |
| SL 组 Lu.L / F / Cr 均值 | 103.7 / 41.4 / 136.7 | 48.1 / 57.1 / 180 | 52.9 / 26.3 / 61.3 |

##### 验收
- **sns111 降采样（f1k 对现网）**
  - 变差 2 项，都是 Th 截面「鼓包回落」：SF-max-min-min 1.036 → 1.010，SF-max-max-max 1.026 → 1.000。按字面口径（截面降 >0.02）算变差，但新值都不低于静止面积 1.0，不是塌陷。
  - 如果要求字面 0 项，可退回 s1（另两角保持 g0.25）：变差 0，ST Th.L 均值 17.9。
  - 均值：Lu.L 72.9 → 55.0，Th.L 9.8 → 1.8，Lu.Cr 85.5 → 53.8。
- **顶点差**（tools/vdiff.mjs，8 个图元）：以下姿势集全部 0。
  - 站姿 1、h108、abd149、S420（211）、肩胛 scap85、ga101、开哥 3。
  - 因此髋 108、外展 149、肩 S420、肩胛组合变差都是 0。
- **衬衫×皮肤**：0 → 0。
- **衬衫×裤**（xs3，噪声口径）：总量 3830 → 3803，但单姿势超出 +6 的有 **9 个，验收不过**：

  | 姿势 | 现网 | f1k | V5 |
  |---|---|---|---|
  | SL-x50-y−30-z0 | 94 | 244 | 202 |
  | SL-x50-y15-z0 | 138 | 207 | 165 |
  | SL-x25-y−15-z25 | 7 | 45 | 3 |
  | SL-x25-y15-z−25 | 5 | 41 | 0 |
  | SL-x25-y30-z25 | 0 | 38 | 0 |
  | SL-x25-y−30-z−25 | 0 | 9 | 12 |
  | SF-max-min-0 | 19 | 34 | 14 |
  | SF-max-max-0 | 17 | 32 | 15 |
  | SL-x50-y−15-z12.5 | 210 | 217 | 213 |

  位置：衬衫前腹（静止 y 1.05–1.10）折进裤前，侧摆处在 y 1.00 附近。
  - **第一次修正 f1j**：结点目标后做「衬衫在裤外」盲推（lib/spguard.mjs guard）。结果反而大幅变差：SF-max-min-0 19 → 1070，28 个姿势的总量 1664 → 5395。
  - **第二次修正**：guardIsect，只推真相交的点，并自证不变差。在结点上基本无效：x50y0 165 → 150，其余结点自动回退。
  - 两次失败，按规则停止。
- **腰缝缝隙**：0 mm（≤0.15）。
- **页面 = CPU**（tools/pagecheck.mjs，11 个姿势，含 hipFade 45° 半权与 air chair 零权）：
  - 衬衫和裤子 minusREST 差 0；corrSL/corrST 权重 cpu−page ≤ 1e−16；errs 0。
  - 皮肤 prim0 有 13–56 mm 差，现网同样姿势逐值相同，是 toon 安装造成的已知现象，与本改动无关。
- **重放**：sp-corr(f1k) 连跑两次 md5 相同（639f87e9）。

##### 观感（同机位对比图）
- `qa/compare-f1k-a.png`：弯腰 25° 与弯腰 25°+扭转，侧面和背面。
- `qa/compare-f1k-b.png`：全躯干前屈侧面和背面、三分之四侧、站姿。
- 每张图三列：现网 / 候选 / V5。
- 现象：
  - 候选裤后腰到臀部有大片暗斑和碎描边，侧面裤前上沿鼓出方包；衬衫本身比现网顺。站姿三者一致。
  - 诊断（`qa/compare-nn.png`，f1k-nn 去掉 NORMAL 槽，glb 12.2 MB）：暗斑消失，说明暗斑来自 morph 法线增量。这与 armpit-a5 的结论一致：toon-r6 用的是 toonN+Δn，morph 法线在它上面会出错。
  - 但裤前鼓包和后腰褶线仍在，这部分是几何问题：只在权重差掩码带内的裤顶点被拉到 V5 位置，和带外 v6j 形状之间形成台阶。
  - **结论：裤子 prim2 不宜用「V5 份额」做目标。**

##### glb 体积与内存
- **glb**：现网 9.76 MB；f1k 15.43 MB（+5.66 MB，+58%）；去掉 NORMAL 槽是 12.23 MB。
- **morph 槽**：现网 217 个，f1k 310 个。增量是衬衫 +60（61 → 121），裤子 +33（84 → 117）。
- **JS 堆峰值**（heapcheck 默认页）：现网 54.9 MB，f1k 42.9 MB。差值在噪声范围内；这个指标不计 ArrayBuffer，所以看不出 morph 的占用。
- **估算的真实增量**：
  - CPU 端稠密 morph 属性（位置 + 法线）约 +72 MB；现网这部分约 166 MB。
  - GPU morph 纹理约 +97 MB。
  - 这对手机来说偏大。
- **减槽 / 降精度方案**：
  1. 去掉 NORMAL 槽：内存减半（+36 MB / +48 MB），glb 12.2 MB，同时消除暗斑。
  2. 删掉加密帽和低效角点：corrSL 33 → 约 24，corrST 27 → 19。
  3. 最省的做法：页面在 CPU 上按稀疏 D 做 Σ wₖDₖ，结果写进每图元 1 个动态 morph 槽。稀疏数据约 9 MB，GPU 只多 2 个槽。代价是要改 jointfix。

#### 合并候选 merge-a5f1（已建，未测，不建议）
- **重放顺序**：
  1. seam-shoe 链，得到 098b646d；
  2. `node tools/sp-corr.mjs build/base-098b646d.glb f1k/params.json f1k/coach-v6j.glb`，得到 639f87e9；
  3. 在 armpit-a5 目录运行 `node tools/sa-corr.mjs <f1k.glb> a5e.json merge.glb`，得到 061bf255（连跑两次相同）。
- **为什么先 spine 后 SA**：
  - corrSA 是在站姿下求的，而 corrSL/ST 在站姿时为 0；corrSL/ST 的结点又只转脊柱骨。所以两种顺序得到的槽数据都和各自单独版逐值相同。
  - 实测 slotcmp：corrSL、corrST、corrSA 槽数据最大差都是 0；cfg 除 corrSA 的 offset（175 → 235）外全部相同。
- **数字核对**：
  - 合并版对 a5e 的顶点差：站姿、h108、abd149、S420、scap85、ga101、开哥 3、颈 N151 全部 0，所以 armpit-a5 的数字原样成立。
  - 合并版对 f1k：sns111、sp、xs3、腰缝、开哥 dscan 逐值相同。
- **jointfix.js**（e74106d4）：在 spine-f1 版基础上手工加 corrSA。GROUPS 末尾依次是 corrSL、corrST、corrSA；info 和返回值都加上 corrWeightsSA。
- **没做的**：合并版的 pagecheck 和测试套件都没跑（单独版验收没过）。

#### 测试
- f1k 的测试套件只跑到 full 中途就停了：发现观感问题后，按「验收不过即停」只结束了本任务自己的进程。
- jointr3、jointr1、smoke、jointfab、side 都没跑。

#### 文件（md5 见 MD5SUMS）
- **候选**：`f1k/`（params、glb、rep）和 `site/`（glb 已换成 f1k；底版另存为 `build/base-098b646d.glb`）。
- **诊断**：`f1k-nn/`（无 NORMAL），以及 `f1h/`、`f1i-s1..s3/`、`f1j/`（guard 失败版）。
- **代码**：
  - builder：`tools/sp-corr.mjs`（新增 guard/hipFade 两个键，缺省时与 f1h 逐字节相同）
  - `lib/spnode.mjs`、`lib/spguard.mjs`、`site/jointcorr-spine.js`
- **合并版**：`merge-a5f1/`（build、site、lib、tools、out）。
- **对比图**：`qa/compare-f1k-a.png`、`qa/compare-f1k-b.png`、`qa/compare-nn.png`；单张图在 `qa/shots-f1k/{base,cand,v5}/`。
- **快照**：`snap/f1k.tar.gz`（不含 glb，可以由 params 重放）。

#### 建议下一步（需开哥定）
1. corrSL 去掉裤 prim2，只改衬衫，同时冻结腰缝点，使缝不开。之后重查 xs3。
2. 全部改为 normals:false。
3. 胸组 corrST 只改衬衫，衬衫部分在对比图里没看到瑕疵（但还没有单独出胸前屈机位的图），可以考虑先单独拆出来出一版：ST Th.L 51 → 6，`normals:false`。
4. 拆出后再按上面的方案减槽。


---

## progress 结尾（progress.txt，共 17 行，末 25 行）

```
12:14:27Z 开始 spine-f1；site=seam-shoe-deploy/site(4015cf3c) 拷贝；lib=seam-shoe/lib
12:25:20Z 诊断：v6j 相对 V5 把腰带（y0.85–1.0）权重 spineLower→pelvis、胸带（1.15–1.30）spineUpper→torso(S1)。oracle（每姿势精确 V5 权重目标）复现 V5 数字；纯 V5 在后伸/x50/侧屈 F 变多 → 结点增益搜索 tools/gsearch.sh
12:37:02Z f1a：corrSL 7 槽（x25 结点 g1、x0 侧屈 g0.5，后伸/x50 g0）+ corrST 19 槽（g1）；glb c23d9af9 12.09MB；SL/ST 接近 V5，x50/SF-max 未改善（任何 V5 份额都使 Cr 超 base×1.2+5）。快照 snap/f1a.tar.gz。下一步：x50 结点做压缩区松弛目标
12:44:08Z 压缩区松弛（lib/sprelax.mjs：拉普拉斯 10 + 面积恢复外鼓 10 + 互穿推开 6，参数 out/R6.json）：x50-y0 g0.75 L181→133 Cr≤base；搜索 g∈{0,.5,1}+R6 于 G1 全结点（tools/rsearch.sh）
12:55:27Z f1b 构建（corrSL 14 槽：x25 g1；x0 侧屈/右扭、x-15 右扭、x50 y-30/0/30 松弛 R6；corrST 19 槽 g1），13.22 MB；跑回归 tools/regall.sh
13:06:19Z f1b sns111：Th 基本解决、Lu 均值降，但变差 43 项（y×z 交互、x50 组合）→ f1c 加角点槽（三线性补全）：腰角点按搜索选（V5/松弛/0），胸 x15/30 角点 V5
13:14:11Z f1c sns111 变差 8（Th sec 3 项为 >1 鼓包回到 ~1、x25 内部 Cr、x50 组合）→ f1d：x25 角点 2 个改 V5+松弛、x25 内部 4 个层级加密帽（V5）、胸 x30 y±25 及角点 g0.7
13:19:32Z f1d sns111 变差 4（Th sec 2 项 >1→~1、SF-max-max-min Cr、SL-x50-y30-z12.5 n）；快照 snap/f1d.tar.gz（不含 glb，可由 params 重放）。f1e：胸 x30 角点 g0.4、腰角点 (50,30,-25)=0、(50,30,25)=松弛 g0、mbits 10
13:28:13Z f1f（胸 x30 角点 g0.25、腰 (50,30,±25)=0）sns111 变差 1（SL-x50-y30-z12.5 Lu.n 328→466）→ f1g 加 (50,30,12.5) 加密帽（松弛 g0.5）
13:32:37Z 续跑（新子代理）：f1g sns111 变差 1（SL-x50-y30-z12.5 Lu.n 447，其余指标均改善；剩 pants下前×shirt中前 非局部 279）→ f1h 搜帽增益 h0/h25/h25n
13:37:48Z 帽增益单姿势：h0 n327 L112（≈现网 328/113）；h25 n438、h25n n474 → 选 h0（(50,30,12.5) g0 不松弛，该姿势回到现网）= f1h（params version 改名，glb 与 f1h-h0 同 builder 输出）
13:41:42Z f1h sns111 变差 0（✓）。但 ST 审计角点（x35 ±30 ±20）Th.L 均 23.6（f1b 3.5，V5 0.5）因 f1e 起胸角点 g0.25 → f1i 搜胸角点 s1/s2/s3（只扫 ST/SF 子集）
13:59:25Z f1i：胸角点 s1（(30,-25,20)(30,25,-20)=1）tf 变差 0、ST 审计 Th.L 均 17.9；s2（另两角 0.5）ST 均 6.3、tf 仅 2 项 Th sec 鼓包回落（1.036→1.010、1.026→1.000）；s3（全 1）ST 均 0.6≈V5、sec 1.026→0.982。选 s2。另发现 f1h 回归缺口：xs3 衬衫×裤 9 姿势 >+6（衬衫前腹 y1.05–1.10 折进裤前）、开哥 air chair 裤 isect 4→31 / fold 19→75、撕腿 local 122→188（corrSL 在屈髋 112° 下叠加）→ f1j：+ hipFade（大腿总角 30→60° 渐退）+ guard（lib/spguard.mjs 衬衫在裤外守护）
14:04:20Z f1j（guard 盲推版）xs3 大幅变差（SF-max-min-0 19→1070，总 1664→5395/28 姿势）→ 第一次失败；第二版 guardIsect（只推相交衬衫点、自证不变差）在底形结点上几乎无效（x50y0 165→150，其余回退）→ 第二次失败，按规则停止 xs3 修正。最终候选 f1k = f1h + 胸角点 s2 + hipFade（无 guard）
14:14:25Z f1k 回归：sns111 变差 2（仅 Th sec 鼓包 1.036→1.010、1.026→1.000）；xs3 9 姿势 >+6（同 f1h，按规则不再修）；腰缝 0；开哥 3 姿势逐值=现网。site/model 换为 f1k glb，底版另存 build/base-098b646d.glb
14:31:14Z 同机位出图（qa/compare-f1k-a/b.png）：候选裤后腰/臀部大片暗斑与碎描边线、侧面裤前上沿鼓包，观感明显差于现网与 V5 → 停测试（full 跑到一半，已只杀本任务进程），先诊断是否为 NORMAL 槽（toon-r6 toonN+Δn，armpit-a5 同一现象）
14:36:39Z 收尾：README.md、MD5SUMS、snap/f1k.tar.gz；f1k 不建议上预览（裤子观感瑕疵 + xs3 9 姿势）；merge-a5f1 已建（061bf255）并核对数字，未跑测试；无本任务进程残留
```
