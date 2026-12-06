# seam-shoe-deploy

> 部位：merge｜状态：已部署 → 过程版｜部署：4015cf3c（#38）
> 摘要：腰缝 + 鞋口部署
> 脚本与参数：`tools/joint/merge/seam-shoe-deploy/`（数据与候选 glb 在 Drive 存档，见 `docs/ARTIFACTS.md`）
> 以下为原版本目录 README / REPORT / progress 原文汇总（沙箱绝对路径已换成 `$PS_*` 环境变量名）。


---

## progress 结尾（progress.txt，共 5 行，末 25 行）

```
11:39:45Z 开始 seam-shoe-deploy；site 复制自 seam-shoe/site（与 c99cbe3e 仅差 glb 098b646d / jointfix 90b1f83e / toon-r6 cbbf2f95）；等待 seam-shoe 测试 run.sh pid 9435 结束
12:10:18Z 步骤1 测试全达基线：full 43/44 只挂 T2；jointr3 17/17；jointr1 13/1（只挂 12 根辅助骨）；smoke errs 0；jointfab 18/18；side 12+4；ALLDONE、pid 9435 已退出。heap（端口 8960）：/ 峰 44.8 终 8.1 MB（上版 47.4/7.6），morph 217（上衣 61 = 43+corrHS 18），errs 0；v5 68.8/7.2；v3r3 9.5/9.1；?ssol=0 因我设 115 s 超时被截断未测
12:10:38Z 步骤2：fetch HEAD=origin=dcb2137；三文件拷入仓库（仓库 site 与 seam-shoe-deploy/site 无差异）；CHANGELOG #38 + 仓库 VERSIONS seamshoe 行（s3w2 改过程版）；git grep 脱敏仅 vendor meshopt 版权邮箱；提交 7f40d89 推 origin（dcb2137..7f40d89）。步骤3 部署开始
12:11:59Z 步骤3 部署 4015cf3c（4015cf3c-e788-49b7-85b8-215c49223819，joint，latest_stage deploy success，61 个文件、新传 3 个）；61 个可读文件 md5 回读一致（qa/readback.txt），x-robots-tag noindex, nofollow，robots.txt Disallow /；deploy-MD5SUMS 已写。文档补号提交 5a53c03 已推（7f40d89..5a53c03）；versions/VERSIONS.md 追加 seam-shoe 行。步骤4 备份开始
12:12:34Z 步骤4 备份 $PS_WORK/backups/joint-r3-snapshot-20261205-2012.tar.zst（45,235,725 B，md5 0468b7b2…，zstd -t OK，321 项；seam-shoe 排除 build/、qa/shots*、node_modules、offload*，snap 保留；含 seam-shoe-deploy（打包时点，不含本行））上传 Drive 1TxIGxo7…，file id 1ju74aaaaD2lgHLvwaIy__0lB0G1-Bnpq，回读 md5Checksum/size 一致，仅 1 份。任务完成；无本任务进程残留
```
