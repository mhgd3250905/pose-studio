# 《世间万物》选用版与 Studio 模型

2026-12-13。与 Hub 的本机总索引、三份素材标记和 ZIP 内同名母版逐一对照。新增 36 项、36 份文件、19,467,020 字节，另复用 8 个已登记的 EP948 模型。登记数组 `out/hub-cloud/things/entries.json` 的 SHA-256 为 `2e018a93f99ec925bffb8d9f455f49aa791d5acf61535411801cc3af82792c40`。本页记录本地转换与技术实测，云端回读和独立安装结果另查 [计划](HUB-PLAN.md)。

## 来源

下列路径从 Hub 本机《世间万物》开始。三组各有一份 `素材标记.md`，`Preview.png` 和 `Renders/` 仅供对照。ZIP 直接在内存中读取母版，三组均与目录中的原始文件逐字节摘要一致。未改写、发布 ZIP、母版、参考图或生成脚本。转换过程关闭 Blender 脚本自动执行。

| 选择 | 母版、ZIP、制作资料 | 母版 SHA-256 |
| --- | --- | --- |
| 实物/塞百问 | Sandwich_3D2D.blend · Sandwich_3D2D_Physics_Asset.zip · 制作源脚本下 build_sandwich.py、pack_collision.py、add_physics_demo.py · 35 张透明图 | `5a6476c559ea8365c04ea2497da3123178185f70e699761c34f4f38d8bf75781` |
| 实物/汉堡王麦芬/厚涂手绘版 | Breakfast_Muffins_3D2D.blend · Breakfast_Muffins_Gouache_Asset.zip · 制作源脚本下 build_muffins.py、paint_textures.py、gouache.py、颜料贴图 · 32 张透明图 | `b40aae06cecc01ce117da6e200135528c9015dbb9c0cad40deff9f6b336c3287` |
| 人物/短发卫衣男/PoseHub-V5手绘参考版 | PoseHub_V5_Sketch_Style.blend · PoseHub_V5_Sketch_Style.zip · 本目录无生成脚本 · 4 张透明图 | `a8595ab2004b39b877a88d1046b2c827d2469de5c02952658331a1b4d45a8a9f` |

ZIP 摘要随各条目 `source.archiveSha256` 保存。实物/汉堡王麦芬上层的早期画风另存，不与厚涂版混合。短发卫衣男的 Relaxed、成年圆寸、PoseHub-V5版、原姿态版和卫衣发型版均为非选用历史变体。手绘版下试姿副本为 h-standing-side-crunch 第 31 帧，弯肘处袖口与皮肤、抬腿侧衣摆与裤面有交叠，仅作问题记录。

## 查找与使用

| ID | 来源场景与部件 | 能力及限制 |
| --- | --- | --- |
| `sandwich-deluxe`、`sandwich-classic` | 01 火腿黄瓜 19 件、02 经典生菜 10 件。两款都含 3 块独立方蛋 | 整件 GLB。组装高度分别约 9.17 和 8.76 cm，宽均约 18.43 cm。03 刚体场景仅保留在母版 |
| `sandwich-stack` | 19 个 `sandwich-part-*` 模型，含面包 2、芝士 2、方蛋 3、生菜 3、黄瓜 6、火腿 3 | 按 world 格式拉取，依赖由 CLI 安装。按零件 ID 改位置、调色、重排。经典款芝士与菜叶形状有差异，不能直接删掉火腿黄瓜后当作经典版 |
| `muffin-cheese-egg`、`muffin-beef-cheese`、`muffin-beef-egg`、`muffin-all` | 01 芝士蛋、02 牛肉芝士、03 牛肉蛋、04 牛肉蛋加芝士。分别为 4、4、4、5 件 | 整件 GLB，高约 4.94、4.59、5.95、6.14 cm。含芝士最宽约 12.71 cm |
| `muffin-part-*` | 05 独立库。bottom、top、bun-bottom、bun-top、cheese、egg、beef | 麦芬上下胚、汉堡上下胚、芝士、太阳蛋、牛肉。蛋黄跟随蛋白。独立库用于另行摆放，没有各款一键重组配方 |
| `hoodie-v5-sketch` | 57 个可见根网格，含转网格的曲线，高约 1.77 m | T 字展示物，可整体移动和缩放，不含隐藏人体母模、骨架和换装接口。不能套动作或用作 Next 03 人体 |
| `grip-32` | Studio gripSchema 规格圆柱，中心为原点，轴沿局部 Z | 直径 32 mm、长度 165 mm。几何尺寸已验，需传入手侧才会附着。本次未验证手指接触、握力或防穿插 |
| `ep948-studio` | Hub 95834141 的 layout-v7 与 manifest，1 件背景及 5 组布置共 8 件，含 2 把 45 cm 座高椅 | world 保留位置、偏航和背景色，主光与补光近似。条目另存原光照与色板。计时器和训练包未列入原布局，仍可独立拉取。未复刻镜头过门、物件退出与定制着色器 |

