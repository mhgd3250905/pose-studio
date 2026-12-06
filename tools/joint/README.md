# tools/joint — 关节优化 r3 构建与验证脚本（归档）

来源：原开发沙箱版本根 `versions/model-joint-r3-2026-12-04/` 下各子目录的 `tools/`、`lib/`、参数（`params*.json`）、
姿势清单、README/REPORT/progress，以及版本根自己的 `tools/`（放在 `common/tools/`）。按部位分组：
`tools/joint/<部位>/<原目录名>/…`，原目录内部结构不变。

**不在仓库里**：候选 glb、候选 site 目录（只保留其中被脚本 import 的 `jointcorr*.js` / `jointfix.js`）、qa 截图、扫描原始输出、
build 中间产物。它们在 Google Drive 存档包里，见 `docs/ARTIFACTS.md`。

## 运行前

1. `cp tools/joint/env.example.sh <仓库外>/env.sh`，改路径后 `source`。脚本中原来写死的沙箱绝对路径已全部换成环境变量：
   `PS_JOINT`（扁平版本根）、`PS_REPO`、`PS_WORK`、`PS_NODE_MODULES`、`PS_CHROME`、`PS_V4TEST`、`PS_FONTS_DIR`、
   `PS_CHROMELIBS`、`PS_SYSROOT`、`PS_ARCHIVE`、`PS_WS`（sh：`${VAR:?}`；JS：`process.env.VAR`；Python：`os.environ['VAR']`；
   文档/progress 里是 `$VAR` 字样）。
2. `npm i --prefix tools/joint`（three 0.170.0、playwright 1.48.2、meshoptimizer 0.22.0）。原来从
   `wrist-fix-2026-11-16/tools/meshoptimizer/` 的绝对 import 改成了 `meshoptimizer/…` 包名 import。
3. `tools/joint/mkroot.sh "$PS_JOINT"` 生成扁平版本根（符号链接），再把 Drive 存档解包到同一目录补上数据。
   Node 跨目录相对 import 需加 `--preserve-symlinks --preserve-symlinks-main`。
4. 资源规则（2 核、单浏览器、可用内存 < 2 GB 暂停）见 `docs/RUNBOOK.md`；`env.example.sh` 提供 `waitfree`。

## 已知限制（如实记录）

- 归档只保证语法：改写后的每个 `.mjs/.js` 过 `node --check`、`.py` 过 `py_compile`、`.sh` 过 `bash -n`（与改写前一致，0 新错误）。
  没有在仓库布局里重跑构建/扫描。
- 部分子候选目录（如 `neck-n1/n1a/`、`knee-k2/k2a/tools/`）的脚本原本是复制进一个带 `site/`、`lib/` 的临时目录后运行的，
  它们的 `./jointcorr*.js`、`../lib/*.mjs` 相对 import 在仓库里解析不到，需按该目录 README 组装后运行。
- 4 个原有的目录符号链接按相对链接保留：`armpit/a5e-deploy/lib`、`audit/audit-a1/site`、`shoulder/shoulder-s4/site-base`、
  `waist/waist-w1/{lib,site}`。
- `lib/rig.mjs` 在不同目录有 23 个不同版本（每轮增加新的修正组驱动），以所在目录为准；当前线上（c887cb34）对应 `twist/twist-fix2/lib/`（d9275ad2 时为 `merge/ol-s4c-deploy/lib/`）。

## 关键入口

