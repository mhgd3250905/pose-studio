# Next 06 运动展示

使用本机开发版。可在项目根目录运行下列命令，跨项目调用时用 `pose` 代替 `node tools/pose-cli.mjs`。保留用户给的姿势、镜头和动作版本。需要新的输出时换目录或文件名。

## 先查本机条件

1. 用 `node tools/pose-cli.mjs schema --section look --no-daemon` 确认 `characters` 包含 `next06`。包版本相同也可能缺此功能。
2. 在项目目录用 `node tools/prepare-next06.mjs --check` 检查本机索引、两份 GLB、辅助骨和动作，不写文件。恢复方法见[模型与索引](../../../docs/NEXT-06.md#本机素材)。缺少素材时明确报告，不擅自换角色。
3. 用户只指定 06 时选运动黄人。要日漫、运动漫画或线影版，加 `--art court-ink`。原材质用 `--art original`。未指定画风时新建造型使用原材质，已有工程沿用原设置。

## 出图与动作

```powershell
node tools/pose-cli.mjs apply --recipe studio-stand --char next06 --art court-ink --out out/06/stand.png --spec-out out/06/stand.json --no-daemon
node tools/pose-cli.mjs animate --clip SixStep --variant yellow --art court-ink --strip out/06/steps.png --mp4 out/06/steps.mp4 --spec-out out/06/steps.json --no-daemon
node tools/pose-cli.mjs animate out/06/steps.json --variant black --mp4 out/06/steps-black.mp4 --spec-out out/06/steps-black.json --no-daemon
node tools/pose-cli.mjs animate --clip Flare --variant black --strip out/06/flare.png --spec-out out/06/flare.json --no-daemon
```

`--clip` 自动选用 06。六步的原序列为 75 帧、30 fps，托马斯全旋为 162 帧、120 fps。检查结果的 `calibratedClip` 分别为 `SixStep`、`Flare`，再看换撑帧和头尾接续。CLI 可用 `--fps 30` 等参数调整成片帧率，保留原始时间戳和关键帧供后续编辑。工作台当前镜头直出上限为 60 fps。

已有动作另存为新文件后试用 `node tools/pose-cli.mjs animate 动作.json --char next06 --art court-ink --strip out/06/check.png --spec-out out/06/edited.json --no-daemon`。

**微调校准动作**时保留 `next06Clip`，只改 `keyframes[i].pose.<关节>` 的 XYZ 角度（度，脚趾仅 X）。例如在六步副本里给 `keyframes[36].pose.head[0]` 加 8，其他字段不变。回放应返回 `calibratedClip: "SixStep"` 和 `editedJoints06: ["head"]`。对照原序列的手掌与鞋底。改动支撑链本身时需要重查接触。

**重新编排动作**时，改时间、手型、骨盆位移或贴地设置会使原校准失效。CLI 会提示标记不匹配。确认要整段切换到通用关节后，在副本中移除 `next06Clip`，保留 `look.character`。重新检查每个支撑点，仅把全身最低点贴地仍可能使鞋底悬空。

## 可修改的字段

```json
{
  "base": "bboy-stand",
  "look": {
    "character": "next06",
    "next06Id": "yellow",
    "next06Look": {
      "style": "court-ink", "body": "#f8bf21", "shorts": "#1b2940",
      "accent": "#ffbf1d", "shoes": "#151e2f",
      "eyes": "focus", "tilt": 0, "openness": 1
    }
  }
}
```

- 黄人的四色为 `#RRGGBB`。眼神 `eyes` 可选 `focus`、`calm`、`sharp`、`closed`、`none`。眼角倾角 `tilt` 为 −15 到 15 度，开合 `openness` 为 0.35 到 1.45。眼片以外的面部、短裤版型和鞋型固定。
- `--next06-look` 接受上面内层对象或部分字段。同一会话只改眼神时可用 `patch --next06-look '{"eyes":"calm"}'`。若终端会剥掉引号，使用 JSON 文件。改造型时不要附带 03 的发型、体型、服装、表情或 04 专属字段。
- 黑衣写 `"next06Id":"black"`，去掉整个 `next06Look`。可以改动作、机位和场景，不能传 `--art` 或 `--next06-look`。

## 动作验收

- 新动捕沿用 [03 或 04 求解](mocap.md)，例如 `mocap run 输入目录 --char next03 --sequence-only --out-dir out/solve`，再从求解结果选取序列交给 06 回放。06 不参与独立动捕求解。
- 原样校准轨道含辅助骨与手脚细节。通用姿势使用 22 个控制关节。切换体型或编辑后，正面看肩髋轮廓、侧面看掌根与鞋底，逐帧复看支撑与换撑。03、04 的指尖或关节读数不能代替 06 实际蒙皮的接触检查。需要量化条件时按[动画自检](animation-audit.md)复检，`unchecked` 仅表示未判定。
- 保留可编辑 JSON。定格校准样本时另存工作台分享码以保留采样时刻。分享码和 JSON 均不包含模型本身。
