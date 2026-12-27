---
name: pose-studio
metadata:
  version: "4.7.0"
description: 用 Pose Studio V4 和 pose CLI 制作、修改或检查 Next 03 与独立 Next 04 融接素体（--char felt04）的人体姿势、关键帧动画和 RGB 动捕重定向。支持用 --intent 逐帧核对关节角度、离地高度、转向和换撑顺序，按参考轨迹补帧并复检。可直接接手工作台 JSON、PS1、PSA1 及 MotionLab/SAM MHR127 动捕目录，支持 Next 03 体型/表情/发型/全套平滑穿搭/18 种画风，以及 Next 04 的 4 种零接缝融接材质、膝上压缩短裤与修身服装混搭、任意调色、毛毡发型、李小龙连体、4 款随本体材质同步的经典 3D 球鞋（贝壳头/AJ1低帮/PUMA Suede/功夫跑鞋）与多套配色、完整 03 豆豆眼漫画表情与 15 关节聚焦手指编辑，搭配道具、9 个 3D 实景（含国技馆麂皮台 suede-dohyo 与毛毡小舞台 felt-stage）和机位，导出图片、透明抠图、视频和可编辑工程。适用于 Breaking 定格、动捕还原、训练示意、手办/毛毡微缩风格图、极简雕塑人偶动作展示和多视角检查。Next 06 支持运动黄人的日漫线影、眼神、配色与黑衣战神固定造型，适用于运动科普、六步与托马斯全旋。新角色建模、辅助骨或动作烘焙见 One Drawing 学习手册。
---

# Pose Studio V4

在含 `tools/pose-cli.mjs` 的 **3D-Pose-Studio 项目根目录**可直接运行下文示例。跨项目使用开发版时，留在用户的工作目录，先运行 `pose --version`。将本文和参考文档中的 `node tools/pose-cli.mjs` 统一替换为 `pose`，将 `skills/pose-studio/references/` 换成本技能 SKILL.md 旁的 `references/` 绝对路径。输入、输出路径仍相对用户工作目录。勿在其他项目安装 Studio 的依赖。

## 先选输入

- 用户点名 **06、运动黄人、小黄人、黑衣战神**，或希望按 06 的方式做运动科普时，先读 [Next 06 操作与复检](references/next06.md)。黄人可用 `--char next06 --art court-ink`，黑衣用 `--char next06 --variant black`。指定这两款角色做六步或托马斯，优先使用已校准的 `animate --clip SixStep` 或 `animate --clip Flare`。依赖本机素材，缺件时报告具体缺口。
- 从零做下一位角色或排查皮肤变形时，读项目的 [One Drawing 建模手册](../../docs/ONE-DRAWING.md)。手册区分作者公开思路、06 实践和新模型验收方法。

- 标准 Flare（托马斯全旋）的动态骨骼透视、肌群高亮与透明叠片，先取 Anatomy Studio 的 `anatomy:flare-motion-r1`。[取材指南](E:/AII-3D/3D-Anatomy-Studio/library/flare-motion-r1/files/取材指南.md) 含已确认的 Next 04 轨迹和离线导出方法。整圈 162 帧，120 fps。仅加载原始 R2 动画会遗漏适配。新动作需重新配准，热度不可照搬。
- 复用已确认的展示动作时，从 Pose Studio 项目根目录查看本机的 `pose-library/动作资产地图.md` 和 `pose-library/展示动作/index.html`，取用方法见同目录的 `README.md`。动作库单独保存。已配置科普工作台时，可在其根目录运行 `python -B -X utf8 studio.py find "六步" --source showcase`。六步 V14 取材号为 `showcase:breaking-six-step-mario@v14`，用正式版 `pose animate` 回放定稿副本，保留 footwork 手型、原始指根角度和接地。
- 已有姿势时直接读取用户的文件。没有文件时用 `node tools/pose-cli.mjs recipes` 查本地配方，需要额外动作或道具再查 [Pose Hub](references/hub.md)。
- 一次出图加 `--no-daemon`，结束自动退出。多步编辑或批量出图用同一个独立会话，按顺序执行，最后只关闭自己启动的会话。用户点名已有会话时，先 `status --session 名称` 确认现场，另存后继续。
- 接手不同安装时先看 `--version`，再看 `schema` 里的 `version=pose-agent@4`、`studio=next` 和 `body=next3`。同一包版本可能有多轮更新，只查询体型能力可用 `node tools/pose-cli.mjs schema --section body --no-daemon`。改过源码后，用新会话或 `--no-daemon` 验证。

