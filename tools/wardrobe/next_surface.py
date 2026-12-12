"""Next body. Analytic sections in millimetres, Blender axes converted by the packer.
The pelvis is a single saddle: the inner edge of one leg is the other leg's edge.
"""
import numpy as np


def ramp(x, lo, hi):
    t = np.clip((x-lo)/(hi-lo), 0., 1.)
    return t*t*(3.-2.*t)


def bell(x, centre, radius):
    return np.exp(-((x-centre)/radius)**2)


def sample(table, level):
    """Cubic Hermite between the artist's cross sections, with limited tangents."""
    a = np.array(table, dtype=float)
    x, y = a[:, 0], a[:, 1:]
    slope = np.diff(y, axis=0) / np.diff(x)[:, None]
    grad = np.vstack((slope[0], np.where(slope[:-1]*slope[1:] > 0,
                     .5*(slope[1:]+slope[:-1]), 0.), slope[-1]))
    n = np.clip(np.searchsorted(x, level)-1, 0, len(x)-2)
    span = x[n+1]-x[n]
    t = np.clip((level-x[n])/span, 0., 1.)
    k = t*t*(3.-2.*t)
    return (1-k)*y[n] + k*y[n+1] + span*t*(1-t)*((1-t)*grad[n]-t*grad[n+1])


def chest(points):
    """Upper body design evaluated on both sides of the original neck/arm interfaces."""
    p = points * 1000.
    x, y, z = p.T.copy()
    ax = abs(x)
    core = ramp(y, 1130, 1210)*(1-ramp(y, 1370, 1430))*(1-ramp(ax, 130, 193))
    front = ramp(z, 35, 82)
    # Pectoral mass and a shallow centre line, lower ribcage taper, shoulder blades.
    pec = 4.6*bell(ax, 72, 48)*bell(y, 1304, 60) - 2.4*bell(x, 0, 13)*bell(y, 1290, 73)
    p[:, 2] += core*(front*pec + (1-front)*(2.8*bell(x, 0, 23) +
                      2.8*bell(ax, 94, 52)*bell(y, 1353, 45)))
    p[:, 0] += x*core*(.026*bell(y, 1246, 64)-.008*bell(y, 1170, 38))
    return p / 1000.


# y, lateral centre, half width, back, front. Intentionally stagger the two
# heads of the gastrocnemius and the vastus medialis relative to the knee.
LEG = [
    (150,83,25,-45,11), (177,83,26,-47,13), (212,83,29,-52,16),
    (257,84,35,-61,20), (315,86,44,-76,24), (360,86,48,-78,27),
    (394,85,47,-71,32), (430,83,42,-56,36), (460,81,39,-44,41),
    (480,80,40,-36,47), (504,80,42,-34,51), (523,79,43,-36,55),
    (545,78,44,-40,59), (570,77,47,-45,64), (606,77,53,-51,70),
    (645,78,58,-56,77), (700,81,64,-62,86), (751,82,68,-67,93),
    (796,81,71,-71,96), (842,80,74,-77,96), (880,78,77,-81,98)]
TORSO = [
    (870,152,-80,94), (893,149,-86,96), (927,142,-90,100),
    (951,137,-87,103), (985,125,-75,106), (1010,116,-66,108),
    (1048,110,-56,114), (1080,109,-49,119), (1115,111,-45,125),
    (1150,115,-45,130), (1185,121,-52,136), (1210,126,-60,137)]
# Heel, instep, broad forefoot and a rolled toe. The contact strip is meshed
# across the foot rather than using a single fan vertex underneath the toes.
FOOT = [
    (6,-30,160,24), (8,-44,174,34), (13,-51,182,40), (19,-55,187,44),
    (27,-56,186,45), (33,-56,178,44), (40,-56,160,42), (47,-56,134,40),
    (56,-55,103,36), (66,-54,83,33), (75,-53,64,31), (87,-51,44,29),
    (101,-49,28,27), (115,-47,19,26), (134,-46,13,25), (150,-45,11,25)]


def foot(h, s, c, side):
    rear, tip, radius = sample(FOOT, h)
    box = (1-ramp(h, 40, 95))*ramp(c, -.05, .68)
    z = rear+(tip-rear)*.5*(1+c)
    z += box*(8*s*s - 6*s*ramp(c, .60, 1))
    arch = ramp(z, -8, 56)*(1-ramp(z, 72, 120))
    fore = ramp(z, 50, 155)
    width = radius*(1-.235*arch+.11*fore)
    x = 83 - 12*fore + s*width + 4*arch*(1-s*s)
    x += s*(4.2*bell(h, 88+7*(-s), 13)*bell(z, -22, 22))
    y = h + (13*ramp(-s, -.18, .72)+2)*arch*(1-ramp(h, 11, 51))
    return np.column_stack((side*x, y, z))


