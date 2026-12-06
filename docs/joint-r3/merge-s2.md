# merge-s2

> 部位：merge｜状态：已部署 → 过程版｜部署：ec51e7bf（#36）
> 摘要：肩 S2 合并部署
> 脚本与参数：`tools/joint/merge/merge-s2/`（数据与候选 glb 在 Drive 存档，见 `docs/ARTIFACTS.md`）
> 以下为原版本目录 README / REPORT / progress 原文汇总（沙箱绝对路径已换成 `$PS_*` 环境变量名）。


---

## progress 结尾（progress.txt，共 12 行，末 25 行）

```
03:19:28Z 开始 merge-s2；fetch 后 HEAD=origin/model-joint-r1=df708c3。site-full 与仓库 site 只差 3 个文件（glb/jointfix/新 jointcorr-shoulder，经 jointfix import 引用，index 无需改）；仓库历史无 jointcorr-shoulder.js（无 s1b 残留）。三文件已拷入，md5 5372cac0/4933a877/08bd65af 一致；site 与 site-full 无差异。步骤1 通过
03:19:45Z 步骤2 开始浏览器全套（tools/run.sh，单浏览器顺序，端口仅 8960–8962；runner PID 29669）
03:22:16Z heap 完成：/ 峰 41.9 MB 终 16.6 MB（sk2h 48.2/8.2）；v5 65.1/7.4；v3r3 9.7/9.0（1 个 404，同基线）；ssol=0 45.2/16.3；默认页 morph 138（皮肤 42 = corrE 30 + corrS 12、上衣 12、裤子 84）
03:27:55Z jointr3 17/17 ALL PASS
03:31:18Z jointr1 13/1（只挂 12 根辅助骨基线项，与 sk2h 逐项一致）
03:33:11Z smoke 0 错
03:47:08Z jointfab 18/18（14.5 min，无超时）
03:50:04Z side 12/0 + 4/0；full 开始
04:04:53Z full 结束：SUMMARY 44 tests, 1 fail [T2 hover tip] → 43/44，与 sk2h 逐项同集；步骤2 通过，无浏览器进程残留
04:05:11Z 步骤3：CHANGELOG #36（仓库 + pose-studio/docs）+ VERSIONS s2 行（sk2h 改过程版）；git grep 脱敏无命中；提交 620d650 推 origin model-joint-r1（df708c3..620d650）
04:06:07Z 步骤4 部署 ec51e7bf（joint，latest_stage deploy success，上传 59 个文件、新传 3 个）；59 个可读文件 md5 回读一致（index.html 从 / 读），_headers 生效 x-robots-tag noindex, nofollow，robots.txt Disallow /；deploy-MD5SUMS 已写
04:06:20Z 文档补号提交 67f157a 已推（620d650..67f157a）；versions/VERSIONS.md 追加 s2 行。任务完成
```
