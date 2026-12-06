# shoulder-s3

> 部位：shoulder｜状态：已上 joint 预览 → 过程版｜部署：c99cbe3e（#37）
> 摘要：肩 S3r：corrS3 18 + corrP 12，肩 180° 缝连续展开
> 脚本与参数：`tools/joint/shoulder/shoulder-s3/`（数据与候选 glb 在 Drive 存档，见 `docs/ARTIFACTS.md`）
> 以下为原版本目录 README / REPORT / progress 原文汇总（沙箱绝对路径已换成 `$PS_*` 环境变量名）。


---

## 原文：merge-s3w2/README.md

### merge-s3w2：S3r + W2 合并候选（2026-12-05）
站点 site/（= merge-s2 站点 + 下列 4 文件）：model/coach-v6j.glb 38a9564d、jointfix.js 221716d3（S3r 8bd9d4cb 与 waist-w2 dee936f7 手工合并）、jointcorr-scap.js a55eca67（S3r）、jointcorr-waist.js fb945df9（W2，原样）。

#### 重放（tools/build.sh，两次逐字节一致 build/r1 = build/r2）
merge-s2 5372cac0 → shoulder-s3/tools/s3-corr.mjs params-s3ra (1-s3a 93e3128c) → s3-corr params-s3rb (2-s3b f546cccc) → s3-fade 270 90 (3-s3r b13ae8cc = S3r 单独产物)
→ waist-w2/tools/w-build.mjs final/params-w1.json (4-w1 565b6301) → waist-w2/tools/w2-corr.mjs <4-w1> <3-s3r> final/params-w2d.json (5-merged 38a9564d)
槽位：0–125 现网，126–143 corrS3，144–155 corrP，156 corrW。

#### jointfix 合并
以 S3r jointfix 为底，并入 W2 的 import corrWeightsW、GROUPS 末尾加 corrW（prim1）、info/return 加 corrW。「缺 NORMAL 槽法线换全零」两边逐字相同，只保留一份（安装时一次性执行，不是每帧）。

#### 核对
- tools/w2-rpcmp.mjs：静止 POSITION/NORMAL、0–125 槽、corrW 槽与 waist-w2 final 9e28f182 相同；S3 槽与 S3r 相同；mismatches 0（qa/rpcmp.txt）
- W2 部分：站姿全图元与 w2d 差 0（qa/stand-w2d-vs-m.txt）；腰侧/下摆站姿 13.8/10.7、6.4/5.1、6.9/7.0 | 16.0/11.9、8.2/11.1、10.9/8.4（= waist-w2 报告，qa/stand-w2-m.txt）；sns111/h108 54/abd 50 与 w2d 逐均值相同、变差 0（qa/w2regress-*.txt）
- S3 部分：scap/sns/ga/kaige/fit 逐姿势与 S3r 相同；ca 开哥交叉同（sideChestR 方向分量差 0.1 mm，该区下缘含 W1 改形顶点）；seam CPU 2.69/1.14、页面 1.92/1.94
- 页面 = CPU：26 姿势（含 W2 弯腰姿势）cpu−page 0，errs 0（qa/pagecheck-m.txt）
- 帧时/toast：见 ../qa/perf.jsonl、../qa/toastprobe.jsonl


---

## 原文：s3d/README.md

### 肩 S3r 候选（s3d，2026-12-05）
底版：现网 merge-s2 coach-v6j 5372cac0。产物：coach-v6j.glb b13ae8cc、jointfix.js 8bd9d4cb、jointcorr-scap.js a55eca67（其余站点文件同 merge-s2；整站 = ../site-s3r/）。

#### 重放（逐字节一致，两次 md5 相同，见 ../merge-s3w2/build/r1、r2）
merge-s2 5372cac0 → `node s3-corr.mjs <in> params-s3ra.json` (93e3128c) → `node s3-corr.mjs <s3a> params-s3rb.json` (f546cccc) → `node s3-fade.mjs <s3b> 270 90` (b13ae8cc)

