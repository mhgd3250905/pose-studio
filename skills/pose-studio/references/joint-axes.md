# V4 工作台 · Next 03 关节与构图

从 [studio-stand 配方](recipes.json) 开始，先摆大关节，再改手腕、手型和表情。用 `node tools/pose-cli.mjs schema --section joints --no-daemon` 核对当前关节 ID。

## 坐标与镜像

人物面朝 `+Z`，`+Y` 向上，`+X` 是人物自己的左侧，在正面镜头中位于画面右边。位移用米。`pelvisOffset` 相对静止骨盆，手脚 IK 目标用世界坐标。

`pose` 写相对父骨的局部欧拉角 `[x, y, z]`，顺序为 `XYZ`，单位为度。T 姿为零角。只改一个轴可以写 `"pose": { "leftShin": { "x": 30 } }`。在现有角度上再屈膝 5° 用 `"poseDelta": { "leftShin": [5, 0, 0] }`。

左右肢体镜像时保留 X，反转 Y、Z。例如左肘 `[0, -80, 0]` 对应右肘 `[0, 80, 0]`。`"mirror": "lr"` 会交换并镜像成对关节，同时交换手型。骨盆、躯干、头颈和根位移仍需单独调整。

## 22 个关节的方向

下表每格按 **正角 / 负角** 排列，以 T 姿附近单轴转动为准。左、右均指人物自身。

| 关节 ID | X | Y | Z |
|---|---|---|---|
| `pelvis` | 前倾 / 后仰 | 左转 / 右转 | 右倾 / 左倾 |
| `spineLower`、`spineUpper`、`torso` | 前屈 / 后伸 | 左转 / 右转 | 右侧屈 / 左侧屈 |
| `neck`、`head` | 低头 / 仰头 | 左转 / 右转 | 右歪 / 左歪 |
| `leftScapula` | 轴转 | 后缩 / 前伸 | 耸肩 / 下沉 |
| `rightScapula` | 轴转 | 前伸 / 后缩 | 下沉 / 耸肩 |
| `leftUpperArm` | 内旋 / 外旋 | 后伸 / 前屈 | 上举 / 下放 |
| `rightUpperArm` | 内旋 / 外旋 | 前屈 / 后伸 | 下放 / 上举 |
| `leftForearm` | 旋前 / 旋后 | 过伸 / 屈肘 | 侧偏 |
| `rightForearm` | 旋前 / 旋后 | 屈肘 / 过伸 | 侧偏 |
| `leftHand` | 旋前 / 旋后 | 尺偏 / 桡偏 | 背伸 / 掌屈 |
| `rightHand` | 旋前 / 旋后 | 桡偏 / 尺偏 | 掌屈 / 背伸 |
| `leftThigh` | 后伸 / 屈髋 | 外旋 / 内旋 | 外展 / 内收 |
| `rightThigh` | 后伸 / 屈髋 | 内旋 / 外旋 | 内收 / 外展 |
| `leftShin` | 屈膝 / 过伸 | 外旋 / 内旋 | 外翻 / 内翻 |
| `rightShin` | 屈膝 / 过伸 | 内旋 / 外旋 | 内翻 / 外翻 |
| `leftFoot` | 跖屈 / 背屈 | 外展 / 内收 | 外翻 / 内翻 |
| `rightFoot` | 跖屈 / 背屈 | 内收 / 外展 | 内翻 / 外翻 |
| `leftToe`、`rightToe` | 下扣 / 上翘 | 固定 | 固定 |

### 从中立站姿抬手

`bboy-stand` 的左、右上臂 Z 分别约为 −78°、+78°，双肘已微屈约 8°。上臂下垂时，两侧的 X 负角都会让手臂向前摆，正角向后摆。向侧面抬臂时，把 Z 往 0° 调。比如从站姿把右臂向前抬，再屈肘，可以先试以下片段。

```json
{
  "base": "bboy-stand",
  "pose": {
    "rightUpperArm": [-60, 0, 78],
    "rightForearm": [0, 55, 0]
  },
  "hands": { "right": "open" }
}
```

直臂支撑时可用 `ik.scapula03` 调整两侧肩胛。传入 −1 到 +1 的有符号目标值，−1 为收拢下沉，0 为中立，+1 为推起展开。先单独调整这个值，再看侧视图里的手掌和肘部。

## 手型和手指

