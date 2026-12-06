# spine-twist st1 合并说明（候选，未部署、未提交、未推送）

底版：现网 joint d735c8d7（= neck-yaw/site-nt；glb b7226d33，jointfix.js dbd4ff32，jointtwist-neck.js fdee5fb9）。
候选目录：`spine-twist/site-st/`（`site-base/` 的硬链接副本，只换下面 3 个文件）。`diff -rq site-base site-st` 只有这 3 项。

## 改动的文件（3 个，全部与 rom-r2 不重叠）
| 文件 | 底版 md5 | 候选 md5 | 内容 |
|---|---|---|---|
| `jointfix.js` | dbd4ff32677ba7c8378e8a431b32de29 | 714666423a34a0f1a4a97f5253f73570 | 版本 st1+nt1+…；`import { spineTwistAngles } from './jointtwist-spine.js'`；安装时给 spineLower、spineUpper 各建一个同名代理骨（挂真骨下、位置 0、静止局部 = 单位）并替换各 Skeleton 骨骼表；`update()` 里按 `spineTwistAngles` 设代理骨 R(Y, φ)；`info.spineTwist`（skeletons / share / phiDeg()）。模型没有 `extras.jointFix.spineTwist` 时与 nt1 逐行为相同。写法与 nt1 颈代理骨相同。 |
| `jointtwist-spine.js`（新增） | — | a538c284735f78aabd6e85a9efec9abe | φ 函数（页面与 CPU `lib/rig.mjs` 共用，= `src/jointtwist-spine.js`）。 |
| `model/coach-v6j.glb` | b7226d336b0f83f4c9874fc880a2c4b3 | b4f8812fca0d623f28a4ab69f010a1ce | 只在 JSON 块 `extras.jointFix` 写 `spineTwist`（`st1/params.json`）并把 version 加 `+st1`；**BIN 块逐字节同 b7226d33**（+568 B JSON，10 419 684 B）。 |

rom-r2 改的是 `app.js`、`index.html`、`mobile.js`、`style.css`、新增 `rom.js`，其 `jointfix.js`、`jointtwist-neck.js`、`model/coach-v6j.glb` 与现网同 md5（dbd4ff32 / fdee5fb9 / b7226d33），所以**直接把上面 3 个文件拷进 rom-r2/site 即可，无需手工合并**：

```bash
V=$PS_JOINT
md5sum $V/rom-r2/site/jointfix.js $V/rom-r2/site/model/coach-v6j.glb   # 应为 dbd4ff32… / b7226d33…（否则先停下核对）
cp $V/spine-twist/site-st/jointfix.js $V/spine-twist/site-st/jointtwist-spine.js $V/rom-r2/site/
rm $V/rom-r2/site/model/coach-v6j.glb && cp $V/spine-twist/st1/coach-v6j.glb $V/rom-r2/site/model/coach-v6j.glb   # 先 rm：防硬链接把别的目录一起改了
md5sum $V/rom-r2/site/jointfix.js $V/rom-r2/site/jointtwist-spine.js $V/rom-r2/site/model/coach-v6j.glb   # 7146664… / a538c28… / b4f8812…
```
- glb 可由参数重放：`node spine-twist/tools/st-build.mjs <b7226d33.glb> spine-twist/st1/params.json <out.glb>`（两次 md5 都是 b4f8812f…）。
- `_headers`、页面其他文件不用改；jointfix.js 是 app.js 动态 import 的，无缓存版本号要改。

## 与 rom-r2 的交互
- 本改动只读各脊柱骨的局部四元数（滑块 Euler XYZ 的 Y 分量 = 「扭转」），不改骨骼、不改分享码/存储。rom-r2 的生理限位、「转下身」反解骨盆都只是写四元数，两者正交。
- 生理限位开时（腰 8 / 下胸 15 / 胸廓 25），只转腰椎或「转下身」转骨盆（被夹到 8°）也会摊到整条链；三者都转满（8/15/25）时，蒙皮会把一部分腰带扭转再往上挪（腰带 6.1° → 3.3°）。

## 合并后建议的检查
1. 页面打开 `?model=v6j`：`window.__jointFix.info.version` = `r3a+nt1+st1`，`info.spineTwist.skeletons` = 2（2 根骨 × 1 个 Skeleton；本目录页面实测）。
2. 选骨盆 →「转下身」转 30°（关限位）：`__jointFix.info.spineTwist.phiDeg()` = `[27.6, 15.62]`（或镜像为负），腰带不再拧。
3. 全套测试（fullg / jointr3 / jointr1 / smoke / jointfab / side）。本任务没跑全套（按要求）。
4. CPU 复核：`spine-twist/tools/pagecheck.mjs <site> 1 out/poses-page.json REST,…`（本目录已跑：页面 φ = CPU φ，静止无偏移顶点 0.0000 mm；见 qa/pagecheck-site-st.txt）。

## 回滚
三个文件换回底版 md5 即可（glb 回 b7226d33 时 jointfix.js 新版也会自动不生效）。
