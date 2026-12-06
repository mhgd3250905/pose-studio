# r3h19 最终对比图：cd <r3 版本目录> && python3 tools/final4.py → qa/compare/final/*.jpg（≤1.5 MB）
# 三列 = V5（外壳描边，现生产同款）/ r1（外壳描边，原 joint 预览）/ r3h19（屏幕空间描边，新 joint 预览）；原图 qa/d3/<id>__<列>.png（tools/shots3.mjs + qa/jobs-final3.json）
import os
from PIL import Image, ImageDraw, ImageFont
D = 'qa/d3'; OUT = 'qa/compare/final'; os.makedirs(OUT, exist_ok=True)
FONT = (os.environ['PS_FONTS_DIR']+'/NotoSansSC.ttf')
FT, FH, FR = ImageFont.truetype(FONT, 26), ImageFont.truetype(FONT, 20), ImageFont.truetype(FONT, 18)
COLS = [('v5', 'V5（生产同款，外壳描边）'), ('r1', 'r1（原 joint 预览）'), ('r3h19', 'r3h19（新 joint 预览，屏幕空间描边）')]
SETS = {
 '01-kaige': ('开哥撕裂分享码：他的机位 / 正面 / 髋部前下方近景', [('开哥机位', 'kaige'), ('正面', 'kaige-front'), ('髋部前下方近景', 'kaige-hip')]),
 '02-hip-worst': ('全量扫描最差髋姿势（前下方近景）', [('单腿 屈150° 内收15°（r3g2 最差）', 'H1-f150-a-15-fl'), ('两腿 屈150° 外展15°（r3g2 次差 / r3h19 次差）', 'H2-f150-a15-fl'), ('两腿 屈150° 不外展（r3h19 最差）', 'H2-f150-a0-fl')]),
 '03-regular': ('常规姿势：轮廓不变差', [('站姿', 'fit-stand'), ('深蹲', 'fit-squat'), ('弓步', 'fit-lunge'), ('举手过头', 'fit-overhead'), ('侧平举', 'fit-lateral-raise')]),
}
CW, GAP, LH, TH, HH = 400, 6, 30, 48, 34
for name, (title, rows) in SETS.items():
    cells = []
    for lab, i in rows:
        ims = [Image.open(f'{D}/{i}__{b}.png').convert('RGB') for b, _ in COLS]
        ims = [im.resize((CW, round(CW * im.height / im.width)), Image.LANCZOS) for im in ims]; cells.append((lab, ims))
    if name == '03-regular':  # 常规姿势横排更紧凑：每行一个姿势，三列；高 533 的竖图
        pass
    H = TH + HH + sum(LH + ims[0].height + GAP for _, ims in cells); W = CW * 3 + GAP * 2
    can = Image.new('RGB', (W, H), 'white'); d = ImageDraw.Draw(can); d.text((10, 8), title, fill='black', font=FT)
    for k, (_, h) in enumerate(COLS): d.text((k * (CW + GAP) + 8, TH + 4), h, fill=(30, 60, 160) if k == 2 else (60, 60, 60), font=FH)
    y = TH + HH
    for lab, ims in cells:
        d.text((10, y + 5), lab, fill='black', font=FR); y += LH
        for k, im in enumerate(ims): can.paste(im, (k * (CW + GAP), y))
        y += ims[0].height + GAP
    f = f'{OUT}/{name}.jpg'; q = 88
    while True:
        can.save(f, quality=q, optimize=True)
        if os.path.getsize(f) <= 1.5e6 or q <= 60: break
        q -= 6
    print(name, W, H, q, os.path.getsize(f))
