# ARTIFACTS：不入库的大文件与 Google Drive 存档

本页记录历史归档位置。旧版 r3 的 `site/model/coach-v6j.glb` 对应当时的 joint 预览 `c887cb34`。当时的候选模型、站点快照、截图和扫描数据归档在 Google Drive「项目交接 / Pose Studio」。本页不代表 V4 已上传或已部署。

V4 的站点资产随 `site/` 管理。工作台测试输出保留在本地，见[资源维护](WORKBENCH.md#资源维护)。

## 关节优化 r3 存档包（2026-12-06）

| 项 | 值 |
|---|---|
| 文件名 | `pose-studio-joint-r3-artifacts-20261206.tar.zst` |
| Drive 位置 | 项目交接 / Pose Studio（Drive id 不写入公开仓库，见私有交接记录） |
| md5 | `6e7e0ff526551b3d3eeca39083f02a5e`（本地与 Drive `md5Checksum` 一致） |
| 大小 | 932,599,181 B（889.4 MiB）；`zstd -t` 通过 |
| 来源 | 原沙箱版本根 `versions/model-joint-r3-2026-12-04/` 全部内容（含 finger-f1） |
| 排除 | 各处 `node_modules`（符号链接/依赖）；`build/**/*.glb`（见下） |

### 包结构

```
pose-studio-joint-r3-artifacts-20261206/
  tree/<原相对路径>        < 256 KB 的文件原样（脚本、参数、README、progress、小 json、小 png）
  blobs/<md5>.<扩展名>     ≥ 256 KB 的文件按内容去重存一份（558 个：候选 glb、截图、扫描数据、快照包）
  MANIFEST.tsv             path / blob（"-" = 在 tree/ 里）/ size，共 11,409 行
  SYMLINKS.tsv             原目录里的 84 个符号链接（目标为原沙箱绝对路径）
  restore.sh               bash restore.sh <目标目录>：还原成原扁平目录结构
```

解包：`zstd -dc pose-studio-joint-r3-artifacts-20261206.tar.zst | tar -x`，再 `bash pose-studio-joint-r3-artifacts-20261206/restore.sh "$PS_JOINT"`（可与 `tools/joint/mkroot.sh` 生成的脚本树叠加）。

### 内容清单（按原目录，大小为去重前原始大小）

| 目录 | 文件 | 原始大小 | glb | png/jpg | json/bin | tar.gz |
|---|---|---|---|---|---|---|
| `(根目录文件)` | 5 | 55.6 MB | 0 | 0 | 0 | 2 |
| `a5e-deploy` | 107 | 22.4 MB | 6 | 10 | 31 | 0 |
| `armpit-a5` | 1066 | 133.8 MB | 12 | 387 | 546 | 6 |
| `audit-a1` | 310 | 9.3 MB | 0 | 135 | 146 | 0 |
| `build` | 51 | 9.7 MB | 0 | 0 | 50 | 1 |
| `elbow-e1` | 188 | 17.3 MB | 7 | 0 | 113 | 0 |
| `elbow-e2` | 188 | 26.5 MB | 10 | 0 | 70 | 0 |
| `finger-f1` | 52 | 4.7 MB | 0 | 14 | 8 | 0 |
| `hip-h1` | 153 | 5.7 MB | 1 | 0 | 115 | 0 |
| `hip-h2` | 200 | 53.4 MB | 9 | 9 | 90 | 0 |
| `joint-k1b` | 109 | 21.6 MB | 6 | 28 | 29 | 0 |
| `knee-k1` | 158 | 11.9 MB | 3 | 0 | 100 | 0 |
| `knee-k2` | 214 | 30.3 MB | 6 | 0 | 97 | 0 |
| `knee-k3` | 405 | 71.3 MB | 14 | 52 | 156 | 0 |
| `merge-a5f2` | 200 | 32.2 MB | 6 | 52 | 42 | 1 |
| `merge-e2k` | 142 | 18.1 MB | 7 | 0 | 37 | 0 |
| `merge-s2` | 111 | 24.5 MB | 6 | 28 | 29 | 0 |
| `merge-s3w2-deploy` | 120 | 27.1 MB | 6 | 28 | 29 | 0 |
| `merge-sk2` | 168 | 27.2 MB | 8 | 12 | 34 | 0 |
| `merge-sk2h` | 121 | 23.9 MB | 6 | 28 | 38 | 0 |
| `merge-w2` | 112 | 22.3 MB | 6 | 19 | 27 | 0 |
| `model` | 6 | 12.9 MB | 6 | 0 | 0 | 0 |
| `neck-n1` | 324 | 83.7 MB | 20 | 38 | 113 | 2 |
| `offload` | 71 | 28.5 MB | 9 | 0 | 26 | 1 |
| `offload-next` | 72 | 28.5 MB | 9 | 0 | 26 | 1 |
| `offload-next2` | 73 | 28.6 MB | 9 | 0 | 27 | 1 |
| `offload-next3` | 74 | 30.3 MB | 9 | 0 | 27 | 1 |
| `ol-s4c-deploy` | 220 | 37.5 MB | 6 | 87 | 37 | 0 |
| `qa` | 488 | 13.5 MB | 0 | 236 | 172 | 0 |
| `s4c-deploy` | 151 | 25.1 MB | 6 | 18 | 34 | 0 |
| `seam-shoe` | 367 | 52.2 MB | 6 | 226 | 60 | 2 |
| `seam-shoe-deploy` | 72 | 19.4 MB | 6 | 0 | 23 | 0 |
| `shoulder-s1` | 167 | 26.3 MB | 8 | 0 | 62 | 0 |
| `shoulder-s2` | 488 | 219.9 MB | 9 | 32 | 326 | 0 |
| `shoulder-s3` | 1267 | 248.7 MB | 51 | 128 | 553 | 0 |
| `shoulder-s4` | 555 | 116.0 MB | 27 | 67 | 209 | 0 |
| `site` | 55 | 11.9 MB | 6 | 0 | 23 | 0 |
| `spine-f1` | 594 | 340.1 MB | 35 | 76 | 216 | 3 |
| `spine-f2` | 796 | 190.5 MB | 33 | 323 | 184 | 8 |
| `stand-s2` | 161 | 252.0 MB | 0 | 27 | 85 | 0 |
| `tools` | 81 | 0.3 MB | 0 | 0 | 4 | 0 |
| `waist-w1` | 299 | 60.1 MB | 1 | 7 | 262 | 0 |
| `waist-w2` | 270 | 58.1 MB | 7 | 14 | 130 | 0 |
| `wrist-wa` | 227 | 25.0 MB | 6 | 102 | 52 | 0 |
| `wrist-wb` | 351 | 61.6 MB | 19 | 105 | 106 | 0 |
| **合计** | 11409 | 2619.1 MB（去重后打包） | | | | |

各目录里大致是：候选 glb（`<候选>/coach-v6j.glb`、`model/`）、候选站点目录（`site*/`，含 vendor/anim/glb）、`qa/`（截图、对比图、测试输出、回读记录）、`out/`（扫描原始 json/bin）、`snap/`（候选快照 tar.gz）、`offload*/pose-joint-scan.tar.gz`（渲染机扫描包）、根目录 `wrist-*.tar.gz`（12-04 手腕快照）。

### 未打包（只在原开发沙箱）

| 内容 | 数量 / 大小 | 原因 |
|---|---|---|
| `build/**/*.glb`（r3 早期 builder 变体输出：build/c2、build/var 等） | 426 个（去重 374 个，约 2.4 GB） | 都是参数扫描的中间变体，可由 `tools/joint/common/tools/`（build-v6j、c2-*）+ `params-r*.json` 重建；体积是本包 2.6 倍，未上传。需要时可另打一包 |
| `node_modules` | — | 依赖，按 `tools/joint/package.json` 安装 |

## 扭转分摊 / 生理限位存档包（2026-12-07）

| 项 | 值 |
|---|---|
| 文件名 | `pose-studio-joint-r3m-artifacts-20261207.tar.zst` |
| Drive 位置 | 项目交接 / Pose Studio（Drive id 不写入公开仓库，见私有交接记录） |
| md5 | `27a87143eb84b74bdd3cd77b6d67b73b`（本地与 Drive `md5Checksum` 一致） |
| 大小 | 139,091,708 B；`zstd -t` 通过；1,860 个 tar 条目（含包内 `PACK-README.md`） |
| 来源 | 原沙箱版本根 `versions/model-joint-r3-2026-12-04/` |
| 全量收录 | `merge-r3/`（含 c887cb34 部署快照 `snap/site-final/` + `site-final.MD5SUMS`、`qa/tests` 测试日志与截图、`qa/pagecheck`、`qa/deploy` 回读）、`twist-fix2/`（at1 / ft1b glb、失败记录 ft1a、扫描 `out/`、截图）、`twist-audit/`（nt2 glb、体检数据、截图）、`rom-r1/`（生理限位第一阶段设计；其中 ROM.md、DESIGN.md、CONFLICTS.md、rom.mjs、probe-out.txt 也已入库 `tools/joint/rom/rom-r1/`） |
| 部分收录 | `neck-yaw/`、`spine-twist/`、`rom-r2/`：只含文档、脚本、参数、测试文本；排除 png/jpg、`out/` 下 > 200 KB 的原始扫描、> 1 MB 的文件（nt1 / st1 glb 可用入库的 `nt-build.mjs`、`st-build.mjs` 重放，两次 md5 相同） |
| 排除 | `node_modules`；符号链接按链接保存（目标为原沙箱路径，解包后可能悬空） |

解包：`zstd -dc pose-studio-joint-r3m-artifacts-20261207.tar.zst | tar -x`，得到 `pose-studio-joint-r3m-artifacts-20261207/<原目录名>/…`。旧包 `…-20261206` 保留不删。

### 原 2026-12-07 轮次目录说明（打包前在原沙箱）


位置均为原沙箱版本根 `versions/model-joint-r3-2026-12-04/` 下（排除 node_modules 合计约 450 MB）。脚本与参数已入库 `tools/joint/`，下表只列不入库的数据。

| 目录 | 大小 | 不入库的主要产物 |
|---|---|---|
| `neck-yaw/` | 86 MB | nt1 glb `nt1/coach-v6j.glb`（b7226d33）、候选站点 `site-nt/`、`snap/nt1.tar.gz`、`snap/nt1-deploy.tar.gz`、扫描 `out/`、截图 `qa/`（d735c8d7 部署清单 `deploy-MD5SUMS`） |
| `spine-twist/` | 79 MB | st1 glb `st1/coach-v6j.glb`（b4f8812f）、`site-st/`、`site-base/`、`snap/st1.tar.gz`、`out/`（sns111/s276/tw 扫描）、`qa/` |
| `rom-r2/` | 81 MB | 84d2f2eb 部署快照 `snap/site-final/` + `site-final.MD5SUMS`、`qa/axis/` 114 张方向小图、`qa/final2/`、`qa/tests-final/` 测试日志与截图、`qa/deploy/`、过程脚本 `work/` |
| `twist-audit/` | 51 MB | nt2 glb `nt2/coach-v6j.glb`（ef06d3e0）、`site-nt2/`、体检数据 `out/base.json`、`out/audit-table.md`、`out/nkchg-*.json`、截图 `qa/` |
| `twist-fix2/` | 105 MB | at1 glb（7840d330）、ft1b glb（9d2e74db，r3m 归档版本）、失败记录 `ft1a/`、`site-at1/`、`site-ft1a/`、`site-ft1b/`、扫描 `out/`（leg/arm/torso/sh 系列）、截图 `qa/`、页面 = CPU `qa/pagecheck-*.txt` |
| `merge-r3/` | 52 MB | c887cb34 部署快照 `snap/site-final/` + `site-final.MD5SUMS`、测试日志与截图 `qa/tests/`、页面 = CPU `qa/pagecheck/`、回读 `qa/deploy/`（joint 别名与 c887cb34 两份 deploy-MD5SUMS） |

- 现行站点文件（含 glb 9d2e74db）已在仓库 `site/`，可直接重新部署；各候选 glb 都能用入库的 builder 重放（`nt-build.mjs`、`st-build.mjs`、`nt2-build.mjs`、`tf2-build.mjs`，两次 md5 相同）。
- 2026-12-07 已打包上传 Drive（见上方 `pose-studio-joint-r3m-artifacts-20261207.tar.zst`）；neck-yaw / spine-twist / rom-r2 的截图与大扫描数据仍只在原沙箱。

## 更早的存档（Drive）

| 文件 / 文件夹 | Drive id | 说明 |
|---|---|---|
| 文件夹「Pose Studio 建模备份」 | （不公开） | 关节优化阶段性精简快照（项目交接下） |
| `joint-r3-snapshot-20261205-1325.tar.zst` | （建模备份文件夹内） | md5 7ef4a106…，含预览 ec51e7bf 与 W1 候选 |
| `joint-r3-snapshot-20261206-0100.tar.zst` | （不公开） | md5 7129eb41…，141 MB，glb 只留终版（6bd86583 时点） |
| 文件夹「V5 2026-11-18」 | （不公开） | V5 建模交付 |
| 文件夹「v3r7 定版 2026-11-16」 | （不公开） | 现生产 v3r7 定版 |
| 文件夹「v3r5 定版 2026-11-15」 | （不公开） | v3r5 定版 |

## 仓库内大文件

单个入库文件均 < 50 MB；最大为 `site/model/coach-v6j.glb`（10,420,844 B，现行 9d2e74db）。
