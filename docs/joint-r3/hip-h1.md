# hip-h1

> 部位：hip｜状态：已上 joint 预览 → 过程版｜部署：bc7e629a（#35）
> 摘要：髋 H1 corrA a18：外展凹陷修正 30 槽
> 脚本与参数：`tools/joint/hip/hip-h1/`（数据与候选 glb 在 Drive 存档，见 `docs/ARTIFACTS.md`）
> 以下为原版本目录 README / REPORT / progress 原文汇总（沙箱绝对路径已换成 `$PS_*` 环境变量名）。


---

## 原文：h1-final/README.md

### H1 髋外上侧凹陷修正 · 最终版 a18（2026-12-05）

开哥 air chair 姿势下，大腿外上侧（髋外下方）凹进去一块。本快照是修正后的最终版。
底版 = 现网 joint glb `94547d22`（k1b）。**未部署、未提交、未推送。**

#### 根因
r3 髋过渡带按「离大腿轴的极角」做 20°→160° 宽坡（为了防翻折）。外展时，凹侧（就是大腿外上侧）离髋 6–20 cm 的那段材料只分到一部分旋转份额 s<1，
绕髋枢轴「跟不上」θ·(1−s)，在大腿局部坐标里往骨轴方向转近，外轮廓就沉进了静止大腿外形里。外展 90° 时凹进约 3–4.5 cm。
这不是 corr 形状的问题：V5 13.6 mm，r3h19 41.8 mm，k1b 41.9 mm（airchair 左 D）。

#### 修法（corrA，新 morph 组，裤子 prim2）
- 目标形状：大腿肉不会因为外展变细。在关键姿势上把裤子顶点变到大腿刚体局部柱坐标里，外推量 Δρ = max(0, ρ_ref − ρ)（只往外推、不削肉、不改轴向位置）。
  再乘上几个连续的渐入渐退系数：髋缝、静止材料轴向、离枢轴半径、本侧、凹侧方位。外推场先做拉普拉斯平滑（sm 6），然后用 relK 20 理顺折缝。
- 驱动（`site/jointcorr-hipabd.js`）：每侧 Thigh 局部旋转做 swing-twist 分解，得到屈 f、展 a、扭转 ψ。
  权重 = tent(abd) × tent(flex) × tent(rot)，是分段线性的连续函数，**没有按姿势开关，也没有查表**。
  网格：abd [2, 45, 90(极点)]，flex [−90, −45, 0, 45, 90, 110]，rot [−150, −90, 0, 90, 150]，左右各 15 个，共 30 个形状。
  首末结点的形状恒为 0：a ≤ 2°（死区，静止腿 d0 自带 0.06° 外展）、屈伸超出网格、|ψ| ≥ 150° 时权重全 0，所以常规站姿、内收、纯屈伸逐位不变。
- a18 与 a16 的区别：材料渐入 mt 从 [−5, −1] cm 改成 [−6, 0] cm（坡更缓），relK 从 40 回到 20。
  a16 的 relK40 叠在 mt 边界上，会把折缝顶点拉穿（isect +10），并抬高 f90 附近的 fold，见下文「变差项」。

#### 前后数字（底 k1b → a18；D = 凹陷深度 mm，越小越好）
| 组 | D 均 | D 最大 | fold 均 / 最大 | 变差项 |
|---|---|---|---|---|
| **airchair（开哥）左 / 右** | 41.9 / 41.9 → **13.7 / 13.9** | | fold 18 → 19 | 0 |
| 外展组 abd（149 姿势，172 侧） | 24.6 → **6.1** | 46.1 → 32.3 | 7.2 / 64 → 6.6 / 68 | **0** |
| 原髋 108 | 25.9 → 18.5 | 50.0 → 49.1 | 19.8 / 130 → 19.6 / 135 | **0** |
| fit 8 | 13.9 → 13.0 | 42.3 → 39.5 | 13.2 / 75 → 12.9 / 72 | **0** |
| off-grid 24 | 29.3 → 16.2 | 32.8 → 27.7 | 11.5 / 50 → 10.8 / 50 | **0** |

