# Pose Studio 豆豆眼漫画表情系统说明与接手指南

> 模块源码：[`site/face-expr.js`](../site/face-expr.js)（几何与目录） · 接入：[`site/toon-r6.js`](../site/toon-r6.js) / [`site/felt04-accessories.js`](../site/felt04-accessories.js) / [`site/app.js`](../site/app.js) / [`site/mobile.js`](../site/mobile.js)

---

## 1. 功能简介与多端入口

V4 默认人体 **Next 03** 与独立内置角色 **[Next 04 融接素体](FELT04.md)** 均支持本套 12 套快捷表情。眼睛、嘴巴各有 12 种，眉毛有 5 种，可以独立调整。Next 03 实时预览和拍照共用 [V4 画风目录](ART-AND-SCENES.md)；Next 04 根据所选融接材质自动匹配毛毡玻璃珠色板或潮玩哑光色板，并支持一键切回极简素面。

| 入口 | 操作 |
|---|---|
| V4 桌面与触屏 | 打开「造型 → 表情」，选预设或分别调眼睛、眉毛和嘴巴。静态姿势查看表情时会自动拉近镜头；Next 04 顶部另提供「五官 / 素面」一键切换条。 |
| 拍照与 CLI | 拍照通过「表情」一行预览其他预设（不写入编辑撤销栈）；CLI 可在 `apply`/`patch`/`animate`/`mocap run` 直接传 `--face <preset>`（Next 03 与 Next 04 通用）。 |
| 链接 | `/?studio=next&expr=cry`、`/?studio=next&eye=glare&mouth=grit&brow=angry` 或 Next 04 直达 `/?studio=next&char=felt04&feltFace=bead&expr=laugh` |
| 旧版兼容 | `/?studio=classic` 保留顶栏表情浮层、选头面板和手机工具抽屉。 |

## 2. 完整表情资产目录

### 2.1 快捷预设（`FACE_PRESETS`，共 12 套）

| ID | 名称 | 眼型 (`eye`) | 嘴型 (`mouth`) | 眉型 (`brow`) | 适用场景示例 |
|---|---|---|---|---|---|
| `classic` | **经典**（默认） | `dot` | `none` | `flat` | 原版干净豆豆眼（不写分享码） |
| `smile` | **开心** | `happy` | `smile` | `up` | 轻松站姿、放松舞步 |
| `laugh` | **大笑** | `happy` | `grin` | `up` | 开朗定格、互动姿势 |
| `cool` | **酷帅** | `focus` | `smirk` | `angry` | Breaking 定格、酷飒收尾 |
| `effort` | **发力** | `fierce` | `grit` | `angry` | 单手撑、Air Chair 咬牙发力 |
| `wink` | **俏皮** | `wink` | `cat` | `up` | 趣味定格、轻快造型 |
| `surprise` | **惊讶** | `wide` | `open` | `up` | 失衡、夸张动作定格 |
| `blank` | **呆萌** | `dizzy` | `flat` | `sad` | 搞笑放空、呆住瞬间 |
| `pout` | **气鼓鼓** | `glare` | `frown` | `angry` | 傲娇不爽、嘟嘴瞪眼 |
| `furious` | **暴怒** | `rage` | `shout` | `angry` | 怒吼爆发、力量张力 |
| `sob` | **委屈哭** | `teary` | `wobble` | `sad` | 泪眼汪汪、委屈抽泣 |
| `cry` | **大哭** | `cry` | `wail` | `sad` | 瀑布飙泪、夸张大哭 |

### 2.2 独立部位清单

- **眼型 `FACE_EYES`（12 种）**：
  - 基础 / 情绪：`dot`（豆豆眼）、`happy`（弯弯笑眼）、`wink`（眨眼，模型左侧豆豆眼 + 右侧 `<` 弧线）、`focus`（专注半眯）、`wide`（大圆眼 + 白色高光）、`closed`（闭眼）、`fierce`（`> <` 用力紧闭）、`dizzy`（空心呆呆白圆圈）
  - 生气 / 哭泣：`glare`（怒目斜瞪）、`rage`（怒火瞪眼，白眼仁框 + 黑瞳孔）、`teary`（泪眼汪汪，下眼睑水蓝泪泡 + 双高光）、`cry`（瀑布飙泪，微拱闭眼 + 脸颊水波纹泪瀑与高光丝）
