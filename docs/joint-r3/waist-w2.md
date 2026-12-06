# waist-w2

> 部位：waist｜状态：已上 joint 预览 → 过程版｜部署：c99cbe3e（#37）
> 摘要：腰 W2：弯腰 corrW 连续还原
> 脚本与参数：`tools/joint/waist/waist-w2/`（数据与候选 glb 在 Drive 存档，见 `docs/ARTIFACTS.md`）
> 以下为原版本目录 README / REPORT / progress 原文汇总（沙箱绝对路径已换成 `$PS_*` 环境变量名）。


---

## 原文：final/README.md

### waist-w2 最终候选（w2d，2026-12-05）
底版：现网 merge-s2 coach-v6j 5372cac0（含肩 S2 corrS）。产物：coach-v6j.glb 9e28f182、jointfix.js dee936f7（在 merge-s2 4933a877 上扩展）、新 jointcorr-waist.js fb945df9。
做法：W1 站姿腰侧静止网格（w3a，params-w1.json）+ 衬衫 prim1 追加 1 个 corrW morph 槽（offset = 输入已有槽数 126）：D = X_现网 − X_W1（含 NORMAL 增量，mbits 24），
权重 = tent([2,12], Θ)，Θ = α脊下 + α脊上 + 0.25·α躯干 + 0.25·max(0, α大腿L/R − 75°)（连续，站姿 Θ=0 → 等于 W1，Θ≥12° → 等于现网衬衫形状）。GPU/CPU 同函数（jointcorr-waist.js）。
jointfix 另修：GLTFLoader 对缺 NORMAL 的槽用底法线本身当相对增量 → 衬衫 corrS 12 槽法线 morph 换成全零（修前 corrW 法线增量被稀释到 1/(1+Σw_S)）。
重放（规定顺序 A）：merge-s2 → shoulder-s3/tools/s3-corr.mjs → waist-w2/tools/w-build.mjs <in> params-w1.json → waist-w2/tools/w2-corr.mjs <W1输出> <S3输出(=W1 之前)> params-w2d.json。
  顺序 A 下 W1/W2 数据与本 glb 逐字节同、S3 槽与 S3 单独产物逐字节同（tools/rpcmp.mjs）。顺序 B（先 W 后 S3）S3 衬衫槽 623 顶点差 ≤1.08 mm（S3 目标基于当前模型，含 W1 改形），不推荐。
