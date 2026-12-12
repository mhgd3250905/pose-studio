# Pose Studio Visual & Asset Catalog

All exact IDs accepted inside `spec` and CLI options. You can also run `node tools/pose-cli.mjs schema --section look` to verify live IDs at runtime.

---

## Static Bases (`spec.base`)
| ID | Name | Character Setup |
|---|---|---|
| `base-tpose` | T 字形 | Neutral T-pose (`0°` everywhere) |
| `base-apose` | A 字形 | Arms angled down, legs slightly open |
| `base-star` | 大字形 | Arms raised outward, legs apart |
| `bboy-stand` | 中立站姿 | Natural standing (`upperArm` z `±78°`, `forearm` y `±8°`) |
| `base-sit` | 基础坐姿 | Seated 88° hip flex, 90° knee bend |
| `bboy-airchair-a` | air chair A | Breaking wide-straddle air chair freeze |
| `bboy-airchair-b` | air chair B | Breaking tucked air chair freeze |
| `bboy-sanjiaocheng` | 三角撑 | Breaking head+hands tripod freeze |
| `bboy-handstand` | 双手倒立 | Two-hand inverted freeze |
| `bboy-onehand` | 单手倒立 | One-hand freeze |

---

## 10 Art Styles (`spec.look.art`)
| ID | Name | Best Paired With |
|---|---|---|
| `cel` | 原版平涂 | Clean crisp 2-tone cel shading, readable silhouette |
| `shinkai` | 新海诚日漫 | Warm sunlight rim + cool shadows; great on `rooftop`, `dancehall`, `court` |
| `indie` | 日系手绘 | Soft low-saturation retro Japanese illustration lines |
| `pen` | 钢笔画 | Clean paper, loose ink sketch linework & subtle hatching (ideal with `theme: "none"` or `dancehall`) |
| `sketch` | 炭笔素描 | Toned paper with charcoal shadows and white chalk highlights |
| `watercolor` | 透明水彩 | Wet pigment washes, granulation & pencil underdrawing |
| `oil` | 厚涂油画 | Lineless impasto knife strokes & bold texture |
| `oil-classic` | 柔绘油画 | Classic painterly oil brushwork on linen canvas |
| `gouache` | 复古水粉 | Lineless rich poster gouache color blocks |
| `arcane` | 双城之战 | Fortiche-style chiseled painterly brush facets, warm sienna terminator, angular ink creases; shines on `zaun` & `none` |

---

## 3D Live & Photo Scenes (`spec.look.scene` & `--theme`)
| ID | Name | Notes |
|---|---|---|
| `none` | 极简背景 | Clean studio backdrop (for `--theme`: `none` = solid backdrop, `transparent` = alpha PNG) |
| `dancehall` | 阳光练舞室 | Oak floor, sunlight window panes, mirror wall |
| `rooftop` | 日落天台 | Concrete rooftop, low railing, sunset sky & warm rim light |
| `court` | 街头球场 | Painted street court & clear sky |
| `stage` | 聚光舞台 | Dark Cypher glowing ring floor & top spotlight |
| `zaun` | 祖安底城 | Weathered iron-grate bridge deck with Firelight street graffiti, petrol-teal mist & dual teal/amber lighting |

Photo Ratios (`--ratio`): `"3:4"` (portrait poster), `"1:1"` (square card), `"16:9"` (landscape cinematic).

---

## Independent Wardrobe (`spec.look.wardrobe`)

On Next 03 open `?body=next3&inspect=0` for clothed renders. Inspection mode stages the selections until the outfit is restored. The following looks and garment IDs are available only on Next 03. See [fitting notes](../../../docs/NEXT-03-OUTFIT.md).

| `look` | `top` | `bottom` | `footwear` |
|---|---|---|---|
| `flow-03` (律动训练) | `fitted-tee` | `loose-pants` | `flow-shoes` |
| `flow-sprint` (轻跑训练) | `fitted-tank` | `loose-shorts` | `flow-shoes` |
| `flow-warmup` (热身训练) | `fitted-long` | `loose-pants` | `flow-shoes` |

