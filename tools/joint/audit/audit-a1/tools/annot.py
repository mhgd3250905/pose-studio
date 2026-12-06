# 标注：python3 tools/annot.py <out.png> <cols> <title> shot1[:label] shot2 ...  （shot = qa/shots/<name>，读同名 .json 的 marks 画圈）
import sys, json, os
from PIL import Image, ImageDraw, ImageFont
out, cols, title = sys.argv[1], int(sys.argv[2]), sys.argv[3]; items = sys.argv[4:]
FONT = None
for f in [(os.environ['PS_SYSROOT']+'/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc'), '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc', '/usr/share/fonts/truetype/wqy/wqy-microhei.ttc', '/usr/share/fonts/truetype/droid/DroidSansFallbackFull.ttf']:
    if os.path.exists(f): FONT = f; break
fnt = lambda s: ImageFont.truetype(FONT, s) if FONT else ImageFont.load_default()
W, H = 360, 450; tiles = []
for it in items:
    path, _, lab = it.partition(':'); im = Image.open(path + '.png').convert('RGB'); sx, sy = W / im.width, H / im.height; im = im.resize((W, H)); d = ImageDraw.Draw(im)
    js = path + '.json'
    if os.path.exists(js):
        for x, y, t in json.load(open(js))['marks']:
            x, y = x * sx, y * sy
            if 0 <= x <= W and 0 <= y <= H: d.ellipse([x - 16, y - 16, x + 16, y + 16], outline=(230, 20, 20), width=3); d.text((x + 18, y - 10), t, fill=(230, 20, 20), font=fnt(15))
    d.rectangle([0, H - 26, W, H], fill=(255, 255, 255)); d.text((4, H - 24), lab or os.path.basename(path), fill=(0, 0, 0), font=fnt(15)); tiles.append(im)
rows = (len(tiles) + cols - 1) // cols; S = Image.new('RGB', (cols * (W + 4), rows * (H + 4) + 40), 'white'); ImageDraw.Draw(S).text((6, 6), title, fill=(0, 0, 0), font=fnt(22))
for i, t in enumerate(tiles): S.paste(t, ((i % cols) * (W + 4), 40 + (i // cols) * (H + 4)))
S.save(out); print(out, S.size, 'font', FONT)
