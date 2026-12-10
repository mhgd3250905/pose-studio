"""Author v6j hand keys in Blender from an indexed neutral hand snapshot.

blender --background --python author-hand-shapes.py -- HAND.json SHAPES.npz [HANDS.blend]
The saved scene uses Blender +Z up; the snapshot and packed deltas use glTF +Y up.
"""
import json
from pathlib import Path
import sys

import bpy
import numpy as np
from mathutils import Vector


# Endpoints and knuckle locations measured on the neutral hand. Work in a
# reflected frame shared by both hands so each preset has the same controls.
DIGITS = (
    ((.710, 1.327, .030), (.765, 1.321, .054), (.28, .59, .82)),
    ((.744, 1.339, .013), (.821, 1.334, .023), (.14, .53, .78)),
    ((.749, 1.341, -.009), (.829, 1.341, -.015), (.15, .52, .77)),
    ((.742, 1.342, -.026), (.816, 1.347, -.041), (.17, .54, .79)),
    ((.735, 1.344, -.038), (.787, 1.351, -.057), (.17, .54, .78)),
)
# Local flexion at the base, middle and last joint. The thumb moves across
# the palm; the four fingers flex toward the lower side of the hand.
PRESETS = {
    'Relaxed': ((9, 7, 2), (11, 19, 11), (15, 22, 13), (20, 24, 14), (24, 27, 16)),
    'Support': ((-3, 1, 0), (9, 3, -2), (12, 4, -2), (14, 5, -3), (19, 5, -3)),
    'Fist': ((21, 12, 4), (69, 72, 48), (73, 75, 47), (76, 74, 46), (78, 75, 43)),
}
HOLD_WIDTHS = (.009, .011, .008)


