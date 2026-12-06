# ARCHITECTURE：代码结构与运行机制（分支 model-joint-r1 @ joint c887cb34）

> 以仓库 `site/` 实际代码为准（2026-12-07 读）。行号会漂移，按函数名找。用户功能说明见 `docs/v4/RELEASE.md`。

## 1. 目录与文件

```
site/                       直接静态托管的站点（= Cloudflare Pages 上传目录）
  index.html                页面骨架 + importmap（three r170 本地 vendor）+ 早期脚本（主题、手机模式判定）
  app.js                    主逻辑：加载模型、JOINTS 关节表、选骨/拖环/滑块、IK、支撑点、贴地、读数、分享码、底版/时间轴、调用各运行时模块
  rom.js                    生理限位：swing-twist 判定、夹回、滑块动态范围、无损改写（纯数学，不依赖 three；页面与 node 测试共用）
  lib.js store.js ui.js     姿势库（IndexedDB）/ 存储 / 界面组件（v4）
  mobile.js                 手机/触屏模式（只在 html.m-on 下接管触摸）
  wristfix-r3.js            手腕/前臂：前臂代理骨 + 6 节扭转链 + 2 腕弯骨驱动（v6j 用；V5 用 wristfix-r2.js）
  jointfix.js               关节优化运行时总入口：辅助骨、DQS、修正形状 morph 驱动、扭转代理骨
  jointcorr*.js             各组修正形状的权重函数（页面与 CPU 扫描共用同一函数）
  jointtwist-{neck,spine,limb}.js   扭转分摊角 φ 的函数（颈 / 躯干 / 小腿）
  toon-r6.js                日漫着色：两阶硬边平涂 + 描边（v6j/V5 用；toon-r5 = v3r7 生产用）
  ssoutline.js              屏幕空间描边（深度跳变种子 + Jump Flood），默认开，?ssol=0 回反向外壳描边
  fx.js                     托马斯特效（拖尾、星点、撑地圈、硬边投影），只在动画底版加载
  toon.js toon-r3/r4/r5.js  旧画法（r17 / v3 系列，兼容入口用）
  model/                    coach-v6j.glb（默认，关节优化）、coach-v3r3-wristfix.glb（V5）、coach-v3r3.glb（v3r7 生产）、coach.glb（r17）、coach-v3.glb、hair-v3r5.glb
  anim/                     底版：bboy-*-v3r3.json（6 个静态定格）、flare-arm8legs-v3r3.json（托马斯全旋）等
  vendor/                   three r170 + addons、lz-string
  _headers robots.txt       X-Robots-Tag noindex + Disallow: /（所有站点都不让收录）
tests/                      Playwright 无头回归（见 TOOLING.md）
tools/decode.mjs            分享码 / 资产码 / 工程码 / 库文件解码
tools/deploy/               部署工具（deploy.sh 全流程）
tools/joint/<部位>/<轮次>/   关节优化各轮的 builder、扫描、验证脚本与参数（见 tools/joint/README.md）
deploy/md5/                 每次 joint 预览部署的逐文件 md5 清单
docs/                       CHANGELOG（唯一台账）、VERSIONS（版本索引）、RUNBOOK、DEPLOY、ARTIFACTS、joint-r3/、v4/、v3r7/ …
```

## 2. 模型与骨骼

### 2.1 模型选择（app.js `BODIES`）

| `?body=` | glb | wristfix | jointfix | 说明 |
|---|---|---|---|---|
| `v6j`（本分支默认，界面「关节优化 r3」） | `coach-v6j.glb` | r3（`wa:true`） | ✅ | 新人体模型 |
| `v5` | `coach-v3r3-wristfix.glb` | r2 | — | V5 建模（Pose-Hub 渲染与 Flare 用的那版） |
| `v3r3` | `coach-v3r3.glb` | — | — | v3r7 生产用模型 |

