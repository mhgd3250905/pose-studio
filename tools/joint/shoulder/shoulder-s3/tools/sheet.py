import os
# 对比图：python3 tools/sheet.py → qa/compare-s3-a.png（开哥交叉 4 机位）、qa/compare-s3-b.png（站姿/过顶耸肩/air chair）
from PIL import Image, ImageDraw, ImageFont
F=(os.environ['PS_FONTS_DIR']+'/NotoSansSC.ttf'); f1=ImageFont.truetype(F,24); f2=ImageFont.truetype(F,17)
M=[('v5','V5'),('k1b','k1b（S1 前）'),('cur','现网 s2 5372cac0'),('s3','S3 final 1b3ff905')]
R=[('CA-back','开哥交叉\n背面'),('CA-backR','开哥交叉\n右后 20°'),('CA-sideR','开哥交叉\n右侧面'),('CA-top','开哥交叉\n俯视'),('STAND-f','站姿正面'),('OVH-back','举手过顶\n+耸肩15°\n背面'),('AIR-f','air chair')]
s=0.5; w,h=int(560*s),int(700*s); lw=120
for part,rows in [('a',R[:4]),('b',R[4:])]:
  sheet=Image.new('RGB',(lw+w*4,44+h*len(rows)),'white'); d=ImageDraw.Draw(sheet)
  for j,(k,t) in enumerate(M): d.text((lw+j*w+8,8),t,fill='black',font=f1)
  for i,(n,t) in enumerate(rows):
    d.multiline_text((6,44+i*h+h//2-30),t,fill='black',font=f2)
    for j,(k,_) in enumerate(M): sheet.paste(Image.open(f'qa/cmp/{k}/{n}.png').convert('RGB').resize((w,h)),(lw+j*w,44+i*h))
  sheet.save(f'qa/compare-s3-{part}.png'); print(part, sheet.size)
