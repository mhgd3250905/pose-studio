"""Blender 4.5 LTS, from the repository root.

blender --background --factory-startup --python-exit-code 1 \
  --python tools/wardrobe/author-body.py -- STUDY.json BODY.json [BODY.blend]
"""
from collections import defaultdict
import json
from pathlib import Path
import sys

import bmesh
import bpy
from mathutils.kdtree import KDTree
import numpy as np


def vectors(mesh, name, width=3):
    return np.asarray(mesh[name]).reshape(-1, width)


def smooth(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def key(position):
    return tuple(np.round(position * 32767).astype(np.int32))


def edges_of(faces):
    edges = np.concatenate((faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]))
    edges.sort(axis=1)
    return np.unique(edges, axis=0, return_counts=True)


def joined_template(current):
    charts = [current['meshes'][str(n)] for n in (1, 2)]
    points = np.vstack([vectors(m, 'position') for m in charts])
    _, first, weld = np.unique(np.round(points * 32767).astype(np.int32), axis=0,
                               return_index=True, return_inverse=True)
    indices = np.vstack([vectors(charts[0], 'triangles'), vectors(charts[1], 'triangles') + len(charts[0]['dqs'])])
    faces = weld[indices]
    faces = faces[np.all(faces != np.roll(faces, -1, axis=1), axis=1)]
    _, unique = np.unique(np.sort(faces, axis=1), axis=0, return_index=True)
    faces = faces[np.sort(unique)]
    return (points[first], np.vstack([vectors(m, 'world') for m in charts])[first], faces,
            np.vstack([vectors(m, 'joints', 4) for m in charts])[first],
            np.vstack([vectors(m, 'weights', 4) for m in charts])[first],
            np.concatenate([np.asarray(m['dqs']) for m in charts])[first])


def seal_to_skin(current, bind, world, faces, joints, weights, dqs):
    original = current['meshes']['0']
    edges, counts = edges_of(faces)
    boundary = np.unique(edges[counts == 1])
    skin_indices = {key(p): i for i, p in enumerate(vectors(original, 'position'))}
    body_ids = np.array([i for i in boundary if key(bind[i]) in skin_indices])
    skin_ids = np.array([skin_indices[key(bind[i])] for i in body_ids])
    assert len(body_ids) >= 750, 'Missing canonical shoulder or neck interface'
    world[body_ids] = vectors(original, 'world')[skin_ids]
    joints[body_ids] = vectors(original, 'joints', 4)[skin_ids]
    weights[body_ids] = vectors(original, 'weights', 4)[skin_ids]
    dqs[body_ids] = np.asarray(original['dqs'])[skin_ids]
    tree = KDTree(len(body_ids))
    for i, p in zip(skin_ids, world[body_ids]):
        tree.insert(p, i)
    tree.balance()
    nearest = np.array([tree.find(p)[1:] for p in world])
    nearest[body_ids, 0] = skin_ids
    nearest[body_ids, 1] = 0
    return body_ids, skin_ids, nearest, edges, counts


def fit_anatomy(world, legacy, seam_distance):
    """Fit the shared silhouette from legacy inspection slices inside the dressed v6j envelope."""
    study = np.vstack([vectors(legacy['meshes'][str(p)], 'world') for p in (7, 8)])
    levels = [.15, .2, .3, .4, .5, .6, .7, .8, .9, .98, 1.07, 1.17, 1.27, 1.35, 1.43]
    levels = np.asarray(levels)
    bulks = np.interp(levels, [.15, .3, .55, .78, .95, 1.10, 1.27, 1.43],
                      [.04, .10, .08, .085, .12, .12, .10, .075])
    center = []
    for height in levels:
        section = study[(np.abs(study[:, 1] - height) < .023) & (abs(study[:, 0]) < .172)]
        center.append(float(np.quantile(section[:, 2], [.06, .94]).mean()) if len(section) else -.023)
    x, y, z = world.T
    cz = np.interp(y, levels, center)
    pelvis_blend = smooth((y - .82) / .19)
    cx = np.sign(x) * (.082 - .001 * smooth((y - .32) / .24)) * (1 - pelvis_blend)
    bare = smooth(seam_distance / .050)
    shrink = np.interp(y, levels, bulks) * bare
    # The deltoid and armpit have a different axis from the central ribcage.
    sleeve = smooth((np.abs(x) - .135) / .125) * smooth((y - 1.20) / .125)
    out = world.copy()
    out[:, 0] = x - shrink * (x - cx) * (1 - .84 * sleeve)
    out[:, 1] = y - sleeve * shrink * (y - 1.366) * .75
    out[:, 2] = z - shrink * (z - cz) * (1 - .46 * sleeve)
    return out


