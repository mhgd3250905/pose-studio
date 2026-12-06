import os
# 对比图拼图：python3 tools/sheet.py out.png
import sys
from PIL import Image, ImageDraw, ImageFont
F=(os.environ['PS_FONTS_DIR']+'/NotoSansSC.ttf')
f1=ImageFont.truetype(F,26); f2=ImageFont.truetype(F,19); f3=ImageFont.truetype(F,16)
COLS=[('v5','V5'),('sk2h','现网 joint 预览 sk2h（glb 9759bb7e）'),('s2','S2 最终版（sk2h + corrS，glb 5372cac0）')]
ROWS=[('stand-y0','站姿 正面：肩顶 / 腋下 / 侧躯干',(80,160,560,520)),('stand-y25','站姿 转 25°：肘外轮廓',(20,140,640,760)),
      ('noise-y25','噪点姿势（左臂前举、前臂下垂，转 25°）',(80,150,600,560)),('airchair-y0','air chair 左腋下（正面，S2 权重 0 = 现网）',(0,0,700,900)),('airchair-y-90','air chair 左腋下（侧面）',(0,0,700,900))]
CW=420; LW=40; pad=6
cells=[]
for r,lab,(x0,y0,x1,y1) in ROWS:
  sc=CW/(x1-x0); h=int((y1-y0)*sc); cells.append((r,lab,(x0,y0,x1,y1),h))
H=70+40+sum(h+pad for *_,h in cells)+60; W=LW+len(COLS)*(CW+pad)+10
S=Image.new('RGB',(W,H),'white'); d=ImageDraw.Draw(S)
d.text((10,12),'Pose Studio 肩 S2 修正层 · 同机位对比（页面渲染，屏幕空间描边，2026-12-05）',font=f1,fill='black')
for i,(c,t) in enumerate(COLS): d.text((LW+i*(CW+pad)+6,72),t,font=f2,fill='black')
y=110
for r,lab,(x0,y0,x1,y1),h in cells:
  for i,(c,_) in enumerate(COLS):
    im=Image.open(f'qa/shots/{c}-{r}.png').convert('RGB').crop((x0,y0,x1,y1)).resize((CW,h),Image.LANCZOS)
    S.paste(im,(LW+i*(CW+pad),y)); d.rectangle([LW+i*(CW+pad),y,LW+i*(CW+pad)+CW-1,y+h-1],outline=(190,190,190))
  tl=Image.new('RGB',(h,LW-6),'white'); ImageDraw.Draw(tl).text((4,6),lab,font=f3,fill=(40,40,40)); S.paste(tl.rotate(90,expand=True),(2,y))
  y+=h+pad
d.text((10,y+8),'S2：手臂下垂区（θ≤30°、侧/后侧方、扭转 ±20° 内满权，45° 淡出）把肩部还原到 S1 前的站姿外观，抬起区权重归零 = S1 肩扫描结果不变；air chair 两版逐像素同。',font=f3,fill=(60,60,60))
d.text((10,y+32),'站姿腋下描边深色像素 V5 883/906 · k1b(12e94f0c) 1321/1309 · sk2h 1805/1694 · S2 1334/1331（qa/frag.txt）',font=f3,fill=(60,60,60))
S.save(sys.argv[1]); print(S.size)
