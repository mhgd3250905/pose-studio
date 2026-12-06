# merge-a5f2

> 部位：merge｜状态：已部署 → 过程版｜部署：6bd86583（#39）
> 摘要：a5e + f2a-C 合并部署
> 脚本与参数：`tools/joint/merge/merge-a5f2/`（数据与候选 glb 在 Drive 存档，见 `docs/ARTIFACTS.md`）
> 以下为原版本目录 README / REPORT / progress 原文汇总（沙箱绝对路径已换成 `$PS_*` 环境变量名）。


---

## 原文：README.md

### merge-a5f2：腋下 a5e + 胸组 f2a-C 合并（2026-12-05/06，已部署 joint 预览 6bd86583；未提交、未推送）

#### 构成与重放
- 底版：现网 joint 4015cf3c 的 glb 098b646d（spine-f2/build/base-098b646d.glb）。
- 顺序（`tools/build.sh <tag>`）：
  1. `cd spine-f2 && node tools/sp-corr.mjs build/base-098b646d.glb f2a-C/params.json <f2aC.glb>` → 9f6e8d85（= f2a-C 单独版）
  2. `cd armpit-a5 && node tools/sa-corr.mjs <f2aC.glb> a5e.json <merge.glb>` → **1ec689a16c61e563a7c342de92f70a4d，10 357 644 B**
- 连跑两次（r1/r2）md5 相同。sa-corr 报告：wStand 0.99910/0.99909，1132 顶点、最大 4.719 mm，offset 196，standPosErr 1e-5 mm，weightMismatch 0。

#### 核对
- slotcmp（`tools/slotcmp2.mjs`，`out/slotcmp.txt`）：XG 组 corrS3/corrP/corrHS/corrST/corrSA。corrST 对 f2a-C、corrSA 对 a5e、其余组对两者，槽数据最大差全 0。jointFix cfg 除 corrSA offset 175→196 外全部相同。f2a-C 没有 corrSL，所以实际只有两个新组（ST、SA）。
- vdiff 对 a5e（非胸组，`out/vd-a5e-merge.log`）：站姿 1、h108、abd149、S420（211）、scap85、ga101、开哥 3、N151 全 0。
- 胸组集合对 f2a-C（同工具两边重跑）：sp42、sns111、seam、开哥 dscan、xs3 输出 json 逐字节相同。

#### 站点 site/
- 复制自 seam-shoe-deploy/site（4015cf3c）。diff -rq（`out/site-diff.txt`）共 3 项：
  - model/coach-v6j.glb → 1ec689a1
  - jointfix.js → e74106d4（= spine-f1/merge-a5f1 版：GROUPS 末尾依次 corrSL、corrST、corrSA，读全部组）
  - 新增 jointcorr-spine.js 87b534bd（由 jointfix import，index.html 不改，同 site-f2a-C）

#### 页面 = CPU（qa/pagecheck.txt，31 姿势）
- 姿势：a5e 19 个 + f2a-C pc 9 个 + ST 3 个 + SF 1 个，含 STAND、S-z-67×3、胸前屈 ST×6、SF×3、air chair。
- 衬衫 prim1 / 裤 prim2 页面−CPU（minusREST）全 0。kaige 衬衫 0.034 mm，底版同值。
- 皮肤 prim0：屈体姿势有 13–57 mm 偏移。这是 toon 改静止位置造成的，和 f2a-C、a5e 单独版日志逐值相同，不是新增。
- 各 XG 组权重 cpu−page 最大 1.4e-16。errs []。

#### 测试（qa/tests/，起跑 load 0.35）
- full 43/44，只挂 T2 hover；D4 通过。
- jointr3 17/17。
- jointr1 13 过 1 挂（只挂 12 根辅助骨）。
- smoke errs 0。
- jointfab 18/18。
- side1 12/0，side2 4/0。
- heap：/ 峰 36.1 MB，终 8.0 MB；morph 240（skin 72 / shirt 84 / pants 84，比 a5e 的 219 多 corrST 21）；errs 0。
  - v5：71.8 / 6.6。
  - v3r3：9.6 / 9.4，有 1 个 404，底版同样有。
  - ?ssol=0：47.8 / 7.6。

