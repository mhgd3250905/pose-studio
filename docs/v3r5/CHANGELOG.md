> **已过时，见 v3r7**：2026-11-16 起唯一台账为 `docs/CHANGELOG.md`（本文件内容已并入其第 1 部分，此处保留原样不再更新）。

# Pose Studio 迭代台账（r17 定版 → v3r5 大版本）

时间均为 2026-11-15 中国时间（CST）。「x」表示记录只精确到十分钟（如 14:3x）。部署 id 是 Cloudflare Pages 部署号前 8 位；「预览」= 预览分支，「生产」= pose.uuugk.win。没有记录的格子写「—」或「待核」。

| # | 时间 | 轮次 | 做了什么 | 关键数值 | 产物路径 | 部署 | 开哥结论 |
|---|---|---|---|---|---|---|---|
| 0 | 01:37–02:5x | flare-arm8（r17 定版基线） | 手臂按解剖参数和 AAOS 活动范围优化，抬手→换位→落撑全过程平滑；右臂 = 左臂镜像 + 时间倒放 | ROM 超限 ≤0.5°；支撑手滑动 9.3/6.9 → 0.4/0.1 cm；手臂逐帧角加速度 ≤3.2°/帧²；左肱骨内旋最大 133→66 | `pose-studio/site/anim/flare-arm8.json`（md5 138c355a）；`pose-studio/tools/opt8.mjs`、`run-arm8.sh` | 生产 09d06f8f | 采用，r17 + flare-arm8 即 r17 定版 |
| 1 | 10:08 | arm8 缓存疑问 | 开哥反馈 `?anim=flare-arm8` 看着像旧动作，怀疑缓存 | — | — | — | 排查结论未记录（待核） |
| 2 | 11:19–11:32 | v3 armfix-r2 + hands-symmetric 对比 | 从 hub 导出 v3 模型和对应动画，做 `?model=v3` 变体 | 锁手误差约 0.16 cm；4 帧截图无明显破面 | `pose-studio/site/model/coach-v3.glb`（md5 a5755a82）、`site/anim/flare-arm8-v3.json`（md5 8fffb8f6） | 预览 v3（https://v3.pose-studio.pages.dev/?anim=flare-arm8&model=v3），部署 id 待核 | 否决：r17 更好（v3 身体涂抹多）；v3 只留预览 |
| 3 | 11:47（另记 ~12:30） | v3 + 日漫三渲二皮肤 toon.js | 新增 `toon.js`，app.js 加三处钩子，只在 `skin=toon` 时加载 | 不带 skin 时 r17 与 v3 截图逐像素不变；已知鼻尖小阴影点、领口袖口偶有锯齿暗线 | `pose-studio/site/toon.js`（md5 f04ef1d6）；对比图 `pose-studio/v3model/toon-cmp.png` | 预览 v3，5d46402d | 方向保留并演进为 toon-r3/r4/r5（开哥对这一轮的明确表态未记录，待核） |
| 4 | 12:10–12:40 | 第 160 帧手偏移 / 手臂轨迹排查 + `?clean=1` | 数值排查 r17 与 v3 差异；修 decode.mjs 对 v3 分享码误报骨盆位移；预览加 `?clean=1`（不读不写本地关键帧） | 腕位置差 ≤1.6 mm、骨骼朝向差 0；v3 手腕→指尖 15.9 cm vs r17 22.2 cm；decode 误报的骨盆位移 −10.9 cm 已修 | `pose-studio/v3model/toon-handfix.png`、`arm-track.png`；`pose-studio/decode.mjs` | 预览（clean=1），部署 id 待核 | 根因：开哥浏览器第 160 帧自动存了关键帧，导致 153–160 帧右手偏 |
| 5 | 13:24 建成；13:3x 上预览 | v3-r3 模型 | 单层身体重建、分材质分区、衣区去噪、去袖口环、腋下封闭、大臂加粗、肩部回归；新增 `toon-r3.js`（按 `_region` 分区） | 衣区噪点 RMS 0.150→0.061 mm；大臂 t0.9 26.4→28.3 cm；肩部 689 样本穿模 0、尖折 −88%、翻面 −22%、塌缩 +18%、0 帧更差；顶点 110,342→135,136 | `v3r3/coach-v3r3.glb`（原 r3，md5 c00d3be5）、`v3r3/toon-r3.js`、`v3r3/deploy-site/`、`v3r3/data/` | 预览 v3，71e8a474（model=v3r3） | 采用（开哥已同意） |
| 6 | 14:04 完成；14:1x 部署 | 脚踝绷脚 + 手指整体压平（foot-hand） | 绷脚 40°（只改双踝）；handFlat_L/R morph（按腕高和掌心朝向自动加权） | 原版踝跖屈中位约 1°（勾脚）；低位扫地段受地面限制仍未绷直，需抬腿 4–5 cm；支撑帧指腹贴地 100%；权重 0 时逐像素同原版 | `v3r3/foot-hand/`（flare-arm8-v3r3-foot.json、coach-v3r3-flat.glb、deploy-site-fh.patch） | 绷脚动画上预览 v3，93447135（anim=flare-arm8foot&model=v3r3）；14:14 撤下重新部署，id 待核 | 两项都否决：14:1x「手不要整体压平，只把支撑时无名指、小指伸直」；14:14「脚不改了，绷脚版不如原版」 |
| 7 | 14:16–14:3x | 膝伸直（leg-straight） | Shin 全程 0°，髋 + 踝最小二乘补偿；右腿版 flare-arm8leg、双腿版 flare-arm8legs，v3r3 / r17 各一份 | 右 Shin 最大 29.51°→0°，左 29.64°→0°；髋-膝-踝最小夹角 155.5°→176.3°；其余骨骼与字段差异 0；肘角差 0 | `v3r3/leg-straight/`（4 个 json、4 个 CSV、leg-cmp.png、legs-cmp.png、data/verify-summary.json） | 预览 v3（anim=flare-arm8leg / flare-arm8legs），部署 id 待核 | 14:37 选双腿版（采用 flare-arm8legs）；右腿版未采用 |
| 8 | 14:3x | 无名指 / 小拇指伸直（ring-pinky） | 直接改网格，只动 hands 图元两指 3626 个顶点 | 小指 56.9/57.1°→17.0/17.2°；无名指 32.3/30.3°→4.8/4.7°；支撑帧小指最低点 18.2→21.3 mm、无名指 15.8→18.2 mm（不穿地）；翻面三角形 0；GLB 结构比对 98 项 0 差异；162 帧肘膝角逐位相同、页面报错 0 | `v3r3/ring-pinky/coach-v3r3-rp.glb`（md5 8e5a6c7d）、`rp-cmp.png`、`rp_info.json`、`verify_rp.json` | 替换预览 v3 的 coach-v3r3.glb，部署 id 待核 | 采用（开哥 14:37 要「把手部也弄好」，随后并入 v3r4） |
| 9 | 14:4x | v3r4 存档 | 冻结 v3r3 + 手指伸直 + 双腿伸直版 | glb md5 8e5a6c7d 线上回读一致 | `versions/v3r4-2026-11-15/`（README、MD5SUMS、site/） | 预览 v3r4，8a71120e（https://v3r4.pose-studio.pages.dev/?anim=flare-arm8legs&model=v3r3&skin=toon&clean=1） | 开哥确认「先保存版本」 |
| 10 | 17:30 | 换装 / 发型评估 | 评估在 toon 上做发型和换装的难度 | 配色/分区改款易；短发、帽子刚性挂头骨中低难度；长发与宽松外层高风险 | — | — | 开哥要试做发型 |
| 11 | 17:3x–18:0x | v3r4-style 发型 + 配色初版 | 新增 toon-r4.js + hair-v3r4.glb（spiky/mid/beanie）+ 配色 default/mono/redblack + cap/hairc 参数 | 三款 162 帧穿模 0；无参数与 v3r4 像素差 0；三角形 spiky 1424 / mid 1906 / beanie 992 | `v3r4-style/`（site/、style-cmp.png、data/） | 预览 v3r4-style，b2b90ad9（URL 待核） | 不采用：侧后露馅，被 v3r5 精修版取代 |
| 12 | 19:3x | v3r5-hair 发型 360° 精修 | 重做发罩 + 扁发束结构，只留 spiky/mid/beanie；toon-r5.js（仅换发型文件路径） | 三角形 spiky 7812 / mid 7776 / beanie 2988；162 帧穿模 0；离身体最近 57.4–67.7 mm（都在颈部）；回归 23 组 allOk、报错 0；无发型时像素差 0 | `v3r5-hair/`（site/model/hair-v3r5.glb md5 15132e8a、site/toon-r5.js、hair360.png、data/） | 预览 v3r5-hair，部署 id 待核 | 采用（定稿）；beanie 帽檐细线未修 |
| 13 | 19:5x | v3r5 上生产（参数版） | 把 v3r3、双腿版、toon-r3/r4/r5、hair-v3r5 并入线上站点；默认入口仍为 r17 | md5 线上回读一致；app.js 9756ee03 | 冻结 `versions/v3r5-final-2026-11-15/` + `v3r5-final-MD5SUMS`；上线前备份 `versions/prod-r17-before-v3r5/` | 生产 65caa40e | 开哥「人物形象优化定稿…推进到主线路」 |
| 14 | ~20:05 | 默认入口切新形象 | app.js：无 model 参数时自动补 `model=v3r3&skin=toon&anim=flare-arm8legs&hair=spiky`；`model=r17` 走旧路径 | `?model=r17` 与旧线上逐像素一致；r17 关键帧存储键不变；app.js 6f1b7b77 线上回读一致 | `versions/v3r6-default-2026-11-15/` + `v3r6-default-MD5SUMS` | 生产 126f246f | 开哥定：默认切新形象，默认发型 spiky；视为 r17 后新大版本 |
| 15 | 20:05 后 | 定版文档 | 写本套文档与台账、转 PDF、传 Drive | — | `pose-studio/docs/v3r5/` | — | — |