Next 04 的 `inspect` 与 `sampleSequenceFrames` 提供 `fingerTips[side][digit]`。这是末节尖端的世界坐标 `[x,y,z]`（米），适合比较捏合距离和判断非目标手指是否被带动。指腹、掌面和道具的接触要另行检查。四指屈曲已去掉额外增益，回放手调旧动作时请核对指节角度。

Next 04 的地板步支撑可在手指面板选「指根撑地」，点「侧看」检查拇指、食指根和掌根间隙，点「对准」恢复点位。普通「撑地」保留平掌。四指指根允许向后伸到 −60°，中节和末节仍以 0° 为下限。

CLI 先在 `schema --section joints` 核对版本支持 `ik.footwork`。只要手型用 `{"hands":{"right":"footwork"}}`。Next 04 要同时调整肩、肘和腕，用 `{"ik":{"footwork":"right"},"ground":false}`，也可传 `left` 或 `both`。手腕需在可达范围内，失败会返回 warnings，保留手型和原手臂。支撑段以外不要强制贴地。导出时保留求解后的关节和手型，回放无需重复 IK。旧序列里的同侧自定义 fingers 会盖过 hands，替换预设时一并清除。

`hands` 按人物自己的 `left`、`right` 设整手预设。可选 `open` 张开、`relaxed` 放松、`support` 平掌撑地、`footwork` 指根撑地、`fist` 握拳、`grip` [抓握标准握把](world.md#标准抓握模板)、`point` 指向、`victory` 剪刀手、`like` 点赞和 `pinch` 捏合。先设预设，再用顶层 `fingers` 覆盖个别手指。例如左手比剪刀手，右手指向并稍微弯曲食指。

```json
{
  "hands": { "left": "victory", "right": "point" },
  "fingers": { "right": { "index": [10, 15, 5, 3] } }
}
```

每根指定的手指都要写全角度，单位为度。前三项从指根到指尖依次为三段屈曲角。食指 `index`、中指 `middle`、无名指 `ring`、小指 `pinky` 的第四项是侧摆角 `spread`，正值朝拇指侧。拇指 `thumb` 在这四项后加第五项对掌角 `opposition`，正值向掌心对掌。两手使用同一套符号。范围见 `node tools/pose-cli.mjs schema --section fingers --no-daemon` 返回的 `schema.fingers.limits`。

继续调整时，给 `patch` 只传 `{"fingers":{"right":{"thumb":[5,10,5,0,15]}}}` 会保留其他九指。重新指定 `hands.right` 会重置右手五指。用 `inspect` 读取两手完整角度，`export --format spec` 只为自定义过的手保存整侧五指角度。

## 限位与接地

默认选 `"rom": { "on": true, "profile": "guard" }`。另有 `trainer` 和 `normal`。工作台按关节摆动、扭转和相邻关节的姿态联动判定。例如 `guard` 下头与颈合计扭转上限为 105°，前脚掌仅可绕 X 转动，范围为 −90° 至 +40°。不要把各轴单独能达到的极限直接叠加。

`ground: true` 通过上下移动骨盆，让身体最低采样点接触地面。检查 `analysis.contacts` 和四视图，确认实际支撑点符合动作设计。手型 `support` 只改变手指形状。静态看 `rom.overCount`，动画逐关键帧看 `romOverCount`，还要检查帧间是否滑步、穿地或穿衣。

## 镜头与关键帧

- **手机竖版全身**用 `--photo --ratio 3:4`。机位 `video` 读取底版镜头，`front` 看正面，`q34` 从斜上方看。默认棚拍会按画幅重新取景。
- **半身肖像**可从 `"camera": { "view": "front", "orbit": [-18, 4], "pan": [0, 0.2], "zoom": 1.65 }` 开始，棚拍加 `--keep-cam` 保留平移和缩放。`orbit` 的第二项为仰角增量，负值降低相机。`pan` 的第二项为正时镜头向上移动。检查最终画幅的发顶和手指边缘。
- **连续动作**参考 [Webster 空翻](webster-flip.json)。固定 `camera.state` 和 `stageOrigin`。每个关键帧从各自底版重新摆姿，写全该帧需要的改动。起跳与落地帧设 `ground: true`，腾空帧用 `pelvisOffset` 控制高度。目标帧的 `ease` 和 `arcY` 作用于进入该帧的区间。大角度翻转拆成多个小于 180° 的转动，避免四元数沿反方向插值。
