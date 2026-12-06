# nt2 合并说明（候选，未部署、未提交、未推送）

底版：st1 合并后（= rom-r2/site 当前、spine-twist/site-st）：jointfix.js **7146664…**、jointtwist-neck.js **fdee5fb9…**（nt1）、model/coach-v6j.glb **b4f8812f…**。
候选目录 `twist-audit/site-nt2/`（spine-twist/site-st 的拷贝）；`diff -rq spine-twist/site-st twist-audit/site-nt2` 只有下面 2 个文件。

## 改动的文件（2 个；jointfix.js 不动）
| 文件 | 底版 md5 | 候选 md5 | 内容 |
|---|---|---|---|
| `jointtwist-neck.js` | fdee5fb97931bb09d579492682ab734b | 9313e2b46c135c46bc7ee6b375505516 | 新增 mode `'cap2'`（双向分摊 + 颈头带接收上限 ρ + 往上挪的窄门 gateUpNeck/gateUpHead）；mode `'cap'` 与线性分支逐行同 nt1。页面与 CPU（twist-audit/cpu/src）同一文件。 |
| `model/coach-v6j.glb` | b4f8812fca0d623f28a4ab69f010a1ce | ef06d3e00f3304dbfceb08b9f011b46c | 只改 JSON 块 `extras.jointFix.neckTwist`（整段 = `nt2/params.json`：mode cap2、rho 15、gateUpNeck [2,10]、gateUpHead [2,8]，其余同 nt1）并把 version 加 `+nt2`；**BIN 块逐字节同 b4f8812f**（BIN md5 68824776f987a46913c0bde9b6f8e6f1）。10 419 808 B。 |

```bash
V=$PS_JOINT
md5sum $V/rom-r2/site/jointtwist-neck.js $V/rom-r2/site/model/coach-v6j.glb   # 应为 fdee5fb9… / b4f8812f…（否则先停下核对）
cp $V/twist-audit/site-nt2/jointtwist-neck.js $V/rom-r2/site/jointtwist-neck.js
rm $V/rom-r2/site/model/coach-v6j.glb && cp $V/twist-audit/nt2/coach-v6j.glb $V/rom-r2/site/model/coach-v6j.glb   # 先 rm：防硬链接连带改别的目录
md5sum $V/rom-r2/site/jointtwist-neck.js $V/rom-r2/site/model/coach-v6j.glb   # 9313e2b4… / ef06d3e0…
```
- glb 可重放：`node twist-audit/tools/nt2-build.mjs spine-twist/st1/coach-v6j.glb twist-audit/nt2/params.json <out.glb>`（两次 md5 都是 ef06d3e0…）。
- 只换 jointtwist-neck.js、不换 glb：页面行为与 nt1 完全相同（glb 里还是 mode cap）。只换 glb、不换 js：mode cap2 不认识 → 走线性分支（φ = 0.5·θh），**不要这样合**——两个文件一起换。

## 与 rom-r2 的交互
- 只读颈/头局部四元数（Y 扭转 + 摆角），只写颈代理骨；不改骨骼、限位、分享码。rom-r2 的颈限位（转 ±45）开时，颈 45 → φ = −15（颈根 30 / 颈头 15）。

## 合并后建议的检查
1. 页面 `?model=v6j`：`__jointFix.info.version` 含 `+nt2`，`info.neckTwist.mode` = `cap2`。
2. 颈「转头」45（头 0）：`__jointFix.info.neckTwist.phiDeg()` = −15（左右镜像 ±15）；只转头 45：22.5（= nt1）；颈 45 + 头 45：0。
3. **页面 = CPU（本轮没跑，浏览器被占）**：`node spine-twist/tools/pagecheck.mjs <site> 1 <poses> REST,…`，姿势用 twist-audit/out/poses-shots.json 的 n45、n60、n45h-15、h45-same（需转成 pagecheck 的姿势格式）；期望静止无偏移顶点 0 mm。
4. 全套测试（fullg / jointr3 / jointr1 / smoke / jointfab / side）。
5. 如要与 nt1 同口径（含 bf/cusp）：`IDS=$(cat out/chg-<set>.txt) node tools/nkscan.mjs <glb> out/poses-<set>.json out/<set>-<tag>.json`，base 用 st1、cand 用 nt2。

## 回滚
两个文件换回底版 md5（fdee5fb9 / b4f8812f）。
