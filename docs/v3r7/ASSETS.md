# Pose Studio v3r7 资产台账

- 站点目录：`<原开发沙箱>/versions/v3r7-final-2026-11-16/site/`（= `v3r7-fx-r4/site/` 逐字节相同）
- 校验：`versions/v3r7-final-2026-11-16/MD5SUMS`（38 个文件，含 vendor）；生产 dda405b3 部署后 除 `_headers` 外 37 个文件 md5 回读全部一致（`index.html` 经 `/` 取回；`_headers` 不能直接取回，以响应头 `x-robots-tag: noindex, nofollow` 验证）。
- 与 v3r6b 相比只有 3 个文件不同：app.js、toon-r5.js（改）、fx.js（新增）。其余 35 个文件 md5 与 v3r6b 相同。

## 1. 本版变化的文件

| 文件 | 字节 | md5 | v3r6b 时的 md5 | 说明 |
|---|---|---|---|---|
| `app.js` | 49,308 | `1e0b11ff5a596c10e5afc1414251cf78` | `e866afabcef07faaa6c9e6a6419c4b3f` | **v3r7 改**：v3r6b + 2 处（toon 信息带 toonN；toon 模式且有动画时动态加载 fx.js，?fx=0 不加载） |
| `fx.js` | 29,839 | `d0ccc9f1a4aef9b60a87b83d233c5d36` | `（无）` | **v3r7 新增**：日漫特效（荧光火焰拖尾、星点、撑地圈、硬边投影）= v3r7-fx-r3/r4 的 fx.js |
| `toon-r5.js` | 31,909 | `a45fc95699f1d95df3dd29b245afadec` | `92d67fc86c23ef3764404d8f78657155` | **v3r7 改**：粗色线描边 + 两阶平涂、去 rim（r4）；v3r3 + skin=toon 时加载 |

## 2. 全部文件

