# 场地、道具与镜头

从项目根目录运行。以下示例各自使用独立的会话或单次出图模式。下面的[天台定格](rooftop-freeze.json)只用内置素材。音箱和路锥由几何体组合，镜头降低机位再抬高，同时环绕人物 36°。

```powershell
$job = 'pose-' + [guid]::NewGuid().ToString('N')
try {
  node tools/pose-cli.mjs schema --session $job --section world
  if ($LASTEXITCODE) { throw '步骤 1 失败' }
  node tools/pose-cli.mjs schema --session $job --section camera
  if ($LASTEXITCODE) { throw '步骤 2 失败' }
  node tools/pose-cli.mjs animate --session $job skills/pose-studio/references/rooftop-freeze.json --strip out/rooftop01/check.png --cols 2
  if ($LASTEXITCODE) { throw '步骤 3 失败' }
  node tools/pose-cli.mjs animate --session $job skills/pose-studio/references/rooftop-freeze.json --ratio 16:9 --hires --mp4 out/rooftop01/movie.mp4
} finally {
  node tools/pose-cli.mjs stop --session $job
}
```

## 摆一个台阶并拍照

把下面的静态示例存为 `step.json`。人物面朝 +Z，+Y 向上，+X 是人物自己的左边。坐标和尺寸用米，角度用度，颜色用 #RRGGBB。

```json
{
  "base": "bboy-stand",
  "look": {"scene":"rooftop","art":"cel-anime"},
  "camera": {"position":[-1.2,1.2,3.8],"target":[0,0.8,0],"fov":32},
  "world": {
    "objects":[
      {"id":"platform","type":"group","position":[0.62,0,0]},
      {"id":"step","parent":"platform","type":"box","size":[0.6,0.2,0.5],"position":[0,0.1,0],"material":"wood"}
    ],
    "lights":[
      {"id":"rim","type":"point","position":[1,1.4,0.3],"distance":2.8,"color":"#7aaaff","intensity":1.5}
    ]
  }
}
```

```powershell
$job = 'pose-' + [guid]::NewGuid().ToString('N')
try {
  node tools/pose-cli.mjs apply --session $job step.json --no-frame --ratio 16:9 --out out/rooftop01/step.png
  if ($LASTEXITCODE) { throw '步骤 1 失败' }
  node tools/pose-cli.mjs inspect --session $job
  if ($LASTEXITCODE) { throw '步骤 2 失败' }
  '{"world":{"objects":[{"id":"platform","position":[0.75,0,0]}]},"camera":{"focus":"step"}}' | node tools/pose-cli.mjs patch --session $job - --no-frame --out out/rooftop01/detail.png
  if ($LASTEXITCODE) { throw '步骤 3 失败' }
  node tools/pose-cli.mjs export --session $job --format world --out out/rooftop01/set.json
  if ($LASTEXITCODE) { throw '步骤 4 失败' }
  node tools/pose-cli.mjs apply --session $job --recipe studio-stand --world out/rooftop01/set.json --spec-out out/rooftop01/pose.json
} finally {
  node tools/pose-cli.mjs stop --session $job
}
```

- `camera.position` 和 `target` 用世界坐标。`focus` 可替代 target，传关节名或物体 ID，瞄准关节或物体包围盒中心。关节名优先。调整特写还要移动机位或改垂直视场角 `fov`。已有相机状态可用 `camera.state` 的 `p/t/f` 恢复。单独拍照可用 `render --photo --keep-cam`。
- `world.origin` 默认 [0,0,0]，平移道具与灯光，人物和相机保留世界坐标。实景定位优先采用它，其次用动画的 `stageOrigin`。默认叠加在内置实景上。自建房间可设 `world.background` 为纯色替换实景，再用平面和长方体搭地板、墙、楼梯。纯色背景不含实景地板和地面投影。透明导出仍保留自建道具。
- `objects` 每项写唯一 `id` 和 `type`。可用 box、sphere、plane、cylinder、cone、torus、group 和 glb。几何体原点为中心，`size` 是局部 XYZ 外包尺寸。plane 平铺在 XZ，尺寸可写 [6,0,6]。柱和锥沿 Y，环在 XY。材质可选 matte、metal、wood、rubber、glass。
- `position`、`rotation`、`scale` 均为三个数，旋转按局部 XYZ 欧拉角。子物体用 `parent` 指向父 ID，继承其变换。用 group 成组移动，缩放组用 scale。
- 最多 8 盏补光，可选 ambient、directional、point、spot。用 `intensity` 和 `color` 控制亮度、颜色。directional 和 spot 从 position 照向 target。point 和 spot 的 distance 为截止距离，0 表示不限。spot 的 angle 为半角，默认 35°。实景继续用原主光投影，补光不单独投影。

