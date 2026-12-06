import os
# 现网 vs 候选 对比图（同机位）：qa/compare-seam.png、qa/compare-shoe.png
import sys; sys.path.insert(0,'tools')
from PIL import Image, ImageDraw, ImageFont
from collections import deque
F=(os.environ['PS_SYSROOT']+'/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc')
font=ImageFont.truetype(F,22); small=ImageFont.truetype(F,18)
def holemask(tp):
    im=Image.open(tp); W,H=im.size; A=im.getchannel('A').load(); seen=bytearray(W*H)
    q=deque([(x,y) for x in range(W) for y in (0,H-1) if A[x,y]==0]+[(x,y) for y in range(H) for x in (0,W-1) if A[x,y]==0])
    for x,y in q: seen[y*W+x]=1
    while q:
        x,y=q.popleft()
        for nx,ny in ((x+1,y),(x-1,y),(x,y+1),(x,y-1)):
            if 0<=nx<W and 0<=ny<H and not seen[ny*W+nx] and A[nx,ny]==0: seen[ny*W+nx]=1; q.append((nx,ny))
    return [(x,y) for y in range(H) for x in range(W) if A[x,y]==0 and not seen[y*W+x]]
def sheet(rows, cols, out, title, crop, scale=1.0):
    cw=int((crop[2]-crop[0])*scale); ch=int((crop[3]-crop[1])*scale); top=50; lab=56
    S=Image.new('RGB',(cw*len(cols)+10*(len(cols)+1), top+len(rows)*(ch+lab+10)),'white'); d=ImageDraw.Draw(S); d.text((10,10),title,fill='black',font=font)
    for r,(rl,files) in enumerate(rows):
        y=top+r*(ch+lab+10)
        for c,(cl,img) in enumerate(zip(cols,files)):
            x=10+c*(cw+10); S.paste(img.crop(crop).resize((cw,ch),Image.LANCZOS),(x,y+lab)); d.text((x,y+30),cl,fill='black',font=small)
        d.text((10,y+2),rl,fill='black',font=font)
    S.save(out)
def load(p): return Image.open(p).convert('RGB')
def hl(base, tp):
    im=load(base); P=im.load()
    for x,y in holemask(tp): P[x,y]=(255,0,255)
    return im
# 腰缝
rows=[]
for n,l in [('seam-H2-f150','双屈髋 150°（腰缝 3.21→0 mm）'),('seam-H2-f120','双屈髋 120°（2.92→0 mm）'),('seam-A-L105_0-R150_-30','不对称 L105/R150 内收30（3.45→0 mm）')]:
    rows.append((l,[load(f'qa/final/base/{n}.png'),load(f'qa/final/cand/{n}.png')]))
sheet(rows,['现网 c99cbe3e','候选 SS'],'qa/compare-seam.png','#3 腰缝：前腹右侧近景（同机位，相机 yaw −20° 距 0.12 m 对准缝点）',(0,180,560,560),1.0)
# 鞋口
rows=[]
for n,l in [('ank-F-x50-y-30-z-25-up','跖屈50+内旋30+内翻25 俯视35°'),('ank-F-x50-y-30-z-25-t25','跖屈50+内旋30+内翻25 转25°'),('ank-F-x50-y0-z0-t25','跖屈50 转25°'),('ank-F-x50-y0-z0-up','跖屈50 俯视35°')]:
    b=f'qa/shots/base/{n}'; c=f'qa/shots/cand/{n}'
    rows.append((l,[load(b+'.png'),hl(b+'.png',b+'-t.png'),load(c+'.png')]))
sheet(rows,['现网','现网（透空像素标品红）','候选 SS'],'qa/compare-shoe.png','#10 踝跖屈鞋口：近景（同机位，品红 = 透过鞋口看到的背景）',(0,180,560,560),0.8)
print('ok')
