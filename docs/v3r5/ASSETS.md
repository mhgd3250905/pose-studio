> **已过时，见 v3r7**（2026-11-16）：当前线上 = v3r7，源码 `versions/v3r7-final-2026-11-16/site/`，生产部署 dda405b3。本文件记录 v3r5/v3r6 时的状态，保留作历史；当前说明见 `docs/v3r7/`，版本索引见 `docs/VERSIONS.md`，台账见 `docs/CHANGELOG.md`。

# Pose Studio v3r5 资产台账（线上文件）

- 线上源码目录：`<原开发沙箱>/versions/v3r6-default-2026-11-15/`（生产部署 126f246f）
- md5 取自 `<原开发沙箱>/versions/v3r6-default-MD5SUMS`；2026-11-15 本次编写文档时对目录重新 `md5sum -c`，全部通过。字节数为目录内文件实际大小。
- 路径简写：`pose-studio/…`、`v3r3/…`、`v3r4-style/…`、`v3r5-hair/…` 都在 `<原开发沙箱>/` 下。
- 「待核」= 资料里没写明是哪个脚本生成，按文件名推断。

## 1. 站点文件（MD5SUMS 所列 28 个）

| 文件 | 字节 | md5 | 内容 / 来源 | 产出位置 | 生成脚本 / 复现入口 |
|---|---|---|---|---|---|
| `_headers` | 37 | `e0a934a4392c2f3cec42265b895c9937` | r17 起沿用（noindex 头） | `—` | 手写 |
| `anim/flare-arm1.json` | 175,927 | `cd558ccb871156d7e44450a7b4bc85a4` | 手臂底版 arm1（镜像快速验收） | `pose-studio/site/anim/` | pose-studio/tools/armkeys.mjs |
| `anim/flare-arm2.json` | 141,423 | `97609763756c43c16b4ad3743c5c828a` | arm2：开哥 22 关键帧烘焙 | `pose-studio/site/anim/` | pose-studio/tools/bake2.mjs |
| `anim/flare-arm3.json` | 160,438 | `70d32ad50b5411e1c2b57ccedb5e103b` | arm3：左前臂匀速伸展 + 平滑 | `pose-studio/site/anim/` | pose-studio/tools/smooth3.py |
| `anim/flare-arm4.json` | 141,842 | `01b17c215c6956ba16babf484b4cc8af` | arm4：竖直镜面镜像（已作废方向） | `pose-studio/site/anim/` | pose-studio/tools/mirror4.mjs（待核） |
| `anim/flare-arm5.json` | 142,035 | `100a02a39559c8e291b55a698ca7068d` | arm5：逐帧优化（逐帧跳变严重，作废） | `pose-studio/site/anim/` | pose-studio/tools/fixarm5.mjs |
| `anim/flare-arm6.json` | 141,795 | `34150ba23260b19369ea90b041eb67d3` | arm6：镜像 + 时间倒放 | `pose-studio/site/anim/` | pose-studio/tools/mirror6.mjs |
| `anim/flare-arm7.json` | 141,395 | `cdeee2d00c6524abfe7e050f613c315f` | arm7：手掌扭转移到前臂 + 软限 | `pose-studio/site/anim/` | pose-studio/tools/fix7.mjs → mirror6.mjs |
| `anim/flare-arm8-v3.json` | 143,186 | `8fffb8f61684bb1c9fe67283822c63dd` | arm8 的 v3 版 | `pose-studio/site/anim/flare-arm8-v3.json` | pose-studio/tools/v3-anim.mjs（待核） |
| `anim/flare-arm8-v3r3.json` | 143,186 | `8fffb8f61684bb1c9fe67283822c63dd` | 与 flare-arm8-v3.json 逐字节相同，v3r3 直接沿用 | `v3r3/deploy-site/anim/flare-arm8-v3r3.json` | 复制 |
| `anim/flare-arm8.json` | 162,284 | `138c355a23805ebc295b4901b8843a96` | arm8：r17 定版手臂（r17 用） | `pose-studio/site/anim/flare-arm8.json` | pose-studio/tools/run-arm8.sh（opt8.mjs）；验收 verify8b.mjs、acc.py、curves.py、jump.py |
| `anim/flare-arm8leg-v3r3.json` | 141,193 | `bd2e20930e55e7d3c1ccf322d0032913` | 右腿伸直版（v3r3 用），未采用 | `v3r3/leg-straight/flare-arm8leg-v3r3.json` | v3r3/leg-straight/tools/run.py（solve.py、write.py、verify.py） |
| `anim/flare-arm8leg.json` | 159,637 | `4456f3b7fc8d40c4e31919362931abba` | 右腿伸直版（r17 用），未采用 | `v3r3/leg-straight/flare-arm8leg.json` | v3r3/leg-straight/tools/run.py（solve.py、write.py、verify.py） |
| `anim/flare-arm8legs-v3r3.json` | 139,115 | `974ce261610408f8594ab73d6cafc8aa` | 双腿伸直版（v3r3 用），已采用；新默认入口动画 | `v3r3/leg-straight/flare-arm8legs-v3r3.json` | v3r3/leg-straight/tools/run.py（solve.py、write.py、verify.py） |
| `anim/flare-arm8legs.json` | 157,571 | `56c70555516c606d80a46cacdeb36833` | 双腿伸直版（r17 用），已采用 | `v3r3/leg-straight/flare-arm8legs.json` | v3r3/leg-straight/tools/run.py（solve.py、write.py、verify.py） |
| `anim/flare-keys-seed.json` | 605 | `bbf7fb2ae2bbf97e506d1ebc807cc4e2` | 开哥 5 帧左臂种子关键帧（51/55/57/63/69），仅 anim=flare 且无本地存储时预载 | `pose-studio/site/anim/` | pose-studio/tools/seedkeys.mjs（待核） |
| `anim/flare.json` | 138,915 | `c780d4a1dfed130680890cb9e981c528` | 托马斯全旋原版 162 帧（肘部修复版，视频解算）；r17 默认动画 | `pose-studio/site/anim/flare.json` | pose-studio/tools/run-export.sh（export-flare.mjs）→ build-flare.mjs |
| `app.js` | 48,798 | `6f1b7b77d858f5c06aebe3fb88cd8e86` | v3r5-final app.js + 默认入口改动（第 8–11 行等）；与 prod-r17 的差异见 RELEASE.md | `—` | 手改；对比基线 versions/prod-r17-before-v3r5/app.js、v3r5-final-2026-11-15/app.js |
| `index.html` | 4,836 | `6706f0be3a22b6566785dca12f0594f3` | r17 起沿用，本版未改（与 prod-r17 备份 md5 相同） | `—` | 手写 |
| `model/coach-v3.glb` | 1,512,512 | `a5755a827cc45ef0ecb3ee8a366a10f0` | v3 模型（training-human-v3-armfix 0.1.0-r2 + hands-native-c1r2-symmetric-r1） | `pose-studio/site/model/coach-v3.glb` | pose-studio/tools/build-v3glb.mjs（从 v3model/geo.json 构建） |
| `model/coach-v3r3.glb` | 1,829,680 | `8e5a6c7d771fe67e60e2724d7cb05dc4` | v3r3 + 无名指/小指伸直，= v3r3/ring-pinky/coach-v3r3-rp.glb（原 r3 为 v3r3/coach-v3r3.glb，md5 c00d3be5） | `v3r3/ring-pinky/coach-v3r3-rp.glb` | 建模：v3r3 tools/dump-v3.mjs→s1_vox.py→s2_mc.py→s3_clean.py→s4_assemble.py→s5_arm.py→s6_regions.py→build-r3.mjs；手指：ring-pinky/build_rp.py→export_bins.py→node build_glb.mjs coach-v3r3-rp.glb→node verify_rp.mjs |
| `model/coach.glb` | 1,206,864 | `ef5dc100d07055e8bd9a935a324c8717` | r17 模型：flare-real/r17-real2.glb 去动画 + meshopt 压缩（8.3MB→1.2MB） | `pose-studio/site/model/coach.glb` | pose-studio/tools/strip.mjs |
| `model/hair-v3r5.glb` | 473,200 | `15132e8ade684d98c263bf12e6f1d21d` | v3r5 精修发型 3 款（hair_spiky/hair_mid/hair_beanie 节点，head 骨骼局部坐标） | `v3r5-hair/site/model/hair-v3r5.glb` | v3r5-hair/tools/hairgen5.py（随机种子固定，可复现） |
| `robots.txt` | 26 | `f71d20196d4caf35b6a670db8c70b03d` | r17 起沿用（noindex） | `—` | 手写 |
| `style.css` | 7,151 | `9f67504a19d649c7dfaece6b5dfec7d3` | r17 起沿用，本版未改（与 prod-r17 备份 md5 相同） | `—` | 手写 |
| `toon-r3.js` | 18,640 | `c7ad430ed4789a0dd9e63971528331c8` | 按 _region 分区的 toon（v3r3 用），= v3r3/toon-r3.js；线上当前未被 app.js 直接引用（v3r3 走 toon-r5） | `v3r3/toon-r3.js（补丁 v3r3/toon-r3.patch）` | 手改 |
| `toon-r4.js` | 24,801 | `1b64ca2e69acb655131dd608e51c7575` | v3r4-style 加发型/配色版，引用 hair-v3r4.glb（线上无此文件）；当前未被 app.js 引用 | `v3r4-style/site/toon-r4.js` | 手写 |
| `toon-r5.js` | 24,893 | `92d67fc86c23ef3764404d8f78657155` | = toon-r4.js，仅发型文件改为 model/hair-v3r5.glb；model=v3r3&skin=toon 时加载 | `v3r5-hair/site/toon-r5.js` | 手改 |
| `toon.js` | 18,309 | `f04ef1d6a831ea1f13d2f631fbe55385` | v3 日漫三渲二皮肤第一版（11:47）；model=v3&skin=toon 时加载 | `pose-studio/site/toon.js` | 手写；调试 pose-studio/tools/toonrun.sh、toonprobe.mjs |

