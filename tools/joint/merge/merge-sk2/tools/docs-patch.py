#!/usr/bin/env python3
import os
# 改 docs/CHANGELOG.md（追加 #35）与 docs/VERSIONS.md（加 sk2 行、k1b 行改过程版）。用法：docs-patch.py <测试摘要> <堆摘要> [部署号]
import sys, re
R = (os.environ['PS_REPO']+'/docs/')
tests, heap = sys.argv[1], sys.argv[2]; dep = sys.argv[3] if len(sys.argv) > 3 else None
depC = f'预览 joint **{dep}**（latest_stage deploy success；逐文件 md5 回读与本地一致）' if dep else '预览 joint （部署号见 VERSIONS.md）'
depV = f'预览 joint **{dep}**' if dep else '预览 joint（部署号待补）'
cl = open(R + 'CHANGELOG.md', encoding='utf8').read()
row35 = ('| 35 | 2026-12-05 00:1x（S1/K2 研发）→ 01:xx 部署 | **肩 S1 s1a + 膝 K2 k2b 合并预览（肩权重按极角重布 + 自适应过渡带；膝接触压扁沿腿延伸 + 截面保持 + 165° 档）** | '
  '接 #34 k1b：前屈/过顶/交叉内收肩前与腋下碎褶、开哥 air chair 左腋下互穿；深屈 135/150 小腿中下段穿大腿 | '
  '模型 `site/model/coach-v6j.glb` 换 sk2（md5 c2bf6303）：按 builder 重建，不拼接 glb——底 wb3+e1a（5da4fcd8）→ s1-build（皮肤/上衣图元肩部 JOINTS/WEIGHTS/_DQS 按离上臂静止骨轴极角 5°→170° C1 坡重布，14→22 cm 径向渐退、颈根渐退；extras `adapt.left/rightShoulder` 自适应过渡带 span 165 / bmin 0.5 / c 1.5；不加骨、不加 morph）→ k2-build（裤子膝修正 36 个 morph：屈 40/60/90/120/135/150/165 × 扭转 −30/0/30 × 两侧，接触压扁活动区扩到离膝 30 cm、三角截面保持横向外鼓 ≤2、>165° 夹 165 档）；肘 e1a 30 个 morph 与髋 18 个保持。jointfix.js / jointcorr*.js / wristfix-r3.js / app.js / index.html 未改（肩走 jointfix 既有 adapt 段，膝网格读 glb extras）；V5/v3r3 行为不变。测试只改同一条断言（开哥 12-05 01:29 同意）：`tests/jointr3.mjs` 与 `tests/jointr1.mjs`（同一断言的副本）的 ShoulderBlend2 断言由「= 上臂旋转的一半」改为按 s1a 自适应过渡带核对——span/bmin/c 等从 glb extras.jointFix.adapt 读，按与运行时 jointfix.js 同一公式（β = clamp(c·θ/span, bmin, 1)，份额 f = clamp((x − (1−β))/β, 0, 1)）算期望转角（θ 只算上臂摆动、不含扭转），容差仍 1e-3；模型无自适应参数时仍按固定一半（原意），其他断言未动 | '
  '合并核对（CPU，全部顶点）：肩组 420 与 s1a、膝组 220 + 深蹲组与 k2b、肘组与 e1a、髋 108 与现网——顶点差全部 0；膝 morph 数据与 k2b 逐值相同；开哥两份分享码只在肩区与腿区变化（区外 0、骨位置差 0）。'
  '**肩 s1a**（对现网，肩组 420）：肩组局部相交 均/最差 51.4/243→2.0/115、法线翻转 151/1438→4.4/122、腋下碎褶 204→36/420、截面最小 0.607→0.762；开哥 air chair 左腋下局部相交 65→0。'
  '**膝 k2b**（对 k1b）：深屈 135/150 小腿穿大腿 每侧 104–330 对→0；加 165° 档（155–170° 局部相交大降）。'
  f'本地（同 k1b 基线；除上述 ShoulderBlend2 一条按公式核对外断言未改、未放宽）：{tests}。{heap}。'
  '**残留**：肩总转角 180° 处辅助骨半球接缝跳变加大（现网单步 125 mm → 255 mm，仅此角落）；水平交叉内收/后伸极限截面 <0.8；无手臂×躯干接触压扁（留 S2）；膝 150° × 内旋翻折未解决（界面 ±10 外）；175° 比无修正差；站姿/常规姿势下肩区顶点移动最大约 70 mm（权重重布所致，需开哥目视） | '
  '`versions/model-joint-r3-2026-12-04/merge-sk2/`（m1/MD5SUMS、qa/merge-cmp.txt、qa/tests/、site/ 受测站点副本）；来源 `shoulder-s1/`（README、s1a/）、`knee-k2/`（README、k2b/） | '
  f'{depC}（分支 model-joint-r1；未合 main、无 tag、未上生产） | 待开哥视觉验收 |')
if '| 35 |' in cl:
  cl = re.sub(r'^\| 35 \|.*$', lambda m: row35, cl, flags=re.M)
else:
  m = list(re.finditer(r'^\| 34 \|.*$', cl, flags=re.M))[-1]; cl = cl[:m.end()] + '\n' + row35 + cl[m.end():]
open(R + 'CHANGELOG.md', 'w', encoding='utf8').write(cl)
v = open(R + 'VERSIONS.md', encoding='utf8').read()
rowV = ('| **model-joint-r3-sk2**（肩 S1 s1a + 膝 K2 k2b） | 2026-12-05 01:xx | model-joint-r3-k1b + 模型 coach-v6j.glb 换 sk2（c2bf6303：wb3+e1a 底按 builder 重建——s1-build 肩部权重按极角重布 + 自适应过渡带驱动（不加骨不加 morph），k2-build 膝修正 36 个 morph（压扁沿腿延伸 30 cm、截面保持、165° 档）；肘 e1a 30 个、髋 18 个 morph 保持）；jointfix.js 041cd529、jointcorr.js 288bd782、jointcorr-knee.js 23d09bca、wristfix-r3.js、app.js、index.html 不变；`?model=v5`/`v3r3`、`?ssol=0` 照旧；分享码与 V5 互通 | 预览候选（待开哥视觉验收；未合 main、未上生产） | '
  '`versions/model-joint-r3-2026-12-04/merge-sk2/site/`（来源 shoulder-s1/s1a + knee-k2/k2b；分支 model-joint-r1） | `versions/model-joint-r3-2026-12-04/merge-sk2/deploy-MD5SUMS` | ' + depV + ' |')
if 'model-joint-r3-sk2' in v:
  v = re.sub(r'^\| \*\*model-joint-r3-sk2\*\*.*$', lambda m: rowV, v, flags=re.M)
else:
  old = re.search(r'^\| \*\*model-joint-r3-k1b\*\*.*$', v, flags=re.M)
  k1 = old.group(0).replace('| **model-joint-r3-k1b**（肘 E1 e1a + 膝 K1 k1b 姿势空间修正形状） |', '| model-joint-r3-k1b（肘 E1 e1a + 膝 K1 k1b 姿势空间修正形状） |').replace('| 预览候选（待开哥视觉验收；未合 main、未上生产） |', '| 过程版（已被 model-joint-r3-sk2 取代；joint 现指 sk2） |')
  assert k1 != old.group(0)
  v = v[:old.start()] + rowV + '\n' + k1 + v[old.end():]
open(R + 'VERSIONS.md', 'w', encoding='utf8').write(v)
print('ok')
