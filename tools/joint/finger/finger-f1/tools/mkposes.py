import os
# 手指/手体检姿势表：python3 tools/mkposes.py out/poses-finger.json
# 欧拉 XYZ（three.js 'XYZ'：q = qx·qy·qz），右侧镜像 (x,-y,-z,w)，与 app.js setJointEuler / JOINTS mirror 一致。
# 手 UI 限位（app.js JOINTS leftHand）：扭转 [-25,25]，桡/尺偏 [-35,30]，屈/伸 [-75,75]；前臂旋前/旋后 [-90,90]、屈肘 [-150,0]。
# 手指无骨骼、无滑杆（glb 手 prim4 指部 100% 绑 Hand 骨）→ 能扫的只有腕/前臂/臂，以及各底版/开哥姿势。
import json, math, sys, subprocess
V = (os.environ['PS_JOINT']+'')
SITE = V + '/finger-f1/site'
def qe(x, y, z):
    x, y, z = [a * math.pi / 360 for a in (x, y, z)]
    cx, sx, cy, sy, cz, sz = math.cos(x), math.sin(x), math.cos(y), math.sin(y), math.cos(z), math.sin(z)
    return [round(v, 6) for v in (sx*cy*cz + cx*sy*sz, cx*sy*cz - sx*cy*sz, cx*cy*sz + sx*sy*cz, cx*cy*cz - sx*sy*sz)]
mir = lambda q: [q[0], -q[1], -q[2], q[3]]
PEL = [0, 0.9633286653284275, 0.0082285]
stand = json.load(open(V + '/shoulder-s2/out/pose-stand.json'))
out = []
def add(id_, set_, q, p=PEL, A=None): out.append({'id': id_, 'set': set_, 'q': q, 'p': p, 'A': A or {}})
def both(base, joint, e):
    q = dict(base); q['left' + joint] = qe(*e); q['right' + joint] = mir(qe(*e)); return q
add('REST', 'REST', {})
add('STAND', 'REF', stand['q'], stand['p'])
# 1) 站姿（手自然下垂贴腿）× 腕全范围降采样：扭转 3 × 偏 3 × 屈伸 5 = 45（含 000 = STAND 同值，跳过）
for tw in (-25, 0, 25):
    for dv in (-35, 0, 30):
        for fx in (-75, -40, 0, 40, 75):
            if tw == dv == fx == 0: continue
            add(f'SW-t{tw}-d{dv}-f{fx}', 'SW', both(stand['q'], 'Hand', (tw, dv, fx)), stand['p'], {'hand': [tw, dv, fx]})
# 2) 站姿 × 前臂旋前/旋后 ±90 × 腕屈伸/偏 角点 = 8
for pr in (-90, 90):
    for (dv, fx) in ((0, -75), (0, 75), (-35, 0), (30, 0)):
        q = both(stand['q'], 'Hand', (0, dv, fx)); fq = stand['q']['leftForearm']
        # 前臂：保留站姿屈肘 8°，叠加旋前/旋后（欧拉 x）
        q['leftForearm'] = qe(pr, -8, 0); q['rightForearm'] = mir(qe(pr, -8, 0))
        add(f'SP-p{pr}-d{dv}-f{fx}', 'SP', q, stand['p'], {'pron': pr, 'hand': [0, dv, fx]})
# 3) T 字（REST）× 腕角点 = 6（手悬空，只看形变/刚性）
for e in ((0, -35, -75), (0, 30, 75), (0, -35, 75), (0, 30, -75), (-25, 0, 0), (25, 0, 0)):
    add('TW-t%d-d%d-f%d' % e, 'TW', both({}, 'Hand', e), PEL, {'hand': list(e)})
# 4) 接触类典型手位（两侧对称）：叉腰、合掌、抱臂（前臂叠）、手放大腿前、手背后、抱头、手撑膝；各 × 腕 0/屈/伸
def arm(ua, fa, h):
    q = {}; q['leftUpperArm'] = qe(*ua); q['rightUpperArm'] = mir(qe(*ua)); q['leftForearm'] = qe(*fa); q['rightForearm'] = mir(qe(*fa)); q['leftHand'] = qe(*h); q['rightHand'] = mir(qe(*h)); return q
CT = {
  'hip':    ((0, 0, -55), (0, -110, 0), (0, 0, 0)),       # 叉腰：上臂放下 55°，屈肘 110°
  'pray':   ((-60, -80, -20), (0, -120, 0), (0, 0, 0)),   # 合掌：前屈 80 + 内旋，屈肘 120
  'cross':  ((-40, -80, -30), (0, -130, 0), (0, 0, 0)),   # 抱臂
  'thigh':  ((0, -20, -75), (0, -15, 0), (0, 0, 0)),      # 手放大腿前
  'back':   ((40, 25, -70), (0, -90, 0), (0, 0, 0)),      # 手背后
  'head':   ((0, -30, 60), (0, -140, 0), (0, 0, 0)),      # 抱头
  'chest':  ((0, -60, -30), (90, -135, 0), (0, 0, 0)),    # 手扶胸
}
for k, (ua, fa, h) in CT.items():
    for (tag, he) in (('n', (0, 0, 0)), ('f', (0, 0, 75)), ('e', (0, 0, -75)), ('u', (0, 30, 0)), ('r', (0, -35, 0))):
        add(f'CT-{k}-{tag}', 'CT', arm(ua, fa, he), PEL, {'ua': ua, 'fa': fa, 'hand': list(he)})
# 5) 底版动画（首帧；托马斯全旋取 6 帧）+ 开哥 air chair 种子
for f in ['bboy-airchair-a-v3r3', 'bboy-airchair-b-v3r3', 'bboy-handstand-v3r3', 'bboy-onehand-v3r3', 'bboy-sanjiaocheng-v3r3', 'bboy-stand-v3r3']:
    d = json.load(open(f'{SITE}/anim/{f}.json')); fr = d['frames'][0]; add('B-' + f.replace('-v3r3', ''), 'B', fr['q'], fr['p'])
d = json.load(open(f'{SITE}/anim/flare-arm8legs-v3r3.json')); n = len(d['frames'])
for i in range(6):
    k = i * n // 6; fr = d['frames'][k]; add(f'B-flare-f{k}', 'B', fr['q'], fr['p'])
try:
    import os
    code = json.load(open(SITE + '/seed-assets.json'))['assets'][0]['code']; open('/tmp/ff1-seed.txt', 'w').write(code)
    r = subprocess.run(['node', V + '/finger-f1/tools/decode.mjs', '/tmp/ff1-seed.txt'], capture_output=True, text=True).stdout.strip().split('\n')[-1]
    o = json.loads(r); st = o.get('state', o)
    q = st.get('q') or st.get('local'); p = st.get('p') or st.get('pelvis') or PEL
    if q: add('K-airchair-a-01', 'B', q, p)
    else: print('seed: no q keys', list(st.keys())[:10], file=sys.stderr)
except Exception as e: print('seed decode fail', e, file=sys.stderr)
json.dump(out, open(sys.argv[1], 'w'))
from collections import Counter; print(len(out), Counter(p['set'] for p in out))
