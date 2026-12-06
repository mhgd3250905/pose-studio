import os
# 体检姿势表（降采样，复用各子任务原姿势定义；踝按 app.js JOINTS 限位 + 同一欧拉 XYZ/镜像约定新生成）
# python3 tools/mkaudit.py out/poses-audit.json
import json, sys, math
V = (os.environ['PS_JOINT']+'')
L = lambda f: json.load(open(f))
out = []
def add(P, set_, **kw):
    q = dict(P['q']); out.append({'id': P['id'], 'set': set_, 'q': q, 'p': P.get('p'), 'A': P.get('A', P.get('L')), **kw})
sns = {p['id']: p for p in L(V + '/shoulder-s2/out/poses-sns.json')}
add(sns['REST'], 'REST')
stand = L(V + '/shoulder-s2/out/pose-stand.json'); out.append({'id': 'STAND', 'set': 'G', 'q': stand['q'], 'p': stand['p'], 'A': {}})
# 肩：x{-90,0,90} × y{-135,-90,0,50} × z{-100,0,100} + 过顶(θ≥160) + 交叉内收
for x in (-90, 0, 90):
    for y in (-135, -90, 0, 50):
        for z in (-100, 0, 100):
            add(sns[f'S-x{x}-y{y}-z{z}'], 'S')
ids = {p['id'] for p in out}
extra = [p for p in sns.values() if p['set'] == 'S' and p['id'] not in ids and (p['A']['th'] >= 160 or ('交叉内收' in p['A']['tags'] and p['A']['th'] >= 60))]
extra.sort(key=lambda p: (-p['A']['th']))
for p in extra[:10]: add(p, 'S')
# 颈：x{-45,0,50} × y{-60,0,60} × z{-35,0,35}（去 000）
for x in (-45, 0, 50):
    for y in (-60, 0, 60):
        for z in (-35, 0, 35):
            if x == y == z == 0: continue
            add(sns[f'N-x{x}-y{y}-z{z}'], 'N')
# 腰：SL x{-30,0,25,50} × y{-30,0,30} × z{-25,0,25} 取轴向+两两；胸 ST 角点 8；全躯干 SF 10
for x in (-30, 0, 25, 50):
    for y in (-30, 0, 30):
        for z in (-25, 0, 25):
            nz = (x != 0) + (y != 0) + (z != 0)
            if nz == 0 or nz == 3: continue
            add(sns[f'SL-x{x}-y{y}-z{z}'], 'SL')
for x in (-20, 35):
    for y in (-30, 30):
        for z in (-20, 20):
            add(sns[f'ST-x{x}-y{y}-z{z}'], 'ST')
for k in ['SF-min-0-0', 'SF-max-0-0', 'SF-0-min-0', 'SF-0-0-min', 'SF-0-0-max', 'SF-max-max-0', 'SF-max-0-max', 'SF-min-0-max', 'SF-max-max-max', 'SF-min-min-min']:
    add(sns[k], 'SF')
# 肘：e{0,60,90,135,150} × p{-90,-30,0,30,90}
el = {p['id']: p for p in L(V + '/elbow-e2/out/poses-elbow.json')}
for e in (0, 60, 90, 135, 150):
    for pp in (-90, -30, 0, 30, 90):
        add(el[f'X-e{e}-p{pp}-f0'], 'E')
# 腕/前臂：W1 屈伸×偏 9、W2 旋前×屈 9、W3 4、W4 3、W5 屈肘×旋×屈腕 9
wr = {p['id']: p for p in L(V + '/wrist-wa/qa/all-poses.json')}
def pick(pref, cond, n=99):
    c = [p for p in wr.values() if p.get('set') == pref and cond(p['A'])]
    return c[:n]
