> **已过时，见 v3r7**（2026-11-16）：当前线上 = v3r7，源码 `versions/v3r7-final-2026-11-16/site/`，生产部署 dda405b3。本文件记录 v3r5/v3r6 时的状态，保留作历史；当前说明见 `docs/v3r7/`，版本索引见 `docs/VERSIONS.md`，台账见 `docs/CHANGELOG.md`。

# Pose Studio v3r5 大版本定版说明

- 定版日期：2026-11-15（CST）
- 线上地址：https://pose.uuugk.win （备用 https://pose-studio.pages.dev），Cloudflare Pages 项目 `pose-studio`，生产分支 main
- 当前线上源码：`<原开发沙箱>/versions/v3r6-default-2026-11-15/`（校验文件 `<原开发沙箱>/versions/v3r6-default-MD5SUMS`）
- 生产部署：`126f246f`（默认入口切新形象，约 20:05）；此前 `65caa40e`（v3r5 参数版上线，19:5x，默认仍为 r17）
- 线上 app.js md5：`6f1b7b77d858f5c06aebe3fb88cd8e86`（线上回读一致）
- 确认人：开哥（2026-11-15 19:5x「人物形象优化定稿…推进到主线路」；20:05 定默认入口切新形象、默认发型 spiky）

> 命名说明：「v3r5」是这次大版本的名字；当前线上的源码目录叫 `v3r6-default`，它与 `v3r5-final` 只差 app.js 一处改动（默认入口），其他文件逐字节相同（见第 7 节）。

## 1. 定位

上一定版是 **r17**：r17-real2 模型（22 骨、无手指骨）+ 托马斯全旋 flare-arm8 手臂优化动画。旧线上源 `<原开发沙箱>/pose-studio/site`（已过时），说明见 `README.md`。

**v3r5 是 r17 之后的新大版本**：换成新人体模型 v3r3，加日漫三渲二皮肤、发型和配色，托马斯全旋改为双腿伸直版，并把网站默认入口切成新形象。r17 原样保留，用 `?model=r17` 打开。

## 2. 内容

### 2.1 模型 v3r3（`model/coach-v3r3.glb`，md5 8e5a6c7d…）
- 底子：v3（training-human-v3-armfix 0.1.0-r2 + hands-native-c1r2-symmetric-r1），骨骼与 v3 完全兼容（22 根骨骼，骨名、顺序、静止平移和旋转逐项相同）。
- 单层身体：原来几层网格叠穿，改成体素并集重建的一张单层表面；头、手、鞋保留原网格，颈部精确缝合。
- 分材质分区：皮肤 / 上衣 / 裤 / 袜 / 鞋各自独立 primitive + 材质（skin/shirt/pants/sock/shoe），另带 `_REGION` 顶点属性；分界是解析平滑线（V 领、袖口 |x|=0.305 m、腰头、裤脚 y=0.15 m）。
- 衣服区去噪：细碎起伏均方根 0.150 → 0.061 mm。
- 去掉袖口环（袖口悬片），腋下封闭。
- 大臂加粗：只改 t≥0.42 段（t=肩→肘），最细处 t=0.9 围度 26.4 → 28.3 cm；肩关节附近（t<0.40）不动。
- 肩部回归：689 个「侧×帧」样本穿模 0，尖折 −88%，翻面 −22%，没有一帧明显变差。
- **无名指、小拇指伸直**（直接改网格，只动 3626 个顶点）：小拇指弯曲 57°→17°，无名指 31°→5°，中指不动；不需要改页面。
- 来源：`<原开发沙箱>/v3r3/`（建模）、`<原开发沙箱>/v3r3/ring-pinky/`（手指），线上文件 = `ring-pinky/coach-v3r3-rp.glb`。

### 2.2 托马斯全旋动画：双腿伸直版 flare-arm8legs
- 在 flare-arm8 上把双腿小腿（Shin）全程设为 0°，用髋和踝补偿，保持踝位置和鞋尖、鞋跟轨迹，不穿地；其余骨骼、骨盆、lock 等字段逐位不变。
- 两份：`anim/flare-arm8legs-v3r3.json`（v3r3 用）、`anim/flare-arm8legs.json`（r17 用）。
- 来源：`<原开发沙箱>/v3r3/leg-straight/`。开哥选双腿版（不是只改右腿的版本）。

