# Pose Studio v3r7 定版说明

- 定版日期：2026-11-16（CST）。确认人：开哥（2026-11-16 00:01「很好，可以了。定稿吧，定版吧。可以把这个建模给托马斯那边用了」）
- 线上地址：https://pose.uuugk.win （备用 https://pose-studio.pages.dev），Cloudflare Pages 项目 `pose-studio`，生产分支 main
- **生产部署 `dda405b3`**（https://dda405b3.pose-studio.pages.dev）；固定预览分支 v3r7：https://v3r7.pose-studio.pages.dev （部署 `6bb33044`）
- 源码：`<原开发沙箱>/versions/v3r7-final-2026-11-16/site/`，校验 `versions/v3r7-final-2026-11-16/MD5SUMS`；= `v3r7-fx-r4/site/` 逐字节相同
- 线上 md5 回读：app.js `1e0b11ff…`、fx.js `d0ccc9f1…`、toon-r5.js `a45fc956…`，与本地一致（全部文件见 ASSETS.md）
- **回滚点**：v3r6b，生产部署 `dfc56ba8`，源 `versions/v3r6b-2026-11-15/`（app.js `e866afab…`）。回滚方法见 `docs/VERSIONS.md`（须先经开哥同意）
- 版本索引：`docs/VERSIONS.md`；唯一台账：`docs/CHANGELOG.md`；冗余清理：`CLEANUP.md`

## 1. 本版内容（相对 v3r6b）

v3r7 = v3r6b + 两项画面改动，模型、动画、骨骼、关键帧和分享码逻辑都没变。

### 1.1 日漫特效 `fx.js`（新增）
只在 toon 模式（`model=v3…&skin=toon`）且有动画时加载；r17、非 toon 不加载。
- **脚尖拖尾**（淡荧光火焰）：轨迹逻辑按旧 3D-Body Flare App `app/scene/src/fx.js` 原样移植——取鞋网格里 ≥95% 绑 foot 骨、离 foot 骨原点最远的顶点（脚尖）；一圈按墙钟时间均匀采 720 个样本；拖尾覆盖 0.95 s ×（圈时长 / 8.9917 s），本动画 162 帧@120fps 约 0.143 s ≈ 17 帧；56 段面向相机条带，半宽 0.024 m × fxwide（默认 1.6）×（1−0.75·age）；透明度随 age 衰减、乘脚速（80 分位归一）。画法：预乘混合（淡染色 + 加色发光，染色不透明度 ≤0.55），白→淡金芯、暖橙→淡红外焰、极淡外辉光，尾段按帧号确定性噪声摇曳分缕，无墨线。
- **星点**：每只脚 18 颗柔光点，寿命 0.8 s（96 帧），脚速 >0.35 才出现。
- **撑地圈**：按掌心降到最低点 2.5 cm 内的起始样本 +6 样本出圈，柔光环，最多 4 个，寿命约 16 帧。
- **地面投影**：硬边两阶投影（降采样网格 + 头发刚体），属于 fx.js；`?fx=0` 时没有投影。
- 暂停在 T 姿（没选帧）时特效隐藏；特效只读当前帧号，不改骨骼和动画。

### 1.2 toon-r5.js 新画法（r2 描边 + r4 明暗）
- **粗色线描边**：屏幕空间反向外壳，粗细 = 屏幕高度比例（olw）与世界粗细的几何平均（olk=0.5），近粗远细；手 ×0.5、头 ×0.7、鞋 ×0.8、头发 ×0.78；外壳在视空间往后推 olpush 米，腋下、裤裆、指缝不冒黑块。线色 #2a1d33（头发 #1a1430）。
- **两阶硬边平涂**：去掉逆光 rim、受光侧菲涅耳边缘光（身体 + 头发）、第三阶背光深影、裤子蓝灰线；明暗用多扩散 48 次的平滑法线（toonN，只用于明暗，描边仍用原法线），暗部成块不碎。头发天使环（高光）保留。
- 发型、配色、脸部、背景 #f4efe6 同 v3r5。

