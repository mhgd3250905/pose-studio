"""Next 02 arm loft, in world-space millimetres. Both cuffs meet the original hands."""
import numpy as np
from next_surface import bell, ramp, sample, section_boundary


# Stations from the deltoid to the extensor tendons. The elbow is at
# (±443.179, 1351.654, -25.026). Flexion closes the positive-Z side.
#                 x,   y,     z,    y radius, z radius
SECTIONS = [
    (240, 1365,   -7,   48,   49),
    (268, 1363,   -8,   45,   47),
    (295, 1360,   -9,   42,   46),
    (334, 1356,  -11,   41,   46),
    (366, 1353,  -13,   39,   44),
    (400, 1351,  -16,   36,   39),
    (428, 1351,  -20,   35,   34),
    (444, 1351,  -21,   36,   33),
    (461, 1350,  -19,   37,   34),
    (488, 1348,  -16,   39,   36),
    (516, 1346,  -15,   38,   36),
    (550, 1344,  -14,   34,   34),
    (593, 1342,  -13,   28,   31),
    (617, 1341,  -12,   26,   30),
    (639, 1339,  -11,   24,   29.5),
]


def section(x, theta):
    y, z, height, depth = sample(SECTIONS, x)
    c, s = np.cos(theta), np.sin(theta)
    front, back = np.maximum(s, 0), np.maximum(-s, 0)
    # Biceps, triceps, olecranon and the paired forearm masses peak at
    # different positions along the bone. Retain a clean silhouette at rest.
    y += height*c + ramp(x, 240, 285)*(
        1.7*bell(x, 315, 47)*s - 1.8*bell(x, 472, 34)*s
        + 2.1*bell(x, 443, 14)*bell(s, -.26, .45)*c)
    z += depth*s + ramp(x, 240, 280)*(
        2.6*bell(x, 339, 47)*front**3 - 1.5*bell(x, 315, 54)*back**2
        - 2.6*bell(x, 444, 13)*back**6 + 2.3*bell(x, 503, 37)*front**3)
    return np.column_stack((np.broadcast_to(x, y.shape), y, z))


def cuff(hand, sign):
    """Follow actual edge adjacency. The wrist has a small longitudinal step
    which would fold the strip if the points were simply sorted by angle.
    """
    edges = section_boundary(hand['tris'])
    p = hand['points']*1000.
    neighbours = {}
    for a, b in edges[p[edges[:, 0], 0]*sign > 0]:
        neighbours.setdefault(a, []).append(b)
        neighbours.setdefault(b, []).append(a)
    assert len(neighbours) == 33 and all(len(n) == 2 for n in neighbours.values())
    path = [next(iter(neighbours))]
    while len(path) < len(neighbours):
        path.append(next(v for v in neighbours[path[-1]] if v not in path))
    path = np.asarray(path)
    # The only axial edge occurs at the original dorsal notch. A single
    # triangle there gives an even 32-edge interface for the quad loft.
    def angle(ids):
        return np.arctan2((p[ids, 2]+11)/29.5, (p[ids, 1]-1339)/24)
    if np.unwrap(angle(path))[-1] < angle(path)[0]:
        path = path[::-1]
    step = np.linalg.norm(np.roll(p[path, 1:], -1, axis=0)-p[path, 1:], axis=1)
    i = int(step.argmin())
    assert step[i] < 2 and abs(p[path[i], 0]) > abs(p[path[(i+1) % len(path)], 0])
    path = np.roll(path, -i)
    ring = np.roll(path[1:], -np.argmin(abs(angle(path[1:]))))
    return np.r_[ring, path[0]], (int(np.flatnonzero(ring == path[1])[0]) - 1) % 32