def leg(h, s, c, side):
    cx, width, rear, front = sample(LEG, h)
    inside, outside = np.maximum(0., -s), np.maximum(0., s)
    # Calf, tibial crest, Achilles, inner teardrop and outer quad.
    x = cx + width*s
    x += 2.4*outside**2*bell(h, 377, 54) - 2.8*inside**2*bell(h, 325, 52)
    x += 2.8*outside**2*bell(h, 685, 89) - 3.6*inside**2*bell(h, 558, 29)
    z = .5*(front+rear)+.5*(front-rear)*c
    z += 3.0*bell(s, -.22, .37)*np.maximum(0., c)*bell(h, 337, 107)
    z -= 2.7*np.maximum(0., -c)*bell(s, 0, .30)*bell(h, 203, 40)
    z += 4.8*bell(s, 0, .54)*np.maximum(0., c)*bell(h, 508, 29)
    z += 3.6*bell(s, -.53, .38)*np.maximum(0., c)*bell(h, 560, 38)
    z += 3.5*bell(s, .31, .49)*np.maximum(0., c)*bell(h, 693, 105)
    return np.column_stack((side*x, np.full(len(x), h), z))


def trunk(h, angle):
    w, rear, front = sample(TORSO, h)
    c, s = np.cos(angle), np.sin(angle)
    x = w*s
    # Paired gluteal and lumbar forms, continuous flank-to-abdomen transition.
    z = .5*(front+rear)+.5*(front-rear)*c
    z -= np.maximum(-c, 0.)*bell(h, 920, 58)*(10*bell(abs(x), 61, 47)-6*bell(x, 0, 22))
    z += np.maximum(c, 0.)*bell(h, 1072, 86)*(2*bell(abs(x), 42, 29)-1.6*bell(x, 0, 12))
    return np.column_stack((x, np.full(len(s), h), z))


def section_boundary(tris):
    edges = np.vstack([tris[:, [i, (i+1) % 3]] for i in range(3)])
    ed, n = np.unique(np.sort(edges, axis=1), axis=0, return_counts=True)
    assert n.max() == 2
    return ed[n == 1]


def fitted_core(old, triangles):
    # Keep only the actual attachment yoke for the two arms and neck.
    cut = 1.18
    top = triangles[(old[triangles, 1] >= cut).all(axis=1)]
    kept, inv = np.unique(top, return_inverse=True)
    join = inv.reshape(-1, 3)
    pts = old[kept] * 1000.
    edge = section_boundary(join)
    rim = edge[pts[edge, 1].max(axis=1) < 1250]
    adj = {}
    for a, b in rim:
        adj.setdefault(a, []).append(b)
        adj.setdefault(b, []).append(a)
    assert all(len(v) == 2 for v in adj.values())
    loop = [next(iter(adj))]
    for _ in range(len(adj)-1):
        u = loop[-1]
        loop.append(next(k for k in adj[u] if k not in loop))
    ang = np.unwrap(np.arctan2(pts[loop, 0], pts[loop, 2]-43))
    if ang[-1] < ang[0]:
        loop.reverse()
    loop = np.asarray(loop)
    loop = np.roll(loop, -np.argmin(abs(np.arctan2(pts[loop, 0], pts[loop, 2]-43))))
    points, faces = pts.tolist(), join.tolist()

    def add(p):
        ids = np.arange(len(points), len(points)+len(p))
        points.extend(p.tolist())
        return ids

    def bridge(a, b):
        # Ordered zipper also joins rings of different densities without T-junctions.
        i = j = 0
        m, n = len(a), len(b)
        while i < m or j < n:
            u, v = a[i % m], b[j % n]
            l, r = (i+1)*n, (j+1)*m
            if l == r:
                faces.append((u, a[(i+1) % m], b[(j+1) % n], v))
                i += 1
                j += 1
            elif l < r:
                faces.append((u, a[(i+1) % m], v))
                i += 1
            else:
                faces.append((u, b[(j+1) % n], v))
                j += 1

    count, span = 80, 60
    phi = np.arange(span*2)*np.pi/span
    # Relax the inherited cut across a narrow transition before the new rib rings.
    arr = pts[loop]
    mix = np.arange(len(loop))*2*np.pi/len(loop)
    for h, alpha in [(1176, .18), (1171, .48), (1166, .79)]:
        row = (1-alpha)*arr + alpha*trunk(h, mix)
        row[:, 1] = h
        ring = add(row)
        bridge(loop, ring)
        loop = ring
    append_lower(add, bridge, faces, points, loop)
    return relax_lower(points, faces), faces, kept