### 2.3 日漫三渲二皮肤 toon
- 演进：`toon.js`（v3 用）→ `toon-r3.js`（按 `_region` 分区，v3r3 用）→ `toon-r4.js`（加发型和配色）→ `toon-r5.js`（发型文件换成 hair-v3r5.glb，其余同 r4）。`model=v3r3&skin=toon` 时线上加载 toon-r5.js；`model=v3&skin=toon` 时加载 toon.js。
- 画法：硬色阶两段明暗 + 暖色阴影 + 硬边缘光；反向外壳描边（#2b2230，外扩 0.0045 m）；按部位平涂；脸为豆豆眼 + 粗直眉，抹平鼻孔与人中；背景 #f4efe6。

### 2.4 发型（`model/hair-v3r5.glb`，md5 15132e8a…）
- 3 款精修版：`spiky` 刺猬头（7812 三角形）、`mid` 中分碎盖（7776）、`beanie` 毛线帽（2988）。
- 独立 glb，运行时只把选中那款刚性挂到 head 骨骼上（等于 100% 权重）。
- 162 帧穿模 0（三款）。来源 `<原开发沙箱>/v3r5-hair/`。

### 2.5 配色预设
- `default`（蓝上衣、深蓝裤、白鞋，毛线帽红色）、`mono`（白上衣、黑裤、黑鞋）、`redblack`（红上衣、黑裤、红鞋）。只改已有分区颜色。
- 可选 `cap=<6 位 hex>` 毛线帽颜色、`hairc=black|brown` 发色。

## 3. 入口与 URL 参数

| 参数 | 取值 | 默认（无 model 参数时自动补） | 说明 |
|---|---|---|---|
| `model` | `v3r3` / `r17` / `v3` | `v3r3` | `r17` = 旧 r17 原样；`v3` = 旧 v3 预览模型（toon.js，无发型） |
| `skin` | `toon` | `toon` | 只在 model 以 v3 开头时生效；不带则为普通着色 |
| `anim` | `flare-arm8legs`、`flare-arm8`、`flare-arm8leg`、`flare`、`flare-arm1`…`arm7` | `flare-arm8legs` | 有 model（非 r17）时先找 `<anim>-<model>.json`，没有再用 `<anim>.json` |
| `hair` | `spiky` / `mid` / `beanie` / `none` | `spiky` | 需 `model=v3r3&skin=toon`；非法值回落 none |
| `outfit` | `default` / `mono` / `redblack` | （不补，toon-r5 内默认 default） | 需 `skin=toon`；非法值回落 default |
| `cap` | 6 位 hex，如 `2f6b4f` | 无 | 毛线帽颜色；非法值忽略 |
| `hairc` | `black` / `brown` | （toon-r5 内默认 black） | 发色 |
| `clean` | `1` | 无 | 不读不写浏览器里存的关键帧，也不预载种子关键帧（看原始动画用） |
| `#p=PS1.…` | 分享码 | — | 打开即恢复姿势 |

常用链接：
- 新形象（默认）：https://pose.uuugk.win/ → 自动变成 `?model=v3r3&skin=toon&anim=flare-arm8legs&hair=spiky`
- 中分碎盖 + 红黑配色：https://pose.uuugk.win/?model=v3r3&skin=toon&anim=flare-arm8legs&hair=mid&outfit=redblack
- 毛线帽：https://pose.uuugk.win/?model=v3r3&skin=toon&anim=flare-arm8legs&hair=beanie
- 旧 r17：https://pose.uuugk.win/?model=r17

## 4. 默认行为（app.js 第 8–11 行）

