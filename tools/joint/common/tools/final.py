# 最终对比图：python3 final.py <qa/compare 目录>
# 每张图：标题 + 列头（v3r3 / V5 / v6j）+ 每行一个机位（左侧行说明）；同时存 png 与 jpg
import os, sys
from PIL import Image, ImageDraw, ImageFont
C = sys.argv[1]; OUT = f'{C}/final'; os.makedirs(OUT, exist_ok=True)
FONT = (os.environ['PS_FONTS_DIR']+'/NotoSansSC.ttf')
FT, FH, FR = ImageFont.truetype(FONT, 26), ImageFont.truetype(FONT, 20), ImageFont.truetype(FONT, 18)
COLS = [('v3r3', 'v3r3（线上现用模型）'), ('v5', 'V5（带腕修复）'), ('v6j', 'v6j 关节 r1（新）')]
FULLCROP = (40, 120, 600, 540)  # 全身图裁掉空白
SETS = {
 '01-ref1-shoulder-wrist': ('参考图 1 同款：肩衔接 + 手腕（air chair 举臂）', [
   ('全身 · air chair A', 'full/{b}/bboy-airchair-a__{b}.png', FULLCROP),
   ('近景 · 参考图 1 左肩（红箭头 2）', 'close/{b}/ref1-kaige-airchair-a-01--leftUpperArm__{b}.png', None),
   ('近景 · 参考图 1 左手腕（红箭头 1）', 'close/{b}/ref1-kaige-airchair-a-01--leftHand__{b}.png', None),
   ('近景 · air chair A 左肩', 'close/{b}/bboy-airchair-a--leftUpperArm__{b}.png', None)]),
 '02-ref2-hip': ('参考图 2 同类：大角度屈髋 / 外展，大腿根（后 / 侧视）', [
   ('高抬腿 左髋', 'close/{b}/ref2-hip-highleg--leftThigh__{b}.png', None),
   ('高抬腿 右髋（屈膝腿）', 'close/{b}/ref2-hip-highleg--rightThigh__{b}.png', None),
   ('屈髋 120° + 外展 45°（后视）', 'close/{b}/sweep-hip-flex120-abd45--leftThigh__{b}.png', None),
   ('屈髋 140°（侧后视）', 'close/{b}/sweep-hip-flex140-abd0--leftThigh__{b}.png', None)]),
 '03-regular-poses': ('常规姿势不变差：举手过头 / 深蹲 / 站姿', [
   ('全身 · 举手过头', 'full/{b}/fit-overhead__{b}.png', (120, 40, 520, 640)),
   ('近景 · 举手过头 左肩', 'close/{b}/fit-overhead--leftUpperArm__{b}.png', None),
   ('近景 · 深蹲 左髋', 'close/{b}/fit-squat--leftThigh__{b}.png', None),
   ('近景 · 站姿 左肩', 'close/{b}/fit-stand--leftUpperArm__{b}.png', None)]),
}
CW = 420; GAP = 6; LH = 30; TH = 48; HH = 34
for name, (title, rows) in SETS.items():
    cells = []
    for lab, pat, crop in rows:
        ims = []
        for b, _ in COLS:
            im = Image.open(f'{C}/' + pat.format(b=b)).convert('RGB')
            if crop: im = im.crop(crop)
            ims.append(im.resize((CW, round(CW * im.height / im.width)), Image.LANCZOS))
        cells.append((lab, ims))
    H = TH + HH + sum(LH + r[1][0].height + GAP for r in cells)
    W = CW * 3 + GAP * 2
    can = Image.new('RGB', (W, H), 'white'); d = ImageDraw.Draw(can)
    d.text((10, 8), title, fill='black', font=FT)
    for i, (_, h) in enumerate(COLS):
        d.text((i * (CW + GAP) + 8, TH + 4), h, fill=(30, 60, 160) if i == 2 else (60, 60, 60), font=FH)
    y = TH + HH
    for lab, ims in cells:
        d.text((10, y + 5), lab, fill='black', font=FR); y += LH
        for i, im in enumerate(ims): can.paste(im, (i * (CW + GAP), y))
        y += ims[0].height + GAP
    can.save(f'{OUT}/{name}.png', optimize=True)
    can.save(f'{OUT}/{name}.jpg', quality=88, optimize=True)
    print(name, W, H, os.path.getsize(f'{OUT}/{name}.png'), os.path.getsize(f'{OUT}/{name}.jpg'))
