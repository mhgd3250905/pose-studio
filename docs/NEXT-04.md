# Next 04 分段髋关节

2026-12-12。可从模型菜单选择「Next 04 · 分段髋关节」，或打开 `/?body=next4&clean=1&anim=base-tpose`。本版只展示素体，原有穿搭偏好不变。默认入口仍为关节 r3，V5 和 [Next 03](NEXT-03.md) 仍可选择。用 X 隐藏关节和操作环。关闭软组织可以观察基础蒙皮。

## 建模和运动

- Blender 重新制作骨盆下缘、球头与大腿上段。骨盆和左右腿是三片独立曲面，两个球头和骨盆下缘各自封口。无跨接三角面。骨架仍为 56 骨，沿用原动作格式、头部、手部、前脚掌和膝部形态键。髋部可绕任意轴转动，原有关节限位选项仍由编辑器管理。
- `tissue-sockets.js` 把抬腿和沿股骨轴的自转分开。抬腿带动大腿整体。自转在封闭截面上按周向插值，靠近膝盖逐步恢复原始旋转。膝、小腿和脚仍指示朝向。接近反向时收圆截面，避免依赖上一帧的转轴。
- `tissue-contact4.js` 在骨盆局部空间读取五圈腰腹截面。高抬、斜收或两腿靠近时，整圈大腿按同一接触平面受压，侧面适量摊开。关节位置和旋转不参与修正。`tissue-next4.js` 每次先重建上段，再算屈膝贴合，保留原有躯干、手臂、足底和颈部处理。
- `tissue-socket-normals.js` 在接头附近混合朝向相近的表面法线。素体检查仍显示几何面的明暗，交线检测直接读取网格。局部接缝仍可见，尤其正面站立、背面和横叉。接头内允许嵌入。接触模型近似皮肤挤压，未求解内部肌肉应力，不能保证全身不穿插或严格等体积。

## 臀部轮廓调整

相对 `db80d15`，重新塑造骨盆后侧与下缘。原下缘接近水平，侧面高抬腿时显得方。现在收口中心稍向后移，左右两侧按各自截面的宽度形成圆弧，保留中央过渡。臀部向后增加约 7.7 mm，整体宽度不变。以静立骨盆最低点以上 2 mm 的水平面切取底部，切线沿前后轴的跨度从 77.1 mm 减至 36.7 mm。这个数值只描述下缘的平缓程度。

两版 GLB 的变化限于主网格位置、法线和相应的后侧包围边界。左右腿的顶点位置和法线、骨架、权重、动作、接触逻辑均未改。Blender 绑定工程复验通过。旧截图没有姿势码，按画面中的关节投影近似复现。两版使用相同骨架角度与相机检查该姿势、站姿、正抬 90°、双腿深收、后斜、背面和横叉，各取全景及局部。新版这 7 个姿势均未检出球头接口外相交。

本次几何复测包括 90 组转腿、83 个姿势和选帧，以及 3,263 帧动作。90 组大腿截面数据与调整前逐项相同。接口外相交面对数逐帧与调整前一致。按下文 flare-arm4 顺序复测替换初筛后仍有 117 帧存在相交，其中主线全旋为 0 帧。83 个姿势和选帧中仍有 5 个存在相交。下文的 GPU 播放记录属于初版。

同机位对比命令如下，原版取自本地 Git。

```powershell
New-Item -ItemType Directory -Force out/seat04
git archive --format=zip --output=out/seat04/old.zip db80d15 site/model/wardrobe/body-next4.glb
Expand-Archive -LiteralPath out/seat04/old.zip -DestinationPath out/seat04/old
node tools/wardrobe/next04-seat-review.mjs out/seat04/review out/seat04/old/site/model/wardrobe/body-next4.glb site/model/wardrobe/body-next4.glb
```

## 初版测量和边界 · db80d15

下表采用两版同一右腿姿势。沿股骨轴离髋关节 80 mm，量过轴心的前后厚度。测量方向跟随抬腿，转脚时保持固定。单位为 mm。

| 姿势 | Next 03 | Next 04 |
| --- | ---: | ---: |
| 站立 | 163.74 | 164.86 |
| 向前抬平，脚尖朝上 | 139.51 | 165.08 |
| 抬平并外旋 90°，脚尖朝侧面镜头 | 135.24 | 165.08 |
| 抬平并内旋 90° | 132.07 | 165.08 |

两版各测 90 组左右腿前抬、侧抬与轴转，范围为 0–110° 抬腿、±90° 轴转。04 距髋 80 mm 的抬腿方向厚度为站立的 98.96%–100.13%。距髋 120 mm 处在深抬时最低为 88.52%。沿轴 70–220 mm 每隔 5 mm 取样，同一抬腿角只转脚时厚度和宽度变化均小于 0.001 mm。04 无截面缺失。4 组站立内旋双脚相交，两版相同。另测 10 组混合角度的四元数换号与轴转跨越 ±180°，换号偏差为 0，179.999° 到 −179.999° 最大顶点位移 0.0064 mm 以内。

