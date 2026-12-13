# 历史交接快照（hark-sk，2026-12-07）

> 此处的主线、待办和授权仅反映交接当日。当前制作请从 [V4 项目入口](../../../README.md) 和 [工作台说明](../../WORKBENCH.md) 开始。

> 写给以后接手 Pose Studio 的 agent / 开发者。作者：hark-sk（开哥的 Hark 统筹 agent）。
> 与 3D-Pose-Hub 的交接同名约定：`docs/handoff/hark-sk/`，交接标记 tag `handoff/hark-sk-20261207`（轻量 tag，**不是发布 tag**）。
> 本目录只做「索引 + 关键结论」；长篇原文在 `docs/` 其余文件里，按链接去读，不要在这里重复抄。
> 所有事实尽量带出处（提交 hash、Cloudflare 部署号前 8 位、日期、文件）；查不到的标「未核实」。时间均为中国时间（CST）。

## 0. 一句话

Pose Studio 是在浏览器里给 3D 人体模型摆姿势、存成长期姿势资产、导出给渲染/动画流程用的**纯静态网页工具**（three.js r170，无后端、无构建步骤，数据存在浏览器 IndexedDB）。最近两周的主线是**人体建模与关节优化**（新模型 `coach-v6j.glb` + 一组运行时修正模块 + 生理限位），目前在 joint 预览上等开哥视觉验收，**还没合 main、没上生产**。

## 1. 本目录

| 文件 | 内容 | 什么时候读 |
|---|---|---|
| [README.md](README.md)（本文件） | 范围、时间线、当前状态快照、Drive 备份、读文档顺序 | 第一个读 |
| [ARCHITECTURE.md](ARCHITECTURE.md) | 代码结构、模型与骨骼、IK、分享码格式、渲染/描边/着色、各运行时修正模块在加载链中的位置与调用顺序 | 要改代码前 |
| [MODELING.md](MODELING.md) | **重点**：人体建模与关节优化的总原则、验收口径，逐关节的现象 → 根因 → 方案 → 数字 → 状态 → 下一步 | 要动模型/关节前必读 |
| [PITFALLS.md](PITFALLS.md) | 所有失败与踩坑（现象 → 原因 → 教训 → 出处） | 开始新一轮优化前 |
| [TOOLING.md](TOOLING.md) | 测试与工具怎么跑、基线结果、已知挂项；部署流程与环境变量 | 跑测试 / 部署前 |
| [DECISIONS-AND-OPEN.md](DECISIONS-AND-OPEN.md) | 开哥拍板过的标准与授权边界；全部待开哥决定项 | 做任何「对外」动作前 |

## 2. 我负责的范围

- **Pose Studio 全部开发**：从 2026-11-14 建站起，到 v3 系列造型、v3r7 生产定版、v4 工具版各轮、bboy 底版、关节优化 joint 系列。
- **版本管理与部署**：Cloudflare Pages 项目 `pose-studio`（预览分支 joint / v4 / bboy / v3r7 …，生产 = `pose.uuugk.win`）；GitHub 仓库 `mhgd3250905/pose-studio`（公开，2026-12-03 22:25 建，开哥建仓并加协作者）。
- **不归我管 / 只交付过资源**：3D-Pose-Hub 的渲染与动作（另有交接，Pose-Hub 仓库 `docs/handoff/hark-sk/`）；托马斯 App（Flare，mhgd3250905/3D-Body）只交付过 v3r7 / V5 建模包，改 Flare 仓库由别的 agent 负责。
- **工作方式**：我在 Hark 沙箱工作区（2 核、约 8 GB 内存、无 GPU，软件渲染 SwiftShader）里做构建与 CPU 扫描；大规模 GPU 扫描交开哥本机的渲染机（Codex 渲染 agent，通过仓库 `scan/joint-r3` → `scan/joint-r3-out` 分支交换扫描包与结果）。

## 3. 时间线（详细逐轮见 `docs/CHANGELOG.md` #0–#42，版本表见 `docs/VERSIONS.md`）

