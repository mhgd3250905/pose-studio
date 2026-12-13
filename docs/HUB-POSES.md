# Pose Hub 姿势来源与复核

2026-12-13，本机 Windows x64、Chrome 无头、Next 03。以下记录固定输入与本机检查。云端收录和便携包版本以各自目录为准。

## C01 · 历史定格

以 Hub 历史分支 `codex/vid-library-r7-bboy-freeze@b4cfcef8` 的 `drill-anim/specs/vid-d-bboy-*.js`、Studio `site/anim/bboy-*-v3r3.json` 第 0 帧和原 601 项目录对账。四份新增姿势按源关节四元数转 XYZ 角，保留底版、骨盆偏移、手型、限位和肩胛。参考件保留原帧、手指、接触和源文件指纹。手指按 Studio 底版的张手状态读取，不能推断旧人体已有逐指动画。

| 素材 | ID 与版本 | 来源及差异 |
|---|---|---|
| 三角撑 | sanjiaocheng@v349e58b92c6ecf0a | 原脚本导入 vid-d-baby-freeze-v7.js，按同源别名检索。原底版在 Next 03 最低点为 -6.42 cm，刺猬头、圆寸和无发均相同 |
| 三角撑接地版 | sanjiaocheng@v31c7a5378d62a007 | 上一行派生，颈部 XYZ 增量为 -7°、0°、-12.25°，头关节移动 31.64 mm，双手位置不变。最低点从父配方的 -6.41 cm 到 0 cm，头、双手、双前臂接触，重心在支撑面内。保留父版本 reference |
| Air Chair A 宽分腿 | air-chair-a@v9c64b534130f4192 | 沿用 601 项内选定作品，底版 bboy-airchair-a。没有重复登记或读取个人素材库 |
| Air Chair B 四字腿 | air-chair-b@v5cadf0bbe873d2b0 | bboy-airchair-b，右手支撑 |
| 双手倒立 | handstand@v135ccc48a7531a0c | bboy-handstand，沿用原底版已有的肩胛补偿，骨盆下移 30 mm，不能据此宣称与 Hub V5 躯干完全一致 |
| 单手倒立 | one-handstand@v5a74fc3abd4b8b9a | bboy-onehand，右手支撑 |
| Tripod | 仅候选 | vid-d-bboy-tripod.js 为头手倒立收腿，历史别名脚本已明确弃用，不并入三角撑 |

## C02 · 从运动取静态参考

Hub 主线 `95834141` 的 `runtime/public/coach/flare-sequence.json` 是 v12 演示。父资产 `flare@v41924d132c14f168`，参考文件 SHA-256 以 `e2a33e6b9cde` 开头。首尾 pose 逐值相同，共 8 个不同姿态。新条目沿用源步骤 ID（flare-saved-09-rear 至 flare-saved-16-right-transfer），记录父版本、文件指纹、步骤号和镜像状态。保留骨盆、躯干、手脚朝向、腕踝目标、肘膝方向、地面和手锁。原始数据未提供的逐指细节和限位不补猜。

用 `hub search 托马斯 --type pose` 找到 8 项。步骤 1–8 的人物支撑为双、右、右、右、双、左、左、左。方向以 handLocked 为准。原 IK 参考只能阅读和改写，尚无 Next 03 逐步可执行配方。

## C03 · 动作版本与接触

复核 Hub 本地评审工作树 `codex/posehub-flare-review-r1` 中三份 saved-version.json，五条运动与配套辅助文件共 15 个 SHA-256 全部相符。下表本地版未混入历史目录，不能用相同帧数证明同版。

| 主线参考 | 评审工作树 | 120 Hz 帧数及指纹前缀 |
|---|---|---|
| Flare v12，9 步演示 | Flare R2 正面循环，f3b476bd，已确认 | 162 帧，77d19e4a40d4 |
| Air Flare r9g，661 帧，原轨 2d2a4011ce37 | Air Flare R3，55939b54，已确认 | 完整 661 帧 2ec5e836dea9，双圈 248 帧 e2ba3a7ca53d |
| 2000s r29，914 帧，文件 ea8ab19f37b0 | 2000s R35，59337116，暂定并暂停优化 | 完整 914 帧 ef42ecf8dad0，单圈 72 帧 bf0c35edfc31 |

