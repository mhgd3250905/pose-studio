#!/usr/bin/env python3
import os
# merge-w2：仓库 docs/CHANGELOG.md 追加/替换 #37、docs/VERSIONS.md 加 w2 行（s2 行改过程版）。
# 用法：docs-patch.py <tests 文本文件> <heap 文本> [部署号] [提交号]
import sys, re
R = (os.environ['PS_REPO']+'/docs/')
tests = open(sys.argv[1], encoding='utf8').read().strip()
heap = sys.argv[2]
dep = sys.argv[3] if len(sys.argv) > 3 else None
com = sys.argv[4] if len(sys.argv) > 4 else None
depC = f'预览 joint **{dep}**（latest_stage deploy success；逐文件 md5 回读与本地一致，_headers X-Robots-Tag noindex 生效）' if dep else '预览 joint（部署号见 VERSIONS.md）'
depV = (f'预览 joint **{dep}**' + (f'（提交 {com}）' if com else '')) if dep else '预览 joint（部署号待补）'
row = ('| 37 | 2026-12-05（W2 研发）→ 部署 | **腰侧 W2：衬衫静止网格侧腰平顺 + 弯腰修正组 corrW 连续还原（在 s2 上，不含肩 S3）** | '
  '接 #36 s2：站姿正面衬衫侧腰尖点 | '
  '模型 `site/model/coach-v6j.glb` 换 w2（md5 9e28f182，7,341,656 B）：s2（5372cac0）上 W1 衬衫静止网格侧腰平顺 + 衬衫 prim1 追加 1 个 corrW morph 槽（槽 126，带 NORMAL 增量）：'
  'D = 原网格 − W1 网格，权重 = tent([2,12], Θ)，Θ = 下脊 + 上脊 + 0.25·躯干旋转角 + 0.25·max(0, 大腿屈 − 75°)，连续（站姿 Θ=0 即 W1，Θ≥12° 还原原衬衫形状，不按姿势开关）；'
  '驱动 `site/jointcorr-waist.js`（新增，fb945df9，经 jointfix import）；`site/jointfix.js` 换 w2（dee936f7：在 s2 4933a877 上加 corrW 驱动；另修 morph 法线：GLTFLoader 对缺 NORMAL 的槽用底法线本身补齐，现置零，修前 corrW 法线增量被 corrS 槽稀释；模型无 corrW 时与 s2 逐行为相同） | '
  '站姿正面侧腰尖点 左/右 20.8/17.5→13.8/10.7；弯腰无变差；遗留：右下摆尖点 7.0→11.9。'
  f'本地测试（断言未改、未放宽）：{tests}。{heap} | '
  '`versions/model-joint-r3-2026-12-04/merge-w2/`（progress.txt、site/ 受测站点副本、qa/tests/、deploy-MD5SUMS）；来源 `waist-w2/final/`（README.md、MD5SUMS、params-w1.json、params-w2d.json、w-build.mjs、w2-corr.mjs） | '
  f'{depC}（分支 model-joint-r1；未合 main、无 tag、未上生产） | 待开哥视觉验收 |')

cl = open(R + 'CHANGELOG.md', encoding='utf8').read()
if re.search(r'^\| 37 \|', cl, flags=re.M):
  cl = re.sub(r'^\| 37 \|.*$', lambda m: row, cl, flags=re.M)
else:
  m = list(re.finditer(r'^\| 36 \|.*$', cl, flags=re.M))[-1]; cl = cl[:m.end()] + '\n' + row + cl[m.end():]
open(R + 'CHANGELOG.md', 'w', encoding='utf8').write(cl)

v = open(R + 'VERSIONS.md', encoding='utf8').read()
rowV = ('| **model-joint-r3-w2**（腰侧 W2） | 2026-12-05 | model-joint-r3-s2 + 模型 coach-v6j.glb 换 w2（9e28f182：s2 上衬衫静止网格侧腰平顺 + 衬衫追加 corrW 1 个 morph）+ jointfix.js w2（dee936f7，含 morph 法线补齐置零）+ 新增 jointcorr-waist.js（fb945df9）；其余文件不变；不含肩 S3；`?model=v5`/`v3r3`、`?ssol=0` 照旧；分享码与 V5 互通 | 预览候选（待开哥视觉验收；未合 main、未上生产） | '
  '`versions/model-joint-r3-2026-12-04/merge-w2/site/`（来源 waist-w2/final；分支 model-joint-r1） | `versions/model-joint-r3-2026-12-04/merge-w2/deploy-MD5SUMS` | ' + depV + ' |')
if 'model-joint-r3-w2**' in v:
  v = re.sub(r'^\| \*\*model-joint-r3-w2\*\*.*$', lambda m: rowV, v, flags=re.M)
else:
  old = re.search(r'^\| \*\*model-joint-r3-s2\*\*.*$', v, flags=re.M)
  k = old.group(0).replace('| **model-joint-r3-s2**（', '| model-joint-r3-s2（', 1).replace('| 预览候选（待开哥视觉验收；未合 main、未上生产） |', '| 过程版（已被 model-joint-r3-w2 取代；joint 现指 w2） |')
  assert k != old.group(0) and '过程版' in k
  v = v[:old.start()] + rowV + '\n' + k + v[old.end():]
open(R + 'VERSIONS.md', 'w', encoding='utf8').write(v)
print('ok')