| 手上的素材 | 如何继续 |
|---|---|
| 工作台「下载静态文件」、静态工程、姿势配方或 V5 姿势 JSON | `apply 文件.json`。自动解开单项文件的 `payload`，V5 使用内嵌分享码。动作单项只含姿势与双手，原造型需完整工程或分享码。 |
| PS1、PSA1 或带码的链接 | 保存为 UTF-8 文本，`apply --code-file 文件.txt`。保留标注和原机位。 |
| 已有现场，只想改头大小、服装、手型或表情 | 同一会话用 `patch`。换会话先 `apply` 原文件再修改。 |
| 有 `keyframes` 或 `sequence` 的动画 | `animate 文件.json --strip 分步图.png --audit-out 回读.json`。保留原时间轴，按[动画自检](references/animation-audit.md)核对目标。 |
| MotionLab (`motion.json` + 可选 `camera.json`) 或 SAM MHR127 动捕目录 | 先 `mocap inspect 目录`，再 `mocap run 目录 --out-dir 新目录 --sequence-only`（或省略 `--sequence-only` 直接出对比 MP4）。详见[动捕导入与运镜还原](references/mocap.md)。 |
| 整库备份、VRM 或 Humanoit 工程 | 从原工作台导出所需单项。CLI 默认操作 Next 03，可用 `--char felt04` 切换至独立 Next 04 毛毡素体；`import-glb` 用于道具。 |

## 先出一张可编辑的图

有完整静态工程时，下面的命令保留原机位与其余体型参数，将头部大小设为 −8%，导出 1920 × 1080 成片、四视图、可编辑 JSON 和分享码。输出用新目录，保留原文件。只有姿势的 JSON 缺少造型和机位，按需求另选体型和镜头。

```powershell
node tools/pose-cli.mjs apply "我的工程.json" --head-size -8 --keep-cam --ratio 16:9 --quality 2k --no-frame --no-daemon --out out/edit/frame.png --inspect out/edit/check.png --spec-out out/edit/pose.json --code-out out/edit/pose.txt
```

没有现成文件时，可以从自带的 Air Chair 开始，给它选「娇小轻盈」并重新接地。

```powershell
node tools/pose-cli.mjs apply --recipe stage-airchair --body-preset petite --head-size -8 --ground --no-daemon --out out/air/preview.png --inspect out/air/check.png --spec-out out/air/pose.json --code-out out/air/pose.txt
```

`apply` 从已给的文件、配方或标准站姿开始。`patch` 只改指定项。下面从刚才导出的分享码恢复，再缩小头部。用独立名称避免串到其他任务，保留修改前后的文件。

```powershell
$job = 'pose-' + [guid]::NewGuid().ToString('N')
try {
  node tools/pose-cli.mjs apply --session $job --code-file out/air/pose.txt
  if ($LASTEXITCODE) { throw '恢复失败' }
  node tools/pose-cli.mjs patch --session $job --head-size -15 --ground --out out/air/small.png --inspect out/air/small-check.png --spec-out out/air/small.json --code-out out/air/small.txt
  if ($LASTEXITCODE) { throw '调整失败' }
  node tools/pose-cli.mjs render --session $job --photo --art vinyl-toy --theme transparent --ratio 1:1 --quality 2k --out out/air/cutout.png
} finally {
  node tools/pose-cli.mjs stop --session $job
}
```

命令支持 UTF-8 JSON 文件、标准输入 `-` 或 `--json`，单次用一种。对配方应用小改动时可用 `apply --recipe ID 修改.json`。下例只修改头部、发型和表情，可作为 `patch` 输入。

```json
{"look":{"bodyShape":{"headSize":-8},"hair":{"style":"cap","cap":"navy"},"face":"smile"}}
```

## 地板步支撑

先用当前工作台对应的 `node tools/pose-cli.mjs schema --section joints --no-daemon` 查 `ik.footwork`。支持时直接用 Next 04 的[指根撑地](references/joint-axes.md)，无需切换专用工作树。旧版缺少该能力时不要把定稿的自定义手指强制改成平掌。检查支撑手、肩肘、脚和循环衔接，回放定稿优先使用原序列。

## 改角色、动作和画面

