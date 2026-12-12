# Next 03 髋臀与大腿根

独立球头与分段骨盆版本见 [Next 04](NEXT-04.md)。本页记录连续素体的当前实现与历史结果。

2026-12-12。基于 [Next 02](NEXT-02.md) 和同一套关节数据。打开 `/?body=next3&inspect=1&clean=1&anim=bboy-stand` 或从模型菜单选择 Next 03。使用 X 隐藏操作环和关节点。关闭软组织可以查看新底模的基础蒙皮。默认入口仍为 r3，V5 与旧版 Next 保留。

## 当前试用版 · 髋前贴合与转腿

沿用 `538fc05` 的皮肤、骨架和权重，只调整 Next 03 的实时变形。用 `?body=next3&inspect=1&clean=1&anim=base-tpose` 试用。在查询参数后追加 `&hipSolver=original` 对照上一版，或追加 `&hipSolver=legacy` 查看更早的无滑移模式。使用姿势链接时，查询参数放在 `#p=` 之前。

- 轴转时，大腿根、髋、腰和臀部使用同一个去除部分轴转的方向。膝、脚和操作骨骼保留完整旋转。双腿大幅分开时，平滑过渡到原有的裆部拉伸方式。按变形后的局部三角面更新着色与描边法线。
- 抬腿时，髋前折线连接圆润的大腿前侧和下腹。夹角变小时，两侧向同一个随姿势移动的接触面靠拢，腹侧向内移动有上限。接触方向取自骨盆坐标系，独立于相机。此处模拟接触形状，未计算材料应力或精确的体积守恒。
- 验收时先检查侧面、斜前方的弧线连续性和折痕，再看截面、相交位置和骨骼误差。投影重叠、表面接触与三角面穿插分别记录。不能用相交数量单独判定视觉效果。

### 复测

```powershell
node tests/next03-roll.mjs out/next03/roll
node tests/next03-thigh.mjs out/next03/fold --default
node tools/wardrobe/next03-roll-review.mjs out/next03/fold-review
```

同一底模、关节和相机对照图见输出目录中的 `profile.png`（90°、140°）、`contact.png`（120°、140° 和斜前方）、`limit.png`（160° 压力测试）和 `compare.png`（平抬后轴转）。站立、前抬、侧抬共 70 个全身姿势，另有 222 个轴转采样。距髋 80、120 mm 的截面中，固定抬腿角度后，在五档轴转间的最大前后厚度差由 17.91 降至 1.03 mm。右腿平抬、脚尖朝上时，距髋 80 mm 处股骨轴到前侧皮肤的距离由 38.21 增至 74.13 mm。中立姿势顶点一致，转腿后回零的法线一致。射线从内侧进入骨盆时宽度记为空，不视为零。

正式对照使用 39 条可还原姿势和 44 条极端选帧，仍有 Air Chair B 变体及 4 条选帧能检出相交。在 3,263 帧中按序复核 `flare-arm4.json`，与上一版同为 134 帧存在相交，无新增相交帧和部位组合。主线全旋 `flare-arm8legs-v3r3.json` 的 162 帧未检出相交。上述结果只涵盖该批输入。

额外的直腿高抬测试不计入动作库。140° 时，沿股骨距髋 160 mm 的中央带（左右 4.5 mm）里，朝腹部方向的腿面与腹面投影先后次序恢复，局部间距约 4.5 mm。放大后折痕仍有局部双边。130° 及以上的试姿仍有网格自交，160° 时侧面仍有折角，该姿势的相交三角面对数从 817 增至 882。

## 上一版 · 圆润腿型与转髋（538fc05）

相对 `1ca2c1b`，本次只改 Next 03。网页底模的 SHA-256 为 `8f0f5035af87b89e7292b5377afad1e8e362777f35e39fdb38de72f318a1b91c`。Blender 4.5.15 重开工程后，躯干及四肢 53,669 个顶点与网页静态模型的最大偏差为 0.000095 mm，颈口和腕缝偏差为 0。骨架、拓扑和权重不变，10 个屈膝形态键随新轮廓重算。网页上的动态变形需在 Studio 中观察。

