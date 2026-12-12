# Pose Studio 姿势摆放

在浏览器里给 3D 人体模型摆姿势、对照 Breaking 定格与托马斯全旋底版、把姿势存成长期资产并导出给渲染/动画流程用的**纯静态网页工具**。three.js r170（本地 vendor），无后端、无构建步骤；数据存在浏览器本地（IndexedDB）。

> **交接入口（2026-12-07）**：接手本项目先读 [`docs/handoff/hark-sk/README.md`](docs/handoff/hark-sk/README.md)——范围与时间线、当前状态快照、代码架构、人体建模与关节优化（总原则、验收口径、逐关节方案）、踩坑、测试与部署、授权边界与待决事项。交接标记 tag `handoff/hark-sk-20261207`。

## 人体建模主线

**Next 03 连续素体候选版** 在模型菜单选 Next 03，或直接打开 `?body=next3&inspect=1&clean=1&anim=bboy-stand`。除髋臀和腿部形变外，支持独立的肩胛滑动。选左肩胛、右肩胛、胸廓或胸椎下段，在桌面「关节」或手机「微调」中向左夹背下沉、向右展肩推高。做直臂肩胛俯卧撑时单用这条滑杆，原有弓背、挺胸仍可单独调整。支点限制与复测见 [Next 03 人体说明](docs/NEXT-03.md)。

**Next 02 全身重建候选版** 可从模型菜单或 `?body=next2&inspect=1&clean=1&anim=bboy-stand` 打开。素体检查会显示完整人体，软组织贴合可独立开关。构建、B-boy 动作验收和已知问题见 [Next 02 人体说明](docs/NEXT-02.md)。[Next 01](docs/NEXT-BODY.md) 仍可通过 `?body=next` 打开。

默认人体是 **关节 r3（`body=v6j`）**。打开首页 `/` 即默认启用 **关节 r3 + 独立换装（`site/model/wardrobe/`）+ 运行时发型切换（`hair-v3r5.glb`）+ 9 大画风与豆豆眼表情**，保持干净 URL；加上 `?wardrobe=0` 可回退加载原版合并人体模型 `site/model/coach-v6j.glb`。

V5 通过 `?body=v5` 或顶部「模型」切换，可用于旧姿势兼容核对和同姿势视觉对照。改动共用骨架或姿势格式时，复查 V5 的旧分享码与导出。

线上与预览部署号见 [版本总索引](docs/VERSIONS.md)，上传和回滚见 [部署说明](docs/DEPLOY.md)。

## 功能概览（r4.3）

