# Next 03 律动系列制作标准

以「律动训练」为基础版，胸腰合身、髋腿宽松。六件上装（含一体功夫连体服）、四条下装、四款鞋履，共十四件单品可以各自换色、穿脱。衣服和鞋单独建模，人体保留原样。

## 查看样衣

在项目的 `site/` 站点打开 `/?body=next3&inspect=0&clean=1&anim=bboy-stand`。点「换装」选整套或单件，按 X 隐藏关节和操作环。手机入口在「造型」。只用 `?body=next3` 时会先进入素体检查，点「恢复穿搭」或点一套搭配即可穿上。去掉 `clean=1` 后，Next 03 的衣柜选择与配色会单独保存。

| 搭配 | 上装 | 下装 | 鞋 |
|---|---|---|---|
| 律动训练 `flow-03` | 奶油白修身短袖 `fitted-tee` | 深石板灰宽松长裤 `loose-pants` | 复古生胶 `flow-shoes` |
| 轻跑训练 `flow-sprint` | 鼠尾草绿贴身背心 `fitted-tank` | 深石板灰宽松短裤 `loose-shorts` | 同款 |
| 热身训练 `flow-warmup` | 深藏青贴身长袖 `fitted-long` | 暖石浅灰宽松长裤 `loose-pants` | 同款 |
| 功夫连体 `flow-dragon` | 功夫明黄连体服 `jumpsuit` | `none`（一体连体） | 黄黑功夫 `retro-runner` |

## 打版

