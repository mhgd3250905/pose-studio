---
name: pose-studio
metadata:
  version: "4.7.0"
description: 用 3D-Pose-Studio 的 Pose Studio V4 工作台和 pose-cli 制作或接手 Next 03 人体姿势、运动动作、Breaking 定格、角色换装、卡通插画、透明 PNG、分解图及关键帧动画。支持搭建 3D 场景、制作道具、导入 GLB、手持物体、布光、自由镜头和跟拍运镜。适用于从配方、JSON、PS1 或 PSA1 继续编辑和检查多视角结果，导出 MP4、GIF、序列帧或可回到工作台的分享链接。
---

# Pose Studio V4

在含 `tools/pose-cli.mjs`、`site/` 和 `skills/pose-studio/` 的 **3D-Pose-Studio 项目根目录**执行。直接用 CLI 操作工作台，无需在画布上模拟拖拽。项目副本中的技能和 CLI 一起更新，复制本文件到其他机器时仍需完整项目。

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
- 选衣服、发型、表情、画风或背景看[新版目录](references/catalog.md)，精确枚举来自 `schema --section look`。造型写入 `look` 便于下一次复用。
- `look.scene` 可选 `dancehall`（默认）、`rooftop`、`court`、`stage`。拍照时 `--theme` 可指定这四个场景，另可用 `--theme transparent` 导出透明图。
- 先看 JSON 的 `rom.overCount`、`analysis.contacts`、`minY_cm`、`insideSupport`，再实际打开四视图和成片，检查穿插、裁切、支撑手脚和镜头。腾空与动态偏重心按动作意图判断。贴地只校正高度。
- `apply/patch --out` 默认拍照，画幅可选 `3:4`、`1:1`、`16:9`。拍照默认自动适配全身，保留镜头平移和缩放用 `--keep-cam`。无脚签用 `--no-frame`，海报用 `--keep-frame --title 标题`。单独 `render` 默认是视图，带背景需加 `--photo`。六视图拼图用 `--mode sheet`。

## 搭景、持物与运镜

先看[场地与镜头操作](references/world.md)和[天台环绕样例](references/rooftop-freeze.json)。用 `schema --section world` 查几何体、GLB 和灯光，用 `schema --section camera` 查机位和轨迹。场景写在顶层 `world` 或通过 `--world` 读取。使用场景或指定绝对机位时，拍照保留当前构图。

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
