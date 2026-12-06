# merge-sk2h

> 部位：merge｜状态：已部署 → 过程版｜部署：bc7e629a（#35）
> 摘要：s1a + k2b + h1 a18 合并部署
> 脚本与参数：`tools/joint/merge/merge-sk2h/`（数据与候选 glb 在 Drive 存档，见 `docs/ARTIFACTS.md`）
> 以下为原版本目录 README / REPORT / progress 原文汇总（沙箱绝对路径已换成 `$PS_*` 环境变量名）。


---

## progress 结尾（progress.txt，共 25 行，末 25 行）

```
18:26:13Z 开始 merge-sk2h；沙箱空闲 load<1
步骤1 完成：glb 9759bb7e14df7000e031c17db4132028（6252440 B），c2bf6303 + h1-build a18；corrA prim2 offset 84 n30（槽 84–113），其他 prim 新槽为无 bufferView 的全零 accessor（与原 corrK 槽同形）；原 BIN 前缀逐字节同、原 accessors/bufferViews/nodes/skins/materials/原 84 targets 全同、jointFix 只增 corrA。jointfix a962d6ff、jointcorr-hipabd 941f2da3（hip-h1/tools/h1-build.mjs = h1-final 同 md5 93f8a257；h1-final/tools 下直接跑缺 ../lib，用 hip-h1 根目录跑）
18:31:46Z 扫描 abdg base 完成 149/149
18:36:11Z 扫描 abdg new 完成 149/149
18:37:07Z abd 组：变差 0；D 均 24.6→6.1 最大 46.1→32.3；airchair 41.9/41.9→13.7/13.9；fold 均 7.2→6.6；与 h1 a18 逐项相同（D、isect/local/fold/xs 全同）
18:39:49Z 扫描 h108g base 完成 108/108
18:43:27Z 扫描 h108g new 完成 108/108
18:43:45Z 扫描 fitg base 完成 8/8
18:44:03Z 扫描 fitg new 完成 8/8
18:44:39Z h108 变差 0（D 均 25.9→18.5 最大 50.0→49.1，fold 均 19.8→19.6）；fit 变差 0（D 13.9→13.0）；均与 h1 a18 逐项相同
18:44:48Z 扫描 offg base 完成 24/24
18:45:33Z 扫描 offg new 完成 24/24
18:46:01Z regress 完成
18:46:01Z 扫描全部完成
18:47:17Z off-grid 变差 0（D 29.3→16.2 最大 32.8→27.7）；regress（底 c2bf6303）：非髋组 S1+S2/W1/W2-W4/W5/elbow/knee 110/squat 26 顶点差 0、corrA 权重 0 → k2b 结果不变；髋区 30 cm 外变化顶点 0；骨位置差 0；regress 输出与 h1 regress-a18 逐字相同。步骤2 通过
18:47:24Z 步骤3 开始浏览器全套（tools/run.sh，单浏览器顺序）
18:54:48Z heap 完成；jointr3 17/17 ALL PASS（corrA 30 运行时加载）
18:58:52Z jointr1 13/1（只挂 12 根辅助骨基线项）
19:15:29Z smoke 0 错；jointfab 18/18（14.6 min，无超时）
19:17:28Z side 12/0 + 4/0；full 开始
19:28:59Z 续跑：full PID 11830 仍在跑（R1 已过，35 项 PASS 至今），等待自然结束
19:32:39Z full 结束：SUMMARY 44 tests, 1 fail [T2 hover tip] → 43/44 符合；步骤3 通过。heap: / 峰 48.2 MB 终 8.2 MB；v5 63.3/6.9；v3r3 9.9/7.2（1 个 404，与 merge-sk2 基线同）；ssol=0 37.5/7.0
19:33:45Z 步骤2 完成：glb/jointfix/jointcorr-hipabd 拷入仓库 md5 核对一致，site 与 merge-sk2h/site 无差异；CHANGELOG #35 + VERSIONS sk2h 行；提交 c120ad2 推 origin model-joint-r1（9300cd3..c120ad2）
19:34:16Z 步骤3 部署 bc7e629a（joint，latest_stage deploy success）；58 个可读文件 md5 回读一致、_headers 生效 x-robots-tag noindex, nofollow；deploy-MD5SUMS 59 行
19:34:30Z 文档补号提交 df708c3 已推；versions/VERSIONS.md 追加 h1-final、merge-sk2h 两行。任务完成
```