- **修身短袖**用 [上装纸样](../tools/wardrobe/next03-outfit.py) 的 `fitted_top`。以 Next 03 的 T 姿势为基准，单位为毫米。胸背从 6 mm 松量起步，弥合胸骨和肩胛凹陷。下摆在人体高度 975 mm 处起版，向外留出裤腰厚度。袖口、下摆、领口都向内翻边。
- **运动背心**保留短袖腰身，分别重排胸前和背部的布面。肩带两侧向内收，腋下沿肋骨下移。沿切平面修顺轮廓，再用三次 B 样条规则局部细分两次。领口一圈 192 段，每个袖窿 128 段。原始裁边相邻段的转角应小于 6°，单段长度小于 7 mm。包边宽度按距实际轮廓的距离计算。放大检查前领转肩带、肩顶、腋下最低点和后领，浅色滚条和内外线都应连续。
- **贴身长袖**保留短袖的插肩、胸腰和下摆。从上臂继续延伸至腕前，弯肘区加密，袖口收在横向约 629 mm 处。继承前臂扭转骨的影响，手腕可独立弯折。
- **薄款羽绒服**（`puffer-jacket`）用 `puffer_jacket` 在躯干按 5 mm 加密铺设 3D 横向充绒绗缝格与立领（无帽），腰侧补平呈利落直筒外套廓形，下摆自 950 mm 轻收并保留腋下垂臂避让与屈髋衣摆贴合；着墨前中哑光拉链、隐藏式拉链插袋、袖口与下摆压边及胸口织标。
- **宽松街舞长袖**（`oversized-long`）用 `oversized_long` 起版，直筒箱型不收腰，下摆垂落至 900 mm 上臀位置盖过皮带与裤腰（外轮廓全周预留 12 mm 以上裤腰净空，并配 `waistCutY: 0.955` 裤腰遮挡剔除），肩袖宽松并于腕口自然收罗纹；着墨肩前斜角撞色拼条、左右侧身竖向撞色拼片、落肩缝与双针下摆压线。
- **功夫连体服**（`jumpsuit`）用 `jumpsuit` 起版，从低立领一路无缝贯通胸腰、裆弓、双腿到腕口与脚踝收口（无腰缝，全套继承 Next 03 软组织与髋部 DQS 同步）；在 `wardrobe-finish.js` 中按裁片坐标绘制贯通肩袖与侧身裤腿的撞色侧条纹、前中全长拉链与领口/袖口/脚口压线；在衣柜目录标为 `fullBody: true`，穿上时自动置空下装并遮蔽全身被覆皮肤，改选下装时自动切回默认上衣。R88 补强了大腿内侧非交叉运动裆底（gusset）过渡：约束左右腿内侧顶点不越过中线 `x = 0`，将受限余量平滑转成裆底曲面并保持 `arch` 中线对称与法线朝外（消除大劈叉时 27 个反折三角面造成的毛毡发白/平涂暗斑，同时保持站立修身轮廓）。
- **宽松长裤、伞兵长裤、宽松牛仔裤和短裤**用 `loose_pants` 的同一组臀围、共用裆缝与纸样底座。裤腿单独定宽，膝部预留屈伸空间。宽松长裤口从 115 mm 处起版，屈踝时裤口前后分别给鞋舌和鞋跟让位；伞兵长裤（`parachute-pants`）采用宽松无束脚直筒版型，大腿与立体折裥膝部留足松量，裤管宽直垂落至 82 mm 开放裤口，前口轻抬自然落于鞋面之上、后侧垂盖鞋帮，配外侧工装贴袋与膝部双折裥明线；宽松牛仔裤（`baggy-denim`）采用重磅挺括直筒宽松剪裁（裤口 84 mm 自然堆叠鞋面，无束脚），配经典五袋弧形插袋、右侧怀表袋、金属撞钉、前中 J 字门襟明线、后腰 V 型育克、五边形后贴袋、细斜纹与克制水洗层次。短裤口从 600 mm 处起版，外侧提高，后侧在深蹲时随腿部受压形状调整。
- **R87 静态雕褶平顺化**：全套 10 件 Next 03 服装在 [打版脚本](../tools/wardrobe/next03-outfit.py) 中去掉了生硬的静态雕刻深折痕（如宽松长裤膝盖斜沟与脚踝 8 mm 窄带堆积、伞兵裤/牛仔裤硬折崖、上衣侧腰与腕口窄波浪），仅保留温和自然的垂坠余量与柔和收口弧度，在毛毡与潮玩搪胶等连续柔光画风下站姿挺括平整，同时完整保留原有廓形、裤脚抬升与 90° 抬腿衣摆搭接（`tests/next03-hem.mjs`、`tests/next03-pants.mjs`、`tests/next03-outfit.mjs` 通过）。
- **律动板鞋**（`flow-shoes`）及三款经典球鞋（`retro-runner` 阿甘复古跑鞋、`court-af` 空军厚底板鞋、`shell-toe` 经典贝壳头）同由 [鞋楦脚本](../tools/wardrobe/next03-shoes.py) 生成。鞋面、拼片、鞋底三材质联动衣柜配色（新增 `triple-white` 纯白经典与 `classic-rb` 红白蓝复古），鞋带和鞋口有实际几何厚度，鞋头随脚趾弯折，鞋舌与后跟部分跟随小腿：
  - `retro-runner`（阿甘复古跑鞋）：70 年代流线杏仁鞋头、微翘鞋尖、包头 3D 锯齿橡胶大底、双层楔形发泡中底与撞色后跟楔块、翻毛皮鞋头包片、独立侧翼与后跟贴片。
  - `court-af`（空军厚底板鞋）：29 mm 厚实建筑感平底杯底、中底凹槽与后跟立体横条、饱满圆润鞋头与车线挡泥片、饱满鞋领、长方形鞋带金属标牌与经典侧片。
  - `shell-toe`（经典贝壳头）：真实 3D 立体 7 肋辐射状贝壳防撞橡胶鞋头与交界横箍、复古平底杯底、原创双锯齿斜杠侧饰、宽鞋带与撞色后跟贴片。

## 接入下一件

