# neck-yaw

> 部位：neck｜状态：已部署 → 过程版｜部署：d735c8d7（nt1 单独上预览）；现行 c887cb34（#41）含之
> 摘要：站姿转头颈糖纸：nt1 头扭转往下沿颈链分摊（颈代理骨）
> 脚本与参数：`tools/joint/neck/neck-yaw/`（数据与候选 glb 在原沙箱版本目录，见 `docs/ARTIFACTS.md`）
> 以下为原版本目录 README / PATCH / REPORT / progress 原文汇总（沙箱绝对路径已换成 `$PS_*` 环境变量名）。


---

## 原文：README.md

### neck-yaw：站姿转头 90° 颈部糖纸（2026-12-06，开哥反馈）

底版：线上 joint d9275ad2（站点 = ol-s4c-deploy/site，glb 2fb5df84，jointfix d118a071）。仓库 model-joint-r1 @ fe7753c（fetch 后本地 = 远端；仓库 site/ 与 ol-s4c-deploy/site 逐文件相同）。

#### 1. 分享码与限位
- 分享码（kaige.code → kaige-decoded.json）：底版「中立站姿（自由摆）」第 0 帧，只改了 **头 head：欧拉 XYZ (0, 83.07°, 0)**，四元数 [0, 0.6633, 0, 0.7483]；**颈 neck = 0**；其余关节不动；`anatomicalLimits: false`（关了限位）。
- 界面限位（app.js 37–38 行）：颈 X −45..50（低头+）、**Y ±60（转头）**、Z ±35；头 X ±30、**Y ±30（转动）**、Z ±20。
  - 开限位时转头最多 60 + 30 = 90°，但颈/头怎么分由用户自己拧，没有自动分担；关限位时头骨一根就能转 83°（开哥就是这样）。
  - 人体参考：颈椎轴向旋转主动约 70–90°，大半在寰枢（头颈交界），其余沿颈椎往下递减。开哥说「人能转到」成立。

#### 2. 根因（CPU 蒙皮复现，tools/winfo.mjs、tools/twprof.mjs、tools/nkscan.mjs）
- **颈→头权重过渡带只有约 2 cm**（静止 y 1.48–1.50，out/winfo.txt）：1.47 处颈权重 1.00，1.48 头 0.18，1.49 头 0.67，1.50 头 0.99。颈根带（躯干|颈，y 1.39–1.46）约 7 cm 宽。
- 头骨转 θ 时，θ 全部压在这 2 cm 带里，纯 LBS（这一带 _DQS = 0）→ 截面收缩 + 剪切 = 糖纸。和 DQS/LBS 混合无关（与 neck-n1 的颈根 DQS 渗入是不同问题）。
- 开哥姿势（83°）逐环扭转（相对躯干）：1.47 → 0°，1.48 → 1.8°，**1.49 → 30.4°，1.50 → 77.3°**，1.51 → 83.1°；最大扭转梯度 **46.9°/cm**，1.49 环面积 **0.584**。
- 扫描（左右对称，out/prof-base.txt）：45° / 60° / 75° / 90° 时 1.49 环面积 0.862 / 0.764 / 0.650 / 0.527，梯度 23.9 / 32.4 / 41.6 / 51.7 °/cm。
- 对照：同样 60° 全给颈骨（颈根带 7 cm）时颈根环 0.75、L 15——宽带扛得住，窄带扛不住。

#### 3. 方案 nt1：转头扭转沿颈链分摊（运行时，关节角的连续函数）
- 新模块 `site/jointtwist-neck.js`（页面 jointfix.js 与 CPU lib/rig.mjs 共用同一函数 `neckTwistAngle`）。
- 头骨局部四元数按 swing·twist 拆，取绕局部 Y 的扭转 θh（颈骨同式 θn）。
- **颈骨在蒙皮里换成同名代理骨**（挂真颈骨下、位置 0、局部 = R(Y, φ)，同 wristfix-r3 前臂代理骨写法）。头骨、颈骨本身不动，所以分享码、头/头发世界位置、各修正形状驱动都不变。
  - φ = clamp(g·(0.5·θh − 0.5·θn), [min(0,θh), max(0,θh)])。
  - 头的扭转只往下挪，挪到颈根带占总扭转一半为止；颈已经转够时 φ = 0（例：颈 60 + 头 30 → φ = 0，逐位同底版）。
  - g = gate(颈摆角; 5°→25°) · gate(头摆角; 10°→30°)，gate = 1 − smoothstep。颈/头已经低头、仰头或侧歪时整体连续退到 0。yawscan2 实测：颈根带弯着再挪扭转会压扁凹侧（Cr 63→158 等，见 §6 历程）。
  - fade：|θ| 120°→180° 渐退到 0，±180° 主值翻面处 φ 连续。
  - 纯转头时 g = 1：开哥姿势 φ = 41.5°。站姿、只动颈、其他全身关节 → φ = 0，代理骨 = 单位，蒙皮逐位不变。