- **嘴型 `FACE_MOUTHS`（12 种）**：
  - 基础 / 情绪：`none`（无嘴）、`smile`（微笑弧线）、`grin`（露齿大笑）、`smirk`（酷坏笑）、`open`（`o` 惊讶圆嘴）、`flat`（一字无语）、`grit`（咬牙发力白齿框）、`cat`（`ω` 猫嘴）
  - 生气 / 哭泣：`frown`（生气撇嘴）、`shout`（怒吼大喊，圆角梯形吼叫嘴 + 上下白牙）、`wobble`（委屈抖嘴，三折波浪抖唇）、`wail`（哇哇大哭，高拱大张哭嘴）
- **眉型 `FACE_BROWS`（5 种）**：
  - `flat`（平眉，原版粗直胶囊眉）、`up`（挑眉）、`angry`（皱眉，向鼻梁内压）、`sad`（八字眉，向外下垂）、`none`（无眉）

---

## 3. 3D 几何构造与人脸坐标系标定（接手维护关键）

所有表情网格均在 **`head` 骨骼局部坐标系** 构造（与模型面部刚性联动），依赖 `toon-r6.js` 提供的两个前置步骤：

1. 先检查 `hm.userData.faceSurface`。有专用脸面的模型直接沿用已塑形曲面。缺少该标记的旧模型才执行 `faceFix` 平滑鼻孔和人中。
2. `headLocalProxy(hm, head)`：构建静止姿态 `head` 局部空间的代理网格，提供射线查询 `zAt(x, y)` 返回脸面表面精确 `z` 值。

### 3.1 旧版 r3 的 `coach-v6j.glb` 坐标样本（仅供对照）

| 区域 | 局部 `y` (m) | 局部 `x` (m) | 表面 `z` (`z0` / `z32`) | 说明 |
|---|---|---|---|---|
| 眉心线 | `0.104` | `±0.034` (`L=0.046`) | `~0.110 / ~0.103` | `OFF = 0.0040` |
| 眼睛中心 | `0.069` | `±0.032` | `~0.113 / ~0.103` | `+x` 为模型左侧，`-x` 为模型右侧 |
| 鼻尖峰值 | `0.030` | `0` | `0.1237` | 脸面最前凸点（人中起点在其下方） |
| 嘴巴中心 **`Y`** | **`-0.003`** | `±0.023` 内 | `0.1144 / 0.109` | 位于鼻尖下方 ~33 mm、下巴底上方 ~42 mm，完全在 `faceFix` 平滑区内 |
| 泪瀑沿线 | `0.066 → 0.0075` | `±0.032` | `0.1014 ~ 0.1065` | 平滑连续凸面，无下颌折角突变 |
| 下巴底沿 | `≈ -0.045` | `0` | `0.1073` | 往下快速收进下颌底部 |

### 3.2 水密曲面贴合与分层防穿模规则

- **圆头贴面线条 (`makeConformedRibbon`)**：沿 2D 折线采样（直线也必须分段 `10~14` 段以贴合面部凸曲度，防止弦切穿进脸肉里），生成带前后双面与侧壁、6 段圆头端帽的水密 3D 网格；顶点深度取 `Math.max(zAt(edge), zAt(center)) + off`。
- **任意参数曲面色块 (`makeConformedPatch`)**：用 `(u, v) ∈ [0,1]²` 生成前后双面+闭合边框色块，并用 **2D 有向面积判定自动统一正面朝 `+z`**（彻底消除极坐标/反向参数造成的背面剔除或黑斑）。
- **分层深度偏移 (`off`, 单位 m)**：以下是旧版分层的参考量，调整后要复测遮挡：
  - 底层色块 / 眼白 / 泪瀑 (`fill` / `inner` / `stream`)：`0.0024 ~ 0.0028`
  - 牙齿 / 撕高光 (`teeth` / `shine`)：`0.0030 ~ 0.0032`
  - 墨线描边 / 泪泡 (`ink rim` / `teary`)：`0.0034 ~ 0.0038`
  - 眉毛 (`brow`)：`0.0040`
- `tagFaceMesh()` 用 `__face` 标识表情，避免干扰骨骼点选。厚涂油画和复古水粉在 G-Buffer 中记录可见五官的颜色和遮挡，等大笔触处理完成再合成。其他画风保持原有描边路径。见 [屏幕空间渲染](../site/ssoutline.js)。

### 3.3 Next 04 融接素体表情适配（R92）