1. 以 `site/model/wardrobe/body-next3.glb` 为尺码和骨架来源，改纸样参数，新建单品 ID 和对应 `next3/<id>.glb`。保留绑定矩阵和骨骼顺序。资产的 `extras.wardrobe` 要写明 `id`、`slot` 与 `fit: "next3"`。人体拓扑或顶点顺序变化时需重新量取截面并重建服装。
2. 在 [衣柜目录](../site/model/wardrobe/index.json) 的 `next3` 下登记，整套搭配加入 [NEXT3_LOOKS](../site/wardrobe-palettes.js)。首条是全新会话的默认穿搭。保留旧模型的目录、预设和用户选择。
3. 在 [衣柜](../site/wardrobe.js) 按实际开口调整遮罩。覆盖范围应退到包边内侧，尤其要给深领、袖窿和裤脚留出皮肤。用 `&bodymask=0` 检查真实接触，再切回正常显示。脱衣后应还原人体全部面片。
4. 衣物与人体共用场景内同一套骨骼，各有独立的网格和材质。[_DRAPE 的读取逻辑](../site/wardrobe-drape.js) 仅传递对应体表点相对初始位置的形变。三个分量依次为第 1 号人体图元的顶点索引、跟随比例、腋下受压系数或自由裤脚的有符号抬升量。背心的 `_STITCH` 让新增点跟随两个上一级点的位移。裤管保留独立膝部贴合。避免对同一区域重复施加旧版胸腰或手臂修正。
5. `_FINISH` 保存两组边距，`_BINDING` 标记包边，`_TAILORING` 保存裁片坐标。滚条、双线、袋口和胸标由 [材质代码](../site/wardrobe-finish.js) 在编辑器内绘制。通用 GLB 查看器只显示基础材质。新增不同剪裁时同步检查 [着色器](../site/toon-r6.js) 的宽度配置。

## 复现与验收

在仓库根目录运行。生成器使用 Python 和 NumPy，检查图和回归使用项目已有的 Node、Playwright 和 Chrome。前两条命令会重新生成本系列资产。只检查现有资产时从设置 Chrome 路径开始。

```powershell
python tools/wardrobe/next03-outfit.py
python tools/wardrobe/next03-shoes.py
$env:CHROMIUM_PATH = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
node tests/next03-outfit.mjs
node tools/wardrobe/next03-outfit-review.mjs
node tests/next03-studio.mjs
node tests/wardrobe.mjs
```

新套装测试覆盖桌面和手机视口、按需加载、单件换装、配色、刷新回读及原有偏好保留。各套搭配与新增单品均在七个姿势里检查网格、姿势和恢复结果。站姿鞋底离地误差应小于 1 mm，重复开关形变后的顶点位置差应小于 0.1 mm。浏览器视口测试不代表真机性能。

检查图写到 `out/flow03/review/`。先看 `collection.png` 的整体比例，再看 `look.png` 的正背面、口袋与鞋底。用 `tank-neck.png` 和 `cuts.png` 看背心包边、短裤深蹲和长袖屈肘，最后查 `motion.png` 的九个动作。新增款式应补同机位图，便于对照。

形变由当前姿势决定，跳帧时可复现。没有惯性布料模拟或完整的自碰撞求解。手臂压进躯干、双腿紧夹或极限收髋时仍可能局部相交，需按镜头复核。

## 设计参考

[MPFB 的 MHClO 格式](https://github.com/makehumancommunity/mpfb2/blob/master/docs/fileformats/mhclo.md) 说明了体表映射和被覆盖顶点的处理，工具运行于 Blender，采用 [GPL 许可](https://github.com/makehumancommunity/mpfb2/blob/master/LICENSE.md)。[Modular Avatar 的 Merge Armature](https://modular-avatar.nadena.dev/docs/reference/merge-armature) 展示了在 Unity 中将衣物接到角色骨架的方式，许可细节见 [COPYING](https://github.com/bdunderscore/modular-avatar/blob/main/COPYING.md)。本项目自行实现裁片、蒙皮与运行时贴合，无需引入这两个工具。