- 没有按姿势开关、单姿势查表、描边遮挡，也没改权重、没加 morph 槽。glb 只在 JSON 写 extras.jointFix.neckTwist，BIN 逐字节同 2fb5df84（`tools/nt-build.mjs`，`nt1/params.json`）。

#### 4. 指标（修前 → 修后）
##### 4.1 转头扫描（out/table-yaw.md；L/Fl/Cr/F 为颈区计数，secR 为颈环最小面积比）
| 姿势 | φ | L 局部相交 | Fl 翻面 | Cr 压扁 | F 翻折边 | secR | 1.49 环面积 | 最大扭转梯度 °/cm |
|---|---|---|---|---|---|---|---|---|
| 开哥 83° | 41.5° | 248→36 | 406→116 | 44→17 | 71→78 | 0.584→0.874 | 0.584→0.881 | 46.9→21.9 |
| 右 45 | 22.5° | 93→4 | 141→29 | 19→14 | 79→9 | 0.862→0.962 | 0.862→0.964 | 23.9→11.7 |
| 右 60 | 30° | 153→11 | 238→59 | 25→18 | 86→44 | 0.764→0.933 | 0.764→0.937 | 32.4→15.7 |
| 右 75 | 37.5° | 218→29 | 345→87 | 38→16 | 77→63 | 0.650→0.897 | 0.650→0.902 | 41.6→19.8 |
| 右 90 | 45° | 304→55 | 453→147 | 48→16 | 72→82 | 0.527→0.854 | 0.527→0.862 | 51.7→23.9 |
| 左 45 | −22.5° | 81→11 | 126→24 | 19→12 | 63→17 | 0.860→0.962 | 0.860→0.964 | 23.9→11.7 |
| 左 60 | −30° | 126→18 | 239→47 | 31→16 | 75→36 | 0.762→0.933 | 0.763→0.936 | 32.4→15.6 |
| 左 75 | −37.5° | 191→34 | 351→72 | 33→12 | 70→48 | 0.649→0.897 | 0.649→0.902 | 41.6→19.7 |
| 左 90 | −45° | 303→51 | 469→138 | 53→13 | 72→55 | 0.526→0.854 | 0.527→0.860 | 51.6→23.8 |

- F 在开哥姿势和右 90 小升（71→78、72→82），在门槛内（base×1.2+5）。
- 开哥姿势扭转分布（相对躯干，静止高度 → 扭转角）：1.41 5.4°、1.43 20.3°、1.45 34.7°、1.47 41.4°、1.49 57.5°、1.50 79.4°、1.51 83.1°。修前是 1.48 → 1.51 一口气 1.8° → 83°。
##### 4.2 变差门槛（new > base×1.2+5 或截面降 >0.02）
| 集合 | 姿势数 | 变差 |
|---|---|---|
| 降采样 neck 122（out/neck-*.json） | 122 | **0**（指标逐值同底版：这一集合的头扭转都被 cap/门归零） |
| 全量 151（N 5³ + NH 26） | 151 | **0**（同样逐值同底版） |
| yawscan2（本次新增：纯转头 ±30..90、开哥、头转+点头/侧歪、限位内颈×头组合 36 个） | 55 | **0**（均值 L 164→131、Fl 395→349、secR 0.824→0.872） |
| kaige 3 实际作品（头扭 13.8°、颈扭 11.2°，φ≈1.3°，顶点最大 1.72 mm） | 5 | 0（L 1→0、F 6→4、Fl 6→4、Cr 17→16） |
- 注意：122/151 没有「颈不动、只转头」的姿势，所以这两个集合测不出这次改动；真正检验改动的是 yawscan2。
##### 4.3 不该变的不变（tools/vdiff.mjs，out/vd-nt1.log）
- 站姿、S420、肩胛 85、ca 3、ga 101、sns111、N151、髋 108：顶点差全 0。
- 外展 149 只有 2 个姿势变（就是 kaige 作品，有头扭转），≤1.72 mm。
- 同机位截图（站姿全身、站姿颈部、颈 60 + 头 30）：修前修后 0 px 差。
##### 4.4 页面 = CPU（qa/pagecheck2-site-nt.txt，对照 qa/pagecheck2-site-base-ro.txt）
- 页面 φ 与 CPU 一致：开哥 41.55、左 90 −45、右 60 30、颈−30+头30 → 30、颈60+头30 → 0。
- 皮肤静止无偏移顶点 cpu−page **0.0000 mm**（S-KAIGE 0.023 mm 是底版就有的）；衬衫、裤子、手 0。
- minusREST 的 8.9 / 9.5 mm 是 toon 改过静止位置的 1344 个头部顶点随头转，底版同值，与本改动无关。
- errs []。
##### 4.5 构建可重复
- nt-build 两次 md5 相同：**b7226d336b0f83f4c9874fc880a2c4b3**（10 419 116 B，比底版只多 JSON 476 B）。
- 文件 md5：jointfix.js dbd4ff32677ba7c8378e8a431b32de29；jointtwist-neck.js fdee5fb97931bb09d579492682ab734b。

