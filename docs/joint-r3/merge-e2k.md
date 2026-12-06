# merge-e2k

> 部位：merge｜状态：待开哥定（未部署）｜部署：—
> 摘要：e2b + 膝 K1 合并候选 m1
> 脚本与参数：`tools/joint/merge/merge-e2k/`（数据与候选 glb 在 Drive 存档，见 `docs/ARTIFACTS.md`）
> 以下为原版本目录 README / REPORT / progress 原文汇总（沙箱绝对路径已换成 `$PS_*` 环境变量名）。


---

## 原文：README.md

### merge-e2k：肘 E2 e2b + 膝 K1 合并候选 m1（2026-12-04 23:2x CST，沙箱候选，未部署、未提交、未推送）

#### 结论
- 合并模型 `m1/site/model/coach-v6j.glb` md5 **08c05de87b2101924ec89883eb4eb7ef**（3,895,848 B = 3.90 MB；e2b 3.15 MB，k1b 4.02 MB，现网 wb3 3.09 MB）。
- 关节 66（wb3 54 + 上臂扭转辅助骨 6×2）；morph 54 槽：髋 corr 0–17（裤子）、肘 corrE 18–23（皮肤，6 个）、膝 corrK 24–53（裤子，30 个）。
- 肘修正数据/配置与 e2b 逐值相同，膝修正数据/配置与 k1b 逐值相同（只 offset 48→24），髋 corr 相同（`tools/mcmp.mjs`）。中间件 ua.glb = 3db0d36d、e2.glb = a99dd08b（与 e2b 快照逐字节相同）。

#### 构建（按 elbow-e2/README §5）
1. `node tools/ua-build.mjs ../wrist-wb/model/coach-v6j-wb3.glb build/ua.glb 6 0.1 0.9 12 90` → 3db0d36d ✓
2. `WA=1 WAMODE=sepa node tools/e1-build.mjs build/ua.glb params-e2b.json build/e2.glb` → a99dd08b ✓（offset 18，6 个）
3. `WA=1 WAMODE=sepa node tools/k1-build.mjs build/e2.glb params-k1.json build/m1.glb` → 08c05de8（offset 24，30 个；origViewMismatch 0）
- lib = elbow-e2/lib（glb.mjs 子节点平移累加 05719afa；rig.mjs r3c）+ knee 的 corrK 三处（import corrWeightsK、loadModel 读 corrK、skinAll 叠加 corrK）。
- jointfix.js 用 k1b 版 041cd529：e2b 的 jointfix 与 e1a 相同（ab6e5095），k1 版只多 corrK 段，offset 读 glb extras，无写死 48 → 无需再改。jointcorr.js 288bd782 不变；jointcorr-knee.js 23d09bca 新增；wristfix-r3.js 用 e2b r3c ad3b862e。

#### 验收（CPU，WA=1 WAMODE=sepa）
- 肘组 154（78 姿势×2 侧，`qa/elbow-m1.json` vs elbow-e2/qa/elbow-full.json）：3324 个数值叶子 **最大差 0**。
- 膝组 220（111 姿势，`qa/knee-m1.json` vs knee-k1/out/knee-k1b.json）：3464 个叶子 **最大差 0**。
- 回归 `qa/regress-m1.txt`（8 图元全部顶点；手臂区 = 有手臂骨权重；膝区 = 裤子离膝枢轴 ≤17 cm）：髋降采样 108、肩 S1+S2 108、常规 fit 8、W1 45、W2–W4 54、W5 84、开哥分享码：m1 vs e2b 膝区外 0；m1 vs k1b 手臂区外 0；m1 vs wb3 手臂∪膝区外 0；原 54 骨世界位置差 0。
  - 髋 108 / W1–W4：对 wb3、e2b、k1b 全部顶点差 0。
  - 开哥分享码：对 e2b 只膝区 5891 个变（最大 17.087 mm，= k1b 报告）；对 k1b 只手臂区 16717 个变（= 13243+3474，最大 7.217 mm，= e2b 报告）。
- 页面 = CPU（`qa/pagecheck-m1.txt`，无头 Chromium 1 个，端口 8965，swiftshader；比较「页面−CPU」相对 REST）：8 个姿势 X-e120-p-30、X-e150-p90、H2-f150-a-30、K-h0-k90-r0、K-h90-k135-r-30、K-h90-k150-r30、肘+膝组合 C(e135×φ−30 + 屈髋90×屈膝120×r15)：皮肤/手/衬衫/裤子 **0.000 mm**，手/前臂/上臂骨位置差 0。
  开哥分享码：裤子 0.000、手 0.000，**皮肤 44.587 mm、衬衫 0.010 mm**——与 e2b、e1a、wb3 的 pagecheck 读数逐位相同（既有差异，非本次合并引入；膝修正所在的裤子图元为 0）。
  页面 jointFix.info：corr 18、corrE 6、corrK 30（base 18）；上臂扭转骨 6/6；Skeleton 无 UpperArmTwist 名字；无页面报错。