- 变差判据：isect/local/fold 新值 > 底×1.2+5，或 D 新值 > 底×1.2+5，或截面 S10/S15/S20 降幅 > 0.02，都对比底版。
- 裤子×衬衫交叉对 xs：四组均值都和底版相同，说明 a12 那种裤腰盖住衬衫下摆的问题已经没有了（a12 abd 组 xs 均值 2173→1935）。
- regress（`qa/regress-a18.txt`）：非髋组 S1+S2、W1、W2–W4、W5、elbow、knee、squat 的顶点差全是 0；髋区 30 cm 外变化顶点 0；骨位置差 0。
- 余项：kaige-tear 左侧 D 34.6→32.3，基本没改善，原因不在外展凹陷（底版本身 isect 381），不属本修正范围。
  H2-f120-a60 D 50→41，大屈曲 + 外展超出 flex 末结点 110，只有部分覆盖。

#### 变差项
- a18：**0**。
- 擦边项：H3-L0_60-R90_60 fold 7→13（阈值 13.4），离阈值很近。
- 已淘汰的 a16 有 9 项变差，记在这里备查：abd 组 A-f0-a90-r-90 isect/local 5→15；
  h108 组 H1-f90-a90 isect/local 5→15、H2-f90-a90 isect/local 32→44，fold H2-f90-a60 3→10、H2-f120-a60 9→19、H3-L0_60-R90_60 7→16、H3-L90_60-R90_60 3→10。
  探针确认这些只在「mt + relK40」同时出现时才有。

#### 要换的文件（相对 site/）
| 文件 | md5 | 说明 |
|---|---|---|
| model/coach-v6j.glb | 40d31875c4bfce6030b319b2fac00ab3 | k1b(94547d22) + corrA（prim2 morph 78→108，corrA offset 78，30 个） |
| jointfix.js | a962d6ffd581313615c811d9f6ffe464 | 在 k1b/sk2 版（041cd529）上加 corrA 组、info、corrWeightsA；模型没有 corrA 时行为与原版逐行相同 |
| jointcorr-hipabd.js | 941f2da3674e13186bf818aa2b70e958 | 新文件，corrA 驱动 |

app.js、index.html 不用改。另附：`tools/h1-build.mjs`（builder）、`tools/params-h1-a18.json`（a18 参数）、`qa/`（扫描结果与回归）。
md5 全表见 `MD5SUMS`。

#### 合并说明（重要）
- merge-sk2 的 `c2bf6303` 正在上线。h1 的底版是 k1b `94547d22`，**这个 glb 不能直接替换 sk2 的 glb**：会丢掉 k2 膝（corrK k2，36 个）和 sk2 的其他改动。
- 正确做法：按 builder 顺序，在 sk2 成品上追加 H1：
  `node tools/h1-build.mjs <sk2 coach-v6j.glb c2bf6303> tools/params-h1-a18.json <out.glb> <rep.json>`。
  builder 只追加 morph 槽，原 BIN 逐字节保留。
- **corrA morph 槽偏移**：k1b 底上 prim2 有 78 个 morph（corr 0–17、corrK k1 48–77），corrA 在 78–107。
  sk2 底上有 84 个（corrK k2 36 个在 48–83），**corrA 在 84–113**。
  偏移由 builder 自动读出并写进 extras.jointFix.corrA.offset。运行时 jointfix.js 按 offset 取槽，不用手改。
- 已试建（只做验证，没有放进快照）：sk2 底 + a18 参数 → offset 84、targets 30、origViewMismatch 0，6252440 B。
- jointfix.js：sk2 的 jointfix.js 与 k1b 同为 041cd529，所以本快照里的 jointfix.js（a962d6ff）可以直接覆盖到 sk2 上。jointcorr-hipabd.js 是新增文件。
- 在 sk2 底上重建后建议复扫：外展组 abd、原髋 108、fit、off-grid、regress（regress 底换成 c2bf6303）。
  原因：k2 膝的形状和 corrA 叠在同一个裤子图元上，可能在大腿下段（t 约 0.3 m）有叠加。然后再上预览。


---

## progress 结尾（progress.txt，共 23 行，末 25 行）