## 2. vendor（MD5SUMS 未列，本次实算）

three.js r170 本地 vendor，自 r17 起未变：v3r6-default 与 prod-r17-before-v3r5 两个目录的 vendor 整体 md5 清单相同（清单哈希 21bfa829…）。

| 文件 | 字节 | md5 |
|---|---|---|
| `vendor/addons/BufferGeometryUtils.js` | 31,768 | `c7edaa6ddd54f02026dfb6bcf541e740` |
| `vendor/addons/CSS2DRenderer.js` | 4,701 | `fe4de0686a3e076b10c244b72218d2cb` |
| `vendor/addons/GLTFLoader.js` | 110,266 | `4c43d9d87ee5f3ef06fda47e7a3991c1` |
| `vendor/addons/OrbitControls.js` | 32,134 | `eea65b12949b3dd36c69dd1f64416037` |
| `vendor/addons/TransformControls.js` | 41,663 | `1db40087885c8f6a64e5ffe78a9af8ab` |
| `vendor/addons/meshopt_decoder.module.js` | 24,850 | `cd7a7b72371f13b93fa92a8d3176762f` |
| `vendor/libs/lz-string.min.js` | 4,814 | `4a13d53447d3ca7e14a731c560a81470` |
| `vendor/three.module.min.js` | 691,648 | `954c1c226c332f2aecea3d9d6fbc25d5` |

