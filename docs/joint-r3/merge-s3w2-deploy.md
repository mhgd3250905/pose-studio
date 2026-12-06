# merge-s3w2-deploy

> 部位：merge｜状态：已部署 → 过程版｜部署：c99cbe3e（#37）
> 摘要：肩 S3 + 腰 W2 合并部署
> 脚本与参数：`tools/joint/merge/merge-s3w2-deploy/`（数据与候选 glb 在 Drive 存档，见 `docs/ARTIFACTS.md`）
> 以下为原版本目录 README / REPORT / progress 原文汇总（沙箱绝对路径已换成 `$PS_*` 环境变量名）。


---

## progress 结尾（progress.txt，共 11 行，末 25 行）

```
09:32:09Z 开始 merge-s3w2-deploy；fetch 后 HEAD=origin/model-joint-r1=67f157a，工作区仅未跟踪 node_modules（不提交）。候选 MD5SUMS 全部 OK；仓库 site 与候选只差 glb(38a9564d)/jointfix(221716d3)/新增 jointcorr-scap(a55eca67)/jointcorr-waist(fb945df9)，两新 js 经 jointfix import 加载，index 无需改。候选 site 复制到 merge-s3w2-deploy/site。步骤1 通过；机器空闲 load 0.20 0.06 0.02
09:49:43Z 步骤2：full 先跑（空闲机，load 0.20 起）：SUMMARY 44 tests 1 fail [T2 hover tip] → 43/44 = 基线；D4 撤销 PASS（一次跑完 17.2 min）。接着 heap→jointr3→jointr1→smoke→jointfab→side1→side2
09:52:31Z heap：/ 峰 47.4 MB 终 7.6 MB（s2 41.9/16.6，w2 47.2/7.6；单次取样）；v5 70.2/6.8；v3r3 9.6/9.7（1 个 404，同基线）；ssol=0 42.6/14.9；默认页 morph 199（皮肤 72 = 42+corrS3 18+corrP 12、上衣 43 = 13+30、裤子 84）；errs 0
09:58:28Z jointr3 17/17 ALL PASS
10:03:35Z jointr1 13/1（只挂「12 根辅助骨」基线项，与 s2 逐项同集）；smoke errs 0；jointfab 开始
10:20:15Z jointfab 18/18（16.4 min，无超时）；side1 开始
10:23:42Z side 12/0 + 4/0。步骤2 全部达基线（jointr3 17/17、jointr1 13/1、full 43/44 只挂 T2、smoke 0、jointfab 18/18、side 12+4），无本任务进程残留
10:24:02Z 步骤3：三文件+glb 拷入仓库（仓库 site 与 merge-s3w2-deploy/site 无差异）；CHANGELOG #37 + VERSIONS s3w2 行（s2 行改过程版）；git grep 脱敏仅 vendor meshopt 版权邮箱（既有第三方）；提交 17a4270 推 origin model-joint-r1（67f157a..17a4270）
10:24:39Z 步骤4 部署 c99cbe3e（joint，latest_stage deploy success，61 个文件、新传 4 个）；61 个可读文件 md5 回读一致（index.html 从 / 读），x-robots-tag noindex, nofollow 生效，robots.txt Disallow /；deploy-MD5SUMS 已写
10:24:50Z 文档补号提交 dcb2137 已推（17a4270..dcb2137）；versions/VERSIONS.md 追加 s3w2 行。步骤5 备份开始
10:26:08Z 步骤5 备份 $PS_WORK/backups/joint-r3-snapshot-20261205-1825.tar.zst（161,323,945 B，md5 5a6dbf15…，zstd -t OK；含 shoulder-s3、waist-w2（排除 build/perf/qa/raster/shots/node_modules/offload*）、audit-a1/REPORT.md+out、merge-s3w2-deploy（打包时点））上传 Drive 1TxIGxo7…，file id 1q2QOZQj4A1VjYB2GG-VtdIBGVHigKl8r，回读 md5Checksum/size 一致，仅 1 份。任务完成；无本任务进程残留
```
