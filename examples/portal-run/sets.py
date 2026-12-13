from PIL import Image,ImageDraw,ImageFilter
import numpy as np,random,math
from math import sin,cos,pi
R=random.randint;C=random.choice
H=1080
def col(c):return tuple(bytes.fromhex(c)) if isinstance(c,str) else c
def box(x,y,w,h,c):d.rectangle([x,y,x+w,y+h],col(c))
def dot(x,y,w,h,c):d.ellipse([x-w,y-h,x+w,y+h],col(c))
def poly(p,c):d.polygon(p,col(c))
def line(p,c,w=1):d.line(p,col(c),w)
def grad(y1,y2,a,b):
 for y in range(y1,y2):
  t=(y-y1)/(y2-y1);line([0,y,W,y],tuple(round(i*(1-t)+j*t) for i,j in zip(col(a),col(b))))
def new(w):
 global im,d,W
 W=w;im=Image.new('RGBA',(w,H));d=ImageDraw.Draw(im)
def save(i,key,blur,grain):
 a=im.filter(ImageFilter.GaussianBlur(blur))
 data=np.array(a)
 data[:,:,:3]=np.clip(data[:,:,:3].astype('int16')+np.random.normal(0,grain,(H,W,1)).astype('int16'),0,255)
 Image.fromarray(data).save(str(i)+key+'.png',compress_level=2)
def ridge(y,a,p,c,rough=3):
 t=R(1,10)
 pts=[(x,y+a*(.75*sin(x/p+t)+.27*sin(x/p*3.1)+.08*sin(x/27))+R(-rough,rough)) for x in range(0,W+8,6)]
 poly(pts+[(W,H),(0,H)],c)
def cloud(x,y,s,pal):
 for j,c in enumerate(pal):
  for k in range(120):
   t=random.uniform(-1,1);r=R(7,32)*s;u=x+t*155*s;v=y-(1-abs(t))*s*(R(20,92)+j*14)
   dot(u,v,r*1.4,r,c)
  for k in range(32):
   u=x+R(-200,180)*s;dot(u,y-R(2,42)*s-j*16*s,R(10,60)*s,R(1,5)*s,c)
def bush(x,y,s,pal):
 for j,c in enumerate(pal):
  for k in range(110):
   t=random.random()*6.28;r=random.random()*s
   dot(x+cos(t)*r-j*s*.12,y+sin(t)*r*.73-j*s*.21,R(3,14)*s/70,R(3,13)*s/70,c)
def village():
 grad(0,630,'58b7dc','fffadd')
 for x in range(0,W,380):cloud(x,R(220,425),R(10,23)/10,['bfdbe0','fffcdf','fffef0'])
 ridge(515,117,235,'91bac1');ridge(558,76,146,'73a599');ridge(600,65,165,'508b79')
 for x in range(0,W,26):bush(x,R(560,610),R(22,57),['487d67','699b66','93b957'])
 for x in range(0,W,180):
  y=R(530,610);w=R(80,137);roof=C(['bb613d','76483d','854234'])
  box(x,y,w,94,'f7d698');box(x+w*.68,y,w*.32,94,'b18e68')
  box(x+20,y-50,13,55,'c38d66')
  poly([(x-12,y),(x+12,y-36),(x+w-18,y-36),(x+w+10,y)],roof)
  line([x-9,y-4,x+w+6,y-4],'f29058',3)
  for u in range(x+10,x+w-9,24):box(u,y+10,10,16,'495857')
 grad(630,840,'ccda69','7fa33f')
 for j in range(1900):
  x=R(0,W);y=R(630,810);line([x,y,x+R(4,43),y-2],C(['e0da64','7ea04a','fdf395']),R(1,4))
