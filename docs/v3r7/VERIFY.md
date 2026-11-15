# Pose Studio v3r7 验收数据

- 日期：2026-11-16（CST）。环境：沙箱无头 Chromium（swiftshader 软件渲染，aarch64），截图 400×400（性能 600×600），视频机位 v0。
- 脚本与原始输出：`<原开发沙箱>/joint/hub/v3r7final/`（reg.mjs 本地回归、online.mjs 线上回归、pdiff.py 像素比对、ang.mjs 骨骼与角度、codes.mjs 分享码、demo.mjs 交付包冒烟；输出 `out/`）；r4 子任务数据 `<原开发沙箱>/joint/hub/v3r7fx4/out/`。
- 「像素差 0」= 抽样帧 0、46、81、118、161 全部像素 RGB 完全相同（最大通道差 0）。

## 1. 部署与 md5

| 项 | 结果 |
|---|---|
| 部署前 `md5sum -c MD5SUMS`（v3r7-final 站点，38 个文件） | 全部通过 |
| v3r7-final 与 v3r7-fx-r4/site 全目录 md5 | 完全相同 |
| 预览 v3r7（6bb33044）回读 app.js / fx.js / toon-r5.js / coach-v3r3.glb | 与本地一致 |
| 生产 dda405b3 回读：除 `_headers` 外 37 个文件逐个比 md5 | 全部一致（index.html 经 `/` 取回） |
| 生产 app.js / fx.js / toon-r5.js | `1e0b11ff…` / `d0ccc9f1…` / `a45fc956…`，一致 |
| 生产响应头 | `x-robots-tag: noindex, nofollow` 仍在 |
| 上线前生产 | dfc56ba8 = v3r6b（app.js e866afab… 回读一致），记为回滚点 |

## 2. 线上回归（生产 pose.uuugk.win，浏览器经 node 转发请求访问）

| 入口 | 加载结果 | 报错 | 像素比对 |
|---|---|---|---|
| 默认（无参数） | 自动补成 `?model=v3r3&skin=toon&anim=flare-arm8legs&hair=spiky`；fx.js 已加载；toonN 48 次 | 0 | 与本地 v3r7-final 渲染差 0 |
| `?model=r17` | 不加载 toon/fx | 0 | 与 v3r6b（旧线上源）`?model=r17` 差 0 |
| `?fx=0&ol=0` | 不加载 fx；toonN 0 次 | 0 | 与 v3r6b 默认入口差 0 |

## 3. 本地回归（v3r7-final vs v3r6b）

| 项 | 结果 |
|---|---|
| 默认 / r17 / fx=0&ol=0 / hair=mid&outfit=redblack 四个入口逐帧走完 162 帧 | 报错 0 |
| 162 帧肘/膝角（默认入口、r17） | 与 v3r6b 最大差 0 |
| 162 帧全部骨骼世界位置（默认入口、r17） | 与 v3r6b 最大差 0 m |
| r4 子任务（v3r7fx4/out/reg_*.json）：几何哈希、骨骼哈希 | 默认入口、r17 都与基线相同；162 帧角差 0 |
| `?rim=1` 与 r3 | 像素一致（r4 子任务结论） |

测试注意：`?model=r17`（anim=flare）在浏览器无存档时会异步预载开哥的 5 个种子关键帧，第 46 帧左臂会受影响。本次第一轮基线截图在预载完成前拍下，出现 2597 个像素不同（只在第 46 帧左臂）；两边都等 2.5 s 后重拍，差 0；`clean=1` 下也差 0。自动化比对 r17 时要等预载或加 `clean=1`。

## 4. 性能（swiftshader，参考值，非真机）

| 项 | v3r7 默认 | v3r6b 默认 | v3r7 `fx=0` |
|---|---|---|---|
| 600×600 单帧渲染中位数 / 均值（40 帧） | 370.5 / 378.7 ms | 356.7 / 358.3 ms | 361.9 / 374.2 ms |
| 页面就绪（3 次中位数） | 8777 ms | 5998 ms | — |
| 平滑明暗法线计算 | 768–809 ms | — | — |

历次：r1 性能 +0–14%，r2 +6–7%，r3 +12%，r4 相对 r3 单帧 −5%、加载 +0.7 s（各轮子任务记录）。

## 5. 分享码解码（decode.mjs）

在本地 v3r7-final 生成分享码（第 46 帧），用新、旧 decode.mjs 解：

| 码 | 新 decode.mjs（读 v3r7-final，优先 -v3r3） | 旧 decode.mjs（v3r6b 版，备份 decode.mjs.bak-v3r6b） |
|---|---|---|
| 默认入口，原样 | 改动关节 0；骨盆未移动 | 改动关节 0；**误报骨盆移动 [-6, 1.8, -0.2] cm** |
| 默认入口，左肘改 −60° | 只有 leftForearm 62.6° | leftForearm 62.6°；同样误报骨盆移动 |
| r17，原样 | 改动 0 | — |
| r17，左肘改 −60° | 只有 leftForearm 67.6° | — |

原因：默认入口码 `m=v3-armfix-r2, b=flare-arm8legs`，旧版只找 `-v3` 后缀，找不到就用了 r17 骨架的 flare-arm8legs.json 当底版。v3r7 与 v3r6b 的 anim 目录逐字节相同，换读目录不影响其他码。

## 6. 交付包冒烟（handoff/flare-v3r7-2026-11-16/demo.html）

| 项 | 结果 |
|---|---|
| `demo.html?pause=1`（spiky + 特效） | 就绪 6.0 s，fx 已加载，报错 0 |
| `demo.html?pause=1&hair=mid&fx=0` | 就绪 5.2 s，报错 0 |
| 第一次跑漏带 `vendor/addons/BufferGeometryUtils.js`（GLTFLoader 依赖）→ 404 | 已补进交付包，复测通过 |

## 7. 未覆盖
- 真机（iOS/Android）帧率与加载时间未测。
- 已知瑕疵（r1 第 96 帧腿上亮条、r2 第 81 帧鞋底红点）只做了 600 px 截图目测，未见明显问题，未做像素级专项复核。
- v3r5 遗留的「待核」项（颈部波纹、外展限位、鼻尖阴影点）未复核。
