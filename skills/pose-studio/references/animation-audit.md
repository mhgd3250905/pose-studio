# 动画自检与补帧

先确定想检查的动作条件，再看实际播放结果。只要有一个输出帧超出已声明的容差，Agent 就能定位偏差、补充姿势并复检。这套检查面向本机 Next 03 和 Next 04 的 `animate` 序列。

## 先试回读

从项目根目录运行。已安装的命令可以用 `pose` 代替 `node tools/pose-cli.mjs`。报告和补帧结果请使用新文件名。

```powershell
node tools/pose-cli.mjs animate skills/pose-studio/references/webster-flip.json --audit-out out/flip/readback.json --no-daemon
```

这次没有指定目标，`audit.status` 为 `unchecked`。报告的 `frames` 按输出顺序排列，包含首尾停帧和所有插值帧。帧号从 0 开始。第 i 帧的播放时刻为 i / fps，`t` 是对应的序列采样时间，两者在变速、非零起点或停帧时可能不同。工作台用同一个时间函数采样和导出。

跨机器使用时，以 `schema --section audit` 返回的 `schema.checkFields` 为准。`schema.version` 为 2 表示支持按部位回读和阶段条件。报告里的 `version` 为 1，单独标识报告文件格式。

| 每帧字段 | 含义 |
| --- | --- |
| `positions` | 按关节名索引的世界坐标 [x,y,z]，单位米，Y 轴向上 |
| `rotations`、`worldRotations` | 局部及世界四元数，顺序 [x,y,z,w] |
| `camera` | 工作台采样时的镜头位置 p、目标 t、视场角 f 等 |
| `minY`、`contacts` | 采样表面最低 Y 和附近部位。接触列表含距地面 25 mm 以内的部位，判断高度请看数值 |
| `surfaceMm` | 各部位采样表面离地的最低高度，单位毫米，负值表示穿地。缺少采样的部位省略 |
| `romOverCount` | 超出工作台关节限位的关节数 |
| `status`、`worst` | 是否满足本帧检查以及相对容差偏差最大的一项。未设检查的帧标记为 `unchecked` |

## 只指定几个动作条件

以下示例针对 177 帧的自制动作，坐标和支撑区间须换成自己的设计值。根据输入的独立目标检查，避免把待测回读直接当目标。将内容存为 `intent.json`。

```json
{
  "checks": [
    {"type":"position","frame":46,"joint":"leftHand","target":[0.37791,0.93766,-1.00396],"toleranceMm":10},
    {"type":"pin","from":44,"to":60,"joint":"rightToe","offset":[0,-0.019,0.032],"toleranceMm":2},
    {"type":"floor","from":0,"to":176,"toleranceMm":2},
    {"type":"rom","from":0,"to":176}
  ]
}
```

```powershell
node tools/pose-cli.mjs animate candidate.json --intent intent.json --audit-out out/attempt-1.json
```

- `position` 检查单帧指定点到世界目标的三维距离。关节名见 `schema --section joints`。例如 `leftHand` 是左腕。
- `pin` 取起始帧的世界坐标作为锚点，检查该点到锚点的三维距离。区间包含两端，至少两帧。它能检查漂移，若还要求贴地，请另设起始位置目标。两类检查可选 `offset`，表示随骨骼转动的局部偏移，单位米。示例是 04 赤脚前掌的近似点。
- `floor` 限制最低点穿地的深度，允许腾空。`rom` 要求指定范围内关节越限数为零。毫米容差均为正数。
- 单独的 `--intent` 无法推导未指定的中间动作。只指定左手目标时，报告通过也只说明左手在指定时间满足条件。

## 按阶段核对动作

先写出能区分正确和错误版本的条件。把关节位置、触地、先后顺序分开描述。帧段含两端，每项可加唯一的非空字符串 `id`。用 `node tools/pose-cli.mjs schema --section audit` 查字段、关节和示例。下面是一个 31 帧以上的虚构换撑练习，目标为左臂直撑、右肩下降、右手先接地再抬左手。

