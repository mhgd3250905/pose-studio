# 对比图 S3r：python3 tools/sheet-r.py → qa/compare-s3r.png（V5 / k1b / 现网 / c6 / S3r [/ 合并]；开哥交叉 背面、右后20°、右侧面、俯视 + 站姿正面）
from PIL import Image, ImageDraw, ImageFont
import os
F=(os.environ['PS_FONTS_DIR']+'/NotoSansSC.ttf'); f1=ImageFont.truetype(F,22); f2=ImageFont.truetype(F,17)
M=[('v5','V5'),('k1b','k1b（S1 前）'),('cur','现网 s2 5372cac0'),('s3','c6 1b3ff905'),('s3r','S3r b13ae8cc')]
if os.path.exists('qa/cmp/m/STAND-f.png'): M.append(('m','合并 S3r+W2 38a9564d'))
R=[('CA-back','开哥交叉\n背面'),('CA-backR','开哥交叉\n右后 20°'),('CA-sideR','开哥交叉\n右侧面'),('CA-top','开哥交叉\n俯视'),('STAND-f','站姿正面')]
s=0.5; w,h=int(560*s),int(700*s); lw=110
sheet=Image.new('RGB',(lw+w*len(M),44+h*len(R)),'white'); d=ImageDraw.Draw(sheet)
for j,(k,t) in enumerate(M): d.text((lw+j*w+6,10),t,fill='black',font=f1)
for i,(n,t) in enumerate(R):
  d.multiline_text((6,44+i*h+h//2-30),t,fill='black',font=f2)
  for j,(k,_) in enumerate(M): sheet.paste(Image.open(f'qa/cmp/{k}/{n}.png').convert('RGB').resize((w,h)),(lw+j*w,44+i*h))
sheet.save('qa/compare-s3r.png'); print(sheet.size)
