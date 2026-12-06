# 派生自 pose-archive/mkdocs.py：给本轮 6 个目录生成 docs/joint-r3/<目录>.md，并更新 INDEX.md 表格
# 用法：python3 mkdocs-r3.py <部署号前8位>
import os, re, glob, sys
ID = sys.argv[1]
R = (os.environ['PS_REPO']+''); TJ = R + '/tools/joint'
S = {  # dir: (part, status, deploy, summary)
 'neck-yaw': ('neck', '已部署 → 过程版', 'd735c8d7（nt1 单独上预览）；现行 ' + ID + '（#41）含之', '站姿转头颈糖纸：nt1 头扭转往下沿颈链分摊（颈代理骨）'),
 'spine-twist': ('spine', '并入 rom-r2 上预览 → 过程版', '84d2f2eb（#42 前置）；现行 ' + ID, '躯干扭转糖纸：st1 腰椎/胸椎下段代理骨沿脊柱链分摊'),
 'rom-r2': ('rom', '已部署 → 过程版', '84d2f2eb（#42 前置）；现行 ' + ID, '生理限位 rom.js（swing-twist 判定、自动夹回、训练者档）+ nt1 + st1'),
 'twist-audit': ('twist', 'nt2 已上 joint 预览（现行）', ID + '（#41）', '全关节扭转体检（分级表）+ 候选 nt2：颈自身扭转双向分摊'),
 'twist-fix2': ('twist', 'at1+ft1b 已上 joint 预览（现行）；tf1/sh1 未成', ID + '（#42）', '扭转第二轮：踝 at1、前臂 ft1b；躯干门 tf1 两次失败停、肩 sh1 未过'),
 'merge-r3': ('merge', '**现行 joint 预览**', ID + '（#41/#42）', 'rom-r2 快照 + nt2 + at1 + ft1b 合并部署'),
}
new = []
for d, (part, st, dep, summ) in S.items():
    base = f'{TJ}/{part}/{d}'
    assert os.path.isdir(base), base
    out = [f'# {d}\n', f'> 部位：{part}｜状态：{st}｜部署：{dep}', f'> 摘要：{summ}',
           f'> 脚本与参数：`tools/joint/{part}/{d}/`（数据与候选 glb 在原沙箱版本目录，见 `docs/ARTIFACTS.md`）',
           '> 以下为原版本目录 README / PATCH / REPORT / progress 原文汇总（沙箱绝对路径已换成 `$PS_*` 环境变量名）。\n']
    docs = []
    for pat in ('README.md', 'PATCH.md', 'REPORT.md', '*/README.md', '*/REPORT.md'):
        for f in sorted(glob.glob(f'{base}/{pat}')):
            if '/site' in f[len(base):]: continue
            if f not in docs: docs.append(f)
    for f in docs:
        out.append(f'\n---\n\n## 原文：{os.path.relpath(f, base)}\n')
        txt = open(f).read()
        txt = re.sub(r'^(#{1,5}) ', lambda m: '#' * min(6, len(m.group(1)) + 2) + ' ', txt, flags=re.M)
        out.append(txt)
    for f in sorted(glob.glob(f'{base}/progress.txt')):
        lines = open(f).read().rstrip('\n').split('\n')
        out.append(f'\n---\n\n## progress 结尾（{os.path.relpath(f, base)}，共 {len(lines)} 行，末 25 行）\n\n```\n' + '\n'.join(lines[-25:]) + '\n```\n')
    open(f'{R}/docs/joint-r3/{d}.md', 'w').write('\n'.join(out))
    new.append(f'| {part} | [{d}]({d}.md) | {st} | {dep} | {summ} |')
p = f'{R}/docs/joint-r3/INDEX.md'; s = open(p).read()
old = '| merge | [ol-s4c-deploy](ol-s4c-deploy.md) | **现行 joint 预览** | d9275ad2（#40） |'
assert old in s
s = s.replace(old, '| merge | [ol-s4c-deploy](ol-s4c-deploy.md) | 已部署 → 过程版 | d9275ad2（#40） |')
s = s.replace('| shoulder | [shoulder-s4](shoulder-s4.md) | s4c 已上 joint 预览（现行） |', '| shoulder | [shoulder-s4](shoulder-s4.md) | s4c 已上 joint 预览 → 过程版 |')
s = re.sub(r'\n\n## 补充', '\n' + '\n'.join(r for r in new if f'[{r.split("[")[1].split("]")[0]}]' not in s) + '\n\n## 补充', s, count=1)
s = s.rstrip('\n') + '\n| 本轮汇报 | 2026-12-07 | [REPORT-2026-12-07](REPORT-2026-12-07.md)：体检分级、已上线修复、未做成项、待定项、测试、部署、提交 |\n'
open(p, 'w').write(s)
print('docs', len(new))
