# RGB 动捕导入与运镜还原（MoCap → Next 03 / Next 04）

用 [06 角色](next06.md) 展示新动捕时，先由 03 或 04 求解并保留序列，再用 `animate 文件.json --char next06` 复查手脚。已校准的六步和托马斯直接用 `--clip`。

`pose mocap`（项目内 `node tools/pose-cli.mjs mocap`）可将单目视频三维动捕数据（**MotionLab 世界空间+运镜包** 或 **SAM 3D Body MHR127 包**）通用重定向到 Pose Studio 骨架，自动拟合舞者骨骼体型比例、还原 30 指与原视频动态运镜/焦距变化、执行 Pose Studio 真网格/IK/ROM/QP 接地精修，并输出可继续编辑的动作序列 JSON 与可选 MP4 成片；默认使用 Next 03 渲染，也可直接传入 `--char felt04`（及任意 `--felt-*`、`--face` 参数）用独立 Next 04 融接素体渲染动捕成片。

## 1. 先检查动捕目录

```powershell
node tools/pose-cli.mjs mocap inspect "F:/path/to/delivery"
```

- 自动识别目录类型：
  - **MotionLab 包**：含 `motion.json`（可选 `camera.json`、`mhr127-camera.json`、`full52.json`、`keypoints70.json`、`contacts.json`、`input.mp4`）。
  - **SAM MHR127 包**：含 `native/mhr127.json`（可选 `native/keypoints70.json`、`reference/input.mp4`）。
  - **父目录 / 已有工程目录**：可自动发现下一层 `delivery/` 源目录或已有 `version-c-optimized.json` / `next03-sequence.json`。
- 返回结构化 JSON（帧率、帧数、是否具备相机运镜/127 骨架体型/2D 视线/30 指/原视频以及已有序列与成片列表）。

## 2. 一键重定向与精修

### MotionLab 完整包 → Next 04

先解压完整包，在重定向时就指定人物。04 读取自身骨长、肩宽、骨盆和根节点比例。旧的 03 序列只切换外观会沿用原有角度和位移，换人物时应回到源目录重新优化。单独的旧 SAM MHR127 包仍沿用 03 比例。

```powershell
node tools/pose-cli.mjs mocap run "F:/path/to/delivery" --char felt04 --versions c --out-dir out/mocap/clip-04 --sequence-only
```

核对 `work/version-c-pass1-report.json` 的 `targetRig`、`cameraMode` 和 `strippedQualityRootDelta`。固定机位可以带逐帧相机轨道，保留原片构图时这些键应静止。支撑目标来自完整包的 `quality.json` 和 `support.json`，在第二阶段与模型手脚表面共同求解。`work/version-c-pass2-report.json` 的 `anchoredFrames` 统计使用约束的帧数，实际贴地和滑动还需回放检查。

**只生成可编辑序列（推荐，约 25 秒–2 分钟，便于立即进工作台或用 `animate` 换画风出片）：**

```powershell
node tools/pose-cli.mjs mocap run "F:/path/to/delivery" --out-dir out/mocap/clip --art wool-felt --scene felt-stage --outfit flow-dragon --sequence-only
```

**生成优化版序列 + 动态/固定机位成片 + 原片并排对比 MP4：**

```powershell
node tools/pose-cli.mjs mocap run "F:/path/to/delivery" --out-dir out/mocap/clip --art court-ink --scene dancehall
```

**同时产出 A（固定世界基线）/ B（原始动态运镜）/ C（优化动态运镜）三版及四宫格对比：**

```powershell
node tools/pose-cli.mjs mocap run "F:/path/to/delivery" --out-dir out/mocap/clip --versions a,b,c
```

### 常用参数