- URL 里**没有 `model` 参数**时，页面在加载前用 `history.replaceState` 补上 `model=v3r3`，并在各自缺失时补 `skin=toon`、`anim=flare-arm8legs`、`hair=spiky`；用户已经带了的参数保留，`#` 后面的内容保留。
- 有 `model` 参数时什么都不补。
- `model=r17` 时内部当作没有 model：加载 `model/coach.glb`、默认动画 `flare`、不加载 toon，页面与旧线上逐像素一致（开哥 20:05 确认的验收结论，见 VERIFY.md）。
- 分享码里的模型 ID 字段 `m`：v3 / v3r3 写 `v3-armfix-r2`，r17 写 `r17-real2`。

## 5. 兼容性

| 项目 | 现状 |
|---|---|
| 旧 r17 关键帧（浏览器本地存储） | 存储键规则：`ps-keys-<anim>`，有 model（非 r17）时加 `-<model>`。`?model=r17` 用的键与旧线上一样（如 `ps-keys-flare`），旧数据照常读到。新默认入口用 `ps-keys-flare-arm8legs-v3r3`，是一份新的、空的存储。 |
| 旧书签 `?anim=flare-arm1` 等（不带 model） | 现在会被补成 v3r3 新形象；v3r3 没有对应的 `flare-arm1-v3r3.json`，会回落用 r17 的 `flare-arm1.json` 数据驱动 v3r3 模型；存储键变成 `ps-keys-flare-arm1-v3r3`，**看不到以前存的关键帧**。要回到旧状态请加 `&model=r17`。 |
| 旧分享链接 `#p=PS1.…` | **现在默认打开新形象**（v3r3 + toon + spiky），`#p=` 保留并照常导入。导入时不看码里的 `m`（模型）、`b`（底版动画）字段：四元数 q 是完整姿势，会原样套在 v3r3 上；带帧号 f 的码，「改动前」基准帧取当前动画（flare-arm8legs-v3r3）第 f 帧；骨盆位移 p 叠加在 v3r3 的静止骨盆上。要按 r17 原样看：把链接改成 `https://pose.uuugk.win/?model=r17#p=…`。r17 码放到 v3r3 上的视觉差异「待核」（两模型肢长、骨盆位置不同）。 |
| 新生成的分享链接 | 「复制链接」生成的是 `域名/路径 + #p=…`，**不带 `?` 后面的参数**。所以在 `?model=r17` 或换了发型/配色时复制的链接，别人打开会是默认新形象（spiky、default 配色）。（按 app.js 第 397 行代码推断，未实测。） |
| 工程码 PSK1. | 格式不变（`{v,m,a,R,G,k}`），导入同样不看 m。 |
| decode.mjs（Hark 端解码） | 它从 `pose-studio/site/anim/<b>.json` 读底版，而旧 site 目录里没有 `flare-arm8legs*.json`；新默认入口生成的带帧号分享码（`b=flare-arm8legs`）用现有 decode.mjs 解码预计会报找不到文件，需把读取目录改到 `versions/v3r6-default-2026-11-15/anim` 并支持 `-v3r3` 后缀。（按代码推断，未实测，「待核」。） |

## 6. 已知问题

| # | 问题 | 依据 |
|---|---|---|
| 1 | beanie 毛线帽帽檐明暗交界有一道细线，未修 | 2026-11-15 19:3x 工作记录 |
| 2 | 袖内靠肩段（t<0.40）未加厚：大臂加粗只做了 t≥0.42，肩关节附近按要求完全不动（t=0.3 围度 33.8 cm 不变） | v3r3/README.md |
| 3 | 颈部明暗交界轻微波纹 | 任务交代里列出，在本次读到的资料里**未找到记录**，「待核」 |
| 4 | 外展超页面限位 | 任务交代里列出，资料里**未找到具体记录**，「待核」。相关事实：页面的解剖学限位范围是估算值；进入动画时自动关闭限位（动画姿势可能超出估算范围） |
| 5 | 脚仍是勾脚：flare-arm8 全系列踝数据沿用视频解算，全程接近中立位；绷脚 40° 版开哥否决，未改 | v3r3/foot-hand/README.md、工作记录 14:04/14:14 |
| 6 | 支撑手掌根最低点 −2.86 mm（略低于地面），原版就有，与手指改动无关 | v3r3/ring-pinky/README.md |
| 7 | 右臂约第 155 帧附近有角速度尖峰（r17 与 v3 共有，双腿版只改腿，未处理） | 工作记录 12:28 |
| 8 | 腋窝塌缩面积 +18%（61k→72k mm²），都是腋窝被挤扁处的隐藏三角形 | v3r3/README.md |
| 9 | toon（v3 版）曾记录鼻尖小阴影点、领口袖口偶有锯齿暗线；在 v3r3 + toon-r5 上是否仍存在「待核」 | 工作记录 11:47 |
| 10 | 分享链接不带 URL 参数、decode.mjs 读不到 flare-arm8legs（见第 5 节） | 代码推断，「待核」 |