数字见 ../progress.txt 与 ../qa/*.txt。


---

## progress 结尾（progress.txt，共 18 行，末 25 行）

```
05:24:31Z 开始 waist-w2；底 merge-s2 coach-v6j 5372cac0；工作区 tools/lib/site 已从 waist-w1 / shoulder-s2 / hip-h1 / merge-s2 拷入
05:25:27Z 步骤1 重放：w-build(params-w1) 于 merge-s2 → build/w1s2.glb 8589cb8d；衬衫静止位置与 W1 final 逐顶点相同（8 图元 diff 0），verify.mismatch 0；站姿姿势差只在衬衫 y 0.994–1.190（283 个顶点带 corrS 尾部 delta，站姿加权 ≤2e-5，delta 本身不变）；肩/其他图元差 0。站姿侧腰正面 13.8/10.7（W1 在 sk2h 上 13.3/10.4；底差：merge-s2 base 20.8/17.5 vs sk2h 20.9/17.7，S2 改了侧胸），下摆 16.0/11.9
05:28:14Z scan base sns 完成
05:29:05Z scan w2a sns 完成
05:57:28Z w2a = w1s2 + corrW 单槽撤销形状 D=X_ref−X_w1（含法线增量），Θ=αL+αU+0.25αT，tent [2,12]：sns/h108/abd 回归相对 merge-s2 变差 0（qa/regress-w2a.txt）；ramp 集 Θ=4/7/10 变差 0（W1 在 Θ=10 有 5 项）。xscan（衬衫×裤子/×皮肤，xstat 口径）：W1 在 h108 Σ+19（深屈 f150/L135 +6..+10），abd −10，sns −61，皮肤全同。注意：同一命令重复调用会返回缓存结果，续跑命令要加不同标记
06:00:24Z 右下摆尖点：两类参数都失败即停（freeze 族 pfPad 0/6/10 mm、pfRamp 15/20/30 mm；hemW 族 30/40/50 mm × lc 0.15/0.2/0.25），侧腰 ≤14/11 与下摆 R ≤8 不能同时满足（out/grid.txt），保留 w3a 静止网格
06:03:28Z 发现：xscan 衬衫×裤子计数对亚微米扰动敏感（衬衫塞进裤腰处共面/重合三角形）：w=1 时与现网顶点差 0.6 nm，单姿势计数仍差 +4..+6 → 该指标单姿势 ±6 内为噪声。morph 值改用 mbits 24（w2c 仅脊柱、w2d 脊柱+大腿深屈 h0 75 g0.25），撤销残差 9e-10 绑定单位
06:14:05Z w2d 选定方向（脊柱 + 大腿深屈 h0 75°/g 0.25）：xscan 衬衫×皮肤 全同；衬衫×裤子 STAND −1、sns +12（w=1 几何同现网，噪声）、h108 −24（W1 是 +19）、abd +9，单姿势最大 +4 ≤ 噪声 ±6（qa/xcmp-w2d.txt）。开始 w2d 官方回归扫描
06:26:00Z [续跑 子代理2] 从日志外文件恢复上一子代理未记的步骤：qa/regress-w2d.txt（06:18，sns111/h108 54/abd 50 变差 0）、site 已接 corrW（jointfix.js ec8ec8bc，jointcorr-waist.js fb945df9）、qa/pagecheck-w2d.txt（06:22，corrW 页面=CPU Δ0，corrS 同）、out/S-base.json（06:23 肩 S 扫描 base 完成；S-w2d 未出 → 崩溃点）。w2d.glb 9e28f182
06:29:13Z 肩 S 姿势集 211：base 续扫补齐（崩溃时只到 75）；w2d 扫完；qa/scmp-w2d.txt：ShL/ShR/Nk/Lu/Th 全项逐值相同 211/211，变差 0
06:31:10Z 重放顺序核对（S3 用 shoulder-s3/build/a6.glb 只读拷到 build/replay/）：顺序A merge-s2→s3-corr→w-build(params-w1)→w2-corr(ref=S3输出) 产物 s3a6-w1-w2d.glb：静止位置/法线、0–125 槽、corrW 槽与 w2d 逐字节同，S3 槽与 a6 逐字节同（tools/rpcmp.mjs mismatches 0）。顺序B w2d→s3-corr：S3 皮肤槽同，衬衫槽 623 顶点差 ≤1.08 mm（S3 目标=X_ref−X 当前，含 W1 静止改形；重叠 592 顶点，tools/ovl-s3.mjs）→ 规定重放顺序 A
06:32:11Z 页面核对 base（merge-s2/site）脊柱姿势：皮肤 prim0 minusREST 51.343/13.176/6.192 mm 与 w2d 逐值相同 → 既有 toon 静止偏移随脊柱旋转的口径伪差，非 W2；衬衫 prim1 页面−CPU 0（qa/pagecheck-base-spine.txt）
06:33:06Z 发现：GLTFLoader（vendor）对同图元缺 NORMAL 的 morph 槽用底法线 attribute 本身充当增量（相对 morph）→ 衬衫 prim1 因 corrW 带 NORMAL 而启用法线 morph 后，corrS 12 槽在 GPU 上各加 w·n（方向不变，只放大），使 corrW 的法线增量被稀释为 1/(1+Σw_S)（站姿/弯腰手臂垂放 Σw_S≈2 → 1/3）。位置不受影响、CPU 不算法线。修：jointfix 切段后把「等于底法线 attribute 本身」的法线 morph 换成全零（只 GPU、只影响此前错误的法线），快照 snap/jointfix-w2d-ec8ec8bc.js
06:34:58Z jointfix 修好 dee936f7（site/ 与 site-full/ 同）：页面衬衫几何 13 法线 morph：修前 底法线本身 12 / 非零 1（qa/nrmcheck-w2d-prefix.txt），修后 全零 12 / 非零 1（qa/nrmcheck-w2d-fix.txt），控制台报错 0
06:36:20Z pagecheck 修后复跑 11 姿势：与修前逐行相同（qa/pagecheck-w2d-fix.txt）
06:36:53Z 站姿（qa/stand-w2d.txt，w2d 站姿蒙皮与 w1s2 逐字节同）：侧腰 1.035–1.19 正面 20.8/17.5→13.8/10.7、转25° 7.7/9.6→6.4/5.1、反向 11.0/7.8→6.9/7.0；下摆 0.995–1.035 正面 15.9/7.0→16.0/11.9、转25° 7.2/6.3→8.2/11.1、反向 12.6/6.1→10.9/8.4（右下摆尖点 = 已知未解）。原 10 项全回现网值 ±2（qa/ten-items-w2d.txt）
06:39:29Z 对比图 qa/compare-waist-w2.png（tools/shots-w2.mjs + sheet-w2.mjs；现网 merge-s2/site vs site-full；站姿正面/转25° 肩→胯 + SF-min-min/SF-max/SL25/ST30 四个弯腰姿势；两边控制台报错 0）
06:44:07Z 斜坡集 Θ=4/7/10 w2d 变差 0（qa/ramp-w2d.txt）；静止网格核对 qa/chkrest-w2d.txt（只衬衫 6571 顶点、其他图元 0；与 corrS 尾部重叠 283 同步骤1）。打包 final/（glb 9e28f182、jointfix dee936f7、jointcorr-waist fb945df9、builder、params、对比图、README、MD5SUMS）。完成
```
