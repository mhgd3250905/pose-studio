# s4c-deploy：肩 s4c（corrSF 2 槽）上 joint 预览——**已停，未部署**（2026-12-06）

## 构成
- site/ = merge-a5f2/site（线上 6bd86583）复制，只换 2 项（out/site-diff.txt，diff -rq 仅两行）：
  - model/coach-v6j.glb → 2fb5df8421d047b781dcf6d1562c55cc（10,418,640 B）
  - jointfix.js → d118a0717c35163339f7c93cab39f4ab
- 重放 builder 一次：`shoulder-s4/tools/s4-corr.mjs build/base-1ec689a1.glb s4c/params.json` → build/s4c-replay.glb md5 2fb5df84 ✓（offset 198、2 槽、origViewMismatch 0、knotPosErr 0.008 mm）

## 页面 = CPU（qa/pagecheck.txt、对比表 qa/pagecheck-cmp.txt，39 姿势）
- merge-a5f2 的 31 姿势（含 STAND、S-z-67×3、S-x0-y-135-z0、kaige-airchair）+ shoulder-s4 的 8 个（S×3、scap cross×2、ga×2、S-KAIGE）。S-KAIGE 与 qa/user-poses/kaige-crossarm-back-2026-12-05.txt 解码的 q 完全一致。
- 各图元 minusREST 与底版（merge-a5f2/qa/pagecheck.txt、shoulder-s4/qa/pagecheck-site-base.txt）逐值相同（0 处不同）：衬衫/裤/prim4 全 0，例外 S-x0-y-135-z0 0.001 mm、S-KAIGE 0.023 mm、airchair 衬衫 0.034 mm，都是底版同值；皮肤 prim0 屈体姿势 13–57 mm 是 toon 静止偏移，同底版。
- XG 组 + corrS 权重 cpu−page 最大 1.4e-16；corrSF 非零的 8 个姿势 cpu−page 0。errs []。

## 测试（qa/tests/，qa/tests-r2/）
- full：**两次都在 D4 撤销 toast 点击超时 CRASH**（10 项 0 挂）。第 1 次起跑 load 0.59/1.49/2.29；第 2 次 0.03/0.96/1.70。按规则停。
- jointr3 17/17；jointr1 13 过 1 挂（只挂 12 根辅助骨）；smoke errs 0；jointfab 18/18；side1 12/0；side2 4/0。
- heap（第 1 次，非空闲重测）：/ 峰 49.2 MB、终 8.1 MB（上版 36.1/8.0）；morph 244（skin 74 / shirt 86 / pants 84）；v5 71.2/8.0；v3r3 10.0/7.2（1 个 404，底版同）；?ssol=0 54.5/7.0；errs 0。空闲下的新/底版对照重测没跑（停了）。

## 未做
- 部署、回读、deploy-MD5SUMS、对比图（build/jobs-compare.json 已备好 7 个机位）、git。

## 对照诊断（2026-12-06 03:48–04:26 CST，qa/ab/，tools/ab.sh、abheap.sh、heapdef.mjs）——**仍未部署**
空闲起跑（load1<0.5），单浏览器端口 8971，交替：
| # | 站点 | 起跑 load | 结果 | D2→D3 | D3→崩 |
|---|---|---|---|---|---|
| 1 | 上版 6bd86583（merge-a5f2/site） | 0.45 | 10 项 0 挂 CRASH @D4 | 40.8 s | 30.0 s |
| 2 | s4c | 0.42 | 同上 CRASH @D4 | 40.5 s | 30.0 s |
| 3 | 上版 | 0.39 | CRASH @D4 | 40.8 s | 30.0 s |
| 4 | s4c | 0.47 | CRASH @D4 | 40.7 s | 30.0 s |
→ D4 崩溃上版也 2/2，与 s4c 2/2 相同，耗时逐秒一致：**不是 s4c 引起**，是本机环境/测试时序（D3 用 ~41 s，撤销 toast 6 s 即收起，canvas 接管指针）。
默认页 / 堆（峰/终 MB）：上版 42.0/8.1、40.7/8.1、38.9/8.1 → 中位 40.7/8.1；s4c 50.9/17.4、37.4/7.7、43.3/9.9 → 中位 43.3/9.9。峰差 +2.6 MB（≤5）；早先 49.2 vs 36.1 属单次 GC 时机噪声。morph 240→244（+4 = corrSF 2 槽 ×2 网格，符合预期）。
判定：环境问题成立，但「s4c 至少一次 full 43/44」无法满足（上版此刻也过不了 D4，D5 之后 34 项两版都没跑到）→ 按规则不部署。