桌面和触屏模拟通过模型菜单切换、直接访问、软组织开关、复位、无衣鞋请求检查。Blender 4.5.15 重开核对 56 骨、独立转腿、膝驱动、11 种发型及无发、12 种表情。主网格静态最大偏差小于 0.000067 mm。网页按同一姿势和机位输出 24 个姿势共 48 组远近对比。

网页逐帧回放 2,440 帧项目动作、162 帧编辑动作和 661 帧额外 Air Flare，共 3,263 帧。关节最大偏差低于 0.000004°，回零漂移为 0。网格初筛合并重复输入后共 2,682 组。旧稿 flare-arm4 的肩部辅助骨依赖播放顺序，两版均从头连续复测得到 48 帧相交，按此结果替换初筛。以下分别按两版的接口口径统计。

| 样本 | 03 相交帧 | 04 接口外相交帧 |
| --- | ---: | ---: |
| 主线全旋 162 帧 | 0 | 0 |
| 额外 Air Flare 661 帧 | 19 | 2 |
| 其他动作及旧稿 2,440 帧 | 115 | 115 |
| 总计 3,263 帧 | 134 | 117 |

17 帧只在 03 检出，0 帧只在 04 检出。Air Flare 余下的第 552、553 帧是头和左臂相交。04 全部帧累计 2,958,360 对相交面，2,912,395 对在球头接口内，其余 45,965 对。另查 39 条可还原记录和 44 个动画选帧，两版均有相同的 5 个样本检出问题。Air Chair B 的计数从 384 对变为 191 对，三角撑从 517 对增至 702 对，仍有腿与腰腹、另一条腿和手臂穿插。「交叉内收背面」和「Air Chair 12-05」缺少完整姿势码，未计入上述记录。

**相交统计口径**　03 沿用连续皮肤的原有规则，排除静立已有的相交面对。04 记录全部交线，另列设计允许的球头接口。腿侧整个三角面须落入建模时指定的球头区域，另一面须属于躯干且静立时面心距同侧髋关节不超过 165 mm。交线两端在当前姿势也须处于该半径内且越过中线不超过 25 mm。除此之外一律计入剩余相交，包括静立时已有者。交线和面数受网格密度影响，无法直接换算成穿入深度或可见面积。

## 复现

从仓库根目录运行，使用 Blender 4.5.15 后台模式。输出工程需用未占用的文件名。03 的头部原样复用，因此先从 03 采集表情和发型。网页 GLB 的 SHA-256 为 `392e4137f304d504cbe22203463ecd5f9c897e4ca07e2ef10c21d2776379c257`。Blender 提供四边面源工程和绑定工程。网页端的动态滑移、压缩与接缝法线需在 Studio 中查看。

```powershell
New-Item -ItemType Directory -Force out/next04
node tools/joint/forefoot/prepare-blender-source.mjs site/model/wardrobe/body.glb out/next04/base.glb
$env:POSE_BODY='next3'
node tools/wardrobe/next02-face.mjs out/next04/face.json
blender --background --factory-startup -t 3 --python-exit-code 1 -P tools/wardrobe/next04_body.py -- site/model/wardrobe/body-next3.glb out/next04/base.glb site/model/wardrobe/body-next4.glb out/next04/Next04-source.blend
blender --factory-startup -b out/next04/Next04-source.blend -t 3 --python-exit-code 1 -P tools/wardrobe/next04_studio.py -- out/next04/base.glb site/model/wardrobe/body-next4.glb out/next04/face.json out/next04/Pose-Studio-Next-04.blend
blender --factory-startup -b out/next04/Pose-Studio-Next-04.blend -t 3 --python-exit-code 1 -P tools/wardrobe/next04_studio.py -- --check site/model/wardrobe/body-next4.glb
node tests/next04-studio.mjs site
node tests/next04-hip.mjs out/next04/angles
node tools/wardrobe/next04-review.mjs out/next04/review
$env:POSE_BODY='next4'
$env:POSE_AUDIT_GPU='1'
node tests/next02-animations.mjs site out/next04/playback
node tests/next02-library.mjs out/next04/timeline --sweep
node tests/next02-library.mjs out/next04/ordered-next4 --clip site/anim/flare-arm4.json
```

带外部动作时，在回放命令和 `--sweep` 命令末尾追加同一动画路径。以 `node tests/next02-library.mjs out/next04/poses` 后接本地姿势清单。用同样输入复测 03，将 03 的时间线、姿势、按序复测放到 `baseline-timeline`、`pre-audit`、`ordered-next3`。运行 `node tools/wardrobe/next02-report.mjs out/next04 out/next04/playback/anim.json`，需要本机回放链接时再按原顺序追加展开的姿势清单。个人姿势、工程和审阅页保留在本机。
