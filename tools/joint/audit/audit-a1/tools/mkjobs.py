# 出图任务表：python3 tools/mkjobs.py out/poses-audit.json out/scan.json out/jobs.json
import json, sys, math
P = {p['id']: p for p in json.load(open(sys.argv[1]))}; R = json.load(open(sys.argv[2]))
def qE(x, y, z):
    x, y, z = [math.radians(v) / 2 for v in (x, y, z)]
    c1, c2, c3 = math.cos(x), math.cos(y), math.cos(z); s1, s2, s3 = math.sin(x), math.sin(y), math.sin(z)
    return [s1*c2*c3 + c1*s2*s3, c1*s2*c3 - s1*c2*s3, c1*c2*s3 + s1*s2*c3, c1*c2*c3 - s1*s2*s3]
# 自定义：肩 180° 缝两侧
P['SEAM-z90.0'] = {'q': {'leftUpperArm': qE(-90, -90, 89.5)}, 'p': None}
P['SEAM-z90.5'] = {'q': {'leftUpperArm': qE(-90, -90, 90.5)}, 'p': None}
def marks(pid, regs):
    v = R.get(pid); out = []
    if not v: return out
    for rk in regs:
        g = v.get(rk)
        if not g: continue
        if g.get('atL'): out.append(g['atL'] + [f"L{g['L']}"])
        if g.get('atF') and g['F'] >= 5: out.append(g['atF'] + [f"F{g['F']}"])
        bfm = max(g['ras'].values(), key=lambda s: s['bf'])
        if bfm['bf'] >= 20 and bfm['at']: out.append(bfm['at'] + [f"BF{bfm['bf']}"])
    if v['seam']['mm'] >= 1: out.append(v['seam']['at'][:3] + [f"缝{v['seam']['mm']}mm"])
    return out
J = []
def add(group, pid, tgt, dist, views, regs, pitch=0, extra=None):
    for vn, yaw in views:
        m = marks(pid, regs) + (extra or [])
        J.append({'name': f'{group}-{pid}-{vn}', 'pose': {'q': P[pid]['q'], 'p': P[pid].get('p')}, 'yaw': yaw, 'pitch': pitch, 'dist': dist, 'tgt': tgt, 'marks': m})
V3 = [('f', 0), ('s', 90), ('t25', 25)]
# 站姿：全身 + 局部
STAND_MARK = [[0.165, 1.286, -0.0, '腋顶'], [-0.167, 1.289, 0, '腋顶'], [0.15, 1.10, 0.0, '腰侧'], [-0.15, 1.10, 0.0, '腰侧']]
add('00stand', 'STAND', 1.0, 2.9, V3, [], extra=STAND_MARK)
add('00stand', 'STAND', [0.16, 1.22, 0], 0.75, [('fz', 0), ('t25z', 25), ('bz', 160)], [], extra=STAND_MARK[:1] + STAND_MARK[2:3])
add('00stand', 'STAND', [0.0, 1.08, 0], 0.9, [('waist-f', 0), ('waist-m25', -25)], [], extra=STAND_MARK[2:])
for pid in ['N-x50-y0-z0', 'N-x-45-y-60-z35', 'N-x0-y-60-z35']: add('01neck', pid, 'neck', 0.7, [('f', 0), ('s', 90), ('t25', 25)], ['Nk'])
for pid in ['SEAM-z90.0', 'SEAM-z90.5']: add('02sh', pid, 'leftUpperArm', 0.9, [('f', 0), ('b', 180), ('s', 90)], [])
for pid in ['S-x90-y-90-z-100', 'S-x0-y-135-z0', 'S-x-45-y-135-z33']: add('02sh', pid, 'leftUpperArm', 0.9, V3, ['ShL'])
for pid in ['X-e135-p-30-f0', 'X-e150-p0-f0', 'X-e60-p-90-f0']: add('03elb', pid, 'leftForearm', 0.6, V3, ['ElL'])
for pid in ['W1-f80-d30', 'W1-f-80-d-30', 'W2-p90-f80']: add('04wr', pid, 'leftHand', 0.45, [('f', 0), ('s', 90), ('t25', 25), ('b', 180)], ['WrL'])
for pid in ['SL-x25-y0-z0', 'SF-max-0-0', 'ST-x35-y30-z20', 'SL-x0-y-30-z25']: add('05spine', pid, 'spineLower', 1.1, V3, ['Lu', 'Th'])
for pid in ['H2-f150-a0-fl', 'H2-f120-a0', 'H3-L135_-30-R135_60']: add('06hip', pid, 'pelvis', 1.2, V3, ['HpL', 'HpR', 'Lu'])
for pid in ['K-h0-k150-r-30', 'K-h0-k175-r-30', 'K-h90-k165-r-30', 'K-h0-k135-r0']: add('07knee', pid, 'leftShin', 0.8, V3, ['KnL'])
for pid in ['F-x50-y-30-z-25', 'F-x-25-y30-z-25', 'F-x50-y0-z0']: add('08ank', pid, 'leftFoot', 0.6, [('f', 0), ('s', 90), ('t25', 25), ('b', 180)], ['AnL'])
json.dump(J, open(sys.argv[3], 'w')); print(len(J))
