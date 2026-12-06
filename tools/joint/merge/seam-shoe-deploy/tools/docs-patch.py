#!/usr/bin/env python3
import os
# seam-shoe-deploy：仓库 docs/CHANGELOG.md 加/替换 #38、docs/VERSIONS.md 加 seam-shoe 行（s3w2 行改过程版）、$PS_WORK/versions/VERSIONS.md 加/替换一行。
# 用法：docs-patch.py <tests 文本> <heap 文本> [部署号] [提交号] [文档补号提交]
import sys, re
R = (os.environ['PS_REPO']+'/docs/'); WV = (os.environ['PS_WORK']+'/versions/VERSIONS.md')
tests = open(sys.argv[1], encoding='utf8').read().strip(); heap = sys.argv[2]
dep = sys.argv[3] if len(sys.argv) > 3 else None; com = sys.argv[4] if len(sys.argv) > 4 else None; com2 = sys.argv[5] if len(sys.argv) > 5 else None
depC = f'预览 joint **{dep}**（latest_stage deploy success；逐文件 md5 回读与本地一致，_headers X-Robots-Tag noindex 生效）' if dep else '预览 joint（部署号见 VERSIONS.md）'
depV = (f'预览 joint **{dep}**' + (f'（提交 {com}）' if com else '')) if dep else '预览 joint（部署号待补）'
row = ('| 38 | 2026-12-05（体检 #3/#10 修正）→ 部署 | **腰缝与鞋口：双屈髋衬衫/裤子腰缝开裂 3.2 mm→0（衬衫 corrHS 同驱动）；鞋帮双面背面暗色，跖屈鞋口透空归零；遗留跖屈侧视脚跟几何缝** | '
  '接 #37 s3w2：双屈髋（髋屈 ≥ 90°）时衬衫下摆与裤腰之间缝隙开裂（髋修正 corr 只作用在裤子）；跖屈/内外翻时从鞋口看进去透空（鞋帮单面） | '
  '模型 `site/model/coach-v6j.glb` 换 seam-shoe（md5 098b646d，9,763,884 B）：s3w2（38a9564d）上只追加 corrHS 18 个 morph（槽 157–174，上衣 prim1，衬衫 48 个缝点取裤侧 corr 同值，其余顶点 0；原 BIN 逐字节保留）；'
  '`site/jointfix.js` 换 seam-shoe（90b1f83e：GROUPS 加 corrHS，权重与 corr 同一 corrWeights；模型无 corrHS 时行为不变）；`site/toon-r6.js` 换 seam-shoe（cbbf2f95：v6j 鞋帮单独材质 DoubleSide + SHOEIN 背面暗色，`?shoein=0` 可关；V5/v3r3 不变） | '
  '腰缝：audit H 组 3.214→0、髋 108 组 3.231→0、双屈髋扫描 96 组 3.221→0、不对称深屈 552 组 3.453→0；变化只在衬衫 48 个缝点，h108/abd/audit H+K 区域指标变差 0，页面 = CPU 衬衫/裤差 0。'
  '鞋口：跖屈 50 + 内旋/内翻 前/转 25°/俯视透空 294/1015/1074→0，跖屈 50 转 25°/俯视 764/275→0，背屈 + 外旋外翻后视 847→0；站姿全身 4 视角逐像素差 0。遗留：跖屈侧视脚跟后上方袜子与鞋跟领口间几何缝 86 px（改材质改不掉）。'
  f'本地测试（断言未改、未放宽）：{tests}。{heap} | '
  '`versions/model-joint-r3-2026-12-04/seam-shoe-deploy/`（progress.txt、site/ 受测站点副本、deploy-MD5SUMS、qa/readback.txt）；来源与测试 `seam-shoe/`（README.md、tools/build.sh、tools/hs-corr.mjs、qa/tests/） | '
  f'{depC}（分支 model-joint-r1；未合 main、无 tag、未上生产） | 待开哥视觉验收 |')