def extend(points, faces, loop, sign, hand, j, w, dq, names):
    """Append one arm in place. Return corresponding arm and hand seam IDs."""
    assert sign in (1, -1) and len(loop) == 64
    prefix = 'left' if sign == 1 else 'right'
    bone = lambda name: names.index(prefix+name)
    first_dq = np.asarray(dq)[loop].mean()
    hand_ids, notch = cuff(hand, sign)
    wrist = hand['points'][hand_ids[:32]] * [sign*1000., 1000., 1000.]
    cuff_field = np.zeros((32, len(names)))
    np.add.at(cuff_field, (np.arange(32)[:, None], hand['joints'][hand_ids[:32]]),
              hand['weights'][hand_ids[:32]])

    def add(p, mix=None):
        ids = np.arange(len(points), len(points)+len(p))
        x, _, z = p.T
        field = np.zeros((len(p), len(names)))
        shoulder = .65*(1-ramp(x, 240, 250))
        outer = 1-ramp(z, -39, 0)
        reach = 43+30*outer
        forearm = ramp(x, 443.179-reach, 443.179+reach)
        field[:, bone('ShoulderBlend3')] = shoulder
        field[:, bone('UpperArm')] = 1-forearm-shoulder
        twist = np.clip((x-443.179)*6/211, 0, 6)
        for k in range(7):
            name = 'Forearm' + ('Twist'+str(k) if k else '')
            field[:, bone(name)] = forearm*np.maximum(0, 1-abs(twist-k))
        fade = ramp(x, 250, 311)
        amount = first_dq*(1-fade) + .84*outer*bell(x, 443.179, 69)*fade
        if mix is not None:
            field += mix*(cuff_field-field)
            amount += mix*(hand['dq'][hand_ids[:32]]-amount)
        order = np.argsort(-field, axis=1, kind='stable')[:, :4]
        weights = np.take_along_axis(field, order, axis=1)
        points.extend((p*[sign, 1, 1]).tolist())
        j.extend(order.tolist())
        w.extend((weights/weights.sum(axis=1)[:, None]).tolist())
        dq.extend(amount.tolist())
        return ids

    def face(*ids):
        faces.append(ids if sign == 1 else ids[::-1])

    def bridge(a, b):
        for i in range(len(a)):
            face(a[i-1], a[i], b[i], b[i-1])

    theta = np.arange(64)*np.pi/32
    for x in np.r_[np.arange(245, 390, 5), np.arange(390, 500, 3.5), np.arange(502, 594, 4)]:
        row = section(x, theta)
        if x == 590:
            row[2::4, 0] -= 1.6
        ring = add(row)
        bridge(loop, ring)
        loop = ring

    # Reduce density away from the elbow. A pair of poles per sector
    # carries four longitudinal edges into two without a triangle fan.
    theta = theta[::2]
    row = section(594, theta)
    row[1::2, 0] -= .9
    ring = add(row)
    for i in range(0, 32, 2):
        a, b, c, d, e = loop[np.arange(i*2, i*2+5) % 64]
        u, v, t = ring[i], ring[i+1], ring[(i+2) % 32]
        face(a, b, v, u)
        face(b, c, d, v)
        face(d, e, t, v)
    loop = ring
    # Ease into the actual asymmetric wrist section. Preserve its local
    # tangent on the back of the wrist and the original skin weights.
    for k in range(1, 9):
        t = k/9
        x = 594 + 44*t
        mix = ramp(t, 0, 1)
        row = section(x, theta)
        target = wrist.copy()
        target[:, 0] = x + (wrist[:, 0]-638)*t
        target[:, 1] += (wrist[:, 0]-target[:, 0])*(.22*ramp(wrist[:, 1], 1338, 1360)-.02)
        row += mix*(target-row)
        ring = add(row, mix)
        bridge(loop, ring)
        loop = ring
    seam = np.arange(len(points), len(points)+len(hand_ids))
    points.extend((hand['points'][hand_ids]*1000.).tolist())
    j.extend(hand['joints'][hand_ids].tolist())
    w.extend(hand['weights'][hand_ids].tolist())
    dq.extend(hand['dq'][hand_ids].tolist())
    bridge(loop, seam[:32])
    face(seam[notch], seam[(notch+1) % 32], seam[-1])
    return seam, hand_ids


