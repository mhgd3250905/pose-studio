# 历史手册 · 关节 r3 开发与验收

> 本页记录旧版 `body=v6j` 的流程、环境和待决事项。下列分支、上传、部署和验收安排均为当时记录，不构成当前授权。V4 使用 [Next 03](NEXT-03.md)，验证与性能说明见 [V4 工作台](WORKBENCH.md)。

部署细节见 `docs/DEPLOY.md`，版本与部署号见 `docs/VERSIONS.md`，台账 `docs/CHANGELOG.md`，各版本目录说明 `docs/joint-r3/INDEX.md`，脚本 `tools/joint/README.md`，大文件 `docs/ARTIFACTS.md`。

## 1. 环境

| 项 | 约定 |
|---|---|
| Node / 依赖 | 仓库根 `npm i`（playwright 1.48.2、lz-string）；构建/扫描脚本另 `npm i --prefix tools/joint`（three 0.170.0、playwright 1.48.2、meshoptimizer 0.22.0） |
| Chromium | playwright chromium-1140；路径放环境变量 `PS_CHROME`（同时导出 `CHROME`、`CHROMIUM_PATH`），`GL=swiftshader`（软件渲染） |
| 字体 | `PS_FONTS_DIR` 指向含 NotoSansSC 的目录，`source tools/joint/common/v4test/env.sh` 生成 fontconfig |
| 路径变量 | `PS_JOINT`、`PS_REPO`、`PS_WORK`、`PS_NODE_MODULES` 等，见 `tools/joint/env.example.sh`；`tools/joint/mkroot.sh` 还原扁平版本根 |
| 部署 | `CF_ACCOUNT_ID`、`CF_API_TOKEN`、`CF_PAGES_PROJECT`、`CF_PAGES_BRANCH`，只放本地 `.env`，不入库 |

**资源规则（开发沙箱 2 核、约 8 GB 内存）**

- 同时最多 **2 路**吃 CPU 的任务；第 3 路只做轻活（文档、对比、上传）。
- 无头浏览器全机**只开 1 个**；开之前 `waitfree`（等无其他 chrome 进程、可用内存 ≥ 2 GB）。
- 可用内存 **< 2 GB 暂停**，不再加任务；只停自己的进程，不碰别人的。
- 长任务分批、每批落盘可续跑（progress.txt 记 start/end/rc/load）；子任务崩溃立即从快照续跑，不空等。
- 屏幕撕裂扫描、全量 GPU 扫描交渲染机（`tools/joint/offload/` 扫描包），不占沙箱。
- 同一问题**第二次失败即停**，原文回报，不硬磨。

## 2. 验收口径

- **退化判定**：任一扫描项 `new > base × 1.2 + 5`，或截面保持比下降 `> 0.02`，记为变差；候选上预览的门槛是变差数 **0**（逐项列出、不合并口径）。
- 建模与同姿势对照以当时的 r3 为基线，记录实际比较的提交号。需要核对老姿势兼容性或历史改进时，补充 V5 对照。
- **降采样与全量分开报**：先跑降采样（如 sns111）筛候选，上预览前必须跑全量（如 276 / 808 / 151 姿势组）；报告里两者分列，不用降采样数代替全量。
- 页面 = CPU：用 `pagecheck.mjs`（pc.sh）核对页面蒙皮结果与 CPU 复现（`lib/rig.mjs`）逐值一致（差 0）。
- 本地测试（断言不改；改断言须开哥同意）：`full`（44 项；软件渲染下 T2 悬停提示 400 ms 常挂，属已知）、`full-d4guard`（只放宽 D4 toast 点击超时，断言不变）、`jointr3` 17/17、`jointr1` 13/1（只挂 r1 专属「12 根辅助骨」）、`smoke` 0 报错、`jointfab` 18/18、`side` 11/12 + 4（生理限位上线后 side1 的 N8 起点胸椎 (25,0,5) 超新限位，挂 N8 属测试前提冲突，见待决 #13）、`rom` 17/17（`tests/rom.mjs`，页面；CPU 20 项同文件）；默认页堆峰取 3 次中位（现 42.2 MB，c887cb34）。
- 视觉验收由开哥做：数字自测通过后直接上 joint 预览请他看；他不在时才自己出对比图。
- 新修正形状一律**不带 NORMAL 槽**（与 toon-r6 法线叠加出暗斑）。

## 3. 开发流程

1. **Git 基线**：从最新 `origin/main` 开出开发分支。人体形变改动检查 r3 默认模型；涉及裸身网格、手脚或换装时，也检查 r3 的独立底模和代表性服装。
2. **候选**：在版本目录下新建 `<部位>-<轮次>/`，写 builder 与 `params.json`；产物 glb 记 md5，重放两次逐字节一致。
3. **快照**：每个可用中间版另存（`snap/*.tar.gz`、progress），阶段成果打包上传 Drive（`docs/ARTIFACTS.md` 登记），防工作区重置。
4. **测试**：降采样扫描 → 全量扫描 → 页面 = CPU → 本地测试套件（按第 2 节口径）。
5. **预览**：合并目录只替换变化的文件（`diff -rq` 核对），`tools/deploy/deploy.sh` 部署到 `joint`，回读 62/62、noindex 通过；`deploy-MD5SUMS` 存 `deploy/md5/`。
6. **推送**：站点、脚本、文档分 commit 推 `model-joint-r1`；CHANGELOG 加一行、VERSIONS 加一行；推送前跑脱敏扫描（不得出现沙箱绝对路径、账号 ID、令牌、飞书 id、私人邮箱、手机号）。
7. 合并 main、打 tag、上生产、删除分支/文件——**都先问开哥**。