## 2. 默认入口
URL 没有 `model` 参数时，app.js 在加载前补 `model=v3r3&skin=toon&anim=flare-arm8legs&hair=spiky`（与 v3r6 起相同）。因为 v3r7 的特效和新描边默认开启，**默认入口即新效果**，不需要任何参数。

| 入口 | 链接 | 说明 |
|---|---|---|
| 默认 | https://pose.uuugk.win/ | v3r3 + toon（粗描边、两阶平涂）+ 特效 + flare-arm8legs + spiky |
| v3r6b 画法 | https://pose.uuugk.win/?fx=0&ol=0 | 与 v3r6b 默认画面逐像素相同 |
| 旧 r17 | https://pose.uuugk.win/?model=r17 | 与旧线上逐像素相同，r17 关键帧存储键不变 |
| 中分 + 红黑 | https://pose.uuugk.win/?hair=mid&outfit=redblack | 其余参数自动补 |

## 3. 参数全表

「默认」= 不带该参数时的取值。fx 系列只在 fx.js 加载时有效；toon 系列只在 `model=v3r3&skin=toon` 时有效。

| 参数 | 取值 | 默认 | 作用 | 所在文件 |
|---|---|---|---|---|
| `model` | `v3r3` / `r17` / `v3` | 自动补 `v3r3` | `r17` 旧模型原样；`v3` 旧 v3 预览模型（toon.js，无发型、无新描边） | app.js |
| `skin` | `toon` | 自动补 `toon` | 只在 model 以 v3 开头时生效 | app.js |
| `anim` | `flare-arm8legs`、`flare-arm8`、`flare`、`flare-arm1`…`arm7`、`flare-arm8leg` | 自动补 `flare-arm8legs`（r17 为 `flare`） | 先找 `<anim>-<model>.json`，没有再用 `<anim>.json` | app.js |
| `clean` | `1` | 关 | 不读不写浏览器关键帧、不预载种子关键帧 | app.js |
| `#p=PS1.…` | 分享码 | — | 打开即恢复姿势 | app.js |
| `hair` | `spiky` / `mid` / `beanie` / `none` | 自动补 `spiky` | 发型 | toon-r5.js |
| `outfit` | `default` / `mono` / `redblack` | `default` | 配色 | toon-r5.js |
| `cap` | 6 位 hex | 红 | 毛线帽颜色 | toon-r5.js |
| `hairc` | `black` / `brown` | `black` | 发色 | toon-r5.js |
| `ol` | `0` | 开 | `ol=0`：回 v3r6b 的细描边与原明暗（同时关掉 r4 的平涂与平滑法线） | toon-r5.js |
| `rim` | `1` | 关 | 对照用：找回 r3 的三阶明暗 + 逆光边（与 r3 像素一致） | toon-r5.js |
| `tsm` | 整数 ≥0 | `48` | 明暗平滑法线额外扩散次数，0 = 关 | toon-r5.js |
| `olw` | 数 | `0.0048` | 描边粗细（屏幕高度比例） | toon-r5.js |
| `olk` | 0–1 | `0.5` | 描边随距离变化程度（0 固定屏幕粗细，1 固定世界粗细） | toon-r5.js |
| `olpush` | 米 | `0.012` | 描边外壳后推距离 | toon-r5.js |
| `fx` | `0` | 开 | `fx=0` 不加载 fx.js（无拖尾、星点、撑地圈、投影） | app.js |
| `fxglow` | 数 | `1` | 拖尾/星点/撑地圈整体强度 | fx.js |
| `fxwide` | 数 | `1.6` | 火焰半宽倍数（× 0.024 m） | fx.js |
| `fxflick` | 数 | `1` | 尾段摇曳量 | fx.js |
| `fxcore` | 数 | `1` | 白芯强度 | fx.js |
| `fxshadow` / `fxring` / `fxspark` | `0` | 开 | 单项关闭投影 / 撑地圈 / 星点 | fx.js |
| `fxcell` | 米 | `0.022` | 投影网格降采样格子大小 | fx.js |
| `fxold` | `1` | 关 | 对照用：旧 3D-Body 加色画法（同轨迹） | fx.js |