**静态轮廓**　`next03_hip.py` 保留各圈自己的大小与椭圆方向，减弱大腿中段的局部肌肉起伏，并沿腿长平顺衔接。膝盖和骨盆中央保留原形。距中线 80 mm，沿前侧高度 750–920 mm 每隔 5 mm 采样，最大弦线内凹从 6.25 降至 1.36 mm。左右腿高度 580–700 mm 的 50 个截面平均宽度从 119.72 变为 119.22 mm。

**动作变形**　`tissue-thigh-twist.js` 把股骨绕自身的转动与摆腿分开，靠近骨盆的皮肤少跟转，越靠近膝盖跟转越多。深屈膝时缩短过渡范围。总转角接近 180° 时逐渐退回原绑定，仍有辅助骨翻转风险。`tissue-thigh.js` 在大腿和下腹两侧测量余隙，抬腿时按前侧厚度损失回填并限制挤压。它与原有深屈髋处理配合，不改变用户输入。这是实时表面变形近似，未求解肌肉内部应力。

### 同底模对照

本节数据记录当时的变形，可用 `&hipSolver=original` 重现。加 `&hipSolver=legacy` 关闭当时的两项变形，静态腿型不变。沿股骨轴距髋关节 120 mm 处，穿过轴心的左腿前后厚度如下。单位为 mm。

| 正抬角度 | 0° | 45° | 75° | 90° | 110° |
| --- | ---: | ---: | ---: | ---: | ---: |
| 原变形 | 162.8 | 148.0 | 131.9 | 123.1 | 136.2 |
| 当前变形 | 162.8 | 164.8 | 164.5 | 164.2 | 156.2 |

左右腿每 5° 从 0° 正抬到 110°，另在 6 档屈髋角各测试正负 30°、60°、90° 轴转，合计 118 个不同姿势和 12 次回零复核。髋腿相交姿势从 48 个降至 0 个。6 个站立内旋姿势仍有双脚相交。0–90° 的轴心和向外 30 mm 共 76 个厚度样本为静立的 99.44%–102.67%。仅代表指定截面，不代表整条腿等体积。

### 与上一版完整模型对照

桌面和触屏视口通过，躯干 11 姿势回归通过。按下文同一口径检查 3,263 帧，GPU 回放错误和复位漂移为 0。主线全旋 162 帧均未检出相交。旧稿及其他样本在内的相交帧从 225 降至 134。变化均来自额外 Air Flare，消除 99 帧，新增 8 帧大腿前内侧局部自交，帧号为 166、174、175、179、191、192、198、200，每帧 1–3 对。弹性层最大相邻帧变化为 25.67 mm，出现在第 609 帧，按绑定空间计算。

39 条可还原记录仍有 38 条未检出相交。个人库 Air Chair B 变体由 446 对降到 384 对。另测 44 个动画选帧，4 个留有相交。下文的 124° 双腿深收样本在 X 90、Y 1020 mm 的腹腿间隙由 14.7 增至 19.8 mm。

## 初版记录 · 1ca2c1b

以下形体和测试数字保留作历史对照。当前结果见上文。

### 形体和变形

静立时，原来骨盆的一圈网格分成两侧腿环时切向变化过快。建模脚本从胸廓下缘追踪到左右大腿的纵向顶点列，平顺过渡，重新分配臀部后外侧的饱满度。保持顶点编号、骨骼、权重、双手及头部接口。只对 Next 03 执行这一步。

深屈髋时还有另一处问题。原来的大腿前侧随多根辅助骨转动，被拉薄后和下腹之间留下明显空隙。原有防穿只处理深屈髋伴内收的挤压。即使臀后侧已经饱满，前面也可能显得缺一块。

- `site/tissue-flexion.js` 在大腿局部坐标中估计前侧厚度损失，在骨盆坐标中采样腹部位置。按余隙限制回填，沿网格传播位移，减少对两腿共享的内侧折线的影响。
- `site/tissue-glute.js` 对髋部区域封口后积分，按左右两侧的体积损失和受力面积估计补偿幅度。在臀后侧和外侧分散尖锐折角，保留中央过渡。
- `site/tissue-trunk.js` 在分腿且压力集中于腰下端时，主要调节靠近髋部的两圈，避免上腰跟着变宽。控制器先撤销上一姿势的位移，再计算当前姿势。
- Blender 工程包括静态形体、可编辑骨架、手型、发型、表情和 Next 02 的样衣。网页上的动态组织计算不随 GLB 或 Blender 文件运行。衣鞋没有重新制作。

