# 线上对比：逐张像素差 + 拼图（左 old d9275ad2 / 右 new d735c8d7）
import sys,json
from PIL import Image, ImageChops, ImageDraw
D='qa/postcmp'; names=[j['name'] for j in json.load(open('out/jobs-postcmp.json'))]; res={}
for n in names:
  a=Image.open(f'{D}/old/{n}.png').convert('RGB'); b=Image.open(f'{D}/new/{n}.png').convert('RGB')
  d=ImageChops.difference(a,b).convert('L'); res[n]=sum(1 for v in d.getdata() if v>8)
json.dump(res,open(f'{D}/diffpx.json','w'),indent=0); print(res)
def sheet(lst,out):
  W,H=560,700; s=0.5; w,h=int(W*s),int(H*s); im=Image.new('RGB',(w*2+10,(h+18)*len(lst)),'white'); dr=ImageDraw.Draw(im)
  for i,n in enumerate(lst):
    for k,side in enumerate(['old','new']):
      im.paste(Image.open(f'{D}/{side}/{n}.png').convert('RGB').resize((w,h)),(k*(w+10),i*(h+18)+18))
    dr.text((4,i*(h+18)+3),f'{n}  old d9275ad2 | new d735c8d7  diff {res[n]} px',fill='black')
  im.save(out)
sheet(['kaige-front','kaige-side','kaige-back','stand-front'],f'{D}/post-kaige-body.png')
sheet(['kaige-nk-kaigecam','kaige-nk-front','kaige-nk-q34','kaige-nk-side','kaige-nk-back'],f'{D}/post-kaige-neck.png')
sheet(['H-y90-q34','H-y90-side','stand-nk-q34'],f'{D}/post-y90-stand.png')