| 阶段 | 日期 | 版本 / 部署 | 要点 | 出处 |
|---|---|---|---|---|
| 建站 | 2026-11-14 | 生产 pose.uuugk.win（r17-real2 模型） | 开哥要「摆姿势网页 + 分享码代替截图描述」；当晚加托马斯全旋动画 | CHANGELOG 第 1 部分备注；Hark 日志 2026-11-14（未入库） |
| r17 定版 | 11-15 01:58 | 生产 09d06f8f | flare-arm8 手臂按解剖参数/AAOS 优化 | CHANGELOG #0 |
| v3 系列 | 11-15 | v3r3 模型（预览 71e8a474）→ v3r4（8a71120e）→ v3r5-final（生产 65caa40e）→ v3r6-default（126f246f）→ v3r6b（dfc56ba8） | 单层身体重建、日漫 toon、双腿伸直、刺猬头、默认入口切新形象 | CHANGELOG #2–#16 |
| **v3r7 生产定版** | 11-16 00:15 | **生产 dda405b3**（tag `v3r7-production` → 9585dfe） | fx.js 日漫特效 + toon-r5 粗色线描边两阶平涂；开哥「定稿吧，定版吧」 | CHANGELOG #17–#21；`docs/v3r7/` |
| V5 建模冻结 | 11-16 → 11-18 | 未部署 Pose Studio | v3r7 画法 + v3r8b 腕修复（每侧 6 扭转骨 + 2 腕辅助骨，wristfix-r2）；给 Pose-Hub 全库重渲与 Flare 用 | CHANGELOG #22 |
| bboy 底版 | 12-02 | 预览 bboy 5539574c | Breaking 定格 6 个静态底版 | CHANGELOG #23 |
| v4 工具版 | 12-02 → 12-03 | 预览 v4：58292ba4 → 92e5c6b2 → 4b4c91cc → 19e5d07a → 422d0307 → **7d995509**（= git `main` = tag `v4r6-preview` → aede294） | 姿势库、标注、IK、支撑点、转上身/转下身、UI 重设计、手机模式、滑块过 90° 修复、关节快捷选择 | CHANGELOG #24–#29；`docs/v4/` |
| 关节 r1 | 12-03 23:44 → 12-04 01:2x | joint 3b54fcd5 | 新模型 coach-v6j：肩/髋半跟随辅助骨 + 按顶点 DQS | CHANGELOG #30；`docs/joint-r1/README.md` |
| 关节 r2 | 12-04 上午 | 未部署 | 髋/裆撕裂诊断：蒙皮层 5 种通用机制都不达标 → 定方向 B+C+D | Hark 记忆（未入库）；见 MODELING §4.6 |
| 关节 r3 | 12-04 → 12-07 | joint：da9b8faa → a65151f3 → 93c9ce8a → 12e94f0c → bc7e629a → ec51e7bf → c99cbe3e → 4015cf3c → 6bd86583 → d9275ad2 → d735c8d7 → 84d2f2eb → **c887cb34** | 髋权重重布 + 屏幕空间描边 + 姿势空间修正形状（PSD）逐关节推进；全身体检；扭转分摊；生理限位 | CHANGELOG #31–#42；`docs/joint-r3/INDEX.md`、`REPORT-2026-12-07.md` |

## 4. 当前状态快照（2026-12-07 01:40 CST 实查）

### 4.1 线上站点

实查方法：`curl` 线上文件算 md5，与仓库/版本清单比对（部署号本身取自 `docs/VERSIONS.md` 与部署时的 Pages API 记录；本次未调 Pages API，部署号「按记录」，内容「已回读核实」）。

| 站点 | 地址 | 部署号（记录） | 内容实查 |
|---|---|---|---|
| **生产** | https://pose.uuugk.win （备用 pose-studio.pages.dev） | **dda405b3**（v3r7-final） | `app.js` md5 1e0b11ff = tag `v3r7-production` 的 `site/app.js` ✅ |
| **joint 预览（关节优化，现行）** | https://joint.pose-studio.pages.dev 、https://c887cb34.pose-studio.pages.dev | **c887cb34**（model-joint-r3-m3） | `app.js` 839bdda7、`jointfix.js` 3c536ed8、`model/coach-v6j.glb` 9d2e74db = 分支 `model-joint-r1` 的 `site/` ✅；`x-robots-tag: noindex, nofollow` ✅ |
| v4 预览（工具版） | https://v4.pose-studio.pages.dev | 7d995509（v4r6-jointfab） | `app.js` 5d8ef8a0 = git `main` 的 `site/app.js` ✅ |
| bboy 预览 | https://bboy.pose-studio.pages.dev | 5539574c（v3r8-bboy，已被 v4 取代） | `app.js` 9f035c6c = v3r8-bboy 版本清单 ✅ |
| v3r7 固定预览 | https://v3r7.pose-studio.pages.dev | 6bb33044 | 未核实（本次没回读） |

注意：**Pages 分支名（joint / v4 / bboy / main）与 git 分支无关**，部署时由命令行参数决定发到哪个 Pages 分支。

### 4.2 git 分支与 tag（`git ls-remote origin`，同一时刻）

| ref | 提交 | 内容 |
|---|---|---|
| `main` | aede294 | v4r6-jointfab（= v4 预览 7d995509 的 `site/`，49 个文件 md5 核对过） |
| `model-joint-r1` | 本交接提交（交接前 814f239） | 关节优化全系列：`site/` = joint c887cb34；`tools/joint/`、`tools/deploy/`、`deploy/md5/`、`docs/joint-r3/` 等。**未合 main** |
| `wip/joint-wrist-wa` | aaf3708 | 手腕 W-A 候选快照（未部署） |
| `wip/joint-wrist-wb3` | 8e1538f | 手腕 W-B wb3 快照（后已并入 model-joint-r1） |
| `scan/joint-r3` | e37b92b | 发给渲染机的离线扫描包 |
| `scan/joint-r3-out` | 0366079 | 渲染机扫描结果 |
| tag `v3r7-production` | → 9585dfe | 生产 v3r7 源码（`site/` 与生产 dda405b3 定版目录逐文件一致，38 个文件） |
| tag `v4r6-preview` | → aede294 | v4r6 预览源码 |
| tag `handoff/hark-sk-20261207` | → 本交接提交 | 交接标记（轻量 tag，非发布） |

