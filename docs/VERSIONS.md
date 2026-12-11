# Pose Studio 版本总索引

唯一的版本索引。时间为中国时间（CST）。部署 id = Cloudflare Pages 部署号前 8 位（取自 Pages API 部署列表，2026-11-16 00:2x 查询）；「—」= 没有部署过。
台账（每轮做了什么）见 `docs/CHANGELOG.md`；当前生产版说明见 `docs/v3r7/RELEASE.md`；v4 预览说明见 `docs/v4/RELEASE.md`（v4r3 界面见第九节与 `docs/v4/UI-REDESIGN.md`；v4r4 手机操作见第十节；v4r5 滑块修复见第十一节；v4r6 关节快捷选择与滑条紧凑化见第十二节）。

状态：**线上** = 当前生产；**冻结** = 定版资源、不在 Pose Studio 线上；**回滚点** = 上一个生产版，回滚首选；**存档** = 曾经上线或定版、保留可回滚；**过程版** = 迭代中间稿，已被后续版本取代，只留作记录，不再部署。

| 版本 | 日期 | 内容 | 状态 | 路径（站点目录） | 校验 | 部署 id |
|---|---|---|---|---|---|---|
| **r4.1-photo-spine**（画风精修 + 3D 物理实景棚拍 + 启动 OOM 修复 + 下胸椎中立化） | 2026-12-11 10:30 | 基于 `cb7ad2d`（r3 人体主线，含手部/前脚掌/多点支撑/独立换装）+ 四大画风着色器与描边精修 + 新增 `photo-scenes.js` 6 套 3D 物理实景与高度感知接触硬化投影 + 默认入口 `root.visible=false` 启动 OOM 修复 + `jointfix.js` 下胸椎/腰胸交界 `C²` 中立化校正（见 CHANGELOG #46）；模型 glb 未改 | **源码主线（待发布）**（已推 GitHub `main`，未上 Cloudflare 生产；生产现行仍为 r4 `ae74e1ae`） | 仓库 `site/`（`main`） | 关键文件 md5 前 8 位：`app.js` `8f0dba62`、`jointfix.js` `5b966f50`、`toon-r6.js` `2bfb3d1f`、`ssoutline.js` `35e9c831`、`photo-scenes.js` `f2920b75`、`mobile.js` `65e32f2d`、`style.css` `3e524243`；`tests/crossbody.mjs` 通过 | —（未部署生产） |
| **r4**（开哥本机：手机端重构 + 基础底版 + 棚拍 + 防反折限位 + 画风切换 + 胸背 IK） | 2026-12-10 | model-joint-r3-m3 + 50960b0 + 055da45（见 CHANGELOG #44）；模型 glb 不变 | **生产现行**（2026-12-10 开哥放行，生产部署 ae74e1ae；main = 055da45，无 tag） | 仓库 `site/`（main @ 055da45） | `deploy/md5/ae74e1ae-r4-prod.MD5SUMS`（71 行含 _headers；线上回读 70/70 × 3） | 生产 **ae74e1ae** |
| **model-joint-r3-m3**（生理限位 + 扭转分摊 nt1/nt2/st1/at1/ft1b） | 2026-12-07 01:33 | model-joint-r3-rom + nt2（jointtwist-neck.js 9313e2b4，mode cap2）+ at1（新增 jointtwist-limb.js d70dbde2，jointfix.js 3c536ed8）+ ft1b（wristfix-r3.js 83569503）+ 模型 coach-v6j.glb 9d2e74db（只改 JSON extras，BIN 同 st1）；版本串 r3a+nt1+st1+nt2+at1+ft1b | **回滚点**（2026-12-07 23:36 至 2026-12-10 生产 089ce487；joint 预览仍是 c887cb34） | 仓库 `site/`（分支 model-joint-r1 @ f491ecf）；来源 `versions/model-joint-r3-2026-12-04/merge-r3/snap/site-final/` | `deploy/md5/c887cb34-r3m.MD5SUMS`（67 行含 _headers；线上回读 66/66 × 2） | 预览 joint **c887cb34**；生产 **089ce487** |
| model-joint-r3-rom（生理限位 + 颈 nt1 + 躯干 st1） | 2026-12-06 23:14 | model-joint-r3-nt1 + 新增 rom.js 8fbea001（生理限位）+ app.js 839bdda7 / index.html / style.css / mobile.js 接入 + 躯干 st1（jointtwist-spine.js a538c284，jointfix.js 71466642，glb b4f8812f） | 过程版（已被 model-joint-r3-m3 取代） | `versions/model-joint-r3-2026-12-04/rom-r2/snap/site-final/`（未单独入库） | 原沙箱 `rom-r2/snap/site-final.MD5SUMS`（66 行）、`rom-r2/qa/deploy/deploy-MD5SUMS` | 预览 joint 84d2f2eb |
| model-joint-r3-nt1（颈扭转分摊 nt1） | 2026-12-06 20:21 | model-joint-r3-ols4c + 新增 jointtwist-neck.js fdee5fb9（nt1）+ jointfix.js dbd4ff32 + glb b7226d33（JSON extras.neckTwist） | 过程版（已被 model-joint-r3-rom 取代） | `versions/model-joint-r3-2026-12-04/neck-yaw/site-nt/`（未单独入库） | 原沙箱 `neck-yaw/deploy-MD5SUMS` | 预览 joint d735c8d7 |
| model-joint-r3-ols4c（肩 s4c + 描边辅助层修复） | 2026-12-06 16:08 | model-joint-r3-a5f2 + 模型 coach-v6j.glb 换 s4c（2fb5df8421d047b781dcf6d1562c55cc：a5f2 上追加 corrSF 2 槽，水平交叉内收 135° 截面保持）+ jointfix.js s4c（d118a0717c35163339f7c93cab39f4ab）+ ssoutline.js 描边辅助层修复（342219c7a418ed92cc8c459ba0fb948d：TransformControls 辅助物移到图层 31，G 缓冲/主画面不画、fringe 后单独叠画，修旋转圆环交界毛刺）；其余文件不变 | 过程版（已被 model-joint-r3-nt1 取代；视觉验收待开哥） | 仓库 `site/`（分支 model-joint-r1 @ 8ca6656）；来源 `versions/model-joint-r3-2026-12-04/ol-s4c-deploy/site/` | `deploy/md5/d9275ad2-ol-s4c.MD5SUMS`（62 文件；2026-12-06 用 `tools/deploy/deploy.sh --verify-only` 复查 62/62×2） | 预览 joint **d9275ad2** |
| model-joint-r3-a5f2（腋下 a5e + 胸前屈 f2a-C） | 2026-12-06 00:5x | model-joint-r3-seamshoe + 模型换 a5f2（1ec689a1：追加 corrST 21 + corrSA 2 槽，只改衬衫）+ jointfix.js e74106d4 + 新增 jointcorr-spine.js 87b534bd | 过程版（已被 model-joint-r3-ols4c 取代） | `versions/model-joint-r3-2026-12-04/merge-a5f2/site/`（提交 3b1ce78） | `deploy/md5/6bd86583-a5f2.MD5SUMS` | 预览 joint **6bd86583** |
| model-joint-r3-seamshoe（腰缝 + 鞋口） | 2026-12-05 | model-joint-r3-s3w2 + 模型 coach-v6j.glb 换 seam-shoe（098b646d：s3w2 上追加 corrHS 18 个 morph（上衣，衬衫腰缝点与裤子 corr 同驱动））+ jointfix.js seam-shoe（90b1f83e）+ toon-r6.js seam-shoe（cbbf2f95：v6j 鞋帮双面、背面暗色，`?shoein=0` 可关）；其余文件不变；`?model=v5`/`v3r3`、`?ssol=0` 照旧；分享码与 V5 互通 | 过程版（已被 model-joint-r3-a5f2 取代） | `versions/model-joint-r3-2026-12-04/seam-shoe-deploy/site/`（来源 seam-shoe；分支 model-joint-r1） | `versions/model-joint-r3-2026-12-04/seam-shoe-deploy/deploy-MD5SUMS` | 预览 joint **4015cf3c**（提交 7f40d89） |
| model-joint-r3-s3w2（肩 S3 + 腰 W2） | 2026-12-05 | model-joint-r3-s2 + 模型 coach-v6j.glb 换 s3w2（38a9564d：s2 上追加 corrS3 18 + corrP 12 个 morph（皮肤+上衣共用）、W1 衬衫侧腰平顺 + corrW 1 个 morph）+ jointfix.js s3w2（221716d3，含肩 180° 缝连续展开、morph 法线补齐置零）+ 新增 jointcorr-scap.js（a55eca67）、jointcorr-waist.js（fb945df9）；其余文件不变；`?model=v5`/`v3r3`、`?ssol=0` 照旧；分享码与 V5 互通 | 过程版（已被 model-joint-r3-seamshoe 取代；joint 现指 seamshoe） | `versions/model-joint-r3-2026-12-04/merge-s3w2-deploy/site/`（来源 shoulder-s3/merge-s3w2；分支 model-joint-r1） | `versions/model-joint-r3-2026-12-04/merge-s3w2-deploy/deploy-MD5SUMS` | 预览 joint **c99cbe3e**（提交 17a4270） |
| model-joint-r3-s2（肩 S2 修正层 corrS） | 2026-12-05 | model-joint-r3-sk2h + 模型 coach-v6j.glb 换 s2（5372cac0：sk2h 上追加 corrS 12 个 morph，皮肤+上衣共用）+ jointfix.js s2（4933a877）+ 新增 jointcorr-shoulder.js（08bd65af）；其余文件不变；`?model=v5`/`v3r3`、`?ssol=0` 照旧；分享码与 V5 互通 | 过程版（已被 model-joint-r3-s3w2 取代；joint 现指 s3w2） | `versions/model-joint-r3-2026-12-04/merge-s2/site/`（来源 shoulder-s2/s2-final；分支 model-joint-r1） | `versions/model-joint-r3-2026-12-04/merge-s2/deploy-MD5SUMS` | 预览 joint **ec51e7bf**（提交 620d650） |
| model-joint-r3-sk2h（肩 S1 s1a + 膝 K2 k2b + 髋 H1 corrA a18） | 2026-12-05 03:33 | model-joint-r3-k1b + 模型 coach-v6j.glb 换 sk2h（9759bb7e：wb3+e1a 底按 builder 重建——s1-build 肩部权重按极角重布 + 自适应过渡带驱动（不加骨不加 morph），k2-build 膝修正 36 个 morph（压扁沿腿延伸 30 cm、截面保持、165° 档），h1-build a18 髋外展凹陷修正 corrA 30 个 morph；肘 e1a 30 个、髋 18 个 morph 保持）+ jointfix.js h1（a962d6ff）+ 新增 jointcorr-hipabd.js（941f2da3）；jointcorr.js 288bd782、jointcorr-knee.js 23d09bca、wristfix-r3.js、app.js、index.html 不变；`?model=v5`/`v3r3`、`?ssol=0` 照旧；分享码与 V5 互通 | 过程版（已被 model-joint-r3-s2 取代；joint 现指 s2） | `versions/model-joint-r3-2026-12-04/merge-sk2h/site/`（来源 shoulder-s1/s1a + knee-k2/k2b + hip-h1/h1-final a18；分支 model-joint-r1） | `versions/model-joint-r3-2026-12-04/merge-sk2h/deploy-MD5SUMS` | 预览 joint **bc7e629a**（提交 c120ad2） |
| model-joint-r3-k1b（肘 E1 e1a + 膝 K1 k1b 姿势空间修正形状） | 2026-12-04 23:5x | model-joint-r3-wb3 + 模型 coach-v6j.glb 换 k1b（94547d22：wb3 + 皮肤肘修正 30 个 morph、裤子膝修正 30 个 morph，屈肘×旋前旋后 / 屈膝×小腿扭转连续驱动）+ jointfix.js k1（041cd529）+ jointcorr.js e1a（288bd782）+ 新增 jointcorr-knee.js（23d09bca）；index.html/app.js/wristfix-r3.js 不变；`?model=v5`/`v3r3`、`?ssol=0` 照旧；分享码与 V5 互通 | 过程版（已被 model-joint-r3-sk2h 取代；joint 现指 sk2h） | `versions/model-joint-r3-2026-12-04/joint-k1b/site/`（来源 knee-k1/k1b + elbow-e1/e1a；分支 model-joint-r1） | `versions/model-joint-r3-2026-12-04/joint-k1b/deploy-MD5SUMS`（58 个文件） | 预览 joint **12e94f0c**（提交 f78851c） |
| model-joint-r3-wb3（手腕扭转分摊 + 腕口权重统一） | 2026-12-04 22:3x | model-joint-r3c15 + 新增 wristfix-r3.js（v6j 用；V5/v3r3 仍 r2）+ app.js 加载 + 模型 coach-v6j.glb 腕口权重 v2（r3c15 派生，其余字节不变）；分享码与 V5 互通 | 过程版（已被 model-joint-r3-k1b 取代；joint 现指 k1b） | `versions/model-joint-r3-2026-12-04/wrist-wb/wb3-final/`（分支 model-joint-r1） | wb3-final/MD5SUMS | 预览 joint **93c9ce8a**（提交 d884e34） |
| **model-joint-r3c15**（关节根治 r3 第二阶段，模型 r3c15） | 2026-12-04 14:11 | model-joint-r3 + 模型换 r3c15（r3h19 骨骼/权重不变 + 裤子 18 个姿势空间修正形变 morph，权重随髋屈/展连续变化，屈 ≤ 60° 全 0）+ jointfix.js r3c2（驱动 morph、着色器补 morph 片段）+ 新增 jointcorr.js；`?model=v5`/`v3r3`、`?ssol=0` 照旧；分享码与 V5 互通 | 过程版（已被 model-joint-r3-wb3 取代） | `versions/model-joint-r3-2026-12-04/`（仓库 pose-studio 分支 model-joint-r1 @ 5231eea0） | `versions/model-joint-r3-2026-12-04/deploy-MD5SUMS-r3c15`（55 个文件） | 预览 joint **a65151f3** |
| model-joint-r3（关节根治 r3，模型 r3h19） | 2026-12-04 11:37 | model-joint-r1 + 模型换 r3h19（髋权重按极角连续重布线 + 裆部两腿链混合 + 折缝集中 adapt；小腹不再跟大腿走；肩同 r1）+ jointfix.js 支持 adapt/src2 + 新增 ssoutline.js 屏幕空间描边（默认，`?ssol=0` 回外壳）；`?model=v5`/`v3r3` 照旧；分享码与 V5 互通 | 过程版（已被 model-joint-r3c15 取代；joint 现指 a65151f3） | `versions/model-joint-r3-2026-12-04/`（仓库 pose-studio 分支 model-joint-r1 @ e2ee216f） | `versions/model-joint-r3-2026-12-04/deploy-MD5SUMS`（54 个文件） | 预览 joint **da9b8faa** |
| model-joint-r1（关节优化 r1） | 2026-12-04 01:11 | v4r6-jointfab + 新人体模型 coach-v6j（V5 腕修复 + 肩/髋半跟随辅助骨 + 按顶点 DQS + 静止补三角肌；新增 jointfix.js，带上 wristfix-r2.js、toon-r6.js）；顶栏「模型」按钮切 V5，`?body=v6j/v5/v3r3`；与 V5 分享码互通 | 过程版（已被 model-joint-r3 取代；joint 现指 da9b8faa） | `versions/model-joint-r1-2026-12-03/site/`（仓库 pose-studio 分支 model-joint-r1 @ d0270115） | `versions/model-joint-r1-2026-12-03/site/MD5SUMS`（54 个文件） | 预览 joint 3b54fcd5 |
| **v4r6-jointfab** | 2026-12-03 20:06 | v4r5-fix + 手机「关节快捷选择」（画面右下角悬浮按钮，点开骨骼节点图，点节点即选中并自动收起；与抽屉小人图同一组件/同一选中逻辑；「细」上移到它上方）+ 抽屉 X/Y/Z 滑条紧凑化（去掉 ±1/±5；一行色标+名称+可输入数值，滑条紧随，第一屏三条全可见；相对拖动、离开滑条越远越细 ×1/4 ×1/10、拖动时手指上方放大显示数值、步进 0.1°）；改 mobile.js、style.css，app.js 只加内部接口；电脑端不变 | **预览**（分支 v4，未上生产） | `versions/v4r6-jointfab-2026-12-03/site/` | `versions/v4r6-jointfab-2026-12-03/MD5SUMS`（49 个文件） | 预览 v4 **7d995509** |
| v4r5-fix | 2026-12-03 15:50 | v4r4-mobile + X/Y/Z 滑块修复（拖 Y 过 90° 被拦住、X/Z 跳 180°：关节欧拉值缓存 + 两组等价解里挑不越限位、离上次最近的；按有效范围夹紧；手机 ±1/±5 改读当前行）；只改 app.js、mobile.js；电脑端画面不变，只有 \|Y\|>90° 关节的读数写法不同 | 过程版（已被 v4r6-jointfab 取代；分支 v4 现指 7d995509） | `versions/v4r5-fix-2026-12-03/site/` | `versions/v4r5-fix-2026-12-03/MD5SUMS`（49 个文件） | 预览 v4 **422d0307** |
| v4r4-mobile | 2026-12-03 11:38 | v4r3-ui + 手机/触屏模式（新增 mobile.js：点选加粗命中、选中后单指拖转/双指拧自转/按住「细」1/4、拖手脚拖点上移约 2 cm + 放大镜、底部抽屉滑块 ±1/±5、横屏两栏、全屏副页、分享码复制粘贴；`pointer:coarse` 或宽 <820 自动开，`?mobile=1/0`）；电脑端逐像素不变 | 过程版（已被 v4r5-fix 取代；分支 v4 现指 422d0307） | `versions/v4r4-mobile-2026-12-03/site/` | `versions/v4r4-mobile-2026-12-03/MD5SUMS`（49 个文件） | 预览 v4 **19e5d07a** |
| v4r3-ui | 2026-12-03 08:33 | v4r2 + 界面整体重设计（规范 docs/v4/UI-REDESIGN.md：中性外框+单一橙色强调、8px 栅格、内联 SVG 图标、画面浮层统一、人体图选关节、两行式滑块、深色主题、P/\ 收起面板、空状态/弹窗/吐司重做）；改 index.html/style.css/app.js/lib.js，新增 ui.js；3D 行为与数据格式不变 | 过程版（已被 v4r4-mobile 取代；分支 v4 现指 19e5d07a） | `versions/v4r3-ui-2026-12-03/site/` | `versions/v4r3-ui-2026-12-03/MD5SUMS`（48 个文件，含 _headers） | 预览 v4 **4b4c91cc** |
| v4r2 | 2026-12-03 07:1x | v4-tool + 固定哪一侧「转上身/转下身」（躯干链、骨盆、颈头、四肢均可反向；Tab / 按住 Alt；会动一侧黄色高亮）；只改 app.js/index.html/style.css | 过程版（已被 v4r3-ui 取代；分支 v4 现指 4b4c91cc） | `versions/v4r2-2026-12-03/site/` | `versions/v4r2-2026-12-03/MD5SUMS`（47 个文件） | 预览 v4 **92e5c6b2** |
| v4-tool | 2026-12-03 00:1x | v3r8-bboy + 完善工具：姿势库（IndexedDB，名称/标签/备注/缩略图/历史版本/回收站/草稿自动恢复/库文件导出导入/自动备份文件）、标注（标签/箭头/关节备注）、参考照片、拖手脚 IK、固定支撑点、贴地、重心与支撑面、角度读数、相机预设/正交、吸附、悬停高亮、肢体复制粘贴、底版对照、导出（透明 PNG/多视图拼图/2D 关键点/V5 JSON/发给 Hark PSA1）；新增 lib.js/store.js/seed-assets.json；decode.mjs 兼容扩展 | 过程版（已被 v4r2 取代；分支 v4 现指 92e5c6b2） | `versions/v4-tool-2026-12-02/site/` | `versions/v4-tool-2026-12-02/MD5SUMS`（47 个文件，含 _headers） | 预览 v4 **58292ba4**（b075ebf0 → cca17322 → 9d3140d7 → 58292ba4） |
| **v3r8-bboy** | 2026-12-02 22:4x | v3r7-final + Breaking 定格 6 个静态底版（air chair A/三角撑/air chair B/双手倒立/单手倒立/站姿，V5 第 0 帧 1:1 拷贝）+ 换底版栏 + decode.mjs 读 PSK1 | **预览**（分支 bboy，未上生产） | `versions/v3r8-bboy-2026-12-02/site/` | `versions/v3r8-bboy-2026-12-02/MD5SUMS` | 预览 bboy 5539574c（首发 09150f2e） |
| **v5** | 2026-11-18 11:xx | **V5 建模** = v3r7 画法（toon 两阶平涂+粗色线描边、fx 特效、刺猬头、托马斯 flare-arm8legs）+ v3r8b 腕部修复（coach-v3r3-wristfix.glb 每侧 6 扭转骨+2 腕辅助骨、wristfix-r2.js 运行时驱动、toon-r6.js）；新增托马斯腕辅助骨逐帧烘焙 JSON。对应 3D-Pose-Hub codex/v5-toon-render @659cc7a（PR #44，2026-11-18 14:2x 合入 main 94ff057，tag body-v5-accepted-20261118）；线上 pack r2-v18 三渠道（dev/beta/stable）已切，开哥 Hip 真机验收通过；托马斯成片在渲染机 runs/2026-11-17_v5r2_40105eb；Flare 交付包 handoff/flare-v5-2026-11-18/ | **已验收上线**（Hub 渲染与 Flare 用；Pose Studio 线上仍 v3r7，未部署）；回滚点 v3r7-final | `versions/v5-2026-11-18/`（demo.html 可直接跑，非站点） | `versions/v5-2026-11-18/MD5SUMS`（16 个文件） | — |
| **v3r7-final** | 2026-11-16 00:15 | v3r6b + 日漫特效 fx.js（荧光火焰拖尾/星点/撑地圈/硬边投影）+ toon-r5.js r4 画法（粗色线描边、两阶平涂、无 rim）。= v3r7-fx-r4 逐字节相同 | **线上**（2026-11-16 起） | `versions/v3r7-final-2026-11-16/site/` | `versions/v3r7-final-2026-11-16/MD5SUMS`（38 个文件，含 vendor） | 生产 dda405b3；预览 v3r7 6bb33044 |
| v3r7-fx-r4 | 2026-11-15 23:58 | r3 + toon-r5 去 rim/第三阶深影，两阶平涂 + 平滑明暗法线 | 过程版 → 定稿为 v3r7-final | `v3r7-fx-r4/site/` | 与 v3r7-final MD5SUMS 相同 | — |
| v3r7-fx-r3 | 2026-11-15 23:5x | r2 + 刀光改淡荧光火焰（预乘+加色），星点/接触圈柔光化 | 过程版，已被 v3r7 取代 | `v3r7-fx-r3/site/` | 无（fx.js d0ccc9f1） | — |
| v3r7-fx-r2 | 2026-11-15 23:18 | 拖尾按旧 3D-Body fx.js 逻辑移植 + 三阶硬边；toon 粗色线描边 + 三阶明暗 + 逆光边 | 过程版，已被 v3r7 取代 | `v3r7-fx-r2/site/` | 无（fx.js 6aa77316） | — |
| v3r7-fx（r1） | 2026-11-15 22:2x | 第一版 fx.js：刀光+速度线、四角星、冲击波、两阶投影（含 fxlines 等参数，后续已删） | 过程版，已被 v3r7 取代 | `v3r7-fx/site/` | 无（fx.js 3b90ab9c） | — |
| v3r6b | 2026-11-15 20:18 | v3r6-default + 「复制链接」保留 URL 参数 | **回滚点**（v3r7 上线前的生产） | `versions/v3r6b-2026-11-15/` | `versions/v3r6b-MD5SUMS` | 生产 dfc56ba8 |
| v3r6-default | 2026-11-15 20:03 | v3r5-final + 默认入口切新形象（v3r3+toon+flare-arm8legs+spiky） | 存档（被 v3r6b 取代） | `versions/v3r6-default-2026-11-15/` | `versions/v3r6-default-MD5SUMS` | 生产 126f246f；预览 v3r6 73f1dd1e |
| v3r5-final | 2026-11-15 19:46 | v3r3 模型、双腿伸直、toon-r3/r4/r5、hair-v3r5 并入线上；默认入口仍 r17 | 存档 | `versions/v3r5-final-2026-11-15/` | `versions/v3r5-final-MD5SUMS` | 生产 65caa40e |
| v3r5-hair | 2026-11-15 19:35 | 发型 360° 精修（hair-v3r5.glb、toon-r5.js） | 过程版，已并入 v3r5-final | `v3r5-hair/site/` | 无 | 预览 v3r5-hair eb8d3f41 |
| v3r4-style | 2026-11-15 18:03 | 发型/配色初版（hair-v3r4.glb、toon-r4.js） | 废弃（侧后露馅，被 v3r5-hair 取代） | `v3r4-style/site/` | 无 | 预览 v3r4-style b2b90ad9 |
| v3r4 | 2026-11-15 14:40 | v3r3 + 无名指/小指伸直 + flare-arm8legs 双腿伸直 | 存档（开哥「先保存版本」） | `versions/v3r4-2026-11-15/site/` | `versions/v3r4-2026-11-15/MD5SUMS` | 预览 v3r4 8a71120e |
| prod-r17-before-v3r5 | 2026-11-15 01:58 | r17 定版：r17-real2 模型 + flare-arm8 手臂优化 | 存档（回滚到 r17 用） | `versions/prod-r17-before-v3r5/` | 无 MD5SUMS；app.js a98818de… | 生产 09d06f8f |
| pose-studio/site（工作副本） | 2026-11-15 11:4x 后未再更新 | r17 + v3 预览分支早期改动（app.js b5dd1a05，与任何生产版都不同） | 废弃，仅工具链历史引用；不要部署 | `pose-studio/site/` | — | （v3 预览分支早期部署的来源，部署 id 不逐一对应） |

