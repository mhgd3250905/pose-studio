# python3 tools/rsheet.py out.png views tags...
import sys
from PIL import Image
o,vs,ts=sys.argv[1],sys.argv[2].split(','),sys.argv[3:]
ims=[[Image.open(f'qa/raster/{t}-{v}.png') for t in ts] for v in vs]; W,H=ims[0][0].size
S=Image.new('RGB',(W*len(ts),H*len(vs)),'white')
for i,row in enumerate(ims):
  for j,im in enumerate(row): S.paste(im,(j*W,i*H))
S.save(o)
