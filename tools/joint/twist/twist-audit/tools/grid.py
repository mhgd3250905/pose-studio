# python3 tools/grid.py out.png cols label1=path1 label2=path2 ...（每格缩放到 300×375）
import sys
from PIL import Image, ImageDraw, ImageFont
out, cols, items = sys.argv[1], int(sys.argv[2]), sys.argv[3:]; Wc, Hc, pad = 300, 375, 22
try: F = ImageFont.truetype('/usr/share/fonts/truetype/noto/NotoSansCJK-Regular.ttc', 15)
except Exception: F = ImageFont.load_default()
rows = (len(items) + cols - 1) // cols; img = Image.new('RGB', (cols * Wc, rows * (Hc + pad)), 'white'); d = ImageDraw.Draw(img)
for k, it in enumerate(items):
    lab, p = it.split('=', 1); r, c = divmod(k, cols)
    im = Image.open(p).convert('RGB').resize((Wc, Hc)); img.paste(im, (c * Wc, r * (Hc + pad) + pad)); d.text((c * Wc + 4, r * (Hc + pad) + 2), lab, fill='black', font=F)
img.save(out); print(out, img.size)