路径均相对 `<原开发沙箱>/`。

## 回滚
回滚属于生产部署，须先经开哥同意。步骤：先 `md5sum -c` 核对目标目录，再
`python3 tools/pages_upload.py <站点目录> pose-studio main --i-mean-production`，部署后回读线上 app.js md5。

| 回到 | 站点目录 | app.js md5 |
|---|---|---|
| v3r6b（无特效、v3r6b 描边） | `versions/v3r6b-2026-11-15` | e866afabcef07faaa6c9e6a6419c4b3f |
| v3r5-final（默认 r17） | `versions/v3r5-final-2026-11-15` | 9756ee0304a0c4721b42ac9f823ce5d3 |
| r17 | `versions/prod-r17-before-v3r5` | a98818defb5cc80dc53ff515372ba602 |

不回滚也能临时看旧画法：`?fx=0&ol=0` 与 v3r6b 默认画面逐像素相同；`?model=r17` 与 r17 相同。
（原此处的 a5f2 补记行已并入上方总表 model-joint-r3-a5f2 一行。）

## joint 预览部署 md5 表（deploy/md5/）

每次上 joint 预览后的逐文件 md5 清单存在 `deploy/md5/<部署号>-<版本>.MD5SUMS`（`md5sum -c` 可直接核对站点目录）。关键文件 md5 前 8 位：

