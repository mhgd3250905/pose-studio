# offload-next2

> 部位：offload｜状态：扫描包｜部署：—
> 摘要：候选 r3h19 扫描包（da9b8faa #31）
> 脚本与参数：`tools/joint/offload/offload-next2/`（数据与候选 glb 在 Drive 存档，见 `docs/ARTIFACTS.md`）
> 以下为原版本目录 README / REPORT / progress 原文汇总（沙箱绝对路径已换成 `$PS_*` 环境变量名）。


---

## 原文：README.md

### 人体模型关节扫描包 next2（Pose Studio 关节根治 r3，候选 r3h19，2026-12-04 10:5x）

**与 next（r3g2）的区别（必读）**
- `models/r3.glb` = 候选 **r3h19** = r3g2 驱动不变（`lib/rig.mjs`、`site/jointfix.js` 与 next 逐字节相同）+ 髋权重三处改动（参数 `models/r3-params.json` 的 hip.bwHi / fadeR / phi2R）：
  1. 裆底以上两腿链混合带随高度加宽（3 cm → 10 cm，裆底起 6 cm 内）：两腿外展时中线小腹两条链的位移差指向中线（压缩），加宽让行列式保持 >0。
  2. 上沿渐退从「按高度 20 cm」改为「按离髋枢轴距离 12–24 cm」（径向变化只产生剪切，不影响翻折条件）。
  3. 过渡带上端角 phi2 随距离收拢（离枢轴 12 cm 内保持 160°，22 cm 外 125°）：远处小腹早点归骨盆，常规姿势小腹不再跟大腿走。
- 沙箱降采样（108 个髋姿势）：比 V5 差 20% 以上的姿势 r3g2 28 → r3h19 16；深屈对称外展局部均值/最大 V5 251/457、r3g2 282/442、r3h19 151/283。
- 跑法同 next：`bash run-all.sh v5 r1 r3`（v5/r1 结果与上一轮相同，赶时间可只跑 `bash run-all.sh r3`）。解出目录名仍为 offload/。

---

### 人体模型关节扫描包 next（Pose Studio 关节根治 r3，候选 r3g2，2026-12-04 10:0x）

**与上一包 `offload/` 的区别（必读）**
- `models/r3.glb` = 候选 **r3g2**（r3c1 权重 + 髋「折缝集中」：转角 θ 超过 0.9×过渡带角宽时，过渡带大部分保持不翻折的斜率，多出的转角集中到链中段一节；θ 小时与 r3c1 完全相同）。
  驱动参数写在 glb `extras.jointFix.adapt`；`lib/rig.mjs` 与 `site/jointfix.js` 已同步支持（旧包的 rig.mjs 不认 adapt，几何结果会等于 r3c1）。
- `site/` 默认 **屏幕空间描边**（ssoutline.js）。屏幕空间描边会如实画出小台阶遮挡线，`tear` 数值与旧基线（反向外壳）**不可比**；
  所以 run-all 对每个模型跑两遍：`tear-<m>.json`（屏幕空间，V5/r1/r3 同口径互比）与 `tear-hull-<m>.json`（`XQ=ssol=0` 旧外壳，与旧基线可比）。
- `tools/tearscan.mjs` 新增环境变量 `XQ`（追加到页面 query）。



不含任何密钥、账号或服务器地址；只在本机起 127.0.0.1 静态服务。

