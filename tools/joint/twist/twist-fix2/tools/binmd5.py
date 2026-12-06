# python3 tools/binmd5.py a.glb [b.glb ...] → 每个 glb 的 BIN 块 md5 与 JSON 长度
import sys, struct, hashlib
for f in sys.argv[1:]:
    b = open(f, 'rb').read(); jl = struct.unpack('<I', b[12:16])[0]; o = 20 + jl; bl = struct.unpack('<I', b[o:o+4])[0]
    print(f, 'JSON', jl, 'BIN', bl, hashlib.md5(b[o+8:o+8+bl]).hexdigest())
