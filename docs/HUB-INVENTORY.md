# Studio 参考库首轮登记与差异

2026-12-13，范围 A01、A02。以下数字来自本地 V02 与 Hub 固定提交，线上 App 指针另行记录。

- Hub `958341413e1f83f494829b34d4e9599d02ba55e1`，V02 标记 Studio `24b6a8b4819031cac4c21e0def50989d60285d60`。这是旧包自报来源，不能由该提交单独复原当时未提交的导出器。
- V02 原目录 SHA-256 为 `0b9ce6e43930962d6fea3baf2652fe56023d689a11c0ffbb15182722e5df9879`。按 Hub 的 `catalog/ai-tags/library-index.md` 和 `published-r2-v46.json` 核对 644 项。588 个 ID 重合，包括 587 项训练和空中托马斯。另有下表 56 项，均保留为候选。
- 四项样本包含 h-squat、h-db-hammer-curl、wood-chair、air-chair-a，共 6 个文件，1,293,541 字节。目录 SHA-256 为 `858ad4c3874e45e666bbb98f0ea512e9641327c9155f0d91e364ac14505f0429`。
- 全量候选相比 V02 新增 0、移除 0、改文件 0。601 项、603 份文件，共 20,168,128 字节。增强目录 SHA-256 为 `94bc9729199ccfcfd98de096ffc52cd0dc1f1b21c2c0177f221b01d05d21941d`。以上字节数不含目录，候选登记不代表已发布。

## 变体与可用范围

| 来源或 ID | 对账结果 |
| --- | --- |
| 587 项训练 | 按 r2-v46 选 ID。仅供阅读的建模参考带原始脚本文本，含引用链。标签为草稿。只按 ID 不能复原 App 母版。 |
| s-9090 | v1115c83078d51bd8 锁定 s-9090-r4.js 前倾拉伸。旧源码注释可能沿用“换髋”字样。r2-v40 坐姿换髋及 lfx1 换髋修订不能套用此文案、剂量或脚本。 |
| h-squat、h-db-hammer-curl | 分别采用 legacy-fix-r1、legacy-fix-r2，另带独立适配的 Next 03 时间轴。loop 表示首尾动作可衔接，未验收逐帧滑动。 |
| breaking-airflare | 总表中的展示项，采用 r9g 整段参考，含起收势。 |
| flare、breaking-2000 | 总表外两项专项参考，分别取 v12、试验包标记 r29。仅供阅读，未验证与其他工作树最新版等价。 |
| air-chair-a | 总表外独立姿势，Next 03 可应用。 |
| EP948 | 总表外程序生成道具 10 件。cyclorama、clock、mat、rolled-towel、dark-chair、wood-chair、speaker、floor-lamp、floor-timer、training-bag。两把椅子均为 45 cm 座高。没有 32 mm 握把样品。 |

类别用 type，集合用 collection，检索词用 aliases 和 tags。未知支撑、循环与接触信息省略。files 按格式给出字节数和 SHA-256。现有外部依赖为空，引用源码已内嵌，GLB 自包含。source.sha256 取原条目 JSON 加换行的摘要，文件和源码另有逐文件指纹。版本取增强条目去掉 version 后 JSON 加换行的 SHA-256 前 16 位加 v 前缀。按 ID、版本和完整文件指纹共同取用，旧目录可独立读取。

## 技术检查与复现

本轮依据作者允许开放素材与源码的范围核对。对 826 个不同源码路径比对固定提交 Git blob，容许 Windows 换行差异，同时核对内嵌原文摘要。不执行参考脚本。10 件程序道具对照 Hub 的 indie-studio 清单核对，校验 GLB 2.0 结构及外部资源限制。目录、JSON 和 GLB JSON 块检查常见私有路径、外链、邮箱与密钥标记，未发现命中。checked 仅表示技术检查，public 表示可公开的候选范围。检查不涵盖所有编码或二进制隐写，也不构成第三方授权证明。未纳入人物母模、视频原件或外部依赖包。

在 Studio 根目录执行。输出目录须为新目录。附加条目可追加在原 601 项之后，需先核定来源、集合、review=checked、visibility=public 和依赖文件。原资产换版或提升表内候选需重新审核基线。

```powershell
node tools/hub-pilot/catalog.mjs out/hub-pilot/r2 out/hub-pilot/sample ../3D-Pose-Hub h-squat h-db-hammer-curl wood-chair air-chair-a
node tools/hub-pilot/catalog.mjs out/hub-pilot/r2 out/hub-pilot/full ../3D-Pose-Hub
node tests/hub-catalog.mjs out/hub-pilot/r2 ../3D-Pose-Hub
```

## 逐项未收录原因

设计候选 54 项尚未进入固定发布范围。两项本机成片已验收，仍未进入 r2-v46，本轮暂缓。重新登记前需核对制作来源、可交付文件和公开范围。