#### 5. 对比图（同机位，左 = 现网 d9275ad2，右 = nt1；tools/pshots.mjs + tools/sheet2.py）
- qa/cmp-kaige-neck.png：开哥姿势颈部特写 6 机位（开哥相机方向、正、3/4、侧、后、俯）。
- qa/cmp-kaige-body.png：开哥姿势全身 正 / 3/4 / 侧 / 后 / 俯 + 站姿。
- qa/cmp-sweep.png、qa/cmp-sweep-side.png：±45 / 60 / 75 / 90 的 3/4 与侧面颈部特写。
- qa/cmp-combo.png：颈+头组合与站姿（站姿、颈 60 + 头 30 是 0 px）。
- 单张：qa/shots/{base,nt1}/。
- 自审：
  - 下颌下的成排糖纸短线大部分消失。正脸一侧（3/4 正面）几乎干净；后脑一侧 75–90° 仍有少量短线，比修前少很多。
  - 新出现：侧面看颈下段一条斜向折线（颈根带承担 41° 扭转的折痕，形状接近转头时胸锁乳突肌的线）；正面颈根右侧与领口交界一个小凹口。
  - 二者都比修前的成排短线轻，但是新东西，请开哥看。

#### 6. 历程（out/yawscan-*.json、out/yawscan2-*.json）
| 版本 | 规则 | yawscan2 变差 |
|---|---|---|
| v1 | φ = 0.5·θh | 颈 60 + 头 30 变差（颈根带被加到 75°） |
| v2 | 两带按总扭转对半分（也会把颈的扭转往上推） | 颈 60 + 头 0 也变差：窄带不该再加 |
| v3 | cap：只往下挪 | 21 项，全在「颈或头带摆角 + 头扭转」 |
| v4 | cap + 门 10–35 / 15–40 | 1 项（限位外 H-x30-y90 bf） |
| **v4b = nt1** | cap + 门 5–25 / 10–30 | **0** |

share 0.55 比 0.5 的 L 更低，但 secR 与变差更差，取 0.5。

#### 7. 测试与部署
见 progress.txt 与本节末尾（测试跑完后补）。

#### 文件
- 页面候选：`site-nt/`（= site-base-ro + jointfix.js nt1 + jointtwist-neck.js + glb b7226d33）。diff -rq 只有这 3 个文件。
- 源：`src/jointtwist-neck.js`（= site-nt 同 md5）、`nt1/params.json`、`nt1/coach-v6j.glb`。
- 工具：`tools/nt-build.mjs`、`tools/twprof.mjs`（扭转剖面）、`tools/winfo.mjs`（权重）、`tools/nkscan.mjs`（+crH 压扁高度直方图）、`tools/ncmp.py`、`tools/vdiff.mjs`、`tools/pagecheck.mjs`（+ 静止无偏移顶点口径、phiPage）、`tools/pshots.mjs`、`tools/sheet2.py`、`tools/scan.sh`、`tools/chain.sh`、`tools/vd.sh`、`tools/shots.sh`、`tools/pc2.sh`、`tools/tests.sh`。
- CPU：`lib/rig.mjs`（= ol-s4c-deploy/lib + neckTw；环境变量 NKTW 可快试）。
- 快照：`snap/nt1.tar.gz`（不含 glb，可由 params 从 2fb5df84 重放）。