没有 git 分支叫 `v4` 或 `bboy`——那是 Pages 预览分支名。

### 4.3 关节优化现行版本（c887cb34）里有什么

`site/` 关键文件（md5 前 8 位，来自 `deploy/md5/c887cb34-r3m.MD5SUMS` 与 `docs/VERSIONS.md`）：`model/coach-v6j.glb` 9d2e74db、`jointfix.js` 3c536ed8、`ssoutline.js` 342219c7、`app.js` 839bdda7、`rom.js` 8fbea001、`jointtwist-neck.js` 9313e2b4、`jointtwist-limb.js` d70dbde2、`wristfix-r3.js` 83569503。版本串 `r3a+nt1+st1+nt2+at1+ft1b`。

已上线修正一览（详见 MODELING.md）：
- 肩/髋半跟随辅助骨 + 按顶点 DQS（r1）；髋权重按极角连续重布 + 折缝集中（r3h19）；屏幕空间描边（ssoutline）。
- 姿势空间修正形状（glTF morph，只追加槽、关节角连续驱动）：髋 corr 18、肘 corrE 30、膝 corrK 36、髋外展 corrA 30、肩 corrS 12 / corrS3 18 / corrP 12 / corrSF 2、腰 corrW 1、腰缝 corrHS 18、胸前屈 corrST 21、腋下 corrSA 2；glb 里 morph 槽编号 0–199（glTF 要求同一 mesh 各图元 morph 数相同，运行时按组只保留各图元自己的段）。a5f2 时页面实测 240 槽（皮肤 72、上衣 84、裤子 84）；s4c 又加 corrSF 2 槽（皮肤 + 上衣共用），按 glb `extras.jointFix` 推算现为皮肤 74、上衣 86、裤子 84 = 244（推算，页面未单独实测）。
- 手腕：wristfix-r3（前臂代理骨 + 6 节扭转链）+ 腕口权重统一（wb3）+ ft1b 份额重排。
- 扭转分摊（代理骨，不改权重/不加槽）：颈 nt1+nt2、躯干 st1、踝 at1。
- 生理限位 rom.js（swing-twist 判定 + 自动夹回 + 训练者档）。
- 测试基线：只挂已知项（full T2、jointr1「12 根辅助骨」、side1 N8），见 TOOLING.md。

## 5. 大文件与 Drive 备份

仓库只放已部署站点需要的文件、脚本、参数、文档。中间候选 glb、截图、扫描原始数据在 Google Drive「项目交接 / Pose Studio」文件夹（文件夹与文件 id 不写进公开仓库，见私有交接记录 / 向开哥要）。清单与还原方法：`docs/ARTIFACTS.md`。

| 包 | 内容 | md5 | 大小 |
|---|---|---|---|
| `pose-studio-joint-r3-artifacts-20261206.tar.zst` | 原沙箱 `versions/model-joint-r3-2026-12-04/` 到 2026-12-06 的全部（去重 blobs + MANIFEST + restore.sh） | 6e7e0ff526551b3d3eeca39083f02a5e | 932,599,181 B |
| **`pose-studio-joint-r3m-artifacts-20261207.tar.zst`**（本次新增） | merge-r3（含 c887cb34 部署快照）、twist-fix2、twist-audit、rom-r1 全部；neck-yaw、spine-twist、rom-r2 的文档/脚本/参数/测试文本 | **27a87143eb84b74bdd3cd77b6d67b73b**（本地与 Drive `md5Checksum` 一致） | 139,091,708 B（1,860 个条目） |

旧包不删。

## 6. 建议读文档的顺序

1. 本文件 → `DECISIONS-AND-OPEN.md`（先知道什么能做、什么要先问）。
2. `MODELING.md` 第 1–2 节（总原则、验收口径）→ 你要动的那个关节那一节 → `PITFALLS.md` 对应条目。
3. `docs/joint-r3/INDEX.md` → 对应部位的原文（如 `docs/joint-r3/neck-yaw.md`）。
4. `TOOLING.md` + `docs/RUNBOOK.md` + `docs/DEPLOY.md` 再动手跑测试或部署。
5. 用户层面的功能说明：`docs/v4/RELEASE.md`（v4 工具版）、`docs/v3r7/RELEASE.md`（生产版）。

## 7. 开工前必做

- **Git 基线**：`git fetch`，确认本地分支基于最新 `origin/model-joint-r1`（或你要改的分支）、本地 = 远端，再动手（开哥 2026-11-22 定的全项目规则）。
- 读 `DECISIONS-AND-OPEN.md` 第 2 节授权边界：**上生产、合 main、打 tag、删除分支/文件、花钱、改测试断言 —— 都先问开哥**。
- 仓库是公开的：提交前做脱敏扫描（见 TOOLING.md §6）。