只有 `MODEL === 'v3r3'`（默认入口自动补 `model=v3r3&skin=toon&anim=…&hair=spiky`）时才走 `BODIES`；`?model=r17` 走最早的 r17 路径。界面顶栏「模型」按钮可在 v6j / V5 间切。

### 2.2 coach-v6j.glb 的骨架（54 根蒙皮骨）

- **20 个可摆关节**（app.js `JOINTS`，进分享码）：`pelvis spineLower spineUpper torso neck head`，左右 `Scapula UpperArm Forearm Hand`，左右 `Thigh Shin Foot`。
- **原 V5 辅助骨**（不进关节表、不进分享码）：左右 `Patella`、`ForearmTwist1–6`、`WristBend1–2`（wristfix 驱动）。
- **v6j 新增辅助骨**（jointfix 驱动）：左右 `ShoulderBlend1–3`（挂 Scapula）、`HipBlend1–5`（挂 pelvis）。共 38 + 16 = 54 根。
- V5 的 38 根骨骨名、静止位、逆绑定矩阵、层级逐值不变 → **v6j 与 V5 分享码互通**（CHANGELOG #30）。
- 图元（材质）：skin（prim0 皮肤，含领口/手臂；prim4 手）、shirt（prim1）、pants（prim2）、sock（prim3）、shoe（prim5–7）。**躯干没有皮肤**，躯干 = 衬衫 + 裤子（spine-twist 根因分析里发现，见 MODELING §5）。
- glb 里 `extras.jointFix` 存全部运行时配置：`helpers/adapt/params`（辅助骨与自适应过渡带）、`dqsAttr`（每顶点 `_DQS` 混合比属性名）、各修正组 `corr corrE corrK corrA corrS corrS3 corrP corrW corrHS corrST corrSA corrSF`（槽偏移、网格结点、驱动参数）、`shoulderS1/waistW1`（记录性）、`neckTwist spineTwist limbTwist`（扭转分摊参数）。节点 extras 里还有前臂 `twistShare0/twistGate/twistShare`（ft1b）。
- glTF 要求同一 mesh 所有图元 morph 数相同，所以每个图元都声明 200 个 target（未用的是全零 accessor）；jointfix 安装时按组只给各图元保留自己的那几段，其余去掉，不占显存。

### 2.3 坐标与约定

- 模型面朝 +Z，+X = 模型左侧，Y 向上，单位米；静止 = T 字站姿，所有骨骼局部旋转为单位四元数（所以分享码里的四元数就是「相对静止姿势的局部旋转」）。
- 欧拉顺序 XYZ（three：矩阵 = Rx·Ry·Rz，**X 在最外层，是绕父骨轴转**——这是旧「逐轴限位」放过肘侧弯的原因，见 `tools/joint/rom/rom-r1/ROM.md` §0.2）。
- 右侧 = 左侧镜像：`q_right ↔ (x, −y, −z, w)`；`JOINTS` 只写左侧范围，右侧 Y/Z 取反。
- 滑块读写走「关节欧拉值缓存」（v4r5 修复：Y 过 90° 不再翻成等价解，见 CHANGELOG #28）；gizmo / IK / 导入直接写四元数。

## 3. 交互与求解（app.js）

- **选骨**：GPU 拾取（拾取着色器也要带 morph/蒙皮片段，见 §5.3）+ 悬停高亮；手机端加粗胶囊命中 + 关节快捷选择浮层。
- **旋转**：TransformControls 圆环 / X·Y·Z 滑块 / 数字框；每次写入经 `applyLimit`（生理限位开时调 rom.js）。
- **固定哪一侧（转上身/转下身）**：反向时圆环挂代理物体，转根（骨盆）世界朝向 + 反向补偿该关节局部旋转 + 平移骨盆让关节点归位（CHANGELOG #25）。
- **IK（拖手脚）**：两骨解析 IK（`IKCH`：上臂-前臂-手、大腿-小腿-脚），可保持掌面朝向；生理限位开时「夹后重解」——先绕「肩→目标」轴转肘（swivel）找最近合规解，不行再夹肩肘重摆，最多 3 轮（rom-r2 §1.3）。
- **固定支撑点**：保持撑地手/脚的世界位置与朝向，身体绕它转；补偿后的腕/踝也过生理限位。
- **贴地 / 重心 / 支撑面**：用 CPU 取样（`getVertexPosition`）——所以 CPU 侧必须与 GPU 蒙皮完全一致（jointfix 改写 CPU `applyBoneTransform`，取样前先跑 `preSkin` 钩子驱动辅助骨与修正形状）。

