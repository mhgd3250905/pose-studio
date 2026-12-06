import os
# 对比图：python3 tools/wa-fig.py → qa/fig/wa-compare-wrist.jpg、wa-compare-regress.jpg、wa-compare-regular.jpg
import json
from PIL import Image, ImageDraw, ImageFont
F = (os.environ['PS_SYSROOT']+'/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc')
fT, fS, fX = ImageFont.truetype(F, 30), ImageFont.truetype(F, 21), ImageFont.truetype(F, 19)
TJ = {m: json.load(open(f'qa/fig/tear-fig-{m}.json')) for m in ['r3c15', 'wa']}
TS = {m: json.load(open(f'qa/fig/tear-scan-{m}.json')) for m in ['r3c15', 'wa']}   # 扫描机位（近）
VN = ['左前臂上方', '左前臂下方', '右前臂上方', '右前臂下方']
def half(f, right): im = Image.open(f).convert('RGB'); w, h = im.size; return im.crop((w // 2 if right else 0, 0, w if right else w // 2, h))
def fig(out, title, rows, note):
    S = 400; lab = 300; top = 120; cols = [('r3c15', False, 'r3c15（现网）'), ('r3c15', True, 'r3c15 · 撕裂像素标紫'), ('wa', False, 'W-A'), ('wa', True, 'W-A · 撕裂像素标紫')]
    M = Image.new('RGB', (lab + S * 4, top + len(rows) * (S + 10) + 30 + 28 * len(note)), 'white'); d = ImageDraw.Draw(M)
    d.text((20, 15), title, font=fT, fill='black')
    for j, (_, _, cap) in enumerate(cols): d.text((lab + j * S + 10, top - 40), cap, font=fS, fill='#333')
    for i, row in enumerate(rows):
        pid, v, cap = row[:3]; scan = len(row) > 3; y = top + i * (S + 10)
        for k, line in enumerate(cap.split('\n')): d.text((12, y + 120 + 28 * k), line, font=fX, fill='black')
        for j, (m, mark, _) in enumerate(cols):
            M.paste(half(f'qa/fig/{"img-scan" if scan else "img"}/{pid}__v{v}__{m}.png', mark).resize((S, S)), (lab + j * S, y))
            t = (TS if scan else TJ)[m][pid][v]['tear']; d.text((lab + j * S + 8, y + S - 30), f'撕裂 {t}', font=fX, fill='#a0a')
    for k, t in enumerate(note): d.text((20, top + len(rows) * (S + 10) + 10 + 28 * k), t, font=fX, fill='#222')
    M.save(out, quality=88)
fig('qa/fig/wa-compare-wrist.jpg', 'W-A 对比 ①：最差腕姿势 + 肘屈 90°+旋前 90°（出图机位 1.0 m，屏幕空间描边）', [
    ('REST-W', 0, '静止\n左前臂上方'), ('W3-p90-f-80-d30', 0, 'W3-p90-f-80-d30\n旋前旋后 +90 掌屈 80 偏 30\n左前臂上方'), ('W3-p90-f-80-d30', 1, 'W3-p90-f-80-d30\n左前臂下方'),
    ('W5-e90-p90-f0', 0, 'W5-e90-p90-f0\n肘屈 90 + 旋前旋后 +90\n左前臂上方'), ('W5-e90-p90-f0', 1, 'W5-e90-p90-f0\n左前臂下方')],
    ['左截面比 s=0（肘）：W3-p90-f-80-d30 0.53 → 0.99；W5-e90-p90-f0 0.83 → 1.11（s=−0.1：0.47 → 0.73）。腕区局部相交 W3-p90-f-80-d30 左 180 → 227（腕口两层皮，W-B 的对象）。',
     '「撕裂」= 该机位关注区内落在连续表面上的描边像素（越少越好）；机位随前臂骨走，所以两版画面里前臂朝向相同、手的位置相同。'])
fig('qa/fig/wa-compare-regress.jpg', 'W-A 对比 ②：变差项（右侧旋前 +90° 前臂上段短线、肘屈 135°+旋前旋后 −30° 的肘窝）', [
    ('W2-p90-f0', 2, 'W2-p90-f0\n右前臂上方（出图机位）'), ('W2-p90-f0', 3, 'W2-p90-f0\n右前臂下方（出图机位）'), ('W2-p90-f0', 3, 'W2-p90-f0\n右前臂下方\n（扫描近机位）', 1),
    ('W5-e135-p-30-f0', 0, 'W5-e135-p-30-f0\n肘屈 135 旋前旋后 −30\n左前臂上方'), ('W5-e135-p-30-f0', 1, 'W5-e135-p-30-f0\n左前臂下方')],
    ['W2-p90-f0 右：扫描近机位（第 3 行）下方视角 撕裂 10 → 123，是前臂上段（肘下约 1/4）一道短线：扭转链头几节把肌肉鼓包转开后表面微凹，被屏幕空间描边画出；出图机位（1 m）0 → 4。',
     '另：同姿势腕区局部相交 0 → 11（腕口「手」图元与前臂皮两层权重不同，扭转分摊到腕口后相对转十几度互穿；图像上看不出，W-B 统一腕口权重可消）。',
     'W5-e135-p-30 肘区局部相交 左 91 → 121、右 50 → 106：肘端不再整体绕上臂轴甩，屈肘折缝的朝向随摆动轴变（README 风险 1），肘窝两侧挤压对数增加；截面、翻折变化小。'])
# 常规姿势 / 开哥分享码
REG = 'qa/reg'
rows = [('fit-overhead', '常规 举手（逐像素相同）'), ('fit-lateral-raise', '常规 侧平举（逐像素相同）'), ('kaige', '开哥分享码（左前臂 φ=111.6°）')]
S = 520; lab = 330; top = 110; M = Image.new('RGB', (lab + 2 * S, top + len(rows) * (S + 10) + 120), 'white'); d = ImageDraw.Draw(M)
d.text((20, 15), 'W-A 对比 ③：常规姿势与开哥分享码（r3c15 | W-A）', font=fT, fill='black'); d.text((lab + 10, top - 38), 'r3c15（现网）', font=fS, fill='#333'); d.text((lab + S + 10, top - 38), 'W-A', font=fS, fill='#333')
for i, (pid, cap) in enumerate(rows):
    y = top + i * (S + 10); d.text((12, y + S // 2 - 15), cap, font=fX, fill='black')
    for j, m in enumerate(['r3c15', 'wa']): M.paste(Image.open(f'{REG}/{m}/{pid}__{m}.png').convert('RGB').resize((S, S)), (lab + j * S, y))
d.text((20, top + len(rows) * (S + 10) + 10), '常规 8 个姿势（站/深蹲/弓步/举手/侧平举/髋最差 3 个）r3c15 与 W-A 逐像素相同。', font=fX, fill='#222')
d.text((20, top + len(rows) * (S + 10) + 40), '开哥姿势只在左前臂（前臂扭转 φ=111.6°，即举起的那只手臂）有差：肘端不再拧细；手骨世界位置/朝向逐值相同。', font=fX, fill='#222')
d.text((20, top + len(rows) * (S + 10) + 70), '分享码载入后各关节四元数、再导出的分享码两版完全相同。', font=fX, fill='#222')
M.save('qa/fig/wa-compare-regular.jpg', quality=88)
