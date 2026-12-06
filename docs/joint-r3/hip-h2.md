# hip-h2

> 部位：hip｜状态：失败停止（未部署）｜部署：—
> 摘要：髋 h2a/b/c：corrHF 12 槽，变差 79/71/16
> 脚本与参数：`tools/joint/hip/hip-h2/`（数据与候选 glb 在 Drive 存档，见 `docs/ARTIFACTS.md`）
> 以下为原版本目录 README / REPORT / progress 原文汇总（沙箱绝对路径已换成 `$PS_*` 环境变量名）。


---

## 原文：README.md

### hip-h2：体检 #12 不对称深屈髋 / 双屈髋腹前压扁（2026-12-06 CST，沙箱候选；未部署、未提交、未推送）

**结论：没有候选通过门槛，不建议上预览。** 同一问题（移动髋线折缝带 → 折缝带翻面 Fl 翻 2–3 倍、双腿 H2 的 n/L 上升）在 p1/p4/p11/p12/p15 上反复失败，按规则停止。全量回归没有跑，因为降采样已不过。

底版：线上 joint 6bd86583，glb 1ec689a16c61e563a7c342de92f70a4d（`build/base-1ec689a1.glb`），站点副本 `site/` = merge-a5f2/site（jointfix e74106d4，未改）。

#### 诊断（`tools/diag.mjs`、`diag2.mjs`、`fldiag.mjs`、`slice.mjs`、`rq.mjs`）
- **H2-f120 / H1-f120**：
  - 压扁三角形集中在裤子髋线折缝带，即静止 y 0.85–0.95 的前侧（t0 ≈ 0–7 cm）。
  - 大腿前面（静止 y 0.70–0.80）穿进下腹衬衫，属非局部 n。
  - 大腿局部半径：t 9–15 cm 的前侧扇区 6–7 cm，静止时 10 cm；内侧和后侧反而偏大。
  - 矢状切片上，折缝是尖 V，外侧（x 0.13）有锯齿小褶，也就是 toon 渲染里的碎线。
- **H3-L135_-30-R135_60**：HpL 局部相交中心在 (−0.03, 0.95, 0.07)，即耻骨前中线（左腿内收越过中线）。前视 BF 139/142，有可见翻面。
- 对照（同 5 姿势）：
  - V5：截面 0.91，Lu Cr ≈ 0，但 HpL n/Fl 更差。
  - 去掉髋 corr（诊断开关 `NOCORR=1`）：H3 L 282→219，但 Lu 变差。
  - corr 组合形状按两腿差衰减（`PAIRDIFF=20,60,20,60`）：H3 L 282→176，但 HpR/Lu 变差。
  - 三种都是此消彼长。两个开关只在 `lib/rig.mjs` 里，默认关。

#### 做法（builder `tools/hf-build.mjs`，md5 5d0c287e）
- 新组 **corrHF**：只追加 morph 槽，原 BIN 逐字节保留（origViewMismatch 0）。
  - 只写裤子 prim2，offset 198，**12 槽**。
  - 驱动：`site/jointcorr.js corrWeights`，配置是 flex [110,125,150,240] × abd [−30,15,60,90]，每侧屈 f × 展 a 帐篷函数，左右各 6 个。
  - f ≤ 110、f ≥ 240、a ≥ 90 的结点形状为 0。站姿权重 0。
- 腰线冻结：静止 y 0.945→0.975 渐退到 0。
  - 429 个缝点上全部槽的 delta 都是 0（`tools/hfchk.mjs`），所以腰缝 0 mm，衬衫不动，不需要同步 corrHS。
- 可选步骤（params 的 R 里开关）：
  - ⓪′ V5 份额
  - ⓪ 离枢轴距离保持
  - ① 大腿截面外推（同 h1 的 ρ_ref 表，全方位）
  - ② 接触压平
  - ③ 拉普拉斯/Taubin 松弛
  - ④ 切向松弛
  - ⑤ 面积摊开（可与 Taubin 交替）
  - ⑥ PBD 边长约束
- 世界位移 → 绑定空间：用线性部分求逆，再定点迭代 2 次（残差 0.000 mm）。
- **jointfix 未改**：候选不过，没接页面。若以后要接，GROUPS 末尾加 `...(cfg.corrHF ? cfg.corrHF.prims.map(pi => ({ C: cfg.corrHF, fn: corrWeights, pi })) : [])`，info/return 同 corrHS 写法。CPU 库 `lib/rig.mjs` 的 XG 已加 corrHF。

#### 快照（各重放两次 md5 同）
| 候选 | 内容 | glb md5 | 大小 B（底 10 357 644） | 稀疏顶点 |
|---|---|---|---|---|
| h2a | ① 外推 + ② 接触 + ③ 松弛 relK20 | 017d00aafbe31a127a7ff29a06046c30 | 11 235 516（+877 872） | 133 866 |
| h2b | 只有 ① 外推（= 探针 p1） | 323dcdd143bc520ece5f4ee1b2390c03 | 10 971 696（+614 052） | 102 776 |
| h2c | ⑤ 面积摊开 30 轮 + Taubin（λ 0.3/μ −0.32）（= 探针 p10） | 1c8ae0f8fe42880886a71c14c657c6a1 | 11 320 328（+962 684） | 135 247 |

显存估算：裤子网格 morph 84→96，增量 39 501 顶点 × 12 槽 × RGBA32F 16 B ≈ **7.6 MB**。其他网格不加，jointfix 按网格分组。

