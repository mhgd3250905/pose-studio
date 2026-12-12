"""Generate the independent Next 04 sockets and closed ball-ended legs.

Run from the repository root in background Blender, see docs/NEXT-04.md.
The working units for sculpting are millimetres. Web geometry uses the
canonical glTF bind transform. The open neck/wrist rims stay identical.
"""
from pathlib import Path
from runpy import run_path
import hashlib
import sys
import bpy
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from next_surface import ramp, sample, section_boundary

tools = run_path(str(HERE/'build-next.py'))
Model, decode, attr = (tools[n] for n in ('Model', 'decode', 'attr'))
# Input is the Next 03 quad loft. Its lower torso has 60 rings, followed
# by the former shared crotch, left and right legs, then the upper torso.
WAIST = 60*120
LEG = WAIST+19
SPAN = 13925
N = 80
TOP = LEG+2*SPAN


def closure(rim):
    """Rounded underside. The back has a deeper seat than the front."""
    x, y, z = rim.T
    seat = ramp(-z, -8, 74)*ramp(abs(x), 4, 44)
    bottom, sweep = 826, 24
    rings = []
    for t in np.linspace(0, np.pi/2, 21)[1:-1]:
        k, s = np.cos(t), np.sin(t)
        # Retain the centre saddle. A pair of rounded posterior lobes
        # tapers off with the width of each successive section.
        depth = 6+(z-6)*k*(1-.105*s) - sweep*(1-k)
        u = (x*k/51)**2
        glutes = u*np.exp(1-u)*ramp(-depth, -88, 59)
        h = y + (bottom-y)*s - 13*s*k*k*seat - 19*s*s*glutes
        rings.append(np.column_stack((x*k, h, depth)))
    return np.vstack([*rings, [0, bottom, 6-sweep]])


def leg_skin(old, side, pivot):
    """A tapered elliptical shaft with a rounded proximal end in the socket."""
    x0, _, z0 = pivot
    span = np.arange(865, 654, -5)
    arc = np.linspace(np.pi/2, 0, 20)[1:]
    levels = np.r_[892+63*np.sin(arc), np.arange(887, 865, -5), span]
    angle = (np.arange(N)-10)*2*np.pi/N
    s, c = np.sin(angle), np.cos(angle)
    rows = []
    for h in levels:
        # radii and anterior offset. End with zero slopes at the dome.
        if h >= 892:
            w, d = np.sqrt(max(0, 1-((h-892)/63)**2))*np.array([69.5, 77.5])
            z = z0
        else:
            w, d, z = sample([(650, 61, 69, 12), (700, 68, 77, 13),
                              (755, 71, 81, 12), (800, 72.5, 83, 10),
                              (835, 73, 82.5, 8), (865, 72, 80, 5),
                              (892, 69.5, 77.5, z0), (900, 69.5, 77.5, z0)], h)
        ring = np.column_stack((x0+side*w*s, np.full(N, h), z+d*c))
        # Let the medial walls approach each other without sharing
        # vertices. Keep the front and back round over the inner flank.
        medial = np.maximum(0., -s)**2
        amount = ramp(h, 742, 821)*(1-ramp(h, 856, 936))
        ring[:, 0] -= side*amount*medial*(6+21*c*c)
        ring[:, 2] += amount*medial*(32*c)
        if h < 760:
            k = int((865-h)/5)*N
            ring += (old[k:k+N]-ring)*(1-ramp(h, 684, 760))
        ring[:, 1] = h
        rows.append(ring)
    rest = old[len(span)*N:]
    return np.vstack([*rows, rest, [x0, 955, z0]]), levels


def restore_quads(ob, unpacked, names, bind, xyz, ids):
    """Restore authored loops for editing, without changing web triangulation."""
    import bmesh
    from next02_body import build

    def source(part):
        mesh = unpacked.document['meshes'][0]['primitives'][part]
        attr = lambda k: decode(unpacked, mesh['attributes'][k])
        return dict(points=attr('POSITION')@bind[:3, :3].T+bind[:3, 3],
                    tris=decode(unpacked, mesh['indices']).reshape(-1, 3),
                    joints=attr('JOINTS_0'), weights=attr('WEIGHTS_0'), dq=attr('_DQS')[:, 0])

    _, original, _, _ = build(source(0), source(2), names, version=3)
    assert np.allclose(original['points']*1000, xyz, atol=.001)
    # Only dissolve internal diagonals of explicitly authored quads. The
    # newly generated seat and domes are already quads with a capped pole.
    diagonals = set()
    for face in original['polys']:
        if len(face) == 4:
            for a, b in ((face[0], face[2]), (face[1], face[3])):
                diagonals.add((min(a, b), max(a, b)))
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    cut = []
    for e in bm.edges:
        if not e.is_manifold or any(len(f.verts)!=3 for f in e.link_faces):
            continue
        a, b = sorted(ids[v.index] for v in e.verts)
        if (a, b) in diagonals:
            cut.append(e)
    bmesh.ops.dissolve_edges(bm, edges=cut, use_verts=False)
    assert all(len(f.verts) in (3, 4) for f in bm.faces)
    assert sum(len(f.verts) == 4 for f in bm.faces) > 50000
    bm.to_mesh(ob.data)
    bm.free()
    ob.data.update()