```json
{
  "checks": [
    {"id":"straight","type":"angle","joints":["leftUpperArm","leftForearm","leftHand"],"from":0,"to":18,"minDeg":175},
    {"id":"fixed","type":"pin","joint":"leftHand","from":0,"to":18,"toleranceMm":3},
    {"id":"planted","type":"height","part":"leftHand","from":0,"to":18,"maxMm":3},
    {"id":"free","type":"height","part":"rightHand","from":0,"to":10,"minMm":50},
    {"id":"descend","type":"trend","joint":"rightUpperArm","direction":"decreasing","from":0,"to":23,"minTravelMm":100,"toleranceMm":3},
    {"id":"rotate","type":"turn","joints":["rightUpperArm","leftUpperArm"],"plane":"xz","from":0,"to":23,"minDeg":85,"maxDeg":95},
    {"id":"transfer","type":"contactOrder","from":0,"to":30,"events":[
      {"part":"rightHand","state":"touch","thresholdMm":3,"earliest":15,"latest":18},
      {"part":"leftHand","state":"lift","thresholdMm":10,"earliest":19,"latest":25}
    ]},
    {"id":"no-sinking","type":"floor","from":0,"to":30,"toleranceMm":2}
  ]
}
```

| 规则 | 量法 |
|---|---|
| `angle` | 三个关节在世界空间的夹角，中间点是顶点，手臂伸直约 180°。可填 `minDeg` 和 / 或 `maxDeg`，范围 0–180°。膝角可用 `leftThigh, leftShin, leftFoot` |
| `height` | 逐帧比较 `minMm` 和 / 或 `maxMm`。用 `joint` 量关节中心，用 `part` 量部位表面，两者选一。检查贴地时配合 `floor` 限制穿地 |
| `trend` | 沿 `axis`（默认 y，可选 x、y、z）检查 `increasing` 或 `decreasing`。方向上的净位移至少为正数 `minTravelMm`，相对迄今最远点的反向回摆不得超过非负 `toleranceMm`，设 0 可要求单调。用 `part` 时只支持 y。静止无法通过 |
| `turn` | 从第一个关节指向第二个关节，投到 `xy`、`xz` 或 `yz` 平面。从第一根正轴向第二根正轴转为正，逐帧展开再求有符号净转角。用 `minDeg` 和 / 或 `maxDeg` 限制，可负、可超过 360°。投影过短或相邻帧正好反向会失败。相邻帧需小于半圈，过快时加密采样。肩线转角只描述肩线 |
| `contactOrder` | 至少两个事件。各部位在窗口内首次满足 `touch`（高度 ≤ `thresholdMm`）或 `lift`（高度 > 阈值）的帧必须严格递增。可设绝对帧号 `earliest`、`latest`。首帧已满足即计入，同帧、早到、迟到、逆序或缺席都会失败。同部位重复使用时交替写两种状态，后续从该部位上次命中的下一帧寻找 |

`trend`、`turn`、`contactOrder` 至少需要两帧。检查旋降可以组合 `turn` 和 `trend`，检查腾空可给左右脚各设 `height` 下限。持续接触另加一段 `height`，仅一次事件无法保证不弹起。接地顺序的窗口从动作发生前开始，避免错过提前落地。检查起跳前先接地再腾空，可以对同一脚连续写 `touch` 和 `lift`。

**选择测量对象。** `joint: "rightUpperArm"` 是右肩关节中心，`part: "rightShoulder"` 是肩部表面，`part: "rightUpperArm"` 是上臂表面。手腕和手表面分别用 `joint: "rightHand"` 和 `part: "rightHand"`。脚表面含同侧前脚掌，前掌可单列为 `rightToe`。以实际回读的 `surfaceMm` 键为准，缺样本会报错。表面沿用工作台采样，不保证覆盖独立鞋底、服饰和道具。接近地面不能证明受力。