def oldtown():
 ink='343540';ink2='797977';paper='fbf7ed'
 grad(0,670,'e6e3dc','fffefa')
 for x in range(0,W,15):
  y=R(424,526);box(x,y,14,240,'cfcdc6');line([x,y+180,x,y,x+14,y],ink2)
 for x in [280,1740,2590]:
  box(x,260,82,345,paper)
  poly([(x-8,263),(x+41,60),(x+90,263)],ink)
  for y in range(270,510,8):line([x+56,y,x+82,y-9],ink)
  dot(x+40,318,31,31,ink);dot(x+40,318,27,27,paper);line([x+29,306,x+40,318,x+54,300],ink,3)
 for x in range(-80,W,155):
  y=R(350,505)
  box(x,y,155,350,paper);box(x+12,y-66,18,66,ink)
  poly([(x-2,y),(x+14,y-54),(x+139,y-54),(x+157,y)],ink)
  for z in range(18,138,4):line([x+z,y-52,x+z-13,y-2],ink2)
  for z in [0,6,10,62,124,186,248]:line([x,y+z,x+155,y+z+R(-2,2)],ink,2)
  for z in range(0,310,5):line([x+124,y+z+15,x+154,y+z],ink2)
  for v in range(y+21,690,62):
   for u in range(x+14,x+147,37):
    box(u,v,19,32,ink);box(u+2,v+2,5,27,'aeaca4');line([u,v+11,u+19,v+11],paper,2);line([u-3,v+36,u+23,v+36],ink,2)
 grad(674,793,'999a99','eae6de')
 for j in range(850):x=R(0,W);y=R(674,771);line([x,y,x+R(5,68),y],C([paper,ink2]))
def coast():
 grad(0,350,'243b95','9281df');grad(350,624,'9281df','ffbe97')
 for x in range(0,W,310):cloud(x,R(180,444),R(8,18)/10,['fead9e','b979b4','706bc1'])
 for j in range(230):
  x=R(0,W);y=R(0,318);dot(x,y,1,1,'fffde2')
 line([220,342,1220,34],'ffd1bd',3);line([244,346,1244,32],'ffecd3')
 for j in range(130):
  x=R(0,W);y=R(420,538);dot(x,y,R(22,114),R(1,6),'ffcbab')
 ridge(599,49,172,'997fa8',1)
 for x in range(0,W,32):
  y=R(519,600);box(x,y,31,112,'64588c')
  for j in range(9):box(x+R(2,26),R(y,615),3,2,'ffe3ac')
 for x in [400,2098]:
  poly([(x-29,624),(x,335),(x+29,624)],'544e88')
  for y in [387,465,480]:box(x-21,y,42,8,'443e7c')
  dot(x,334,4,4,'ffb872')
 grad(622,825,'d58fc2','374385')
 for j in range(1900):
  x=R(0,W);y=R(625,806);dot(x,y,R(2,42),R(1,2),C(['6563ac','fcafb0','b686cf']))
 for j in range(460):
  y=R(625,799);x=R(1450-(y-625),1500+(y-625));dot(x,y,R(2,22),2,'ffdfa1')
 a=np.array(im);Y,X=np.ogrid[:H,:W];r=np.hypot(X-1470,Y-548)
 a[:,:,:3]=np.minimum(255,a[:,:,:3]+(np.exp(-r/144)*1.48+(r<46)*2)[:,:,None]*[125,101,67])
 im.paste(Image.fromarray(a))
def canyon():
 grad(0,710,'16677a','ffcc83')
 dot(1370,335,209,209,'ffe7a5')
 for i in range(86):
  x=R(0,W);y=R(85,419);w=R(40,263)
  poly([(x,y),(x+w*.45,y-R(2,15)),(x+w,y+5),(x+25,y+4)],'ffcf92')
 ridge(543,76,204,'de885e')
 for x in range(-90,W,370):
  y=R(208,466);w=R(74,238)
  poly([(x-170,700),(x,y+142),(x+25,y),(x+w,y),(x+w+24,y+167),(x+w+181,700)],'b34c3b')
  poly([(x-140,692),(x+9,y+130),(x+25,y),(x+w*.57,y),(x+w*.45,y+183),(x+w*.3,y+206)],'ea8049')
  for j in range(36):
   u=R(x+22,x+w);v=R(y,y+74);line([u,v,u-9,v+R(24,133)],C(['cc603a','ffad5e','9d403f']),R(2,8))
  line([x+25,y,x+w,y],'ffd078',7)
 ridge(644,67,176,'7a3437');ridge(712,66,220,'da663b');ridge(752,49,111,'ffae54')
