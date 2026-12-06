# 对比总图：行 = 机位，列 = 现网 / 候选 f1k / V5。python3 tools/sheet.py <shotsdir> <out.png> name1 name2 ...
import sys,glob
from PIL import Image, ImageDraw, ImageFont
d,out=sys.argv[1],sys.argv[2]; names=sys.argv[3:]
fs=glob.glob('/usr/share/fonts/**/*CJK*',recursive=True)+glob.glob((os.environ['PS_V4TEST']+'/**/*.tt*'),recursive=True)+glob.glob('/usr/share/fonts/**/*.tt*',recursive=True)
f=ImageFont.truetype(fs[0],18) if fs else ImageFont.load_default()
import os
cols=[('base','live 4015cf3c'),('cand','cand '+os.environ.get('CL','f2a')),('v5','V5')]
im0=Image.open(f'{d}/base/{names[0]}.png'); W,H=im0.size; s=float(os.environ.get("S","0.6")); w,h=int(W*s),int(H*s)
S=Image.new('RGB',(150+3*(w+6),30+len(names)*(h+6)),'white'); D=ImageDraw.Draw(S)
for c,(k,l) in enumerate(cols): D.text((150+c*(w+6)+6,4),l,fill='black',font=f)
for r,n in enumerate(names):
  D.text((4,30+r*(h+6)+h//2),n,fill='black',font=f)
  for c,(k,l) in enumerate(cols):
    try: S.paste(Image.open(f'{d}/{k}/{n}.png').convert('RGB').resize((w,h)),(150+c*(w+6),30+r*(h+6)))
    except Exception as e: D.text((150+c*(w+6)+6,30+r*(h+6)+20),'缺',fill='red',font=f)
S.save(out); print(out,S.size)
