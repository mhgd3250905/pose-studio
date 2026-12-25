# Pose Studio V4 · 姿势摆放

**后续人体研发重点为 [Next 04 融接素体](docs/FELT04.md)。** 独立内置角色「Next 04 毛毡」已完整接入 Pose Studio V4 工作台（在「造型 → 人物角色」切换或打开 `/?studio=next&char=felt04`）：39 块轻量闭合部件（~262k 面，含平滑零接痕膝部、雕刻解剖脚型与 30 块重叠指节），支持 4 种 0 ms 零接缝融接材质（米白手工针毡羊毛 + 124 万根 3D 卷曲飞毛 / 麂皮植绒 / 素烧陶泥 / 柔雾软蜡）、纯色贴身四件自由混搭与任意调色、李小龙功夫连体涂装与 3D 复古跑鞋、完整 03 豆豆眼漫画表情系统（12×12×5）及 15 关节聚焦手指编辑，完整复用动作库、动捕管线、运镜、8 个 3D 实景与 CLI `--char felt04`；R89 独立调试页仍保留在[全身站姿](http://127.0.0.1:8994/felt04/standing.html?joints=split)和[深蹲侧面](http://127.0.0.1:8994/felt04/standing.html?joints=split&pose=squat)（`node tools/studio-server.mjs site 8994`）。

**日常使用本地 V4 工作台，默认人体仍为 Next 03 自定义建模。** 在项目根目录运行 `npm start`，打开终端显示的地址（默认 [8000 工作台](http://127.0.0.1:8000/?studio=next)）。已在 [8989 静态工作台](http://127.0.0.1:8989/?studio=next) 保存过作品的用户，先用原浏览器和原地址打开。两种启动方式见[本地运行](#本地运行)。

**接手开发**　沿用 `main`。从 R72 分线后，R83 增加头部独立调节，R84 对齐命令行与技能，R85 整理版本主线，R86 打磨头颈过渡并新增功夫连体服与三款经典球鞋，R87 新增手工毛毡与潮玩搪胶两款实体材质画风、修复 BVH 量化蒙皮错位并平滑全套 10 件 Next 03 服装静态雕褶，R88 新增手作毛毡小舞台（第 8 个实景）、通用 RGB 动捕导入重定向与运镜还原管线（CLI `mocap` 与 V4 工作台「动捕」面板/直出拍摄）、CLI 穿搭快捷参数与实体材质配方，并修复功夫连体服大劈叉裆部反折问题，R89 保存 Next 04 毛毡素体与可编辑关节基线，R90 将 Next 04 作为独立内置人体接入 V4 工作台、动捕管线、CLI `--char felt04` 与外部 Skill，R91 升级 Next 04 为 39 块闭合部件（30 块重叠指节）与 4 种零接缝融接材质并修复着地接触阴影，R92 补齐 Next 04 15 关节聚焦手指编辑、米白真实针毡羊毛与 3 层 124 万根卷曲飞毛、光滑三材质膝部零接痕修形、雕刻解剖脚型、纯色贴身四件自由混搭与任意调色、李小龙连体涂装与 3D 跑鞋、完整 03 豆豆眼漫画表情移植，并统一对齐 CLI、Skill 与核心文档。Humanoit 角色编辑器和肖像实验分别保存在独立分支。查提交、标签、归档位置和发布范围请看[版本总索引](docs/VERSIONS.md)，查各轮改动和测试请看[迭代台账](docs/CHANGELOG.md)。

| 要做的事 | 从这里开始 |
|---|---|
| 摆姿、换装、制作动画、导出 | [工作台操作、性能与复测](docs/WORKBENCH.md) · [本地启动](#本地运行) |
| 交给 Agent 制作素材 | [V4 技能](skills/pose-studio/SKILL.md) · [CLI 示例](#ai-agent-调用) |
| 查看 Hub 试用与分发 | [Windows 个人预览 02](docs/HUB-PREVIEW.md) · [开发与验收记录](docs/HUB-PLAN.md) · [早期试用](docs/HUB-PILOT.md) |
| 调整人体与美术 | [Next 03](docs/NEXT-03.md) · [画风与场景](docs/ART-AND-SCENES.md) · [表情](docs/FACE-EXPRESSIONS.md) |
| 使用 CLI 搭景与拍摄 | [场地、抓握与运镜](skills/pose-studio/references/world.md) · [动画制作示例](examples/README.md) |
| 查独立服务与历史部署 | [静态站部署与回滚](docs/DEPLOY.md) · [在线试验库](docs/STUDIO-LOCAL.md) · [在线计划](docs/STUDIO-ONLINE.md) · [上海限时试用记录](docs/STUDIO-DEPLOY.md) |

离线工作台的 three.js r170 随站点提供，无需构建或登录。原浏览器的姿势和草稿不会自动上传。上海试用的原定期限已过，日常使用无需启动上海连接或初始化在线账号。

## 日常工作台

首页 `/` 和 `/?studio=next` 进入新版。默认使用 Next 03 连续人体、律动训练套装、刺猬头和灌篮手绘。左边选造型、画风、场景、摆姿、标注和作品库，底部切动作。手机端用底部抽屉，横屏时在右侧。

新版的 18 种画风都能搭配手作毛毡小舞台、街舞决战台、嘻哈涂鸦墙、霓虹涂鸦台、阳光练舞室（默认）、日落天台、街头球场或聚光舞台（共 8 个实时实景）。拍照另可选「纯透明」。例如 `/?studio=next&art=wool-felt&scene=felt-stage` 用手工毛毡预览毛毡小舞台，`/?studio=next&art=pop-noir&scene=battle-stage` 用先锋海报预览街舞决战台。详见[画风与场景](docs/ART-AND-SCENES.md)。

V4 的浏览器作品库、草稿、设置和备份与经典版分开存放。点左下角「旧版」或访问 `/?studio=classic` 可以继续使用原来的工作台。已有的 `?body=…`、`?anim=…` 和旧分享链接仍进入原来的页面。需要在新版指定动作时用 `/?studio=next&anim=flare-arm8legs`。

大屏或高像素密度设备可以用 `/?studio=next&quality=eco` 降低预览占用。高清出图保持原尺寸。使用方法、测量条件和已知限制见[新版工作台与性能测试](docs/WORKBENCH.md)。

## Next 03 日常建模

在「造型 → 体型」调整头部大小、身高和围度。只想缩小头部可选「稍小 −8%」或「小头 −15%」。使用 8989 时可[直接打开体型面板](http://127.0.0.1:8989/?studio=next&body=next3&part=body)。在「穿搭 → 素体检查」观察关节，选肩胛、胸廓或胸椎下段可调肩胛滑动。锁高、接地与复测见 [Next 03 人体说明](docs/NEXT-03.md)。

本地导入的 VRoid VRM 1.0 可通过骨骼映射摆姿。要使用自研体型、换装和画风，请切回 Next 03。CLI 的 `import-glb` 用于场景道具。Humanoit 角色 GLB 的导入流程仅见归档分支。

## 旧版兼容与历史资料

日常制作使用 V4。为复查旧姿势保留 `/?studio=classic`，其默认人体是关节 r3（`body=v6j`）。`?body=v5` 供 V5 兼容核对。修改共享骨架或姿势格式时，复查旧分享码和导出。旧版仍可选炭笔素描、画风底图和祖安底城。

- [Next 01](docs/NEXT-BODY.md) 和 [Next 02](docs/NEXT-02.md) 是早期人体方案。[关节 r3 手册](docs/RUNBOOK.md) 与[大文件存档](docs/ARTIFACTS.md) 只记录当时的流程和资产。
- [2026-12-07 交接快照](docs/handoff/hark-sk/README.md)、[早期工具版说明](docs/v4/RELEASE.md) 和 [v4r3 界面设计](docs/v4/UI-REDESIGN.md) 供回查。旧快照中的部署指示、默认模型和待办按当时版本理解。

## 目录

```
online/          区域服务、账号、私有工程、管理记录、流量保护和网页入口
deploy/studio/   私有版打包、验包、受限服务和电脑连接工具
site/            离线应用和在线编辑器共用资源。静态托管只用于原静态站
  studio.js（V4 工作台） studio-state.js（新版状态与兼容入口） studio*.css（工作台布局） mocap-panel.js（本地动捕工程导入、优化、运镜切换与直出成片）
  index.html  app.js（主逻辑） lib.js（姿势库/草稿/本机目录同步） store.js（IndexedDB/本地目录存储） ui.js（界面组件） mobile.js（触屏模式）
  body-shape.js（Next 03 参数化体型与 Pin-Height） cloth-contact.js（可更新三角形 BVH 碰撞代理） garment-fit.js（22 mm 格网迁移与 40 mm 保褶防穿模） layer-ao.js（体素层间接触阴影 AO） vrm-character.js、vrm-store.js（VRoid VRM 1.0 导入与骨骼映射）
  felt04-character.js、felt04-hands.js、felt04-materials.js、felt04-accessories.js（Next 04 独立融接素体：39 闭合部件、平滑膝部/雕刻脚型、4 零接缝材质、纯色贴身四件与李小龙涂装、3D 跑鞋与 03 漫画表情曲面投影） felt04/（Next 04 几何场、骨架与 R89 独立调试页）
  art-catalog.js（画风目录） art-primitives.js（共享风格化 GLSL 原语） art-media.js、art-summer.js、art-court.js、toon*.js（按固定 ART_STYLE 编号编译画风） face-expr.js（12×12×5 豆豆眼漫画表情 3D 构造与目录） ssoutline.js（HalfFloat/MSAA、屏幕空间描边/无外框内部墨线/G-Buffer 衣缝/景深与笔触后期） photo-scenes.js、photo-stages.js、stage-graffiti.js、stage-felt.js（8 套 3D 实时场景、街舞/嘻哈涂鸦/毛毡展台、4K 棚拍与接触硬化投影） fx.js（特效） style.css  seed-assets.json（种子姿势）
  anim/          底版动画 JSON（基础姿态、托马斯全旋各版本、Breaking 定格）
  model/         人体模型 GLB（新版默认 wardrobe/body-next3，旧版默认 coach-v6j，coach-v3r3-wristfix 为 V5），独立换装在 wardrobe/，发型在 hair-v5.glb
  jointfix.js jointcorr-elbow.js wristfix-r3.js wristfix-r2.js toon-r6.js   r3 关节/手腕/肘窝软组织修形、V5 腕修复、卡通与绘画着色
  vendor/        three.js r170 + addons、@pixiv/three-vrm、lz-string
  _headers robots.txt   noindex
docs/            WORKBENCH.md（V4 工作台）、NEXT-03.md（Next 03 人体/体型/防穿模）、FELT04.md（Next 04 融接素体完整说明）、ART-AND-SCENES.md（美术）、FACE-EXPRESSIONS.md（表情）
                 CHANGELOG.md（唯一台账）、VERSIONS.md（版本索引与部署号）、DEPLOY.md（部署、校验、回滚）
deploy/md5/      每次 joint 预览部署的逐文件 md5 清单
tests/           Playwright 无头回归脚本 + fixtures/
tools/           studio-server.mjs（支持跨浏览器本机姿势库目录同步与本地动捕接口的服务）、pose-cli.mjs（AI Agent 暖机 CLI/守护进程，含 mocap 子命令）、mocap/（MotionLab / SAM MHR127 通用动捕重定向、Next 03 精修、渲染与工作台接口）、decode.mjs（分享码/资产码/库文件解码）、rest-v3.json（解码用静止骨盆位置）、pages_upload.py（旧部署脚本）
  deploy/        部署工具（环境变量读账号/令牌/项目/分支；deploy.sh 上传→latest_stage→回读→noindex 检查）
  joint/         关节优化 r3 构建/扫描/验证脚本，按部位分目录（见 tools/joint/README.md）
skills/          AI Agent 技能包（pose-studio/SKILL.md + 关节轴向字典 + 美学/服装目录 + 预置配方）
package.json     playwright、lz-string 开发依赖与脚本
```

## 本地运行

在项目根目录任选一种方式。日常使用尽量沿用保存作品时的地址。

| 需求 | 命令 | 作品保存位置 |
|---|---|---|
| 多个浏览器共用姿势库 | `npm start` | 内置服务默认使用项目下的 `pose-library/`，可切换目录。以终端输出的端口为准 |
| 沿用 [8989 工作台](http://127.0.0.1:8989/?studio=next) 或打开 CLI 默认链接 | `python -m http.server 8989 --bind 127.0.0.1 --directory site` | 默认保存在当前浏览器的 IndexedDB |

共享姿势库只涉及已保存的作品。浏览器配置、主机名或端口变化时，草稿和导入的角色不会随之迁移。换入口前请先保存并导出。直接用 `file://` 打开无法加载模块和模型。作者回存与独立分发见[工作台说明](docs/WORKBENCH.md#本机开发版与独立分发)。

## AI Agent 调用

在项目根目录让接手的 Agent 读取 [Pose Studio V4 技能](skills/pose-studio/SKILL.md)，再运行 [命令行工具](tools/pose-cli.mjs)。CLI 默认操作 Next 03 人体（独立服装、发型、表情、18 种画风），也可传入 `--char felt04`（及 `--felt-mat`/`--felt-suit`/`--felt-top`/`--felt-bottom`/`--felt-top-color`/`--felt-bottom-color`/`--felt-shoes`/`--felt-face`）切换至独立 Next 04 融接素体，两款角色共用 8 个实景、`--face` 漫画表情、动作配方、`mocap` 通用动捕管线与运镜系统，多步任务各用独立的 `--session`。项目中的 [动作配方](skills/pose-studio/references/recipes.json)、[关节指南](skills/pose-studio/references/joint-axes.md)、[素材目录](skills/pose-studio/references/catalog.md)、[动捕指南](skills/pose-studio/references/mocap.md) 和 [关键帧示例](skills/pose-studio/references/webster-flip.json) 可直接复用。

```powershell
node tools/pose-cli.mjs recipes
node tools/pose-cli.mjs schema --section look --no-daemon
node tools/pose-cli.mjs apply --recipe stage-airchair --body-preset petite --head-size -8 --ground --no-daemon --out out/demo/air.png --spec-out out/demo/pose.json --code-out out/demo/pose.txt
node tools/pose-cli.mjs apply --recipe stage-airchair --char felt04 --felt-mat wool-felt --felt-top short-sleeve --felt-top-color "#c2483c" --felt-bottom shorts --felt-bottom-color "#282e38" --face laugh --theme felt-stage --ground --no-daemon --out out/demo/felt04.png
node tools/pose-cli.mjs mocap inspect "F:/path/to/delivery"
```

已有工作台下载的姿势、静态工程或 V5 姿势 JSON，可以直接用 `apply "文件.json"`。若只想缩小头部，使用 `--head-size -8`，省略体型预设。保留原机位加 `--keep-cam`。只有动作的文件不含机位和造型。多步调整在同一会话顺序运行，结束后关闭该会话。

已配置开发版可用 `pose doctor` 自检。单次任务如上使用 `--no-daemon`。连续任务的会话管理、关闭浏览器和动画交接见[技能示例](skills/pose-studio/SKILL.md)。CLI 的独立渲染无需手动打开网页。返回的 `webUrl` 默认指向 8989，打开链接前需启动对应网页服务。改用 8000 时传 `--web-url http://127.0.0.1:8000/` 或设置 `POSE_STUDIO_URL`。用 `apply --code-file out/demo/pose.txt` 恢复造型、动作和镜头。动画需保留序列 JSON，编码 MP4 或 GIF 另需 FFmpeg。

## 测试

以下为本地工作台测试，需要 Node 18+、Playwright（锁 1.48.2）与它的 Chromium。独立在线试验库使用 Node 24，见[本机试用](docs/STUDIO-LOCAL.md)。

```bash
npm install
npx playwright install chromium      # Linux 缺系统库时：npx playwright install --with-deps chromium
node tests/workbench.mjs                  # V4 桌面和手机视口、作品库、导出与恢复
node tests/felt04-studio.mjs              # Next 04 融接素体：39 闭合部件、4 材质、纯色穿搭、03 表情、15 关节手指编辑与 CLI 全链路
node tests/felt04-segments.mjs            # Next 04 R89 独立调试几何闭合、权重与落地回归
node tests/next03-drafts.mjs              # 本地主线草稿隔离与旧草稿兼容
node tests/body-shape-and-cloth-fit.mjs   # Next 03 参数化体型、锁定身高、BVH 防穿模与 Layer AO
node tests/elbow-contact.mjs site/model/wardrobe/body-next3.glb  # Next 03 肘窝修形回归
node tests/wrist-contact.mjs              # 手腕背伸软组织挤压回归
node tests/vrm-import.mjs                 # VRoid VRM 1.0 导入与骨骼映射
node tests/local-library-dir.mjs          # 跨浏览器本机姿势库目录同步
npm run test:edit                         # 连续编辑、裤装和衣摆接触
npm run test:ink                     # 运动中的领口、肩部描边
npm run test:paint                   # 油画与水粉五官、遮挡和透明度
npm run test:pose-cli                # Agent 配方、交接和动作序列
```

本机指定 Chrome 时设置 `CHROMIUM_PATH`。浏览器测试按顺序执行。性能测试条件、实测局限和缓存复测见[工作台说明](docs/WORKBENCH.md)。

### 早期兼容测试

`npm run test:smoke` 为首页冒烟。`npm test` 运行原有的 Bash 回归集，`npm run test:quick` 跳过滑块全扫。V4 的专项用例需按上方命令单独执行。

| 脚本 | 测什么 |
|---|---|
| `smoke.mjs <site> <out>` | 首页加载、`analyze()`、姿势库卡片数、报错 |
| `full.mjs <site\|URL> <out>` | 早期工具版：姿势库、标注、导出、分享码往返 + `tools/decode.mjs`、库文件等 |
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

Git `main` 管理源码。Pages 使用 Direct Upload 单独发布，分支和回滚步骤见[部署说明](docs/DEPLOY.md)。本地提交、推送、安装包和站点部署分别核对，部署号以[版本总索引](docs/VERSIONS.md)为准。

## 坐标与分享码约定（摘要）

模型面朝 +Z，+X 为模型左侧，Y 向上，单位米；静止姿势为 T 字站姿，所有骨骼局部旋转为单位四元数，所以分享码里的四元数就是「相对静止姿势的局部旋转」，欧拉顺序 XYZ。右侧骨骼与左侧镜像（同一动作右侧 Y、Z 分量符号相反）。`PS1.` = `PS1.` + `LZString.compressToEncodedURIComponent(JSON)`，基础字段见 `docs/v4/RELEASE.md` 第四节。Next 03 在肩胛滑动量非零时另存可选字段 `scapula03`（−1 至 1，旧码缺省为 0），在参数化体型非默认时另存可选字段 `look.bodyShape`（旧码缺省为标准默认）。旋转已经保存在关节数据中，读入时无需再次旋转。