#### 相对 c6（1b3ff905）的改动——全部是关节角连续函数，不按姿势开关；模型无新键时与 c6 逐位相同
1. corrS3 × 肩胛上提渐退：权重 × (1 − sstep((e−10)/20))，e = 本侧肩胛上提角（params rt.eFade [10,30,0]）。修 P0E30 fwd/fwdT 法线翻转、P25E30 cross 相交。
2. corrP × 手臂下垂渐退：各带 × sstep((θ−10)/20)，θ = 本侧上臂方向角（0 = 垂直下垂；corrP 结点建在 T 姿势 θ=90）（rt.armFade）。修 E−15 下沉 + 手臂下垂时侧胸碰臂、P25E30 stand 压扁、P−20E30 stand 截面。
3. corrP 法线增量 × 背侧渐退因子（R.nmask='back'）：侧胸「低处」掩码区只改位置不写法线 → 去掉右侧面腋前侧暗斑/亮岛；背部法线保留（上背与 c6 同）。位置与 c6 逐值相同。
4. jointfix：corrUpdate 另取 sides[s].scap / sides[s].arm.src 的局部旋转。

#### 数字（vs 现网 base）
- 肩胛组合 84×2：变差 5（c6 26），界面限位内 0（c6 11）；限外 5 = P46.7E30 rest L/R Cr 2→16 / 5→16、fwd L/R Cr 4→17 / 7→21、up L Cr 4→15
- S420 变差 0；ga 100 变差 0；kaige/fit 与 c6 逐值同（air chair 腋区相交 0）；regress 非肩组/区外 0；站姿 8 图元顶点差 0
- 开哥交叉：左腋后 8.2、侧胸 2.0、肩胛背 2.3、右背驼峰 30.2 mm（= c6）
- 180° 缝：CPU 有状态 42 路径最大步 2.69 mm 比 1.14；页面逐帧 1.92/1.94 mm 比 1.00/1.01
- 页面 = CPU（25 姿势 cpu−page 0，errs 0）；jointr3/jointr1 见 ../qa/tests-r/
对比图 ../qa/compare-s3r.png；CPU 着色诊断 ../qa/raster/sheet2.png、sheet3.png（tools raster.mjs）。


---

## progress 结尾（progress.txt，共 20 行，末 25 行）