| Slot | Valid IDs |
|---|---|
| `top` | `tank` (宽松运动背心), `tee` (运动短袖), `sweatshirt` (重磅圆领卫衣), `box-tee` (落肩五分袖), `jacket` (叠穿夹克), `raglan` (撞色插肩衫), `none` (无) |
| `bottom` | `shorts` (宽松运动短裤), `joggers` (重磅束脚卫裤), `wide-pants` (垂感阔腿裤), `barrel-pants` (高街弧形弯刀裤), `cargo-pants` (多袋工装裤), `track-pants` (侧条纹运动裤), `denim-pants` (宽版牛仔裤), `none` (无) |
| `footwear` | `low-sneakers` (复古低帮运动鞋), `high-tops` (复古高帮板鞋), `chunky-runners` (厚底老爹鞋), `boots` (中筒工装靴), `none` (赤脚) |

- **One-Click Outfit Looks** *(`look.wardrobe.look`)*:
  `street-hood` (街头舞者), `city-boy` (日系CityBoy), `dark-tech` (暗黑机能), `retro-sport` (复古运动), `earth-tone` (大地工装), `studio-train` (训练素服)
- **Slot Colorways** *(`look.wardrobe.colors.{top,bottom,footwear}`)*:
  - `top`: `cream`, `obsidian`, `cobalt`, `crimson`, `sage`, `terracotta`, `heather`, `navy`, `mustard`, `lavender` (or `#rrggbb`)
  - `bottom`: `slate`, `denim`, `jet`, `khaki`, `olive`, `stone`, `indigo`, `mocha`, `burgundy`, `ice` (or `#rrggbb`)
  - `footwear` *(3-zone theme)*: `vintage` (复古生胶), `chicago` (黑红经典), `stealth` (黑武士), `panda` (黑白熊猫), `forest` (白绿复古), `sand` (沙色机能)

---

## Hair & Cap (`spec.look.hair`)
- `style`: `spiky` (刺猬头), `mid` (中分短发), `wolf` (狼尾碎发), `slick` (微分背头), `curly` (蓬松微卷), `dreads` (散开脏辫), `ekko` (艾克脏辫), `afro` (爆炸头), `bun` (潮流丸子头), `cap` (街头棒球帽), `beanie` (毛线帽), `none` (无发型)
- `color`: `black` (酷黑), `brown` (暖棕), `blonde` (亚麻金), `silver` (银白), `navy` (深蓝), `wine` (酒红), `ashgreen` (雾灰绿), `pink` (樱花粉)
- `cap` *(when `style` is `"beanie"`, `"cap"`, `"bun"` hair-tie, or `"ekko"` hair-cuffs)*: `red` (经典红), `charcoal` (炭黑), `navy` (藏蓝), `khaki` (卡其), `cream` (奶油白), `forest` (复古绿)

---

## Hand Shapes (`spec.hands.{left,right}`)
- `open` (张开), `relaxed` (放松), `support` (撑地), `fist` (握拳)

---

## Comic Bean-Eye Expressions (`spec.look.face`)
- **Preset IDs** *(pass string e.g. `"face": "smile"`)*:
  `classic` (经典), `smile` (开心), `laugh` (大笑), `cool` (酷帅), `effort` (发力), `wink` (俏皮), `surprise` (惊讶), `blank` (呆萌), `pout` (气鼓鼓), `furious` (暴怒), `sob` (委屈哭), `cry` (大哭)
- **Custom Mix** *(pass `{ eye, mouth, brow }`)*:
  - `eye`: `dot`, `happy`, `wink`, `focus`, `wide`, `closed`, `fierce`, `dizzy`, `glare`, `rage`, `teary`, `cry`
  - `mouth`: `none`, `smile`, `grin`, `smirk`, `open`, `flat`, `grit`, `cat`, `frown`, `shout`, `wobble`, `wail`
  - `brow`: `flat`, `up`, `angry`, `sad`, `none`
