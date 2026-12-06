# 肩 S3r 候选（s3d，2026-12-05）
底版：现网 merge-s2 coach-v6j 5372cac0。产物：coach-v6j.glb b13ae8cc、jointfix.js 8bd9d4cb、jointcorr-scap.js a55eca67（其余站点文件同 merge-s2；整站 = ../site-s3r/）。

## 重放（逐字节一致，两次 md5 相同，见 ../merge-s3w2/build/r1、r2）
merge-s2 5372cac0 → `node s3-corr.mjs <in> params-s3ra.json` (93e3128c) → `node s3-corr.mjs <s3a> params-s3rb.json` (f546cccc) → `node s3-fade.mjs <s3b> 270 90` (b13ae8cc)

## 相对 c6（1b3ff905）的改动——全部是关节角连续函数，不按姿势开关；模型无新键时与 c6 逐位相同
1. corrS3 × 肩胛上提渐退：权重 × (1 − sstep((e−10)/20))，e = 本侧肩胛上提角（params rt.eFade [10,30,0]）。修 P0E30 fwd/fwdT 法线翻转、P25E30 cross 相交。
2. corrP × 手臂下垂渐退：各带 × sstep((θ−10)/20)，θ = 本侧上臂方向角（0 = 垂直下垂；corrP 结点建在 T 姿势 θ=90）（rt.armFade）。修 E−15 下沉 + 手臂下垂时侧胸碰臂、P25E30 stand 压扁、P−20E30 stand 截面。
3. corrP 法线增量 × 背侧渐退因子（R.nmask='back'）：侧胸「低处」掩码区只改位置不写法线 → 去掉右侧面腋前侧暗斑/亮岛；背部法线保留（上背与 c6 同）。位置与 c6 逐值相同。
4. jointfix：corrUpdate 另取 sides[s].scap / sides[s].arm.src 的局部旋转。

## 数字（vs 现网 base）
- 肩胛组合 84×2：变差 5（c6 26），界面限位内 0（c6 11）；限外 5 = P46.7E30 rest L/R Cr 2→16 / 5→16、fwd L/R Cr 4→17 / 7→21、up L Cr 4→15
- S420 变差 0；ga 100 变差 0；kaige/fit 与 c6 逐值同（air chair 腋区相交 0）；regress 非肩组/区外 0；站姿 8 图元顶点差 0
- 开哥交叉：左腋后 8.2、侧胸 2.0、肩胛背 2.3、右背驼峰 30.2 mm（= c6）
- 180° 缝：CPU 有状态 42 路径最大步 2.69 mm 比 1.14；页面逐帧 1.92/1.94 mm 比 1.00/1.01
- 页面 = CPU（25 姿势 cpu−page 0，errs 0）；jointr3/jointr1 见 ../qa/tests-r/
对比图 ../qa/compare-s3r.png；CPU 着色诊断 ../qa/raster/sheet2.png、sheet3.png（tools raster.mjs）。
