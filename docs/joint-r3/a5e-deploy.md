# a5e-deploy

> 部位：armpit｜状态：失败停止（未部署）｜部署：—
> 摘要：a5e 单独部署：full/jointfab 同一问题第二次失败即停，后并入 merge-a5f2
> 脚本与参数：`tools/joint/armpit/a5e-deploy/`（数据与候选 glb 在 Drive 存档，见 `docs/ARTIFACTS.md`）
> 以下为原版本目录 README / REPORT / progress 原文汇总（沙箱绝对路径已换成 `$PS_*` 环境变量名）。


---

## 原文：README.md

### a5e-deploy（2026-12-05，未部署：full/jointfab 同一问题第二次失败即停）
site = seam-shoe-deploy/site（4015cf3c）只换 model/coach-v6j.glb → d178ef0b、jointfix.js → 8bac7914（diff -rq 只两项；与 armpit-a5/site 一致）。
builder 重放：node armpit-a5/tools/sa-corr.mjs seam-shoe-deploy/site/model/coach-v6j.glb(098b646d) armpit-a5/a5e.json → d178ef0b ✓。
页面=CPU：qa/pagecheck.txt，19 姿势（seam-shoe 15 + STAND + S-x0-y{-45,0,25}-z-67），衬衫/裤 minusREST 0（kaige 衬衫 0.034 mm 同底版），corrSA cpu−page 0，errs []。
测试（qa/tests/）：heap / 43.5→8.8 MB、morph 219；jointr3 17/17；jointr1 13/1（12 根辅助骨）；smoke errs 0；side1 12/0；side2 首轮 CRASH、重跑 4/0；
full 两次都在 D4 撤销 toast 点击超时 CRASH（10 项 0 挂）；jointfab 两次都在开局 isVisible('#modal') 30 s 超时 CRASH（0 项）。两轮负载都 ~3–4.3（spine-f2 子任务 CPU 占用），未能空闲重跑。
续跑：等全机空闲后 `tools/run.sh full jointfab`，过基线再部署（步骤见上级任务）；对比图任务 build/jobs-compare.json + tools/pshots.mjs 已备好未跑。


---

## progress 结尾（progress.txt，共 13 行，末 25 行）

```
14:37:56Z 开始 a5e-deploy；site 复制自 seam-shoe-deploy/site（4015cf3c）
14:38:04Z 步骤1 builder 重放 sa-corr(098b646d,a5e.json)=d178ef0b ✓；site 仅换 glb/jointfix（diff 只两项）
14:40:54Z 步骤2 pagecheck 运行中（tools/pc.sh → qa/pagecheck.txt，19 姿势含 STAND 与 3 个 S-z-67）；测试脚本 tools/run.sh 就绪
14:42:39Z 步骤2 pagecheck 完成：19 姿势 shirt prim1/pants prim2 page−CPU minusREST 0（kaige prim1 0.034 mm 与底版同值）；corrSA 权重 cpu−page 0（STAND 0.999/0.999）；errs []
14:42:39Z 步骤3 测试开始 run.sh pid 10043
14:43:26Z 对比图任务准备：build/jobs-compare.json（站姿/交叉内收=audit-a1 crossarm 叠 bboy-stand），tools/pshots.mjs，端口 8974/8975，测试跑完后再出
14:51:14Z full 第 1 次：D4 撤销 toast 点击超时 CRASH（10 项 0 挂，负载 3.8，另一子任务 CPU 重），属已知竞态；其余项继续，套件末尾在空闲时重跑 full 一次
14:59:05Z heap 完成：/ 峰 43.5 终 8.8 MB（上版 44.8/8.1），morph 219（上衣 63 = 61+corrSA 2），errs 0；v5 66.2/6.9；v3r3 8.7/7.0（404 同底版）；?ssol=0 49.7/7.5 errs 0
15:07:03Z jointr3 17/17 ALL PASS
15:15:00Z jointr1 13 过 1 挂（只挂 12 根辅助骨）
15:16:56Z jointfab 第 1 次：开局 page.isVisible('#modal') 30 s 超时 CRASH（0 项，负载 ~4），待空闲重跑
15:23:04Z 首轮完成：smoke errs 0；side1 12/0；side2 第 1 次 CRASH（waitForSelector 10 s 超时，负载 ~3.9）；heap 见上。重跑 full、jointfab、side2（首轮日志改名 *-run1.log）
15:33:11Z 重跑：side2 4/0 ✓；full 第 2 次又在 D4 撤销 toast 点击超时 CRASH（10 项 0 挂，负载 2.3→4.3，另一子任务 CPU 未停，非空闲）；jointfab 第 2 次又开局 isVisible('#modal') 30 s 超时 CRASH。按「同一问题第二次失败即停」停止：未部署、未出对比图。无本任务进程残留
```