def smooth_surface(points, edges, preserve, passes):
    a, b = edges.T
    degree = np.maximum(1, np.bincount(a, minlength=len(points)) + np.bincount(b, minlength=len(points)))
    for gain in [.36] * passes + [.48, -.50] * 12:
        total = np.stack([np.bincount(a, weights=p[b], minlength=len(points)) +
                          np.bincount(b, weights=p[a], minlength=len(points)) for p in points.T], axis=1)
        points += (total / degree[:, None] - points) * (gain * preserve[:, None])


def ankle_cycle(edges, points, side):
    group = edges[(side * points[edges, 0] > .03).all(axis=1) & (points[edges, 1] < .165).all(axis=1)]
    links = defaultdict(list)
    for a, b in group:
        links[a].append(b)
        links[b].append(a)
    assert len(links) > 80 and {len(v) for v in links.values()} == {2}, 'Ankle must be a closed ring'
    front = max(links, key=lambda i: points[i, 2])
    path = [front, max(links[front], key=lambda i: points[i, 0])]
    while True:
        previous, current = path[-2:]
        following = next(i for i in links[current] if i != previous)
        if following == front:
            break
        path.append(following)
    assert len(path) == len(links)
    return np.asarray(path)


def fit_ankles(points):
    """Remove the scan cuff and fit a continuous section from ankle to lower calf."""
    y = points[:, 1]
    use = y < .298
    x, y, z = points[use].T
    section = [.149, .164, .18, .21, .25, .30]
    width = np.interp(y, section, [.0268, .0270, .0282, .031, .0365, .044])
    rear = np.interp(y, section, [-.046, -.047, -.049, -.054, -.062, -.072])
    front = np.interp(y, section, [.009, .010, .013, .017, .023, .030])
    cx = np.sign(x) * .083
    cz, depth = (front + rear) / 2, (front - rear) / 2
    angle = np.arctan2((x - cx) / width, (z - cz) / depth)
    taper = smooth((.298 - y) / .115)
    points[use, 0] += taper * (cx + width * np.sin(angle) - x)
    points[use, 2] += taper * (cz + depth * np.cos(angle) - z)


