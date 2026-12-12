# Next 03 髋臀与大腿根

2026-12-12。基于 [Next 02](NEXT-02.md) 和同一套关节数据。打开 `/?body=next3&inspect=1&clean=1&anim=bboy-stand` 或从模型菜单选择 Next 03。使用 X 隐藏操作环和关节点。关闭软组织可以查看新底模的基础蒙皮。默认入口仍为 r3，V5 与旧版 Next 保留。

## 形体和变形

静立时，原来骨盆的一圈网格分成两侧腿环时切向变化过快。建模脚本从胸廓下缘追踪到左右大腿的纵向顶点列，平顺过渡，重新分配臀部后外侧的饱满度。保持顶点编号、骨骼、权重、双手及头部接口。只对 Next 03 执行这一步。

深屈髋时还有另一处问题。原来的大腿前侧随多根辅助骨转动，被拉薄后和下腹之间留下明显空隙。原有防穿只处理深屈髋伴内收的挤压。即使臀后侧已经饱满，前面也可能显得缺一块。

- `site/tissue-flexion.js` 在大腿局部坐标中估计前侧厚度损失，在骨盆坐标中采样腹部位置。按余隙限制回填，沿网格传播位移，减少对两腿共享的内侧折线的影响。
- `site/tissue-glute.js` 对髋部区域封口后积分，按左右两侧的体积损失和受力面积估计补偿幅度。在臀后侧和外侧分散尖锐折角，保留中央过渡。
- `site/tissue-trunk.js` 在分腿且压力集中于腰下端时，主要调节靠近髋部的两圈，避免上腰跟着变宽。控制器先撤销上一姿势的位移，再计算当前姿势。
- Blender 工程包括静态形体、可编辑骨架、手型、发型、表情和 Next 02 的样衣。网页上的动态组织计算不随 GLB 或 Blender 文件运行。衣鞋没有重新制作。

## 同姿势测量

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

## 复测与限制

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
