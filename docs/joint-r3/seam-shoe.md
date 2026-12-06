# seam-shoe

> 部位：waist｜状态：已上 joint 预览 → 过程版｜部署：4015cf3c（#38，经 seam-shoe-deploy）
> 摘要：腰缝 corrHS 18 + 鞋口双面
> 脚本与参数：`tools/joint/waist/seam-shoe/`（数据与候选 glb 在 Drive 存档，见 `docs/ARTIFACTS.md`）
> 以下为原版本目录 README / REPORT / progress 原文汇总（沙箱绝对路径已换成 `$PS_*` 环境变量名）。


---

## 原文：README.md

### seam-shoe：体检 #3 腰缝开裂 + #10 鞋口透空 修正候选（2026-12-05，沙箱，未部署、未提交、未推送）

底版：现网 joint 预览 c99cbe3e（`merge-s3w2-deploy/site`，glb 38a9564d，jointfix 221716d3，toon-r6 3607068c）。候选站点 `site/` = 底版 + 下列 3 个文件（`diff -rq` 只有这 3 个不同）：

| 文件 | 底版 | 候选 |
|---|---|---|
| model/coach-v6j.glb | 38a9564dbb31a61748b86e51f9682edd（9,739,612 B） | **098b646dda20f4a18c0c981e375253d1**（9,763,884 B，+24 KB） |
| jointfix.js | 221716d35ec686cb3002e7a83b23b5e2 | **90b1f83e06921ff108e09c83cfa80a86** |
| toon-r6.js | 3607068cf92abfba7dd19741beb42c61 | **cbbf2f9599b7a2c3c64e8e7d7fd5a3cb** |

#### #3 腰缝（SS-A）
- 根因核对：开裂来自 **r3c2 髋修正 `jointFix.corr`（裤子 prim2，槽 0–17）**，不是 corrA（H1 外展凹陷，槽 84–113，缝上已一致）。衬衫|裤同位缝点 457 对（衬衫 48 个顶点；体检说的「29」是阈值口径），corr 18 个槽在裤侧都有位移（最大 3.85 mm，rightHip_f150_a-30），衬衫侧为 0（`tools/diag3.mjs`）。
- 做法：新增组 **corrHS**（`tools/hs-corr.mjs`，只追加槽，原 BIN/bufferView 逐字节保留）：prims [1]（衬衫）、18 槽、offset 157；衬衫缝点增量 = 裤侧解码后的 float32 原值（值视图不加指数滤波 → 缝点上逐位一致），衬衫其余顶点 0、其他图元零 accessor。驱动配置逐字段复制自 corr，页面/CPU 都用同一个 `corrWeights` → 权重与 corr 逐位相同（自检 2000 组随机双腿 0 差），全范围连续、站姿权重 0。
- jointfix：GROUPS 末尾按 prims 加 corrHS（fn = corrWeights），info/返回值加 corrHS / corrWeightsHS；模型没有 corrHS 时与原行为相同。CPU 库 `lib/rig.mjs` 在 XG 里加 corrHS。
- 数字（CPU，`tools/seamscan.mjs`，口径同 audit-a1 auditscan 的缝线分离）：

| 姿势集 | 腰缝最大 现网 → 候选 | 全部缝最大（候选） |
|---|---|---|
| audit H 组 38 | 3.214（H2-f150）→ **0** | 0.149（fit-stand 皮肤|衬衫，现网同值，与腰缝无关） |
| 髋 108 | 3.231（H3-L135_60-R135_-30）→ **0** | 0 |
| 双屈髋扫描 D 96（f 0–150 步 10 × a −30…60） | 3.221（f150 a0）→ **0** | 0 |
| 不对称深屈 A 552（fL,fR 60–150 × aL,aR −30/0/30/60） | 3.453（L105_0-R150_-30）→ **0** | 0 |

- 变差检查：
  - 顶点差（`tools/vdiff.mjs`，全部 8 图元）：站姿 0；sns 638（含 sns 111、S 组 210 = S420）0；ga 101 / scap 85 / fit 4 都是 0；kaige 3 里变 2（air chair、撕腿，带髋屈）；audit 330 只有 H 组 27 + K 组 24（都带髋屈 90）变；abd 149 变 26；h108 变 78。所有变化都只在衬衫 48 个缝点上（其他顶点最大差 0）。
  - h108 / abd 变化姿势（78 + 26）按 merge-s3w2 口径（w2-dscan GEO）：isect/local/fold、D、S10/15/20 逐值相同，**变差 0**。
  - 衬衫×裤 穿插：w2-dscan 的 xs 每姿势 +75…+255，但这是计数口径问题——它跨图元不排除共位缝边三角形，缝点重新重合后「贴边」三角形对又被算进来（REST 本身就有 2183 对这种）。改用跨图元也排除共焊接顶点的口径（`tools/xs2.mjs` 的 adj，REST = 0）：每姿势 +0…+4（19 个姿势 +1…+4，合计 +26），**没有超出 ±6**。
  - audit H+K 86 姿势（auditscan，区域 n/L/F/F90/Fl/Cr/截面/BF）：**变差 0**（合计 n 2726→2742、L 536→546、F 61→53、F90 616→618、Fl 26968→26906、Cr 924→922）。
  - 页面 = CPU（`tools/pagecheck.mjs`，15 姿势含 H2-f150/f120、H3、D、A、K、F、S、SL）：衬衫/裤 cpu−page 0、corrHS 权重差 0、errs 0。皮肤 prim0 在 kaige/fit-squat/SL 有 13–45 mm 的 minusREST 差，底版同值（toon faceFix 改头部静止位置随头转动，既有现象）。