#### 内容
| 路径 | 内容 |
|---|---|
| `site/` | Pose Studio r3 站点快照（jointfix 支持 r3 辅助骨；向下兼容 V5 / r1 模型） |
| `models/v5.glb` | V5 模型（基线，= site/model/coach-v3r3-wristfix.glb） |
| `models/r1.glb` | 关节优化 r1（coach-v6j，当前预览 joint 用的） |
| `models/r3.glb` | r3 候选 c1（2026-12-04 09:2x：修髋权重坡台阶 + 上缘渐退放宽 + 裆部改两腿链线性混合） |
| `poses/sweep-poses.json` | 450 个扫描姿势：H1 单腿 99、H2 两腿对称 99、H3 两腿独立组合 144（屈髋 0–150° × 外展/内收 −30…90°），S1 单臂 54、S2 两臂 54 |
| `poses/user-poses.json` | 开哥 12-04 撕裂分享码的姿势（含他的机位，图像扫描时多加一个机位）；原始分享码 `poses/kaige-tear-2026-12-04.txt` |
| `tools/geoscan.mjs` | 几何扫描（CPU，与页面同一蒙皮算法，不需要浏览器） |
| `tools/tearscan.mjs` | 图像撕裂扫描（Playwright + Chromium，用显卡渲染） |
| `tools/summarize.mjs` | 汇总表 |
| `run-all.sh` | 一键全量 |

#### 安装
需要 Node 18+。
```
npm install
npx playwright install chromium      # 或者设 CHROME=<本机 Chrome/Chromium 路径>
```

#### 运行
一键（默认 v5 r1 r3 三个模型，几何与图像各 450 + 开哥姿势）：
```
bash run-all.sh            # 或 bash run-all.sh v5 r3
```
单独跑：
```
node tools/geoscan.mjs models/r3.glb poses/sweep-poses.json out/geo-r3.json all     # all | hip（只 342 个髋）| ds（降采样 108 个髋）
node tools/tearscan.mjs r3=models/r3.glb poses/sweep-poses.json out/tear-r3.json     # V5 写 v5（用站点自带 V5）
node tools/tearscan.mjs v5 poses/sweep-poses.json out/tear-v5.json 0 100            # 第 0 个起跑 100 个（可分机器分段）
node tools/summarize.mjs out/geo-*.json out/tear-*.json
```
两个扫描都可以中断后续跑（已有结果的姿势跳过）。多个 tearscan 并行时给不同 `PORT`（默认 8963）。
环境变量：`GL=gpu`（默认，本机显卡）/ `GL=swiftshader`（无显卡）；`CHROME=` 指定浏览器；`W=360` 渲染边长；`KEEP=50 DBGDIR=out/dbg` 把 tear ≥ 50 的机位存成「原图 | 撕裂像素标紫」调试图。

耗时参考：几何扫描约 1 秒/姿势（单核）；图像扫描在无显卡 swiftshader 上约 20 秒/姿势（5 机位 × 3 遍），显卡上应快一个数量级。

#### 输出 JSON 规范
`out/geo-<模型>.json`：`{ "<姿势id>": { ... } }`
- 髋姿势（H1/H2/H3/用户）：`hip` 髋区（骨盆 34 cm 内）裤子自相交三角形对数；`hipL` 其中两三角形静止距离 < 5 cm 的（= 折缝里自己翻折互穿，蒙皮缺陷）；`hip − hipL` = 身体部位接触（大腿碰大腿、大腿碰肚子）；`hipF` 翻折边数（相邻面夹角 > 120° 且静止 < 60°）。
- 肩姿势（S1/S2）：`shL/shR` 左右肩区（22 cm 内）上衣自相交对数，`shLL/shRL` 局部，`shLF/shRF` 翻折边。

`out/tear-<模型>.json`：`{ "<姿势id>": [ { "ink": n, "tear": n }, ... 每机位一项 ] }`
- 髋 4 机位：骨盆正前、左侧、斜下、右侧；用户姿势再加第 5 个 = 开哥原机位。
- `ink` = 关节关注区（离髋/肩枢轴 26/22 cm）内的描边像素数；`tear` = 其中落在深度连续表面中间（半径 5 px 内深度差 < 3 cm）的描边像素 = 撕裂线。静止姿势 = 0。

`out/summary.json`：每组 × 每模型：n、各指标均值 / >20 的姿势数 / 最大值；`H>45` = 屈或展超过 45° 的髋姿势子集。

#### 回传
把 `out/` 整个目录打包发回即可（json 很小；调试图可选）。
