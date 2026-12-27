# Next 04 · 独立融接素体与毛毡人偶说明

Next 04 已作为**独立内置人体角色**完整接入 Pose Studio V4 工作台、动捕管线、CLI 与外部 Skill（日常默认人体仍为 Next 03，两者与 VRM 1.0 并列共存）。轮次演进与提交定位见[版本总索引](VERSIONS.md)与[迭代台账](CHANGELOG.md)。

## 运动版型与姿态检查

**R94** 保留 04 的头型、脸长与下颌线，调整面颊、下巴及后脑到颈部的过渡。借用 03 发束时只适配发根与轮廓。检查低头、仰头和侧面时先切光头，再换回目标发型。

在工作台中选 **Next 04 → 服装与发型**。下列三个预设会一起设置服装、颜色、鞋、发型和材质，并保留当前动作、表情与镜头。上衣、裤子、发型和配色也能单独改。

| 搭配 | 上装 | 裤型 | 发型 | 材质 |
| --- | --- | --- | --- | --- |
| 黑茶燕麦 | 半高领无袖针织衫 `mock-neck` | 高腰中缝直筒裤 `tailored` | 短卷 `curls` | 麂皮植绒 |
| 象牙墨蓝 | 收腰立领短夹克 `cropped-jacket` | 九分烟管裤 `cigarette` | 偏分 `quiff` | 素烧陶泥 |
| 酒红乌梅 | 斜襟长袖 `wrap-top` | 微喇裤 `bootcut` | 高丸子头 `topknot` | 柔雾软蜡 |

**膝上压缩短裤**（`compression`）可从下装栏单独选择。默认深青黑 `#112f34`，主色可调。加高的宽腰头和胯部保留纯色，裤口刚好在膝盖上方，后侧略高。两道弧线、04 编号和三道斜纹都限于大腿，不跨髋、膝关节。示例命令为 `node tools/pose-cli.mjs apply --recipe stage-handstand --char felt04 --felt-bottom compression --ground --no-daemon --out out/compression.png`。

另有双丸子头 `twin-buns` 和刺猬头 `spiky`。刺猬头沿用 Next 03 的 126 束尖发，在 04 头皮上重新贴合发根和两侧短发。选择「刺猬头」或使用 `--char felt04 --felt-hair spiky --felt-hair-color brown`，不会切换头型。四种人体材质下的头发都使用毛毡。圆寸 `buzz` 仅保留头皮上的短绒，与散开脏辫共用鬓角和耳上发际线。散开脏辫 `dreads` 沿用 03 的双股编织，发根适配 04。

下例在仓库根目录运行，查看毛毡材质下的支撑动作。

```powershell
node tools/pose-cli.mjs apply --recipe stage-airchair --char felt04 --felt-top wrap-top --felt-bottom bootcut --felt-hair twin-buns --felt-top-color "#77283d" --felt-bottom-color "#302a34" --felt-mat wool-felt --felt-shoe-style puma-suede --felt-shoe-color black-white --face wink --ground --theme felt-stage --no-daemon --out out/felt04/air.png --inspect out/felt04/air-check.png --spec-out out/felt04/air.json --code-out out/felt04/air.txt
```

[修身版型](../site/felt04-tailor.js)直接调整闭合表面的截面、衣摆和领口。烟管、直筒和微喇裤从大腿到小腿保持连续轮廓。压缩裤只在表面着色，保留原腿型。毛毡绒毛依照原三角面和重心坐标重新附着。切回原款会从原始顶点恢复。[立体发型](../site/felt04-hair.js)随头骨运动。上述版型没有独立布料、发丝动力学或全身防自碰撞解算，交叉抱膝、手触头发等近距离接触仍需多角度检查。

[肩部](../site/felt04-shoulder.js)按上臂相对肩带的方向调节上臂端面与肩窝，关节位置与 IK 目标不变。[接地](../site/felt04-surface.js)按当前双四元数蒙皮和形变取样，包括鞋底与立体发型，不计装饰绒毛。静态支撑用 `ground:true`，腾空阶段保留原始高度。标准 Flare 使用双侧各自的锁腕高度和扫腿净空修正，源动画保持不变。

Agent 可从 `inspect` 和本地逐帧采样结果的 `fingerTips.left.index` 等字段读取十个指尖的世界坐标，单位为米。该点是末节网格尖端，指腹支撑要看接触面。只覆盖一个手指会保留其他手指的 04 角度。旧文件里为补偿四指弯曲放大而手调的角度需要重新查看。

在仓库根目录运行 `npm run test:felt04` 检查肩部、裤线、发型闭合、鞋底、手型读写与插值、Flare 逐帧接地和工作台导出。运行 `npm run test:fingers` 检查手指面板、CLI 与指根撑地。