```
开始 16:40:04Z hip-h1 目录；底 = 现网 joint site glb 94547d22(k1b)
16:46:24Z 诊断：凹陷指标 lib/hipdent.mjs；airchair 左 D V5 13.6 / r3h19 41.8 / k1b 41.9 mm（r3 过渡带拖拽，非 corr）；扫描 out/poses-abd.json 149
17:06:08Z 根因：r3 髋宽过渡带凹侧材料落后 → 外轮廓沉进静止外形；外展组 D 均 V5 10.7 / k1b 24.5 mm。
17:06:08Z 修：新 morph 组 corrA（site/jointcorr-hipabd.js，abd×flex×rot 帐篷）；builder tools/h1-build.mjs。a1 无扭转 D 9.3；a2 +rot D 4.3 但大外展负扭转 fold 变差 11 项；a3–a6 材料渐入/平滑 无效；a7 = a2 + 折缝松弛 relK20：节点 fold 回到底版，D 5.8/19.1，airchair 41.9→13.2
17:23:31Z a7 原髋108 f120×a30/60 fold 变差 3（腹股沟贴肚子）；a9 外侧半圈限制 D 变差；a10 flex 末端 90 覆盖不足；a11 = flex 末零结点 110 → f120 回底版、D 同 a7。off-grid 24 变差 0。开始 a11 全量
17:35:29Z a11 静止腿 corrA 权重 0.001（d0 自带 0.06° 外展）→ a12 = abd 首结点 2°（死区），其余同 a11
17:49:39Z a12 全量：外展组/原髋108/fit/off-grid 变差项 0；非髋组顶点差 0
17:52:10Z a12 自查图：airchair 裤腰侧被推出盖住衬衫下摆（裤穿衬衫）→ 加材料渐入 mt；a13/a14/a15（mt 下摆下 −7.5…−4.5 cm）大外展负扭转 fold 边缘超；a16 = mt [−5,−1] cm + relK40：结点 fold 回底版、下摆干净，D 7.1/19.7，airchair 15.4/15.6。开始 a16 全量
17:58:48Z 续跑（新子代理）：核 a16 产物，重建对比 md5
17:58:59Z a16.glb 重建 md5 一致 fbc96bd0（产物完整）
18:00:27Z a16 abdg 续扫 66/149（/tmp 中间件续）
18:03:55Z a16 abdg 完成 149/149
18:04:08Z a16 abd 组：D 均 24.6→7.3 最大 46.1→32.4；fold 均 7.2→7.3；变差 1 姿势 A-f0-a90-r-90 isect/local 5→15（a12 该姿势 5/5，无变差）。续扫 h108g
18:06:37Z a16 h108：变差 8（H1-f90-a90 isect 5→15；H2-f90-a90 isect 32→44；fold: H2-f90-a60 3→10, H2-f120-a60 9→19, H3-L0_60-R90_60 7→16, H3-L90_60-R90_60 3→10）；fit 变差 0
18:07:08Z 诊断探针（只扫 out/poses-probe.json 9 姿势）：p1=a12+relK40 无 mt；p2=a12+mt[-5,-1] relK20 —— 分辨变差来自 mt 还是 relK40
18:09:20Z 探针结论：isect +10（H1-f90-a90/H2-f90-a90/A-f0-a90-r-90）只在 mt+relK40 同时出现（p1、p2 都没有）→ a16 的 relK40 在 mt 边界上把折缝顶点拉穿；p2(mt+relK20)：isect 全回底版、xs=底版（下摆干净）、D 优于 a16，但 fold H3-L0_60-R90_60 7→14（阈 13.4，擦边）。下一步探 p3 mt[-6,0] relK20 / p4 p2+sm10 / p5 mt[-5,-1] relK30
18:10:49Z 探针 p3 最优（9 姿势全在阈内，H3-L0_60-R90_60 fold 13 擦边；airchair 13.7/13.9；xs=底版）→ 定为 a18 = mt[-6,0] cm + relK20（其余同 a12），开始 a18 全量（abdg/h108g/fitg/offg/regress）
18:16:21Z a18 abdg 149/149：变差 0；D 均 24.6→6.1 最大 46.1→32.3；fold 均 7.2→6.6 最大 64→68；xs 均同底版。续 h108g
18:20:55Z a18 h108g 108/108：变差 0（fold 均 19.8→19.6，isect 均 325.1→325.4）。续 fit/off
18:22:43Z a18 fit 8 变差 0、off-grid 24 变差 0。开始 regress（逐组 GROUPS=，结果追加 out/regress-a18.txt）
18:23:17Z a18 regress：非髋组（S1+S2/W1/W2-W4/W5/elbow/knee/squat）顶点差 0；髋区 30cm 外变化顶点 0；骨位置差 0 → out/regress-a18.txt。a18 全量变差 0 → 定 a18 为最终版，开始做 h1-final 快照
18:24:05Z 试建：h1-build a18 参数叠在 sk2 c2bf6303 上 → corrA offset 84、targets 30、原 BIN 一致（/tmp/h1-on-sk2.glb，只验证槽偏移，不入快照）。开始写 h1-final
18:24:44Z h1-final 快照完成（a18 glb 40d31875、jointfix a962d6ff、jointcorr-hipabd 941f2da3、README、MD5SUMS）。任务结束
```