- **体型**　`look.bodyShape.headSize` 为相对原头大小的百分比，范围 −25 到 +28。只调头时省略预设。若用户要在当前基础上再缩小 8%，先读取 `bodyShape.state.headSize`，目标值取 `round((100 + 当前值) × 0.92 − 100)`，超出范围时说明限制。使用 `preset` 会重选整套体型，然后覆盖单项。锁定身高会把头长变化分配到腿和躯干。参数和预设查 `schema --section body`，实测值看结果里的 `bodyShape.measurements`。[参数和素材目录](references/catalog.md)
- **关节**　`pose.head` 表示头的旋转。`pose` 用局部 XYZ 角度，`poseDelta` 是增量，位移和 IK 用米。肩胛用 `ik.scapula03`，已解算的 `scapula03` 用于回放。[关节方向、手型、手指和限位](references/joint-axes.md)
- **接地**　换体型后检查 `analysis.minY_cm`、`contacts`、`insideSupport` 和 `rom.overCount`。静态姿势需要贴地才加 `--ground`，它只沿竖直方向平移，不会调整关节或平衡重心。保持用户有意设置的腾空、限位和不对称动作。
- **独立人体 Next 04 融接素体**　`apply`、`patch`、`animate` 和 `mocap run` 用 `--char felt04`，JSON 用 `look.character: "felt04"`。局部修改已有 04 工程可只传要改的 `--felt-*` 字段。从其他角色切换时显式指定 `--char felt04`。用 `schema --section look` 查当前款式，详见[造型目录](references/catalog.md)。
  - **04 人体材质**　`--felt-mat` 可选 `wool-felt`（默认手工毛毡）、`flocked-suede`（麂皮植绒）、`sculpt-clay`（素烧陶泥）与 `soft-wax`（柔雾软蜡）。鞋随人体材质切换，发型始终为毛毡质感。
  - **04 服装**　上衣用 `--felt-top none|short-sleeve|long-sleeve|mock-neck|cropped-jacket|wrap-top`，裤子用 `--felt-bottom none|shorts|compression|long-pants|cigarette|tailored|bootcut`。用 `--felt-top-color` 和 `--felt-bottom-color` 改主色。保留 `--felt-suit bare|bruce-lee|short-set|long-set`。烟管、直筒和微喇裤会改变立体轮廓。近距离交叉时从侧后方复核穿插。
  - **04 膝上压缩短裤**　用 `--char felt04 --felt-bottom compression`，普通短裤用 `shorts`。压缩裤贴合腿型，腰头加高，腰胯前后保持纯色。裤口在膝盖上方，后侧略高。弧线、04 编号和三道斜纹只在大腿上，屈髋屈膝时没有跨关节的装饰线。默认深青黑，复用已有配色的工程时加 `--felt-bottom-color "#112f34"` 可恢复原色。
  - **04 球鞋**　`--felt-shoe-style` 选 `shell-toe`（贝壳头）、`aj1-low`（AJ1 低帮）、`puma-suede` 或 `retro-runner`（功夫跑鞋）。`--felt-shoe-color` 可传预设或 `#RRGGBB`。换鞋后检查鞋底与地面的距离。
  - **04 发型**　用 `--felt-hair none|buzz|spiky|dreads|quiff|curls|topknot|twin-buns` 选光头、圆寸、刺猬头、散开脏辫、偏分、短卷、高丸子头或双丸子头，用 `--felt-hair-color` 改色。`afro` 只用于 Next 03。倒置时立体发型也参与贴地计算。
  - **04 手指**　`inspect` 的 `fingerTips` 给出十个指尖的世界坐标（米）。局部编辑用 `patch` 只传需要调整的手指。接触检查另看指腹与地面的间隙。
  - **完整 03 豆豆眼漫画表情（`--face` / `--felt-face`）**：支持全部 12 套表情预设（`classic/smile/laugh/cool/effort/wink/surprise/blank/pout/furious/sob/cry`）及 `look.face` 对象自由组合 12 眼 × 12 嘴 × 5 眉；传 `--face <preset>` 或 `look.face` 自动开启五官（毛毡材质用玻璃珠豆豆眼，其余三材质自动切换潮玩哑光配色），传 `--felt-face none` 可一键切回极简素面。
  - **复用与隔离**：完整复用 Studio 动作库、2 前脚掌、30 重叠指节（工作台支持 15 关节聚焦点位编辑）、动捕运镜、9 个 3D 实景（推荐 `--theme suede-dohyo` 国技馆麂皮台或 `--theme felt-stage` 毛毡小舞台）与 `--theme transparent` 透明导出，同时自动隔离 Next 03 的宽松穿搭、外置长发、体型与 18 种画风。示例：
  ```powershell
  node tools/pose-cli.mjs apply --recipe studio-stand --char felt04 --felt-mat soft-wax --felt-top none --felt-bottom compression --felt-hair spiky --face smile --ground --no-daemon --out out/felt04/compression.png --spec-out out/felt04/compression.json
  node tools/pose-cli.mjs apply --recipe stage-airchair --char felt04 --felt-mat wool-felt --felt-top short-sleeve --felt-top-color "#c2483c" --felt-bottom shorts --felt-bottom-color "#282e38" --face laugh --theme felt-stage --ground --no-daemon --out out/felt04/solid.png --inspect out/felt04/check.png
  node tools/pose-cli.mjs apply --recipe stage-airchair --char felt04 --felt-mat flocked-suede --felt-suit bruce-lee --face effort --theme felt-stage --ground --no-daemon --out out/felt04/bruce.png
  node tools/pose-cli.mjs animate skills/pose-studio/references/webster-flip.json --char felt04 --felt-mat wool-felt --felt-suit long-set --felt-top-color "#2f598a" --felt-bottom-color "#1d222b" --face cool --theme felt-stage --strip out/felt04/flip.png --no-daemon
  ```