cl = open(R + 'CHANGELOG.md', encoding='utf8').read()
if re.search(r'^\| 38 \|', cl, flags=re.M): cl = re.sub(r'^\| 38 \|.*$', lambda m: row, cl, flags=re.M)
else:
  m = list(re.finditer(r'^\| 37 \|.*$', cl, flags=re.M))[-1]; cl = cl[:m.end()] + '\n' + row + cl[m.end():]
open(R + 'CHANGELOG.md', 'w', encoding='utf8').write(cl)
v = open(R + 'VERSIONS.md', encoding='utf8').read()
rowV = ('| **model-joint-r3-seamshoe**（腰缝 + 鞋口） | 2026-12-05 | model-joint-r3-s3w2 + 模型 coach-v6j.glb 换 seam-shoe（098b646d：s3w2 上追加 corrHS 18 个 morph（上衣，衬衫腰缝点与裤子 corr 同驱动））+ jointfix.js seam-shoe（90b1f83e）+ toon-r6.js seam-shoe（cbbf2f95：v6j 鞋帮双面、背面暗色，`?shoein=0` 可关）；其余文件不变；`?model=v5`/`v3r3`、`?ssol=0` 照旧；分享码与 V5 互通 | 预览候选（待开哥视觉验收；未合 main、未上生产） | '
  '`versions/model-joint-r3-2026-12-04/seam-shoe-deploy/site/`（来源 seam-shoe；分支 model-joint-r1） | `versions/model-joint-r3-2026-12-04/seam-shoe-deploy/deploy-MD5SUMS` | ' + depV + ' |')
if 'model-joint-r3-seamshoe**' in v: v = re.sub(r'^\| \*\*model-joint-r3-seamshoe\*\*.*$', lambda m: rowV, v, flags=re.M)
else:
  old = re.search(r'^\| \*\*model-joint-r3-s3w2\*\*.*$', v, flags=re.M)
  k = old.group(0).replace('| **model-joint-r3-s3w2**（', '| model-joint-r3-s3w2（', 1).replace('| 预览候选（待开哥视觉验收；未合 main、未上生产） |', '| 过程版（已被 model-joint-r3-seamshoe 取代；joint 现指 seamshoe） |')
  assert k != old.group(0) and '过程版' in k
  v = v[:old.start()] + rowV + '\n' + k + v[old.end():]
open(R + 'VERSIONS.md', 'w', encoding='utf8').write(v)
if dep:
  w = open(WV, encoding='utf8').read()
  rowW = (f'| joint-r3 腰缝 + 鞋口 seam-shoe（体检 #3：s3w2 上追加 corrHS 18 个 morph，衬衫腰缝点与裤子 corr 同驱动；#10：v6j 鞋帮双面、背面暗色；**已上线 joint 预览**） | 2026-12-05 | model-joint-r3-2026-12-04/seam-shoe-deploy/（progress.txt、site/ 受测并部署站点、deploy-MD5SUMS、qa/readback.txt）；来源与测试 seam-shoe/（README.md、qa/tests/） | '
    f'部署 **{dep}**（joint，deploy success，md5 逐文件回读一致，_headers X-Robots-Tag 生效、robots.txt Disallow /），分支 model-joint-r1 @ {com}' + (f'（文档补号 {com2}）' if com2 else '') +
    f'；coach-v6j.glb 098b646d、jointfix.js 90b1f83e、toon-r6.js cbbf2f95；双屈髋腰缝开裂 3.2 mm→0；跖屈鞋口透空归零；遗留跖屈侧视脚跟几何缝 86 px；{tests}；{heap}；未合 main、无 tag、未上生产 |')
  if '腰缝 + 鞋口 seam-shoe' in w: w = re.sub(r'^\| joint-r3 腰缝 \+ 鞋口 seam-shoe.*$', lambda m: rowW, w, flags=re.M)
  else:
    m = re.search(r'^\| joint-r3 肩 S3r \+ 腰 W2 合并 s3w2.*$', w, flags=re.M); w = w[:m.end()] + '\n' + rowW + w[m.end():]
  open(WV, 'w', encoding='utf8').write(w)
print('ok')