## 标准 Flare 与透视取材

**工作台定稿**　打开 `/?studio=next&char=felt04&anim=flare-arm8legs`。一圈 162 帧（000–161），120 fps。原始 R2 保存在 `site/anim/flare-arm8legs-v3r3.json`。Next 04 通过 [角色适配](../site/felt04-character.js) 修正锁腕、直臂和髋腿轨迹，[工作台](../site/app.js) 将关键帧编辑与底版修正分开。只加载原始 JSON 会漏掉这些修正。

**动作验收**　000 和 073 是对称展开的两个瞬间，前后仍需连续翻髋。检查 046→047 支撑肘、121 附近低腿带髋、128–145 回扫和 154→006 跨圈衔接。保留两侧各自的扫腿节奏。回归用 `node tests/felt04-studio.mjs`。

**视频取材**　优先使用 Anatomy Studio 资产 `anatomy:flare-motion-r1` 的[取材指南](E:/AII-3D/3D-Anatomy-Studio/library/flare-motion-r1/files/取材指南.md)，含透明骨骼视频、关键帧图和离线展示。按指南保留署名。复现定稿用资产包里的 `重建源.zip`。本仓 [透视工具](../tools/flare-anatomy/) 随当前角色代码变化，构建需要外部图谱和肌群映射（`ANATOMY_ROOT`、`ANATOMY_GROUPS`）。`out/flare*` 仅供本地试片与对照，逐帧缓存可重新渲染。

**热图解读**　`--heat` 按阶段编排，`--inverse` 用轨迹和手部接触估算各肌群的相对负荷。左右同组共用色阶，跨肌群颜色不能直接比较绝对力量。本版有 64 帧残差偏高，29 帧双手共同支撑，单手分担量无法唯一确定。画面标注「相对负荷估算」，避免解读为实测肌电或精确肌力。

## 地板步指根撑地

选 Next 04，在手指面板选「指根撑地」，用「侧看」检查拇指和四指根部接触、掌根抬起。普通「撑地」仍是平掌。换手时逐段检查肩肘、双脚和前后帧，避免把离地手锁在地上。

CLI 用 `node tools/pose-cli.mjs schema --section joints --no-daemon` 检查 `ik.footwork`。在可达的支撑姿势上用 `{"ik":{"footwork":"right"},"ground":false}` 联动肩肘腕，也可传 `left` 或 `both`。只切手型用 `hands`。留意未贴地警告和同侧自定义手指覆盖，详见[手部参数](../skills/pose-studio/references/joint-axes.md)。

[动捕导入](../skills/pose-studio/references/mocap.md)时先选目标角色再求解。回放已定稿的序列时保留原始角色、手指和关键帧，避免二次求解。可用 `npm run test:fingers` 和 `npm run test:mocap-support` 验证。

六步 V14 可直接在主线工作台的「动捕」面板打开 `六步-Next04-V14`。本机展示动作库单独保存，已取材时可在副本目录运行 `pose animate styled-六步-V14.json --no-daemon --strip check-v14.png`。原序列为赤脚、低位后撑、左腿伸展和右腿勾脚，首帧左食指为 −52.57°。每秒 30 帧，共 75 帧，F074 直接回到 F000。保留已调好的接地与指根角度。

## 工作台与 CLI

打开 `/?studio=next&char=felt04`。角色沿用 V4 的作品库、分享码、动作库、动捕运镜、IK、关节限位、实景和透明导出。Next 03 的体型、独立服装、发型库和 18 种画风只用于 03。

- **人体**　`site/felt04-character.js` 组装 9 块躯干四肢与 30 块重叠指节，使用 51 个骨点。`site/felt04-hands.js` 处理指节、平顺膝部和雕刻脚型。每只手可编辑 15 个指节。面数以 `tests/felt04-studio.mjs` 当次输出为准，该测试检查 39 个闭合部件和总面数低于 30 万的预算。
- **材质与服装**　`site/felt04-materials.js` 定义人体材质、服装与配色。手工毛毡 `wool-felt` 为默认材质，身体绒毛随衣裤染色。麂皮植绒 `flocked-suede`、素烧陶泥 `sculpt-clay`、柔雾软蜡 `soft-wax` 不绘制身体长绒。发型单独使用毛毡材质。贴身短袖、长袖、短裤、长裤和功夫连体服仍可用。
- **球鞋与表情**　球鞋有贝壳头、AJ1 低帮、PUMA Suede 和复古跑鞋，材质随人体切换。`--face smile` 等预设开启 03 同款豆豆眼表情，`--felt-face none` 恢复素面。可单独设置眼型、嘴型和眉型。
- **Agent**　`apply`、`patch`、`animate` 和 `mocap run` 指定 `--char felt04`。先用 `node tools/pose-cli.mjs schema --section look --no-daemon` 查询当前可选值，参数和 JSON 示例见[造型目录](../skills/pose-studio/references/catalog.md)，动捕覆盖规则见[动捕指南](../skills/pose-studio/references/mocap.md)。回放老工程时保留角色、原始关键帧和锁定接触。