## 4. 分享码与数据格式

| 前缀 | 格式 | 说明 |
|---|---|---|
| `PS1.` | `PS1.` + `LZString.compressToEncodedURIComponent(JSON)` | `{ v:1, m, a?, b?, f?, lim, rom?, q:{骨骼:[x,y,z,w]}, p:[骨盆相对静止位移], c:{p,t,f,o?}, n:[{b,p,t}], ar?, jc? }`。q 只写非单位的关节（4 位小数）；`a/b/f` = 动画 id / 底版名 / 帧号；`c` 相机（`o:1` 正交）；`n` 画面标签；`ar` 箭头（两端钉在骨上）；`jc` 关节备注 |
| `PSA1.` | 同上压缩 | 资产码（「发给 Hark」）：`{ v:1, kind:'asset', name, tags, note, base, created, updated, pose:<PS1 内层对象> }` |
| `PSK1.` | 同上 | 工程码（托马斯关键帧工程：`{v,m,a,R,G,k}`） |
| `#p=` | URL 片段 | 链接里带 PS1 |
| 库文件 | JSON，`format: pose-studio-library@1` | 姿势库导出/导入（按 id 合并） |

**限位字段兼容（rom-r2 起）**：
- `lim`（0/1）保留 = 摆姿势时开关状态；新增 `rom: 1` 表示「按生理限位判定」。
- 新页面读旧码（无 `rom`，`lim` 0/1）：原样载入、超限才对该姿势临时关限位并标红点，**不因 lim=1 去夹**。
- 旧页面（d9275ad2 及更早）读新码：忽略 `rom`，姿势逐值相同。测试 `tests/rom.mjs` P11/P11b。
- 动画、底版、预设、分享码一律**原样加载、不改数据**；只有用户自己摆时才自动夹回。

解码：`node tools/decode.mjs '<码或链接或库文件>'`（stdout JSON，stderr 一行中文摘要）。

## 5. 渲染：着色、描边、特效

### 5.1 toon-r6.js（日漫两阶平涂）
- 按材质分区平涂（皮肤 / 上衣 / 裤 / 袜 / 鞋），两阶硬边明暗，明暗法线用多次扩散的平滑法线（描边仍用原法线）；无 rim / 菲涅耳（开哥 2026-11-15 定：纯 2D 三渲二，身体不要轮廓光影）。
- 描边粗细把 WristBend 辅助骨折算回原手权重（toon-r6 相对 toon-r5 唯一的改动）。
- v6j 鞋帮单独材质 DoubleSide + 背面暗色（seam-shoe，`?shoein=0` 关），修跖屈时鞋口透空。
- 发型 `hair-v3r5.glb` 刚性挂 head 骨。

