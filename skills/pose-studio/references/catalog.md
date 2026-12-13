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

## 12 种画风 `look.art`

| ID | 名称 | 选用建议 |
|---|---|---|
| `court-ink` | 灌篮手绘 | 默认运动画风，硬边色块与细轮廓，适合街头球场 |
| `cel-anime` | 赛璐璐 | 清晰分色，配 `stage` 适合倒立和定格 |
| `ghibli` | 吉卜力 | 赭棕细线、暖色淡彩，适合阳光练舞室 |
| `indie` | 日系手绘 | 暖棕细线与轻透色块，适合日常动作 |
| `pen` | 钢笔速写 | 交叉排线与留白，适合黑白动作图 |
| `oil-classic` | 柔绘油画 | 暖光冷影与柔和笔触 |
| `arcane` | 双城之战 | 琥珀光和青色切面阴影，可搭 `stage` |
| `cel` | 原版平涂 | 两阶明暗，便于看轮廓 |
| `shinkai` | 新海诚日漫 | 暖阳、冷影、日光泛光，适合天台 |
| `watercolor` | 透明水彩 | 铅笔起稿和水彩留白 |
| `oil` | 厚涂油画 | 刮刀大笔触和画布纹理，保留眉眼与嘴部细节 |
| `gouache` | 复古水粉 | 浓郁的海报色块，适合强调动作和表情的海报 |

## 场景与成片

`look.scene` 可选 `dancehall` 阳光练舞室（默认）、`rooftop` 日落天台、`court` 街头球场、`stage` 聚光舞台。拍照时 `--theme` 可指定这四个场景，另可用 `--theme transparent` 导出纯透明背景。`transparent` 仅用于导出。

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

| 槽位 | 可用配色 ID |
|---|---|
| `top` | `cream`、`obsidian`、`cobalt`、`crimson`、`sage`、`terracotta`、`heather`、`navy`、`mustard`、`lavender` |
| `bottom` | `slate`、`denim`、`jet`、`khaki`、`olive`、`stone`、`indigo`、`mocha`、`burgundy`、`ice` |
| `footwear` | `vintage`、`chicago`、`stealth`、`panda`、`forest`、`sand` |

## 发型与发色

- `look.hair.style` 可选 `spiky` 刺猬头、`buzz` 圆寸、`afro` 爆炸头或 `none` 无发型。
- `look.hair.color` 可选 `black` 酷黑、`brown` 暖棕、`blonde` 亚麻金、`silver` 银白、`navy` 深蓝、`wine` 酒红、`ashgreen` 雾灰绿、`pink` 樱花粉。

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
