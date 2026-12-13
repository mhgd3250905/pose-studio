# Next 人体候选版 01（历史）

> 本页记录初代候选版。V4 默认人体见 [Next 03](NEXT-03.md)。

2026-12-12，基于本机 r4.10 的 `885232e`。当时默认入口为 r3。顶部「模型」旁的下拉菜单可在 r3、Next、V5 之间切换。Next 使用独立换装，`wardrobe=0` 会回到原合并模型。

## 本机查看

在仓库根目录运行 `python -m http.server 8989 --bind 127.0.0.1 --directory site`。以下入口带有 `clean=1`，便于排除旧穿搭和草稿的影响。日常编辑可以去掉这个参数。

- [白短袖、深色长裤和低帮鞋](http://127.0.0.1:8989/?body=next&clean=1&anim=bboy-stand&top=box-tee&bottom=barrel-pants&footwear=low-sneakers)
- [背心、短裤坐姿](http://127.0.0.1:8989/?body=next&clean=1&anim=base-sit)
- [单手支撑](http://127.0.0.1:8989/?body=next&clean=1&anim=bboy-airchair-a)

## 资产边界

| 部位 | 本版处理 |
| --- | --- |
| 胸廓下缘、腰、髋、腿、足底 | 在 Blender 重新构建连续表面，新增 35,624 个顶点。左右腿经同一条裆部弧线连接，脚底横向铺面。核心网格含 35,170 个可编辑四边面，导出时转为三角面。 |
| 肩胸、手臂 | 保留颈口、袖笼和腕口接口，在原布线上重新塑造胸肌、肩峰、上臂和肘部。这里仍沿用原有肩臂修正系统。 |
| 膝、髋 | 重分配髋部辅助骨权重。每侧髌骨辅助骨跟随一半膝角。离线计算膝窝贴合与膝前支撑，网页按屈膝角在每侧 5 个形态间连续插值。 |
| 头、手、骨架 | 沿用头脸、手型、前脚掌控制和 56 骨绑定接口，22 个可摆关节的顺序与姿势码保持兼容。发型和漫画表情由网页加载。 |
| 独立衣物 | `site/model/wardrobe/next/` 包含重裁的背心、短裤、短袖和长裤。保留内侧材质、衣物蒙皮和角度修正。鞋及其他款式复用原库。 |

新人体文件是 `site/model/wardrobe/body-next.glb`。原 r3、V5 和原衣物文件保持独立。模型加载失败会显示回退提示。缺少某件新衣物时会尝试原款。衣物仍采用蒙皮、遮挡和姿势修正，未引入全身布料物理。极限环抱时肩袖交界仍需检查，不能据膝部结果推断所有关节和穿搭。

## 重建

运行环境为项目本地 Node 依赖与 Blender 4.5.15 LTS。以下命令在仓库根目录运行，`blender` 可替换为本机可执行文件的绝对路径。重建会更新 Next 网页资产。最后一条命令须指定未占用的输出文件名，避免覆盖手工编辑的工程。

```powershell
New-Item -ItemType Directory -Force out/next
node tools/joint/forefoot/prepare-blender-source.mjs site/model/wardrobe/body.glb out/next/base.glb
blender --background --factory-startup -t 3 --python-exit-code 1 -P tools/wardrobe/build-next.py -- site/model/wardrobe/body.glb out/next/base.glb site/model/wardrobe/body-next.glb out/next/Next.blend
node tools/wardrobe/next-outfit.mjs
blender -b out/next/Next.blend -t 3 --python-exit-code 1 -P tools/wardrobe/next_studio.py -- out/next/base.glb site/model/wardrobe/next out/next/Pose-Studio-Next-01.blend
```

最终工程有 7 个带权重的网格、18 个辅助骨旋转约束和 10 个膝部形态键。默认隐藏骨架和叠加显示，便于看轮廓。摆姿时在大纲视图显示 `00 • Next rig` 并打开叠加显示。检查衣物下的底模时，可关闭核心网格的两个 Mask 修改器。网页保留完整的自适应关节修正、衣物修正、发型和表情。Blender 中手工编辑的改动需另行保存，重建脚本读取的是源模型和生成参数。

## 验证

```powershell
node tests/r3-next-compat.mjs site
node tests/r3-next-leg.mjs site out/next/knees.json
```

兼容测试对比 r3 和 Next 的骨架、关节变换、手型、脚趾、四个支撑点、发型、漫画表情、换装和旧分享码回读。V5 检查覆盖其导出的关节顺序。

膝部测试对左右各采样 15 组，含 90°、120°、150° 叠加正负 20° 扭转。关闭衣物遮挡后计算皮肤几何。表中为本版左膝无扭转的结果。异常边指边长超过原来的两倍或不足一半，压缩区指面积小于原来四分之一的三角面，按静止面积加权。两套网格在相同空间窗口取样，顶点数量不同。

| 屈膝 | 膝前距离中位数，r3 → Next | 异常边，r3 → Next | 压缩区，r3 → Next |
| --- | --- | --- | --- |
| 90° | 37.90 → 45.38 mm | 2.33% → 1.75% | 1.06% → 0% |
| 120° | 32.13 → 42.09 mm | 3.38% → 1.70% | 1.83% → 0.67% |
| 150° | 26.40 → 38.21 mm | 4.39% → 2.39% | 2.98% → 1.70% |

本轮 Next 两膝复位偏移均为 0 mm。上述样本中未发现面积增加到两倍以上的三角面，也未发现初始平滑相邻面夹角翻到 90° 以上。该检查不检测所有自交，仍需用同姿势、同机位查看轮廓。