#### 降采样结果（auditscan 口径，audit H 组 14 姿势，`out/ds-*.json`，表 `out/ds-table.md`）
| 候选 | H3 HpL L | H3 HpL 截面 | H3 HpL Cr | H2-f120 Lu Cr | H2-f120 HpL 截面 | 变差项 | 合计 L（HpL/HpR/Lu） | 合计 Cr | 合计 Fl |
|---|---|---|---|---|---|---|---|---|---|
| 底版 | 282 | 0.502 | 925 | 1323 | 0.629 | — | 709/496/713 | 25 447 | 29 899 |
| h2a | 380 | 0.482 | 482 | 1403 | 0.635 | **79** | 1048/723/1237 | 24 160 | 37 980 |
| h2b | 371 | 0.502 | 592 | 1154 | 0.650 | **71** | 948/638/1034 | 21 953 | 40 967 |
| h2c | 265 | 0.502 | 915 | 1322 | 0.629 | **16** | 690/493/712 | 25 211 | 30 023 |

- 变差判据：new > base×1.2+5（n/L/F/F90/Fl/Cr、BF 四视角），或截面任一站降 > 0.02。明细见 `out/ds-cmp-*.txt`。
- 探针 p1–p16（5 姿势，`out/exp/q-*.json`，表 `out/q-table.md`，参数 `build/exp/*.json`）：只有 p6（不动折缝带）变差 1、p8（切向松弛）变差 2，但它们对目标项几乎没有改善。
- 腰缝：所有候选 0（auditscan 全缝最大 0.01 mm，是 kaige-tear 的皮肤缝，底版同值）。
- 截面只报了标准口径（auditscan 凸包），没有出现需要放宽口径的情况。

#### 图（CPU 光栅自查，不是页面图；候选不过，没开 Chromium）
- `qa/compare-cpu-base-h2b-h2c.png`：上排 H3 正面，下排 H2-f120 三分之四，从左到右为底版 / h2b / h2c。
  - h2b 两腿之间有可见红色翻面条，属可见瑕疵，不过。
  - h2c 与底版几乎看不出差别。
- 诊断图 `qa/diag/`：切片 sl-*、侧视 H1f120-side、H2f120-3q。

#### 没做 / 待定
- 全量：髋108 / 外展149 / 双屈髋96 / 不对称深屈552 / sns111 / S420 / 站姿 / kaige 3 / 膝110 / 衬衫×裤 xs2 / 页面=CPU / 页面对比图都没跑。
- 判断：纯追加 morph 的局部修正，一动折缝带就在 Fl/n 上变差。要明显改善，大概需要改驱动或权重层：
  - corr 组合形状加两腿差衰减 pairDiff，同时改 corrHS；
  - 或重做髋过渡带在 f ≥ 110 时的角宽。
  - 这两项都超出「只追加槽」。


---

## progress 结尾（progress.txt，共 6 行，末 25 行）

```
18:20:25Z 开始 hip-h2（体检 #12）；底 1ec689a1（merge-a5f2 site 副本，jointfix e74106d4）；lib/site/tools 复制自 merge-a5f2 + seam-shoe(auditscan/w2-dscan/xs2/seamscan) + hip-h1 h1-build
18:2x–18:35Z（时间为补记，原写 19:05 有误）诊断：H2-f120 / H1-f120 前腹股沟——裤子静止 y 0.85–0.95 前侧（髋线折缝带）压扁（Cr）+ 大腿前面（静止 y 0.70–0.80）穿进下腹衬衫（非局部 n）；大腿局部半径剖面 t 9–15 cm 前侧 6–7 cm（静止 10 cm）；H3-L135_-30 的局部相交 L 集中在耻骨前中线（x≈−0.03, y 0.95, z 0.07，左腿内收越过中线）。tools/diag.mjs、diag2.mjs、fldiag.mjs、slice.mjs、rq.mjs
18:35–18:50Z builder tools/hf-build.mjs（新组 corrHF，prim2，驱动 corrWeights，每侧 f×a 帐篷）。探针（out/poses-q.json 5 姿势，tools/probe.sh）：h2a(全开) 变差 79；p1 大腿截面外推（Cr、截面大降，但折缝带 Fl ×3、H2 n/L 升）；p2 接触压平（150 处 L/Cr 升）；p3 拉普拉斯松弛（折痕降、Cr 升）；p6 不推折缝带（无效果）；p7 离枢轴距离保持（150 处 L 升）；p8 切向松弛；p9 面积摊开；p10 摊开+Taubin（小改善，变差 7）；p11/p12 外推+Taubin/调和延拓（同 p1）→ 均不合格
18:45Z 对照：V5（coach-v3r3-wristfix）在这 5 姿势截面 0.91、Lu Cr ≈ 0，但 HpL n/Fl 更差；去掉髋 corr（诊断开关 NOCORR）H3 HpL L 282→219、截面 0.546，但 Lu 变差；corr 组合形状按两腿差衰减（诊断开关 PAIRDIFF=20,60,20,60）H3 HpL L 282→176，但 HpR/Lu 变差 → 都是此消彼长
18:50Z 同一问题（移动髋线折缝带 → 折缝带翻面 Fl ×2–3、H2 双腿 n/L 升）在 p1/p4/p11/p12/p15 上第二次及以后仍失败 → 按规则停止探索。快照 h2a(017d00aa)/h2b(323dcdd1)/h2c(1c8ae0f8)，各重放两次 md5 同；降采样 14 姿势表 out/ds-table.md；全量未跑（降采样已不过门槛）
18:55:05Z 写 README/MD5SUMS；无浏览器进程、无后台进程
```