- `site/felt04-accessories.js` 的 `buildFelt04ComicFace(rig, coreMesh)` 复用了 `site/face-expr.js` 的全部 12×12×5 构造逻辑，对 Next 04 真实前脸三角网格执行精确 2D 重心射线投影贴合（缩放 `SX=0.90, SY=0.85, SZ=0.90`，垂直偏移 `OFF_Y=0.0285`），刚性挂在 Next 04 头部骨骼上。
- `wool-felt` 材质下自动使用黑曜石亮面玻璃珠豆豆眼、暖色毛毡色板、暖粉颗粒感羊毛腮红，并向毛毡着色器同步眼眉清退、`uFeltHasMouth` 与 `uFeltCry` 标志；切换至 `flocked-suede` / `sculpt-clay` / `soft-wax` 时自动同步潮玩哑光色板。
- 默认 `feltFace: "none"` 为极简素面；在工作台点开「表情」页签、选择任意表情，或在 CLI 传入 `--face <preset>` / `look.face` 时自动开启五官（`feltFace: "bead"`），随时可点顶部切换条或 `--felt-face none` 切回素面。

## 4. 画风配色（`FACE_PALETTE_BY_ART`）

`buildFaceRig` 创建 `inkMat`（主墨线/瞳孔）、`whiteMat`（眼白/高光/牙齿）、`innerMat`（张嘴口腔）、`tearMat`（水彩/赛璐璐泪水）四份共享材质。每次 `toonCtrl.setArtStyle(artId)`（无论编辑区切换、3D 实景棚拍还是导出）都会自动同步四色，例如：
- 透明水彩 (`watercolor`)：暖焦茶墨线 `#5a4339` + 米白棉纸高光 + 淡普蓝水痕泪；
- 钢笔速写 (`pen`)：黑墨 `#141419` + 素描白纸留白 + 冷灰青内腔与铅灰水泪；
- 日系手绘 (`indie`)：暖深棕 `#28201d` + 莫兰迪柔蓝泪色。

---

## 5. 数据流、撤销重做、分享码与兼容性

- **撤销 / 重做**：`app.js` 的 `getState()` / `setState()` 保存并恢复 `face: { eye, mouth, brow }`；在编辑器内切换预设或单个部位会写入撤销栈；在实景棚拍弹窗预览时传 `{ undoable: false }` 避免污染姿势编辑撤销历史；`全部复位`（`#resetAll`）会连同表情重置为 `经典`，单个复位 `头`（`#resetOne`）仅复位头骨旋转，保留当前表情。
- **分享码 (`PS1.` / `PSA1.`)**：在 `poseObj()` 中仅当 `!isDefaultFace(faceExpr)` 时才写入轻量字段 `fe: { e, m, b }`；默认表情省略 `fe`。缺少该字段时按「经典」恢复。V4 分享码还可包含造型。
- **运行时接口**：`window.__poseStudio.face`（及移动端内部桥梁 `window.__poseStudio.mob.face`）提供：
  - `expr`（只读快照）、`set(patch, opt)`、`setPreset(id, opt)`
  - `eyes` / `mouths` / `brows` / `presets` 目录与 `matchPreset()` / `svg(expr)`
  - `available` 表示当前模型是否已创建表情组件。V4 的 Next 03 与独立 Next 04 融接素体均支持表情。
  - `snap(dx, w, h)`（围绕 `head` 局部前方特写截图，供回归测试直接取图）
- 旧版 r3、独立换装和 V5 仍通过局部代理贴面。

## 6. 接手扩展与验证清单

### 如何新增一种眼型 / 嘴型 / 预设
1. 在 `site/face-expr.js` 的 `FACE_EYES` / `FACE_MOUTHS` / `FACE_PRESETS` 末尾追加定义与轻量 SVG 预览（建议保持 4 列对齐，如每组 12 或 16 项）。
2. 在 `buildEyeSide` 或 `buildMouthGroup` 增加对应分支（复用 `makeConformedRibbon` + `sampleLine`/`sampleQuadBez`/`sampleCircle` 与 `makeConformedPatch`，务必对直线段分段并遵循 3.2 节偏移分层）。
3. 同步检查 V4 面板、拍照和分享码。预设卡片使用 `site/studio-previews/face-<id>.webp`，重建方式见[工作台资源维护](WORKBENCH.md#资源维护)。

### 改动后的必跑验证
1. 语法检查：`node --check site/face-expr.js` 及关联改动文件。
2. ANGLE D3D11 + `?studio=next&gldebug=1` 实机用 `window.__poseStudio.face.snap(0, 380, 380)` 与 `snap(0.55, 380, 380)` 输出**正脸 + 3/4 侧脸**特写拼图，目视核对贴合无穿模、无悬空，且 `console` 0 报错 / 0 警告。
3. 跑通分享码 `PS1.` 往返、撤销重做、移动端 `390×844` 选头联动，运行 `npm run test:workbench`。
4. 用 `node tests/next03-face.mjs site` 复查贴面，用 `npm run test:paint` 复查小尺寸五官、背面遮挡与透明度。
