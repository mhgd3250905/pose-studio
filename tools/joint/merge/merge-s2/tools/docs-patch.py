#!/usr/bin/env python3
import os
# merge-s2：仓库 docs/CHANGELOG.md 追加/替换 #36、docs/VERSIONS.md 加 s2 行（sk2h 行改过程版）；$PS_WORK/pose-studio/docs/CHANGELOG.md 也追加/替换 #36。
# 用法：docs-patch.py <tests 文本文件> <heap 文本> [部署号] [提交号]
import sys, re
R = (os.environ['PS_REPO']+'/docs/')
R2 = (os.environ['PS_WORK']+'/pose-studio/docs/CHANGELOG.md')
tests = open(sys.argv[1], encoding='utf8').read().strip()
heap = sys.argv[2]
dep = sys.argv[3] if len(sys.argv) > 3 else None
com = sys.argv[4] if len(sys.argv) > 4 else None
depC = f'预览 joint **{dep}**（latest_stage deploy success；逐文件 md5 回读与本地一致，_headers X-Robots-Tag noindex 生效）' if dep else '预览 joint（部署号见 VERSIONS.md）'
depV = (f'预览 joint **{dep}**' + (f'（提交 {com}）' if com else '')) if dep else '预览 joint（部署号待补）'
row = ('| 36 | 2026-12-05（S2 研发）→ 部署 | **肩 S2 修正层 corrS（只此一项，不含腰 W1）** | '
  '接 #35 sk2h：站姿手臂下垂区肩外侧/腋下外观比 S1 之前差、肘外轮廓角外翻、噪点姿势侧躯干断线 | '
  '模型 `site/model/coach-v6j.glb` 换 s2（md5 5372cac0，6,972,136 B）：sk2h（9759bb7e）上用 s2-corr builder 只追加 12 个 morph 槽（槽 114–125，皮肤 prim0 + 上衣 prim1 共用；原 BIN/bufferView 逐字节不变）；'
  '目标 = 结点姿势下 k1b 参考模型位置 − 现模型位置，两区 Taubin 整形；驱动 `site/jointcorr-shoulder.js`（新增，08bd65af）按上臂方向 θ×φ × 扭转 ψ 分段线性连续驱动（不按姿势开关）；`site/jointfix.js` 换 s2（4933a877：只加 corrS 驱动，模型无 corrS 时与 h1 逐行为相同）。'
  '注意：未上线的 s1b 曾用同名 jointcorr-shoulder.js 与 corrS 键，格式不同，本版取代且仓库无 s1b 残留 | '
  '站姿肩外侧尖点 左/右 23.4/27.6→11.0/9.1；转 25° 腋下 29.6→4.7；肘外轮廓角回到 −5°（正面 −5.06/−5.82、转 25° −7.81；V5 −5.68/−6.48/−8.01）；肩扫描 420 变差 0；air chair 腋下局部相交 0；'
  f'肘/W1/W2–W4/W5/膝/髋回归顶点差 0。本地测试（断言未改、未放宽）：{tests}。{heap} | '
  '`versions/model-joint-r3-2026-12-04/merge-s2/`（progress.txt、site/ 受测站点副本、qa/tests/、deploy-MD5SUMS）；来源 `shoulder-s2/s2-final/`（MD5SUMS、params-s2.json、tools/s2-corr.mjs）、`shoulder-s2/README.md` | '
  f'{depC}（分支 model-joint-r1；未合 main、无 tag、未上生产） | 待开哥视觉验收 |')

def put_row(path, anchor_pat):
  cl = open(path, encoding='utf8').read()
  if re.search(r'^\| 36 \|', cl, flags=re.M):
    cl = re.sub(r'^\| 36 \|.*$', lambda m: row, cl, flags=re.M)
  else:
    m = list(re.finditer(anchor_pat, cl, flags=re.M))[-1]; cl = cl[:m.end()] + '\n' + row + cl[m.end():]
  open(path, 'w', encoding='utf8').write(cl)
put_row(R + 'CHANGELOG.md', r'^\| 35 \|.*$')
put_row(R2, r'^\| 3[0-5] \|.*$')

v = open(R + 'VERSIONS.md', encoding='utf8').read()
rowV = ('| **model-joint-r3-s2**（肩 S2 修正层 corrS） | 2026-12-05 | model-joint-r3-sk2h + 模型 coach-v6j.glb 换 s2（5372cac0：sk2h 上追加 corrS 12 个 morph，皮肤+上衣共用）+ jointfix.js s2（4933a877）+ 新增 jointcorr-shoulder.js（08bd65af）；其余文件不变；`?model=v5`/`v3r3`、`?ssol=0` 照旧；分享码与 V5 互通 | 预览候选（待开哥视觉验收；未合 main、未上生产） | '
  '`versions/model-joint-r3-2026-12-04/merge-s2/site/`（来源 shoulder-s2/s2-final；分支 model-joint-r1） | `versions/model-joint-r3-2026-12-04/merge-s2/deploy-MD5SUMS` | ' + depV + ' |')
if 'model-joint-r3-s2**' in v:
  v = re.sub(r'^\| \*\*model-joint-r3-s2\*\*.*$', lambda m: rowV, v, flags=re.M)
else:
  old = re.search(r'^\| \*\*model-joint-r3-sk2h\*\*.*$', v, flags=re.M)
  k = old.group(0).replace('| **model-joint-r3-sk2h**（', '| model-joint-r3-sk2h（', 1).replace('| 预览候选（待开哥视觉验收；未合 main、未上生产） |', '| 过程版（已被 model-joint-r3-s2 取代；joint 现指 s2） |')
  assert k != old.group(0) and '过程版' in k
  v = v[:old.start()] + rowV + '\n' + k + v[old.end():]
open(R + 'VERSIONS.md', 'w', encoding='utf8').write(v)
print('ok')
