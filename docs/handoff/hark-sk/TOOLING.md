# TOOLING：测试、扫描工具与部署

> 环境搭建与资源规则的权威说明在 `docs/RUNBOOK.md` §1，部署细节在 `docs/DEPLOY.md`，脚本索引在 `tools/joint/README.md`。本文件把「跑什么、怎么跑、基线是多少、哪些常挂」放在一处。
> 基线 = 现行 joint 预览 **c887cb34**（`tools/joint/merge/merge-r3/`，2026-12-07 01:33 跑，断言未改）。

## 1. 环境（摘要）

- Node 18+（沙箱实际 v22）；仓库根 `npm i`（playwright 1.48.2、lz-string）；构建/扫描另 `npm i --prefix tools/joint`（three 0.170.0、playwright 1.48.2、meshoptimizer 0.22.0）。
- Chromium：playwright chromium-1140，路径放 `PS_CHROME`（同时导出 `CHROME`、`CHROMIUM_PATH`），`GL=swiftshader` 软件渲染——无 GPU 也能跑，但慢。
- 路径变量：`cp tools/joint/env.example.sh <仓库外>/env.sh` 改后 `source`；`PS_JOINT`（扁平版本根，`tools/joint/mkroot.sh` 生成，再把 Drive 存档解包进去补数据）、`PS_REPO`、`PS_WORK`、`PS_NODE_MODULES`、`PS_FONTS_DIR`（含 NotoSansSC）等。Node 跨目录相对 import 要加 `--preserve-symlinks --preserve-symlinks-main`。
- 资源：全机只开 1 个无头浏览器（`waitfree` + `/tmp/pose-browser-test.busy` 锁）；最多 2 路吃 CPU；可用内存 < 2 GB 暂停；`nice 19`（PITFALLS P-21）。

## 2. 页面回归测试（`tests/`，无头 Chromium）

一键全套（现行版）：`tools/joint/merge/merge-r3/tools/run.sh [项…]`，默认 `rom axis fullg heap1 heap2 heap3 jointr3 jointr1 smoke jointfab side1 side2`；`SITE=` 换站点、`OUT=` 换输出目录；单浏览器、busy 锁、看门狗只杀自己的进程树。注意脚本里写死了从 `$PS_JOINT` 下的 merge-a5f2 / rom-r2 / ol-s4c-deploy / joint-k1b 取 env 与辅助脚本（扁平版本根要先还原）。

| 项 | 命令（单跑） | 测什么 | c887cb34 基线 | 已知挂项 |
|---|---|---|---|---|
| smoke | `node tests/smoke.mjs site tests/out/smoke` | 首页加载、`analyze()`、库卡片、报错 | errs 0 | — |
| full | `node tests/full.mjs site tests/out/full` | v4 全功能 44 项（库、标注、导出、分享码往返 + decode） | 43/44 | **T2** 悬停提示 400 ms（软件渲染慢，已知）；慢机上 **D4** 撤销 toast 点击可能 30 s 超时崩（环境竞态，P-17） |
| fullg | `node tools/joint/merge/ol-s4c-deploy/tools/full-d4guard.mjs site <out>` | = full，只把 D4 toast 点击超时改 8 s + element.click 兜底，断言不变 | 44 项只挂 T2 | T2 |
| jointr3 | `node tests/jointr3.mjs site <out> [1\|2\|all]` | r3 模型：辅助骨、自适应过渡带（ShoulderBlend2 按公式核对）、ssoutline、切 V5、分享码互通、CPU 取样、修正组加载 | ALL PASS（17/17） | — |
| jointr1 | `node tests/jointr1.mjs site <out>` | r1 原版断言 | 13/1 | 「12 根肩髋辅助骨」（r1 专属，现 16 根） |
| jointfab | `node tests/jointfab.mjs site <out>` | 手机关节快捷选择 20 关节 × 竖/横屏 | 18/18 | 慢机上开局 modal 偶发超时 |
| side1 / side2 | `node tests/side.mjs site <out> 1` / `… 2` | 固定哪一侧（转上身/转下身） | 11/12 · 4/0 | **N8**（测试起点超生理限位，前提冲突，P-14） |
| rom | `node tests/rom.mjs site <out> [cpu\|page\|all]` | 生理限位：CPU 20 项 + 页面 17 项（含分享码新旧互读需 `ROM_OLD_SITE` 指旧站点） | 页面 17/17；CPU 20/20 | — |
| heap ×3 | `node tools/joint/knee/joint-k1b/tools/heapcheck.mjs site <port> rom` | 默认页 JS 堆峰（200 ms 采样） | 42.2 / 43.9 / 38.8 MB，中位 **42.2** | 单次取样波动大，取 3 次中位 |
| stcheck | `node tools/joint/merge/merge-r3/tools/stcheck.mjs site` | 版本串 `r3a+nt1+st1+nt2+at1+ft1b`、neckTwist.mode `cap2`、limbTwist.skeletons 2；限位关转下身 ±30 φ ±27.6 / ±15.62，开 → 腰椎 8° | PASS | 改版本串要同步改期望（P-31） |
| axis | `node tools/joint/rom/rom-r2/tools/axis.mjs site <out>` | 逐关节逐轴 ±25° 方向核对 + 114 张小图（生理限位标签与正负号） | 57/57 | — |
| compat / scen / t2 / mobile / slider | 见仓库 README「测试」表 | 旧入口、场景走查、悬停时序、手机手势、滑块全扫 | v4 时代全过（关节系列只跑上面这组） | — |