### 5.2 ssoutline.js（屏幕空间描边，r3 起默认）
- 为什么：反向外壳描边在关节折缝处只要有一点翻折/互穿，外壳就从前表面中间钻出来 → 撕裂锯齿线（开哥髋部撕裂分享码的直接原因之一）。
- 管线：G 缓冲（法线 / 部位 id / 线宽 + 深度）→ 深度跳变与法线折角找轮廓种子 → Jump Flood 找最近种子 → 合成描边色，参与深度测试。
- **辅助物图层修复（2026-12-06，d9275ad2）**：TransformControls 每次 render 会把 handle 的 `visible` 设回 true，圆环被画进 G 缓冲 → 圆环与轮廓交界出毛刺。现在每帧把 `depthTest:false` 的辅助物与 TransformControls 子树临时挪到图层 31，G 缓冲与主画面都不画，最后单独叠画；`window.__ssOutline.auxFix=false` 回旧行为。
- 代价：软件渲染下帧率比外壳低（2.5 vs 3.5 fps），这是 full 测试 T2「悬停提示 400 ms」在沙箱常挂的原因（真机/GPU 未验证）。

### 5.3 自定义着色器与 morph / DQS
- 卡通、外壳描边、ssoutline G 缓冲、拾取都是自定义 ShaderMaterial，原本没有 morph 片段 → jointfix 给 three 的 `morphtarget_pars/morphtarget/morphnormal` 片段加 `#ifndef` 守卫，并附到 `skinning_pars/skinning/skinnormal` 前面：任何带蒙皮的着色器都同样应用一次。
- DQS：改写 three 的 `skinbase/skinnormal/skinning` 片段，结果 = mix(LBS, DQS, dqsW)，dqsW=0 的顶点与原来逐位相同；CPU 侧 `applyBoneTransform` 同算法。
- 修正形状**一律不带 NORMAL 槽**：带法线增量的槽与 toon-r6 平滑法线叠加会出暗斑（spine-f1 教训）。缺 NORMAL 的槽，法线增量置零（s3w2 修过一次「多余补齐」）。

### 5.4 fx.js
托马斯全旋特效（荧光火焰拖尾、星点、撑地圈、硬边投影），只在 toon 模式 + 动画底版加载，静态底版不加载；`?fx=0` 关。

## 6. 运行时修正模块：加载链与调用顺序

### 6.1 加载（app.js `loader.load` 回调里，按顺序）

1. 加载 glb → 收集 bones / skinned → 重建层级（`PARENT`）→ 所有骨置单位四元数 → 记录静止世界位置。
2. `ROMJ.setBoneAxes(...)`：把真实骨轴（上臂/前臂/大腿/小腿）告诉 rom.js（无损改写绕真实骨轴转）。
3. `BODY_CFG.wf` → 动态 import `wristfix-r3.js`（v6j）或 `wristfix-r2.js`（V5）：`installWristFix` 包一层 `renderer.render`，并把 `update` 推进 `preSkin`。
4. `BODY_CFG.jf` → 动态 import `jointfix.js`（它再静态 import 全部 `jointcorr*.js` 与 `jointtwist-*.js`）：`installJointFix({bones, renderer, skinned, json})` 再包一层 `renderer.render`，`update` 推进 `preSkin`。模型没有 `extras.jointFix` 时返回 null、什么都不做（V5/v3r3 行为不变）。
5. TOON → import `toon-r6.js`（`?model=v3r3` 且 wf）→ `applyToon`；其中 `outlineReady` 动态 import `ssoutline.js`（`?ssol=0` 不装）：`installSSOutline` 再包一层 `renderer.render`。
6. 动画底版且非静态 → import `fx.js`。
7. 之后：关节标记、拾取、取样、底版、时间轴、姿势库（lib.js）、生理限位载入判定 `romAfterLoad`。

### 6.2 每帧调用顺序

`renderer.render` 被包了三层，外层先执行：

```
ssoutline 包装  ──(多遍：G 缓冲 / 主画面 / 叠画辅助物，每遍都调内层 render)──▶
  jointfix 包装：update()  → corrUpdate(scene) ─▶
    wristfix 包装：drive()（W-A/W-B 前臂代理骨、扭转链、腕弯骨）─▶
      three 原生 render（GPU 蒙皮：LBS/DQS 混合 + morph）
```