- **常驻五合一顶部造型栏**：顶部居中常驻 **画风 / 场景 / 换装 / 发型 / 表情** 五个弹窗菜单，无需拼 URL 参数即可随时切换 9 大画风、5 种实时 3D 场景、上装/下装/鞋独立穿搭（带手臂防穿贴合）、4 种发型×5 种发色×4 种毛线帽配色及 12×12×5 漫画表情。
- **摆姿势与左侧悬浮竖版骨架图**：左侧预览区内置自然比例的 **竖版人体剪影悬浮骨架图**，支持拖拽摆放、记忆位置、双击回默认左侧位与一键收起（`M` 键）；点身体或骨架选关节（GPU 拾取 + 悬停高亮），拖彩色圆环旋转；X/Y/Z 滑条与数值框精确输入；角度吸附 1/5/15°（Shift 临时 15°）；防反折 / 严格医学 / 训练者三档生理限位开关；撤销/重做。
- **无干扰纯净预览**：右侧工具栏新增 **操作环开关**（`H` 键，隐藏选中后的 3D 球形/XYZ 拖拽环与悬停高亮，同时保留点击选关节与滑块精调）及 **纯净预览**（`X` 键，一键隐藏操作环、骨骼点、重心面、标注与底版线，再点恢复）。
- **镜头方向移动与平移**：右下角提供可拖拽的 **镜头移动控制盘**（↑↓←→ 上下左右连续平移、居中复位、拉远/拉近），顶栏与控制盘提供 **左键拖移镜头模式**（也可右键直接拖、按住 `空格 + 左键拖` 临时平移，或用键盘 `↑ ↓ ← →` / `+ -` 微调；手机端在底部「工具」页同步提供方向微调条与双指平移）。
- **漫画表情**：12 套豆豆眼漫画预设（含经典、开心、大笑、酷帅、发力、俏皮、惊讶、呆萌、气鼓鼓、暴怒、委屈哭、大哭）+ 12 种眼型 / 12 种嘴型 / 5 种眉型自由组合，贴合人脸 3D 曲面水密构造并随 9 大画风自动配色；桌面顶栏、选中头骨面板、手机端及棚拍弹窗同步支持，进撤销栈与 `PS1.` 分享码，详见 [`docs/FACE-EXPRESSIONS.md`](docs/FACE-EXPRESSIONS.md)。
- **拖手脚（IK）**、**胸背顶起/下沉 IK 联动**、**固定支撑点**（单手/多点撑地不动、身体绕它转）、**贴地**、**固定哪一侧**（转上身/转下身，Tab 或按住 Alt）。
- **镜像**左右、单关节复制到另一侧、整条肢体复制/粘贴（跨姿势，异侧自动镜像）。
- **读数**：肘/膝/髋/肩角度、躯干倾斜、重心（de Leva 分段质量估算）、支撑面与是否在内、触地部位。
- **底版**：基础姿态 4 个（T 字、A 字、大字、坐姿）+ Breaking 定格 6 个（air chair A/B、三角撑、双手倒立、单手倒立、站姿）+ 托马斯全旋时间轴与关键帧；底版对照。
- **姿势库**：保存名称/标签/备注/缩略图/参考照片，搜索、筛选、排序，历史版本（最多 30），回收站，草稿自动恢复；库文件导出/导入，可绑定自动备份文件（Chrome/Edge）。
- **标注**：画面标签、箭头（两端钉在身体上）、关节备注；进截图、分享码与导出。
- **参考照片**：拖入/粘贴/选文件，透明度、缩放、位移、翻转、前后图层。
- **画风与实时 3D 实景**：**9 大美学画风**（3×3 画风画廊：原版平涂 / 新海诚日漫 / 日系手绘 / 钢笔速写 / 炭笔素描 / 透明水彩 / 厚涂油画 / 柔绘油画 / 复古水粉）+ **4 套编辑区实时 3D 物理实景**（阳光练舞室 / 日落天台 / 街头球场 / 聚光舞台，360° 背墙自动隐藏 + 高度感知接触硬化投影），详见 [`docs/ART-AND-SCENES.md`](docs/ART-AND-SCENES.md)。
- **导出**：实景棚拍出图（4 套 3D 物理实景 + 纯透明通道 + 9 大画风同步 + 多画幅/海报脚签）、透明 PNG、六视角 PNG、多视图拼图、2D 关键点 JSON、V5 姿势 JSON、分享码/链接（`PS1.`）、资产码（`PSA1.`，「发给 Hark」）。
- **界面**：v4r3 重设计（中性外框 + 单一橙色强调、深色主题、P/\\ 收起面板，规范见 `docs/v4/UI-REDESIGN.md`）。
- **手机/触屏模式**（`pointer:coarse` 且宽 < 1024 或宽 < 820 自动开，`?mobile=1/0` 强制）：单指拖转、双指拧自转、按住「细」1/4 精度、拖手脚放大镜、画面左上角一键纯净预览按钮（隐藏骨骼点与选区）、底部常驻四分类抽屉（骨架 / 微调 / 工具 / 造型含换装与发型）+ 可拖拽调高分隔条、横屏两栏。
- **兼容**：旧 PS1 / PSK1 码、`#p=` 链接、`?anim=`、`?model=r17`（r17 模型）、`?fx=0&ol=0`（v3r6b 画法）照旧可用。

