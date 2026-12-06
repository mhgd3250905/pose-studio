# python3 grid.py out.png size id dirs... ：每行一个 id，每列一个目录
import sys, glob, os
from PIL import Image, ImageDraw, ImageFont
out, size = sys.argv[1], int(sys.argv[2]); ids = sys.argv[3].split(','); dirs = sys.argv[4:]
F = ImageFont.truetype((os.environ['PS_FONTS_DIR']+'/NotoSansSC.ttf'), 16)
W = Image.new('RGB', ((size + 4) * len(dirs), (size + 22) * len(ids)), 'white'); dr = ImageDraw.Draw(W)
for r, i in enumerate(ids):
    for c, d in enumerate(dirs):
        g = sorted(glob.glob(f'{d}/{i}__*.png')); im = Image.open(g[0]).convert('RGB').resize((size, size)) if g else Image.new('RGB', (size, size), 'gray')
        x, y = c * (size + 4), r * (size + 22); W.paste(im, (x, y + 22)); dr.text((x + 4, y + 2), f'{os.path.basename(d)} · {i[:38]}', fill='black', font=F)
W.save(out)