导出统一使用米、Y 向上，人物正面向 +Z。食物和人物的原点落在底面包围盒中心。原稿食物相对人体过大，三明治取母版 0.025 倍，麦芬取 0.03 倍，人物为原尺寸。食物比例供场景摆放，未经商品实测。GLB 自包含，单件最大 6,842,324 字节。目录、GLB JSON 区与场景经常见私有路径、外链和敏感字段检查。

## 验收与保留项

- Chrome 用项目的 `createAgentWorld` 和实际 GLTFLoader 加载 34 个模型。逐个比对包围盒和纹理数，未见丢图或资源请求失败。19 件重组外接尺寸与整件在 0.01 mm 容差内相同。三组场景通过 snapshot 序列化、清场、重载并对比对象坐标和灯光。组合演示将两件食物放大两倍，人物缩小一半，麦芬调色。
- 六套动画各有一个 GLB 剪辑，每条移动轨道 120 帧，30 fps。Three.js 播放器复核第 1、60、120 帧，展开后合回原高度。Studio 当前场地只载入静态首帧，没有接动画播放。Blender 重新导入六个 GLB，在第 1、15、30、45、60、75、90、105、120 帧分别做 BVH 三角网格相交检查，54 个样点的独立食材主网格之间均为零相交。未覆盖叶脉和蛋黄子网格、逐帧动力学、刚体或服装碰撞。
- 对照图 `out/hub-cloud/things-check/compare.png` 首行为三份源预览，下方用选用场景的正交相机方向自动取景。原始描边未导出。三明治与卫衣保留几何和材质基础色，程序明暗、微纹理和墨线需另行烘焙。麦芬从 13 张内嵌颜料图重建局部 XY 与 XZ 投影，按面选择贴图，原渐变接缝未精确复原。技术可加载与画风确认分开验收。
- 后续如需原片表现，单列处理材质烘焙、描边、GLB 时间轴播放、物理代理与 V5 到 Studio 的骨架及衣物适配。没有获得作者对本轮造型的体验确认。

## 本地复现

在 Studio 根目录执行。前两个输出目录须为新目录。最后一个参数指向已生成的 601 项增强版。仅测试时可省略末尾《世间万物》目录，此时不生成源图对照。

```powershell
$blender='F:/codex-tools/blender-4.5.15-posehub/blender-4.5.15-windows-x64/blender.exe'
& $blender -b --factory-startup --disable-autoexec --python-exit-code 1 -P tools/hub-pilot/things.py -- ../3D-Pose-Hub/世间万物 out/hub-cloud/things-work2
node tools/hub-pilot/things.mjs out/hub-cloud/things-work2 out/hub-cloud/things ../3D-Pose-Hub out/hub-cloud/full
$env:CHROMIUM_PATH='C:\Program Files\Google\Chrome\Application\chrome.exe'
node tests/hub-things.mjs out/hub-cloud/things out/hub-cloud/full out/hub-cloud/things-check ../3D-Pose-Hub/世间万物
& $blender -b --factory-startup --disable-autoexec --python-exit-code 1 -P tools/hub-pilot/things-check.py -- out/hub-cloud/things out/hub-cloud/things-check
```
