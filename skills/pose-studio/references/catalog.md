# V4 工作台 · 人物与素材目录

使用 `node tools/pose-cli.mjs schema --section look --no-daemon` 查看当前项目的人物模型、套装、配色和表情。`base` 和 `hands` 写在姿势顶层，`character`、`art`、`scene`、`bodyShape`、`wardrobe`、`hair` 和 `face` 写在 `look` 里。

## 人物模型 `look.character`（CLI `--char`）

| ID | 名称 | 说明 |
|---|---|---|
| `next03` | Next 03（默认） | 默认可换装连续人体，支持 12 项参数化体型、全套穿搭、发型、表情与 18 种画风 |
| `felt04` | Next 04 融接素体 | 39 个闭合部件、51 个骨点。使用独立的四种人体材质、贴身和修身服装、毛毡发型及球鞋。与 03 共用表情、场景和动作。 |
| `next06` | [Next 06 运动展示](next06.md) | 本机 114 骨蒙皮角色。黄人可调配色、眼神、原材质或日漫线影。黑衣固定。六步、托马斯有专用轨道。 |

### Next 04 专属造型字段（`look.*` 与 CLI 快捷参数）

| JSON 字段 (`look.*`) | CLI 参数 | 可选值与说明 |
|---|---|---|
| `feltMaterial` | `--felt-mat` | `wool-felt`（默认，米白手工针毡羊毛 + 3 层 124 万根卷曲飞毛与暖色腮红）、`flocked-suede`（麂皮植绒）、`sculpt-clay`（素烧陶泥）、`soft-wax`（柔雾软蜡） |
| `feltSuit` | `--felt-suit` | 快捷预设：`bare`（素体）、`bruce-lee`（李小龙功夫连体，默认配跑鞋与五官）、CLI 另有 `short-set`（短袖短裤）与 `long-set`（长袖长裤） |
| `feltTop` | `--felt-top` | `none`、`short-sleeve`（短袖）、`long-sleeve`（长袖）、`mock-neck`（无袖半高领）、`cropped-jacket`（立领短夹克）、`wrap-top`（斜襟长袖） |
| `feltBottom` | `--felt-bottom` | `none`、`shorts`（短裤）、`compression`（膝上压缩短裤，默认深青黑）、`long-pants`（贴身长裤）、`cigarette`（烟管）、`tailored`（高腰直筒）、`bootcut`（微喇） |
| `feltTopColor` / `feltBottomColor` | `--felt-top-color` / `--felt-bottom-color` | 主色用 `#RRGGBB`，毛毡绒毛随衣裤染色，金属扣和滚边保留设计配色 |
| `feltShoes` | `--felt-shoes` | `true`/`false`（CLI 可传 `on`/`off` 或直接传鞋款 ID）：外置 3D 球鞋开关（含前掌弯折，自动同步本体 4 种融接材质与毛毡 3D 飞毛） |
| `feltShoeStyle` | `--felt-shoe-style` | 4 款经典鞋型：`shell-toe`（贝壳头）、`aj1-low`（AJ1 低帮板鞋）、`puma-suede`（PUMA Suede B-Boy 宽鞋带）、`retro-runner`（功夫跑鞋） |
| `feltShoeColor` | `--felt-shoe-color` | 各鞋款 4–6 套经典配色预设（贝壳头：`classic-wb`/`white-red`/`black-gold`/`cream-green`/`white-royal`/`triple-white`；AJ1 低帮：`chicago`/`panda`/`unc`/`bred`/`shadow`/`mocha`；PUMA Suede：`black-white`/`crimson-white`/`royal-white`/`forest-white`/`mocha-gum`/`sakura-cream`；功夫跑鞋：`bruce-yellow`/`classic-wr`/`navy-cream`/`stealth-black`）或任意 `#RRGGBB` 改色 |
| `feltFace` | `--felt-face` | `none`（极简素面）或 `bead`（开启完整 03 漫画表情；传 `look.face` 或 `--face` 会自动开启） |
| `feltHair` / `feltHairColor` | `--felt-hair` / `--felt-hair-color` | `none`（光头）、`buzz`（圆寸）、`spiky`（03 移植刺猬头）、`dreads`（散开脏辫）、`quiff`（偏分）、`curls`（短卷）、`topknot`（高丸子头）、`twin-buns`（双丸子头），发色支持 8 个预设或 `#RRGGBB`。人体换材质时发型保留毛毡质感 |
| `face` | `--face` | 与 Next 03 共用 12 套预设与 `eye`/`mouth`/`brow` 对象组合，见下方[表情 `look.face`](#表情-lookface) |

**膝上压缩短裤**　`--char felt04 --felt-bottom compression` 贴合原有腿型，加高的宽腰头和胯部前后都不走装饰线。裤口刚好在膝盖上方，后侧略高，避开膝窝。每条裤腿各有一道银灰弧线，04 编号和三道斜纹分列两腿，图案都留在大腿上。

新建造型时默认深青黑。沿用已有工程时，可用 `--felt-bottom-color "#112f34"` 指定原色。以下是可合入姿势或动画工程的造型片段，保留其余 `look` 字段。

```json
{"look":{"character":"felt04","feltBottom":"compression","feltBottomColor":"#112f34"}}
```

```powershell
# Next 04 膝上压缩短裤，使用默认深青黑
node tools/pose-cli.mjs apply --recipe studio-stand --char felt04 --felt-mat soft-wax --felt-top none --felt-bottom compression --felt-hair spiky --face smile --ground --no-daemon --out out/felt04/compression.png --spec-out out/felt04/compression.json

# Next 04 纯色贴身混搭 + 自由配色 + 漫画表情
node tools/pose-cli.mjs apply --recipe stage-airchair --char felt04 --felt-mat wool-felt --felt-top short-sleeve --felt-top-color "#c2483c" --felt-bottom shorts --felt-bottom-color "#282e38" --face laugh --theme felt-stage --ground --no-daemon --out out/demo/felt04-solid.png
# Next 04 麂皮植绒 + 李小龙功夫连体 + 3D 跑鞋
node tools/pose-cli.mjs apply --recipe stage-airchair --char felt04 --felt-mat flocked-suede --felt-suit bruce-lee --face effort --theme felt-stage --ground --no-daemon --out out/demo/felt04-bruce.png
# Next 04 连续动画分步图
node tools/pose-cli.mjs animate skills/pose-studio/references/webster-flip.json --char felt04 --felt-mat wool-felt --felt-suit long-set --felt-top-color "#2f598a" --felt-bottom-color "#1d222b" --face cool --theme felt-stage --strip out/demo/felt04-flip.png --no-daemon
```

### Next 03 造型示例

以下 `wardrobe` 和 `hair` 字段用于 Next 03。Next 04 使用上表的 `feltTop`、`feltBottom` 和 `feltHair`。

```json
{
  "look": {
    "character": "next03",
    "art": "court-ink",
    "bodyShape": { "preset": "petite", "headSize": -8 },
    "scene": "dancehall",
    "wardrobe": { "look": "flow-sprint", "bottom": "loose-pants", "colors": { "top": "#698f81" } },
    "hair": { "style": "afro", "color": "brown" },
    "face": { "eye": "dot", "mouth": "smile", "brow": "up" }
  }
}
```

先选整套，再覆盖单件和配色。上例保留轻跑背心和板鞋，下装改为长裤。采集 2D 关键点时用同一姿势的 `render --mode view --w 1600 --h 1600 --transparent` 与 `export --format kp2d` 配对。

## 静态底版 `base`

| 目标 | ID | 起始姿势 |
|---|---|---|
| 中立站姿 | `bboy-stand` | 双臂自然下垂，默认起点 |
| T 姿、A 姿、大字形 | `base-tpose`、`base-apose`、`base-star` | 需要从零角开始时选 T 姿 |
| 基础坐姿 | `base-sit` | 按椅面高度屈髋屈膝，场景不会自动放椅子。地面坐姿用配方 `dancehall-sit` |
| Air Chair | `bboy-airchair-a`、`bboy-airchair-b` | 两种单手支撑定格 |
| 三角撑 | `bboy-sanjiaocheng` | 头和双手支撑 |
| 倒立 | `bboy-handstand`、`bboy-onehand` | 分别为双手和单手支撑 |

## 体型和头部大小

用 `node tools/pose-cli.mjs schema --section body --no-daemon` 读取当前版本的参数、预设、默认值和测量值。体型写在 `look.bodyShape`。预设有 `standard` 标准默认、`athletic` 运动健美、`lean` 纤瘦高挑、`street-anime` 街舞潮漫、`petite` 娇小轻盈和 `heavy` 壮硕厚实。

`--body-preset` 或 `preset` 会先替换整套体型，再应用本次的单项值。只调已有角色的头时用 `patch --head-size -8`。这是相对于原头大小的绝对百分比，重复执行不会继续缩小。恢复用 `--head-size 0`。在单独的新进程中先用 `apply --code-file 姿势.txt` 恢复用户的分享码。动画仅在序列顶层设置体型。

| 参数 | 百分比范围 | 参数 | 百分比范围 |
|---|---:|---|---:|
| 身高 `height` | −15 到 +15 | 头部大小 `headSize` | −25 到 +28 |
| 肩宽 `shoulderWidth` | −20 到 +25 | 躯干长 `torsoLength` | −15 到 +18 |
| 腿长 `legLength` | −18 到 +22 | 臂长 `armLength` | −18 到 +20 |
| 胸廓厚宽 `chestDepth` | −22 到 +30 | 腰围 `waistWidth` | −26 到 +30 |
| 臀胯宽 `hipWidth` | −22 到 +30 | 肌肉维度 `muscle` | −24 到 +35 |
| 四肢围度 `limbThickness` | −24 到 +28 | 手脚比例 `handFootScale` | −20 到 +22 |

身高步长 0.5，其余步长 1。默认 `pinHeight:true` 保持目标身高，设为 `false` 可让身高随比例变化。用 `bodyShape.measurements.statureCm` 和 `headRatio` 核对实际身高与头身比。静态支撑姿势换体型后可加 `--ground`，并检查 `analysis.contacts` 和 `analysis.insideSupport`。腾空动作需保留原有离地高度。

## 18 种画风 `look.art`

| ID | 名称 | 选用建议 |
|---|---|---|
| `vinyl-toy` | 潮玩搪胶 | 亲肤柔雾磨砂 PVC 盲盒手办质感：平滑法线主导防大动作露不平、低反光棚拍柔光与组装微拼缝影 |
| `wool-felt` | 手工毛毡 | 日系微缩手工羊毛毡质感：细腻羊毛纤维、逆光绒晕、外溢细飞毛与亮面黑玻璃珠豆豆眼，动作与服装辨识度高 |
| `court-ink` | 灌篮手绘 | 默认运动画风，硬边色块与细轮廓，适合街头球场 |
| `pop-noir` | 先锋海报 | 无外框、自然肤色明暗二分、冷紫暗面与珊瑚侧逆光，适合潮流海报与 `battle-stage` / `neon-block` |
| `risograph` | 孔版印画 | 暖米白纸感、钴蓝/珊瑚/赭黄三色叠印与圆形网点，适合艺术书与插画定格 |
| `concept-paint` | 概念手绘 | 3D 锁面厚涂平头笔触、自然暖肤与断续炭笔结构线，360° 旋转稳定 |
| `fashion-ink` | 潮漫线稿 | 0.9px 精密针管细线、冷灰褐平涂、阴影色指线与漫画压黑块，适合设定稿与深色穿搭 |
| `cel-anime` | 赛璐璐 | 清晰分色，配 `stage` 适合倒立和定格 |
| `ghibli` | 吉卜力 | 赭棕细线、暖色淡彩，适合阳光练舞室 |
| `indie` | 日系手绘 | 暖棕细线与轻透色块，适合日常动作 |
| `pen` | 钢笔速写 | 交叉排线与留白，适合黑白动作图 |
| `oil-classic` | 柔绘油画 | 暖光冷影与柔和笔触 |
| `arcane` | 双城之战 | 琥珀光和青色切面阴影，可搭 `stage` / `battle-stage` |
| `cel` | 原版平涂 | 两阶明暗，便于看轮廓 |
| `shinkai` | 新海诚日漫 | 暖阳、冷影、日光泛光，适合天台 |
| `watercolor` | 透明水彩 | 铅笔起稿和水彩留白 |
| `oil` | 厚涂油画 | 刮刀大笔触和画布纹理，保留眉眼与嘴部细节 |
| `gouache` | 复古水粉 | 浓郁的海报色块，适合强调动作和表情的海报 |

CLI 快捷切换实体材质画风与透明抠图示例：
```powershell
node tools/pose-cli.mjs apply --recipe vinyl-toy-puffer --no-daemon --out out/demo/vinyl.png
node tools/pose-cli.mjs apply --recipe wool-felt-miniature --theme transparent --quality 2k --no-daemon --out out/demo/felt-cutout.png
```

## 场景与成片

`look.scene` 可选 `dancehall` 阳光练舞室（默认）、`suede-dohyo` 国技馆麂皮台（Blender 精雕红牛国技馆方座圆台、粉雾麂皮舞池、四角桧木行灯与对称音箱立旗，与 Next 04 `flocked-suede` 绝配）、`felt-stage` 毛毡小舞台（拼布缝线毛毡地垫、深色羊毛幕布、毛毡迷你音箱与暖光吊灯，与 `wool-felt` 手工毛毡画风绝配）、`battle-stage` 街舞决战台、`graffiti-cypher` 嘻哈涂鸦墙、`neon-block` 霓虹涂鸦台、`rooftop` 日落天台、`court` 街头球场、`stage` 聚光舞台（共 9 个实时实景）。拍照时 `--theme` 可指定这九个场景，另可用 `--theme transparent` 导出纯透明背景。`transparent` 仅用于导出。

| `--ratio` | 预览 PNG | `--quality 2k` 或 `--hires` | `--quality 4k` |
|---|---|---|---|
| `3:4` | 600 × 800 | 1440 × 1920 | 2160 × 2880 |
| `1:1` | 640 × 640 | 1600 × 1600 | 2400 × 2400 |
| `16:9` | 800 × 450 | 1920 × 1080 | 3200 × 1800 |

`4k` 沿用工作台档位名称。交付时按上表写实际像素，横屏超清为 3200 × 1800。可用 `--blur auto|off|soft|cinema|burst` 控制虚化，`--fx none|cinema|poster|neon` 选择后期，`--no-shadow` 关闭地面投影。叠放人物和场景时用相同机位、画幅、分辨率和 `--keep-cam --no-frame`，避免自动取景改变边距。

## 套装与单件

整套用 `look.wardrobe.look`（CLI 快捷参数 `--outfit`），单件用 `look.wardrobe.top`、`bottom`、`footwear`（CLI 快捷参数 `--top`、`--bottom`、`--footwear`）。某个槽位设为 `none` 可取消该件。`patch` 只给出一个单件时保留其他单件。重新指定整套会应用该套默认配色。全部 10 件 Next 03 服装已平滑化去除生硬静态雕褶，并配合量化安全的 BVH 防穿模，在潮玩搪胶/手工毛毡等柔光材质下同样平整顺滑。

| `look` | `top` | `bottom` | `footwear` |
|---|---|---|---|
| `flow-03` (律动训练) | `fitted-tee` | `loose-pants` | `flow-shoes` |
| `flow-sprint` (轻跑训练) | `fitted-tank` | `loose-shorts` | `flow-shoes` |
| `flow-warmup` (热身训练) | `fitted-long` | `loose-pants` | `flow-shoes` |
| `flow-dragon` (功夫连体) | `jumpsuit` | `none` | `retro-runner` |

律动训练默认用 `cream / slate / vintage`，轻跑训练用 `sage / slate / vintage`，热身训练用 `navy / stone / vintage`，功夫连体用 `yellow / jet / dragon`。在 `look.wardrobe.colors` 里改色，上衣和下装还支持自选 `#rrggbb`。

Next 03 全部专用单品（推荐街头叠穿可直接覆盖 `top` / `bottom`）：

| 槽位 | 单品 ID 与名称 |
|---|---|
| `top` | `fitted-tee` 修身短袖、`fitted-tank` 贴身背心、`fitted-long` 贴身长袖、`puffer-jacket` 薄款羽绒服（街头新款）、`oversized-long` 宽松街舞长袖（街头新款）、`jumpsuit` 功夫连体服（无缝一体连体，穿上自动清空下装槽） |
| `bottom` | `loose-pants` 宽松长裤、`parachute-pants` 伞兵长裤（街头新款）、`baggy-denim` 宽松牛仔裤（街头新款）、`loose-shorts` 宽松短裤 |
| `footwear` | `flow-shoes` 律动板鞋、`retro-runner` 阿甘复古跑鞋、`court-af` 空军厚底板鞋、`shell-toe` 经典贝壳头 |

街头穿搭示例（先套 `flow-03` 保留板鞋，再替换为薄款羽绒服 + 伞兵长裤）：
```json
{
  "look": {
    "art": "pop-noir",
    "scene": "battle-stage",
    "wardrobe": {
      "look": "flow-03",
      "top": "puffer-jacket",
      "bottom": "parachute-pants",
      "colors": { "top": "cobalt", "bottom": "jet", "footwear": "chicago" }
    }
  }
}
```

| 槽位 | 可用配色 ID |
|---|---|
| `top` | `cream`、`obsidian`、`cobalt`、`crimson`、`sage`、`terracotta`、`heather`、`navy`、`mustard`、`yellow`、`lavender` |
| `bottom` | `slate`、`denim`、`jet`、`khaki`、`olive`、`stone`、`indigo`、`mocha`、`burgundy`、`ice` |
| `footwear` | `vintage`、`chicago`、`stealth`、`panda`、`forest`、`sand`、`dragon`、`triple-white`、`classic-rb` |

## 6 种光学镜头、斜拍与地面机位 `camera`

`camera.lens` 可选 6 种光学镜头（CLI 也可用 `--lens`、`--roll`、`--floor` 快捷参数），斜拍 `camera.roll` 范围为 `-28` 到 `+28` 度，地面防穿地低机位用 `camera.floor`（`true` 或 `{ "heightCm": 14, "aim": "mid", "spot": [x, z] }`）：

| `lens` ID | 焦段名称 | 默认 FOV | 视觉特点与推荐场景 |
|---|---|---|---|
| `standard` | 标准 35mm | 35° | 自然透视、默认镜头 |
| `wide` | 广角 20mm | 64° | 街头纵深与低机位仰拍张力，适合 `battle-stage` / `court` |
| `fisheye` | 鱼眼 8mm | 104° | 滑板/街舞经典桶形畸变，搭配地面机位与斜拍冲击感最强 |
| `panoramic` | 全景 14mm | 94° | 超广角视野，适合收录完整 `graffiti-cypher` / `neon-block` 舞台 |
| `dof` | 景深 85mm | 26° | 人物锐利、背景光学虚化，适合半身肖像与 `concept-paint` |
| `impact` | 冲击 24mm | 56° | 人物锐利、四周径向冲刺感，适合定格与发力动作 |

## 发型与发色

本节的 `look.hair` 用于 Next 03。Next 04 用 `look.feltHair` 和 `look.feltHairColor`，不提供 `afro`。

- `look.hair.style` 可选 `spiky` 刺猬头、`buzz` 圆寸、`mid` 中分短发、`wolf` 狼尾碎发、`slick` 微分背头、`dreads` 散开脏辫、`afro` 爆炸头、`bun` 潮流丸子头、`curly` 蓬松微卷、`ekko` 侧扫脏辫、`cap` 街头棒球帽、`beanie` 毛线帽或 `none` 无发型。
- `look.hair.color` 可选 `black` 酷黑、`brown` 暖棕、`blonde` 亚麻金、`silver` 银白、`navy` 深蓝、`wine` 酒红、`ashgreen` 雾灰绿、`pink` 樱花粉。
- `look.hair.cap`（适用于 `beanie`、`cap`、`bun`、`dreads`、`ekko`）可选 `red` 经典红、`charcoal` 炭黑、`navy` 藏蓝、`khaki` 卡其、`cream` 奶油白、`forest` 复古绿或自选 `#rrggbb`。

## 手型 `hands.left` 和 `hands.right`

可用 `open` 张开、`relaxed` 放松、`support` 撑地、`fist` 握拳、`grip` 抓握、`point` 指向、`victory` 剪刀手、`like` 点赞、`pinch` 捏合。要改变单根手指，参见[手型和手指](joint-axes.md#手型和手指)。

## 表情 `look.face`（CLI `--face`）
Next 03 与独立 Next 04 融接素体共用本套表情系统（对 Next 04 传入 `--face <preset>` 或 `look.face` 会自动开启五官，传 `--felt-face none` 可切回极简素面）。用字符串选择以下预设，例如 `"face": "smile"` 或 `--face smile`。

  `classic` (经典), `smile` (开心), `laugh` (大笑), `cool` (酷帅), `effort` (发力), `wink` (俏皮), `surprise` (惊讶), `blank` (呆萌), `pout` (气鼓鼓), `furious` (暴怒), `sob` (委屈哭), `cry` (大哭)

也可以混搭眼睛、嘴和眉毛，例如 `"face": {"eye":"focus","mouth":"grit","brow":"angry"}`。`focus` 是眼型，不能直接作为表情预设传入。

  - `eye`: `dot`, `happy`, `wink`, `focus`, `wide`, `closed`, `fierce`, `dizzy`, `glare`, `rage`, `teary`, `cry`
  - `mouth`: `none`, `smile`, `grin`, `smirk`, `open`, `flat`, `grit`, `cat`, `frown`, `shout`, `wobble`, `wail`
  - `brow`: `flat`, `up`, `angry`, `sad`, `none`