`npm test` = `bash tests/run-local.sh site tests/out`（v4 全套，含滑条全扫约 10–20 分钟）；`npm run test:quick` 跳过滑条。每个脚本自己起 127.0.0.1 静态服务（端口 8960–8969，可用 `PORT` 覆盖）。

## 3. 页面 = CPU 校验

- 工具：`tools/joint/twist/twist-fix2/tools/pagecheck.mjs` + 同目录 `lib/rig.mjs`；包装 `tools/joint/merge/merge-r3/tools/pc.sh <poses.json> <ids> <out.txt>`（自带 busy 锁）。
- 姿势集：`poses-pc-c.json`（足/前臂 12 姿势）、`poses-pc-nt2.json`（颈 10 姿势）。
- 期望：小腿 φ（10 / −10 / −3.52 / −0.3）、前臂门（1 / 0.661 / 0）、颈 φ（−15 / −15 / −15 / 15 / −30 / 22.5 / 0 / 0）页面 = CPU；各图元静止无偏移顶点 cpu−page ≤ 0.0002 mm；手位置差 0；errs []。
- 更早各轮各有自己的 `tools/pagecheck.mjs`（肘、膝、髋、腋下……），口径相同：修正权重逐值一致、顶点差 0。

## 4. 几何扫描与体检工具（全部 CPU，无浏览器）

| 工具 | 位置 | 用途 / 口径 |
|---|---|---|
| `auditscan.mjs` | `tools/joint/audit/audit-a1/tools/` | 全身体检：按区（Sh/Th/Lu/Hp/Nk/El/Wr/Kn/An…）统计 n、L、F、F90、Fl、Cr、截面、BF 背面像素、缝分离；`mkjobs.py`、`summ.py`、`mkaudit.py`、`annot.py` 出表与标注图 |
| `snsscan.mjs` | 各轮 `tools/`（如 `armpit/armpit-a5`、`hip/hip-h2`、`knee/knee-k3`） | 分区局部相交/翻折/压扁/截面扫描；sns111（降采样 111）、s276（全量 276）、S420、ga101、scap85、h108、abd149 等姿势集 |
| `nkscan.mjs` | `neck/neck-yaw`、`twist/twist-audit`、`twist/twist-fix2` | 颈区扫描，含 bf 与轮廓尖点 cusp（cav / cvx） |
| `tprof.mjs` + `joints.mjs` | `twist/twist-audit/tools/` | 扭转剖面：沿静止骨轴每 1 cm 取截面环，Horn 刚体拟合 → 摆动·扭转分解；报过渡带、最大扭转梯度 °/cm、最小环面积比、各分摊骨扭转；分级口径见 MODELING §4.12 |
| `stprof.mjs` | `spine/spine-twist/tools/` | 躯干各带扭转、梯度、环面积 |
| `vdiff.mjs` | 各轮 `tools/` | 两个 glb 在指定姿势集上逐顶点差（无关集必须 0） |
| `fscan.mjs` | `finger/finger-f1/tools/` | 手部体检（rig、self、L、Lw、F/Fl/Cr、ct 接触、sec），`chain.sh` 分批续跑 |
| `ftfit.mjs` | `twist/twist-fix2/tools/` | 前臂扭转链份额按权重拟合 |
| `phidiff.mjs` / `stphi.mjs` / `ltphi.mjs` | `twist/twist-audit`、`twist/twist-fix2` | 逐姿势算代理角 φ（φ 不变的姿势蒙皮逐位不变，可跳过扫描） |
| `cmpnk.py` / `acmp.py` / `ncmp.py` / `scmp.py` / `regress.py` | 各轮 | 前后对比，按 `new > base×1.2+5` 或截面降 > 0.02 判变差并列明细 |
| `contw.mjs` | `shoulder/shoulder-s4/tools/` | 驱动权重连续性检查（每 0.25° 的 Σ|Δw|） |
| builders | `*-build.mjs`、`*-corr.mjs`（`s4-corr`、`sa-corr`、`hs-corr`、`sp-corr`、`k3-build`、`nt-build`、`nt2-build`、`st-build`、`tf2-build` …） | 产出候选 glb；必须两次重放 md5 相同；只追加槽时报 `origViewMismatch 0` |
| 渲染机离线扫描包 | `tools/joint/offload/offload*/`（`run-all.sh`、`lib/harness.mjs`、`poses/`） | GPU 全量屏幕撕裂扫描：推 `scan/joint-r3` 分支，渲染机跑完结果推 `scan/joint-r3-out` |