def smooth(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def curl(points, base, tip, knuckles, degrees, widths, thumb):
    along = tip - base
    length = np.linalg.norm(along)
    along = along / length
    inward = np.array([0, -.16, -1.] if thumb else [0, -1., 0])
    inward -= np.dot(inward, along) * along
    inward /= np.linalg.norm(inward)
    across = np.cross(along, inward)
    s = (points - base) @ along
    steps = np.linspace(0, length + .021, 360)
    angle = np.zeros(steps.size)
    for joint, deg, width in zip(knuckles, degrees, widths):
        center = joint * length
        angle += np.deg2rad(deg) * smooth((steps - center + width) / (2 * width))

    # Integrate the moving cross section. Rotating each cross section
    # around its own center keeps each finger's thickness through a curl.
    u, v = np.cos(angle), np.sin(angle)
    dt = np.diff(steps)
    curve_u = np.r_[0, np.cumsum((u[1:] + u[:-1]) * dt * .5)]
    curve_v = np.r_[0, np.cumsum((v[1:] + v[:-1]) * dt * .5)]
    bend = np.interp(s, steps, angle)
    cu = np.where(s > 0, np.interp(s, steps, curve_u), s)
    cv = np.interp(s, steps, curve_v)
    radius = (points - base) @ inward
    width = (points - base) @ across
    reached = base + np.outer(cu - radius * np.sin(bend), along)
    reached += np.outer(cv + radius * np.cos(bend), inward) + np.outer(width, across)
    return reached - points


def shape_delta(points, preset, sign):
    use = points[:, 0] * sign > .697
    sample = points[use].copy()
    sample[:, 0] *= sign
    offsets, distance = [], []
    for i, (base, tip, knuckles) in enumerate(DIGITS):
        base, tip = np.array(base), np.array(tip)
        # Classify along the outline from above. Blend near digit webs;
        # on the separated finger portions the nearest digit is dominant.
        slope = (tip[2] - base[2]) / (tip[0] - base[0])
        lane = base[2] + (sample[:, 0] - base[0]) * slope
        distance.append(np.abs(sample[:, 2] - lane))
        widths = HOLD_WIDTHS if preset == 'Fist' else (.006, .006, .004)
        offsets.append(curl(sample, base, tip, knuckles, PRESETS[preset][i], widths, i == 0))
    distance = np.asarray(distance)
    weights = smooth((.0045 - distance + distance.min(axis=0)) / .0045)
    weights /= weights.sum(axis=0)
    local = np.einsum('ij,ijk->jk', weights, offsets)
    local[:, 0] *= sign
    delta = np.zeros_like(points)
    delta[use] = local
    return delta


def to_blender(points):
    return points[:, (0, 2, 1)] * [1, -1, 1]


def from_blender(points):
    return points[:, (0, 2, 1)] * [1, 1, -1]


def geometric_normals(points, triangles, weld, groups):
    a, b, c = points[triangles].transpose(1, 0, 2)
    face = np.cross(b - a, c - a)
    smooth_normals = np.zeros((groups, 3))
    for corner in range(3):
        np.add.at(smooth_normals, weld[triangles[:, corner]], face)
    return smooth_normals[weld]


def main():
    source, output, *blend = sys.argv[sys.argv.index('--') + 1:]
    basis = json.loads(Path(source).read_text(encoding='utf-8'))
    points = np.asarray(basis['positions']).reshape(-1, 3)
    triangles = np.asarray(basis['triangles']).reshape(-1, 3)
    inv = np.asarray(basis['bindFromWorld']).reshape(-1, 3, 3)
    fwd = np.linalg.inv(inv)
    normal = np.asarray(basis['normals']).reshape(-1, 3)
    world_normal = np.einsum('nji,nj->ni', inv, normal)
    _, weld = np.unique(np.rint(points * 500000).astype(np.int64), axis=0, return_inverse=True)
    n_groups = int(weld.max()) + 1
    rest_normals = geometric_normals(points, triangles, weld, n_groups)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    mesh = bpy.data.meshes.new('v6j hand surfaces')
    mesh.from_pydata(to_blender(points).tolist(), [], triangles.tolist())
    mesh.update()
    mesh.polygons.foreach_set('use_smooth', np.ones(len(mesh.polygons), dtype=bool))
    obj = bpy.data.objects.new('v6j hand poses', mesh)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    obj.shape_key_add(name='Basis')

    output_arrays = {'hash': basis['hash'], 'prim': basis['primitive']}
    for side, sign in [('left', 1), ('right', -1)]:
        for preset in PRESETS:
            name = side + 'Hand' + preset
            delta = shape_delta(points, preset, sign)
            coords = to_blender(points + delta)
            key = obj.shape_key_add(name=name)
            key.data.foreach_set('co', np.asarray(coords, dtype=np.float32).ravel())
            saved = np.empty(points.size, dtype=np.float32)
            key.data.foreach_get('co', saved)
            posed = from_blender(saved.reshape(-1, 3)).astype(np.float64)
            affected = np.linalg.norm(delta, axis=1) > .000002
            delta = np.where(affected[:, None], posed - points, 0)
            target_normals = geometric_normals(posed, triangles, weld, n_groups)
            normal_delta = np.zeros_like(normal)
            for i in np.flatnonzero(affected):
                before, after = Vector(rest_normals[i]), Vector(target_normals[i])
                if min(before.length, after.length) > 1e-10:
                    change = before.rotation_difference(after)
                    n = fwd[i].T @ (change @ Vector(world_normal[i]))
                    normal_delta[i] = n / np.linalg.norm(n) * np.linalg.norm(normal[i]) - normal[i]
            output_arrays[name + '_position'] = np.einsum('nij,nj->ni', inv, delta)
            output_arrays[name + '_normal'] = normal_delta
            print(name, int(affected.sum()), 'vertices, max move mm', round(np.linalg.norm(delta, axis=1).max() * 1000, 1), flush=True)
    np.savez_compressed(output, **output_arrays)
    if blend:
        for area in bpy.context.screen.areas:
            if area.type == 'VIEW_3D':
                area.spaces.active.region_3d.view_distance = .43
                area.spaces.active.region_3d.view_location = (.74, 0, 1.33)
        bpy.ops.wm.save_as_mainfile(filepath=str(Path(blend[0]).resolve()))


if __name__ == '__main__':
    main()