### 扭转分摊 / 生理限位相关工具（2026-12-07 起）

- 全套测试：`tools/joint/merge/merge-r3/tools/run.sh [项…]`（默认 rom fullg heap1-3 jointr3 jointr1 smoke jointfab side1 side2；另有 stcheck / n8diag / vparity），`SITE=` 换站点、`OUT=` 换输出目录；单浏览器、`/tmp/pose-browser-test.busy` 锁、看门狗只杀自己的进程树、nice 19。
- 版本串与躯干 φ：`stcheck`（`merge/merge-r3/tools/stcheck.mjs`）期望 `r3a+nt1+st1+nt2+at1+ft1b`、neckTwist.mode `cap2`、limbTwist.skeletons 2；**每次改版本串要同步改这里的期望值**。
- 页面 = CPU（扭转）：`merge/merge-r3/tools/pc.sh <poses.json> <ids> <out.txt>`，用 `twist/twist-fix2/tools/pagecheck.mjs` + `lib/rig.mjs`，姿势集 `poses-pc-c.json`（足/前臂 12）、`poses-pc-nt2.json`（颈 10）；期望小腿 φ / 前臂门 / 颈 φ 页面 = CPU、静止无偏移顶点 ≤ 0.0002 mm。
- 部署回读：`merge/merge-r3/tools/readback.sh [base_url] [out_dir]`，不一致的 10 s 后重读最多 3 次（CDN 传播），同时核对 x-robots-tag 与 robots.txt。
- 体检剖面（扭转梯度 °/cm、环面积比、过渡带）：`twist/twist-audit/tools/tprof.mjs` + `joints.mjs`；分级口径见 `docs/joint-r3/twist-audit.md` §0。
- 逐关节逐轴方向核对（生理限位标签与正负号）：`rom/rom-r2/tools/axis.mjs <site> <out>`。
- 入库：`merge/merge-r3/tools/prep-repo.sh <部署号>`（收集 + 路径改环境变量 + 同步 site/tests/tools + 部署清单）、`mkdocs-r3.py`（docs/joint-r3 汇总）；提交前脱敏扫描同第 3 节第 6 步。

## 4. 待决事项（2026-12-07 更新，等开哥定）

| # | 事项 | 现状 / 选项 |
|---|---|---|
| 1 | c887cb34（生理限位 + 颈 nt1/nt2 + 躯干 st1 + 踝 at1 + 前臂 ft1b）视觉验收；d9275ad2 肩 s4c + 描边修复也一并看 | 已上 joint 预览 |
| 2 | 腰前屈腰组的裤子处理 | f2b 只改衬衫两次失败（V5 衬衫形状依赖 V5 裤子）；需决定是否改裤子 |
| 3 | 胸前屈 f2a-A vs f2a-C | 现上 C（21 槽，Th.L 17.9）；A 19 槽 Th.L 6.0 但截面 2/4 项 |
| 4 | 颈 neck-n1 | n1a/n1b 全量变差 21/9 停；选项：重画颈根环权重 / 松弛型 corrN |
| 5 | 髋 hip-h2 | 纯追加槽 h2a/b/c 变差 79/71/16 停；是否放开改髋驱动/过渡带角宽（同步 corrHS） |
| 6 | 膝 knee-k3 k3b | 175°×内旋大改善、过 180° 跳变 164→2.6 mm，但 9 cm 截面口径 48 项变差（20 cm 口径 0）、面外 1 项；150/165×内旋两法失败 |
| 7 | 肘 E2 e2b / merge-e2k m1 | 沙箱候选，待目视后定是否替换 |
| 8 | 左腋顶钩 | 真实几何问题，未处理 |
| 9 | 肩胛转轴 | 现在肩关节；改到胸锁关节会让手位前移 3–6 cm，待拍板 |
| 10 | full 测试 D4 时序 | 原版 D4 toast 点击在慢机上超时（上版同样崩）；是否正式采用 d4guard 时序 / 换机跑 |
| 11 | 合 main、tag、生产 | r3 是当时的建模主线。源码与生产部署分别记录，见 `docs/DEPLOY.md` 与 `docs/VERSIONS.md`。 |
| 12 | 手指 finger-f1 | 体检完成，无候选（见 `docs/joint-r3/finger-f1.md`） |
| 13 | side1 N8 测试前提 | 起点胸椎 (25,0,5) 超生理限位，开限位先被收回，「下身动 > 0.5°」只剩 0.05°；起点改 X10 即通过。改测试需开哥同意 |
| 14 | 颈「转头 + 低头/仰头」、颈 45 + 头 45 | 代理骨分摊已到上限；需加宽颈→头权重带（现约 2 cm）或加颈中段扭转骨（改模型数据） |
| 15 | 膝屈 90 + 扭转 | 结构性；需加宽膝带权重或膝辅助骨 |
| 16 | 肩内外旋 sh1 | adapt.swing 全开 S420 变差 70；是否按角度连续混合再试 |
| 17 | 躯干 tf1 | 两次失败停；换思路（腰带弯时配衣物修正 / 改裤腰权重带宽）或搁置 |