2000s 主线文件 name 仍写 r22，source 记录连续改动至 r29。对照时以文件和修订记录辨认。Flare 九个步骤的已锁腕目标在 XZ 平面差小于 0.001 mm，期间插值和网格滑移未验证。Air Flare r9g 三圈的双手均未锁定区间为 224–261、348–385、472–509（从 0 计），各 38 帧，之后右手锁定。阶段标签比解锁早一帧。锁定标志不能代替几何接触检测。

Next 03 调用实际动画采样器，两个 8 秒配方各取 30 fps 的 240 帧，按左右脚踝和前脚掌相对第 0 帧的 XZ 水平距离统计。测试脚本同时报告最低点、支撑与 ROM。脚滑为实测值，程序成功运行不代表消除了滑移。

- 深蹲 `h-squat@vdb8b0a8dbeb94a8f` 逐帧双脚接触、重心在内、ROM 无超限，最低点绝对偏差最大 0.2 mm。但第 84 帧脚踝漂移 36.93 mm，前脚掌 36.99 mm，原版脚滑未通过。旧版和原始参考继续保留。
- 修正派生版 `h-squat@v2d6dbcc170e2d5cc` 已在预览频道回读。14 → 74 个关键帧，240 帧中脚踝最大漂移 0.437 mm，前脚掌 0.469 mm。丢失接触、重心越界与关节超限均为 0 帧。对原版的骨盆最大位移 4.279 mm，上身最大角差 0.249°。用 `node tests/hub-squat.mjs` 复查。新旧 reference 的 SHA-256 均以 `1da7f0d46865` 开头。
- 弯举 `h-db-hammer-curl@v00dc9a7506321cb7` 双脚水平漂移 0，逐帧双脚接触、重心在内、ROM 无超限。两根 32 × 165 mm 握把中心在手腕局部坐标内的最大漂移小于 0.001 mm，双手持续使用 grip。未验证指腹与圆柱表面穿插。
- 跪姿俯卧撑 `h-kneeling-pushup@v427ea66195aafd52` 从 drill-anim/specs/h-kneeling-pushup-rr1.js 只读解析 JSON。qa.pins 指定双手、双脚始终固定，jointPins 指定双膝。仅确认来源和约束，未执行脚本或复现 Next 03 网格接触。

## C04 · 检索、编辑、重开

四份新静态配方使用独立 CLI 会话逐项检索、拉取、修改颈部、另存并重开。与同一 Studio 底版比较，原配方导入、保留造型与机位的 patch，以及编辑后重开的最大关节偏差均小于 0.142 mm。三角撑派生版另改左脚，重开最大偏差小于 0.142 mm，原版与派生版间有意调整的头部位置单列。以上均以工作台返回的四位小数米制坐标计算。未覆盖不同骨架的逐点保真、全历史分支或用户视觉验收。

预览 02 便携包解压离线库，分别对 `sanjiaocheng`、`air-chair-a`、`air-chair-b`、`handstand`、`one-handstand` 执行 `apply --inspect`。四视图保存在 `out/hub-cloud/four-view/`。五个姿势重心均在支撑面内。Air Chair A 的旧配方左肘 1 项超限，保留其关闭限位的原始设定，避免静默改姿。另四项未报超限。旧 Air Chair 静态分享码和托马斯工程码已在预览工作台打开。

要保留当前服装和机位，用同一会话的 `patch 姿势.json`。新建场景才用 `apply`。带造型或带镜头的完整场景与本次纯姿势分开保存。

从 Studio 根目录运行下列命令。生成请指定全新输出目录，测试用对应生成目录。最后一个参数应指向本地评审工作树。

```powershell
node tools/hub-pilot/static.mjs out/hub-cloud/full out/hub-cloud/static ../3D-Pose-Hub
node tools/hub-pilot/static-grounded.mjs out/hub-cloud/static out/hub-cloud/static-grounded
node tests/hub-static.mjs out/hub-cloud/full out/hub-cloud/static
node tests/hub-static-grounded.mjs out/hub-cloud/static out/hub-cloud/static-grounded
node tests/hub-static-contact.mjs out/hub-cloud/full F:/codex-worktrees/posehub-flare-review-r1/3D-Pose-Hub
```
