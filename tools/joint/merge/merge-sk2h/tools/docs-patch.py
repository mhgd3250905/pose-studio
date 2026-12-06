#!/usr/bin/env python3
import os
# merge-sk2h：改 docs/CHANGELOG.md（追加/替换 #35）与 docs/VERSIONS.md（加 sk2h 行、k1b 行改过程版）。沿 merge-sk2/tools/docs-patch.py。
# 用法：docs-patch.py [部署号] [提交号]
import sys, re
R = (os.environ['PS_REPO']+'/docs/')
dep = sys.argv[1] if len(sys.argv) > 1 else None
com = sys.argv[2] if len(sys.argv) > 2 else None
depC = f'预览 joint **{dep}**（latest_stage deploy success；逐文件 md5 回读与本地一致，_headers 生效为 X-Robots-Tag）' if dep else '预览 joint （部署号见 VERSIONS.md）'
depV = (f'预览 joint **{dep}**' + (f'（提交 {com}）' if com else '')) if dep else '预览 joint（部署号待补）'
tests = ('jointr3 17/17（corrA 30 个运行时加载）；jointr1 13 过 1 挂（r1 专属「12 根辅助骨」，r3 为 16 根，同 k1b）；full 43/44（只挂 T2 悬停 400 ms，同 k1b，一次跑完未崩）；'
         'smoke 报错 0；jointfab 18/18；side 12+4；默认 / `?model=v5` / `?model=v3r3` / `?ssol=0` 无新控制台报错（`?model=v3r3` 的 anim 404 为既有问题，k1b/sk2 同样）')
heap = ('默认页面 morph 114（皮肤 30 + 裤子 84 = 髋 18 + 膝 36 + 髋外展 corrA 30），加载后 JS 堆峰值/终值 48.2/8.2 MB（`?model=v5` 63.3/6.9、`?model=v3r3` 9.9/7.2、`?ssol=0` 37.5/7.0，heapcheck 同脚本）')
cl = open(R + 'CHANGELOG.md', encoding='utf8').read()
row35 = ('| 35 | 2026-12-05 00:1x（S1/K2/H1 研发）→ 03:33 部署 | **肩 S1 s1a + 膝 K2 k2b + 髋 H1 corrA（a18）合并预览 sk2h（肩权重按极角重布 + 自适应过渡带；膝接触压扁沿腿延伸 + 截面保持 + 165° 档；髋外展外上侧凹陷修正形状）** | '
  '接 #34 k1b：前屈/过顶/交叉内收肩前与腋下碎褶、开哥 air chair 左腋下互穿；深屈 135/150 小腿中下段穿大腿；开哥 air chair 大腿外上侧（髋外下方）凹陷 | '
  '模型 `site/model/coach-v6j.glb` 换 sk2h（md5 9759bb7e）：按 builder 重建，不拼接 glb——底 wb3+e1a（5da4fcd8）→ s1-build（皮肤/上衣图元肩部 JOINTS/WEIGHTS/_DQS 按离上臂静止骨轴极角 5°→170° C1 坡重布，14→22 cm 径向渐退、颈根渐退；extras `adapt.left/rightShoulder` 自适应过渡带 span 165 / bmin 0.5 / c 1.5；不加骨、不加 morph）→ k2-build（sk2 c2bf6303：裤子膝修正 36 个 morph：屈 40/60/90/120/135/150/165 × 扭转 −30/0/30 × 两侧，接触压扁活动区扩到离膝 30 cm、三角截面保持横向外鼓 ≤2、>165° 夹 165 档）→ h1-build a18（裤子图元加 corrA 30 个 morph，槽 84–113：髋 外展 [2,45,90] × 屈伸 [−90…110] × 大腿扭转 [−150…150] 分段线性帐篷连续驱动，只往外推凹侧材料，拉普拉斯平滑 + relK20，材料渐入 mt [−6,0] cm；首末结点恒 0，站姿/内收/纯屈伸逐位不变）；肘 e1a 30 个、髋 18 个 morph 保持。'
  '`site/jointfix.js` 换 h1（a962d6ff：+ corrA 驱动，模型无 corrA 时与 k1 逐行为相同）、新增 `site/jointcorr-hipabd.js`（941f2da3）；jointcorr.js / jointcorr-knee.js / wristfix-r3.js / app.js / index.html 未改；V5/v3r3 行为不变。'
  '测试只改同一条断言（开哥 12-05 01:29 同意）：`tests/jointr3.mjs` 与 `tests/jointr1.mjs`（同一断言的副本）的 ShoulderBlend2 断言由「= 上臂旋转的一半」改为按 s1a 自适应过渡带核对——span/bmin/c 等从 glb extras.jointFix.adapt 读，按与运行时 jointfix.js 同一公式（β = clamp(c·θ/span, bmin, 1)，份额 f = clamp((x − (1−β))/β, 0, 1)）算期望转角（θ 只算上臂摆动、不含扭转），容差仍 1e-3；模型无自适应参数时仍按固定一半（原意），其他断言未动 | '
  '合并核对（CPU，全部顶点）：原 BIN 前缀逐字节同 sk2，原 accessors/bufferViews/nodes/skins/materials/原 84 个 morph 全同，jointFix 只增 corrA；非髋组（S1+S2/W1/W2–W4/W5/elbow/knee 110/squat 26）顶点差 0、corrA 权重 0 → 肩 s1a / 膝 k2b 结果不变；髋区 30 cm 外变化顶点 0；骨位置差 0；髋各组结果与 h1 a18 逐项相同。'
  '**肩 s1a**（对现网，肩组 420）：肩组局部相交 均/最差 51.4/243→2.0/115、法线翻转 151/1438→4.4/122、腋下碎褶 204→36/420、截面最小 0.607→0.762；开哥 air chair 左腋下局部相交 65→0。'
  '**膝 k2b**（对 k1b）：深屈 135/150 小腿穿大腿 每侧 104–330 对→0；加 165° 档（155–170° 局部相交大降）。'
  '**髋 corrA a18**（对 k1b，D = 凹陷深度 mm）：开哥 air chair 左/右 41.9/41.9→13.7/13.9；外展组 149 姿势 D 均 24.6→6.1、最大 46.1→32.3；原髋 108 D 均 25.9→18.5；fit 8 13.9→13.0；off-grid 24 29.3→16.2；四组变差项 0，裤子×衬衫交叉同底版。'
  f'本地（同 k1b 基线；除上述 ShoulderBlend2 一条按公式核对外断言未改、未放宽）：{tests}。{heap}。'
  '**残留**：肩总转角 180° 处辅助骨半球接缝跳变加大（现网单步 125 mm → 255 mm，仅此角落）；水平交叉内收/后伸极限截面 <0.8；无手臂×躯干接触压扁（留 S2）；膝 150° × 内旋翻折未解决（界面 ±10 外）；175° 比无修正差；站姿/常规姿势下肩区顶点移动最大约 70 mm（权重重布所致，需开哥目视）；髋 H3-L0_60-R90_60 fold 7→13 擦边（阈 13.4）、H2-f120-a60 超屈伸末结点 110 只部分覆盖、kaige-tear 左 D 34.6→32.3 基本未改善 | '
  '`versions/model-joint-r3-2026-12-04/merge-sk2h/`（progress.txt、qa/build-rep.json、qa/scan/、qa/tests/、site/ 受测站点副本）；来源 `shoulder-s1/`（s1a/）、`knee-k2/`（k2b/）、`hip-h1/h1-final/`（README、MD5SUMS）；前一合并 `merge-sk2/`（浏览器测试因 CPU 争用超时停，未部署） | '
  f'{depC}（分支 model-joint-r1；未合 main、无 tag、未上生产） | 待开哥视觉验收 |')