- **Next 03 造型与实体材质画风**　`schema --section look` 提供 18 种画风、9 个实景（含 `suede-dohyo` 国技馆麂皮台与 `felt-stage` 手作毛毡小舞台）、发型、帽饰颜色、表情与全套 14 件 Next 03 服装/鞋履（全部 10 件服装已平滑化去静态雕褶，配合量化安全的 BVH 防穿模，适合常规与大动作渲染）。CLI 可直接用 `--art`、`--outfit`、`--top`、`--bottom`、`--footwear` 快捷覆盖，无需手写嵌套 JSON；推荐实体材质风格与配方：`--art vinyl-toy`（亲肤柔雾磨砂潮玩搪胶，低反光、平滑大动作，配套配方 `vinyl-toy-puffer`）、`--art wool-felt`（日系微缩手工毛毡与外溢细飞毛，配套 `felt-stage` 场景配方 `wool-felt-miniature`），连体功夫服可用 `--outfit flow-dragon` 或配方 `dragon-kungfu-stance`。均完整支持 9 个 3D 实景及 `--theme transparent` 纯透明抠图导出。[目录与 JSON 示例](references/catalog.md)
- **拍照**　`apply/patch --out` 默认拍照，`render` 默认导出视图。拍照可用 `--ratio 3:4`、`--quality 2k` 或 `4k`、`--blur`、`--fx`、`--no-shadow`。保留已摆好的相机用 `--keep-cam`，去脚签用 `--no-frame`。透明图用 `--theme transparent`。查看 [实际像素与后期档位](references/catalog.md#场景与成片)。
- **持物和运镜**　查 `schema --section world` 和 `schema --section camera`。[道具、布光、握把、地面机位与跟拍](references/world.md) · [哑铃抓握](references/grip-curl.json) · [环绕运镜](references/rooftop-freeze.json)

## 做连续动作

先把意图按阶段写成带名称的条件。明确哪些点要固定、哪些部位必须离地、谁先接地、谁随后释放。用 `schema --section audit` 查看可用规则。关节夹角用 `angle`，离地距离用 `height`，沿轴升降用 `trend`，带方向的累计转角用 `turn`，换撑先后用 `contactOrder`。同时用 `pin` 检查漂移，按需加 `position`、`floor`、`rom`。手腕坐标和手掌表面高度分开检查。见[动画自检与补帧](references/animation-audit.md)和[托马斯接风车示例](references/flare-windmill-intent.json)。按当前动作重设左右、帧段和容差。

用 `animate 动作.json --intent 条件.json --audit-out 新报告.json` 回读实际输出。检查 `audit.status`、`audit.checkResults` 和 `audit.warnings`。退出码 2 时按规则定位首次偏差、最差帧与同帧其他失败项，修正动作后用相同条件复测。有参考序列可加 `--reference 目标.json`，有逐帧参考时用 `--repair-out 新序列.json` 补帧并复查。无目标只回读，不能宣称合格。通过后仍要看原速全片、慢放衔接段，检查遮挡、节奏和支撑的可信度。

以[空翻序列](references/webster-flip.json)为模板。体型与穿搭统一写在顶层 `look`，每个关键帧从底版独立求解，可改变 `face`、`hands` 和 `fingers`。镜头轨迹写在 `cameraTrack`。

```powershell
node tools/pose-cli.mjs animate skills/pose-studio/references/webster-flip.json --strip out/flip/check.png --ratio 16:9 --spec-out out/flip/sequence.json --no-daemon
```

用 `animate --spec-out` 另存本次序列，保留原关键帧和通过命令行设置的体型、镜头、帧率与首尾定帧。输出画幅、透明和后期等渲染选项需在再次出图时传入。多个输出要用不同路径，避免覆盖原文件。

时间 `t` 用秒，不能重复。缓动有 `linear/in/out/inout`。两端都设 `ground:true` 时中间帧重新贴地，目标帧 `arcY` 添加抛物线高度。翻转分段，每段小于 180°。检查分步图、每个关键帧的 `romOverCount` 和支撑点，抽看插值帧后再编码。用 `--mp4`、`--gif` 或 `--theme transparent --frames-dir 新目录`。帧率 8 到 60，总帧数为 `max(2, round(duration × fps) + 1)` 加首尾定帧。H.264 MP4 不保留透明度。

- **动捕导入**　拿到 MotionLab 世界空间+运镜包或 SAM 3D Body MHR127 目录时，直接用 `node tools/pose-cli.mjs mocap inspect <目录>` 检查并用 `mocap run <目录> --out-dir <独立目录>` 完成体型比例拟合、动态焦距/运镜还原、真网格/IK/ROM/QP 精修与可选对比成片导出；加 `--sequence-only` 仅生成可编辑序列 JSON，支持直接附加 `--char felt04`（含 `--felt-mat`/`--felt-suit`/`--felt-top`/`--felt-bottom`/`--felt-top-color`/`--felt-bottom-color`/`--felt-hair`/`--felt-hair-color`/`--felt-shoes`/`--felt-shoe-style`/`--felt-shoe-color`/`--felt-face`）、`--face`、`--art`、`--scene`、`--outfit`、`--top`、`--bottom`、`--footwear` 或 `--look-json`，详见[动捕导入与运镜还原](references/mocap.md)。
- **工作台直出与拍摄**　本地运行 `npm start` 后，可在 V4 工作台左侧「动捕」面板直接导入动捕工程、保留当前画风穿搭、切换动态/固定镜头，并使用原帧率一键直出成片或锁帧/手动运镜拍摄。

## 核验与交付

- 打开实际预览和四视图，检查手脚接触、脸部与头发、穿插和裁切。报告尚存的问题。静态成品配可编辑 JSON 和分享码。保留原有文字标注时交付分享码，姿势 JSON 只包含建模与场景参数。用 `export --format spec|asset|share|world|kp2d` 可从当前会话另存。动画交接保留序列文件。
- `webUrl` 默认指向本机 8989。确认服务能访问，保留完整的 `#p=`。已有服务用 `--web-url` 或 `POSE_STUDIO_URL`。同机无服务可运行 `node tools/pose-cli.mjs studio --port 8989`。它是前台服务，省略端口默认 8991，打开输出的链接即可。静态站的浏览器数据按主机名、端口和配置隔离。
- `studio`、`doctor`、`hub`、`mocap` 单独使用，不加渲染用的 `--session`。同一任务沿用同一启动方式。全局 `pose` 与项目直调可能使用不同的道具目录，可用 `POSE_STUDIO_PROPS_DIR` 明确指定。会话默认空闲 15 分钟退出。
- Node.js 18+ 和项目的 Playwright 用于渲染。缺少浏览器时用 `CHROMIUM_PATH` 指定本机 Chrome 或在项目内运行 `npx playwright install chromium`。MP4 和 GIF 另需 FFmpeg。`doctor --offline` 检查本机，未缓存 Hub 素材时仍可用内置配方。

[完整制作示例](../../examples/README.md)收录四种画风穿门跑步和高楼摆荡跟拍。示例把 CLI 跑姿或飞行动作与额外的场景、合成及声音脚本分开保存。单独载入动作 JSON 只能复现人物部分。