---

## R89 独立调试页与历史试验入口（仅供几何对照与底层调试）

以下独立调试入口保留 R89 原始 9 块高密几何与独立骨架试验环境，用于底层形体/关节回归核对（刷新会清空当前试摆角度）。旧的 2026-12-12 分段髋 GLB 实验 [NEXT-04.md](NEXT-04.md)、Next 03 的 `wool-felt` 画风与 `felt-stage` 场景均与此分开维护。

### 底层几何与关节源码（`site/felt04/`）

在仓库根目录运行 `node tools/studio-server.mjs site 8994`（或沿用已有本地端口）。从 `standing.js` 的 `segmented` 分支进入，`study.js` 把表面和绒毛装到同一模型。几何以毫米生成，整体缩放到米。

- **形体**　`segments.js` 组装九块，`mannequin-field.js` 定义分件边界，`mannequin.js` 采样。手脚基础参考见 `hand-form.js` 与 `foot-field.js`（V4 工作台版的手指/平顺膝部/雕刻脚型覆盖位于 `site/felt04-hands.js`）。
- **关节**　`articulation.js` 定义骨架和权重，`rig-editor.js` 管独立页的编辑、撤销与姿势。`hips.js` 管髋部预设、臀部随动和落地计算，`binding.js` 的 `tuck04` 与 `thigh04` 在屈髋时分别收起骨盆下缘、补足腿根。
- **毛毡基础**　`fabric.js` 和 `plush.js` 负责独立调试页的表面与绒毛，`joint-light.js` 协调肘膝接缝受光。用分色视图先排查几何，再检查材质。
- **复查重点**　保持修长匀称的站姿、肩颈过渡、自然手型和足部轮廓；在独立调试页按 X 切换骨骼、点「分色检查」观察部件边界，运行 `node tests/felt04-segments.mjs` 与 `node tests/felt04-rig.mjs` 复测底层几何与交互。

### 全身关节试验