完整使用说明、数据格式与已知限制见 `docs/v4/RELEASE.md`；九大画风与 3D 实时场景专题说明见 [`docs/ART-AND-SCENES.md`](docs/ART-AND-SCENES.md)。

## 目录

```
site/            应用源码，直接静态托管（上传目录）
  index.html  app.js（主逻辑） lib.js（姿势库/草稿/备份） store.js（IndexedDB） ui.js（界面组件） mobile.js（触屏模式）
  toon*.js（9 大美学画风着色，按 #define ART_STYLE 分治编译） face-expr.js（12×12×5 豆豆眼漫画表情 3D 构造与目录） ssoutline.js（屏幕空间描边/无描边绘画通道/G-Buffer 衣缝/画纸与笔触后期） photo-scenes.js（4 套舞者周边 3D 实时场景与接触硬化投影） fx.js（特效） style.css  seed-assets.json（种子姿势）
  anim/          底版动画 JSON（基础姿态、托马斯全旋各版本、Breaking 定格）
  model/         人体模型 GLB（coach-v6j 为默认 r3，coach-v3r3-wristfix 为 V5），独立换装在 wardrobe/，发型在 hair-v3r5.glb
  jointfix.js wristfix-r3.js wristfix-r2.js toon-r6.js   r3 关节与手腕驱动、V5 腕修复、卡通与绘画着色
  vendor/        three.js r170 + addons、lz-string
  _headers robots.txt   noindex
docs/            handoff/hark-sk/（交接文档入口）、ART-AND-SCENES.md（九大画风与 3D 实时实景功能说明）、FACE-EXPRESSIONS.md（豆豆眼漫画表情系统说明与接手指南）、CHANGELOG.md（唯一台账）、VERSIONS.md（版本索引 + 部署 md5 表）、DEPLOY.md（部署/校验/回滚）、RUNBOOK.md（环境、验收口径、开发流程、待决事项）、ARTIFACTS.md（Drive 大文件存档）、joint-r3/（关节优化 r3 各版本目录说明，INDEX.md）、v4/、v3r7/、v3r5/
deploy/md5/      每次 joint 预览部署的逐文件 md5 清单
tests/           Playwright 无头回归脚本 + fixtures/
tools/           pose-cli.mjs（AI Agent 暖机 CLI/守护进程）、decode.mjs（分享码/资产码/库文件解码）、rest-v3.json（解码用静止骨盆位置）、pages_upload.py（旧部署脚本）
  deploy/        部署工具（环境变量读账号/令牌/项目/分支；deploy.sh 上传→latest_stage→回读→noindex 检查）
  joint/         关节优化 r3 构建/扫描/验证脚本，按部位分目录（见 tools/joint/README.md）
skills/          AI Agent 技能包（pose-studio/SKILL.md + 关节轴向字典 + 美学/服装目录 + 预置配方）
package.json     playwright、lz-string 开发依赖与脚本
```

## 本地运行

无需构建，任选其一，然后打开 http://localhost:8000 ：

```bash
npx serve site -l 8000          # 或 npm start
python3 -m http.server 8000 -d site
```

注意：必须用 http 服务打开（ES 模块与 GLB 不能 file:// 直接打开）。姿势库存在**当前浏览器 + 当前网址**下，换端口/域名就是另一个库，需要「导出库文件 → 导入库文件」搬过去。

常用 URL 参数：`?mobile=1|0`（强制手机/电脑模式）、`?clean=1`（干净启动：不弹说明、不读写本地持久化配置/关键帧，测试常用）、`?anim=flare-arm8legs`/`?anim=bboy-handstand`（指定底版）、`?model=r17`、`?fx=0&ol=0`、`?welcome=1`（再看一次新版说明）、`?body=v6j|v5|v3r3`（人体模型，默认 r3）、`?wardrobe=0`（关闭独立换装并回退合并模型）、`?hair=spiky|mid|beanie|none`、`?art=cel|shinkai|indie|pen|sketch|watercolor|oil|oil-classic|gouache`（9 大实时画风）、`?expr=<preset>` / `?eye=<id>&mouth=<id>&brow=<id>`（漫画表情）、`?scene=none|dancehall|rooftop|court|stage`（编辑区实时 3D 场景）、`?spinenorm=0`（关闭下胸椎中立化校正对照原版）、`?gldebug=1`（开启 WebGL 着色器同步编译校验）。