for p in pick('W1', lambda A: A['flex'] in (-80, 0, 80) and A['dev'] in (-30, 0, 30) and not (A['flex'] == 0 and A['dev'] == 0)): add(p, 'W')
for p in pick('W2', lambda A: A['pron'] in (-90, 0, 90) and A['flex'] in (-80, 0, 80) and not (A['pron'] == 0 and A['flex'] == 0)): add(p, 'W')
for p in pick('W3', lambda A: A['pron'] in (-90, 90) and A['flex'] in (-80, 80)): add(p, 'W')
for p in pick('W4', lambda A: A['pron'] in (-90, 90) or A['htw'] == 25, 3): add(p, 'W')
for p in pick('W5', lambda A: A['elb'] in (45, 90, 135) and A['pron'] in (-90, 0, 90) and A['flex'] in (-80, 80) and (A['pron'] != 0 or A['elb'] == 90)): add(p, 'W')
# 髋：h108 降采样 + 外展 abd + fit + 开哥
h108 = L(V + '/hip-h1/out/poses-hip108.json')
for p in h108:
    Lr = p['L']
    if p['set'] in ('H1', 'H2') and Lr[0] % 60 == 0 and Lr[1] in (-30, 0, 30, 60): add(p, 'H', sides=p.get('sides'))
    elif p['set'] == 'H3' and p['id'] in ('H3-L135_60-R135_60', 'H3-L0_60-R90_60', 'H3-L135_-30-R135_60', 'H3-L90_60-R90_60'): add(p, 'H', sides=p.get('sides'))
abd = L(V + '/hip-h1/out/poses-abd.json')
for p in abd:
    if p['set'] == 'A' and p['L'][2] in (-60, 0, 60) and p['L'][1] in (45, 90) and p['L'][0] in (-30, 45, 90): add(p, 'H', sides=p.get('sides'))
    if p['id'] in ('kaige-airchair', 'kaige-tear'): add(p, 'H', sides=['left', 'right'])
for p in L(V + '/hip-h1/out/poses-fit.json'):
    if p['id'] not in {o['id'] for o in out}: add(p, 'H', sides=['left', 'right'])
# 膝：k{0,60,90,120,135,150} × r{-30,0,30} × h{0,90}（knee）+ 155/165/175 × r{-30,0} × h{0,90}
kn = {p['id']: p for p in L(V + '/knee-k2/out/poses-knee.json')}
k165 = {p['id']: p for p in L(V + '/knee-k2/out/poses-k165.json')}
for h in (0, 90):
    for k in (0, 60, 90, 120, 135, 150):
        for r in (-30, 0, 30):
            i = f'K-h{h}-k{k}-r{r}'
            if i in kn: add(kn[i], 'K')
    for k in (155, 165, 175):
        for r in (-30, 0):
            i = f'K-h{h}-k{k}-r{r}'
            if i in k165: add(k165[i], 'K')
# 踝（新生成，同欧拉 XYZ，右侧镜像 (x,-y,-z,w)）：x{-25,0,50} × y{-30,0,30} × z{-25,0,25} 去 000
def qE(x, y, z):
    x, y, z = [math.radians(v) for v in (x, y, z)]
    c1, c2, c3 = math.cos(x / 2), math.cos(y / 2), math.cos(z / 2); s1, s2, s3 = math.sin(x / 2), math.sin(y / 2), math.sin(z / 2)
    return [round(s1*c2*c3 + c1*s2*s3, 6), round(c1*s2*c3 - s1*c2*s3, 6), round(c1*c2*s3 + s1*s2*c3, 6), round(c1*c2*c3 - s1*s2*s3, 6)]   # three.js XYZ
for x in (-25, 0, 50):
    for y in (-30, 0, 30):
        for z in (-25, 0, 25):
            if x == y == z == 0: continue
            q = qE(x, y, z); out.append({'id': f'F-x{x}-y{y}-z{z}', 'set': 'F', 'q': {'leftFoot': q, 'rightFoot': [q[0], -q[1], -q[2], q[3]]}, 'A': {'x': x, 'y': y, 'z': z}})
# 肩过顶连续性路径 SP（上举 z 70→100 步 2.5，y 0/−45/−90，x 0）：查 180° 缝跳变
for y in (0, -45, -90):
    for i in range(13):
        z = 70 + 2.5 * i; q = qE(0, y, z)
        out.append({'id': f'SP-y{y}-z{z}', 'set': 'SP', 'q': {'leftUpperArm': q, 'rightUpperArm': [q[0], -q[1], -q[2], q[3]]}, 'A': {'x': 0, 'y': y, 'z': z}})
# 去重
seen = set(); o2 = []
for p in out:
    if p['id'] in seen: continue
    seen.add(p['id']); o2.append(p)
json.dump(o2, open(sys.argv[1], 'w'))
import collections; print(len(o2), dict(collections.Counter(p['set'] for p in o2)))
