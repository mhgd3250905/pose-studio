#!/usr/bin/env python3
import os
# merge-s3w2-deploy：仓库 docs/CHANGELOG.md 追加/替换 #37、docs/VERSIONS.md 加 s3w2 行（s2 行改过程版）。
# 用法：docs-patch.py <tests 文本文件> <heap 文本> [部署号] [提交号]
import sys, re
R = (os.environ['PS_REPO']+'/docs/')
tests = open(sys.argv[1], encoding='utf8').read().strip()
heap = sys.argv[2]
dep = sys.argv[3] if len(sys.argv) > 3 else None
com = sys.argv[4] if len(sys.argv) > 4 else None
depC = f'预览 joint **{dep}**（latest_stage deploy success；逐文件 md5 回读与本地一致，_headers X-Robots-Tag noindex 生效）' if dep else '预览 joint（部署号见 VERSIONS.md）'
depV = (f'预览 joint **{dep}**' + (f'（提交 {com}）' if com else '')) if dep else '预览 joint（部署号待补）'
row = ('| 37 | 2026-12-05（S3r + W2 研发）→ 部署 | **肩 S3 + 腰 W2 合并预览（肩胛/交叉内收修正 corrS3/corrP + 肩 180° 缝连续展开；衬衫侧腰平顺 + 弯腰 corrW 连续还原）** | '
  '接 #36 s2：交叉内收时肩背鼓包/驼峰/腋后凹口、肩 180° 缝跳变；站姿正面衬衫侧腰尖点 | '
  '模型 `site/model/coach-v6j.glb` 换 s3w2（md5 38a9564d，9,739,612 B）：s2（5372cac0）→ S3r（corrS3 槽 126–143、corrP 槽 144–155，皮肤 prim0 + 上衣 prim1 共用）→ W1 衬衫静止网格侧腰平顺 → corrW（槽 156，上衣 prim1，带 NORMAL）；重放两次逐字节一致；'
  '`site/jointfix.js` 换 s3w2（221716d3：S3r 与 W2 dee936f7 手工合并——corrS3/corrP 驱动、肩辅助骨 180° 缝沿上一帧连续展开、corrW 驱动；修 morph 法线多余补齐：缺 NORMAL 的槽法线增量置零）；新增 `site/jointcorr-scap.js`（a55eca67）、`site/jointcorr-waist.js`（fb945df9），经 jointfix import 加载 | '
  '肩 S3 + 腰 W2：交叉内收时肩背鼓包/驼峰/腋后凹口大幅减轻（左腋后 31→8 mm、右背 57→30 mm）；肩 180° 缝跳变修复（连续展开）；站姿侧腰尖点 20.8/17.5→13.8/10.7、弯腰连续还原；修 morph 法线多余补齐；遗留右下摆尖点、肩胛转轴未动、超限 46.7° 5 项。'
  f'页面 = CPU 26 姿势差 0。本地测试（断言未改、未放宽）：{tests}。{heap} | '
  '`versions/model-joint-r3-2026-12-04/merge-s3w2-deploy/`（progress.txt、site/ 受测站点副本、qa/tests/、deploy-MD5SUMS）；来源 `shoulder-s3/merge-s3w2/`（README.md、MD5SUMS、tools/build.sh）、`waist-w2/final/` | '
  f'{depC}（分支 model-joint-r1；未合 main、无 tag、未上生产） | 待开哥视觉验收 |')
cl = open(R + 'CHANGELOG.md', encoding='utf8').read()
if re.search(r'^\| 37 \|', cl, flags=re.M):
  cl = re.sub(r'^\| 37 \|.*$', lambda m: row, cl, flags=re.M)
else:
  m = list(re.finditer(r'^\| 36 \|.*$', cl, flags=re.M))[-1]; cl = cl[:m.end()] + '\n' + row + cl[m.end():]
open(R + 'CHANGELOG.md', 'w', encoding='utf8').write(cl)
v = open(R + 'VERSIONS.md', encoding='utf8').read()
rowV = ('| **model-joint-r3-s3w2**（肩 S3 + 腰 W2） | 2026-12-05 | model-joint-r3-s2 + 模型 coach-v6j.glb 换 s3w2（38a9564d：s2 上追加 corrS3 18 + corrP 12 个 morph（皮肤+上衣共用）、W1 衬衫侧腰平顺 + corrW 1 个 morph）+ jointfix.js s3w2（221716d3，含肩 180° 缝连续展开、morph 法线补齐置零）+ 新增 jointcorr-scap.js（a55eca67）、jointcorr-waist.js（fb945df9）；其余文件不变；`?model=v5`/`v3r3`、`?ssol=0` 照旧；分享码与 V5 互通 | 预览候选（待开哥视觉验收；未合 main、未上生产） | '
  '`versions/model-joint-r3-2026-12-04/merge-s3w2-deploy/site/`（来源 shoulder-s3/merge-s3w2；分支 model-joint-r1） | `versions/model-joint-r3-2026-12-04/merge-s3w2-deploy/deploy-MD5SUMS` | ' + depV + ' |')
if 'model-joint-r3-s3w2**' in v:
  v = re.sub(r'^\| \*\*model-joint-r3-s3w2\*\*.*$', lambda m: rowV, v, flags=re.M)
else:
  old = re.search(r'^\| \*\*model-joint-r3-s2\*\*.*$', v, flags=re.M)
  k = old.group(0).replace('| **model-joint-r3-s2**（', '| model-joint-r3-s2（', 1).replace('| 预览候选（待开哥视觉验收；未合 main、未上生产） |', '| 过程版（已被 model-joint-r3-s3w2 取代；joint 现指 s3w2） |')
  assert k != old.group(0) and '过程版' in k
  v = v[:old.start()] + rowV + '\n' + k + v[old.end():]
open(R + 'VERSIONS.md', 'w', encoding='utf8').write(v)
print('ok')