## AI Agent 调用（CLI + Skill）

针对 **Antigravity / Claude Code / Codex / Cursor** 等本机终端 Agent，项目内置了声明式 Agent 接口（`window.__poseStudio.agent`）、暖机渲染命令行与完整 Skill 知识包，无需模拟鼠标拖拽即可毫秒级迭代并出图：

- **Skill 知识包**：[`skills/pose-studio/SKILL.md`](skills/pose-studio/SKILL.md)（含 [22 关节符号轴向表](skills/pose-studio/references/joint-axes.md)、[画风/场景/换装/发型/表情目录](skills/pose-studio/references/catalog.md) 与 [8 套动作配方](skills/pose-studio/references/recipes.json)）。可将该目录复制/软链到 `~/.agents/skills/pose-studio` 或 `.claude/skills/pose-studio` 供全局触发。
- **常驻暖机 CLI**：[`tools/pose-cli.mjs`](tools/pose-cli.mjs)（`npm run pose-cli`），首次调用自动拉起本地静态服务 + ANGLE 暖机渲染守护进程，后续 `patch` / `inspect` / `render` 毫秒级返回，并同步产出 **ROM 生理校验 + 重心体检 + 2×2 四视图自检图 + `PS1.` 分享码网页链接**。

```bash
node tools/pose-cli.mjs recipes                                              # 查看预置语义动作配方
node tools/pose-cli.mjs schema --section summary                             # 获取全部关节/画风/场景/穿搭枚举
node tools/pose-cli.mjs apply --recipe rooftop-wave --out out/wave.png --inspect out/wave-inspect.png --photo
node tools/pose-cli.mjs patch patch.json --out out/wave-v2.png --photo --hires
node tools/pose-cli.mjs animate skills/pose-studio/references/webster-flip.json --strip out/strip.png --gif out/demo.gif --mp4 out/demo.mp4 --ratio 16:9
node tools/pose-cli.mjs export --format share                                # 导出 PS1. 分享码（/#p=... 可在浏览器打开微调）
node tools/pose-cli.mjs stop                                                 # 结束常驻渲染进程
```

## 测试

需要 Node 18+、Playwright（锁 1.48.2）与它的 Chromium：

```bash
npm install
npx playwright install chromium      # Linux 缺系统库时：npx playwright install --with-deps chromium
npm run test:smoke                   # 冒烟：打开首页、截图、确认无页面报错（几十秒）
npm run test:quick                   # 全套但跳过滑条全扫（约 10–20 分钟）
npm test                             # 全套回归 = bash tests/run-local.sh site tests/out
```

- 测试用 SwiftShader 软件 WebGL，无 GPU 的机器也能跑；一次只开一个浏览器，按顺序跑，2 核 8 GB 也够。
- 每个脚本自己起 127.0.0.1 静态服务，端口 8960–8969（各脚本固定一个，见脚本头），跑之前别占用这些端口。
- 结果写在 `tests/out/*.log`，逐条 `PASS`/`FAIL`，截图在对应子目录（`tests/out/` 已 gitignore）。
- 可选环境变量见 `tests/env.example.sh`：`CHROMIUM_PATH`（用指定 Chromium）、`LD_LIBRARY_PATH`、`FONTCONFIG_FILE`（截图里中文变方块时指向含 Noto Sans SC 的字体配置）。

