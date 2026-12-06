# 鞋口透空像素：透明导出（背景/地面 alpha=0）里，被前景包围、不连到画面边界的 alpha=0 像素（4 连通）；并报与现网相比颜色变化的像素数
import sys, os
from PIL import Image
from collections import deque
def holes(path):
    im=Image.open(path); W,H=im.size; A=im.getchannel('A').load(); seen=bytearray(W*H); q=deque()
    for x in range(W):
        for y in (0,H-1):
            if A[x,y]==0 and not seen[y*W+x]: seen[y*W+x]=1; q.append((x,y))
    for y in range(H):
        for x in (0,W-1):
            if A[x,y]==0 and not seen[y*W+x]: seen[y*W+x]=1; q.append((x,y))
    while q:
        x,y=q.popleft()
        for nx,ny in ((x+1,y),(x-1,y),(x,y+1),(x,y-1)):
            if 0<=nx<W and 0<=ny<H and not seen[ny*W+nx] and A[nx,ny]==0: seen[ny*W+nx]=1; q.append((nx,ny))
    n=0; bb=[W,H,0,0]
    for y in range(H):
        for x in range(W):
            if A[x,y]==0 and not seen[y*W+x]: n+=1; bb=[min(bb[0],x),min(bb[1],y),max(bb[2],x),max(bb[3],y)]
    return n, (bb if n else None)
def diff(a,b):
    A=Image.open(a).convert('RGB').load(); B=Image.open(b).convert('RGB').load(); W,H=Image.open(a).size
    return sum(1 for y in range(H) for x in range(W) if A[x,y]!=B[x,y])
if __name__=='__main__':
    for f in sys.argv[1:]: print(f, holes(f))
