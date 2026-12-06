# twist-fix2 合并说明（候选，未部署、未提交、未推送）

底版 = st1 + nt2：`rom-r2/site` 现在是 st1（jointfix.js **714666…**、jointtwist-neck.js **fdee5fb9…** = nt1、model/coach-v6j.glb **b4f8812f…**）。
nt2 还没合进 rom-r2：本轮候选都建立在 nt2 上（twist-audit/site-nt2：jointtwist-neck.js **9313e2b4…**、glb **ef06d3e0…**）。所以合并顺序 = **先 nt2（twist-audit/PATCH.md）→ 再本文件**；下面也给了「一步到位」的拷贝清单。

候选（可累积，后一个包含前一个）。另有失败记录 `site-ft1a/`、`ft1a/`（前臂代理分 φ s0 = 0.172 的版本，肘部轮廓尖点变差，**不要合**）：
| 候选 | 内容 | 页面目录 | glb |
|---|---|---|---|
| **at1** | 足自转分一部分给小腿代理骨（踝） | `twist-fix2/site-at1/` | `at1/coach-v6j.glb` **7840d330…** |
| **ft1b**（含 at1） | 前臂旋前沿扭转链的份额按权重拟合重排（直臂时；屈肘连续退回原 k/6） | `twist-fix2/site-ft1b/` | `ft1b/coach-v6j.glb` **9d2e74db…** |

`diff -rq twist-audit/site-nt2 twist-fix2/site-at1`：jointfix.js、jointtwist-limb.js（新增）、model/coach-v6j.glb。
`diff -rq twist-fix2/site-at1 twist-fix2/site-ft1b`：wristfix-r3.js、model/coach-v6j.glb。

## 文件与 md5
| 文件 | rom-r2/site 现在 | nt2 后（twist-audit/site-nt2） | at1 | ft1b（= at1 + ft1b） | 内容 |
|---|---|---|---|---|---|
| `jointfix.js` | 714666423a34a0f1a4a97f5253f73570 | 同左 | **3c536ed8ffbdc905facc7fada63623b6** | 同 at1 | + `import { limbTwistAngle } from './jointtwist-limb.js'`；`cfg.limbTwist` 时给左右小腿各建同名代理骨（挂真小腿下、静止局部 = 单位，替换各 Skeleton 骨骼表，写法同 nt1/st1）；`update()` 开头按 `limbTwistAngle` 设代理骨 R(axis, φ)；`info.limbTwist`（skeletons / share / rho / phiDeg()）。模型无 limbTwist 时与原文件逐行为相同。 |
| `jointtwist-limb.js`（新增） | — | — | **d70dbde26a42fea84e45eba2528526fb** | 同 at1 | φ 函数（页面与 CPU `twist-fix2/lib/rig.mjs` 共用，= `twist-fix2/src/jointtwist-limb.js`）。 |
| `jointtwist-neck.js` | fdee5fb97931bb09d579492682ab734b | 9313e2b46c135c46bc7ee6b375505516 | 同 nt2 | 同 nt2 | 本轮不改（nt2 的）。 |
| `wristfix-r3.js` | be2e2b85e285b310fcc17096d4344f80 | 同左 | 同左 | **8356950370a6d2cbba5da1afa3134e71** | r3b+ft1：前臂/扭转骨 userData（glb 节点 extras）有 `twistShare0`/`twistGate`/`twistShare` 时按这些份额驱动，否则与 r3b 逐行为相同（ft1b 的 glb 给 twistShare0 = 0，即前臂代理不分 φ、只重排链份额）。 |
| `model/coach-v6j.glb` | b4f8812fca0d623f28a4ab69f010a1ce | ef06d3e00f3304dbfceb08b9f011b46c | **7840d3300ae3a7a2dc86aa9e34b8331b**（10 420 396 B） | **9d2e74dbeb0e4418b2210374cfabf147** | 只改 JSON 块：at1 加 `extras.jointFix.limbTwist`（= `at1/params.json`）、version `+at1`；ft1b 再给 `left/rightForearm` 节点加 `extras.twistShare0 = 0, twistGate = [20,45]`，`left/rightForearmTwist1..6` 加 `extras.twistShare` = 0.208/0.368/0.508/0.65/0.805/1（= `ft1b/params.json`）、version `+ft1b`。**BIN 块逐字节同 st1/nt2**（BIN md5 68824776f987a46913c0bde9b6f8e6f1）。 |