if re.search(r'^\| 35 \|', cl, flags=re.M):
  cl = re.sub(r'^\| 35 \|.*$', lambda m: row35, cl, flags=re.M)
else:
  m = list(re.finditer(r'^\| 34 \|.*$', cl, flags=re.M))[-1]; cl = cl[:m.end()] + '\n' + row35 + cl[m.end():]
open(R + 'CHANGELOG.md', 'w', encoding='utf8').write(cl)
v = open(R + 'VERSIONS.md', encoding='utf8').read()
rowV = ('| **model-joint-r3-sk2h**（肩 S1 s1a + 膝 K2 k2b + 髋 H1 corrA a18） | 2026-12-05 03:33 | model-joint-r3-k1b + 模型 coach-v6j.glb 换 sk2h（9759bb7e：wb3+e1a 底按 builder 重建——s1-build 肩部权重按极角重布 + 自适应过渡带驱动（不加骨不加 morph），k2-build 膝修正 36 个 morph（压扁沿腿延伸 30 cm、截面保持、165° 档），h1-build a18 髋外展凹陷修正 corrA 30 个 morph；肘 e1a 30 个、髋 18 个 morph 保持）+ jointfix.js h1（a962d6ff）+ 新增 jointcorr-hipabd.js（941f2da3）；jointcorr.js 288bd782、jointcorr-knee.js 23d09bca、wristfix-r3.js、app.js、index.html 不变；`?model=v5`/`v3r3`、`?ssol=0` 照旧；分享码与 V5 互通 | 预览候选（待开哥视觉验收；未合 main、未上生产） | '
  '`versions/model-joint-r3-2026-12-04/merge-sk2h/site/`（来源 shoulder-s1/s1a + knee-k2/k2b + hip-h1/h1-final a18；分支 model-joint-r1） | `versions/model-joint-r3-2026-12-04/merge-sk2h/deploy-MD5SUMS` | ' + depV + ' |')
if 'model-joint-r3-sk2h' in v:
  v = re.sub(r'^\| \*\*model-joint-r3-sk2h\*\*.*$', lambda m: rowV, v, flags=re.M)
else:
  old = re.search(r'^\| \*\*model-joint-r3-k1b\*\*.*$', v, flags=re.M)
  k1 = old.group(0).replace('| **model-joint-r3-k1b**（肘 E1 e1a + 膝 K1 k1b 姿势空间修正形状） |', '| model-joint-r3-k1b（肘 E1 e1a + 膝 K1 k1b 姿势空间修正形状） |').replace('| 预览候选（待开哥视觉验收；未合 main、未上生产） |', '| 过程版（已被 model-joint-r3-sk2h 取代；joint 现指 sk2h） |')
  assert k1 != old.group(0)
  v = v[:old.start()] + rowV + '\n' + k1 + v[old.end():]
open(R + 'VERSIONS.md', 'w', encoding='utf8').write(v)
print('ok')
