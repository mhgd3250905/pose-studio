# qa/compare-s4.png：行 = 机位，列 = 线上 / s4a / s4b；另输出像素差计数
import sys,os
from PIL import Image, ImageDraw, ImageChops
names=sorted({f[:-4] for f in os.listdir('qa/shots/base')}, key=lambda s:int(s.split('-')[0]))
sel=sys.argv[1].split(',') if len(sys.argv)>1 else names; out=sys.argv[2] if len(sys.argv)>2 else 'qa/compare-s4.png'
cols=["base","s4a","s4b","s4c"]; sc=0.5; W,H=int(560*sc),int(700*sc)
im=Image.new('RGB',(W*4+120,H*len(sel)+24),'white'); d=ImageDraw.Draw(im)
for j,c in enumerate(['base(live 1ec689a1)','s4a','s4b','s4c']): d.text((120+j*W+5,5),c,fill='black')
for i,n in enumerate(sel):
  d.text((5,24+i*H+5),n,fill='black'); A=Image.open(f'qa/shots/base/{n}.png').convert('RGB')
  for j,c in enumerate(cols):
    B=Image.open(f'qa/shots/{c}/{n}.png').convert('RGB'); im.paste(B.resize((W,H)),(120+j*W,24+i*H))
    if c!='base': dif=ImageChops.difference(A,B).convert('L').point(lambda v:255 if v>24 else 0); print(n,c,'diffpx',sum(1 for v in dif.getdata() if v))
im.save(out); print(out, im.size)
