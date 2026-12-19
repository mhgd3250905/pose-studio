---
name: pose-studio
metadata:
  version: "4.7.0"
description: 用 3D-Pose-Studio 的 Pose Studio V4 工作台和 pose-cli 制作或接手 Next 03 人体姿势、运动动作、Breaking 定格、街头与训练换装、16 种卡通/海报/手绘画风、7 个实景舞台、透明 PNG、分解图及关键帧动画。支持搭建 3D 场景、制作道具、导入 GLB、手持物体、布光、6 种光学镜头（标准/广角/鱼眼/全景/景深/冲击）、荷式斜拍、防穿地地面仰拍机位和 360° 环拍跟拍运镜。适用于从配方、JSON、PS1 或 PSA1 继续编辑和检查多视角结果，导出 MP4、GIF、序列帧或可回到工作台的分享链接。
---

# Pose Studio V4

在含 `tools/pose-cli.mjs` 的 **3D-Pose-Studio 项目根目录**可直接运行下文示例。跨项目使用开发版时，留在用户的工作目录，先运行 `pose --version`。将本文和参考文档中的 `node tools/pose-cli.mjs` 统一替换为 `pose`，将 `skills/pose-studio/references/` 换成本技能 SKILL.md 旁的 `references/` 绝对路径。输入、输出路径仍相对用户工作目录。勿在其他项目安装 Studio 的依赖。源码更新后，新建独立会话或使用 `--no-daemon` 加载新版。

## 第一次接手

1. 先设独立会话名。PowerShell 示例见下方，其他终端也可在每条命令后加同一个 `--session wave01`。并行任务各用不同的会话名，连续修改按顺序执行。一次性任务可用 `--no-daemon`。
2. 用 `node tools/pose-cli.mjs --version` 对照本技能的版本，再查询 schema，核对 `schema.version = pose-agent@4`、`studio = next`、`body = next3`。CLI 自动启动独立渲染页，使用开着换装的 Next 03。用 `recipes` 选最接近的动作。
3. 接手已有工作时优先用原始 JSON 或 `--code-file` 恢复，避免直接覆盖前一位 Agent 的输出。用 `status` 查看当前会话，只有在确认对应项目时才直接 `patch`。

```powershell
$env:POSE_CLI_SESSION = 'wave01'
node tools/pose-cli.mjs schema --section summary
node tools/pose-cli.mjs recipes
node tools/pose-cli.mjs apply --recipe rooftop-wave --out out/wave01/preview.png --inspect out/wave01/check.png --spec-out out/wave01/pose.json --code-out out/wave01/pose.txt
```

- `apply` 每次从确定的底版、造型、限位和相机开始。空输入使用 `bboy-stand`、律动训练套装、黑色刺猬头、灌篮手绘和阳光练舞室。`apply --recipe studio-stand` 适合从标准站姿开始。
- `patch` 保留未提及的内容。若需要在另一会话接着做，运行 `node tools/pose-cli.mjs apply out/wave01/pose.json` 或 `node tools/pose-cli.mjs apply --code-file out/wave01/pose.txt`。分享码可以是 PS1、PSA1 或含码的网页链接。精确保留标注用码，改数值用 JSON。
- JSON 文件使用 UTF-8。复杂输入首选文件或标准输入 `-`。把一个 JSON 文件放在 `--recipe ID` 旁边可覆盖配方中的字段。

## 先查 Pose Hub

需要运动、Breaking、静态姿势或道具时，先看 `overview` 的集合、分类、数量和格式，再按用户描述找参考。优先读本机 `hub/catalog.json`，没有时自动验证签名频道，首次只取频道和目录。只有 `pull` 会取素材及其登记依赖。选新文件名输出，已有文件会拒绝覆盖。