## 对齐人物和道具

`inspect` 返回 `world.objects` 各物体的世界原点 position、轴对齐包围盒 min/max 和尺寸 size，以及 `jointPositions` 各关节的世界坐标。上例台阶顶面高度是 max[1] = 0.2。用骨盆位移、[手脚 IK 和手指](joint-axes.md)对齐支撑面，检查侧面与接触特写。关节中心与掌心、鞋底有距离。站在台阶上时避免再用 ground 把人拉回地面。

## 标准抓握模板

哑铃、拉力器手柄等圆柱握把优先用 `grip`。只做手型时写 `{"hands":{"right":"grip"}}`，工作台也可在「手型」中选「抓握」。`fist` 是空手握拳。拿道具时用下面的简写，自动应用手型、挂点和朝向。

```json
{"world":{"objects":[
  {"id":"handle","type":"cylinder","grip":"right","material":"rubber"}
]}}
```

- 规格固定为直径 **32 mm**、长度 **165 mm**。上例自动生成握把，改成 `left` 切到左手。每只手用一个根物体。
- 自建组合道具用 `{"id":"weight","type":"group","grip":"right"}`。子物体以握把中心为原点，握把轴沿局部 Z，+Z 朝拇指。子圆柱写 `"size":[0.032,0.165,0.032],"rotation":[90,0,0]`。参考[可直接运行的哑铃弯举](grip-curl.json)。
- 外部 GLB 同样用米制，握把中点放在模型原点，握把沿 Z，留出可握的直段，附件放在两端。写 `{"id":"tool","type":"glb","src":"props/文件名.glb","grip":"left"}`，src 使用导入命令返回的完整路径。系统不会自动查找或缩放模型里的手柄。
- grip 根物体不能另设 position、rotation、size、scale、attach 或 parent。动画每帧沿用握姿，无需重复写 hands。若显式写了同侧 hands 或 fingers，会以手动设置为准。检查掌侧、握把轴向和动作中间帧，尤其注意其他部件是否碰到手腕。
- 普通跟随用 `attach:"rightHand"`，偏移相对手腕骨骼，不叠加场地偏移。放下时可以 patch 将 grip 或 attach 设为 null，指定物体在场地内的位置、旋转和尺寸并设置张手。动画内暂时不支持中途切换挂点。

```powershell
node tools/pose-cli.mjs animate skills/pose-studio/references/grip-curl.json --ratio 1:1 --strip out/grip01/check.png --cols 3 --mp4 out/grip01/curl.mp4 --no-daemon
```

## 导入与保存

用 `node tools/pose-cli.mjs import-glb model.glb` 导入自包含 GLB 2.0，最大 32 MiB。取输出的 object，换成唯一 ID 后放进 objects。保留模型原点和原始尺寸，可用 scale 等比缩放。支持 Meshopt，请避免外部纹理、Draco 和必需的 KTX2。按静态道具加载，不播放模型动画，不导入内置灯光。

- `apply` 重建场景，`patch` 对 objects 和 lights 按 ID 合并。用 `{"id":"rim","remove":true}` 删除单项，删组时同时删除或改挂子物体。空数组清空该列表，`background:null` 恢复实景，`world:null` 清空场地。
- `apply/patch/animate --world set.json` 可读取纯场地、含 `world` 的 JSON，或工作台下载的场景、物品及带场景的工程。避免和动作文件内的 `world` 同时使用。静态成片另存 `--spec-out` 或 `--code-out`，保留人物、造型、机位与场地。动画用 `--spec-out` 保存合并场地与命令行设置后的可编辑序列。
- 道具目录以 `POSE_STUDIO_PROPS_DIR` 为准，建议使用绝对路径。源码直调默认存到 `site/props/`，Windows 注册命令和便携版默认存到 `%LOCALAPPDATA%\PoseStudio\props`。导入、渲染和启动工作台时使用同一目录。GLB 按文件内容的 SHA-256 命名。分享码和 JSON 只保存相对路径，换机器要把授权模型一并交付并重新导入同一文件。

## 光学镜头、荷式斜拍与地面仰拍机位