#### #10 鞋口（SS-B）
- 做法（只改材质，`toon-r6.js`）：v6j 下给**鞋帮**（材质名 shoe 的图元里静止最高的那个，9414 顶点）单独一份 toon 材质：`DoubleSide`，片元加 `SHOEIN` 分支——背面画暗色 `mix(alb×0.32, 描边墨色, 0.4)`。其他材质不改、几何不改；描边不动（屏幕空间描边的 G 缓冲仍只画正面；?ssol=0 外壳描边不动）。`?shoein=0` 可关；V5/v3r3 不变。
- 为什么只鞋帮：三个鞋图元分别试双面（`qa/shots-prim`）。只鞋帮双面就能让所有透空归零；鞋带/装饰（12006）双面一点不减少透空，鞋底（4138）只减少一部分。两者双面还会在轮廓抗锯齿处多出像素差（近景站姿 484 → 只鞋帮 176）。
- 数字（页面出图 560×700；透空 = 透明导出里被前景包围、不连画面边界的 alpha=0 像素，`tools/holes.py`；`qa/shoe-metrics.txt`）：
  - 跖屈 50 + 内旋 30 + 内翻 25：前 294→0，转 25° 1015→0，俯视 35° 1074→0，侧/后 0→0。
  - 跖屈 50：转 25° 764→0，俯视 275→0，前/后 0→0；**侧视 86→86 没变**：这是脚跟后上方袜子与鞋跟领口之间的几何缝，视线从鞋口上方穿过去，那里没有任何面可画，改材质改不掉。
  - 跖屈 50 + y30 z25（外旋+外翻）：前 8→0，转 25° 293→0，俯视 1123→0，侧 1→1。背屈 25 + y30 z−25：后 847→0；转 25° 的 470 是两脚之间的空隙，与鞋口无关，现网同值。
  - 站姿全身 4 个视角（前/转 25°/侧/后，2.6 m）：**逐像素差 0**。站姿脚部近景（0.8 m）：差 176/126/59/101 px，都是鞋帮轮廓内侧 1 px 抗锯齿边（背面子采样替换了原来的背景子采样），色差多数 ≤24 级，看不出来。
  - ?ssol=0 外壳描边：能正常出图，errs 0，鞋口内壁也变成暗色（现网在这里显示外壳描边色）。

#### 测试（`tools/run.sh`，端口 8963–8965，单浏览器顺序跑）
见下方「测试结果」。

#### 重放
`bash tools/build.sh <out>` = shoulder-s3/merge-s3w2/tools/build.sh 全链（merge-s2 5372cac0 → s3-corr ra → s3-corr rb → s3-fade 270 90 → w-build params-w1 → w2-corr → 5-merged，校验 = 38a9564d）→ `tools/hs-corr.mjs` → 6-hs.glb 098b646d。`--from-deploy` 跳过 1–5，直接用部署版 38a9564d。hs-corr 两次运行输出逐字节相同。

#### 文件
- 工具：`tools/diag3.mjs`（缝点各槽一致性）、`hs-corr.mjs`（builder）、`build.sh`、`seamscan.mjs`、`vdiff.mjs`、`w2-dscan.mjs`（拷贝）、`xs2.mjs`、`auditscan.mjs`（拷贝）、`pagecheck.mjs`（拷贝 + corrHS 权重）、`shots.mjs`（现网/候选同机位出图）、`holes.py`、`compare.py`、`mkposes.py`、`run.sh`。
- 库：`lib/`（merge-s3w2 版 + corrHS + export readAccS；`isect.mjs` 加 crossAdj 选项，默认行为不变）。
- 数据：`out/`（seam-*、vdiff-ssa.json、h108-/abd-*.json、xs2-*.json、aud-HK-*.json、姿势表）。
- 图：`qa/compare-seam.png`、`qa/compare-shoe.png`；`qa/shots/`、`qa/final/`、`qa/shots-prim/`。
- 快照：`snap/ss-a.tar.gz`（只 #3）、`snap/ss-b.tar.gz`（#3 + #10）。过程 `progress.txt`。


---

## progress 结尾（progress.txt，共 10 行，末 25 行）

```
10:29:10Z 开始：建 seam-shoe，复制底版 site（c99cbe3e）与 merge-s3w2/lib
10:32:13Z SS-A：hs-corr.mjs 建 corrHS（18 槽 offset 157，衬衫 48 缝点）→ build/ss-a/6-hs.glb 098b646d；jointfix 90b1f83e；缝扫描 auditH/h108/D/A 完成
10:36:45Z dscan h108-base
10:41:24Z dscan h108/abd base+ssa 完成
10:50:28Z xs2（衬衫×裤 raw/adj）base+ssa 完成
10:58:00Z SS-B：toon-r6 鞋材质 shoeMat（DoubleSide + SHOEIN 背面暗色，只 v6j）
11:09:57Z SS-B 改为只鞋帮（静止最高的鞋图元，9414 顶点）双面：试验 p5/p6/p7 单独双面，p6 即可让鞋口透空归零（qa/shots-prim）
11:17:53Z 出图完成 qa/shots qa/final；shoe-metrics.txt
11:20:39Z 测试启动（tools/run.sh full jointr3 jointr1 smoke jointfab side1 side2，端口 8963–8965，bash pid 9435）
11:21:37Z 快照 snap/ss-b.tar.gz（toon-r6 鞋帮版 cbbf2f95）
```
