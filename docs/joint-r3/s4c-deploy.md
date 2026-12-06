# s4c-deploy

> 部位：shoulder｜状态：停止（full D4 两次崩），后经对照判环境竞态｜部署：—（并入 d9275ad2）
> 摘要：s4c 单独部署尝试 + A/B 对照
> 脚本与参数：`tools/joint/shoulder/s4c-deploy/`（数据与候选 glb 在 Drive 存档，见 `docs/ARTIFACTS.md`）
> 以下为原版本目录 README / REPORT / progress 原文汇总（沙箱绝对路径已换成 `$PS_*` 环境变量名）。


---

## 原文：README.md

### s4c-deploy：肩 s4c（corrSF 2 槽）上 joint 预览——**已停，未部署**（2026-12-06）

#### 构成
- site/ = merge-a5f2/site（线上 6bd86583）复制，只换 2 项（out/site-diff.txt，diff -rq 仅两行）：
  - model/coach-v6j.glb → 2fb5df8421d047b781dcf6d1562c55cc（10,418,640 B）
  - jointfix.js → d118a0717c35163339f7c93cab39f4ab
- 重放 builder 一次：`shoulder-s4/tools/s4-corr.mjs build/base-1ec689a1.glb s4c/params.json` → build/s4c-replay.glb md5 2fb5df84 ✓（offset 198、2 槽、origViewMismatch 0、knotPosErr 0.008 mm）

#### 页面 = CPU（qa/pagecheck.txt、对比表 qa/pagecheck-cmp.txt，39 姿势）
- merge-a5f2 的 31 姿势（含 STAND、S-z-67×3、S-x0-y-135-z0、kaige-airchair）+ shoulder-s4 的 8 个（S×3、scap cross×2、ga×2、S-KAIGE）。S-KAIGE 与 qa/user-poses/kaige-crossarm-back-2026-12-05.txt 解码的 q 完全一致。
- 各图元 minusREST 与底版（merge-a5f2/qa/pagecheck.txt、shoulder-s4/qa/pagecheck-site-base.txt）逐值相同（0 处不同）：衬衫/裤/prim4 全 0，例外 S-x0-y-135-z0 0.001 mm、S-KAIGE 0.023 mm、airchair 衬衫 0.034 mm，都是底版同值；皮肤 prim0 屈体姿势 13–57 mm 是 toon 静止偏移，同底版。
- XG 组 + corrS 权重 cpu−page 最大 1.4e-16；corrSF 非零的 8 个姿势 cpu−page 0。errs []。

#### 测试（qa/tests/，qa/tests-r2/）
- full：**两次都在 D4 撤销 toast 点击超时 CRASH**（10 项 0 挂）。第 1 次起跑 load 0.59/1.49/2.29；第 2 次 0.03/0.96/1.70。按规则停。
- jointr3 17/17；jointr1 13 过 1 挂（只挂 12 根辅助骨）；smoke errs 0；jointfab 18/18；side1 12/0；side2 4/0。
- heap（第 1 次，非空闲重测）：/ 峰 49.2 MB、终 8.1 MB（上版 36.1/8.0）；morph 244（skin 74 / shirt 86 / pants 84）；v5 71.2/8.0；v3r3 10.0/7.2（1 个 404，底版同）；?ssol=0 54.5/7.0；errs 0。空闲下的新/底版对照重测没跑（停了）。

#### 未做
- 部署、回读、deploy-MD5SUMS、对比图（build/jobs-compare.json 已备好 7 个机位）、git。

#### 对照诊断（2026-12-06 03:48–04:26 CST，qa/ab/，tools/ab.sh、abheap.sh、heapdef.mjs）——**仍未部署**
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


---

## progress 结尾（progress.txt，共 35 行，末 25 行）

```
19:47:48Z 按「同一问题第二次失败即停」停止：full 第 2 次（起跑 load 0.03 0.96 1.70）又在 D3 后 D4 click #toast button「撤销」30 s 超时 CRASH（10 项 0 挂）。已停 rerun.sh（heap 重测未跑）。未部署、未出对比图、未提交、未推送；无本任务进程残留
19:48:46Z 对照诊断开始（tools/ab.sh → qa/ab/），pid 见 qa/ab.pid
19:50:44Z ab full#1 base start load 0.45 1.13 1.60
19:54:39Z ab full#1 base end SUMMARY 10 tests, 0 fail [] CRASH
19:56:24Z ab full#2 s4c start load 0.42 1.29 1.59
20:00:22Z ab full#2 s4c end SUMMARY 10 tests, 0 fail [] CRASH
20:02:07Z ab full#3 base start load 0.39 1.31 1.58
20:06:04Z ab full#3 base end SUMMARY 10 tests, 0 fail [] CRASH
20:07:49Z ab full#4 s4c start load 0.47 1.43 1.61
20:11:44Z ab full#4 s4c end SUMMARY 10 tests, 0 fail [] CRASH
20:12:15Z full 对照按任务定量各 2 次（#1–#4）已完成，停掉多排的 #5–#8（未开跑）；开始 heap 对照 tools/abheap.sh
20:13:30Z ab heap#1 base start load 0.49 1.36 1.58
20:14:27Z ab heap#1 base end "heapPeakMB":42,"heapFinalMB":8.1
20:15:42Z ab heap#2 s4c start load 0.48 1.20 1.50
20:16:43Z ab heap#2 s4c end "heapPeakMB":50.9,"heapFinalMB":17.4
20:17:58Z ab heap#3 base start load 0.47 1.09 1.43
20:18:52Z ab heap#3 base end "heapPeakMB":40.7,"heapFinalMB":8.1
20:20:07Z ab heap#4 s4c start load 0.39 0.95 1.34
20:21:02Z ab heap#4 s4c end "heapPeakMB":37.4,"heapFinalMB":7.7
20:22:17Z ab heap#5 base start load 0.48 0.90 1.28
20:23:14Z ab heap#5 base end "heapPeakMB":38.9,"heapFinalMB":8.1
20:24:44Z ab heap#6 s4c start load 0.41 0.84 1.20
20:25:37Z ab heap#6 s4c end "heapPeakMB":43.3,"heapFinalMB":9.9
20:25:37Z ab heap ALLDONE
20:26:20Z 对照完：full 上版 2/2、s4c 2/2 都在 D4 崩（D2→D3 均 ~40.7 s）；heap 中位峰 上版 40.7 / s4c 43.3（差 2.6）。崩溃非 s4c 引起，但 s4c 无一次 43/44 → 按规则未部署，未出对比图；无本任务进程残留
```