除了常规的 `position` / `target` / `fov` / `focus`，`camera` 还支持 6 种光学镜头（`standard` 35mm / `wide` 20mm / `fisheye` 8mm / `panoramic` 14mm / `dof` 85mm / `impact` 24mm）、荷式斜拍 `roll`（`-28..28` 度）和防穿地地面低机位 `floor`（相机高度锁在地面以上 `>= 4.5 cm`，地板永不消失）。

```json
{
  "base": "bboy-onehand",
  "ground": true,
  "look": {
    "art": "pop-noir",
    "scene": "battle-stage",
    "wardrobe": { "look": "flow-03", "top": "puffer-jacket", "bottom": "parachute-pants" }
  },
  "camera": {
    "floor": { "heightCm": 14, "aim": "mid", "spot": [0.35, 1.65] },
    "lens": "fisheye",
    "roll": 14
  }
}
```

```powershell
$job = 'pose-' + [guid]::NewGuid().ToString('N')
try {
  node tools/pose-cli.mjs apply --session $job --recipe battle-puffer-freeze --lens fisheye --roll -12 --out out/battle.png
  if ($LASTEXITCODE) { throw '步骤 1 失败' }
  node tools/pose-cli.mjs patch --session $job --floor --lens wide --roll 10 --out out/low-angle.png
  if ($LASTEXITCODE) { throw '步骤 2 失败' }
  node tools/pose-cli.mjs render --session $job --photo --lens dof --roll 0 --out out/portrait.png
} finally {
  node tools/pose-cli.mjs stop --session $job
}
```

- `camera.floor` 传 `true` 时按当前方位角进入低机位仰拍；传对象时可设 `heightCm`（`5..80`，默认 14 cm）、`aim`（`low` / `mid` / `high`）、`spot`（`[x, z]` 地面落点，单位米）；传 `false` 退出地面机位恢复自由视角。
- 启用地面机位时，CLI 拍照默认保持当前仰拍机位（等同 `--keep-cam`）。正交视图（`ortho: true`）不能与非默认镜头、非零 `roll` 或地面机位同时使用。
- 镜头、斜拍与地面机位状态都会随 `--spec-out`、分享码（`PS1` / `PSA1`）和 `webUrl` 完整保存，并在打开工作台或切到其他会话时自动复原。`--inspect` 四视图中第 1 格按镜头与斜拍渲染，其余三视图自动去畸变以便核对结构。

## 动态镜头

动画顶层写 cameraTrack，人物姿势写 keyframes。只做运镜可用单个 t=0 的人物帧和 duration。多帧时镜头键时间落在首末人物帧的时间区间，单位秒。跟拍示例如下。

```json
{
  "duration":2, "fps":24,
  "keyframes":[{"t":0},{"t":2,"pelvisOffset":[0.4,0,0]}],
  "cameraTrack":{"follow":"pelvis","orbit":30,"keys":[
    {"t":0,"p":[0,0.3,4],"target":[0,0.1,0],"f":32,"roll":-8},
    {"t":2,"p":[0,0.1,2.5],"f":28,"roll":12,"ease":"inout"}
  ]}
}
```

360° 子弹时间波浪环拍（定格姿势 + 地面机位 + 光学镜头 + 无缝高低起伏）：

```json
{
  "base": "bboy-airchair-a",
  "duration": 3, "fps": 24,
  "look": { "art": "pop-noir", "scene": "neon-block" },
  "camera": { "floor": { "heightCm": 16, "aim": "mid" }, "lens": "fisheye", "roll": 10 },
  "keyframes": [{ "t": 0, "ground": true }],
  "cameraTrack": { "orbit": 360, "wave": 0.35 }
}
```

镜头键用 `p`、`target`、`f`、`roll`（`-28..28°`），省略项沿用上一键。到达该键的插值可设 `linear`、`in`、`out`、`inout`。`follow` 使 `p` 和 `target` 变为相对该帧关节的世界轴偏移。`orbit` 是整个区间绕注视点的总角度，正值从 +Z 朝 +X。`wave`（`0..1.5` 米）在环绕期间叠加首尾无缝的竖直波浪起伏，低机位下自动防穿地。初始 `camera` 的 `lens`、`roll` 和 `floor` 会在整段动画中自动保持。切勿让机位穿过注视点。分步图仅抽样，长镜头还要检查成片中途是否有穿墙、遮挡和裁切。