- 未做：全套浏览器测试、出图、±180 连续性（wristfix 与 e2b 相同，沿用 e2b contcheck）。

#### 站点要换的文件（相对仓库 pose-studio model-joint-r1 @ 90eb2b5 当前站点 = wb3）
| 文件 | 现 md5 | 新 md5 |
|---|---|---|
| site/model/coach-v6j.glb | 76f60519… | 08c05de87b2101924ec89883eb4eb7ef |
| site/wristfix-r3.js | be2e2b85… | ad3b862e0f06c54c0530b7f16c447e0a |
| site/jointfix.js | 4492d215… | 041cd529a26c9db1ce83d441750c146a |
| site/jointcorr.js | 477101e7… | 288bd782aeb4ec644c6c29f7374e30fe |
| site/jointcorr-knee.js | （新增） | 23d09bca6ad34bb657caa43b1c3748f6 |
其余（app.js b41acd84、index.html 61d40eda 等）不变。完整站点副本 `site/`。

#### 加载内存估计（`tools/memest.mjs`）
- GLTFLoader 给 8 个图元每个 morph 槽分配 Float32 position：135,136 顶点 × 54 × 12 B ≈ **88 MB 临时**（wb3 18 槽 29 MB；e2b 24 槽 39 MB；k1b 78 槽 127 MB）。jointfix 安装后只留皮肤 6 + 裤子 48。
- 安装后 morph 纹理（vec4）：皮肤 25,861×6 + 裤子 39,501×48，×16 B ≈ **33 MB**（wb3 11 MB，e2b 14 MB，k1b 43 MB）。


---

## 原文：m1/README.md

### merge-e2k：肘 E2 e2b + 膝 K1 合并候选 m1（2026-12-04 23:2x CST，沙箱候选，未部署、未提交、未推送）

#### 结论
- 合并模型 `m1/site/model/coach-v6j.glb` md5 **08c05de87b2101924ec89883eb4eb7ef**（3,895,848 B = 3.90 MB；e2b 3.15 MB，k1b 4.02 MB，现网 wb3 3.09 MB）。
- 关节 66（wb3 54 + 上臂扭转辅助骨 6×2）；morph 54 槽：髋 corr 0–17（裤子）、肘 corrE 18–23（皮肤，6 个）、膝 corrK 24–53（裤子，30 个）。
- 肘修正数据/配置与 e2b 逐值相同，膝修正数据/配置与 k1b 逐值相同（只 offset 48→24），髋 corr 相同（`tools/mcmp.mjs`）。中间件 ua.glb = 3db0d36d、e2.glb = a99dd08b（与 e2b 快照逐字节相同）。

#### 构建（按 elbow-e2/README §5）
1. `node tools/ua-build.mjs ../wrist-wb/model/coach-v6j-wb3.glb build/ua.glb 6 0.1 0.9 12 90` → 3db0d36d ✓
2. `WA=1 WAMODE=sepa node tools/e1-build.mjs build/ua.glb params-e2b.json build/e2.glb` → a99dd08b ✓（offset 18，6 个）
3. `WA=1 WAMODE=sepa node tools/k1-build.mjs build/e2.glb params-k1.json build/m1.glb` → 08c05de8（offset 24，30 个；origViewMismatch 0）
- lib = elbow-e2/lib（glb.mjs 子节点平移累加 05719afa；rig.mjs r3c）+ knee 的 corrK 三处（import corrWeightsK、loadModel 读 corrK、skinAll 叠加 corrK）。
- jointfix.js 用 k1b 版 041cd529：e2b 的 jointfix 与 e1a 相同（ab6e5095），k1 版只多 corrK 段，offset 读 glb extras，无写死 48 → 无需再改。jointcorr.js 288bd782 不变；jointcorr-knee.js 23d09bca 新增；wristfix-r3.js 用 e2b r3c ad3b862e。

#### 验收（CPU，WA=1 WAMODE=sepa）
- 肘组 154（78 姿势×2 侧，`qa/elbow-m1.json` vs elbow-e2/qa/elbow-full.json）：3324 个数值叶子 **最大差 0**。
- 膝组 220（111 姿势，`qa/knee-m1.json` vs knee-k1/out/knee-k1b.json）：3464 个叶子 **最大差 0**。
- 回归 `qa/regress-m1.txt`（8 图元全部顶点；手臂区 = 有手臂骨权重；膝区 = 裤子离膝枢轴 ≤17 cm）：髋降采样 108、肩 S1+S2 108、常规 fit 8、W1 45、W2–W4 54、W5 84、开哥分享码：m1 vs e2b 膝区外 0；m1 vs k1b 手臂区外 0；m1 vs wb3 手臂∪膝区外 0；原 54 骨世界位置差 0。
  - 髋 108 / W1–W4：对 wb3、e2b、k1b 全部顶点差 0。
  - 开哥分享码：对 e2b 只膝区 5891 个变（最大 17.087 mm，= k1b 报告）；对 k1b 只手臂区 16717 个变（= 13243+3474，最大 7.217 mm，= e2b 报告）。