##### 7.1 测试（site-nt，2026-12-06 11:09–12:08Z，qa/tests/）
- fullg 44 项只挂 T2 hover tip（已知）；jointr3 ALL PASS；jointr1 只挂 1「默认入口 = v6j（12 根肩髋辅助骨…）」= 现网 d9275ad2 同项；smoke 0 错；jointfab 18/18；side 12/12 + 4/4。
- 默认页堆峰（qa/heap/）：50.5 / 52.6 / 30.2 → 中位 50.5，终 14.8/8.5/7.8。高于基线中位 41.4，补跑同条件交替 A/B（tools/abheap-nt.sh，qa/heap-ab/）：base(d9275ad2) 51.4/39.6/38.7 中位 39.6；nt1 40.7/31.4/51.7 中位 40.7。双峰噪声（约 30–40 与约 50 两档，base 同样出 51.4、历史出 54.7），判为无差异。全部 errs []，jointfix 版本 r3a+nt1。
##### 7.2 部署（joint 预览）
- d735c8d7-24d8-4e8b-8b8c-43a44655db7c，branch joint，latest_stage deploy success，别名 joint.pose-studio.pages.dev（qa/deploy.txt）。63 文件 + _headers，上传 3 个（jointfix.js、jointtwist-neck.js、coach-v6j.glb）。
- 回读 md5：joint 别名 63/63、d735c8d7 63/63（deploy-MD5SUMS，qa/readback-*.txt）。x-robots-tag noindex, nofollow，robots.txt Disallow /（qa/headers-check.txt）。生产 / v4 / bboy 未动。
- 线上同机位（tools/postcmp-nt.mjs，qa/postcmp/，old d9275ad2 vs new d735c8d7）：站姿全身、站姿颈部 0 px；开哥全身 1049–1808 px（只在颈部）；颈部特写 17.7k–29.9k px；右 90 22.8k/24.9k px。拼图 qa/postcmp/post-kaige-neck.png、post-kaige-body.png、post-y90-stand.png。页面错误 0。
- 未提交、未推送。快照补 snap/nt1-deploy.tar.gz。


---

## progress 结尾（progress.txt，共 292 行，末 25 行）

```
12:01:54Z suite done
12:04:04Z heap#1 "heapPeakMB":50.5,"heapFinalMB":14.8
12:05:48Z heap#2 "heapPeakMB":52.6,"heapFinalMB":8.5
12:07:59Z heap#3 "heapPeakMB":30.2,"heapFinalMB":7.8
12:07:59Z TESTSDONE
12:09:05Z 接手：tests 全过（fullg 44/1 T2、jointr3 ALL PASS、jointr1 1=基线、smoke 0、jointfab 18/18、side 12+4）；堆峰 50.5/52.6/30.2 中位 50.5 高于基线中位 41.4，跑同条件 A/B 判定
12:09:05Z ab heap#1 base start load 0.62 1.36 1.91
12:10:03Z ab heap#1 base end "heapPeakMB":51.4,"heapFinalMB":8.2
12:12:03Z ab heap#2 nt1 start load 0.72 1.31 1.81
12:12:54Z ab heap#2 nt1 end "heapPeakMB":40.7,"heapFinalMB":10.3
12:13:39Z ab heap#3 base start load 0.77 1.25 1.75
12:14:38Z ab heap#3 base end "heapPeakMB":39.6,"heapFinalMB":8.1
12:15:38Z ab heap#4 nt1 start load 0.68 1.20 1.67
12:16:33Z ab heap#4 nt1 end "heapPeakMB":31.4,"heapFinalMB":18.7
12:17:33Z ab heap#5 base start load 0.73 1.17 1.62
12:18:25Z ab heap#5 base end "heapPeakMB":38.7,"heapFinalMB":11.3
12:18:56Z ab heap#6 nt1 start load 0.79 1.12 1.56
12:19:48Z ab heap#6 nt1 end "heapPeakMB":51.7,"heapFinalMB":8.3
12:19:48Z ABHEAPDONE
12:20:25Z A/B 判定：base 51.4/39.6/38.7 中位 39.6，nt1 40.7/31.4/51.7 中位 40.7；同条件无差异（双峰噪声），视为符合，部署 joint
12:20:29Z deploy start
12:21:19Z deployed d735c8d7 joint；readback 63/63 ×2；noindex+robots OK
12:21:19Z postcmp start
12:24:06Z postcmp end rc=0
12:24:28Z postcmp：站姿 0 px，开哥/右90 只颈部变；README §7 补完；snap/nt1-deploy.tar.gz；未提交未推送 DONE
```
