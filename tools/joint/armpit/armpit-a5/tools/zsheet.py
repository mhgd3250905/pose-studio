# python3 tools/zsheet.py out.png crop(x0,y0,x1,y1) scale img1 label1 img2 label2 ...
import sys
from PIL import Image, ImageDraw, ImageFont
out=sys.argv[1]; cr=tuple(map(int,sys.argv[2].split(','))); sc=float(sys.argv[3]); a=sys.argv[4:]
ims=[(Image.open(a[i]).convert('RGB').crop(cr),a[i+1]) for i in range(0,len(a),2)]
w=int((cr[2]-cr[0])*sc); h=int((cr[3]-cr[1])*sc)
S=Image.new('RGB',(len(ims)*(w+8),h+30),'white'); d=ImageDraw.Draw(S)
try: f=ImageFont.truetype('/usr/share/fonts/truetype/noto/NotoSansCJK-Regular.ttc',16)
except Exception:
  import glob; fs=glob.glob('/usr/share/fonts/**/*CJK*',recursive=True)+glob.glob('/usr/share/fonts/**/*.tt*',recursive=True); f=ImageFont.truetype(fs[0],16) if fs else None
for i,(im,l) in enumerate(ims):
  S.paste(im.resize((w,h),Image.NEAREST),(i*(w+8),30)); d.text((i*(w+8)+4,4),l,fill='black',font=f)
S.save(out)
