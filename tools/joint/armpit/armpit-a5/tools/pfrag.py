# 页面描边像素 / 碎片 / 钩宽（最大连通域最上 14 px 行内的横向跨度：直线收尾≈线宽 6–9 px，回钩更宽）：python3 tools/pfrag.py <dirA> <dirB> ...  ROI = 腋区（各机位同一框），深色 = 亮度 < 75（描边墨色，同 shoulder-s2 frag.mjs 口径），连通域 8 邻接、≥4 px
import sys
from PIL import Image
ROI={'L-fz':(240,330,110,250),'L-t25z':(230,320,110,250),'R-fz':(250,340,110,250),'R-t25z':(260,350,110,250)}
def stat(f,r):
  im=Image.open(f).convert('RGB'); x0,x1,y0,y1=r; W=x1-x0; H=y1-y0; px=im.load()
  d=[[1 if (0.3*px[x,y][0]+0.59*px[x,y][1]+0.11*px[x,y][2])<75 else 0 for x in range(x0,x1)] for y in range(y0,y1)]
  seen=[[0]*W for _ in range(H)]; comps=[]
  for y in range(H):
    for x in range(W):
      if d[y][x] and not seen[y][x]:
        st=[(x,y)]; seen[y][x]=1; n=0; ys=[]; pts=[]
        while st:
          a,b=st.pop(); n+=1; ys.append(b); pts.append((a,b))
          for dx in (-1,0,1):
            for dy in (-1,0,1):
              u,v=a+dx,b+dy
              if 0<=u<W and 0<=v<H and d[v][u] and not seen[v][u]: seen[v][u]=1; st.append((u,v))
        if n>=4:
          top=min(ys); band=[a for a,b in pts if b<top+14]; comps.append((n,top+y0,max(band)-min(band)+1))
  return sum(map(sum,d)), comps
for dd in sys.argv[1:]:
  out=[]
  for k,r in ROI.items():
    t,c=stat(f'{dd}/{k}.png',r); big=max(c) if c else (0,0,0); out.append(f"{k} 深{t} 段{len(c)} {sorted([n for n,_,_ in c],reverse=True)[:4]} 主线顶14px宽{big[2]}")
  print(dd.split('/')[-1].ljust(6),' | '.join(out))
