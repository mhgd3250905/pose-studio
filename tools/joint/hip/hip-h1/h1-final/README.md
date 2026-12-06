# H1 髋外上侧凹陷修正 · 最终版 a18（2026-12-05）

开哥 air chair 姿势下，大腿外上侧（髋外下方）凹进去一块。本快照是修正后的最终版。
底版 = 现网 joint glb `94547d22`（k1b）。**未部署、未提交、未推送。**

## 根因
r3 髋过渡带按「离大腿轴的极角」做 20°→160° 宽坡（为了防翻折）。外展时，凹侧（就是大腿外上侧）离髋 6–20 cm 的那段材料只分到一部分旋转份额 s<1，
绕髋枢轴「跟不上」θ·(1−s)，在大腿局部坐标里往骨轴方向转近，外轮廓就沉进了静止大腿外形里。外展 90° 时凹进约 3–4.5 cm。
这不是 corr 形状的问题：V5 13.6 mm，r3h19 41.8 mm，k1b 41.9 mm（airchair 左 D）。

## 修法（corrA，新 morph 组，裤子 prim2）
- 目标形状：大腿肉不会因为外展变细。在关键姿势上把裤子顶点变到大腿刚体局部柱坐标里，外推量 Δρ = max(0, ρ_ref − ρ)（只往外推、不削肉、不改轴向位置）。
  再乘上几个连续的渐入渐退系数：髋缝、静止材料轴向、离枢轴半径、本侧、凹侧方位。外推场先做拉普拉斯平滑（sm 6），然后用 relK 20 理顺折缝。
- 驱动（`site/jointcorr-hipabd.js`）：每侧 Thigh 局部旋转做 swing-twist 分解，得到屈 f、展 a、扭转 ψ。
  权重 = tent(abd) × tent(flex) × tent(rot)，是分段线性的连续函数，**没有按姿势开关，也没有查表**。
  网格：abd [2, 45, 90(极点)]，flex [−90, −45, 0, 45, 90, 110]，rot [−150, −90, 0, 90, 150]，左右各 15 个，共 30 个形状。
  首末结点的形状恒为 0：a ≤ 2°（死区，静止腿 d0 自带 0.06° 外展）、屈伸超出网格、|ψ| ≥ 150° 时权重全 0，所以常规站姿、内收、纯屈伸逐位不变。
- a18 与 a16 的区别：材料渐入 mt 从 [−5, −1] cm 改成 [−6, 0] cm（坡更缓），relK 从 40 回到 20。
  a16 的 relK40 叠在 mt 边界上，会把折缝顶点拉穿（isect +10），并抬高 f90 附近的 fold，见下文「变差项」。

## 前后数字（底 k1b → a18；D = 凹陷深度 mm，越小越好）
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

## 变差项
- a18：**0**。
- 擦边项：H3-L0_60-R90_60 fold 7→13（阈值 13.4），离阈值很近。
- 已淘汰的 a16 有 9 项变差，记在这里备查：abd 组 A-f0-a90-r-90 isect/local 5→15；
  h108 组 H1-f90-a90 isect/local 5→15、H2-f90-a90 isect/local 32→44，fold H2-f90-a60 3→10、H2-f120-a60 9→19、H3-L0_60-R90_60 7→16、H3-L90_60-R90_60 3→10。
  探针确认这些只在「mt + relK40」同时出现时才有。

## 要换的文件（相对 site/）
| 文件 | md5 | 说明 |
|---|---|---|
| model/coach-v6j.glb | 40d31875c4bfce6030b319b2fac00ab3 | k1b(94547d22) + corrA（prim2 morph 78→108，corrA offset 78，30 个） |
| jointfix.js | a962d6ffd581313615c811d9f6ffe464 | 在 k1b/sk2 版（041cd529）上加 corrA 组、info、corrWeightsA；模型没有 corrA 时行为与原版逐行相同 |
| jointcorr-hipabd.js | 941f2da3674e13186bf818aa2b70e958 | 新文件，corrA 驱动 |

app.js、index.html 不用改。另附：`tools/h1-build.mjs`（builder）、`tools/params-h1-a18.json`（a18 参数）、`qa/`（扫描结果与回归）。
md5 全表见 `MD5SUMS`。

## 合并说明（重要）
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