**读报告。** 标准输出看 `audit.checkResults`，报告文件直接看 `checkResults`。按 `id` 或从 0 开始的 `check` 找规则。角度和高度给出 `low/high` 及帧号，趋势给出 `travelMm/maxBacktrackMm`，转角给出 `turnDeg`，顺序给出 `events`、命中帧、实测高度和原因。失败项有 `firstFailure` 与 `worst`，同帧多条规则失败见 `frames[i].failures`。范围检查读 `actual` 和 `min/max`，`value` 为超出范围的量。转角和净位移在区间末帧结算。请保留原条件复测，不要从候选的回读反推及格线。

## 两版连招复测示例

[托马斯接风车的 14 项条件](flare-windmill-intent.json)适用于本次 392 帧、60 fps 的 Next 04 工程。把待测文件分别保存为 Orbit.json 和 Spiral.json 后，在同一目录使用同一份条件。动作素材未随 Skill 分发。

```powershell
node tools/pose-cli.mjs animate Orbit.json --intent skills/pose-studio/references/flare-windmill-intent.json --audit-out out/orbit-check.json --no-daemon
node tools/pose-cli.mjs animate Spiral.json --intent skills/pose-studio/references/flare-windmill-intent.json --audit-out out/spiral-check.json --no-daemon
```

预期前者退出 2，右手 F155 已距地面不足 1 毫米，左肘提前屈曲。后者退出 0，F177 右手进入 1 毫米内，F182 右肩进入 25 毫米内，F183 左手离地超过 10 毫米。这些阈值针对该动作的采样和意图。其他动作应重新指定部位、时刻、方向及容差。

## 有目标轨迹时自动修正

```powershell
node tools/pose-cli.mjs animate candidate.json --reference target.json --intent intent.json --audit-out out/attempt-2.json --repair-out out/repaired.json --mp4 out/preview.mp4
```

`--reference` 接受另一份可播放的序列。按输出帧对齐，帧率、运动帧数和首尾停帧数须一致。默认比较所有关节世界位置和局部旋转，容差分别为 10 mm 和 3°。可在 `intent.json` 顶层设置 `toleranceMm`、`toleranceDeg` 和关节子集 `joints`，也可完全省略 `--intent`。参考序列同样经过工作台求解，若要检查求解前的绝对目标，请使用独立的 `position` 条件。

仅比较时允许稀疏参考。自动补帧则要求参考序列每个运动帧有一个明确姿势，候选和参考的关键帧都需显式填写 `t`，精确落在各自的运动帧上。两端都必须有姿势。建议使用同一底版、角色和体型。

`--repair-out` 会在每个超差区间插入偏差最大的缺失目标关键帧，保留已有关键帧和候选时间轴，每轮重新求解并回读全片。最多补 12 轮。插入的是完整目标关键帧，包含该帧的手型、表情和缓动等属性。通过才另存并继续导出，失败时保留诊断，跳过修复版和视频输出。没有提供 `--repair-out` 时只检查，仍可导出失败样片供排查。

| 退出码 | Agent 应如何处理 |
| --- | --- |
| 0 | 读取标准输出 JSON 中的 `audit.status`。仅 `pass` 表示已声明目标通过，`unchecked` 表示只采样 |
| 2 | 在标准输出检查 `audit.firstFailure`、`audit.worst`、`audit.history` 和 `audit.warnings`。求解警告、无可插入帧或轮次用尽时查看 `audit.stop` |
| 1 | 查看标准错误 JSON，修正输入、路径或运行环境 |

`history` 保留每轮最大误差、首次超差和插入帧号，`frames` 只保存最后一轮。报告以骨架与接触采样表面为准。手指、表情、服装、遮挡、镜头构图和编码像素不参与参考轨迹的通过判定。请对最终视频另做视觉检查。
