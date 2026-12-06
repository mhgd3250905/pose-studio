import os
# 颈扫描姿势表（降采样 ~100）：neck Euler XYZ（three 约定，同 app 滑块），可选 head
# python3 tools/mkposes.py out/poses-neck.json
import json, math, sys
V=(os.environ['PS_JOINT']+'')
def q_xyz(x, y, z):
    r = math.pi/180; c1, c2, c3 = math.cos(x*r/2), math.cos(y*r/2), math.cos(z*r/2); s1, s2, s3 = math.sin(x*r/2), math.sin(y*r/2), math.sin(z*r/2)
    return [round(s1*c2*c3 + c1*s2*s3, 6), round(c1*s2*c3 - s1*c2*s3, 6), round(c1*c2*s3 + s1*s2*c3, 6), round(c1*c2*c3 - s1*s2*s3, 6)]
sns = {p['id']: p for p in json.load(open(V + '/shoulder-s2/out/poses-sns.json'))}
chk = sns['N-x-45-y-60-z-35']; assert max(abs(a-b) for a, b in zip(q_xyz(-45, -60, -35), chk['q']['neck'])) < 1e-5, (q_xyz(-45,-60,-35), chk['q'])
out = [dict(sns['REST'], set='REST')]; seen = set()
def fmt(v): return ('%g' % v)
def add(x, y, z, hx=0, hy=0, hz=0, tag=''):
    pid = f'N-x{fmt(x)}-y{fmt(y)}-z{fmt(z)}' + (f'-h{fmt(hx)}_{fmt(hy)}_{fmt(hz)}' if (hx or hy or hz) else '')
    if pid in seen or (x == y == z == 0 and not (hx or hy or hz)): return
    seen.add(pid); q = {'neck': q_xyz(x, y, z)}
    if hx or hy or hz: q['head'] = q_xyz(hx, hy, hz)
    inl = -45 <= x <= 50 and abs(y) <= 60 and abs(z) <= 35
    out.append({'id': pid, 'set': 'N', 'q': q, 'A': {'x': x, 'y': y, 'z': z, 'h': [hx, hy, hz], 'inLim': inl, 'tag': tag}})
for x in (-45, 0, 50):            # 体检 26（同 audit-a1）
    for y in (-60, 0, 60):
        for z in (-35, 0, 35): add(x, y, z, tag='audit')
for x in (-60, -45, -25, 0, 25, 50, 60):   # 扩展：屈伸 −60..60 × 转 ±80 × 侧屈 ±45
    for y in (-80, -40, 0, 40, 80):
        for z in (-45, 0, 45):
            if x in (-25, 25) and (y in (-40, 40)): continue
            add(x, y, z, tag='ext')
for (x, y, z, hx, hy, hz) in [(50, 0, 0, 30, 0, 0), (-45, 0, 0, -30, 0, 0), (0, -60, 35, 0, -30, 20), (50, 60, 0, 30, 30, 0), (-45, -60, 35, -30, -30, 20), (25, 0, 0, 30, 0, 0)]:
    add(x, y, z, hx, hy, hz, tag='head')
json.dump(out, open(sys.argv[1], 'w')); print(len(out) - 1, 'poses', sum(1 for p in out[1:] if p['A']['inLim']), 'in-limit')
# 全量（限位内）：python3 - 把 spine-f2/out/poses-N151.json（N 125 = 5³ 网格 + NH 26 颈+头）加 REST、set 改 N、A.inLim=True → out/poses-full.json（见 README）
