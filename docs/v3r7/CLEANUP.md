# Pose Studio v3r7 冗余与过时记录清理清单

- 整理日期：2026-11-16（CST）
- 原则：**只整理、不删除**。过时的文档段落加「已过时，见 v3r7」标注；过时的目录在版本索引里标状态；冗余代码在定稿里**不改**（理由见第 3 节 C1）。
- 结论分类：**保留**（仍在用）、**归档**（不再用，留作历史、可回滚）、**废弃**（不应再用，留文件只为追溯）、**已修**（本次修好）、**待开哥定**。
- 路径相对 `<原开发沙箱>/`。

## 计数

| 结论 | 条数 |
|---|---|
| 保留 | 6 |
| 归档 | 7 |
| 废弃 | 4 |
| 已修 | 7 |
| 待开哥定 | 5 |
| 合计 | 29 |

## 1. 版本与目录

| # | 项 | 现状 | 结论 | 处理 |
|---|---|---|---|---|
| D1 | `pose-studio/site/` | r17 + v3 预览早期改动的工作副本（app.js b5dd1a05，与任何生产版都不同），2026-11-15 11:4x 后没再更新；README、记忆里写着「旧 r17 源」，说法模糊 | 废弃（不再作为部署源；`pose-studio/tools/` 里的导出脚本仍写这里的 anim，保留文件） | 目录内加 `OBSOLETE.md` 说明；VERSIONS.md 标「废弃，不要部署」；记忆改成明确说法 |
| D2 | `versions/v3r6-default-2026-11-15/` | 126f246f 的源，已被 v3r6b 取代 | 归档 | VERSIONS.md 标存档 |
| D3 | `versions/v3r6b-2026-11-15/` | v3r7 上线前的生产（dfc56ba8） | 归档（**当前回滚点**） | VERSIONS.md 标回滚点 |
| D4 | `v3r7-fx/`、`v3r7-fx-r2/`、`v3r7-fx-r3/` | 特效迭代中间稿，未部署 | 归档（过程版，已被 v3r7 取代） | VERSIONS.md 标过程版 |
| D5 | `v3r7-fx-r4/` | 与 v3r7-final 逐字节相同 | 归档（定稿来源） | 冻结副本 `versions/v3r7-final-2026-11-16/` 为唯一权威 |
| D6 | `v3r4-style/`（hair-v3r4 初版） | 被 v3r5-hair 取代 | 废弃 | VERSIONS.md 标废弃 |
| D7 | 版本索引分散在 v3r5 RELEASE 第 7 节、记忆、各目录 README | 互相不一致（RELEASE 写线上 = v3r6-default） | 已修 | 新建唯一索引 `versions/VERSIONS.md`；v3r5 RELEASE 加过时标注 |

## 2. 文档与台账

| # | 项 | 现状 | 结论 | 处理 |
|---|---|---|---|---|
| T1 | 两份台账：`docs/v3r5/CHANGELOG.md` + 末尾格式不同的 v3r6b 补行 | 后续迭代没有统一位置 | 已修 | 主台账移为 `pose-studio/docs/CHANGELOG.md`（唯一来源，含 #0–#15、v3r6b、v3r7 r1–r4、定版）；v3r5 下文件开头加「已过时，见 docs/CHANGELOG.md」 |
| T2 | `docs/v3r5/RELEASE.md`「当前线上源码 v3r6-default、部署 126f246f」 | 过时 | 归档 | 文件开头加「已过时，见 v3r7」；正文不动 |
| T3 | `docs/v3r5/ASSETS.md` 资产表以 v3r6-default 为准 | 过时（app.js、toon-r5.js 已变，新增 fx.js） | 归档 | 开头加过时标注；新表 `docs/v3r7/ASSETS.md` |
| T4 | `pose-studio/README.md` 开头写「当前线上 = v3r5」 | 过时 | 已修 | 开头改为「当前线上 = v3r7」，原 r17 说明保留在下方作参考 |
| T5 | v3r5 RELEASE「待核」#10 + CHANGELOG 里「decode.mjs 新入口分享码可解」 | 实测：v3r6b 版 decode.mjs 解默认入口的带帧号分享码时，底版取了 r17 的 flare-arm8legs.json，**每个码都误报骨盆移动约 6.3 cm**（[-6, 1.8, -0.2] cm） | 已修 | decode.mjs 改读 v3r7-final 的 anim，v3 系码优先用 `-v3r3` 底版（见 VERIFY.md 第 5 节）；备份 `decode.mjs.bak-v3r6b` |
| T6 | v3r5 VERIFY「默认入口真实浏览器截图验收：待核」 | 本次已做 | 已修 | v3r7 VERIFY 第 2 节 |
| T7 | v3r5 ASSETS/RELEASE「部署用哪份 pages_upload.py：待核」 | 本次实际使用 `tools/pages_upload.py`（原开发环境同名脚本）（带生产保护 `--i-mean-production`）；原开发环境另一份同名脚本无生产保护 | 已修（结论）；另一份对 Pose Studio 废弃 | 文档统一只写带生产保护的这份；归档目录里的文件不动 |
| T8 | v3r5 RELEASE 已知问题 #3 颈部明暗波纹、#4 外展超页面限位、#9 鼻尖阴影点/领口锯齿暗线 | 一直「待核」，没有记录来源；v3r7 去掉 rim 和第三阶深影后画法已变 | 待开哥定（是否还看得到，开哥在线上看一眼即可） | v3r7 RELEASE「已知问题」照旧列为待核，不再沿用旧说法 |
| T9 | v3r5 CHANGELOG #1「arm8 缓存疑问，排查结论未记录」 | 历史项，r17 期间 | 保留（照录，不再追） | 台账原样保留 |
| T10 | 记忆 `pose-studio.md` 里多段过程记录（v3 toon、v3r4-style、v3r7 r1–r4 各写一段「待开哥看」） | 过时、互相覆盖，影响判断 | 已修 | 压成一段当前状态 |

