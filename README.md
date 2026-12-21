# Pose Studio V4 · 姿势摆放

**上海私有工作室**　仅限站主。授权电脑双击「Pose Studio 上海工作室」或 [Open-Pose-Studio-CN.cmd](Open-Pose-Studio-CN.cmd)，登录后点「云保存」。本轮试用截止北京时间 **2026-12-15 22:30**，到期停服并保留作品，不自动续期。没有公共网址，海外暂停。详见[连接、使用和停用说明](docs/STUDIO-DEPLOY.md)。

**本机邀请版**　可在独立试验库中体验中英文、静态帧编辑和发布。受邀账号可编辑和查看三维作品，游客只能看已发布的图片。参见[本机试用和旧作品导入](docs/STUDIO-LOCAL.md)及[推进计划、费用边界和验收记录](docs/STUDIO-ONLINE.md)。上海试用期间关闭邀请和游客访问。

**当前主线**　从接入 Humanoit 前的 R72 继续开发 Next 03。[直接调头部大小](http://127.0.0.1:8989/?studio=next&body=next3&part=body)（本机服务启动后）。Humanoit 保存在本地分支 `codex/backup/humanoit-r81`，版本关系见[版本索引](docs/VERSIONS.md)。

**离线 V4 工作台**　日常创作继续使用本地 `main` 的静态网页。人体用 Next 03，Agent 接口用 `pose-agent@4`，three.js r170 随站点提供，无需构建。原浏览器里的姿势和草稿不会自动上传。

| 要做的事 | 从这里开始 |
|---|---|
| 摆姿、换装、制作动画、导出 | [工作台操作、性能与复测](docs/WORKBENCH.md) · [本地启动](#本地运行) |
| 交给 Agent 制作素材 | [V4 技能](skills/pose-studio/SKILL.md) · [CLI 示例](#ai-agent-调用) |
| 使用云端素材库、安装 CLI 与回存作品 | [Windows 个人预览版与操作说明](docs/HUB-PREVIEW.md) · [完整计划和验收记录](docs/HUB-PLAN.md) · [早期试用记录](docs/HUB-PILOT.md) |
| 调整人体与美术 | [Next 03](docs/NEXT-03.md) · [画风与场景](docs/ART-AND-SCENES.md) · [表情](docs/FACE-EXPRESSIONS.md) |
| 核对阶段与部署 | [版本总索引](docs/VERSIONS.md) · [唯一迭代台账](docs/CHANGELOG.md) · [部署与回滚](docs/DEPLOY.md) |

**本机自用**　已配置开发版的 Windows 用户可在任意项目中调用 `$pose-studio`，用 `pose doctor` 自检。新会话使用本地工作区的代码，未提交的修改也会生效。需要把作品存回 Hub 时，打开[作者工作台](http://127.0.0.1:8991/?studio=next)。启动和切换方式见[工作台说明](docs/WORKBENCH.md#本机开发版与独立分发)。

**版本与分发**　V4 网站尚未发布到 Pages。工作台基线标签为 `pose-studio-v4.7.0`，Hub 个人预览 02 的源码标签为 `pose-studio-v4.7.0-hub-preview-02`。两者和本机开发版均显示 `4.7.0`。分发时按选定的源码版本打包，已发包保持原样。见[版本总索引](docs/VERSIONS.md)、[场地、标准抓握与运镜](skills/pose-studio/references/world.md)和[动画制作示例](examples/README.md)。

## 日常工作台

首页 `/` 和 `/?studio=next` 进入新版。默认使用 Next 03 连续人体、律动训练套装、刺猬头和灌篮手绘。左边选造型、画风、场景、摆姿、标注和作品库，底部切动作。手机端用底部抽屉，横屏时在右侧。

新版的 16 种画风都能搭配街舞决战台、嘻哈涂鸦墙、霓虹涂鸦台、阳光练舞室（默认）、日落天台、街头球场或聚光舞台。拍照另可选「纯透明」。例如 `/?studio=next&art=pop-noir&scene=battle-stage` 用先锋海报预览街舞决战台。详见[画风与场景](docs/ART-AND-SCENES.md)。

新版的作品库、草稿、设置和备份独立存放。点左下角「旧版」或访问 `/?studio=classic` 可以继续使用原来的工作台。已有的 `?body=…`、`?anim=…` 和旧分享链接仍进入原来的页面。需要在新版指定动作时用 `/?studio=next&anim=flare-arm8legs`。

大屏或高像素密度设备可以用 `/?studio=next&quality=eco` 降低预览占用。高清出图保持原尺寸。使用方法、测量条件和已知限制见[新版工作台与性能测试](docs/WORKBENCH.md)。

## 人体建模主线

**Next 03 连续素体** 在新版穿搭页点「素体检查」，或用旧版检查链接 `?body=next3&inspect=1&clean=1&anim=bboy-stand`。除髋臀和腿部形变外，支持独立的肩胛滑动。选左肩胛、右肩胛、胸廓或胸椎下段，在桌面「关节」或手机「微调」中向左夹背下沉、向右展肩推高。做直臂肩胛俯卧撑时单用这条滑杆，原有弓背、挺胸仍可单独调整。支点限制与复测见 [Next 03 人体说明](docs/NEXT-03.md)。

## 旧版兼容与历史资料

日常制作使用 V4。为复查旧姿势保留 `/?studio=classic`，其默认人体是关节 r3（`body=v6j`）。`?body=v5` 供 V5 兼容核对。修改共享骨架或姿势格式时，复查旧分享码和导出。旧版仍可选炭笔素描、画风底图和祖安底城。

- [Next 01](docs/NEXT-BODY.md) 和 [Next 02](docs/NEXT-02.md) 是早期人体方案。[关节 r3 手册](docs/RUNBOOK.md) 与[大文件存档](docs/ARTIFACTS.md) 只记录当时的流程和资产。
- [2026-12-07 交接快照](docs/handoff/hark-sk/README.md)、[早期工具版说明](docs/v4/RELEASE.md) 和 [v4r3 界面设计](docs/v4/UI-REDESIGN.md) 供回查。旧快照中的部署指示、默认模型和待办按当时版本理解。

## 目录

```
online/          区域服务、账号、私有工程、管理记录、流量保护和网页入口
deploy/studio/   私有版打包、验包、受限服务和电脑连接工具
site/            离线应用和在线编辑器共用资源。静态托管只用于原静态站
  studio.js（V4 工作台） studio-state.js（新版状态与兼容入口） studio*.css（工作台布局）
  index.html  app.js（主逻辑） lib.js（姿势库/草稿/本机目录同步） store.js（IndexedDB/本地目录存储） ui.js（界面组件） mobile.js（触屏模式）
  body-shape.js（Next 03 参数化体型与 Pin-Height） cloth-contact.js（可更新三角形 BVH 碰撞代理） garment-fit.js（22 mm 格网迁移与 40 mm 保褶防穿模） layer-ao.js（体素层间接触阴影 AO） vrm-character.js、vrm-store.js（VRoid VRM 1.0 导入与骨骼映射）
  art-catalog.js（画风目录） art-primitives.js（共享风格化 GLSL 原语） art-media.js、art-summer.js、art-court.js、toon*.js（按固定 ART_STYLE 编号编译画风） face-expr.js（12×12×5 豆豆眼漫画表情 3D 构造与目录） ssoutline.js（HalfFloat/MSAA、屏幕空间描边/无外框内部墨线/G-Buffer 衣缝/景深与笔触后期） photo-scenes.js、photo-stages.js、stage-graffiti.js（3D 实时场景、街舞与嘻哈涂鸦展台、4K 棚拍与接触硬化投影） fx.js（特效） style.css  seed-assets.json（种子姿势）
  anim/          底版动画 JSON（基础姿态、托马斯全旋各版本、Breaking 定格）
  model/         人体模型 GLB（新版默认 wardrobe/body-next3，旧版默认 coach-v6j，coach-v3r3-wristfix 为 V5），独立换装在 wardrobe/，发型在 hair-v5.glb
  jointfix.js jointcorr-elbow.js wristfix-r3.js wristfix-r2.js toon-r6.js   r3 关节/手腕/肘窝软组织修形、V5 腕修复、卡通与绘画着色
  vendor/        three.js r170 + addons、@pixiv/three-vrm、lz-string
  _headers robots.txt   noindex
docs/            WORKBENCH.md（V4 工作台）、NEXT-03.md（人体/体型/防穿模）、ART-AND-SCENES.md（美术）、FACE-EXPRESSIONS.md（表情）
                 CHANGELOG.md（唯一台账）、VERSIONS.md（版本索引与部署号）、DEPLOY.md（部署、校验、回滚）
deploy/md5/      每次 joint 预览部署的逐文件 md5 清单
tests/           Playwright 无头回归脚本 + fixtures/
tools/           studio-server.mjs（支持跨浏览器本机姿势库目录同步的本地服务）、pose-cli.mjs（AI Agent 暖机 CLI/守护进程）、decode.mjs（分享码/资产码/库文件解码）、rest-v3.json（解码用静止骨盆位置）、pages_upload.py（旧部署脚本）
  deploy/        部署工具（环境变量读账号/令牌/项目/分支；deploy.sh 上传→latest_stage→回读→noindex 检查）
  joint/         关节优化 r3 构建/扫描/验证脚本，按部位分目录（见 tools/joint/README.md）
skills/          AI Agent 技能包（pose-studio/SKILL.md + 关节轴向字典 + 美学/服装目录 + 预置配方）
package.json     playwright、lz-string 开发依赖与脚本
```

## 本地运行

在项目根目录运行 `npm start`（启动内置 `tools/studio-server.mjs`，监听 `127.0.0.1:8000` 并默认将姿势库读写同步至项目根目录 `pose-library/`，跨浏览器共享且可手动切换目录），打开 [V4 工作台](http://127.0.0.1:8000/)。纯静态模式亦可运行以下命令打开 [8989 工作台](http://127.0.0.1:8989/?studio=next)：

```powershell
npm start
# 或纯静态服务（作品仅存当前浏览器 IndexedDB）：
python -m http.server 8989 --bind 127.0.0.1 --directory site
```

纯静态模式下不同浏览器配置、主机名与端口各自独立；迁移前可先导出库文件或改用 `npm start` 的本地目录模式。直接用 `file://` 打开无法加载模块和模型。若使用 [8000 端口](http://127.0.0.1:8000/?studio=next)，同步设置下文的 CLI 地址。

## AI Agent 调用

在项目根目录让接手的 Agent 读取 [Pose Studio V4 技能](skills/pose-studio/SKILL.md)，再运行 [命令行工具](tools/pose-cli.mjs)。CLI 直接使用新版工作台的 Next 03 人体、独立服装、发型和画风，每个任务使用单独的 `--session`。项目中的 [动作配方](skills/pose-studio/references/recipes.json)、[关节指南](skills/pose-studio/references/joint-axes.md)、[素材目录](skills/pose-studio/references/catalog.md) 和 [关键帧示例](skills/pose-studio/references/webster-flip.json) 可直接复用。

```powershell
node tools/pose-cli.mjs recipes
node tools/pose-cli.mjs schema --section body --no-daemon
node tools/pose-cli.mjs apply --recipe stage-airchair --body-preset petite --head-size -8 --ground --no-daemon --out out/demo/air.png --spec-out out/demo/pose.json --code-out out/demo/pose.txt
```

已有工作台下载的姿势、静态工程或 V5 姿势 JSON，可以直接用 `apply "文件.json"`。若只想缩小头部，使用 `--head-size -8`，省略体型预设。保留原机位加 `--keep-cam`。只有动作的文件不含机位和造型。多步调整在同一会话顺序运行，结束后关闭该会话。

```powershell
$job = 'pose-' + [guid]::NewGuid().ToString('N')
try {
  node tools/pose-cli.mjs apply out/demo/pose.json --session $job
  if ($LASTEXITCODE) { throw '载入失败' }
  node tools/pose-cli.mjs patch --head-size -15 --ground --session $job --inspect out/demo/check.png --spec-out out/demo/small.json
  if ($LASTEXITCODE) { throw '调整失败' }
  node tools/pose-cli.mjs render --photo --theme transparent --quality 2k --ratio 1:1 --session $job --out out/demo/alpha.png
} finally {
  node tools/pose-cli.mjs stop --session $job
}
```

CLI 自动启动独立浏览器，渲染不占用用户的工作台页面。返回的 `webUrl` 默认指向 [本机工作台](http://127.0.0.1:8989/?studio=next)，需要对应的网页服务。使用其他端口时，传 `--web-url http://127.0.0.1:8000/` 或设置 `POSE_STUDIO_URL`。可用 `apply --code-file out/demo/pose.txt` 在新会话恢复造型、动作及镜头。动画交接保留序列 JSON，编码 MP4 和 GIF 另需 FFmpeg。运行 `npm run test:pose-cli` 可回归验证 CLI 和动画。

## 测试

在线版使用 Node 24，测试与启动命令见[本机试用](docs/STUDIO-LOCAL.md)。以下为原离线版测试，需要 Node 18+、Playwright（锁 1.48.2）与它的 Chromium：

```bash
npm install
npx playwright install chromium      # Linux 缺系统库时：npx playwright install --with-deps chromium
node tests/workbench.mjs                  # V4 桌面和手机视口、作品库、导出与恢复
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

项目 `pose-studio`，生产分支 `main` → https://pose.uuugk.win （备用 pose-studio.pages.dev）。**分支约定**：

| Pages 分支 | 地址 | 用途 |
|---|---|---|
| `main`（生产） | pose.uuugk.win | 正式部署，须开哥放行 |
| `joint`（预览） | joint.pose-studio.pages.dev | 关节与人体模型预览 |
| `v4`（预览） | v4.pose-studio.pages.dev | 工具界面历史预览 |
| `bboy`（预览） | bboy.pose-studio.pages.dev | Breaking 底版历史预览 |
| `v3r7` 等（预览） | v3r7.pose-studio.pages.dev | 各定版固定预览 |

Git `main` 管理源码。Pages 通过 Direct Upload 独立发布。本地保存、Git 推送和 Pages 部署分别记录。部署前按[部署说明](docs/DEPLOY.md)核对目标与授权，只上传 `site/`。凭据只通过本地环境或 CI Secrets 提供。

历史版本、生产与回滚点统一查[版本总索引](docs/VERSIONS.md)，各轮实现与实测见[迭代台账](docs/CHANGELOG.md)。

## 坐标与分享码约定（摘要）

模型面朝 +Z，+X 为模型左侧，Y 向上，单位米；静止姿势为 T 字站姿，所有骨骼局部旋转为单位四元数，所以分享码里的四元数就是「相对静止姿势的局部旋转」，欧拉顺序 XYZ。右侧骨骼与左侧镜像（同一动作右侧 Y、Z 分量符号相反）。`PS1.` = `PS1.` + `LZString.compressToEncodedURIComponent(JSON)`，基础字段见 `docs/v4/RELEASE.md` 第四节。Next 03 在肩胛滑动量非零时另存可选字段 `scapula03`（−1 至 1，旧码缺省为 0），在参数化体型非默认时另存可选字段 `bodyShape`（旧码缺省为标准默认）。旋转已经保存在关节数据中，读入时无需再次旋转。
