# merge-s3w2：S3r + W2 合并候选（2026-12-05）
站点 site/（= merge-s2 站点 + 下列 4 文件）：model/coach-v6j.glb 38a9564d、jointfix.js 221716d3（S3r 8bd9d4cb 与 waist-w2 dee936f7 手工合并）、jointcorr-scap.js a55eca67（S3r）、jointcorr-waist.js fb945df9（W2，原样）。

## 重放（tools/build.sh，两次逐字节一致 build/r1 = build/r2）
merge-s2 5372cac0 → shoulder-s3/tools/s3-corr.mjs params-s3ra (1-s3a 93e3128c) → s3-corr params-s3rb (2-s3b f546cccc) → s3-fade 270 90 (3-s3r b13ae8cc = S3r 单独产物)
→ waist-w2/tools/w-build.mjs final/params-w1.json (4-w1 565b6301) → waist-w2/tools/w2-corr.mjs <4-w1> <3-s3r> final/params-w2d.json (5-merged 38a9564d)
槽位：0–125 现网，126–143 corrS3，144–155 corrP，156 corrW。

## jointfix 合并
以 S3r jointfix 为底，并入 W2 的 import corrWeightsW、GROUPS 末尾加 corrW（prim1）、info/return 加 corrW。「缺 NORMAL 槽法线换全零」两边逐字相同，只保留一份（安装时一次性执行，不是每帧）。

## 核对
- tools/w2-rpcmp.mjs：静止 POSITION/NORMAL、0–125 槽、corrW 槽与 waist-w2 final 9e28f182 相同；S3 槽与 S3r 相同；mismatches 0（qa/rpcmp.txt）
- W2 部分：站姿全图元与 w2d 差 0（qa/stand-w2d-vs-m.txt）；腰侧/下摆站姿 13.8/10.7、6.4/5.1、6.9/7.0 | 16.0/11.9、8.2/11.1、10.9/8.4（= waist-w2 报告，qa/stand-w2-m.txt）；sns111/h108 54/abd 50 与 w2d 逐均值相同、变差 0（qa/w2regress-*.txt）
- S3 部分：scap/sns/ga/kaige/fit 逐姿势与 S3r 相同；ca 开哥交叉同（sideChestR 方向分量差 0.1 mm，该区下缘含 W1 改形顶点）；seam CPU 2.69/1.14、页面 1.92/1.94
- 页面 = CPU：26 姿势（含 W2 弯腰姿势）cpu−page 0，errs 0（qa/pagecheck-m.txt）
- 帧时/toast：见 ../qa/perf.jsonl、../qa/toastprobe.jsonl
