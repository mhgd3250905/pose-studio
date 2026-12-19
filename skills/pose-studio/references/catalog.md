# V4 工作台 · Next 03 素材目录

使用 `node tools/pose-cli.mjs schema --section look` 查看当前项目的套装、配色和表情。`base` 和 `hands` 写在姿势顶层，`art`、`scene`、`wardrobe`、`hair` 和 `face` 写在 `look` 里。

```json
{
  "look": {
    "art": "court-ink",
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

## 16 种画风 `look.art`

| ID | 名称 | 选用建议 |
|---|---|---|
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

## 场景与成片

`look.scene` 可选 `dancehall` 阳光练舞室（默认）、`battle-stage` 街舞决战台、`graffiti-cypher` 嘻哈涂鸦墙、`neon-block` 霓虹涂鸦台、`rooftop` 日落天台、`court` 街头球场、`stage` 聚光舞台。拍照时 `--theme` 可指定这七个场景，另可用 `--theme transparent` 导出纯透明背景。`transparent` 仅用于导出。

| `--ratio` | 普通 PNG | `--hires` |
|---|---|---|
| `3:4` | 600 × 800 | 1440 × 1920 |
| `1:1` | 720 × 720 | 1600 × 1600 |
| `16:9` | 880 × 495 | 1920 × 1080 |

自动取景会为透明人物与完整场景保留不同边距。要叠放两个图层，先锁定镜头，两次用相同画幅、分辨率和 `--keep-cam --no-frame`。预览 MP4 需要偶数高宽，CLI 对奇数边补 1 像素，精确 16:9 视频用高清档。

## 套装与单件

整套用 `look.wardrobe.look`，单件用 `look.wardrobe.top`、`bottom`、`footwear`。某个槽位设为 `none` 可取消该件。`patch` 只给出一个单件时保留其他单件。重新指定整套会应用该套默认配色。

| `look` | `top` | `bottom` | `footwear` |
|---|---|---|---|
| `flow-03` (律动训练) | `fitted-tee` | `loose-pants` | `flow-shoes` |
| `flow-sprint` (轻跑训练) | `fitted-tank` | `loose-shorts` | `flow-shoes` |
| `flow-warmup` (热身训练) | `fitted-long` | `loose-pants` | `flow-shoes` |

律动训练默认用 `cream / slate / vintage`，轻跑训练用 `sage / slate / vintage`，热身训练用 `navy / stone / vintage`。在 `look.wardrobe.colors` 里改色，上衣和下装还支持自选 `#rrggbb`。

Next 03 全部专用单品（推荐街头叠穿可直接覆盖 `top` / `bottom`）：

| 槽位 | 单品 ID 与名称 |
|---|---|
| `top` | `fitted-tee` 修身短袖、`fitted-tank` 贴身背心、`fitted-long` 贴身长袖、`puffer-jacket` 薄款羽绒服（街头新款）、`oversized-long` 宽松街舞长袖（街头新款） |
| `bottom` | `loose-pants` 宽松长裤、`parachute-pants` 伞兵长裤（街头新款）、`baggy-denim` 宽松牛仔裤（街头新款）、`loose-shorts` 宽松短裤 |
| `footwear` | `flow-shoes` 律动板鞋 |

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

| 槽位 | 可用配色 ID |
|---|---|
| `top` | `cream`、`obsidian`、`cobalt`、`crimson`、`sage`、`terracotta`、`heather`、`navy`、`mustard`、`lavender` |
| `bottom` | `slate`、`denim`、`jet`、`khaki`、`olive`、`stone`、`indigo`、`mocha`、`burgundy`、`ice` |
| `footwear` | `vintage`、`chicago`、`stealth`、`panda`、`forest`、`sand` |

## 发型与发色

- `look.hair.style` 精选款（新版 Next 03 v5 工艺）可选：`spiky` 刺猬头、`buzz` 圆寸、`mid` 中分短发、`wolf` 狼尾碎发、`slick` 微分背头、`dreads` 散开脏辫、`afro` 爆炸头、`bun` 潮流丸子头或 `none` 无发型。
- `look.hair.color` 可选 `black` 酷黑、`brown` 暖棕、`blonde` 亚麻金、`silver` 银白、`navy` 深蓝、`wine` 酒红、`ashgreen` 雾灰绿、`pink` 樱花粉。
- `look.hair.cap`（用于 `bun` 发圈与 `dreads` 发环配色）可选 `red` 经典红、`charcoal` 炭黑、`navy` 藏蓝、`khaki` 卡其、`cream` 奶油白、`forest` 复古绿。

## 手型 `hands.left` 和 `hands.right`
- `open` (张开), `relaxed` (放松), `support` (撑地), `fist` (握拳)

---

## 表情 `look.face`
用字符串选择以下预设，例如 `"face": "smile"`。

  `classic` (经典), `smile` (开心), `laugh` (大笑), `cool` (酷帅), `effort` (发力), `wink` (俏皮), `surprise` (惊讶), `blank` (呆萌), `pout` (气鼓鼓), `furious` (暴怒), `sob` (委屈哭), `cry` (大哭)

也可以混搭眼睛、嘴和眉毛，例如 `"face": {"eye":"focus","mouth":"grit","brow":"angry"}`。`focus` 是眼型，不能直接作为表情预设传入。

  - `eye`: `dot`, `happy`, `wink`, `focus`, `wide`, `closed`, `fierce`, `dizzy`, `glare`, `rage`, `teary`, `cry`
  - `mouth`: `none`, `smile`, `grin`, `smirk`, `open`, `flat`, `grit`, `cat`, `frown`, `shout`, `wobble`, `wail`
  - `brow`: `flat`, `up`, `angry`, `sad`, `none`
