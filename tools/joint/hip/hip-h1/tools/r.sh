# 自查光栅图（不交付）：bash tools/r.sh <glb> <pose.json> <out.png> <zoom> <VIEW 骨盆局部方向> [cx cy]
NODE_NO_WARNINGS=1 VIEW=$5 VLOC=1 timeout -s KILL 100 node tools/rast.mjs $1 $2 /tmp/r.rgb $4 ${6:-0} ${7:-0} >/dev/null && python3 -c "
from PIL import Image; Image.frombytes('RGB',(640,640),open('/tmp/r.rgb','rb').read()).save('$3')"