| 文件 | 字节 | md5 | 状态 / 用途 |
|---|---|---|---|
| `_headers` | 37 | `e0a934a4392c2f3cec42265b895c9937` | noindex 头（r17 起沿用） |
| `anim/flare-arm1.json` | 175,927 | `cd558ccb871156d7e44450a7b4bc85a4` | r17 时期底版 arm1 |
| `anim/flare-arm2.json` | 141,423 | `97609763756c43c16b4ad3743c5c828a` | r17 时期底版 arm2 |
| `anim/flare-arm3.json` | 160,438 | `70d32ad50b5411e1c2b57ccedb5e103b` | r17 时期底版 arm3 |
| `anim/flare-arm4.json` | 141,842 | `01b17c215c6956ba16babf484b4cc8af` | 作废方向（竖直镜面镜像） |
| `anim/flare-arm5.json` | 142,035 | `100a02a39559c8e291b55a698ca7068d` | 作废（逐帧跳变） |
| `anim/flare-arm6.json` | 141,795 | `34150ba23260b19369ea90b041eb67d3` | r17 时期底版 arm6 |
| `anim/flare-arm7.json` | 141,395 | `cdeee2d00c6524abfe7e050f613c315f` | r17 时期底版 arm7 |
| `anim/flare-arm8-v3.json` | 143,186 | `8fffb8f61684bb1c9fe67283822c63dd` | arm8 v3 版 |
| `anim/flare-arm8-v3r3.json` | 143,186 | `8fffb8f61684bb1c9fe67283822c63dd` | = flare-arm8-v3.json |
| `anim/flare-arm8.json` | 162,284 | `138c355a23805ebc295b4901b8843a96` | r17 定版手臂 |
| `anim/flare-arm8leg-v3r3.json` | 141,193 | `bd2e20930e55e7d3c1ccf322d0032913` | 右腿版 v3r3（未采用） |
| `anim/flare-arm8leg.json` | 159,637 | `4456f3b7fc8d40c4e31919362931abba` | 右腿版（未采用） |
| `anim/flare-arm8legs-v3r3.json` | 139,115 | `974ce261610408f8594ab73d6cafc8aa` | **默认动画**：双腿伸直版（v3r3 用） |
| `anim/flare-arm8legs.json` | 157,571 | `56c70555516c606d80a46cacdeb36833` | 双腿伸直版（r17 骨架数据） |
| `anim/flare-keys-seed.json` | 605 | `bbf7fb2ae2bbf97e506d1ebc807cc4e2` | 开哥 5 帧种子关键帧（r17 anim=flare 无存档时预载） |
| `anim/flare.json` | 138,915 | `c780d4a1dfed130680890cb9e981c528` | 托马斯全旋原版（r17 默认动画） |
| `app.js` | 49,308 | `1e0b11ff5a596c10e5afc1414251cf78` | **v3r7 改**：v3r6b + 2 处（toon 信息带 toonN；toon 模式且有动画时动态加载 fx.js，?fx=0 不加载） |
| `fx.js` | 29,839 | `d0ccc9f1a4aef9b60a87b83d233c5d36` | **v3r7 新增**：日漫特效（荧光火焰拖尾、星点、撑地圈、硬边投影）= v3r7-fx-r3/r4 的 fx.js |
| `index.html` | 4,836 | `6706f0be3a22b6566785dca12f0594f3` | 页面骨架（r17 起未改） |
| `model/coach-v3.glb` | 1,512,512 | `a5755a827cc45ef0ecb3ee8a366a10f0` | 旧 v3 模型（?model=v3） |
| `model/coach-v3r3.glb` | 1,829,680 | `8e5a6c7d771fe67e60e2724d7cb05dc4` | 默认模型 v3r3 + 无名指/小指伸直（22 骨） |
| `model/coach.glb` | 1,206,864 | `ef5dc100d07055e8bd9a935a324c8717` | r17 模型（?model=r17） |
| `model/hair-v3r5.glb` | 473,200 | `15132e8ade684d98c263bf12e6f1d21d` | 发型 spiky/mid/beanie（刚性挂 head） |
| `robots.txt` | 26 | `f71d20196d4caf35b6a670db8c70b03d` | noindex（r17 起沿用） |
| `style.css` | 7,151 | `9f67504a19d649c7dfaece6b5dfec7d3` | 样式（r17 起未改） |
| `toon-r3.js` | 18,640 | `c7ad430ed4789a0dd9e63971528331c8` | 未被引用（冗余，去留待开哥定） |
| `toon-r4.js` | 24,801 | `1b64ca2e69acb655131dd608e51c7575` | 未被引用，指向线上没有的 hair-v3r4.glb（冗余，去留待开哥定） |
| `toon-r5.js` | 31,909 | `a45fc95699f1d95df3dd29b245afadec` | **v3r7 改**：粗色线描边 + 两阶平涂、去 rim（r4）；v3r3 + skin=toon 时加载 |
| `toon.js` | 18,309 | `f04ef1d6a831ea1f13d2f631fbe55385` | v3 日漫皮肤第一版；仅 ?model=v3&skin=toon 加载（入口去留待开哥定） |
| `vendor/addons/BufferGeometryUtils.js` | 31,768 | `c7edaa6ddd54f02026dfb6bcf541e740` | three.js r170 vendor（r17 起未变） |
| `vendor/addons/CSS2DRenderer.js` | 4,701 | `fe4de0686a3e076b10c244b72218d2cb` | three.js r170 vendor（r17 起未变） |
| `vendor/addons/GLTFLoader.js` | 110,266 | `4c43d9d87ee5f3ef06fda47e7a3991c1` | three.js r170 vendor（r17 起未变） |
| `vendor/addons/OrbitControls.js` | 32,134 | `eea65b12949b3dd36c69dd1f64416037` | three.js r170 vendor（r17 起未变） |
| `vendor/addons/TransformControls.js` | 41,663 | `1db40087885c8f6a64e5ffe78a9af8ab` | three.js r170 vendor（r17 起未变） |
| `vendor/addons/meshopt_decoder.module.js` | 24,850 | `cd7a7b72371f13b93fa92a8d3176762f` | three.js r170 vendor（r17 起未变） |
| `vendor/libs/lz-string.min.js` | 4,814 | `4a13d53447d3ca7e14a731c560a81470` | three.js r170 vendor（r17 起未变） |
| `vendor/three.module.min.js` | 691,648 | `954c1c226c332f2aecea3d9d6fbc25d5` | three.js r170 vendor（r17 起未变） |

## 3. 托马斯交付包

见 `<原开发沙箱>/handoff/flare-v3r7-2026-11-16/MD5SUMS`；其中模型、发型、动画、toon-r5.js、fx.js、vendor 与上表同名文件 md5 相同。

## 4. 生成来源

- fx.js：v3r7-fx r1→r4 手写迭代（`v3r7-fx*/site/fx.js`），轨迹逻辑移植自 3D-Body `app/scene/src/fx.js`；验收脚本 `joint/hub/v3r7fx4/`、`joint/hub/v3r7final/`。
- toon-r5.js：v3r5-hair 的 toon-r5.js 经 r2（描边）、r4（去 rim、平滑明暗法线）手改。
- 其余文件来源同 v3r5，见 `docs/v3r5/ASSETS.md`（已标过时，但来源列仍有效）。