| 脚本 | 测什么 |
|---|---|
| `smoke.mjs <site> <out>` | 首页加载、`analyze()`、姿势库卡片数、报错 |
| `full.mjs <site\|URL> <out>` | v4 全功能：姿势库、标注、导出、分享码往返 + `tools/decode.mjs`、库文件等 |
| `side.mjs <site\|URL> <out> [1\|2]` | 固定哪一侧（转上身/转下身） |
| `compat.mjs <out> [site]` | 旧入口：`?model=r17`、`?fx=0&ol=0`、bboy 底版 |
| `scen.mjs <out> [site]` | 场景走查：新建三角撑 → 参考照片 → 固定右手 → 拖手脚 → 保存 → 翻库 |
| `t2.mjs <URL> [ms]` | 悬停高亮与提示时序 |
| `mobile.mjs <site\|URL> <out> [a\|b]` | 手机/触屏手势、抽屉、横屏 |
| `jointfab.mjs <site\|URL> <out>` | v4r6 关节快捷选择：20 个关节逐个点选、收起、横屏、电脑端不出现 |
| `slider.mjs …`（`run-slider.sh`） | X/Y/Z 滑块：全关节 × 三轴 × 限位开/关，单调、到头、另两轴不漂移、不回跳 |
| `slquick.mjs <site> <out.json>` | 滑块快速摸底（直接派 input 事件） |
| `msmoke.mjs` / `jfsmoke.mjs` / `uishots.mjs`（`run-shots.sh`） | 手机与 UI 截图集，人工看图用 |

传 URL 而不是目录时，脚本会用 `curl` 取线上字节再喂给页面（原开发环境里浏览器直连外网会超时的变通做法），本地机器一样能用。

分享码解码：`node tools/decode.mjs 'PS1.…'`（也接受 `PSA1.` 资产码、`PSK1.` 工程码、带 `#p=` 的链接、库文件 `.json`）。stdout 为 JSON，stderr 为一行中文摘要。

## 部署（Cloudflare Pages）

项目 `pose-studio`，生产分支 `main` → https://pose.uuugk.win （备用 pose-studio.pages.dev）。**分支约定**：

| Pages 分支 | 地址 | 用途 |
|---|---|---|
| `main`（生产） | pose.uuugk.win | 正式部署，须开哥放行 |
| `joint`（预览） | joint.pose-studio.pages.dev | 关节与人体模型预览 |
| `v4`（预览） | v4.pose-studio.pages.dev | 工具界面历史预览 |
| `bboy`（预览） | bboy.pose-studio.pages.dev | Breaking 底版历史预览 |
| `v3r7` 等（预览） | v3r7.pose-studio.pages.dev | 各定版固定预览 |

Git 的 `main` 是 r3 建模源码主线。Cloudflare Pages 使用 Direct Upload，线上版本由最近一次上传决定。部署号见 [版本总索引](docs/VERSIONS.md)。

推荐用 `tools/deploy/deploy.sh`（全流程校验，见 `docs/DEPLOY.md`）。另有两种基础方式（都只上传 `site/` 目录）：

```bash
# A. wrangler（官方 CLI）
export CLOUDFLARE_API_TOKEN=<你的-Cloudflare-API-令牌>
export CLOUDFLARE_ACCOUNT_ID=<你的-Cloudflare-账号-ID>
npx wrangler pages deploy site --project-name pose-studio --branch v4

# B. 本仓库脚本（Direct Upload API，只依赖 requests、blake3）
pip install requests blake3
export CLOUDFLARE_API_TOKEN=<你的-Cloudflare-API-令牌>
export CF_ACCOUNT_ID=<你的-Cloudflare-账号-ID>
python3 tools/pages_upload.py site pose-studio v4
python3 tools/pages_upload.py site pose-studio main --i-mean-production   # 生产，须同意；不带这个参数会拒绝
```

