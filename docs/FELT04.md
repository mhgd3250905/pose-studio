# Next 04 · R89 毛毡人偶接手说明

2026-12-24，用户确认当前素体作为后续优化的起点。后续人体研发优先做 Next 04。沿用 `main`，从 R88 `b749c70` 进入 R89。用 `git log -1 --format=%H --grep="(round 89)"` 定位本次保存。轮次与发布范围见[版本索引](VERSIONS.md)。

## 接手先看这里

在仓库根目录运行 `node tools/studio-server.mjs site 8994`。如果已有本地服务，沿用实际端口。打开下方站姿链接，确认地址里有 **`joints=split`**。按 X 切换骨骼，点关节点，拖旋转环或三轴滑块。点「分色检查」查看每个部件的边界，再切回毛毡看接缝。刷新会丢掉本页的试摆角度。

**保留用户认可的形体。** 先看修长匀称的站姿、肩颈线、自然手型和足部轮廓。保持素体无衣裤、鞋、帽和头发。以手臂精度样件为造型参照，保留柔软可见的毛纤维。只在大幅弯折处让部件相互嵌入，避免抬手牵起腋下、抬腿拉扯躯干。头颈、脊柱、掌指和脚部保持连续，逐节硬拆曾造成颈根台阶、手指变粗和脚掌断层。

| 复查动作 | 从哪里看 | 需要保留的效果 |
|---|---|---|
| 站姿、转头侧倾、低头 | 正面和斜侧面 | 颈根顺着肩线过渡，头部转动不拉高肩尖 |
| 屈肘、转腕、手指、踝与前掌 | 关节特写，切换左右侧 | 手指可逐节调角度，掌根及脚踝保持连续 |
| 高抬腿、侧抬腿、横叉、后伸腿 | 正侧面和分色检查 | 腿根嵌在髋内，大腿前侧跟腿转，下沿不出现台阶 |
| 深蹲 | 侧面特写，再转向斜后方 | 骨盆底部不在大腿下多出一截，左右髋随各自屈曲调整 |

## 修改位置与验证

以下文件均在 `site/felt04/`。从 `standing.js` 的 `segmented` 分支进入，`study.js` 把表面和绒毛装到同一模型。几何以毫米生成，整体缩放到米。

- **形体**　`segments.js` 组装九块，`mannequin-field.js` 定义分件边界，`mannequin.js` 采样。手脚细节查看 `hand-form.js` 和 `foot-field.js`。
- **关节**　`articulation.js` 定义骨架和权重，`rig-editor.js` 管编辑、撤销与姿势。`hips.js` 管髋部预设、臀部随动和落地计算，`binding.js` 的 `tuck04` 与 `thigh04` 在屈髋时分别收起骨盆下缘、补足腿根。修改时同步检查本体、投影和绒毛根部。
- **毛毡**　`fabric.js` 和 `plush.js` 负责表面与绒毛，`joint-light.js` 协调肘膝接缝受光。用分色视图先排查几何，再检查材质。
- **复测**　先运行下节两项测试。浏览器测试可用 `CHROMIUM_PATH` 指定 Chrome。重点比对 `out/felt04-rig/segmented-squat.png`、`segmented-neck.png`、`segmented-leftHand.png`、`segmented-leftFoot.png`。这些图由本地测试生成。
- **后续建议**　先连续拖动关节，复查单侧屈髋叠加外展、扭转与深蹲的中间角度。尚无自动碰撞、关节限位或脚底锁定。舞蹈三动作目前在早期穿衣试验中，当前素体仍需单独验收。工作台集成、保存和导出需另行安排。

## V4 工作台与 CLI 独立角色接入（R91 轻量化与融接材质升级）

Next 04 独立融接素体已通过 [felt04-character.js](../site/felt04-character.js)、[felt04-hands.js](../site/felt04-hands.js) 与 [felt04-materials.js](../site/felt04-materials.js) 接入 Pose Studio V4 工作台（与 Next 03、VRM 并列，完全隔离 Next 03 的穿搭、表情、发型、体型与 18 种画风）：

- **39 块轻量闭合网格与 30 重叠指节**：9 块躯干四肢轻量化至 ~216k 面（保留 Euler=2 闭合与清晰耳廓/脚趾/掌形）+ 30 块解析光滑椭圆重叠指节（~14k 面，全角色总计 **~230k 面**，较 R89 减面 7.3×、较 R90 减面 2.75×）；全部 30 个指节与肘膝共用扩展 `light04` 法线融接场，张开修长平整无指尖翘起，握拳四指并齐贴掌、拇指自然横向包覆。
- **4 种零接缝融接材质（0 ms 实时切换）**：
  - `wool-felt`（**手工毛毡**，默认）：三平面羊毛纹 + 39 部件均匀洗牌微绒 LOD。
  - `flocked-suede`（**麂皮植绒**）：0 毛丝绘制开销、细腻短绒丝绒掠射光，60fps 丝滑。
  - `sculpt-clay`（**素烧陶泥**）：0 毛丝绘制开销、哑光矿砂微粒与包裹漫反射，重叠区如泥坯手捏融接。
  - `soft-wax`（**柔雾软蜡**）：0 毛丝绘制开销、磨砂半透蜡质与明暗交界次表面暖色散射。