```powershell
node tools/pose-cli.mjs hub overview
node tools/pose-cli.mjs hub browse animation
node tools/pose-cli.mjs hub browse --collection training --equipment dumbbell --muscle biceps --limit 5 --offset 0
node tools/pose-cli.mjs hub search "拿哑铃练二头"
node tools/pose-cli.mjs hub search "掌心相对" --editable true
node tools/pose-cli.mjs hub search "托马斯" --support 单手支撑
node tools/pose-cli.mjs hub search "45 cm 座高" --contact seat
node tools/pose-cli.mjs hub search "32 mm 握把"
node tools/pose-cli.mjs hub inspect h-db-hammer-curl
node tools/pose-cli.mjs hub related h-db-hammer-curl
node tools/pose-cli.mjs hub pull h-db-hammer-curl --format reference --out motion-ref.json
node tools/pose-cli.mjs hub pull h-db-hammer-curl --format animate --out curl.json
node tools/pose-cli.mjs animate curl.json --strip preview.png
node tools/pose-cli.mjs hub pull sanjiaocheng --format apply --out freeze.json
node tools/pose-cli.mjs hub pull ep948-studio --format world --out studio.json
$set = Get-Content -Raw -Encoding UTF8 studio.json | ConvertFrom-Json
($set.objects | Where-Object id -eq 'dark-chair').position = @(1.65,0,-1.15)
$set | ConvertTo-Json -Depth 50 | Set-Content -Encoding UTF8 side.json
node tools/pose-cli.mjs apply freeze.json --world side.json --out freeze.png
```

- 作品库按范围回存。用 `node tools/pose-cli.mjs studio` 打开本机工作台，普通保存只在当前浏览器。只有作者明确要求公开且本机有签名权限时才用 `studio --author`，在作品库逐项确认。不同端口的本地草稿独立。完整工程用 project 拉取，含 sequence 时可用 animate，单帧用 apply。固定 ID@版本和依赖后再复用。
- 《世间万物》里的 `sandwich-stack` 和 `ep948-studio` 可用 world 拉取，自动安装依赖。卫衣人物是静态展示模型。只读运动参考与可编辑时间轴分开，先取所需格式。离线素材包可解压到单独目录，再用 POSE_HUB 指向含 catalog.json 的 hub 子目录，恢复在线时取消该变量。
- 先看返回的 formats。reference 是建模源文本或运动轨迹，用于提取节奏、关节、支撑和道具约束。读取 roots、cues、sources 或 steps、phases、frames。禁止直接执行下载的脚本。手动适配 Next 03 后复核接触和限位。
- animate 是可改的时间轴，apply 是可编辑静态姿势。GLB 用 hub pull ID --format glb --out prop.glb，再用 import-glb prop.glb，取返回的 src 放入 world.objects。历史姿势可沿用原限位模式，别全局关闭限位。
- `items[].match` 给出匹配词和条件。按 `--type`、`--format`、`--collection`、`--loop true|false`、`--editable true|false`、`--contact` 组合过滤。可编辑表示有 Studio JSON，单独的模型或参考不算。尺寸用 `--width`、`--height`、`--depth`、`--seat-height 45cm`、`--grip-diameter 32mm`。无记录时不猜测实际尺寸或支撑，接触点仍需试摆。无命中时缩短关键词、换中英别名、去掉限制或看 related 中的变体。
- `search --id ID` 精确列出版本，`inspect ID` 和 `pull ID` 默认取目录中该 ID 的首版记录（新版排前）。复现时用 `ID@版本` 或 `--version 版本`，另加 `--sha256 目录指纹` 固定目录。记录返回的 `catalogSha256`、资产 `version`、文件 `sha256` 和依赖。GLB 依赖会自动校验并放入 props。仅有参考时说明需适配。
- 每次查看 `sourceMode` 和 `warning`。若为 fallback，说明本次使用上次有效目录。`network.requests` 和 `network.bytes` 记录实际请求与成功响应正文的读取字节。断网加 `--offline`，缺文件按报错中的指纹联网补取。没有可用目录仍可用 recipes。
- `POSE_HUB` 可优先指定本地素材目录或无凭据 HTTPS 根地址，`POSE_HUB_CACHE` 可指定缓存目录。手动固定用 `hub sync --sha256 目录指纹`，兼容旧版 catalog.json。签名服务运行 `hub sync` 恢复跟随频道。无需云端密钥。