### 同姿势测量

深屈髋样本的两侧髋关节屈曲 124°，各外展 12°，膝屈 142°，下脊柱、上脊柱和胸廓分别前屈 8°、12°、12°。两版使用相同关节角和机位。以下数值只描述模型表面，不能当作人体测量标准或真实肌肉参数。

| 指标 | Next 02 | Next 03 |
| --- | ---: | ---: |
| 静立，臀后外侧轮廓相对弦线内凹 | 7.51 mm | 2.07 mm |
| 静立，臀腿交接处后斜侧切线转角 | 10.62° | 0.94° |
| 静立，左大腿截面前后厚度 | 161.3 mm | 164.1 mm |
| 深屈髋，同一取样距离的前后厚度 | 99.2 mm | 113.7 mm |
| 深屈髋，左腹腿间隙示例 | 33.8 mm | 14.7 mm |
| 深屈髋，左右髋区域体积估计损失 | 18.4% / 14.1% | 7.5% / 4.7% |

轮廓在 755 和 920 mm 高度间拉弦，取 835 mm 处的差，切线使用 870 mm 上下各 5 mm。截面在距左髋骨骼原点 110 mm 处，沿大腿局部轴切取，统计前后方向的跨度。腹腿间隙用射线与三角面求交，示例为固定骨盆姿势下世界 X 90、Y 1020 mm，沿 Z 测量。X 90、100、110 mm 与 Y 1000、1020、1040 mm 组合的 9 个点均缩小并保持正间隙。这些取样与屏幕上的投影宽度不同。

### 复测与限制

网页模型 `body-next3.glb` 的 SHA-256 为 `a59c8b9f9918656e92a4a78576669dd545eae0f493fdbaba6560bfbde6d6d7a7`。桌面、触屏视口、模型切换和恢复穿搭通过。Blender 4.5.15 LTS 重开工程后核对 7 份资产、56 根骨骼、网格和权重、表情及发型。躯干四肢 53,669 顶点，和网站静态形体的峰值偏差小于 0.0001 mm。颈口与手腕接缝在测试样本中最大偏差为 0。

网页躯干测试含 11 姿势，每个检查 53,466 个三角面，未检出严格相交。左右腰分区体积变化绝对值最大 0.832%。体积分区由绑定姿势划分，切口按浮动中心封口，跨区域挤压和大幅旋转会影响估计。外展 65° 时大腿分区仍可增加约 19%。额外压力测试中，两侧外展 95° 时髋区域约损失 18%。深屈髋样本改为 140° 配合外展 18° 时，腹腿等位置仍穿插，Next 02 和 Next 03 分别检出 475 和 478 对相交面。保留原动作，不通过限制角度绕过问题。

全身检查覆盖 76,962 个顶点和 153,572 个三角面。共享顶点、仅相切、共面或完全包含等情况可能不计入。项目 26 份动画和本机额外 Air Flare 共 3,263 帧，包含相同动作的不同历史稿。GPU 回放逐帧读回，错误为 0，姿势角度最大偏差小于 0.000004°，回首帧骨架、形态键和顶点缓冲漂移为 0。前后帧弹性层的最大局部变化约 22.97 mm，出现在额外 Air Flare 第 64 帧。关闭屏幕空间描边的单遍预览另有旧版手部更新顺序问题，跳帧时曾观察到约 0.97 mm 的偏差。正式 GPU 回读保留默认描边。

| 同顺序核对后的相交帧 | 帧数 | Next 02 | Next 03 |
| --- | ---: | ---: | ---: |
| 静态和 B-boy 底姿 | 10 | 1 | 1 |
| 主线全旋 `flare-arm8legs-v3r3` | 162 | 2 | 0 |
| 其余全旋和旧稿 | 2,268 | 115 | 113 |
| 编辑种子应用后的全旋 | 162 | 1 | 1 |
| 额外 Air Flare | 661 | 118 | 110 |
| 合计 | 3,263 | 237 | 225 |

