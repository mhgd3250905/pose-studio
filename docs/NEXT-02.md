# Next 02 人体制作与验收（历史）

> 此页保留早期模型的检查方式和实测。V4 默认人体见 [Next 03](NEXT-03.md)。

2026-12-12 · 基准为本地 Next 01（`d9fbde7`）。目标是交付可以直接摆姿、编辑、换装、导出和回退的整个人物。使用者指定的关节角度和手脚支撑点优先，软组织只改变表面。

## 技术选择

选择**骨骼控制动作、局部软组织约束负责挤压、独立衣鞋跟随、漫画材质负责外观**。每次从干净的绑定状态和当前姿势求静态平衡，避免重放同一姿势时因历史帧、拖动速度或帧率而不同。保持现有纯静态网站和离线导出能力。

| 候选 | 借鉴内容 | 集成成本与风险 |
| --- | --- | --- |
| [PositionBasedDynamics](https://github.com/InteractiveComputerGraphics/PositionBasedDynamics) · MIT | 形状、体积、接触分开求解，粗代理带动高精度表面 | C++ 依赖。[历史自碰撞讨论](https://github.com/InteractiveComputerGraphics/PositionBasedDynamics/issues/82)提示需独立验证自接触 |
| [Jolt Physics](https://github.com/jrouwe/JoltPhysics) · MIT | 限制软体偏离蒙皮位置的范围，区分内部压力和外部碰撞 | 浏览器需额外 WebAssembly 集成，场景、蒙皮和碰撞同步成本较高 |
| 本项目局部求解 | 直接使用绑定坐标、变形骨和实际表面，分配受压厚度，保持可重复性 | 要为具体接触部位定义范围，仍需独立检查穿透和折面。没有新增引擎依赖，也没有导入第三方模型 |

## 版本边界与使用方法

先在模型菜单选 Next 02，勾选素体检查，或打开 `/?body=next2&inspect=1&clean=1&anim=bboy-stand`。将最后一项换成 `bboy-airchair-a`、`bboy-sanjiaocheng` 或 `bboy-handstand` 可看定格。网页端软组织默认开启，切换开关可对比相同姿势。加 `&tissue=0` 会从关闭状态开始，基础蒙皮和屈伸形态仍生效。

当时的默认入口为关节 r3。V5、Next 01、原服装和用户库不迁移。Next 02 在原分支独立存放，复用已摆好的关节角度、骨盆位置、手型和前脚掌控制。进入检查时不裁掉身体上的任何面，也不必预先装载衣服。服装是独立兼容样件，本轮以人体为准。

## 制作与交付顺序

1. 固定 Next 01 和 r3 两份对照，保留旧动作、骨架命名、支撑点和表情接口。添加独立入口与可逆切换。
2. 在 Blender 重建从颈口经躯干到手腕的连续表面，重新生成下半身。肩胸、腋窝、肘臂、脊柱和环形连接采用新布线。腰髋、腿、足沿用并调整 Next 01 的生成方法。头脸和双手保留原角色造型，接入新身体。没有宣称所有部件都从零雕刻。
3. 绑定身体，处理抬臂、前臂旋转、腕弯、指根、屈膝、前脚掌与颈肩接缝。在同机位核对静态轮廓和动态形变。
4. 解算局部接触和压缩。用原动作回放和真实皮肤三角面检查，保留超出普通活动范围的动作。不得通过改变用户关节角度消除相交。
5. 在网页验证手型、发型、卡通表情、支撑、导入、导出和版本回退。重开 Blender 文件核验绑定、形态和接缝。保存 Git 版本、Blender 工程、逐帧结果和前后对照。
6. 后续优先解决仍有相交的定格和连续帧，复核过程中出现的新问题。人体形态得到视觉验收后再按新表面定版服装。替换默认人体需要单独决定。

## 交付内容

- `site/model/wardrobe/body-next2.glb` 有 76,962 个顶点和 153,572 个三角面。主体 53,669 点，从颈口到两侧腕口及双脚连续。头颈 9,895 点，双手 13,398 点。108 个颈口点、两腕合计 66 个边界点逐对配合。56 根骨、22 个可编辑关节，膝 10 个、肘 12 个、手 6 个形态通道。
- Blender 工程 `Pose-Studio-Next-02.blend` 由构建脚本生成。打开文本块「Next 02 使用说明」，在场景自定义属性切换外观。套装 0 显示完整底模，发型 11 隐藏头发，表情 0 关闭漫画眉眼。选择 `00 • Next rig` 进入姿势模式。头发有 11 种，另可隐藏，漫画表情有 12 组。原生驱动和绑定可在 Blender 编辑。
- `site/tissue.js` 在网页的关节处理后执行。每次重算先反向撤销上次形变，求解只改变皮肤与蒙皮属性，不给骨骼限位。读取顶点、实时预览与导出共用这条链路。Blender 中单独打开模型或用第三方软件载入 GLB 都不会自动执行网页 JavaScript。
- `site/model/wardrobe/next2/` 保留五件独立衣鞋样件，沿用现有换装接口和发型。衣鞋没有通过本次全动作防穿验收。

## 软组织方案与边界

| 范围 | 实现与检查 |
| --- | --- |
| 膝窝 | 采样真实腿部环线，估计受压厚度，向两侧重新分配，使用封口体积追踪局部损失和补回量。额外按两侧三角面严格相交核验 |
| 肩、胸、肘 | 用上臂和前臂沿程截面、腋窝和胸侧的蒙皮位置计算让位。双臂可以贴近，侧向挤压不推动关节。部分上臂穿过头颈的旧动作超出能力范围 |
| 腰、髋、腿 | 髋部两侧共享内侧皮肤，约束边伸长与局部翻面。腰椎附近传播局部形变。腰腹使用 240 个体积单元，每个划分成 3 个四面体。屈髋内收时采样两侧皮肤间隙，沿骨盆前向分配压力 |
| 颈、腕、手、足 | 将扭转和弯曲权重分布到连续环线，保留接缝和手型。地面支撑在世界 Y=0 处按皮肤高度调整掌指和脚底。双足相挤时仅在地面切平面内让位 |

这是随当前姿势即时求平衡的局部近似。没有用真人受力、厚度和运动数据标定材料参数，也没有把骨、脂肪、肌肉、皮肤逐层建成动态有限元模型。模型能回弹，不能给出医学意义的应力值。体积控制只约束指定区域，深折叠时髋部等局部仍会明显失去体积。对跨部位大幅相交、已重叠的骨段和完全包埋的组织，保留原动作并显示检测结果。

## 构建

从仓库根目录运行。需要已安装的前端依赖、Playwright Chromium 和 Blender，本地验收使用 Blender 4.5.15。以下命令会写入 Next 02 产物。打包脚本要求最终工程使用尚不存在的文件名。

```powershell
New-Item -Force -ItemType Directory out/next | Out-Null
node tools/joint/forefoot/prepare-blender-source.mjs site/model/wardrobe/body.glb out/next/base.glb
blender --background --factory-startup -t 3 --python-exit-code 1 -P tools/wardrobe/build-next.py -- site/model/wardrobe/body.glb out/next/base.glb site/model/wardrobe/body-next2.glb out/next/Next02-source.blend --next2
node tools/wardrobe/next02-outfit.mjs
node tools/wardrobe/next02-face.mjs
blender --factory-startup -b out/next/Next02-source.blend -t 3 --python-exit-code 1 -P tools/wardrobe/next02_studio.py -- out/next/base.glb site/model/wardrobe/next2 out/next02-blender/face.json out/next/Pose-Studio-Next-02.blend
blender --factory-startup -b out/next/Pose-Studio-Next-02.blend -t 3 --python-exit-code 1 -P tests/next02-blender.py
```

## 复测方法

```powershell
node tests/r3-next-compat.mjs site
node tests/next02-inspect.mjs site
node tests/next02-studio.mjs site
node tests/next02-support.mjs site
node tests/next02-foot-contact.mjs site
node tests/next02-axilla.mjs site
node tests/next02-arm.mjs site
node tests/next02-contact.mjs site out/next/contact.json
node tests/r3-next-leg.mjs site out/next/strain.json
node tests/next02-trunk.mjs site out/next/trunk.json
node tools/wardrobe/next02-review.mjs out/next02/body
node tools/wardrobe/next02-review.mjs out/next02/tissue --tissue
node tools/wardrobe/next02-user-poses.mjs
node tests/next02-animations.mjs site out/next02-audit
node tests/next02-library.mjs out/next02/poses out/next02-audit/repo.json out/next02-audit/extremes.json
node tests/next02-library.mjs out/next02/timeline --sweep
node tools/wardrobe/next02-report.mjs out/next02
```

在 Windows 上可设置 `$env:POSE_AUDIT_GPU='1'` 使用显卡进行播放器回读，`$env:POSE_WORKERS='5'` 用五个页面并行检查三角面。默认三页。外部动作 JSON 可作为同一份附加参数，分别放在动画检查和 `--sweep` 命令的末尾。要复测本机保存记录，在姿势检查命令的末尾追加导出的库文件或包含 `name, source, code` 的 JSON 数组。仅在本机运行，输出目录放在 Git 忽略区。报告可选读取同级 `pre-audit` 和 `baseline-timeline` 中的初筛数据，要求姿势清单顺序不变。

### 验收口径

动画检查通过真实网页渲染器回放每帧，核对原始旋转、骨盆位置、56 根骨骼、形态通道、顶点缓冲、96 个实际蒙皮测点、WebGL 画面非空和首帧复位。播放器回读为 128×128，代表姿势另出大图。手机项为触屏视口模拟，没有做真机性能验收。

几何检查按每个原始姿势重新取 76,962 个顶点，在静止网格构建包围盒树，每帧更新所有包围盒。剔除共顶点面，要求两个三角形互相穿过对方平面且交线长度超过 0.0001 mm。T 姿基线为 0。一次局部穿插可能产生多对，数量不代表缺陷处数或穿入深度。共面、相切、完全包埋、关节内部相撞及衣物不在此检查范围内。区域名按 T 姿近似划分。未检出相交也不能证明形态美观或现实中可以完成该动作。

逐帧检查使用原始浮点数据，选帧截图的姿势码保留项目自身的舍入精度，因此边界处可能有微小差异。帧号从 0 起。初筛和复测均针对本轮 Next 02，独立于 Next 01 的外观对照。

## 2026-12-12 本地验收记录

使用 `body-next2.glb`，SHA-256 为 `1e1d167353de4575a147e74738a52a88aa45d9bbc141f05405a38776e07d5d01`。本次使用 26 份项目动画文件和 1 份本机额外 Air Flare。下图表是网页弹性层开启时的两轮检测。不同历史版本包含同源帧。

| 样本 | 数量 | 初筛相交 | 复测相交 |
| --- | ---: | ---: | ---: |
| 基础静态和 B-boy 底姿 | 10 | 5 | 1 |
| 主线全旋 `flare-arm8legs-v3r3` | 162 | 80 | 2 |
| 其余 14 份全旋和旧档 | 2,268 | 1,193 | 107 |
| 编辑种子应用后的整段全旋 | 162 | 84 | 1 |
| 额外 Air Flare | 661 | 394 | 118 |
| 合计 | 3,263 | 1,756 | 229 |

2,682 组不同的原始旋转和位移覆盖全部帧。1,531 个原有相交帧清零，225 帧仍有相交。另有 4 帧新增局部相交，包含主线第 6、71 帧、`flare-arm8leg-v3r3` 第 160 帧、`flare-arm8legs` 第 71 帧，交线总长分别为 0.057、0.775、0.924、0.324 mm。接下来的优化需同时关注退步和原有异常。不能由通过比例推算组织材料精度。

项目还原了 30 条用户姿势与手工编辑关键帧。检查了本机六份对应网站库的 7 条有效记录、1 条历史版本和 1 条可读草稿，重复保存分别测。39 条中 38 条未检出相交。项目内置的 Air Chair B 底姿在复测时无交叉，本机保存的变体仍有大腿根和髋部穿插。另有 44 条动画选帧按姿势码独立复测。12 月 5 日交叉内收背面和另一版 Air Chair 仅有部分关节摘要，未用推测值补齐。未读取被删除的库项目。浏览器原始数据、个人姿势码、本机导出的截图和外部动画均不提交 Git。

### 重点发现

- 早期用户反馈的髋部撕裂姿势、宽分腿 Air Chair A、转头、5 个编辑种子关键帧和 22 个旧工程关键帧在最终网格中未检出相交。双手倒立、单手倒立、两种内置 Air Chair 都保持原关节角度。三角撑仍有大腿贴腹、两侧大腿和左臂接触的问题。
- 主线全旋 162 帧中 160 帧未检出相交。托马斯旧稿 `flare-arm4` 与 `flare-arm5` 合计 101 帧仍有相交，其中部分手臂轨迹进入躯干或头颈。编辑种子应用后第 56 帧存在明显左手穿过左大腿。额外 Air Flare 的 118 帧以大腿根、髋部为主，另有头臂重叠。解决时应保留原始编辑通道，单独对比建议的接触姿势。
- 膝窝两侧各 15 组屈伸扭转，共 30 组局部检查均无相交。150° 屈膝、20° 扭转时，Next 01 每侧 476 对，Next 02 每侧 0 对。150° 屈肘、交叉、深环抱加拱背，以及按 1° 递增的 113° 至 120° 环抱样本通过对应区域检查。超出这些组合仍可能发生碰撞。
- 躯干独立扫描每个姿势 53,466 个三角面，8 个姿势的腰段左右局部体积变化绝对值不超过 0.65%，复位偏差为 0。相同方法测得深收腿时左右髋区域体积估计分别减少约 18.4% 和 14.1%。这些是对切面封口后所得的几何估计，局部肌肉体积仍需改善。
- 重新打开 Blender 工程核验 7 个资产哈希、骨架与驱动，样本中颈部和手腕接缝峰值均为 0 mm。浏览器端同时验证桌面和触屏视口的换模、素体、手型、发型、表情、PNG 下载和连续帧导出。

若需要在本地报告中直接回放静态姿势，可将姿势审计时同一顺序的 `[{name,source,code}]` 清单追加到 `next02-report.mjs` 的输出目录和动画报告 JSON 参数之后。报告会写入对应姿势的运动通道并链接本机 8989 端口。个人库报告应保留在本地。

### 回放稳定性

3,263 帧全部完成 GPU 回读，运行错误为 0。输入和渲染后的最大关节角偏差均小于 0.000004°。每段回到起点后，骨架矩阵、形态键和顶点位置缓冲的最大误差为 0。完整几何测量还检查了退回 T 姿，最大误差为 0 mm。

仍有 9 帧的弹性层局部顶点相邻变化超过 20 mm。涉及额外 Air Flare 的 64、75、111、187、308、432、551、609 帧和旧稿 `flare-arm4` 第 105 帧。主线全旋峰值在第 154 帧，约 10.9 mm。数值取自绑定空间，和实际世界坐标的运动距离有区别。后续需核对过渡帧是否能看出突跳。外部动作中第 552 和 553 帧另有头臂穿插。