## 3. 各模型 / 动画在哪个入口用到

| 入口 | 模型 | 皮肤脚本 | 动画（默认） | 发型 |
|---|---|---|---|---|
| 无参数（默认）→ `model=v3r3&skin=toon&anim=flare-arm8legs&hair=spiky` | `model/coach-v3r3.glb` | `toon-r5.js` | `anim/flare-arm8legs-v3r3.json` | `model/hair-v3r5.glb`（spiky） |
| `?model=v3r3`（不带 skin） | `model/coach-v3r3.glb` | 不加载 | `anim/flare-v3r3.json` 不存在 → 回落 `anim/flare.json` | 无 |
| `?model=v3&skin=toon` | `model/coach-v3.glb` | `toon.js` | 回落 `anim/flare.json`；常用 `&anim=flare-arm8` → `flare-arm8-v3.json` | 无 |
| `?model=r17` | `model/coach.glb` | 不加载 | `anim/flare.json` | 无 |

（第 2、3 行的回落逻辑按 app.js 第 117–119 行推断。）

## 4. 历史版本目录与校验文件

| 目录 | 校验 | 说明 |
|---|---|---|
| `<原开发沙箱>/versions/v3r6-default-2026-11-15/` | `versions/v3r6-default-MD5SUMS` | 当前线上（126f246f） |
| `<原开发沙箱>/versions/v3r5-final-2026-11-15/` | `versions/v3r5-final-MD5SUMS` | 参数版（65caa40e）；与 v3r6 只差 app.js（9756ee0304a0c4721b42ac9f823ce5d3） |
| `<原开发沙箱>/versions/prod-r17-before-v3r5/` | 无 MD5SUMS（本次实算 app.js a98818defb5cc80dc53ff515372ba602） | 上线 v3r5 前的生产 r17 备份；含 coach.glb、coach-v3.glb、toon.js、flare/arm1–8/arm8-v3 动画，不含 v3r3、legs、toon-r3/r4/r5、hair |
| `<原开发沙箱>/versions/v3r4-2026-11-15/` | `versions/v3r4-2026-11-15/MD5SUMS`（3 个文件） | v3r4 存档：coach-v3r3.glb 8e5a6c7d…、flare-arm8legs-v3r3.json 974ce261…、flare-arm8legs.json 56c70555… |