令牌需要「Account → Cloudflare Pages → Edit」权限。**本仓库是公开仓库**：令牌、账号 ID 只放在本机环境变量或 CI Secrets 里，绝不提交（`.env`、`tests/env.sh` 已 gitignore）。部署后建议回读线上文件 md5 与本地对比。

**回滚生产到 v3r7**：`git checkout v3r7-production -- site && python3 tools/pages_upload.py site pose-studio main --i-mean-production`（之后 `git checkout main -- site` 恢复工作区）。也可在 Cloudflare 后台对旧部署点 Rollback。

## 版本历史摘要

完整索引 `docs/VERSIONS.md`，逐轮台账 `docs/CHANGELOG.md`。文档里出现的 `<原开发沙箱>/versions/…` 是原开发环境里的冻结目录，不在本仓库；本仓库只保留两个 tag 对应的版本。

| 版本 | 日期 | 要点 |
|---|---|---|
| r17 | 2026-11-15 | r17-real2 模型 + 托马斯全旋手臂优化（`?model=r17` 仍可看） |
| v3r5 / v3r6b | 2026-11-15 | v3r3 模型、双腿伸直、日漫 toon、刺猬头；默认入口切新形象 |
| v3r7 | 2026-11-16 | 日漫特效 fx.js（荧光火焰拖尾/星点/撑地圈/硬边投影）+ 粗色线描边两阶平涂 |
| v3r8-bboy | 2026-12-02 | Breaking 定格 6 个静态底版 + 换底版栏 |
| v4-tool | 2026-12-03 | 完善工具：姿势库、标注、参考照片、IK、支撑点、贴地、重心、导出 |
| v4r2 | 2026-12-03 | 固定哪一侧（转上身/转下身） |
| v4r3-ui | 2026-12-03 | 界面整体重设计 |
| v4r4-mobile | 2026-12-03 | 手机/触屏模式 |
| v4r5-fix | 2026-12-03 | X/Y/Z 滑块过 90° 被拦、另两轴跳 180° 修复 |
| v4r6-jointfab | 2026-12-03 | 手机关节快捷选择悬浮按钮 + 抽屉滑条紧凑化 |
| r3m | 2026-12-07 | 关节根治 r3 + 生理限位 + 颈/躯干/踝/前臂扭转分摊 + 屏幕空间描边（回滚点 `089ce487`） |
| **r4** | 2026-12-10 | 手机端三分类抽屉与拖拽分隔条 + 基础姿态底版 + 防反折限位 + 胸背 IK + 初始 4 画风棚拍 — **当前生产（`ae74e1ae`）** |
| r4.1-photo-spine | 2026-12-11 | 3D 物理实景棚拍 + 四大画风精修 + 启动显存 OOM 修复 + 下胸椎前凸中立化（`04a7d15`） |
| **r4.2-art9-livescene** | 2026-12-11 | 9 大美学画风（3×3 画廊，含日系手绘/重做钢笔与透明水彩/双版油画、无描边绘画解放）+ 编辑区 4 套舞者周边实时 3D 实景 + D3D11 着色器分治防卡死 — 当时的源码主线 |
| Next 03 肩胛滑动 | 2026-12-12 | 本地建模检查点 `2208089`，可独立调节肩胛并保存到姿势和关键帧。默认入口仍为 r3，未部署。 |

## 坐标与分享码约定（摘要）

模型面朝 +Z，+X 为模型左侧，Y 向上，单位米；静止姿势为 T 字站姿，所有骨骼局部旋转为单位四元数，所以分享码里的四元数就是「相对静止姿势的局部旋转」，欧拉顺序 XYZ。右侧骨骼与左侧镜像（同一动作右侧 Y、Z 分量符号相反）。`PS1.` = `PS1.` + `LZString.compressToEncodedURIComponent(JSON)`，基础字段见 `docs/v4/RELEASE.md` 第四节。Next 03 在肩胛滑动量非零时另存可选字段 `scapula03`（−1 至 1，旧码缺省为 0）。旋转已经保存在关节数据中，读入时无需再次旋转。
