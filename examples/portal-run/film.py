from PIL import Image,ImageDraw,ImageFilter,ImageChops
import numpy as np,random,subprocess,sys,math
from math import sin,cos,pi
from functools import lru_cache
S=['ghibli','pen','shinkai','gouache']
W,H=1920,1080
@lru_cache(2)
def layers(i):
 return [Image.open(str(i)+k+'.png').convert('RGBA') for k in ['far','mid','road']]
@lru_cache(80)
def actor(i,n):
 return Image.open(f'{S[i]}/frame_{n:04}.png').resize((816,816),Image.Resampling.LANCZOS)
def scene(i,n):
 t=n-i*90+27
 far,mid,road=layers(i)
 def cut(layer,v):
  x=int(t*v);return layer.crop((x,0,x+W,H))
 a=cut(far,5.7).convert('RGB')
 for layer,v in [(mid,21.2),(road,47.6)]:
  q=cut(layer,v);a.paste(q,(0,0),q)
 r=random.Random(58)
 d=ImageDraw.Draw(a,'RGBA')
 for k in range(61):
  x=(r.randint(0,2047)-n*r.uniform(7,22))%2048;y=(r.randint(0,1080)+n*2+26*sin(n*.07+k))%1080
  c=[(255,249,141,172),(45,42,52,120),(251,209,255,193),(255,232,116,180)][i]
  if i==0:d.polygon([(x-10,y+4),(x,y-3),(x+10,y-3),(x,y+4)],fill=(131,166,45,201))
  else:d.line([x,y,x+r.randint(2,16),y-2],c,r.randint(1,3))
 return a
def runner(a,i,n):
 h=[2,1,0,0,0,1,2,24,43,23][n%10]
 d=ImageDraw.Draw(a,'RGBA')
 for j in range(10):
  w=229-j*12;v=21-j;d.ellipse([935-w,925-v,935+w,925+v],fill=(35,18,46,12-h//7))
 if n%10<7:
  x=1120-(n%10)*47.6
  for j in range(5):d.ellipse([x-68+j*6,911+j,x+66-j*6,931-j],fill=(24,19,36,24))
 b=actor(i,n%20);a.paste(b,(516,194),b)
def frame(n):
 i=int((n+45)//90);q=n-90*i
 if i in (0,4) or abs(q)>25:
  k=min(3,n//90);a=scene(k,n);runner(a,k,n);return a
 x=925-q*47.6
 a=scene(i-1,n);b=scene(i,n)
 left=x-124;right=x+124
 # The aperture widens towards the new world while the near jamb passes in front.
 z=max(0,min(1,(q+14)/14));z=z*z*(3-2*z)
 edge=right+z*1880
 mask=Image.new('L',(W,H));m=ImageDraw.Draw(mask)
 top1=94-z*174;top2=163-z*330;bot1=1001+z*192;bot2=857+z*390
 m.polygon([(left,top1),(edge,top2),(edge,bot2),(left,bot1)],255)
 mask=mask.filter(ImageFilter.GaussianBlur(3+z*9))
 a.paste(b,(0,0),mask)
 gold='#fbb748';ivory='#fffadd';dark='#542943'
 def arch(near):
  d=ImageDraw.Draw(a,'RGBA')
  u=left if near else right;top=94 if near else 163;bt=1001 if near else 857
  size=21 if near else 15
  for j in range(10,0,-1):
   w=size+j*8;d.rectangle([u-w,top,u+w,bt],(255,189,77,9))
  d.rectangle([u-size,top,u+size,bt],dark)
  for off,w,c in [(-.82,3,gold),(-.52,5,'#a3593a'),(.25,5,gold),(.64,7,ivory)]:
   h=u+off*size;d.line([h,top,h,bt],c,w)
  for y in [top+15,bt-25]:
   d.rectangle([u-size-6,y-12,u+size+6,y+12],dark)
   for j in [-11,-5,10]:d.line([u-size-6,y+j,u+size+6,y+j],gold,4)
  for y in [top+73,bt-83]:
   d.polygon([(u,y-27),(u+10,y),(u,y+27),(u-10,y)],gold);d.ellipse([u-4,y-5,u+4,y+5],ivory)
 arch(False)
 d=ImageDraw.Draw(a,'RGBA')
 for width,c in [(54,dark),(45,gold),(37,dark),(14,'#bb6a43'),(6,ivory)]:
  d.line([left-34,85,right+32,164],c,width)
 d.polygon([(x,60),(x+30,125),(x,182),(x-30,111)],gold)
 d.polygon([(x,74),(x+22,125),(x,166),(x-22,111)],dark)
 d.ellipse([x-10,109,x+10,129],ivory)
 d.line([left,997,right,856],gold,9);d.line([left,997,right,856],ivory,4)
 # Use the identical pose in the two media and split the body at the doorway.
 old=a.copy();runner(old,i-1,n);runner(a,i,n)
 yy,xx=np.ogrid[:H,:W]
 boundary=x+16*np.sin(.013*yy+q*.48)+6*np.cos(.036*yy+q*.21)
 mix=np.clip(.5+(boundary-xx)/84,0,1)
 feather=Image.fromarray(np.uint8(mix*mix*(3-2*mix)*255))
 a.paste(old,(0,0),feather)
 arch(True)
 d=ImageDraw.Draw(a,'RGBA')
 r=random.Random(47)
 for j in range(158):
  u=x+r.uniform(-245,240)+sin(q*.18+j)*42;v=(r.uniform(0,1050)-q*r.uniform(2,11))%1050
  s=r.uniform(1,8)*(.65+.35*sin(q*.3+j));d.polygon([(u-s,v),(u-1,v-1),(u,v-2*s),(u+1,v-1),(u+s,v),(u+1,v+1),(u,v+2*s),(u-1,v+1)],(255,246,167,210))
 light=math.exp(-q*q/22)
 if light>.01:
  for j in range(1,16):
   w=j*21;d.rectangle([x-w,0,x+w,H],(255,232,167,int(light*12)))
 return a
if __name__=='__main__':
 if 'preview' in sys.argv:
  grid=Image.new('RGB',(1440,1080))
  for j,n in enumerate([8,77,85,89,94,99,134,215,310]):
   a=frame(n);grid.paste(a.resize((480,270)),(j%3*480,j//3*270));a.save(f'frame{n}.jpg',quality=94)
  grid.crop((0,0,1440,810)).save('review.png')
 else:
  p=subprocess.Popen('ffmpeg -loglevel error -y -f rawvideo -pix_fmt rgb24 -s 1920x1080 -framerate 30 -i - -an -c:v libx264 -preset fast -crf 16 -pix_fmt yuv420p -movflags +faststart silent.mp4'.split(),stdin=subprocess.PIPE)
  for n in range(360):
   p.stdin.write(frame(n).tobytes())
   if n%60==0:print(n,flush=True)
  p.stdin.close();assert p.wait()==0