#### 部署
- 6bd86583-8bde-4858-8bf4-9cb448d2ec48：joint 分支，latest_stage deploy success，62 个文件，新传 3 个；别名 joint.pose-studio.pages.dev。
- 回读 62/62 md5 一致（qa/readback.txt）。x-robots-tag: noindex, nofollow；robots.txt Disallow /。清单见 deploy-MD5SUMS。

#### 对比图（旧 = 4015cf3c 站点 / 新 = 本站点，同机位，tools/pshots.mjs）
- `qa/compare-a5f2-armpit-stand.png`：左腋正面、左腋 25°、交叉内收背面 ×2、站姿全身、站姿上身。
- `qa/compare-a5f2-chest.png`：胸前屈 (35,30,20) 三分之四与背面，30° 侧面与三分之四。
- `qa/zoom-a5f2-chest35-y30-z20-{front3q,back}.png`
- 单张：qa/shots/{old,new}/
- 自审：
  - 腋前褶顶的双笔暗线收成单条。
  - 胸前屈腹侧和背面腋下的碎阴影比旧版少。
  - 交叉内收与旧版逐像素相同（corrSA 不起作用，脊柱为 0）。
  - 没有新的暗斑、断线或鼓包。30° 侧面手穿胸是姿势本身的问题，旧版同样有。

#### 入库清单：见上级回报


---

## progress 结尾（progress.txt，共 12 行，末 25 行）

```
15:46:45Z 开始 merge-a5f2（a5e + f2a-C）；lib/tools 复制自 spine-f1/merge-a5f1
15:47:41Z 步骤1 重放两次 merge md5 1ec689a1 相同（10357644 B）；slotcmp：corrST 对 f2aC、corrSA 对 a5e、其它组 最大差 0，cfg 仅 corrSA offset 175→196；站点建好 diff 3 项
15:49:05Z 步骤1 vdiff 对 a5e：stand/h108/abd149/S211/scap85/ga101/kaigeX3/N151 全 0；胸组 scans 运行中；步骤3 pagecheck 31 姿势启动
15:53:45Z 步骤3 pagecheck 31 姿势完成：衬衫/裤 minusREST 全 0（kaige 衬衫 0.034 同底版），皮肤 prim0 toon 静止偏移值与 f2a-C/a5e 单独版逐值相同；XG 权重 cpu−page 最大 1.4e-16；errs []
16:02:57Z 步骤1 胸组集合（同工具重跑）sp42/sns111/seam/kaige dscan/xs3 merge 与 f2a-C 逐字节相同
16:02:57Z 步骤4 测试开始，loadavg 0.35 1.15 1.84
16:20:59Z full 43/44 只挂 T2 hover（起跑 load 0.35），D4 通过
16:34:47Z heap / 峰 36.1 终 8.0 MB morph 240 errs 0；jointr3 17/17；jointr1 13/1（12 根辅助骨）；smoke errs 0；jointfab 运行中
16:51:44Z jointfab 18/18；side 运行中
16:54:44Z side1 12/0、side2 4/0；全部在基线。步骤5 部署 joint
16:55:32Z 步骤5 部署 6bd86583-8bde-4858-8bf4-9cb448d2ec48（joint，latest_stage deploy success，62 文件新传 3）；回读 62/62 一致；x-robots-tag noindex, nofollow；robots Disallow /；deploy-MD5SUMS 已写。步骤6 出对比图
16:57:47Z 步骤6 对比图 qa/compare-a5f2-{armpit-stand,chest}.png、zoom ×2，自审无新瑕疵；README/MD5SUMS/snap 写好。完成；无本任务进程残留（pgrep chrome 空）
```