| 参数 | 说明 |
|---|---|
| `--out-dir <目录>` | 按来源和角色分开输出，默认同级 `<名称>-next03` 或 `<名称>-felt04`。目录冲突时换空目录，保留原始数据 |
| `--versions a,b,c` | MotionLab 版本列表；有 `camera.json` 时默认仅 `c`，无运镜时默认 `a` |
| `--ray-align <0..1>` | 运动镜头按二维观测调整构图的权重，默认 `1.0`。固定机位不启用，脚底防滑由支撑求解单独处理 |
| `--camera dynamic\|fixed` | 别名 `--camera-mode`。MotionLab C 版默认 dynamic，按原片机位构图，原片固定时镜头保持静止。fixed 使用固定世界全景 |
| `--auto-grab` | 启用手抓脚防穿模 IK（抓脚定格动作按需开启） |
| `--sequence-only` | 仅跑 Pass 1 重定向 + Pass 2 真网格/ROM/QP 精修，输出序列 JSON，跳过 MP4 渲染 |
| `--qa-only` | 输出序列 JSON 与质检接触拼图，跳过完整 MP4 渲染 |
| `--hires` | 高分辨率 MP4 渲染 |
| `--char <next03\|felt04>` | 指定渲染人物模型（默认 `next03`；传 `felt04` 切换到独立 Next 04 融接素体渲染动捕成片与质检拼图，推荐搭配 `--scene felt-stage`） |
| `--felt-mat <ID>` | Next 04 专属 4 种零接缝融接材质（`wool-felt` 米白手工毛毡 / `flocked-suede` 麂皮植绒 / `sculpt-clay` 素烧陶泥 / `soft-wax` 柔雾软蜡，传此参数自动启用 `felt04`） |
| `--felt-suit <ID>` | Next 04 快捷套装（`bare` 素体 / `bruce-lee` 李小龙功夫连体 / `short-set` 短袖短裤 / `long-set` 长袖长裤） |
| `--felt-top` / `--felt-bottom` | Next 04 贴身款可用 `--felt-top none\|short-sleeve\|long-sleeve` 和 `--felt-bottom none\|shorts\|compression\|long-pants`，膝上压缩短裤用 `--char felt04 --felt-bottom compression`。腰胯纯色，装饰仅在大腿，裤口避开膝窝。其他款式见[造型目录](catalog.md) |
| `--felt-top-color` / `--felt-bottom-color` | Next 04 衣裤主色用 `#RRGGBB`，毛毡绒毛同步染色。指定压缩裤原色用 `--felt-bottom-color "#112f34"` |
| `--felt-shoes <on\|off\|ID>` / `--felt-shoe-style <ID>` / `--felt-shoe-color <ID\|#HEX>` | Next 04 经典 3D 球鞋（`shell-toe`/`aj1-low`/`puma-suede`/`retro-runner`）与配色（自动同步本体 4 种融接材质） |
| `--felt-face <none\|bead>` | Next 04 五官开关（传 `--face` 会自动开启五官） |
| `--felt-hair <none\|buzz\|spiky\|dreads\|quiff\|curls\|topknot\|twin-buns>` / `--felt-hair-color <HEX\|ID>` | Next 04 发型与发色，四种人体材质下均为毛毡质感。详见[造型目录](catalog.md) |
| `--face <preset>` | 快捷设置 12 套漫画表情（Next 03 与 Next 04 通用，如 `smile`/`laugh`/`cool`/`effort`） |
| `--hair <style>` / `--hair-color <ID>` / `--cap <ID\|#HEX>` | Next 03 12 款 3D 发型与帽子快捷设置 |
| `--art` / `--scene` / `--outfit` / `--top` / `--bottom` / `--footwear` | 直接写入序列顶层 `look`（9 个实景通用，含 `suede-dohyo` 与 `felt-stage`；18 种画风与 Next 03 穿搭作用于 `next03`） |
| `--look-json <文件>` | 传入完整 `look` JSON（含自定义配色、发型、表情等），可与上述快捷参数叠加 |

## 3. 接续编辑、换画风与工作台拍摄

- **CLI 换画风或镜头**。用 `animate` 处理已经按目标人物求解的序列。下方两条命令分别使用 03 和 04 的优化结果。
  ```powershell
  node tools/pose-cli.mjs animate out/mocap/clip/version-c-optimized.json --art vinyl-toy --theme stage --outfit flow-dragon --ratio 16:9 --mp4 out/mocap/clip/vinyl.mp4 --no-daemon
  node tools/pose-cli.mjs animate out/mocap/clip-04/version-c-optimized.json --char felt04 --felt-mat wool-felt --felt-top short-sleeve --felt-top-color "#c2483c" --felt-bottom shorts --felt-bottom-color "#282e38" --face smile --theme felt-stage --ratio 16:9 --mp4 out/mocap/clip-04/felt04.mp4 --no-daemon
  ```
- **工作台交互与一键直出成片**：运行 `npm start` 打开本地 V4 工作台，点击左侧「**动捕**」面板即可：
  - 先选人物和鞋子，再点「选择完整包目录」和「优化并预览」。高级选项中可以保留原片机位，关闭后用固定全景。仅在确有抓脚动作时启用辅助抓脚。
  - 载入 Studio 序列时按文件记录切换模型。「载入时覆盖造型」额外套用保存的服装和场景。「复制单帧」不会修改原动画。
  - 「按工程机位导出」采用序列保存的镜头。「直接导出当前镜头成片」保留当前画布视角，建议优先使用原帧率。

## 环境依赖

- Pass 1 重定向需要本机 Python 3 + NumPy（`retarget_motionlab.py` / `retarget_mhr127.py`）。
- Pass 2 精修与 Pass 3 渲染使用项目内 Node 18+、Playwright / Chrome（可设 `CHROMIUM_PATH`）及 FFmpeg（合成 MP4 时需要）。
