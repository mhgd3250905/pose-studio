# python3 pair.py out.png size dirA dirB id1 id2 ... : 每行 [A | B]，左 A 右 B
import sys
from PIL import Image, ImageDraw, ImageFont
out, size, A, B, *ids = sys.argv[1:]; size = int(size)
try: F = ImageFont.truetype((os.environ['PS_FONTS_DIR']+'/NotoSansSC.ttf'), 18)
except Exception:
    import glob; fs = glob.glob((os.environ['PS_WORK']+'/**/NotoSans*SC*.[ot]tf'), recursive=True); F = ImageFont.truetype(fs[0], 18) if fs else ImageFont.load_default()
import glob, os
def find(d, i): g = sorted(glob.glob(f'{d}/{i}__*.png')); return Image.open(g[0]).convert('RGB').resize((size, size)) if g else Image.new('RGB', (size, size), 'gray')
W = Image.new('RGB', (size * 2 + 6, (size + 28) * len(ids)), 'white'); dr = ImageDraw.Draw(W)
for r, i in enumerate(ids):
    y = r * (size + 28); dr.text((6, y + 4), f'{i}   左：{os.path.basename(A)}   右：{os.path.basename(B)}', fill='black', font=F)
    W.paste(find(A, i), (0, y + 28)); W.paste(find(B, i), (size + 6, y + 28))
W.save(out)