## 5. 非线上的关键中间产物

| 文件 | md5 | 说明 |
|---|---|---|
| `v3r3/coach-v3r3.glb` | `c00d3be590e687fef767f00d7e63cc8f` | 原 r3 模型（手指未改），1,829,748 B |
| `v3r4-style/site/model/hair-v3r4.glb` | `c5bd63498ebc49788b894f843c9e631f` | 初版发型，已被 v3r5 取代，未上生产 |
| `v3r3/foot-hand/coach-v3r3-flat.glb` | — | handFlat morph 版（已否决） |
| `v3r3/foot-hand/flare-arm8-v3r3-foot.json` | — | 绷脚 40° 版（已否决） |
| `<原开发沙箱>/flare-real/r17-real2.glb` | — | r17 原始模型（coach.glb 的来源） |

## 6. 复现入口汇总

- **v3r3 模型**：`<原开发沙箱>/v3r3/tools/` 下 `dump-v3.mjs → s1_vox.py → s2_mc.py → s3_clean.py → s4_assemble.py → s5_arm.py → s6_regions.py → build-r3.mjs`；回归 `hubpose.mjs`（只读跑 hub 配方取骨骼）+ `regress.py` + `summ.py`；出图 `snap.mjs` / `mkshoulder.py` / `compose.py`。
- **无名指 / 小指**：`v3r3/ring-pinky/`：`build_rp.py → export_bins.py → node build_glb.mjs coach-v3r3-rp.glb → node verify_rp.mjs → contact.py`；出图 `mkjobs.py` + `<原开发沙箱>/joint/hub/fh-render.mjs` → `compose.py`。端到端 `rp-e2e.mjs`。
- **双腿伸直**：`v3r3/leg-straight/tools/`：`lsk.py`（three.js 同款线性蒙皮）、`solve.py`、`run.py`、`write.py`、`verify.py`、`compose.py`；浏览器脚本 `<原开发沙箱>/joint/hub/legdump.mjs`、`legsnap.mjs`。
- **发型 v3r5**：`v3r5-hair/tools/hairgen5.py` → `check.py` + `merge.py`（162 帧穿模）→ `nape.py`；页面回归 `<原开发沙箱>/joint/hub/v3r5hair/run_regress.sh`、`run_pix.sh`、`shots.mjs`（复用 `../v3r4style/regress.mjs`、`fullshot.mjs`、`common.mjs`）；出图 `tools/iter.sh`、`tools/compose.py` → `hair360.png`。
- **flare-arm8（r17 定版手臂）**：`pose-studio/tools/run-arm8.sh`（opt8.mjs）；验收 `verify8b.mjs`、`acc.py`、`curves.py`、`jump.py`。
- **原版 flare.json**：`pose-studio/tools/run-export.sh`（只读调用 hub）→ `build-flare.mjs`，详见 `pose-studio/README.md`。
- **部署**：`tools/pages_upload.py <dir> pose-studio <branch> [--i-mean-production]`（Pose Studio 实际用的是哪份脚本「待核」，见 RELEASE.md 第 8 节）。
