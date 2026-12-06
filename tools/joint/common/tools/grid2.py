# python3 tools/grid2.py out.jpg size dir id1,id2,... bodyA,bodyB,...  每行一个 id，每列一个 body（文件 dir/<id>__<body>.png）
import sys,os
from PIL import Image, ImageDraw, ImageFont
out,size,d,ids,bodies=sys.argv[1:6]; size=int(size); ids=ids.split(','); bodies=bodies.split(',')
labels=sys.argv[6].split(',') if len(sys.argv)>6 else bodies
try: F=ImageFont.truetype((os.environ['PS_FONTS_DIR']+'/NotoSansSC.ttf'),16)
except Exception: F=ImageFont.load_default()
W=Image.new('RGB',((size+4)*len(bodies),(size+24)*len(ids)),'white'); dr=ImageDraw.Draw(W)
for r,i in enumerate(ids):
  for c,b in enumerate(bodies):
    f=f'{d}/{i}__{b}.png'; im=Image.open(f).convert('RGB').resize((size,size)) if os.path.exists(f) else Image.new('RGB',(size,size),'gray')
    W.paste(im,(c*(size+4),r*(size+24)+24)); dr.text((c*(size+4)+4,r*(size+24)+3),f'{i}  {labels[c]}',fill='black',font=F)
W.save(out,quality=85)