def bare_foot(out_vertices, out_faces, ankle, points, skin_joints, skin_weights, names, side):
    side_name = 'left' if side == 1 else 'right'
    foot, toe = [names.index(side_name + suffix) for suffix in ('Foot', 'Toe')]
    coordinates = points[ankle]
    step = np.linalg.norm(np.roll(coordinates, -1, axis=0) - coordinates, axis=1)
    arc = 2 * np.pi * np.r_[0, np.cumsum(step[:-1])] / sum(step)
    measured = np.unwrap(np.arctan2((coordinates[:, 0] - side * .083) / .0268,
                                    (coordinates[:, 2] + .0185) / .0275))
    angle = .86 * measured + .14 * arc
    # Horizontal sole sections shaped around the calcaneus, arch, first metatarsal and hallux.
    profile = [(.132, -.046, .012, .0265), (.111, -.048, .019, .026),
               (.094, -.049, .039, .028), (.079, -.052, .062, .030),
               (.066, -.053, .085, .032), (.054, -.054, .116, .038),
               (.044, -.055, .147, .043), (.036, -.056, .172, .045),
               (.028, -.056, .185, .045), (.021, -.055, .187, .044),
               (.014, -.052, .184, .040), (.008, -.045, .176, .034),
               (.006, -.032, .163, .025)]
    last = ankle.tolist()
    ring_size = len(last)
    n = len(out_vertices)
    for i, (height, back, front, width) in enumerate(profile):
        z = back + .5 * (1 + np.cos(angle)) * (front - back)
        arch = smooth((z - .005) / .064) * smooth((.115 - z) / .037)
        toe_box = smooth((z - .096) / .058)
        x = side * (.083 - .018 * toe_box) + width * np.sin(angle) * (1 - .23 * arch)
        y = height + .012 * arch * np.maximum(0, -side * np.sin(angle)) * smooth((.048 - height) / .032)
        ring = np.column_stack((x, y, z))
        out_vertices.extend(ring.tolist())
        next_ring = list(range(n, n + ring_size))
        for j in range(ring_size):
            k = (j + 1) % ring_size
            out_faces.extend(((last[j], last[k], next_ring[k]), (last[j], next_ring[k], next_ring[j])))
        for j, (z_value, y_value) in enumerate(zip(z, y)):
            toe_fraction = float(smooth((z_value - .088) / .074))
            mix = float(smooth((.132 - y_value) / .043))
            weights = {foot: mix * (1 - toe_fraction), toe: mix * toe_fraction}
            for bone, worth in zip(skin_joints[ankle[j]], skin_weights[ankle[j]]):
                weights[bone] = weights.get(bone, 0.) + (1 - mix) * worth
            active = sorted(weights.items(), key=lambda pair: -pair[1])[:4]
            active += [(0, 0.)] * (4 - len(active))
            skin_joints.append([k for k, _ in active])
            total = sum(x for _, x in active)
            skin_weights.append([v / total for _, v in active])
        n += ring_size
        last = next_ring
    # Triangulate the plantar strip across the width, keeping toe and heel independently weighted.
    for i in range(1, ring_size // 2):
        a, b = i, (ring_size - i) % ring_size
        ap, bp = i - 1, (ring_size - i + 1) % ring_size
        if ap != bp:
            out_faces.append((last[ap], last[bp], last[a]))
        out_faces.append((last[a], last[bp], last[b]))
    i = ring_size // 2
    opposite = ring_size - i
    out_faces.append((last[i - 1], last[opposite + 1], last[i]))
    if i != opposite:
        out_faces.append((last[i], last[opposite + 1], last[opposite]))


def blender_mesh(points, faces):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mesh = bpy.data.meshes.new('Coach anatomical wardrobe base')
    blender_points = points[:, [0, 2, 1]] * [1, -1, 1]
    mesh.from_pydata(blender_points.tolist(), [], faces)
    mesh.validate()
    mesh.update()
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    for polygon in mesh.polygons:
        polygon.use_smooth = True
    obj = bpy.data.objects.new('Anatomical body fitted to canonical skin seams', mesh)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    return mesh


def main():
    source, output, *blend = sys.argv[sys.argv.index('--') + 1:]
    study = json.loads(Path(source).read_text(encoding='utf-8'))
    current, legacy = study['canonical'], study['legacy']
    bind, world, faces, joints, weights, dqs = joined_template(current)
    attached, originals, nearest, edges, counts = seal_to_skin(current, bind, world, faces, joints, weights, dqs)
    distance = nearest[:, 1]
    fitted = fit_anatomy(world, legacy, distance)
    mobility = smooth(distance / .035)
    bottom = smooth((world[:, 1] - .149) / .028)
    smooth_surface(fitted, edges, mobility * bottom, 9)
    x, y, _ = fitted.T
    neck_and_shoulders = smooth((1.340 - y) / .045)
    crotch = (1 - smooth((np.abs(x) - .023) / .032)) * smooth((y - .782) / .028) * smooth((.925 - y) / .028)
    smooth_surface(fitted, edges, mobility * bottom * neck_and_shoulders * (1 - crotch), 36)
    fit_ankles(fitted)
    fitted[attached] = world[attached]
    skin_joints, skin_weights = joints.tolist(), weights.tolist()
    vertices, triangles = fitted.tolist(), faces.tolist()
    for side in (-1, 1):
        ankle = ankle_cycle(edges[counts == 1], fitted, side)
        bare_foot(vertices, triangles, ankle, fitted, skin_joints, skin_weights, current['names'], side)
    points = np.asarray(vertices)
    zone = smooth((points[:, 1] - .066) / .050) * smooth((.26 - points[:, 1]) / .047)
    smooth_surface(points, edges_of(np.asarray(triangles))[0], zone, 23)
    mesh = blender_mesh(points, triangles)
    assert len(mesh.vertices) == len(points)
    normals = np.array([tuple(v.normal) for v in mesh.vertices])[:, [0, 2, 1]] * [1, 1, -1]
    surface = np.array([f.vertices[:] for f in mesh.polygons], dtype=np.int32)
    matrix = np.array(current['bind']).reshape(4, 4).T
    positions = (points - matrix[:3, 3]) @ np.linalg.inv(matrix[:3, :3]).T
    positions[attached] = bind[attached]
    normals[attached] = vectors(current['meshes']['0'], 'normal')[originals]
    result = {'hash': current['hash'], 'legacyHash': legacy['hash'],
              'position': positions.reshape(-1).tolist(), 'normal': normals.reshape(-1).tolist(),
              'joints': np.asarray(skin_joints).reshape(-1).tolist(),
              'weights': np.asarray(skin_weights).reshape(-1).tolist(), 'triangles': surface.reshape(-1).tolist(),
              'dqs': np.r_[dqs, np.zeros(len(vertices) - len(dqs))].tolist(),
              'seamSource': nearest[:, 0].astype(np.int32).tolist(), 'seamFactor': (1 - smooth(distance / .048)).tolist()}
    Path(output).write_text(json.dumps(result, separators=(',', ':')), encoding='utf-8')
    boundary, uses = edges_of(surface)
    closed_feet = not np.any(points[boundary[uses == 1], 1] < .16)
    assert closed_feet, 'The reconstructed lower body has an open foot or ankle'
    print(f'BODY_STUDY {len(mesh.vertices)} vertices, {len(surface)} triangles, {len(attached)} exact skin seams, '
          f'{int(np.count_nonzero(uses == 1))} open edge segments along existing skin interfaces', flush=True)
    if blend:
        bpy.ops.wm.save_as_mainfile(filepath=str(Path(blend[0]).resolve()))


if __name__ == '__main__':
    main()