## 制作姿势和素材

从[动作配方](references/recipes.json)取 `spec` 或自行创建。下面的示例可存为 `out/wave01/change.json`，在招手姿势上调整头部、穿搭和表情。

```json
{
  "poseDelta": { "head": [0, -8, 3] },
  "look": {
    "art": "cel-anime",
    "wardrobe": { "look": "flow-sprint", "colors": { "top": "cobalt" } },
    "hair": { "style": "buzz", "color": "black" },
    "face": "smile"
  },
  "ground": true
}
```

```powershell
node tools/pose-cli.mjs patch out/wave01/change.json --inspect out/wave01/check2.png --out out/wave01/final.png --hires --no-frame --spec-out out/wave01/final.json --code-out out/wave01/final.txt
node tools/pose-cli.mjs render --photo --theme transparent --ratio 1:1 --hires --out out/wave01/cutout.png
node tools/pose-cli.mjs export --format asset --name 招手 --out out/wave01/asset.txt
```

- 写关节前查看[关节方向和构图](references/joint-axes.md)。局部角度为 XYZ 度数，`pose` 赋值，`poseDelta` 增量。骨盆位移和手脚 IK 用米。直臂肩胛控制使用 `ik.scapula03`。导出的顶层 `scapula03` 配合已求解关节直接回放，重新用 IK 创作时去掉该字段。
- 手型用 `hands`，逐指调整用 `fingers`。先运行 `node tools/pose-cli.mjs schema --section fingers` 查看预设和角度范围。[手指示例](references/joint-axes.md#手型和手指)说明如何只改一根手指。用 `inspect` 查看两手全部角度。
- 选衣服、发型、表情、画风或背景看[新版目录](references/catalog.md)，精确枚举来自 `schema --section look`。Next 03 单件支持 4 款新街头服饰（`puffer-jacket` 薄款羽绒服、`oversized-long` 宽松街舞长袖、`parachute-pants` 伞兵长裤、`baggy-denim` 宽松牛仔裤）与训练单品混搭，新造型配方可参考 `battle-puffer-freeze`、`cypher-street-stance`、`neon-risograph-airchair`、`concept-paint-portrait`。造型写入 `look` 便于下一次复用。
- `look.scene` 可选 `dancehall`（默认）、`battle-stage`、`graffiti-cypher`、`neon-block`、`rooftop`、`court`、`stage`。拍照时 `--theme` 可指定这七个场景，另可用 `--theme transparent` 导出透明图。
- 镜头与构图可在 `camera` 或命令行指定 6 种光学镜头 `--lens standard|wide|fisheye|panoramic|dof|impact`、荷式斜拍 `--roll -28..28` 和防穿地地面低机位 `--floor`（或在 JSON 中写 `camera.floor: { heightCm, aim, spot }`）；启用地面机位时拍照默认保留当前仰拍构图。
- 先看 JSON 的 `rom.overCount`、`analysis.contacts`、`minY_cm`、`insideSupport`，再实际打开四视图和成片，检查穿插、裁切、支撑手脚和镜头。腾空与动态偏重心按动作意图判断。贴地只校正高度。
- `apply/patch --out` 默认拍照，画幅可选 `3:4`、`1:1`、`16:9`。拍照默认自动适配全身，保留镜头平移和缩放用 `--keep-cam`。无脚签用 `--no-frame`，海报用 `--keep-frame --title 标题`。单独 `render` 默认是视图，带背景需加 `--photo`，也可临时叠加 `--lens` 和 `--roll`。六视图拼图用 `--mode sheet`。

## 搭景、持物与运镜

先看[场地与镜头操作](references/world.md)和[天台环绕样例](references/rooftop-freeze.json)。用 `schema --section world` 查几何体、GLB 和灯光，用 `schema --section camera` 查光学镜头、地面低机位、斜拍和轨迹。场景写在顶层 `world` 或通过 `--world` 读取。使用场景、地面机位或指定绝对机位时，拍照保留当前构图。`cameraTrack` 支持 `orbit`、`wave`（竖直波浪起伏，搭配 `orbit: 360` 实现 360° 子弹时间环拍）以及关键帧 `roll` 斜拍插值。

用 `inspect` 的 `world.objects` 和 `jointPositions` 对齐接触面。静态支撑用摆位、IK 和手指。圆柱握把用[标准抓握模板](references/world.md#标准抓握模板)，直径 32 mm、长度 165 mm，根道具写 `"grip":"right"` 或 `"grip":"left"`。参考[哑铃弯举](references/grip-curl.json)。普通跟随用 `attach`。检查掌心、侧面和动画中间帧，系统不模拟碰撞或自动落座。

## 关键帧动画

以[空翻序列](references/webster-flip.json)为模板。先看分步图和每帧诊断，确认动作方向、支撑点和完整画幅后再编码。交接时保留序列 JSON，静态分享码只保存单个姿势。

```powershell
node tools/pose-cli.mjs animate skills/pose-studio/references/webster-flip.json --strip out/flip01/check.png --ratio 16:9
node tools/pose-cli.mjs animate skills/pose-studio/references/webster-flip.json --mp4 out/flip01/demo.mp4 --gif out/flip01/demo.gif --ratio 16:9
```

- 顶层指定 `base`、`look`、`rom`、`camera`、`world`、`stageOrigin`、`fps`、`duration` 和 `keyframes`。服装与场地整段共用，运镜另写 `cameraTrack`。每个关键帧从底版独立求解，写全需要的修改，可单独设 `face`、`hands`、`fingers`。手指角度在相邻关键帧之间插值。
- `t` 用秒且不重复。使用 `linear/in/out/inout` 控制进入目标帧的速度。相邻两帧都设 `ground: true` 时，中间帧重新贴地。目标帧的 `arcY` 额外增加抛物线高度。连续翻转分段，每段小于 180°。
- 检查每个关键帧的 `romOverCount` 和触地状态，并抽看插值帧。总帧数为 `max(2, round(duration × fps) + 1)` 加首尾定帧，编码时长用 `totalFrames / fps`。帧率 8 至 60。透明序列用 `--theme transparent --frames-dir out/flip01/frames`，选无历史帧的新目录。H.264 MP4 不保留透明度。

## 交接与运行环境

[完整制作示例](../../examples/README.md)收录四种画风穿门跑步和高楼摆荡跟拍。示例把 CLI 跑姿或飞行动作与额外的场景、合成及声音脚本分开保存。单独载入动作 JSON 只能复现人物部分。

- 给出实际成品路径和可编辑源文件。静态姿势另附 `webUrl`。链接默认指向本机 `http://127.0.0.1:8989/`，保留 `studio=next` 和整个 `#p=` 片段。先确认网页服务可访问。已有其他服务时用 `--web-url` 或 `POSE_STUDIO_URL`，同机无服务可运行 `python -m http.server 8989 --bind 127.0.0.1 --directory site`。跨机器交付用项目文件和码，不能把本机链接当公网链接。
- Node.js 18+ 与项目 Playwright 为必需依赖。缺依赖时在项目根目录运行 `npm install`，浏览器缺失时运行 `npx playwright install chromium` 或设置 `CHROMIUM_PATH` 指向本机 Chrome。MP4/GIF 需要 PATH 中的 FFmpeg。渲染页与用户工作台独立。
- `node tools/pose-cli.mjs help` 查看参数。`export --format spec|share|asset|kp2d` 分别导出可编辑 JSON、分享码、资产码或 2D 关键点。结束前保存，再运行 `node tools/pose-cli.mjs stop` 停止自己的会话。默认空闲 15 分钟后退出。