全库并行初筛合并相同输入后为 2,682 组。此前 Next 02 的 229 帧和本轮 Next 03 的 222 帧来自这种初筛。肩部辅助骨采用连续旋转展开，跳帧和从头播放旧稿 `flare-arm4` 会有不同结果。两版都从第 0 帧按序重测该旧稿，162 帧逐帧相交对数一致，均有 48 帧相交，替代初筛的 40 和 45 帧。上表和本地报告按这个口径汇总。消除 16 帧，新增 4 帧均为额外 Air Flare 的右大腿内侧自交，第 183、184、305、429 帧各 1 对，交线长 0.056–0.082 mm。交线长度不能换算成穿入深度。

39 条可完整还原的用户和项目记录中，38 条未检出相交。个人库一个 Air Chair B 变体仍有髋腿相交，475 对降至 446 对。另测 44 条动画选帧。两条仅有部分关节摘要的历史动作仍缺原码。私人姿势、报告、截图、工程和外部动画仅保存在本机。

## 复现

在仓库根目录运行，Blender 使用后台模式。输出的成品工程需使用未占用的文件名。下列环境变量只作用于当前 PowerShell 进程。

```powershell
$env:POSE_BODY='next3'
New-Item -Type Directory -Force out/next03
node tools/joint/forefoot/prepare-blender-source.mjs site/model/wardrobe/body.glb out/next03/base.glb
blender --background --factory-startup -t 3 --python-exit-code 1 -P tools/wardrobe/build-next.py -- site/model/wardrobe/body.glb out/next03/base.glb site/model/wardrobe/body-next3.glb out/next03/Next03-source.blend --next3
node tools/wardrobe/next02-face.mjs out/next03/face.json
blender --factory-startup -b out/next03/Next03-source.blend -t 3 --python-exit-code 1 -P tools/wardrobe/next02_studio.py -- out/next03/base.glb site/model/wardrobe/next2 out/next03/face.json out/next03/Pose-Studio-Next-03.blend
blender --factory-startup -b out/next03/Pose-Studio-Next-03.blend -t 3 --python-exit-code 1 -P tests/next02-blender.py
node tests/next03-studio.mjs site
node tests/next03-hip.mjs out/next03/hip
node tests/next03-thigh.mjs out/next03/angles
node tools/wardrobe/next03-thigh-review.mjs out/next03/thigh-review
node tools/wardrobe/next03-review.mjs out/next03/hip
$env:POSE_TRUNK_EXTENDED='1'
node tests/next02-trunk.mjs site out/next03/trunk.json
$env:POSE_AUDIT_GPU='1'
node tests/next02-animations.mjs site out/next03/playback
node tests/next02-library.mjs out/next03/timeline --sweep
node tests/next02-library.mjs out/next03/ordered-next3 --clip site/anim/flare-arm4.json
$env:POSE_BODY='next2'
node tests/next02-library.mjs out/next03/ordered-next2 --clip site/anim/flare-arm4.json
```

复现带外部动作的全量测试时，在回放命令和 `--sweep` 命令末尾追加同一个动画文件。个人姿势输入格式与 [Next 02](NEXT-02.md) 相同。报告目录下放置本轮 `timeline`、`poses`，以及 Next 02 对照 `baseline-timeline`、`pre-audit`。按序复测结果使用 `ordered-next2` 和 `ordered-next3`。运行 `node tools/wardrobe/next02-report.mjs out/next03 out/next03/playback/anim.json`，需要本机回放链接时再按原顺序追加姿势清单。

如需对比两个 Next 03 版本，将上一轮完整测试的 `timeline`、`poses`、`ordered-next3` 分别放入本次报告的 `baseline-timeline`、`pre-audit`、`ordered-baseline`。审阅图默认对比同一静态模型的两种变形。仅给审阅脚本设置 `POSE_BASELINE_GLB` 指向上一版 GLB，可同时对比静态形体和变形，左侧加载原文件，右侧加载网站现行文件。
