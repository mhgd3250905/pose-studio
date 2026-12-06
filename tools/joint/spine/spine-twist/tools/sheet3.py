# python3 tools/sheet2.py <shotsdir> out.png nameA nameB ... → 每格一对（左 base 现网 / 右 nt1 候选），每行 2 对
import sys, os
from PIL import Image, ImageDraw, ImageFont
sd, out, names = sys.argv[1], sys.argv[2], sys.argv[3:]; S = 340; pad = 30; per = 2
try: F = ImageFont.truetype('/usr/share/fonts/truetype/noto/NotoSansCJK-Regular.ttc', 18)
except Exception: F = ImageFont.load_default()
rows = (len(names) + per - 1) // per; img = Image.new('RGB', (per * 2 * S + (per - 1) * 12, rows * (S + pad)), 'white'); d = ImageDraw.Draw(img)
for k, n in enumerate(names):
    r, c = divmod(k, per); x0 = c * (2 * S + 12); y = r * (S + pad)
    for j, col in enumerate(['base', 'st1']):
        im = Image.open(f'{sd}/{col}/{n}.png').convert('RGB'); w, h = im.size; m = min(w, h); im = im.crop(((w - m) // 2, (h - m) // 2, (w + m) // 2, (h + m) // 2)).resize((S, S)); img.paste(im, (x0 + j * S, y + pad))
    d.text((x0 + 6, y + 4), f'{n}   L: live d735c8d7 | R: st1 candidate', fill='black', font=F)
img.save(out); print(out, img.size)