def main():
    src, raw_base, output, blend = map(Path, sys.argv[sys.argv.index('--')+1:])
    if (not bpy.app.background or output.name != 'body-next4.glb'
            or output.resolve() in [src.resolve(), raw_base.resolve()]
            or blend.suffix.lower() != '.blend'):
        raise ValueError('Run in Blender background mode with a separate body-next4.glb')
    raw = src.read_bytes()
    m = Model(raw)
    doc = m.document
    skin = doc['skins'][0]
    nodes = [doc['nodes'][i] for i in skin['joints']]
    names = [n['name'] for n in nodes]
    bind = decode(m, skin['inverseBindMatrices'])[0].reshape(4, 4).T.astype(float)
    bind[:3, 3] += nodes[0]['translation']
    scale, origin = bind[0, 0], bind[:3, 3]
    assert np.allclose(bind[:3, :3], np.eye(3)*scale)
    mesh = doc['meshes'][0]
    head, body, hands = mesh['primitives']
    assert doc['extras']['nextBody']['version'] == 3
    read = lambda key: decode(m, body['attributes'][key])
    xyz = (read('POSITION').astype(float)*scale+origin)*1000
    old_tri = decode(m, body['indices']).reshape(-1, 3)
    assert len(xyz) == 53669 and np.allclose(xyz[TOP:TOP+120, 1], 1170)
    assert np.allclose(xyz[[LEG, LEG+SPAN], 1], 858.175, atol=.02)
    rim = np.arange(WAIST-120, WAIST)
    trunk = np.r_[:WAIST, TOP:len(xyz)]
    # Remove the old Y-saddle pull around the final waist loops and
    # recess the socket wall inside the rotating head at the sides.
    torso = xyz[trunk].copy()
    u = torso[:WAIST]
    level = 1165-5*(np.arange(WAIST)//120)
    u[:, 1] += (level-u[:, 1])*(1-ramp(level, 884, 904))
    u[:, 0] *= 1-.035*(1-ramp(level, 875, 926))*ramp(abs(u[:, 0]), 103, 148)
    # Give the posterior quadrants a little fullness below the waist.
    # The midline, the outer width and the front of the pelvis stay fixed.
    x, _, z = u.T
    lobe = ramp(abs(x), 0, 60)*(1-ramp(abs(x), 72, 134))
    z -= 10*lobe*ramp(-z, 6, 68)*(1-ramp(level, 884, 1010))
    base = closure(torso[rim])
    coordinates = [torso, base]
    source = [trunk, np.zeros(len(base), dtype=int)]
    count = len(trunk)+len(base)
    segments = {'pelvis': [0, count]}
    interfaces, pivots = {}, {}
    faces = []

    def append_surface(ids, offset):
        lookup = np.full(len(xyz), -1, dtype=int)
        lookup[ids] = offset+np.arange(len(ids))
        local = lookup[old_tri]
        faces.extend(local[(local >= 0).all(axis=1)].tolist())

    def cap(prev, rows, end):
        for row in rows:
            faces.extend(np.stack([prev, np.roll(prev, -1), np.roll(row, -1), row], axis=1).tolist())
            prev = row
        faces.extend([[a, b, end] for a, b in zip(prev, np.roll(prev, -1))])

    append_surface(trunk, 0)
    cap(rim, np.arange(len(trunk), count-1).reshape(-1, 120), count-1)
    for side, sign, start in [('left', 1, LEG), ('right', -1, LEG+SPAN)]:
        pivots[side] = nodes[names.index(side+'Thigh')]['translation']
        part, levels = leg_skin(xyz[start:start+SPAN], sign, np.array(pivots[side])*1000)
        extra = len(part)-SPAN-1
        indices = np.arange(start, start+SPAN)
        coordinates.append(part)
        source.extend([np.zeros(extra, dtype=int), indices, np.zeros(1, dtype=int)])
        segments[side] = [count, count+len(part)]
        interfaces[side] = [count, count+N*int(np.sum(levels >= 770))]
        append_surface(indices, count+extra)
        cap(count+extra+np.arange(N), np.arange(count, count+extra).reshape(-1, N)[::-1], count+len(part)-1)
        count += len(part)

    ids = np.concatenate(source)
    points = np.vstack(coordinates)*.001
    j, w, dq = read('JOINTS_0')[ids], read('WEIGHTS_0')[ids], read('_DQS')[ids, 0]
    # Retain original lumbar blending, folding only former thigh shares
    # into the stationary socket. Never duplicate a joint in a vertex group.
    for i in np.flatnonzero((np.arange(count) < segments['pelvis'][1]) & (points[:, 1] < 1.09)):
        shares = {}
        for bone, weight in zip(j[i], w[i]):
            if not weight:
                continue
            if 'HipBlend' in names[bone] or names[bone].endswith('Thigh'):
                bone = names.index('pelvis')
            shares[bone] = shares.get(bone, 0.)+weight
        if ids[i] == 0:
            shares = {names.index('pelvis'): 1.}
        j[i], w[i] = 0, 0
        for k, (bone, value) in enumerate(sorted(shares.items(), key=lambda item:-item[1])):
            j[i, k], w[i, k] = bone, value
    for side in ('left', 'right'):
        start, end = segments[side]
        rigid = np.arange(start, end)[points[start:end, 1] > .659]
        j[rigid] = [names.index(side+'Thigh'), 0, 0, 0]
        w[rigid] = [1, 0, 0, 0]
        dq[rigid] = 0
    assert np.allclose(w.sum(axis=1), 1, atol=1e-5)
    assert not any('HipBlend' in names[k] for k in np.unique(j[w > 0]))

    bpy.ops.wm.read_factory_settings(use_empty=True)
    create = tools['build_object']
    # The original hand uses Meshopt. Decode its matching canonical copy
    # only for the Blender mesh. The compressed web primitive is preserved.
    hand_source = Model(raw_base.read_bytes())
    for label, data, primitive in [('01 • Head and neck', m, head),
         ('03 • Hands', hand_source, hand_source.document['meshes'][0]['primitives'][2])]:
        get = lambda key: decode(data, primitive['attributes'][key])
        create(label, get('POSITION').astype(float)*scale+origin,
               decode(data, primitive['indices']).reshape(-1, 3).tolist(),
               get('JOINTS_0'), get('WEIGHTS_0'), names)
    ob, tris, normals = create('02 • Segmented hips', points, faces, j, w, names, True)
    edge = np.unique(section_boundary(tris))
    assert np.array_equal(np.sort(ids[edge]), np.unique(section_boundary(old_tri)))
    normals[edge] = read('NORMAL')[ids[edge]]
    attrs = dict(POSITION=attr(m, (points-origin)/scale, bounds=True),
                 NORMAL=attr(m, normals), JOINTS_0=attr(m, j, 'VEC4', 5121),
                 WEIGHTS_0=attr(m, w, 'VEC4'), _DQS=attr(m, dq, 'SCALAR'),
                 _REGION=m.accessor(componentType=5126, count=count, type='SCALAR'),
                 COLOR_0=attr(m, read('COLOR_0')[ids], 'VEC4'))
    result = dict(attributes=attrs, material=body['material'], mode=4,
                  indices=attr(m, tris.ravel(), 'SCALAR', 5125),
                  targets=tools['remap_targets'](m, m, body, ids, count))
    mesh['primitives'] = [m.copy_primitive(head), result, m.copy_primitive(hands)]
    skin['inverseBindMatrices'] = m.copy_accessor(skin['inverseBindMatrices'])
    info = doc['extras']['nextBody']
    # The last sculpted ring is at 655 mm. Include the next 16 untouched
    # rings in the axial blend interval to end just above the knee at 575.
    ring_count = len(levels)+int((levels[-1]-575)/5)
    for side, sign in [('left', 1), ('right', -1)]:
        start, end = segments[side]
        assert np.all(sign*points[start:end, 0] > 0)
        assert np.allclose(points[start+(ring_count-1)*N:start+ring_count*N, 1], .575)
        assert np.all((tris >= start).all(axis=1) == (tris >= start).any(axis=1))
    info.update(version=4, segments=segments, hipPivots=pivots, hipInterface=interfaces,
                thighRings=dict(count=ring_count, stride=N))
    info['from'] = hashlib.sha256(raw).hexdigest()
    restore_quads(ob, hand_source, names, bind, xyz, ids)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(blend.resolve()), compress=True)
    m.write(output)
    print('Next 04', info, 'core vertices', count)


if __name__ == '__main__':
    main()