`lib/rig.mjs` 在不同目录有 23 个版本（每轮加新驱动），**以所在目录为准**；现行对应 `tools/joint/twist/twist-fix2/lib/`。

## 5. 部署流程（Cloudflare Pages Direct Upload）

工具 `tools/deploy/`（`pages_upload.py`、`pages_status.py`、`readback.py`、`deploy.sh`；依赖 `requests`、`blake3`）。

1. **快照**：把要部署的站点目录另存（`snap/site-final/` + `site-final.MD5SUMS`），`diff -rq` 核对与上一版只差预期文件。
2. **全套测试**：按 §2–§4 跑完，结果与基线逐项同集。
3. **上传**：
   ```bash
   source .env            # CF_ACCOUNT_ID / CF_API_TOKEN（或 CF_AUTH_INJECTED=1）/ CF_PAGES_PROJECT=pose-studio
   export CF_PAGES_BRANCH=joint
   tools/deploy/deploy.sh site --expect deploy/md5/<上一版>.MD5SUMS --out /tmp/deploy-joint
   ```
   `deploy.sh` = 本地 md5 → 上传（blake3 内容寻址，只传缺的）→ 轮询 `latest_stage = deploy/success` → 回读。
4. **等约 20 s 再回读**（CDN 传播）：部署号域名 `https://<id8>.pose-studio.pages.dev` 与分支别名各回读一遍，`ok N bad 0`（c887cb34：N = 66，不含 `_headers`）；不一致 10 s 后重读，最多 3 次（`tools/joint/merge/merge-r3/tools/readback.sh`）。
5. **noindex / robots**：两处 `X-Robots-Tag` 含 `noindex`，`robots.txt` 含 `Disallow: /`。
6. **登记**：`deploy-MD5SUMS` 存 `deploy/md5/<id8>-<版本>.MD5SUMS`；`docs/VERSIONS.md` 加一行、`docs/CHANGELOG.md` 加一行；站点 / 脚本 / 文档分 commit 推 `model-joint-r1`。
7. 只核对不上传：`tools/deploy/deploy.sh site --verify-only <id8> --out /tmp/verify`。

环境变量（**仓库里不含任何真实值**，只放本地 `.env`，已 gitignore）：

| 变量 | 说明 |
|---|---|
| `CF_ACCOUNT_ID` | Cloudflare 账号 ID |
| `CF_API_TOKEN` | API 令牌，权限 Account → Cloudflare Pages → Edit；出站代理注入凭据的环境改设 `CF_AUTH_INJECTED=1` |
| `CF_PAGES_PROJECT` | `pose-studio` |
| `CF_PAGES_BRANCH` | 预览 `joint` / `v4` / `bboy`；生产 `main` |
| `CF_I_MEAN_PRODUCTION=1` | 或 `--i-mean-production`：生产显式确认，缺了脚本拒绝。**生产须开哥同意** |
| `PYTHON`、`STAGE_WAIT`、`CF_PAGES_DOMAIN`、`ALLOW_INDEX` | 可选 |

回滚：首选 Pages 后台 / API 对旧部署 Rollback（生产）；或把旧版本站点目录（git checkout 或 Drive 解包）`md5sum -c` 后重新 `deploy.sh`。生产回滚同样须开哥同意。详见 `docs/DEPLOY.md`。

## 6. 提交前脱敏扫描（公开仓库，硬要求）

```bash
# 通用模式（可以写进仓库）
git diff --cached --name-only | xargs grep -nE \
  '/w[o]rkspace/|/home/[a-z]+/|\b(ou|oc|cli|om|omt)_[0-9a-z]{8,}|@(gmail|qq|163)\.com|1[A-Za-z0-9_-]{32}\b' || echo clean
# 具体值（账号 ID、令牌前缀、邮箱、手机号等）放在仓库外的本地文件里，一行一个，不要写进仓库
git diff --cached --name-only | xargs grep -nFf "$HOME/.ps-sensitive-patterns" || echo clean
```

不得出现：沙箱绝对路径、Cloudflare 账号 ID、任何令牌/secret、飞书 ou_/oc_/cli_/om_/omt_ id、私人邮箱/手机号、Drive 文件/文件夹 id（Drive 里的包在文档中只写文件名和 md5）。第一条正则的最后一项会误报长 hash 类字符串，命中后人工看一眼。

## 7. 解码与杂项

- `node tools/decode.mjs '<PS1./PSA1./PSK1. 码、#p= 链接或库文件>'`：stdout JSON，stderr 一行中文摘要。
- 旧部署脚本 `tools/pages_upload.py`（位置参数 `<dir> <project> <branch>`）保留未删，新部署一律用 `tools/deploy/`。
- 入库辅助：`tools/joint/merge/merge-r3/tools/prep-repo.sh <部署号>`（收集 + 路径改环境变量 + 同步 site/tests/tools + 部署清单）、`mkdocs-r3.py`（生成 `docs/joint-r3/` 汇总）。