## 7. 版本目录对照

| 目录 | 内容 | 与线上关系 |
|---|---|---|
| `versions/prod-r17-before-v3r5/` | 上线 v3r5 前的生产 r17 备份（app.js md5 a98818de…；无 toon-r3/r4/r5、无 v3r3 模型和 legs 动画） | 回滚到 r17 用 |
| `versions/v3r4-2026-11-15/` | v3r4 存档（v3r3+手指+双腿版），只有模型和动画三件套 + site 副本 | 历史存档 |
| `versions/v3r5-final-2026-11-15/` | v3r5 参数版（部署 65caa40e，app.js 9756ee03…，默认入口仍 r17） | 回滚到「新形象可用但默认 r17」用 |
| `versions/v3r6-default-2026-11-15/` | **当前线上**（部署 126f246f，app.js 6f1b7b77…，默认新形象） | 线上源 |

`v3r5-final` 与 `v3r6-default` 全部文件（含 vendor）逐个比对 md5，只有 app.js 不同；差异即第 4 节的默认入口（新增 3 行 + `MODEL` 与 `KEY_STORE` 改用 `__M()`，使 `model=r17` 等同于无 model）。

## 8. 回滚方法

部署脚本：`tools/pages_upload.py`（用法 `pages_upload.py <dir> <project> <branch> [--i-mean-production]`，分支为 main 时必须带 `--i-mean-production`）。（原开发环境里另有一份内容不同的同名脚本，v3r7 时已核定以本脚本为准。）**回滚属于生产部署，须先经开哥同意。**

1. 先核 md5（不一致就停）：
   ```bash
   # 回到参数版（新形象可用，默认 r17）
   cd <原开发沙箱>/versions/v3r5-final-2026-11-15 && md5sum -c ../v3r5-final-MD5SUMS --quiet && echo OK
   # 回到 r17（没有 MD5SUMS 文件，核对 app.js）
   md5sum <原开发沙箱>/versions/prod-r17-before-v3r5/app.js   # 应为 a98818defb5cc80dc53ff515372ba602
   ```
2. 部署到生产：
   ```bash
   python3 tools/pages_upload.py <原开发沙箱>/versions/v3r5-final-2026-11-15 pose-studio main --i-mean-production
   # 或
   python3 tools/pages_upload.py <原开发沙箱>/versions/prod-r17-before-v3r5 pose-studio main --i-mean-production
   ```
3. 回读线上 app.js 的 md5，与目录里的一致才算完成（参数版 9756ee03…，r17 a98818de…）。
4. 注意：回到 `prod-r17-before-v3r5` 后，`?model=v3r3`、toon-r3/r4/r5、发型都不可用；回到 `v3r5-final` 后默认入口是 r17，新形象要带参数。

## 9. 资料来源
开发工作记录（未收录）、开发工作记录（未收录）、`<原开发沙箱>/v3r3/README.md`、`v3r3/ring-pinky/README.md`、`v3r3/leg-straight/README.md`、`v3r3/foot-hand/README.md`、`<原开发沙箱>/v3r4-style/README.md`、`<原开发沙箱>/v3r5-hair/README.md`、`<原开发沙箱>/versions/` 下各目录与 MD5SUMS，以及 `versions/v3r6-default-2026-11-15/app.js` 与 `prod-r17-before-v3r5/app.js`、`v3r5-final-2026-11-15/app.js` 的逐行对比。