| 部署 | 版本 | 清单行数 | coach-v6j.glb | jointfix.js | ssoutline.js | app.js | 清单 |
|---|---|---|---|---|---|---|---|
| **c887cb34** | r3m（现行） | 67 | 9d2e74db | 3c536ed8 | 342219c7 | 839bdda7 | `c887cb34-r3m.MD5SUMS` |
| 84d2f2eb | rom | 66 | b4f8812f | 71466642 | 342219c7 | 839bdda7 | 未入库（原沙箱 `rom-r2/snap/site-final.MD5SUMS`） |
| d735c8d7 | nt1 | 63 | b7226d33 | dbd4ff32 | 342219c7 | b41acd84 | 未入库（原沙箱 `neck-yaw/deploy-MD5SUMS`） |
| d9275ad2 | ols4c | 62 | 2fb5df84 | d118a071 | 342219c7 | b41acd84 | `d9275ad2-ol-s4c.MD5SUMS` |
| 6bd86583 | a5f2 | 63 | 1ec689a1 | e74106d4 | 678fd46c | b41acd84 | `6bd86583-a5f2.MD5SUMS` |
| 4015cf3c | seamshoe | 62 | 098b646d | 90b1f83e | 678fd46c | b41acd84 | `4015cf3c-seamshoe.MD5SUMS` |
| c99cbe3e | s3w2 | 63 | 38a9564d | 221716d3 | 678fd46c | b41acd84 | `c99cbe3e-s3w2.MD5SUMS` |
| ec51e7bf | s2 | 61 | 5372cac0 | 4933a877 | 678fd46c | b41acd84 | `ec51e7bf-s2.MD5SUMS` |
| bc7e629a | sk2h | 59 | 9759bb7e | a962d6ff | 678fd46c | b41acd84 | `bc7e629a-sk2h.MD5SUMS` |
| 12e94f0c | k1b | 58 | 94547d22 | 041cd529 | 678fd46c | b41acd84 | `12e94f0c-k1b.MD5SUMS` |
| 93c9ce8a | wb3 | — | — | — | — | — | 只有 wb3-final 目录清单（在 Drive 存档包内），无部署清单 |
| a65151f3 | r3c15 | 55 | 75368b79 | 4492d215 | 678fd46c | 24dfa2fb | `a65151f3-r3c15.MD5SUMS` |
| da9b8faa | r3h19 | 54 | 5f3aa2c1 | f717b033 | 678fd46c | 24dfa2fb | `da9b8faa-r3h19.MD5SUMS` |
| 3b54fcd5 | r1 | 54 | （见清单） | | | | `3b54fcd5-r1.MD5SUMS`（`./` 前缀格式） |

清单行数以清单本身为准：c887cb34 含 1 行 `_headers`（线上回读 66 个站点文件）；6bd86583、4015cf3c、bc7e629a、12e94f0c、3b54fcd5 含 1 行 `_headers`；c99cbe3e、ec51e7bf 的清单格式不同（含说明行，见文件）；d9275ad2、a65151f3、da9b8faa 只列站点文件。部署与回读步骤见 `docs/DEPLOY.md`；关节优化各版本目录说明见 `docs/joint-r3/INDEX.md`。