def append_lower(add, bridge, faces, points, loop, *, thigh_rings=None):
    """Append the waist, pelvis, legs and feet below the last rib ring."""
    count, span = 80, 60
    phi = np.arange(span*2)*np.pi/span
    pelvis, strips = [], {}
    for h in np.linspace(1160, 870, 59):
        ring = add(trunk(h, phi))
        if h <= 1020:
            pelvis.append(ring)
        bridge(loop, ring)
        loop = ring
    waist = loop
    t = np.linspace(0, 1, count-span+1)[1:-1]
    arc = np.column_stack((np.zeros(len(t)), 870-52*np.sin(t*np.pi),
                           -80+174*(.5-.5*np.cos(np.pi*t))))
    arch = add(arc)
    theta = (np.arange(count)-(count-span)/2)*2*np.pi/count
    s, c = np.sin(theta), np.cos(theta)
    for side in [1, -1]:
        loop = np.r_[waist[(side*np.arange(span+1)) % len(waist)], arch]
        saddle = np.asarray([points[i] for i in loop])
        # Retain consecutive front-to-back meridians across the Y junction.
        strips[side] = [r[(side*np.arange(1,span)) % len(r)] for r in pelvis]
        # Blend into the common saddle while retaining the medial fold of each thigh.
        for h in np.linspace(865, 150, 144):
            shape = leg(h, s, c, side)
            alpha = ramp(h, 735, 870)
            shape[:, [0, 2]] += alpha*(saddle[:, [0, 2]]-leg(870, s, c, side)[:, [0, 2]])
            shape[:, 1] += alpha*(saddle[:, 1]-870)
            ring = add(shape)
            if thigh_rings is not None and 465 <= h <= 795:
                thigh_rings[side].append((h, ring))
            if h >= 700:
                strips[side].append(ring[1:span])
            bridge(loop, ring)
            loop = ring
        for h in [143,136,129,122,115,108,101,94,88,82,76,70,64,59,54,49,45,41,37,33,29,25,21,17,13,10,8,6]:
            ring = add(foot(h, s, c, side))
            bridge(loop, ring)
            loop = ring
        # Lay a plantar grid across the long axis to carry the toe bend.
        loop = np.roll(loop, -(count-span)//2)
        previous = None
        for j in range(count//2+1):
            left, right = loop[j], loop[-j]
            first, last = np.array(points[left]), np.array(points[right])
            n = max(1, round(8*np.sin(2*np.pi*j/count)))
            row = np.r_[left, add(np.linspace(first,last,n+1)[1:-1]), right] if left != right else [left]
            if previous is not None:
                i = k = 0
                while i+1 < len(previous) or k+1 < len(row):
                    if k+1 == len(row) or (i+1 < len(previous) and (i+1)*len(row) < (k+1)*len(previous)):
                        faces.append((previous[i], row[k], previous[i+1]))
                        i += 1
                    else:
                        faces.append((previous[i], row[k], row[k+1]))
                        k += 1
            previous = row
    return strips


def relax_lower(points, faces):
    p = np.asarray(points)
    # Even the Y-junction and the rib zipper. Pin the actual neck and arm seams.
    edges = np.asarray([(u, f[(i+1) % len(f)]) for f in faces for i,u in enumerate(f)])
    a,b = np.unique(np.sort(edges, axis=1),axis=0).T
    deg = np.bincount(a,minlength=len(p))+np.bincount(b,minlength=len(p))
    x,y,_ = p.T
    strength = .44*(bell(y,1180,16)+bell(y,854,48)*bell(x,0,34))
    for _ in range(14):
        total = np.stack([np.bincount(a,weights=r[b],minlength=len(p))+
                          np.bincount(b,weights=r[a],minlength=len(p)) for r in p.T],axis=1)
        p += (total/deg[:,None]-p)*strength[:,None]
    return p*.001


def rig_core(points, base_j, base_w, base_dq, kept, names):
    """Continuous 4-weight rig. Each knee has a half-angle patella between femur and tibia."""
    x, y, z = points.T * 1000
    W = np.zeros((len(x), len(names)))
    def bone(name, value):
        W[:, names.index(name)] += value
    # Lower trunk to lumbar chain. Blend to the inherited ribs exactly at the cut.
    lumbar = ramp(y, 941, 1052)
    thoracic = ramp(y, 1001, 1163)
    rib = ramp(y, 1092, 1245)
    leg_part = 1-ramp(y, 934, 1044)
    upper = 1-leg_part
    bone('pelvis', upper*(1-lumbar))
    bone('spineLower', upper*lumbar*(1-thoracic))
    bone('spineUpper', upper*lumbar*thoracic*(1-rib))
    bone('torso', upper*lumbar*thoracic*rib)
    centre = ramp(y, 775, 856)
    mix = ramp(x/(.1+centre*50), -1., 1.)
    foot = 1-ramp(y, 70, 142)
    toe = ramp(z, 89, 158)
    front = ramp(z, -27, 42)
    # Spread the outer arc across more loops. Keep the inner crease compact
    # so the hamstring and calf contours approach each other under flexion.
    h = y-506
    reach = 109 + 37*front
    signed = np.sin(np.clip(h/reach, -1, 1)*np.pi/2)
    # Smooth absolute value bounds the patella by 1 - abs(signed), leaving
    # positive femur and shin weights at every angle, without a kink at zero.
    rounding = (.28 + .04*front) * (1-signed**2)
    mid = 1-np.hypot(signed, rounding)
    thigh, shin = .5*(1-mid+signed), .5*(1-mid-signed)
    hip = ramp(y, 690, 825)
    level = np.clip((1026-y-11*ramp(z, 0, 86)+11*ramp(-z, 0, 80))/265, 0., 1.)
    for prefix, region in [('left',mix), ('right',1-mix)]:
        a = leg_part*region
        bone(prefix+'Foot', a*foot*(1-toe))
        bone(prefix+'Toe', a*foot*toe)
        bone(prefix+'Shin', a*(1-foot)*shin)
        bone(prefix+'Patella', a*mid)
        bone(prefix+'Thigh', a*thigh*(1-hip))
        # Distribute the hip rotation over the five helper pivots, smoothing
        # through neighbouring segments to avoid an artificial crease.
        chain = ['pelvis']+[prefix+'HipBlend'+str(j) for j in range(1,6)]+[prefix+'Thigh']
        for i, name in enumerate(chain):
            t = abs(6*level-i)
            kernel = np.where(t < .5, .75-t*t, .5*np.maximum(1.5-t, 0)**2)
            if i == 0:
                kernel += .5*np.maximum(.5-6*level, 0)**2
            if i == 6:
                kernel += .5*np.maximum(.5-6*(1-level), 0)**2
            bone(name, a*hip*kernel)
    assert np.allclose(W.sum(axis=1), 1) and W.min() >= -1e-8
    if kept is None:
        joints = np.argsort(-W, axis=1, kind='stable')[:, :4].astype('u1')
        weights = np.take_along_axis(W, joints, axis=1)
        weights /= weights.sum(axis=1)[:,None]
        return joints, weights, .15*ramp(y, 740, 895)*(1-ramp(y, 960, 1030))
    n = len(kept)
    # Use the weights of the matching interface sample on the new rib rings.
    edge = np.flatnonzero(y[:n] < 1190)
    order = np.argsort(np.arctan2(x[edge], z[edge]-43))
    ring = edge[order]
    ang = np.arctan2(x[ring], z[ring]-43)
    rows = np.flatnonzero((np.arange(len(y)) >= n) & (y > 1125))
    theta = np.arctan2(x[rows], z[rows]-43)
    source = kept[ring[np.searchsorted(ang, theta)%len(ang)]]
    fade = ramp(y[rows], 1125, 1183)
    W[rows] *= (1-fade[:, None])
    for j in range(4):
        W[rows, base_j[source,j]] += fade*base_w[source,j]
    joints = np.argsort(-W, axis=1, kind='stable')[:, :4].astype('u1')
    weights = np.take_along_axis(W, joints, axis=1)
    weights /= weights.sum(axis=1)[:,None]
    joints[:n], weights[:n] = base_j[kept], base_w[kept]
    dqs = .15*ramp(y, 740, 895)*(1-ramp(y, 960, 1030))
    dqs[:n] = base_dq[kept]
    dqs[rows] = fade*base_dq[source]
    return joints, weights, dqs