```
06:17:59Z 开始 S3：工作目录 shoulder-s3（site=merge-s2 副本，lib=audit-a1 副本 + XG/fade）
06:27:13Z a1 全区 k1b 目标 S420 变差 292（腋窝回到 k1b 相交）；a2 躯干壁掩码 wallR[.09,.14] wall[70,95]+Taubin：变差 14（全在交叉内收 φ−35..−54 接触）；a4 = a2 去掉 φ−50 结点：变差 0，左腋后 31→13.4、侧胸 20→5、肩胛背 12.9→4.2 mm，18 槽
06:34:12Z 快照 s3a = a5（corrS3：θ[40,70,90,110,140]×φ0×ψ[-40,0,40]，躯干壁掩码 wallR[.07,.12] wall[65,90] + Taubin k10；18 槽 offset 126）：S420 变差 0、方向网格 ga 100 姿势变差 0；开哥姿势 左 腋后 31.2→8.2、侧胸 20.2→2.0、肩胛背 12.9→2.3 mm（k1b 4.7/0.8/1.9）。jointfix.js 已加 corrS3/corrP/fade（无键时同 s2）
06:50:54Z 快照 s3b = b14（s3a + corrP 肩胛驱动 14 槽 offset 144：p[-20,0,25,50]×e[-15,0,30] 单轴 + p50×e30 乘积 0.7；e−15 增益 0.5；掩码 背侧∪低处、顶 [.02,.07] 渐退、离中线 [.05,.10]；目标 k1b）。scap 组合 84 姿势对 a5 变差 19（界面限位内 7：手臂下垂+下沉 n 为臂×侧胸接触，k1b 同姿势 243–260；其余为超限 46.7°）。试过：躯干壁掩码（颈肩翻折 351 项）、无掩码（肩前压扁 177）、Taubin/拉普拉斯平滑（不降）、slide 贴肋廓（全区 518 项；只躯干壁 28 项，背外鼓均 7.0→5.4，未采用）
07:00:07Z 快照 s3c = c1（s3b + adapt.{L,R}Shoulder.unwrap [270,90]，只改 JSON）+ jointfix 沿上一帧连续展开（powQ）。试过份额渐退 fade[150,180]：辅助骨在缝上=I 但 DQS 在影响骨相对 180° 时同样换号跳 261 mm；加 DQS 近反向渐退 dqsAnti 0.26 后缝消失（最大步 19.8 mm），但 S420 变差 115 项（α 150–180 的扭转姿势截面塌到 0.07）→ 弃用。展开法：有状态（=页面逐帧）42 条跨缝路径最大步 2.69 mm、比 1.14；无状态求值与 s2 逐位相同
07:33:33Z 发现 s3a/s3b/s3c 快照有图元缝开裂（Taubin 整形按图元分别做，领口/袖口缝两侧不同步，开哥姿势缝最大 2.1 mm，页面领口出现锯齿描边）→ builder 冻结图元开放边界顶点（freezeSeam），重建 a7（=a5 参数）→ b18（=b14 参数）→ c2（unwrap）。缝间隙回到现网 0.316 mm。重放两次 md5 一致：a7 941fd9a8 b18 14dee607 c2 9ed9ac84。试过 corrP 掩码变体 b17/b19–b22（背侧斜坡前移、加躯干壁极角、低处收紧、Taubin）：腋后凹角处页面描边碎线都在，scap 变差 20–39，取 b18
07:49:17Z 法线：corrS3/corrP 无 NORMAL 增量时页面法线不跟形状（右上背大块暗区、腋后凹角碎线）。c3 加法线增量（目标面−当前面顶点法线，A⁻¹ 回绑定空间）：卡通阈值着色出现锯齿斑块；c4 对世界法线差场拉普拉斯平滑 20 次后干净、腋后碎线消失。c6 = 只给上衣 prim1 写法线（皮肤 prim0 不写，省显存）+ 位置稀疏阈 0.2 mm、法线 4e-3、mbits 12：9,485,600 B。jointfix 并入 waist-w2 同款「缺 NORMAL 槽法线换全零」修正（逐字同 waist-w2/final/jointfix.js）
08:05:00Z [S3r] A：jointr3/jointr1（site-s3 = c6）结果取回：jointr3 17/17 ALL PASS；jointr1 13 过 1 挂（只「12 根肩髋辅助骨」基线项，实际 16）→ 同基线，无新失败
08:20:00Z [S3r] C：scap 组合 84×2 变差定位：P0E30 fwd/fwdT Fl、P25E30 cross n 来自 corrS3（a7 已有，肩胛上提时 θ90 结点叠加）；P0/P25 E−15 stand n、P25E30 stand Cr、P−20E30 stand sec 来自 corrP（结点建在 T 姿势 θ=90，手臂下垂时侧胸外推碰臂）。改 jointcorr-scap.js（向后兼容）：③ corrS3 × (1−sstep((e−10)/20))（e = 本侧肩胛上提角）④ corrP 各带 × sstep((θ−10)/20)（θ = 本侧上臂方向角）。r1（kMin 0.3）限内 1、r3（kMin 0）scap 变差 26→5、限内 11→0；S420 0、ga 0、regress 区外 0
08:35:00Z [S3r] B：CPU 两阶卡通栅格（tools/raster.mjs，toon-r6 uLight 0.10 阈值）复现侧面暗斑；分组关法线定位 = corrP 法线增量在侧胸「低处」掩码区（corrS3 法线无此问题）。试：绑定空间重算法线 n1（背上出暗条，弃）、nsm60、nclamp0.15（肩后缺口）、nmask=back（法线增量 × 背侧渐退因子，侧胸只留位置）→ 选 bk（nsm 20 + nmask back）：侧面无孤岛/暗斑、背面与右后 20° 同 c6。位置与 c6 逐值相同（tools/poscmp.mjs pos 0/0，只 corrP 12 槽 NORMAL 变）
08:40:00Z [S3r] 快照 s3d：glb b13ae8cc（= pa-r：pa11 + rt.eFade[10,30,0]；pb-bk：pb26 + rt.armFade{th[10,30],k p/eNeg/ePos 1} + nmask back；→ s3-fade 270 90），jointfix 8bd9d4cb（corrUpdate 另取 scap/arm 骨），jointcorr-scap a55eca67；site-s3r。scanall s3d 后台
08:21:24Z [S3r] 为不干扰 merge-w2 full 第 2 次测试，暂停本任务 CPU 进程（seam s3d，SIGSTOP 2825/2333/2604），其测试结束后 SIGCONT
08:24:18Z [S3r] merge-w2 已写明停止（08:24:08Z）→ SIGCONT 2604，继续合并构建；之后浏览器可用（端口 8966–8967）
09:06:30Z [S3r] s3d CPU：scap 84×2 变差 5（限内 0；限外 5 = P46.7E30 rest L/R Cr 2→16/5→16、fwd L/R Cr 4→17/7→21、up L Cr 4→15）；S420 0；ga 0；kaige/fit 与 c6 逐值同（air chair 腋区相交 0）；regress 区外 0；站姿 8 图元顶点差 0（qa/stand-s3d.txt）；seam STATE 最大步 2.69 mm 比 1.14（同 c6）；开哥交叉 左腋后 8.2、侧胸 2.0、肩胛背 2.3、右背 30.2 mm（= c6）
09:06:30Z [S3r] D：重放 merge-s3w2/tools/build.sh 两次（build/r1、r2）逐字节一致：s3a 93e3128c → s3b f546cccc → S3r b13ae8cc（= s3d）→ W1 565b6301 → 合并 38a9564d
09:06:30Z [S3r] E：合并 rpcmp mismatches 0（静止/法线、0–125 槽、corrW 槽 = waist-w2 final 9e28f182；S3 30 槽 = S3r）；站姿合并 vs w2d 全图元差 0；vs 现网只衬衫 6571 顶点（max 8.31 mm，= W1 设计）
09:06:30Z [S3r] 帧时（swiftshader，单浏览器，两轮）：idle rAF 中位 s2 633/633、w2 650/650、w2 去法线 morph 633/633、s3r 683、合并 700/683、合并去法线 667/667 ms；toast 可命中窗口 s2 6.3/7.0 s、w2 6.5/7.3 s、合并 7.1/6.8 s（show 起点 1.4–6.0 s 随机）。W2 法线 morph ≤1 帧量化（17 ms），非 D4 主因
09:06:30Z [S3r] pagecheck s3d（site-s3r，25 姿势含新渐退姿势与 W2 页面姿势）cpu−page 全 0，errs 0
09:30:31Z [S3r] 页面测试（qa/tests-r）：site-s3r jointr3 17/17、jointr1 13/1；merge-s3w2/site jointr3 17/17、jointr1 13/1（都只挂「12 根辅助骨」基线项）。pageseam s3r/合并 1.92/1.94 mm 比 1.00/1.01；合并 pagecheck 26 姿势 cpu−page 0
09:30:31Z [S3r] 合并 W2 部分：w2regress w2d→m 全均值相同、变差 0；站姿腰侧数字 = waist-w2 报告。对比图 qa/compare-s3r.png（V5/k1b/现网/c6/S3r/合并）。s3d/README.md、MD5SUMS；merge-s3w2/README.md、MD5SUMS。完成（未部署、未提交、未推送）
```
