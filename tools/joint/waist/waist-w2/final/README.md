# waist-w2 最终候选（w2d，2026-12-05）
底版：现网 merge-s2 coach-v6j 5372cac0（含肩 S2 corrS）。产物：coach-v6j.glb 9e28f182、jointfix.js dee936f7（在 merge-s2 4933a877 上扩展）、新 jointcorr-waist.js fb945df9。
做法：W1 站姿腰侧静止网格（w3a，params-w1.json）+ 衬衫 prim1 追加 1 个 corrW morph 槽（offset = 输入已有槽数 126）：D = X_现网 − X_W1（含 NORMAL 增量，mbits 24），
权重 = tent([2,12], Θ)，Θ = α脊下 + α脊上 + 0.25·α躯干 + 0.25·max(0, α大腿L/R − 75°)（连续，站姿 Θ=0 → 等于 W1，Θ≥12° → 等于现网衬衫形状）。GPU/CPU 同函数（jointcorr-waist.js）。
jointfix 另修：GLTFLoader 对缺 NORMAL 的槽用底法线本身当相对增量 → 衬衫 corrS 12 槽法线 morph 换成全零（修前 corrW 法线增量被稀释到 1/(1+Σw_S)）。
重放（规定顺序 A）：merge-s2 → shoulder-s3/tools/s3-corr.mjs → waist-w2/tools/w-build.mjs <in> params-w1.json → waist-w2/tools/w2-corr.mjs <W1输出> <S3输出(=W1 之前)> params-w2d.json。
  顺序 A 下 W1/W2 数据与本 glb 逐字节同、S3 槽与 S3 单独产物逐字节同（tools/rpcmp.mjs）。顺序 B（先 W 后 S3）S3 衬衫槽 623 顶点差 ≤1.08 mm（S3 目标基于当前模型，含 W1 改形），不推荐。
数字见 ../progress.txt 与 ../qa/*.txt。
