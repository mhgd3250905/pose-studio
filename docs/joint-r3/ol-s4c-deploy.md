# ol-s4c-deploy

> 部位：merge｜状态：**现行 joint 预览**｜部署：d9275ad2（#40）
> 摘要：描边辅助层修复 + 肩 s4c
> 脚本与参数：`tools/joint/merge/ol-s4c-deploy/`（数据与候选 glb 在 Drive 存档，见 `docs/ARTIFACTS.md`）
> 以下为原版本目录 README / REPORT / progress 原文汇总（沙箱绝对路径已换成 `$PS_*` 环境变量名）。


---

## 原文：README.md

### ol-s4c-deploy：旋转圆环×描边毛刺修复 + 肩 s4c → joint 预览 d9275ad2（2026-12-06）

#### 构成
- site/ = s4c-deploy/site 复制（= 线上 6bd86583 + corrSF：glb 2fb5df84、jointfix d118a071），只改 ssoutline.js：678fd46c → **342219c7a418ed92cc8c459ba0fb948d**（diff -rq 仅此一行）。

#### 根因（复现确认，qa/gizmo/）
- 原判断「fringe 压在圆环上」只占一小部分；按它改完（只在主画面隐藏辅助物、fringe 后叠画）毛刺**仍在**。
- 真因：G 缓冲那一遍用 visible=false 隐藏非描边物体，但 TransformControlsGizmo.updateMatrixWorld 在 render 内把各 handle 的 visible 重设为 true → 圆环被画进 G 缓冲（颜色被当成法线/部位 id/线宽）→ 圆环压过轮廓处生出假种子、加宽且错色的线 = 小黑/棕毛刺（侧视还会在身体内部出棕色碎块）。
#### 修法（只改 ssoutline.js）
- 每帧把辅助物（材质 depthTest===false 的 Mesh/Line/Points/Sprite + TransformControls Root/Gizmo/Plane 子树）临时挪到图层 31，相机掩码排除它：G 缓冲、主画面都不画；fringe 之后相机只开图层 31 再 render 一遍（autoClear=false、无背景、shadowMap.autoUpdate 暂关、three 仍按 renderOrder 排序），最后恢复各自 layers 与相机掩码。
- 无辅助物时（导出/缩略图 snap 路径、?ssol=0 不安装）这段完全跳过。调试开关 window.__ssOutline.auxFix=false = 旧行为。

#### 验证
- 修前/修后（qa/gizmo/zoom-*-old-vs-new.png、zoom8-c34-crossing.png）：bboy-onehand 选左髋，3/4、侧、正三机位，交界毛刺与侧视碎块全部消失；auxFix=false 与旧站同帧只差左侧 UI 11 px（非画布）。
- 无 gizmo：snap（辅助物隐藏）站姿 正/3/4/俯视 旧 vs 新 **0 px**（md5 相同，qa/nogz/）。live 画面（隐藏 gizmo 根、标记可见）差 9 / 55 / 1221 px，全部在 depthTest:false 标记/重心球/支撑线上：旧版描边（fringe 那遍 LessEqual 会把线芯整条重画）压在标记上，新版标记完整在最上（qa/nogz-detach/live-*-old-new-diff.png）。这是把标记一起移出主画面的预期后果。
- 页面=CPU（REST、STAND、S-x0-y-135-z0、S-KAIGE）：cpu−page 0，与底版图元值 0 处不同，errs []（qa/pagecheck.txt）。
- 测试（qa/tests/）：full 原版 10 项 0 挂 CRASH @D4（同上版）；full-d4guard（tools/，只把 D4 toast 点击超时改 8 s + element.click 兜底，断言未改）44 项只挂 T2，本次兜底没触发（note.json {}）；jointr3 17/17；jointr1 13 过 1 挂（12 根辅助骨）；smoke errs 0；jointfab 18/18；side 12+4。
- 默认页堆峰 41.4 / 37.6 / 54.7 MB → 中位 41.4（上版 40.7）；终 8.8/8.4/10.2。
#### 部署
- d9275ad2-3c2f-44e9-b3b3-dacafc57c517，joint 分支，latest_stage deploy success，62 文件新传 3；别名 joint.pose-studio.pages.dev。
- 回读 joint 别名与 d9275ad2 各 62/62 md5 一致（qa/readback-*.txt）；deploy-MD5SUMS；x-robots-tag noindex, nofollow；robots.txt Disallow /。
- 部署后对比（qa/postcmp/cmp-*，旧 6bd86583 vs 新 d9275ad2 线上取图）：gizmo 3/4、侧毛刺消失；站姿 0 px；S-x0-y-135-z0 前/侧的差异是 s4c 的 corrSF 腋下形状（预期）。
- 未提交、未推送。


---

## progress 结尾（progress.txt，共 12 行，末 25 行）

```
06:46:06 start gizmo repro
06:50:47 gizmo run2 (G-pass fix) started
06:58:37 start node $PS_JOINT/ol-s4c-deploy/tools/nogz.mjs $PS_JOINT/ol-s4c-deploy/qa/nogz-detach old=$PS_JOINT/s4c-deploy/site:8971 new=$PS_JOINT/ol-s4c-deploy/site:8972 load 0.82 1.52 1.08
07:00:00 end rc=137 node $PS_JOINT/ol-s4c-deploy/tools/nogz.mjs $PS_JOINT/ol-s4c-deploy/qa/nogz-detach old=$PS_JOINT/s4c-deploy/site:8971 new=$PS_JOINT/ol-s4c-deploy/site:8972
07:00:48 start node $PS_JOINT/ol-s4c-deploy/tools/nogz.mjs $PS_JOINT/ol-s4c-deploy/qa/nogz-detach old=$PS_JOINT/s4c-deploy/site:8971 new=$PS_JOINT/ol-s4c-deploy/site:8972 load 0.91 1.43 1.11
07:03:38 end rc=0 node $PS_JOINT/ol-s4c-deploy/tools/nogz.mjs $PS_JOINT/ol-s4c-deploy/qa/nogz-detach old=$PS_JOINT/s4c-deploy/site:8971 new=$PS_JOINT/ol-s4c-deploy/site:8972
07:04:19 launched all.sh (pc → full fullg heap×3 jointr3 jointr1 smoke jointfab side1 side2)
07:04:19 start bash $PS_JOINT/ol-s4c-deploy/tools/pc.sh load 1.76 1.71 1.29
07:05:03 end rc=0 bash $PS_JOINT/ol-s4c-deploy/tools/pc.sh
08:09:14 start node $PS_JOINT/ol-s4c-deploy/tools/postcmp.mjs $PS_JOINT/ol-s4c-deploy/qa/postcmp old6bd=https://6bd86583.pose-studio.pages.dev newd92=https://d9275ad2.pose-studio.pages.dev load 1.65 2.13 2.27
08:11:49 end rc=0 node $PS_JOINT/ol-s4c-deploy/tools/postcmp.mjs $PS_JOINT/ol-s4c-deploy/qa/postcmp old6bd=https://6bd86583.pose-studio.pages.dev newd92=https://d9275ad2.pose-studio.pages.dev
08:13:11 DONE deployed d9275ad2; README written
```