已废弃、在 v3r7 无效的参数：`fxlines`（速度线）、`fxtrail`（只存在于 r1）。

## 4. 与 v3r5 / v3r6b 的差异

| 项 | v3r5（65caa40e） | v3r6b（dfc56ba8） | v3r7（dda405b3） |
|---|---|---|---|
| 默认入口 | r17 | 新形象（v3r3 + toon + spiky） | 同 v3r6b，但画面为新描边 + 平涂 + 特效 |
| 描边 | 细外壳 #2b2230，0.0045 m | 同 v3r5 | 屏幕空间粗色线（olw/olk/olpush） |
| 明暗 | 两阶 + 硬边缘光 | 同 v3r5 | 两阶硬边平涂，无 rim，平滑明暗法线 |
| 特效 | 无 | 无 | 荧光火焰拖尾、星点、撑地圈、硬边投影 |
| 复制链接 | 丢 URL 参数 | 保留参数 | 同 v3r6b |
| 模型 / 动画 / 发型 / 配色 | v3r3、flare-arm8legs、hair-v3r5、3 套配色 | 同 | 同（文件 md5 不变） |
| 改动文件 | — | app.js | app.js、toon-r5.js、fx.js（新） |

## 5. 兼容性
- 浏览器关键帧存储键不变（`ps-keys-<anim>[-<model>]`），开哥已存的关键帧照常读到。
- 分享码 PS1. / 工程码 PSK1. 格式不变；`?fx=0&ol=0`、`?model=r17` 下画面与旧版逐像素一致。
- Hark 端解码 `pose-studio/decode.mjs` 已改读 v3r7-final 的 anim，v3 系分享码优先用 `-v3r3` 底版（修掉默认入口带帧号分享码误报骨盆移动约 6.3 cm 的问题，见 VERIFY.md 第 5 节）。

## 6. 已知问题

| # | 问题 | 状态 |
|---|---|---|
| 1 | 加载变慢：无头 swiftshader 下默认入口就绪中位数 8.8 s，v3r6b 6.0 s（+2.8 s：平滑法线约 0.8 s + 特效预计算与投影网格） | 已知，真机未测 |
| 2 | 单帧渲染 swiftshader 中位数 370.5 ms，v3r6b 356.7 ms（+4%） | 已知，真机未测 |
| 3 | r1 记录：腿朝镜头甩的少数帧（如第 96 帧）拖尾在腿上留淡亮条；r2 记录：第 81 帧鞋底红点 | r3/r4 改画法后 600 px 截图目测未见明显亮条/红点，未做像素级专项复核 |
| 4 | 代码文件头注释过时（fx.js、toon-r5.js、app.js 第 13 行） | 不影响运行；为保证定稿字节与验收对象一致本版不改，参数以本表为准 |
| 5 | 站点里仍带未引用的 toon-r3.js、toon-r4.js，以及作废/未采用动画 | 待开哥定是否下个版本移除（CLEANUP C2–C4） |
| 6 | 沿用 v3r5：beanie 帽檐细线、袖内靠肩段未加厚、脚为勾脚、支撑手掌根 −2.86 mm、右臂约第 155 帧角速度尖峰、腋窝塌缩 +18% | 未改 |
| 7 | 沿用 v3r5 的「待核」：颈部明暗波纹、外展超页面限位、鼻尖阴影点/领口锯齿暗线——v3r7 明暗画法已变，是否还在待开哥看线上确认 | 待核 |

## 7. 托马斯（Flare 3D-Body）交付
交付包 `<原开发沙箱>/handoff/flare-v3r7-2026-11-16/`（说明 HANDOFF.md，可直接跑的 demo.html）。只准备了交付包，**没有改动 Flare 3D-Body 仓库**；接入、合并、tag、Release 需开哥另行同意。

## 8. 资料来源
`docs/CHANGELOG.md`（第 2 部分 #16–#21）、开发工作记录（未收录）、`v3r7-fx*/site/` 代码、验收数据 `<原开发沙箱>/joint/hub/v3r7final/out/`、`<原开发沙箱>/joint/hub/v3r7fx4/out/`、Cloudflare Pages 部署列表。