def elbow_delta(p, sign, forearm, dq, angle):
    """Solve both sides of an inside fold in the elbow bisector frame.

    Relative to the bisector, the two bones rotate through opposite half
    angles about one pivot. DQS normalises the blended 2x2 rotation. Undo
    that exact mixed transform to store a bind-space corrective.
    """
    x, y, z = p.T
    h = sign*x - 443.179
    z = z + 25.026
    d = abs(h)
    c, s = np.cos(np.deg2rad(angle*.5)), np.sin(np.deg2rad(angle*.5))
    b = s*(2*forearm-1)
    scale = 1 + dq*(1/np.hypot(c, b)-1)
    a, b = c*scale, b*scale
    bend = ramp(angle, 20, 130)
    fade = 1-ramp(d, 141, 185)
    # Clamp each side to its own half-space, allowing a narrow curved
    # crease. The boundaries and the articulated wrist are never touched.
    gap = a*d-abs(b)*z
    crease = (.35 + 1.6*bell(d, 0, 14))*bend*np.tanh(d/3)
    width = 1.4-bend
    limit = .5*(gap + crease + np.hypot(gap-crease, width))
    dx = (limit-gap)*np.sign(h)*fade*ramp(z, -5, 14)
    # Maintain the transverse diameter as the inner surface compresses.
    dy = 2.5*bend*bell(h, 0, 44)*np.tanh((y-1351.654)/25)*fade
    dz = -3*bend*bell(h, 0, 18)*(1-ramp(z, -17, 3))*fade
    inv = 1/(a*a+b*b)
    return np.column_stack((sign*(a*dx+b*dz)*inv, dy, (a*dz-b*dx)*inv))


def elbow_shapes(model, skin, points, joints, weights, names, scale, dq):
    """Store 6 new shapes per elbow in prim 1 using the existing corrE driver."""
    angles = [20, 45, 70, 95, 120, 140, 155]
    cfg = dict(prim=1, offset=16, flex=angles, sides={}, targets=[])
    for side, sign in [('left', 1), ('right', -1)]:
        axis = [sign*.996072, -.053957, .070212]
        cfg['sides'][side] = dict(src=side+'Forearm', a=axis)
        ids = np.flatnonzero((abs(sign*points[:, 0]-.443179) < .185) & (points[:, 1] > 1.24))
        chain = [i for i, name in enumerate(names) if name.startswith(side+'Forearm')]
        fraction = (weights[ids]*np.isin(joints[ids], chain)).sum(axis=1)
        for fi, angle in enumerate(angles[1:], 1):
            # corrE measures swing of the slightly tilted forearm direction,
            # while the hinge rotates around Y. Recover the hinge angle so
            # that deep contact is sampled at the driver's actual knot.
            y2 = axis[1]**2
            hinge = np.rad2deg(np.arccos((np.cos(np.deg2rad(angle))-y2)/(1-y2)))
            delta = elbow_delta(points[ids]*1000, sign, fraction, dq[ids], hinge)/(1000*scale)
            take = np.linalg.norm(delta, axis=1) > 1.e-6
            idx, val = ids[take].astype('<u4'), delta[take].astype('<f4')
            sparse = dict(count=len(idx), indices=dict(bufferView=model.view(idx.tobytes()), componentType=5125),
                          values=dict(bufferView=model.view(val.tobytes())))
            slot = cfg['offset'] + len(cfg['targets'])
            assert 'sparse' not in model.document['accessors'][skin['targets'][slot]['POSITION']]
            skin['targets'][slot] = dict(POSITION=model.accessor(
                type='VEC3', componentType=5126, count=len(points), sparse=sparse,
                min=np.minimum(0, val.min(axis=0)).tolist(), max=np.maximum(0, val.max(axis=0)).tolist()))
            cfg['targets'].append(dict(side=side, fi=fi))
    model.document['extras']['jointFix']['corrE'] = cfg