页面版本串：`r3a+nt1+st1+nt2+at1+ft1b`。

## 拷贝（已合 nt2 后）
```bash
V=$PS_JOINT; S=$V/rom-r2/site; C=$V/twist-fix2
md5sum $S/jointfix.js $S/jointtwist-neck.js $S/wristfix-r3.js $S/model/coach-v6j.glb   # 应为 714666… / 9313e2b4… / be2e2b85… / ef06d3e0…（否则先停下核对）
# 只要 at1：
cp $C/site-at1/jointfix.js $C/site-at1/jointtwist-limb.js $S/
rm $S/model/coach-v6j.glb && cp $C/at1/coach-v6j.glb $S/model/coach-v6j.glb        # 先 rm：防硬链接连带改别的目录
# at1 + ft1b：
cp $C/site-ft1b/jointfix.js $C/site-ft1b/jointtwist-limb.js $C/site-ft1b/wristfix-r3.js $S/
rm $S/model/coach-v6j.glb && cp $C/ft1b/coach-v6j.glb $S/model/coach-v6j.glb
md5sum $S/jointfix.js $S/jointtwist-limb.js $S/wristfix-r3.js $S/model/coach-v6j.glb  # 3c536ed8… / d70dbde2… / 83569503…（at1 时 be2e2b85…）/ 9d2e74db…（at1 时 7840d330…）
```
- 一步到位（rom-r2 还是 st1、没合 nt2）：在上面基础上再 `cp $V/twist-audit/site-nt2/jointtwist-neck.js $S/`（glb 已含 nt2 参数）。
- glb 可重放：`node twist-fix2/tools/tf2-build.mjs twist-audit/nt2/coach-v6j.glb twist-fix2/at1/params.json <at1.glb>`，再 `node twist-fix2/tools/tf2-build.mjs <at1.glb> twist-fix2/ft1b/params.json <ft1b.glb>`（各两次 md5 相同：7840d330… / 9d2e74db…）。
- **js 与 glb 要一起换**：只换 js 不换 glb → 与底版逐行为相同（无 limbTwist、无节点 extras）；只换 glb 不换 js → 页面不认 limbTwist / twistShare，等于没改（不会出错，但没效果）。
- `app.js`、`_headers` 不用改（jointfix.js、wristfix-r3.js 都是 app.js 动态 import 的）。rom-r2 改过的 app.js/index.html/mobile.js/style.css/rom.js 与这 4 个文件不重叠。

## 与 rom-r2 的交互
- at1 只读足、小腿局部四元数（滑块 Euler XYZ 的 Y 分量 + 摆角），只写小腿代理骨；ft1b 只改扭转链分摊份额。都不改骨骼、限位、分享码、手脚世界位置（页面 = CPU 校验里手位置差 0.0000 mm）。
- rom-r2 生理限位：足外展/内收 ±25 时 at1 φ = 10°（膝带上限）；前臂旋前 90 直臂时 ft1b 生效、屈肘 ≥ 45° 时退回 r3b。

## 合并后建议的检查
1. 页面 `?model=v6j`：`__jointFix.info.version` 含 `+at1`（+ft1b）；`info.limbTwist.skeletons` = 2；`__wristFix.stats.rev` = `r3b+ft1`（文件版本名；glb 是 ft1b 参数）。
2. 足「外展/内收」25°：`__jointFix.info.limbTwist.phiDeg()` = `{leftShin: ±10, …}`；屈膝 35 + 足 25 → ±3.52；屈膝 ≥ 45 → 0。
3. 前臂旋前 90（直臂，ft1b）：`__wristFix.stats.ftGate` = 1；屈肘 30 → 0.661；屈肘 ≥ 45 → 0。
4. 页面 = CPU：`twist-fix2/tools/pb.sh <site> out/poses-pc-c.json <ids> <out.txt>`（本轮已跑 site-ft1b：静止无偏移顶点 cpu−page 0.0000 mm，见 README §4）。
5. 全套测试（fullg / jointr3 / jointr1 / smoke / jointfab / side）——本轮没跑（按要求不部署）。

## 回滚
文件换回上表「nt2 后」一列的 md5（删掉 jointtwist-limb.js 也可以不删：没有 limbTwist 时不被 import 之外的任何地方用到；jointfix.js 回旧版后不再 import 它）。
