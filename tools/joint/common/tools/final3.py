# r3 最终对比图：python3 tools/final3.py  → qa/compare/final/*.jpg（≤1.5 MB）
# 三列 = V5（外壳描边，现生产同款）/ r1（外壳描边，原 joint 预览）/ r3g2（屏幕空间描边，新 joint 预览）
import os
from PIL import Image, ImageDraw, ImageFont
D = 'qa/d2'; OUT = 'qa/compare/final'; os.makedirs(OUT, exist_ok=True)
FONT = (os.environ['PS_FONTS_DIR']+'/NotoSansSC.ttf')
FT, FH, FR = ImageFont.truetype(FONT, 26), ImageFont.truetype(FONT, 20), ImageFont.truetype(FONT, 18)
COLS = [('v5', 'V5（生产同款）'), ('r1', 'r1（原 joint 预览）'), ('r3g2', 'r3（新 joint 预览）')]
SETS = {
 '01-kaige': ('开哥撕裂分享码：同机位 + 髋部近景', [('开哥机位', 'kaige'), ('髋部前下方近景', 'kaige-hip')]),
 '02-hip-worst': ('r3 全量扫描里比 V5 差最多的 2 个髋姿势（前下方）', [('单腿 屈150° 内收15°', 'H1-f150-a-15-fl'), ('两腿 屈150° 外展15°', 'H2-f150-a15-fl')]),
 '03-regular': ('常规姿势：轮廓不变差', [('站姿', 'fit-stand'), ('深蹲', 'fit-squat'), ('弓步', 'fit-lunge'), ('举手过头', 'fit-overhead'), ('侧平举', 'fit-lateral-raise')]),
}
CW, GAP, LH, TH, HH = 380, 6, 30, 48, 34
for name, (title, rows) in SETS.items():
    cells = [(lab, [Image.open(f'{D}/{i}__{b}.png').convert('RGB').resize((CW, CW), Image.LANCZOS) for b, _ in COLS]) for lab, i in rows]
    H = TH + HH + sum(LH + CW + GAP for _ in cells); W = CW * 3 + GAP * 2
    can = Image.new('RGB', (W, H), 'white'); d = ImageDraw.Draw(can); d.text((10, 8), title, fill='black', font=FT)
    for k, (_, h) in enumerate(COLS): d.text((k * (CW + GAP) + 8, TH + 4), h, fill=(30, 60, 160) if k == 2 else (60, 60, 60), font=FH)
    y = TH + HH
    for lab, ims in cells:
        d.text((10, y + 5), lab, fill='black', font=FR); y += LH
        for k, im in enumerate(ims): can.paste(im, (k * (CW + GAP), y))
        y += CW + GAP
    f = f'{OUT}/{name}.jpg'; can.save(f, quality=86, optimize=True); print(name, W, H, os.path.getsize(f))
