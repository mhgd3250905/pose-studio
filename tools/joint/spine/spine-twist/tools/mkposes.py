# 躯干扭转姿势表：python3 tools/mkposes.py out/poses-tw.json
import json, math, sys
def q_xyz(x, y, z):
    r = math.pi/180; c1, c2, c3 = math.cos(x*r/2), math.cos(y*r/2), math.cos(z*r/2); s1, s2, s3 = math.sin(x*r/2), math.sin(y*r/2), math.sin(z*r/2)
    return [round(s1*c2*c3 + c1*s2*s3, 6), round(c1*s2*c3 - s1*c2*s3, 6), round(c1*c2*c3 - s1*s2*s3, 6) if False else round(c1*c2*s3 + s1*s2*c3, 6), round(c1*c2*c3 - s1*s2*s3, 6)]
PEL = [0, 0.9633, 0.0082]; SLP = [0, 1.0772, -0.0100]
out = [{'id': 'REST', 'set': 'REST', 'q': {}, 'A': {}}]
def add(pid, q, A, p=None):
    d = {'id': pid, 'set': 'TW', 'q': q, 'A': A}
    if p: d['p'] = p
    out.append(d)
for s in (1, -1):
    sg = 'L' if s > 0 else 'R'
    for v in (8, 15, 30): add(f'SL-y{sg}{v}', {'spineLower': q_xyz(0, s*v, 0)}, {'SL': s*v})
    for v in (15, 30): add(f'SU-y{sg}{v}', {'spineUpper': q_xyz(0, s*v, 0)}, {'SU': s*v})
    for v in (25,): add(f'T-y{sg}{v}', {'torso': q_xyz(0, s*v, 0)}, {'T': s*v})
    add(f'C-rom{sg}', {'spineLower': q_xyz(0, s*8, 0), 'spineUpper': q_xyz(0, s*15, 0), 'torso': q_xyz(0, s*25, 0)}, {'SL': s*8, 'SU': s*15, 'T': s*25, 'inRom': True})
    add(f'C-romh{sg}', {'spineLower': q_xyz(0, s*4, 0), 'spineUpper': q_xyz(0, s*8, 0), 'torso': q_xyz(0, s*12, 0)}, {'SL': s*4, 'SU': s*8, 'T': s*12, 'inRom': True})
    add(f'C-old{sg}', {'spineLower': q_xyz(0, s*30, 0), 'spineUpper': q_xyz(0, s*30, 0), 'torso': q_xyz(0, s*25, 0)}, {'SL': s*30, 'SU': s*30, 'T': s*25})
    # 转下身：骨盆世界绕 Y 转 a，腰椎局部 −a（腰以上世界不动），平移骨盆让腰椎枢轴回原位
    for a in (15, 30, 45, 60):
        a2 = s*a; r = math.radians(a2); dx, dz = SLP[0]-PEL[0], SLP[2]-PEL[2]
        rx, rz = math.cos(r)*dx + math.sin(r)*dz, -math.sin(r)*dx + math.cos(r)*dz
        p = [round(SLP[0]-rx, 6), PEL[1], round(SLP[2]-rz, 6)]
        add(f'PV-{sg}{a}', {'pelvis': q_xyz(0, a2, 0), 'spineLower': q_xyz(0, -a2, 0)}, {'PV': a2}, p)
json.dump(out, open(sys.argv[1], 'w')); print(len(out), 'poses')