- **工作台切换**：在 `/?studio=next` 左栏「造型 → 人物角色」点击「**Next 04 毛毡**」，在卡片内一键切换 4 种融接材质，或直接打开 [工作台直达链接](http://127.0.0.1:8994/?studio=next&char=felt04)（可附加 `&feltMat=flocked-suede|sculpt-clay|soft-wax`）。切入后可直接使用 Studio 动作库、作品库、分享码、动捕面板（含原视频动态运镜与一键直出成片）、8 个 3D 实景（推荐 `felt-stage` 毛毡小舞台）、IK/ROM、2 前脚掌与 30 重叠指节。
- **CLI 与 Skill 调用**：`apply`、`patch`、`animate` 与 `mocap run` 均支持 `--char felt04` 与 `--felt-mat <ID>`（或 JSON `look.character: "felt04"`, `look.feltMaterial`）：
  ```powershell
  node tools/pose-cli.mjs apply --recipe stage-airchair --char felt04 --felt-mat flocked-suede --theme felt-stage --ground --no-daemon --out out/felt04-studio/airchair.png --inspect out/felt04-studio/check.png
  node tools/pose-cli.mjs animate skills/pose-studio/references/webster-flip.json --char felt04 --felt-mat sculpt-clay --theme felt-stage --strip out/felt04-studio/flip.png --no-daemon
  node tools/pose-cli.mjs mocap run "<动捕目录>" --out-dir out/mocap/felt04 --char felt04 --felt-mat soft-wax --scene felt-stage --qa-only
  ```

以下「全身关节试验」是 R89 独立调试入口，保持原样不变。其后的肩髋样件、连续素体与早期穿衣页仅供对照。旧分段髋实验 `docs/NEXT-04.md`、Next 03 的 `wool-felt` 画风和 `felt-stage` 场景与此分开维护。

## 全身关节试验

[从正常站姿开始](http://127.0.0.1:8994/felt04/standing.html?joints=split) · [深蹲侧面特写](http://127.0.0.1:8994/felt04/standing.html?joints=split&pose=squat) · [直接查看后伸腿](http://127.0.0.1:8994/felt04/standing.html?joints=split&pose=extend)

右栏「关节试弯」提供后伸腿、转头侧倾、低头、屈肘、转腕、手指、屈膝、踝与前掌、脊柱前弯和扭转。按 X 切换骨骼，点「分色检查」观察部件交界。后伸腿采用左髋 X 65°、Y −10°、Z 0°，用于复查大腿根前侧的覆盖。姿势只保留在本页面。

- 9 个闭合部件共用 51 个骨点，只在肩、肘、髋、膝分件。头颈和躯干连成一体，颈根向胸和锁骨平滑过渡。前臂、手掌和手指共用连续表面，小腿到脚趾也保持连续。每手仍可独立调整 15 个指节，每脚保留脚踝与前掌控制。
- 大腿根嵌入骨盆，前侧随股骨旋转。深蹲时左右两侧根据各自的屈髋角度收起骨盆下缘，同时补足大腿根下沿。站姿不触发这项修形。侧抬腿下沿补偿和臀部随动仍然保留。部件允许重叠，接触区调整受光和绒毛方向，没有自动碰撞或关节限位。
- 运行 `node tests/felt04-segments.mjs` 检查闭合、权重、前侧覆盖和落地。运行 `node tests/felt04-rig.mjs` 检查交互和预设。旧版入口继续使用各自的几何与骨骼权重。

## 髋部与双肩分件试验

[直接看侧抬腿下沿](http://127.0.0.1:8994/felt04/standing.html?rig=1&hip=split&pose=side)。大腿向外抬时，按骨盆向下的方向补足腿根下缘，向膝盖逐渐收细。此修形独立于臀部随动开关，腿根仍只绑定同侧大腿。普通站姿、纯前抬与深蹲预设不启用这项补偿。骨骼交互测试会读取实际画面，检查下沿高差。

[打开髋部试验](http://127.0.0.1:8994/felt04/standing.html?rig=1&hip=split)。从右栏选站姿、高抬腿、侧抬腿、横叉或深蹲。点「后侧特写」，在同一姿势下切换「臀部随动」与「臀部固定」。点「分色检查」看骨盆和两腿的重叠，按 X 显示骨骼。

骨盆与双腿各自闭合，髋部只在受光与绒毛方向上做平滑过渡。开启随动后，骨盆后下方的局部表面会按同侧大腿摆动方向少量移动，单纯绕大腿纵轴拧转不带动臀部。随动幅度是造型参数。腿根与骨盆仍可相互穿插，没有软组织碰撞模拟。

试验页按下半身刚性区域的表面采样估计地面高度，旋转环松开时更新。该功能没有锁定脚在地面上的水平位置。原肩部试验与普通入口不受影响。

运行 `node tests/felt04-hip.mjs` 检查曲面、权重、随动方向、髋心重叠和五种姿势的落地高度。运行 `node tests/felt04-rig.mjs` 检查骨骼编辑、撤销和分件视图。

## 肩部分件试验

[打开左臂平举特写](http://127.0.0.1:8994/felt04/standing.html?rig=1&shoulder=split)。在右栏选下垂、斜下、平举、斜上或举过头顶，切换时保留观察角度。每个预设都从站姿开始，锁骨不动。可直接拖动 Z 侧摆，按 X 显示骨骼，点「分色检查」查看躯干和上臂各自的轮廓。

躯干和两条手臂各自封闭。锁骨带动肩端，上臂转动不牵动胸侧。交界处用同一组局部法线过渡受光和绒毛朝向，保留两块独立的表面。旋转时保留绒毛。这里只试验双肩，无碰撞模拟。运行 `node tests/felt04-shoulder.mjs` 检查曲面闭合、肩部重叠和骨骼权重。

## 纯毛毡人体 · 关节试弯

[直接编辑骨骼](http://127.0.0.1:8994/felt04/standing.html?rig=1) · [正常站姿](http://127.0.0.1:8994/felt04/standing.html) · [手臂精度样件](http://127.0.0.1:8994/felt04/atelier.html)

在项目根目录运行 `node tools/studio-server.mjs site 8994`。点圆点或从关节列表选择，再拖旋转环或调三轴角度。用「关节特写」查看弯折，按 X 隐藏或显示骨骼。选手腕并放大后可逐个点选指节。试弯姿势会替换当前全身角度，可用「撤销」返回。顶部「复位」只恢复镜头，「恢复站姿」清除全部关节旋转。

本页独立于工作台，采用局部旋转和层级骨骼。拖动时暂时隐藏最外层细绒，松开时恢复。姿势只保留在当前页面，刷新会清空。尚无关节限位、自动碰撞或脚底锁定，极限角度可能出现挤压和穿插。

运行 `node tests/felt04-rig.mjs` 检查交互和六组姿势，`node tests/felt04-mannequin.mjs` 检查曲面和权重，`node tests/felt04-figure.mjs` 检查站姿各视角。测试图位于 `out/felt04-rig/` 和 `out/felt04-form/`。

## 早期穿衣人偶 · 工作台试验

[本机桌面试摆](http://127.0.0.1:8994/?studio=next&trial=1&felt04=1&anim=base-tpose&mobile=0) · [三个动作的关节数据](../site/felt04/poses.js) · [独立的分段髋关节旧实验](NEXT-04.md)

在项目根目录运行 `node tools/studio-server.mjs site 8994`。已有工作台服务时，可在其本机地址后使用 `/?studio=next&trial=1&felt04=1&anim=base-tpose&mobile=0`。试验需要 localhost 或 127.0.0.1。普通入口仍加载 Next 03。

画面下方可选侧撑踢腿、分腿倒立和低位定格。点「显示骨骼」后，可点选身体表面、拖动旋转环、调左侧滑块或使用工作台 IK。按 X 可切换干净预览。G 按当前人偶轮廓重新贴地。

- 试摆草稿保存在本页签的独立会话存储里。要长期保留姿势，可使用工作台的另存为或复制完整分享链接。作品库仍共用，姿势码本身不包含毛毡模型，在普通工作台恢复会显示普通角色。
- 毛毡外形由 `site/felt04/` 实时生成。衣裤构成身体体积，躯干按脊柱分段插值，四肢用圆头体块衔接。头、针织帽和鞋独立跟随骨骼。沿用原骨架与手指蒙皮。试验使用固定造型，鞋底整体跟随脚踝，前掌不单独弯曲。极限动作仍可能看到分段交界或互穿。
- 用 `node tests/felt04.mjs` 复测桌面试摆、三个动作、关节编辑、撤销、分享链接恢复与默认入口隔离。预览输出到 `out/felt04/`。三联图使用同一套人偶和真实三维布景，按动作高度调整镜头距离和布景比例。
