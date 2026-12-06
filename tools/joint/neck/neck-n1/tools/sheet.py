# python3 tools/sheet.py out.png name1 name2 ... → 每行一张（列：线上 base / n1a / n1b），同机位
import sys
from PIL import Image, ImageDraw, ImageFont
out, names = sys.argv[1], sys.argv[2:]; cols = ['base', 'n1a', 'n1b']; S = 300; pad = 26
try: F = ImageFont.truetype('/usr/share/fonts/truetype/noto/NotoSansCJK-Regular.ttc', 16)
except Exception: F = ImageFont.load_default()
img = Image.new('RGB', (len(cols) * S, len(names) * (S + pad) + pad), 'white'); d = ImageDraw.Draw(img)
for j, c in enumerate(cols): d.text((j * S + 8, 4), {'base': 'live 6bd86583', 'n1a': 'n1a (k2)', 'n1b': 'n1b (k1)'}[c], fill='black', font=F)
for i, n in enumerate(names):
    y = pad + i * (S + pad); d.text((8, y + 2), n, fill='black', font=F)
    for j, c in enumerate(cols):
        im = Image.open(f'qa/shots/{c}/{n}.png').convert('RGB'); w, h = im.size; m = min(w, h); im = im.crop(((w - m) // 2, (h - m) // 2, (w + m) // 2, (h + m) // 2)).resize((S, S))
        img.paste(im, (j * S, y + pad - 4))
img.save(out); print(out, img.size)