[从正常站姿开始](http://127.0.0.1:8994/felt04/standing.html?joints=split) · [深蹲侧面特写](http://127.0.0.1:8994/felt04/standing.html?joints=split&pose=squat) · [直接查看后伸腿](http://127.0.0.1:8994/felt04/standing.html?joints=split&pose=extend)

右栏「关节试弯」提供后伸腿、转头侧倾、低头、屈肘、转腕、手指、屈膝、踝与前掌、脊柱前弯和扭转。按 X 切换骨骼，点「分色检查」观察部件交界。后伸腿采用左髋 X 65°、Y −10°、Z 0°，用于复查大腿根前侧的覆盖。姿势只保留在本页面。

- 9 个闭合部件共用 51 个骨点，只在肩、肘、髋、膝分件。头颈和躯干连成一体，颈根向胸和锁骨平滑过渡。前臂、手掌和手指共用连续表面，小腿到脚趾也保持连续。每手仍可独立调整 15 个指节，每脚保留脚踝与前掌控制。
- 大腿根嵌入骨盆，前侧随股骨旋转。深蹲时左右两侧根据各自的屈髋角度收起骨盆下缘，同时补足大腿根下沿。站姿不触发这项修形。侧抬腿下沿补偿和臀部随动仍然保留。部件允许重叠，接触区调整受光和绒毛方向，没有自动碰撞或关节限位。
- 运行 `node tests/felt04-segments.mjs` 检查闭合、权重、前侧覆盖和落地。运行 `node tests/felt04-rig.mjs` 检查交互和预设。旧版入口继续使用各自的几何与骨骼权重。

### 髋部与双肩分件试验

[直接看侧抬腿下沿](http://127.0.0.1:8994/felt04/standing.html?rig=1&hip=split&pose=side)。大腿向外抬时，按骨盆向下的方向补足腿根下缘，向膝盖逐渐收细。此修形独立于臀部随动开关，腿根仍只绑定同侧大腿。普通站姿、纯前抬与深蹲预设不启用这项补偿。骨骼交互测试会读取实际画面，检查下沿高差。

[打开髋部试验](http://127.0.0.1:8994/felt04/standing.html?rig=1&hip=split)。从右栏选站姿、高抬腿、侧抬腿、横叉或深蹲。点「后侧特写」，在同一姿势下切换「臀部随动」与「臀部固定」。点「分色检查」看骨盆和两腿的重叠，按 X 显示骨骼。

骨盆与双腿各自闭合，髋部只在受光与绒毛方向上做平滑过渡。开启随动后，骨盆后下方的局部表面会按同侧大腿摆动方向少量移动，单纯绕大腿纵轴拧转不带动臀部。随动幅度是造型参数。腿根与骨盆仍可相互穿插，没有软组织碰撞模拟。

试验页按下半身刚性区域的表面采样估计地面高度，旋转环松开时更新。该功能没有锁定脚在地面上的水平位置。原肩部试验与普通入口不受影响。

运行 `node tests/felt04-hip.mjs` 检查曲面、权重、随动方向、髋心重叠和五种姿势的落地高度。运行 `node tests/felt04-rig.mjs` 检查骨骼编辑、撤销和分件视图。

### 肩部分件试验

[打开左臂平举特写](http://127.0.0.1:8994/felt04/standing.html?rig=1&shoulder=split)。在右栏选下垂、斜下、平举、斜上或举过头顶，切换时保留观察角度。每个预设都从站姿开始，锁骨不动。可直接拖动 Z 侧摆，按 X 显示骨骼，点「分色检查」查看躯干和上臂各自的轮廓。

躯干和两条手臂各自封闭。锁骨带动肩端，上臂转动不牵动胸侧。交界处用同一组局部法线过渡受光和绒毛朝向，保留两块独立的表面。旋转时保留绒毛。这里只试验双肩，无碰撞模拟。运行 `node tests/felt04-shoulder.mjs` 检查曲面闭合、肩部重叠和骨骼权重。

### 纯毛毡人体 · 关节试弯

[直接编辑骨骼](http://127.0.0.1:8994/felt04/standing.html?rig=1) · [正常站姿](http://127.0.0.1:8994/felt04/standing.html) · [手臂精度样件](http://127.0.0.1:8994/felt04/atelier.html)

在项目根目录运行 `node tools/studio-server.mjs site 8994`。点圆点或从关节列表选择，再拖旋转环或调三轴角度。用「关节特写」查看弯折，按 X 隐藏或显示骨骼。选手腕并放大后可逐个点选指节。试弯姿势会替换当前全身角度，可用「撤销」返回。顶部「复位」只恢复镜头，「恢复站姿」清除全部关节旋转。

本页独立于工作台，采用局部旋转和层级骨骼。拖动时暂时隐藏最外层细绒，松开时恢复。姿势只保留在当前页面，刷新会清空。尚无关节限位、自动碰撞或脚底锁定，极限角度可能出现挤压和穿插。

运行 `node tests/felt04-rig.mjs` 检查交互和六组姿势，`node tests/felt04-mannequin.mjs` 检查曲面和权重，`node tests/felt04-figure.mjs` 检查站姿各视角。测试图位于 `out/felt04-rig/` 和 `out/felt04-form/`。

### 早期穿衣人偶 · 工作台试验

[本机桌面试摆](http://127.0.0.1:8994/?studio=next&trial=1&felt04=1&anim=base-tpose&mobile=0) · [三个动作的关节数据](../site/felt04/poses.js) · [独立的分段髋关节旧实验](NEXT-04.md)

在项目根目录运行 `node tools/studio-server.mjs site 8994`。已有工作台服务时，可在其本机地址后使用 `/?studio=next&trial=1&felt04=1&anim=base-tpose&mobile=0`。试验需要 localhost 或 127.0.0.1。普通入口仍加载 Next 03。

画面下方可选侧撑踢腿、分腿倒立和低位定格。点「显示骨骼」后，可点选身体表面、拖动旋转环、调左侧滑块或使用工作台 IK。按 X 可切换干净预览。G 按当前人偶轮廓重新贴地。

- 试摆草稿保存在本页签的独立会话存储里。要长期保留姿势，可使用工作台的另存为或复制完整分享链接。作品库仍共用，姿势码本身不包含毛毡模型，在普通工作台恢复会显示普通角色。
- 毛毡外形由 `site/felt04/` 实时生成。衣裤构成身体体积，躯干按脊柱分段插值，四肢用圆头体块衔接。头、针织帽和鞋独立跟随骨骼。沿用原骨架与手指蒙皮。试验使用固定造型，鞋底整体跟随脚踝，前掌不单独弯曲。极限动作仍可能看到分段交界或互穿。
- 用 `node tests/felt04.mjs` 复测桌面试摆、三个动作、关节编辑、撤销、分享链接恢复与默认入口隔离。预览输出到 `out/felt04/`。三联图使用同一套人偶和真实三维布景，按动作高度调整镜头距离和布景比例。