| ID | 名称 | 未收录原因 |
| --- | --- | --- |
| h-alternating-heel-touch | 仰卧左右交替摸脚跟 | 设计候选 |
| h-archer-pushup | 弓箭手俯卧撑 | 设计候选 |
| h-clap-pushup | 击掌俯卧撑 | 设计候选 |
| h-decline-pushup | 下斜俯卧撑（脚抬高） | 设计候选 |
| h-diamond-pushup | 钻石俯卧撑 | 设计候选 |
| h-hamstring-bridge-walkout | 臀桥脚跟走出走回 | 设计候选 |
| h-hand-release-pushup | 离手俯卧撑 | 设计候选 |
| h-hindu-pushup | 印度式俯卧撑 | 设计候选 |
| h-lateral-squat-walk | 半蹲侧向走 | 设计候选 |
| h-pause-pushup | 底部停顿俯卧撑 | 设计候选 |
| h-self-resisted-row | 站姿徒手自阻划船 | 设计候选 |
| h-single-leg-pushup | 单腿俯卧撑 | 设计候选 |
| h-skater-bound | 滑冰侧跳 | 设计候选 |
| h-spiderman-pushup | 蜘蛛侠俯卧撑 | 设计候选 |
| h-staggered-pushup | 前后错位俯卧撑 | 设计候选 |
| h-standard-pushup | 标准俯卧撑 | 设计候选 |
| h-step-down-heel-tap | 低台阶单腿下蹲点跟 | 设计候选 |
| h-tempo-pushup | 慢速俯卧撑 | 设计候选 |
| h-wall-pushup | 靠墙俯卧撑 | 设计候选 |
| h-wall-triceps-extension | 扶墙徒手臂屈伸 | 设计候选 |
| h-wide-pushup | 宽距俯卧撑 | 设计候选 |
| o-bicycle-crunch | 仰卧自行车卷腹 | 设计候选 |
| o-floor-glute-bridge | 双腿地面臀桥 | 设计候选 |
| o-seated-glute-squeeze | 坐姿夹臀保持 | 本机成片已验收 |
| o-squat-jump-stick | 深蹲跳后站稳 | 设计候选 |
| o-standing-glute-squeeze | 站姿夹臀保持 | 本机成片已验收 |
| t-plyo-pushup | 双手离地俯卧撑 | 设计候选 |
| t-prone-y-raise | 俯卧 Y 字抬臂 | 设计候选 |
| t-spanish-squat | 西班牙深蹲 | 设计候选 |
| h-supine-cross-knee-press | 仰卧交叉手膝对推 | 设计候选 |
| t-quadruped-neck-control | 四点支撑颈部控制 | 设计候选 |
| t-standing-chin-tuck | 站姿收下巴 | 设计候选 |
| t-supine-chin-tuck-head-lift | 仰卧收下巴抬头 | 设计候选 |
| h-single-leg-balance-hold | 徒手单脚静站 | 设计候选 |
| h-jumping-jack | 标准开合跳 | 设计候选 |
| h-march-in-place | 原地踏步摆臂 | 设计候选 |
| h-step-back-squat-thrust | 逐脚后撤立卧撑 | 设计候选 |
| t-crab-reach | 蟹式单手过头伸展 | 设计候选 |
| t-roll-hamstrings | 泡沫轴滚压大腿后侧 | 设计候选 |
| t-roll-lateral-thigh | 泡沫轴滚压大腿外侧 | 设计候选 |
| t-roll-lats | 泡沫轴滚压背阔肌 | 设计候选 |
| t-roll-quads | 泡沫轴滚压大腿前侧 | 设计候选 |
| t-roll-upper-back | 泡沫轴滚压上背 | 设计候选 |
| t-standing-shrug-release | 耸肩-沉肩放松 | 设计候选 |
| t-supine-head-rotation | 仰卧左右转头 | 设计候选 |
| h-happy-baby | 仰卧扶踝快乐婴儿式 | 设计候选 |
| h-prone-pec-stretch | 俯卧单臂开胸拉伸 | 设计候选 |
| h-seated-towel-calf-stretch | 坐姿毛巾直膝小腿拉伸 | 设计候选 |
| h-side-lying-quad-stretch | 侧卧拉带大腿前侧拉伸 | 设计候选 |
| h-supine-active-hamstring-stretch | 仰卧抱腿伸膝拉伸 | 设计候选 |
| h-supine-knee-to-opposite-shoulder | 仰卧屈膝斜抱臀部拉伸 | 设计候选 |
| t-roll-chest-opener | 纵向泡沫轴开胸 | 设计候选 |
| t-standing-levator-stretch | 站姿转头低头拉后颈 | 设计候选 |
| t-standing-neck-extensor-stretch | 站姿抱头低头 | 设计候选 |
| t-standing-scalene-stretch | 手按锁骨歪头拉前侧颈 | 设计候选 |
| n-passive-middle-split | 手撑被动横叉 | 设计候选 |