CPU 取样（贴地、重心、支撑面、测试里的 CPU 复现）前跑 `preSkin = [wristfix.update, jointfix.update(+corrUpdate)]`，与 render 前一致。

### 6.3 jointfix `update()` 内部顺序（按代码）

1. **小腿扭转代理骨**（at1，`jointtwist-limb.js limbTwistAngle`）：足绕小腿轴的自转分 φ 给小腿代理骨。
2. **颈扭转代理骨**（nt1/nt2，`jointtwist-neck.js neckTwistAngle`，mode `cap2`）。
3. **躯干扭转代理骨**（st1，`jointtwist-spine.js spineTwistAngles`）：腰椎、胸椎下段代理骨。
4. **肩辅助骨 180° 缝连续展开**（S3，`adapt.unwrap`）：被分摊旋转沿上一帧选同半球的 ±q。
5. **自适应过渡带 β**（S1 肩、r3 髋）：β = clamp(c·θ/span, bmin, 1)，θ = 关节摆角。
6. **辅助骨驱动**：每根 Blend 骨 = slerp(I, 关节局部旋转, f)，f 由 k/N、自适应 β、折缝集中（crease：θ 大时多出的转角集中到 x_c 一节）、可选摆动/扭转拆分（`adapt.swing`，sh1 试过未开）决定；裆部 `src2` 取两腿平均。
7. 更新辅助骨世界矩阵。
8. `corrUpdate`：按 GROUPS 顺序 `corr(髋) → corrE(肘) → corrK(膝) → corrA(髋外展) → corrS(肩) → corrS3 → corrP → corrW(腰) → corrHS(腰缝) → corrST(胸) → corrSA(腋下) → corrSF(肩截面)`，每组用各自的 `corrWeights*` 函数从关节局部四元数算权重，写 `morphTargetInfluences`。

**代理骨写法**（wristfix 前臂、颈、躯干、小腿都一样）：在真骨下挂一根同名子骨（位置 0、局部 = R(轴, φ)），在各 `Skeleton.bones` 表里用它替换真骨。真骨四元数不动 → 分享码、gizmo、IK、手脚世界位置、各修正形状的驱动量都不变；按骨名查的拾取/toon 也照常。φ = 0 时代理骨 = 单位，蒙皮逐位不变。

### 6.4 生理限位 rom.js 在哪一层

rom.js 不参与渲染，作用在**写关节角之前**：滑块 / 数字框 / ± / 圆环 / 手机拖转 / 转下身 / IK / 支撑点补偿全部经 `applyLimit`；滑块 min/max 由 `axisRange` 动态给；载入时 `romAfterLoad` 判定是否超限并临时关。扭转代理骨不改关节角，所以 rom 与 nt/st/at 互不影响（rom-r2 §1.9）。

## 7. 页面 = CPU

所有修正都必须能在 node 里用同一函数复现：`tools/joint/*/lib/rig.mjs`（CPU 骨骼 + 蒙皮 + 修正组 + 代理骨）与页面共用 `site/jointcorr*.js`、`site/jointtwist-*.js`、`site/rom.js`。`pagecheck.mjs` 核对页面蒙皮结果与 CPU 逐值一致（差 0 / 静止无偏移顶点 ≤ 0.0002 mm）。现行 c887cb34 对应的 CPU 库是 `tools/joint/twist/twist-fix2/lib/`（`lib/rig.mjs` 在不同目录有 23 个版本，以所在目录为准）。

## 8. URL 参数（常用）

`?body=v6j|v5|v3r3`、`?model=r17`、`?fx=0&ol=0`（v3r6b 画法）、`?ssol=0`（回外壳描边）、`?shoein=0`、`?rom=0`（本页强制关生理限位，不写入）、`?clean=1`（干净启动，测试常用）、`?mobile=1|0`、`?anim=<底版 id>`、`?welcome=1`。全表见 `docs/v4/RELEASE.md`、`docs/v3r7/RELEASE.md`。
