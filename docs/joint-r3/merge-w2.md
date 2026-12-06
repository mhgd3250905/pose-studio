# merge-w2

> 部位：merge｜状态：合并过程目录｜部署：—
> 摘要：w-build → w2-corr 合并中间稿
> 脚本与参数：`tools/joint/merge/merge-w2/`（数据与候选 glb 在 Drive 存档，见 `docs/ARTIFACTS.md`）
> 以下为原版本目录 README / REPORT / progress 原文汇总（沙箱绝对路径已换成 `$PS_*` 环境变量名）。


---

## progress 结尾（progress.txt，共 16 行，末 25 行）

```
06:45:19Z 开始 merge-w2；fetch 后 HEAD=origin/model-joint-r1=67f157a。仓库 site 与 merge-s2/site（ec51e7bf）无差异；W2 jointfix 为 4933a877 上纯扩展（import corrWeightsW、GROUPS 加 corrW、法线槽置零、info/return 加 corrW），jointcorr-waist.js 经 jointfix import 加载，index 无需改。三文件已拷入并复制到 merge-w2/site。步骤1 通过
06:45:27Z 步骤2 开始浏览器全套（tools/run.sh，runner PID 23814）
06:50:34Z heap 完成：/ 峰 47.2 MB 终 7.6 MB（s2 41.9/16.6，sk2h 48.2/8.2；单次取样）；v5 73.3/6.6；v3r3 8.0/7.0（1 个 404，同基线）；ssol=0 51.1/7.2；默认页 morph 139（皮肤 42、上衣 13 = 12+corrW 1、裤子 84）；errs 0
06:56:19Z jointr3 17/17 ALL PASS（运行时 corrW 已加载）
07:01:50Z jointr1 13/1（只挂 12 根辅助骨基线项，与 s2 逐项同集）；smoke 0 错
07:27:35Z jointfab 18/18（24.4 min，期间 shoulder-s3 另有浏览器并行致慢，无超时）
07:31:27Z side1 12/0；side2 CRASH（N12 前 waitForSelector 10 s 超时：模态框 input 已解析为可见但未等到，shoulder-s3 浏览器并行、负载 ~6）→ 记为超时类，full 跑完后空闲时单独重跑一次
07:35:30Z full 首跑 CRASH（D3 后 click #toast button「撤销」30 s 超时，元素可见稳定但点击未完成）；跑完 10 项 0 fail。side2+full 已于空闲时（load 2.6）单独重跑一次（tools/rerun.sh）
07:38:55Z side2 重跑 4/0（通过）→ side 12+4 达基线
07:43:57Z full 重跑仍 CRASH（同点：D3 后 click #toast button 30 s 超时，10 项 0 fail）→ 同一问题第二次失败，停：不提交、不部署。另跑对照：同脚本测现网 merge-s2/site（只读），判断是否 W2 引起
07:54:37Z 对照 full@merge-s2/site（现网，只读，站点 md5 复核未变）：D4 撤销通过（W2 两次都挂在此）；但在 23 项后 N 段 click [data-ex=sheet] 30 s 超时 CRASH（23 项 0 fail）——说明当前负载下 full 本身不稳；W2 两次同点挂。诊断：toast 带操作 6 s 自动隐藏，隐藏后 pointer-events:none → 日志「canvas intercepts pointer events」= 点击时 toast 已过期，即 D3 断言到点击 >6 s（页面慢）。接着测帧间隔对照
08:00:21Z 帧间隔对照（tools/fps.mjs，默认页 8 s rAF，交替两轮）：s2 中位 650/1283 ms，w2 650/1217 ms，随负载（shoulder-s3 浏览器并行，load 1.9–4.7）变化，同负载下 W2 与 s2 无明显差异 → D4 挂更像环境慢（帧 ~1.2 s 时 toast 6 s 窗口不够），但同一问题已两次失败，按规则停：未提交、未推送、未部署；仓库工作区已还原到 67f157a（W2 三文件在 merge-w2/site/ 留存，续跑时重新拷入）。无本任务进程残留
08:12:23Z 续跑：shoulder-s3 done.log=DONE，chrome 0，load 3.17 3.25 3.27；开始 rerun.sh side2 full（第 3 次 full）
08:18:24Z full 第 1 次（本轮）CRASH：D3 后 click #toast button「撤销」30 s 超时（canvas intercepts pointer events，10 项 0 fail），side2 4/0 通过；当时 load 3.17 3.25 3.26，nproc 2，chrome 仅本测试，另有 shoulder-s3r CPU node 进程 ~100%。按规则再试一次
08:20:09Z full 第 2 次（本轮）开始，load 2.06 2.74 3.07，node 进程 1
08:24:08Z full 第 2 次（本轮）仍 CRASH，同点：D3 PASS 后 click #toast button「撤销」30 s 超时（canvas intercepts pointer events），10 项 0 fail；load 2.60 2.83 3.04（2 核，shoulder-s3r 并行 CPU node ~100%）。W2 在 D4 累计 4 次同点失败（s2 对照在同类负载下 D4 通过）。按规则停：未拷入仓库、未提交、未推送、未部署；仓库仍 67f157a 干净；无本任务进程残留。未写 DEPLOYED
```