| 用途 | 路径 |
|---|---|
| 当前线上 c887cb34 的合并/测试/回读（merge-r3：rom-r2 快照 + nt2 + at1 + ft1b） | `merge/merge-r3/tools/`（`run.sh` 全套测试、`stcheck.mjs` 版本串+躯干 φ、`pc.sh` 页面=CPU、`readback.sh` 逐文件回读含重试、`prep-repo.sh`/`collect-r3.py`/`mkdocs-r3.py` 入库） |
| 扭转分摊（颈 nt1/nt2、躯干 st1、踝 at1、前臂 ft1b）的 φ 函数与 builder | `neck/neck-yaw/`（`src/jointtwist-neck.js`、`tools/nt-build.mjs`）、`spine/spine-twist/`（`src/jointtwist-spine.js`、`tools/st-build.mjs`）、`twist/twist-audit/`（`tools/nt2-build.mjs`、体检 `tools/tprof.mjs`+`joints.mjs`）、`twist/twist-fix2/`（`src/jointtwist-limb.js`、`tools/tf2-build.mjs`、`ftfit.mjs`、`pagecheck.mjs`；`lib/rig.mjs` = 现行 CPU 复现） |
| 生理限位 rom（判定/夹回模块在 `site/rom.js`，回归 `tests/rom.mjs`） | 设计与角度表 `rom/rom-r1/`（`ROM.md` 逐关节逐轴 ROM 表与文献依据、`DESIGN.md`、`CONFLICTS.md`、判定原型 `rom.mjs`、轴向核对 `probe-out.txt`）；实现 `rom/rom-r2/`（`tools/axis.mjs` 逐关节逐轴方向核对、`n8diag.mjs`、`vparity.mjs`、`run.sh`） |
| d9275ad2（#40）的验证工具（页面=CPU、pshots、full-d4guard、堆峰、gizmo 复现、部署后对比） | `merge/ol-s4c-deploy/tools/`（`pagecheck.mjs`+`pc.sh`、`pshots.mjs`、`full-d4guard.mjs`、`heapdef.mjs`、`abheap.sh`、`gizmo.mjs`、`nogz.mjs`、`postcmp.mjs`、`all.sh`） |
| 共享库（骨骼/蒙皮 CPU 复现、glb 读写、自相交、PNG） | `merge/ol-s4c-deploy/lib/`（`rig.mjs`、`skinx.mjs`、`glb.mjs`、`isect.mjs`、`c2-lib.mjs`、`c2-target.mjs`、`hipdent.mjs`、`fair.mjs`、`sp*.mjs`、`png*.mjs`） |
| 肩 s4c（corrSF 2 槽）builder | `shoulder/shoulder-s4/tools/s4-corr.mjs`（候选 s4a/s4b/s4c 说明见 `shoulder/shoulder-s4/README.md`） |
| 腋下 a5e（corrSA） | `armpit/armpit-a5/tools/`、`armpit/a5e-deploy/` |
| 胸前屈 f2a / f2b（corrST） | `spine/spine-f2/`（f1 探索在 `spine/spine-f1/`） |
| 膝 K1/K2/K3（corrK、corrKX）builder 与参数 | `knee/knee-k1/`（`k1a|k1b/params.json`）、`knee/knee-k2/`、`knee/knee-k3/`（`k3a|k3b/params.json`） |
| 颈 n1a/n1b（颈根 DQS 混合比，未过） | `neck/neck-n1/`（`n1a|n1b/params.json`） |
| 髋 H1（corrA）/ H2（corrHF，未过） | `hip/hip-h1/`（`h1-final/`）、`hip/hip-h2/`（`h2a|h2b|h2c/params.json`） |
| 腰 W1/W2、腰缝+鞋口 | `waist/waist-w1/`、`waist/waist-w2/`、`waist/seam-shoe/` |
| 肘 E1/E2 | `elbow/elbow-e1/`（`e1a/params.json`）、`elbow/elbow-e2/`（`e2a|e2b`） |
| 手指体检 f1（fscan，无候选） | `finger/finger-f1/`（`tools/fscan.mjs`、`run.sh`、`summ.py`；结论 `REPORT.md`） |
| 手腕 W-A / W-B | `wrist/wrist-wa/`、`wrist/wrist-wb/` |
| 全身体检 audit-a1（扫描判定、截图、标注） | `audit/audit-a1/tools/`（`auditscan.mjs`、`mkjobs.py`、`summ.py`、`mkaudit.py`、`annot.py`）；结论 `audit/audit-a1/REPORT.md` |
| 合并与部署流水（每次上预览的合并、回归、回读） | `merge/<merge-*>/tools/`（`build.sh`、`regm.sh`、`readback.sh`、`regress.py` 等） |
| 渲染机离线扫描包（髋/肩全量扫描） | `offload/offload*/`（`run-all.sh`、`lib/harness.mjs`、`poses/`） |
| r3 早期（r3h19/r3c15）构建与扫描 | `common/tools/`（`build-v6j.mjs`、`c2-*.mjs`、`sweep*.mjs`、`params-r*.json`） |
| 无头浏览器测试 harness（v4test） | `common/v4test/`（`harness.mjs`、`env.sh`、`fonts.conf.in`） |

## 目录（两层）

- `armpit/`: `a5e-deploy`、`armpit-a5`
- `audit/`: `audit-a1`
- `common/`: `tools`、`v4test`
- `finger/`: `finger-f1`
- `elbow/`: `elbow-e1`、`elbow-e2`
- `hip/`: `hip-h1`、`hip-h2`
- `knee/`: `joint-k1b`、`knee-k1`、`knee-k2`、`knee-k3`
- `merge/`: `merge-r3`、`merge-a5f2`、`merge-e2k`、`merge-s2`、`merge-s3w2-deploy`、`merge-sk2`、`merge-sk2h`、`merge-w2`、`ol-s4c-deploy`、`seam-shoe-deploy`
- `neck/`: `neck-n1`、`neck-yaw`
- `rom/`: `rom-r1`、`rom-r2`
- `offload/`: `offload`、`offload-next`、`offload-next2`、`offload-next3`
- `shoulder/`: `s4c-deploy`、`shoulder-s1`、`shoulder-s2`、`shoulder-s3`、`shoulder-s4`、`stand-s2`
- `spine/`: `spine-f1`、`spine-f2`、`spine-twist`
- `twist/`: `twist-audit`、`twist-fix2`
- `waist/`: `seam-shoe`、`waist-w1`、`waist-w2`
- `wrist/`: `wrist-wa`、`wrist-wb`