## 3. 代码与参数（以 `versions/v3r7-final-2026-11-16/site/` 为准）

| # | 项 | 现状 | 结论 | 处理 |
|---|---|---|---|---|
| C1 | 文件头注释过时：`fx.js` 头注释仍是 r3 + r2 原说明（写着「墨线」「三阶硬边」，实际 r3 起已去墨线）；`toon-r5.js` 第 2 行「同 toon-r4，仅发型」；`app.js` 第 13 行「仅 ?model=v3&skin=toon」 | 只是注释，不影响运行 | 保留（本版不改） | 定稿字节与开哥看过的 r4 完全相同，改注释会让 md5 与验收对象不一致；参数以 RELEASE.md 参数表为准。下个版本顺手改 |
| C2 | `toon-r3.js`、`toon-r4.js` 在站点里但 app.js 不再引用（toon-r4 还指向线上没有的 hair-v3r4.glb） | 冗余文件 | 待开哥定（下个版本是否从站点移除；移除不影响任何入口） | 本版保留 |
| C3 | `?model=v3` 入口（`model/coach-v3.glb` + `toon.js`） | 旧 v3 预览模型，开哥已选 v3r3；仍能打开 | 待开哥定（是否下线该入口） | 本版保留 |
| C4 | 动画 `flare-arm4.json`（作废方向）、`flare-arm5.json`（逐帧跳变，作废）、`flare-arm8leg*.json`（右腿版，未采用）、`flare-arm1–3/6/7`（r17 时期底版） | 线上仍可用 `?anim=` 打开 | 待开哥定（是否从站点移除作废的 arm4/arm5/arm8leg） | 本版保留；ASSETS.md 标状态 |
| C5 | 对照/回退参数 `?fxold=1`（旧 3D-Body 加色画法）、`?rim=1`（r3 明暗）、`?ol=0`（v3r6b 描边与明暗）、`?fx=0` | 调试与回退用 | 保留 | RELEASE 参数表注明「对照用」 |
| C6 | r1 的单项参数 `fxlines`（速度线）、`fxtrail`，以及 r1 的刀光墨线画法 | 只在 `v3r7-fx/site/fx.js`（r1）里；v3r7 的 fx.js 里已没有 | 废弃 | 文档注明这两个参数在 v3r7 无效 |
| C7 | 四份 toon 脚本 `toon.js / toon-r3.js / toon-r4.js / toon-r5.js` | 实际加载：v3r3 → toon-r5.js；v3 → toon.js | 保留 toon-r5.js、toon.js；r3/r4 见 C2 | 记在 RELEASE |
| C8 | `pose-studio/` 根目录的 `app.js.bak-*`、`README.md.bak-r17`、`decode.mjs.bak-*`、旧截图 png、`check-local/` | r17 时期的备份与截图 | 归档（不删） | 不再引用 |
| C9 | `flare-keys-seed.json`：`?model=r17`（anim=flare）且浏览器无存档时异步预载开哥 5 个种子关键帧 | 正常功能；但自动化截图若在预载完成前拍，第 46 帧左臂会不同（本次回归踩到，等 2.5 s 后差 0） | 保留 | VERIFY 注明测试要等预载或用 `clean=1` |

## 4. 预览分支（Cloudflare Pages）

| # | 项 | 现状 | 结论 | 处理 |
|---|---|---|---|---|
| P1 | 旧预览地址 `v3.`、`v3r4.`、`v3r4-style.`、`v3r5-hair.`、`v3r6.`、`arm1.pose-studio.pages.dev` | 仍可访问，内容是各自当时的版本 | 废弃（不再发给开哥或托马斯）；部署不删（未授权，也无必要） | 只认 `pose.uuugk.win` 和 `v3r7.pose-studio.pages.dev` |
| P2 | 预览分支 v3r7（6bb33044） | v3r7-final 原样 | 保留 | 作为 v3r7 固定预览 |

## 5. 交付相关

| # | 项 | 现状 | 结论 | 处理 |
|---|---|---|---|---|
| H1 | 原开发环境里的 Flare（3D-Body）归档快照 | 2026-10 的归档快照（最后提交 7eaccf7），可能落后于托马斯仓库现状 | 待开哥定（接入前是否让托马斯以仓库最新 main 为准核对接入点） | HANDOFF.md 写明接入点按该快照推断 |