## 未采用 / 已否决汇总
- v3 armfix-r2 直接替换 r17（#2）：否决，v3 身体涂抹多；后续用 v3r3 重建身体解决。
- handFlat 整体压平手（#6）：否决，改为只伸直无名指、小指（#8）。
- 绷脚 40° 版 flare-arm8foot（#6）：否决，脚保持原版。
- 仅右腿伸直版 flare-arm8leg（#7）：未采用，选双腿版。文件仍在线上 anim 目录（`flare-arm8leg*.json`），可用 `?anim=flare-arm8leg` 打开。
- v3r4-style 初版发型 hair-v3r4.glb（#11）：侧后露馅，被 v3r5 取代；线上不含 hair-v3r4.glb，但 toon-r4.js 仍在线上目录（未被引用，toon-r4.js 内写的是 hair-v3r4.glb 路径）。

## 备注
- 此前 r17 线上历史（flare-arm1～arm7 关键帧编辑、镜像等，00:00–02:00）属于 r17 定版之前，不列入本台账；文件仍在 anim 目录。
- `anim/flare-arm8-v3r3.json` 与 `flare-arm8-v3.json` 逐字节相同（md5 8fffb8f6），即 v3r3 直接沿用 v3 的 arm8 动画。

| 2026-11-15 20:2x CST | v3r6b 链接修复 | 「复制链接」保留 ?model/hair/outfit 等参数（app.js 一行）；decode.mjs 改读 versions/v3r6b-2026-11-15/anim，新入口分享码可解 | 线上源 <原开发沙箱>/versions/v3r6b-2026-11-15/（MD5SUMS: versions/v3r6b-MD5SUMS） | 生产已部署，app.js md5 线上回读一致 | 修复文档「待核」1、2 项；第 3 项（不带 model 的旧书签落到新形象）为定稿设计，回 r17 用 &model=r17 |