- 页面 = CPU（`qa/pagecheck-m1.txt`，无头 Chromium 1 个，端口 8965，swiftshader；比较「页面−CPU」相对 REST）：8 个姿势 X-e120-p-30、X-e150-p90、H2-f150-a-30、K-h0-k90-r0、K-h90-k135-r-30、K-h90-k150-r30、肘+膝组合 C(e135×φ−30 + 屈髋90×屈膝120×r15)：皮肤/手/衬衫/裤子 **0.000 mm**，手/前臂/上臂骨位置差 0。
  开哥分享码：裤子 0.000、手 0.000，**皮肤 44.587 mm、衬衫 0.010 mm**——与 e2b、e1a、wb3 的 pagecheck 读数逐位相同（既有差异，非本次合并引入；膝修正所在的裤子图元为 0）。
  页面 jointFix.info：corr 18、corrE 6、corrK 30（base 18）；上臂扭转骨 6/6；Skeleton 无 UpperArmTwist 名字；无页面报错。
- 未做：全套浏览器测试、出图、±180 连续性（wristfix 与 e2b 相同，沿用 e2b contcheck）。

#### 站点要换的文件（相对仓库 pose-studio model-joint-r1 @ 90eb2b5 当前站点 = wb3）
| 文件 | 现 md5 | 新 md5 |
|---|---|---|
| site/model/coach-v6j.glb | 76f60519… | 08c05de87b2101924ec89883eb4eb7ef |
| site/wristfix-r3.js | be2e2b85… | ad3b862e0f06c54c0530b7f16c447e0a |
| site/jointfix.js | 4492d215… | 041cd529a26c9db1ce83d441750c146a |
| site/jointcorr.js | 477101e7… | 288bd782aeb4ec644c6c29f7374e30fe |
| site/jointcorr-knee.js | （新增） | 23d09bca6ad34bb657caa43b1c3748f6 |
其余（app.js b41acd84、index.html 61d40eda 等）不变。完整站点副本 `site/`。

#### 加载内存估计（`tools/memest.mjs`）
- GLTFLoader 给 8 个图元每个 morph 槽分配 Float32 position：135,136 顶点 × 54 × 12 B ≈ **88 MB 临时**（wb3 18 槽 29 MB；e2b 24 槽 39 MB；k1b 78 槽 127 MB）。jointfix 安装后只留皮肤 6 + 裤子 48。
- 安装后 morph 纹理（vec4）：皮肤 25,861×6 + 裤子 39,501×48，×16 B ≈ **33 MB**（wb3 11 MB，e2b 14 MB，k1b 43 MB）。


---

## progress 结尾（progress.txt，共 7 行，末 25 行）

```
15:18:01Z merge-e2k 目录建立；lib=elbow-e2/lib(+corrK)；site js=k1 jointfix 041cd529/jointcorr 288bd782/jointcorr-knee 23d09bca + e2b wristfix ad3b862e
15:18:51Z ua-build → 3db0d36d ✓
15:18:57Z e1-build(e2b params) → a99dd08b ✓（offset 18、6 个）
15:21:02Z k1-build → m1.glb 08c05de8（膝 offset 24、30 个）；corrK 数据/cfg 与 k1b 逐值相同，corrE 与 e2b 相同，corr 相同
15:25:28Z 肘组 154 与 e2b 逐值相同(差 0)、膝组 220 与 k1b 逐值相同(差 0)；回归 qa/regress-m1.txt：所有组区外 0
15:26:00Z 页面核对开始（无头 Chromium 1 个，端口 8965，swiftshader）
15:28:30Z 页面核对完成（8 姿势 0.000，开哥码 prim0 44.587/prim1 0.010 与 e2b/e1a/wb3 相同）；快照 m1/、README 完成
```


---

## progress 结尾（m1/progress.txt，共 7 行，末 25 行）

```
15:18:01Z merge-e2k 目录建立；lib=elbow-e2/lib(+corrK)；site js=k1 jointfix 041cd529/jointcorr 288bd782/jointcorr-knee 23d09bca + e2b wristfix ad3b862e
15:18:51Z ua-build → 3db0d36d ✓
15:18:57Z e1-build(e2b params) → a99dd08b ✓（offset 18、6 个）
15:21:02Z k1-build → m1.glb 08c05de8（膝 offset 24、30 个）；corrK 数据/cfg 与 k1b 逐值相同，corrE 与 e2b 相同，corr 相同
15:25:28Z 肘组 154 与 e2b 逐值相同(差 0)、膝组 220 与 k1b 逐值相同(差 0)；回归 qa/regress-m1.txt：所有组区外 0
15:26:00Z 页面核对开始（无头 Chromium 1 个，端口 8965，swiftshader）
15:28:30Z 页面核对完成（8 姿势 0.000，开哥码 prim0 44.587/prim1 0.010 与 e2b/e1a/wb3 相同）；快照 m1/、README 完成
```
