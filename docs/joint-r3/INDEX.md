# 关节优化 r3 各版本目录汇总（docs/joint-r3/）

> 交接文档（总原则、验收口径、逐关节根因与方案、踩坑、待决事项）：[`../handoff/hark-sk/MODELING.md`](../handoff/hark-sk/MODELING.md)，入口 [`../handoff/hark-sk/README.md`](../handoff/hark-sk/README.md)。生理限位角度表来源：`tools/joint/rom/rom-r1/ROM.md`。

每个原版本目录一份：状态、部署号、摘要，正文为该目录 README/REPORT 原文与 progress 结尾。总体说明见 `docs/joint-r3/README.md`，部署号与 md5 见 `docs/VERSIONS.md`，台账见 `docs/CHANGELOG.md`。

| 部位 | 目录 | 状态 | 部署 | 摘要 |
|---|---|---|---|---|
| finger | [finger-f1](finger-f1.md) | 体检完成，无候选（未部署） | — | 手指体检 f1：scan 108/108，无需修正候选（见 REPORT §4） |
| wrist | [wrist-wa](wrist-wa.md) | 候选（推 wip/joint-wrist-wa @ aaf3708，未部署） | — | W-A 前臂旋前旋后改由扭转链分摊 |
| wrist | [wrist-wb](wrist-wb.md) | 已上 joint 预览 → 过程版 | 93c9ce8a（#33） | W-B wb3 腕口权重统一 + wristfix-r3 |
| elbow | [elbow-e1](elbow-e1.md) | 已上 joint 预览 → 过程版 | 12e94f0c（#34，经 joint-k1b） | 肘 E1 e1a：屈肘×旋前旋后修正形状 30 槽 |
| elbow | [elbow-e2](elbow-e2.md) | 待开哥定（未部署） | — | 肘 E2 上臂扭转辅助骨 e2a/e2b |
| knee | [joint-k1b](joint-k1b.md) | 已部署 → 过程版 | 12e94f0c（#34） | e1a + k1b 合并部署目录 |
| knee | [knee-k1](knee-k1.md) | 已上 joint 预览 → 过程版 | 12e94f0c（#34，经 joint-k1b） | 膝 K1 k1b：屈膝×小腿扭转修正形状 30 槽 |
| knee | [knee-k2](knee-k2.md) | 已上 joint 预览 → 过程版 | bc7e629a（#35） | 膝 K2 k2b：深屈压扁修正 36 槽 |
| knee | [knee-k3](knee-k3.md) | 待开哥定（未部署） | — | 膝深屈 k3b：corrKX 18 槽；150/165×内旋两法失败 |
| shoulder | [s4c-deploy](s4c-deploy.md) | 停止（full D4 两次崩），后经对照判环境竞态 | —（并入 d9275ad2） | s4c 单独部署尝试 + A/B 对照 |
| shoulder | [shoulder-s1](shoulder-s1.md) | 已上 joint 预览 → 过程版 | bc7e629a（#35，经 merge-sk2h） | 肩 S1 s1a：肩权重按极角重布 + 自适应过渡带 |
| shoulder | [shoulder-s2](shoulder-s2.md) | 已上 joint 预览 → 过程版 | ec51e7bf（#36，经 merge-s2） | 肩 S2 修正层 corrS 12 槽 |
| shoulder | [shoulder-s3](shoulder-s3.md) | 已上 joint 预览 → 过程版 | c99cbe3e（#37） | 肩 S3r：corrS3 18 + corrP 12，肩 180° 缝连续展开 |
| shoulder | [shoulder-s4](shoulder-s4.md) | s4c 已上 joint 预览 → 过程版 | d9275ad2（#40，经 ol-s4c-deploy） | 体检 #13 截面保持 corrSF：s4a/s4b/s4c |
| shoulder | [stand-s2](stand-s2.md) | 归因分析（未部署） | — | 站姿肩顶/腋下/腰侧 + 肘外折 + 描边碎线归因 |
| hip | [hip-h1](hip-h1.md) | 已上 joint 预览 → 过程版 | bc7e629a（#35） | 髋 H1 corrA a18：外展凹陷修正 30 槽 |
| hip | [hip-h2](hip-h2.md) | 失败停止（未部署） | — | 髋 h2a/b/c：corrHF 12 槽，变差 79/71/16 |
| waist | [seam-shoe](seam-shoe.md) | 已上 joint 预览 → 过程版 | 4015cf3c（#38，经 seam-shoe-deploy） | 腰缝 corrHS 18 + 鞋口双面 |
| waist | [waist-w1](waist-w1.md) | 并入 s3w2 上预览 → 过程版 | c99cbe3e（#37） | W1 衬衫静止网格侧腰平顺 |
| waist | [waist-w2](waist-w2.md) | 已上 joint 预览 → 过程版 | c99cbe3e（#37） | 腰 W2：弯腰 corrW 连续还原 |
| armpit | [a5e-deploy](a5e-deploy.md) | 失败停止（未部署） | — | a5e 单独部署：full/jointfab 同一问题第二次失败即停，后并入 merge-a5f2 |
| armpit | [armpit-a5](armpit-a5.md) | a5e 已上 joint 预览 → 过程版 | 6bd86583（#39，经 merge-a5f2） | 腋下浮线 a5e：corrSA 2 槽 |
| spine | [spine-f1](spine-f1.md) | 失败停止 / 未采用 | — | 胸/腰前屈第一轮，最终候选 f1k（glb +58%，NORMAL 槽致暗斑） |
| spine | [spine-f2](spine-f2.md) | f2a-C 已上 joint 预览 → 过程版；f2b 失败停止 | 6bd86583（#39） | 胸前屈 corrST：f2a-A/C；f2b（只改衬衫的腰组）两次失败 |
| neck | [neck-n1](neck-n1.md) | 失败停止（未部署） | — | 颈 n1a/n1b：颈根 DQS 混合比，全量变差 21/9 |
| merge | [merge-a5f2](merge-a5f2.md) | 已部署 → 过程版 | 6bd86583（#39） | a5e + f2a-C 合并部署 |
| merge | [merge-e2k](merge-e2k.md) | 待开哥定（未部署） | — | e2b + 膝 K1 合并候选 m1 |
| merge | [merge-s2](merge-s2.md) | 已部署 → 过程版 | ec51e7bf（#36） | 肩 S2 合并部署 |
| merge | [merge-s3w2-deploy](merge-s3w2-deploy.md) | 已部署 → 过程版 | c99cbe3e（#37） | 肩 S3 + 腰 W2 合并部署 |
| merge | [merge-sk2](merge-sk2.md) | 合并过程目录 | — | s1a + k2b 合并中间稿 |
| merge | [merge-sk2h](merge-sk2h.md) | 已部署 → 过程版 | bc7e629a（#35） | s1a + k2b + h1 a18 合并部署 |
| merge | [merge-w2](merge-w2.md) | 合并过程目录 | — | w-build → w2-corr 合并中间稿 |
| merge | [ol-s4c-deploy](ol-s4c-deploy.md) | 已部署 → 过程版 | d9275ad2（#40） | 描边辅助层修复 + 肩 s4c |
| merge | [seam-shoe-deploy](seam-shoe-deploy.md) | 已部署 → 过程版 | 4015cf3c（#38） | 腰缝 + 鞋口部署 |
| audit | [audit-a1](audit-a1.md) | 体检报告 | — | 全身关节体检 a1：扫描判定、问题清单 |
| offload | [offload](offload.md) | 扫描包 | — | 渲染机离线扫描包（r3 初版） |
| offload | [offload-next](offload-next.md) | 扫描包 | — | 候选 r3g2 扫描包 |
| offload | [offload-next2](offload-next2.md) | 扫描包 | — | 候选 r3h19 扫描包（da9b8faa #31） |
| offload | [offload-next3](offload-next3.md) | 扫描包 | — | 候选 r3c15 扫描包（a65151f3 #32） |
| common | [common-tools](common-tools.md) | r3 早期构建/扫描 | da9b8faa（#31）、a65151f3（#32） | 版本根 tools/：build-v6j、c2-*、sweep*（r3h19/r3c15） |
| neck | [neck-yaw](neck-yaw.md) | 已部署 → 过程版 | d735c8d7（nt1 单独上预览）；现行 c887cb34（#41）含之 | 站姿转头颈糖纸：nt1 头扭转往下沿颈链分摊（颈代理骨） |
| spine | [spine-twist](spine-twist.md) | 并入 rom-r2 上预览 → 过程版 | 84d2f2eb（#42 前置）；现行 c887cb34 | 躯干扭转糖纸：st1 腰椎/胸椎下段代理骨沿脊柱链分摊 |
| rom | [rom-r2](rom-r2.md) | 已部署 → 过程版 | 84d2f2eb（#42 前置）；现行 c887cb34 | 生理限位 rom.js（swing-twist 判定、自动夹回、训练者档）+ nt1 + st1 |
| twist | [twist-audit](twist-audit.md) | nt2 已上 joint 预览（现行） | c887cb34（#41） | 全关节扭转体检（分级表）+ 候选 nt2：颈自身扭转双向分摊 |
| twist | [twist-fix2](twist-fix2.md) | at1+ft1b 已上 joint 预览（现行）；tf1/sh1 未成 | c887cb34（#42） | 扭转第二轮：踝 at1、前臂 ft1b；躯干门 tf1 两次失败停、肩 sh1 未过 |
| merge | [merge-r3](merge-r3.md) | **现行 joint 预览** | c887cb34（#41/#42） | rom-r2 快照 + nt2 + at1 + ft1b 合并部署 |

## 补充

| 项 | 状态 | 说明 |
|---|---|---|
| ol 描边修复 | 已上线 | 只改 `site/ssoutline.js`，见 [ol-s4c-deploy](ol-s4c-deploy.md) |
| 本轮汇报 | 2026-12-07 | [REPORT-2026-12-07](REPORT-2026-12-07.md)：体检分级、已上线修复、未做成项、待定项、测试、部署、提交 |
