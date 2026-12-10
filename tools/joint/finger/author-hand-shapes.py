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
    'Relaxed': ((7, 3, 1), (8, 7, 3), (10, 8, 4), (12, 10, 5), (12, 8, 4)),
    'Support': ((-2, 0, 0), (3, 1, 0), (6, 2, 0), (9, 2, 0), (7, 1, 0)),
    'Fist': ((21, 12, 4), (69, 72, 48), (73, 75, 47), (76, 74, 46), (78, 75, 43)),
}
HOLD_WIDTHS = (.009, .011, .008)


def smooth(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def digit_lane(x, base, tip):
    slope = (tip[2] - base[2]) / (tip[0] - base[0])
    return base[2] + (x - base[0]) * slope


def digit_weights(sample):
    distance = []
    for base, tip, _ in DIGITS:
        lane = digit_lane(sample[:, 0], base, tip)
        distance.append(np.abs(sample[:, 2] - lane))
    distance = np.asarray(distance)
    weights = smooth((.0045 - distance + distance.min(axis=0)) / .0045)
    return weights / weights.sum(axis=0)


def straighten_digits(points, sign):
    use = points[:, 0] * sign > .697
    sample = points[use].copy()
    sample[:, 0] *= sign
    weights = digit_weights(sample)
    delta = np.zeros_like(sample)
    for i, (base, tip, _) in enumerate(DIGITS):
        base, tip = np.array(base), np.array(tip)
        length = np.linalg.norm(tip - base)
        along = (tip - base) / length
        lateral = np.cross(along, np.array([0., -1., 0.]))
        lateral /= np.linalg.norm(lateral)
        vertical = np.cross(lateral, along)
        distance = (sample - base) @ along
        section = (sample - base) @ np.array([vertical, lateral]).T
        rows = (weights[i] > .84) & (distance > length * .14)
        little = i == 4
        steps = np.linspace((.16 if little else .23) * length, .91 * length, 49)
        section_bounds = []
        for s in steps:
            nearby = section[rows & (np.abs(distance - s) < .0021)]
            if len(nearby) < 8:
                nearest = np.flatnonzero(rows)
                nearby = section[nearest[np.argsort(np.abs(distance[nearest] - s))[:18]]]
            section_bounds.append(np.quantile(nearby, [.025, .975], axis=0))
        low, high = np.moveaxis(np.asarray(section_bounds), 1, 0)
        centers = (low + high) * .5
        radii = (high - low) * .5
        axis = np.column_stack([np.ones(steps.size), steps / length])
        # Fit from the visible digit, leaving the web and palm attachments in place.
        fit = steps / length >= .28 if little else np.ones(steps.size, dtype=bool)
        linear_centers = axis @ np.linalg.lstsq(axis[fit], centers[fit], rcond=None)[0]
        first, transition = (.10, .22) if little else (.18, .29)
        blend = smooth((distance / length - first) / transition) * weights[i]
        radius_blend = blend * (1 - smooth((distance / length - .76) / .19))
        for j, direction in enumerate((vertical, lateral)):
            center = np.interp(distance, steps, centers[:, j])
            target = np.interp(distance, steps, linear_centers[:, j])
            radius = np.interp(distance, steps, radii[:, j])
            padded = np.pad(radii[:, j], 7, mode='edge')
            kernel = np.exp(-.5 * (np.arange(-7, 8) / (5 if little else 3.6)) ** 2)
            average = np.convolve(padded, kernel / kernel.sum(), mode='valid')
            if little:
                # Retain the fingertip and reduce the abrupt proximal knuckle step.
                taper = axis @ np.linalg.lstsq(axis[fit], average[fit], rcond=None)[0]
                average = .55 * average + .45 * taper
            target_radius = np.interp(distance, steps, average)
            ratio = np.clip(target_radius / np.maximum(radius, .003), .85, 1.14)
            center_gain = 1. if little else .70 if i == 0 else .90
            offset = (target - center) * blend * center_gain
            offset += (section[:, j] - center) * (ratio - 1) * radius_blend * (.9 if little else .72)
            delta += np.outer(offset, direction)
    delta[:, 0] *= sign
    result = np.zeros_like(points)
    result[use] = delta
    return result


def lower_pinky_root(points, sign):
    x = points[:, 0] * sign
    ring_lane = digit_lane(x, *DIGITS[3][:2])
    little_lane = digit_lane(x, *DIGITS[4][:2])
    web = (ring_lane + little_lane) * .5
    outer = smooth((web - points[:, 2]) / .009)
    root = smooth((x - .736) / .014)
    # Translate the proximal section, then ease out so the finger keeps its thickness.
    offset = root * (.0064 - .0034 * smooth((x - .754) / .032))
    delta = np.zeros_like(points)
    delta[:, 1] = -offset * outer
    return delta


def pinky_edge_sections(points, triangles, sign):
    x = points[:, 0] * sign
    side = triangles[((x[triangles] > .719) & (x[triangles] < .781)).all(axis=1)]
    edges = side[:, [(0, 1), (1, 2), (2, 0)]].reshape(-1, 2)
    edges = np.unique(np.sort(edges, axis=1), axis=0)
    start, end = x[edges].T
    stations = np.linspace(.724, .776, 53)
    bounds = []
    for station in stations:
        crossed = ((start < station) & (end >= station)) | ((end < station) & (start >= station))
        first, last = points[edges[crossed]].transpose(1, 0, 2)
        t = (station - start[crossed]) / (end[crossed] - start[crossed])
        cut = first + t[:, None] * (last - first)
        outer = cut[cut[:, 2] < cut[:, 2].min() + .008, 1]
        bounds.append((outer.min(), outer.max()))
    return stations, np.asarray(bounds)


def fit_pinky_attachment(points, triangles, sign):
    # The little finger is still joined to the palm here. Fit the dorsal and
    # palmar envelopes independently so the web tapers into the free finger.
    stations, bounds = pinky_edge_sections(points, triangles, sign)

    def anchor(x):
        span = np.abs(stations - x) < .0031
        offsets = stations[span] - x
        basis = np.column_stack([np.ones(offsets.size), offsets])
        center, slope = np.linalg.lstsq(basis, bounds[span], rcond=None)[0]
        return center, np.clip(slope, -.55, .55)

    start, end = .731, .763
    palm, palm_slope = anchor(start)
    digit, digit_slope = anchor(end)
    # Keep the fitted envelopes between the two anchors. An unconstrained
    # tangent can create a hollow just behind the knuckle.
    slope_limit = 2 * (digit - palm) / (end - start)
    min_slope, max_slope = np.minimum(0, slope_limit), np.maximum(0, slope_limit)
    palm_slope = np.clip(palm_slope, min_slope, max_slope)
    digit_slope = np.clip(digit_slope, min_slope, max_slope)
    x = points[:, 0] * sign
    active = (x > start) & (x < end)
    x = x[active]
    sample = points[active]
    t = (x - start) / (end - start)
    blend = smooth(t)[:, None]
    tangent = ((end - start) * t * (1 - t))[:, None]
    profile = (1 - blend) * palm + blend * digit
    profile += tangent * ((1 - t[:, None]) * palm_slope - t[:, None] * digit_slope)
    low, high = [np.interp(x, stations, bound) for bound in bounds.T]
    height = np.clip((sample[:, 1] - low) / np.maximum(high - low, .003), 0, 1)
    shift = (1 - height) * (profile[:, 0] - low) + height * (profile[:, 1] - high)

    web = (digit_lane(x, *DIGITS[3][:2]) + digit_lane(x, *DIGITS[4][:2])) * .5
    lateral = smooth((web - sample[:, 2]) / .007)
    feather = smooth((x - start) / .005) * smooth((end - x) / .005)
    delta = np.zeros_like(points)
    delta[active, 1] = shift * lateral * feather
    return delta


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
    offsets = []
    for i, (base, tip, knuckles) in enumerate(DIGITS):
        base, tip = np.array(base), np.array(tip)
        widths = HOLD_WIDTHS if preset == 'Fist' else (.009, .010, .008)
        offsets.append(curl(sample, base, tip, knuckles, PRESETS[preset][i], widths, i == 0))
    weights = digit_weights(sample)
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

    def bind_normals(posed):
        target = geometric_normals(posed, triangles, weld, n_groups)
        result = normal.copy()
        for i in np.flatnonzero(np.linalg.norm(target - rest_normals, axis=1) > 1e-10):
            before, after = Vector(rest_normals[i]), Vector(target[i])
            if min(before.length, after.length) > 1e-10:
                change = before.rotation_difference(after)
                n = fwd[i].T @ (change @ Vector(world_normal[i]))
                result[i] = n / np.linalg.norm(n)
        return result

    bpy.ops.wm.read_factory_settings(use_empty=True)
    straightened = points + straighten_digits(points, 1) + straighten_digits(points, -1)
    pinky_offsets = {sign: lower_pinky_root(straightened, sign) for sign in (1, -1)}
    seated = straightened + pinky_offsets[1] + pinky_offsets[-1]
    attachment = {sign: fit_pinky_attachment(seated, triangles, sign) for sign in (1, -1)}
    proposed = seated + attachment[1] + attachment[-1]
    mesh = bpy.data.meshes.new('v6j hand surfaces')
    mesh.from_pydata(to_blender(proposed).tolist(), [], triangles.tolist())
    mesh.update()
    mesh.polygons.foreach_set('use_smooth', np.ones(len(mesh.polygons), dtype=bool))
    obj = bpy.data.objects.new('v6j hand poses', mesh)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    basis_key = obj.shape_key_add(name='Basis')
    prior = obj.shape_key_add(name='PreviousOpen')
    prior.data.foreach_set('co', to_blender(points).astype(np.float32).ravel())

    def read_shape(key):
        saved = np.empty(points.size, dtype=np.float32)
        key.data.foreach_get('co', saved)
        return from_blender(saved.reshape(-1, 3)).astype(np.float64)

    opened = read_shape(basis_key)
    open_delta = np.where((np.linalg.norm(proposed - points, axis=1) > .000002)[:, None], opened - points, 0)
    opened = points + open_delta
    open_normal = bind_normals(opened)
    output_arrays = {'hash': basis['hash'], 'prim': basis['primitive'],
                     'open_position': np.einsum('nij,nj->ni', inv, open_delta), 'open_normal': open_normal - normal}

    for side, sign in [('left', 1), ('right', -1)]:
        for preset in PRESETS:
            name = side + 'Hand' + preset
            delta = shape_delta(straightened, preset, sign)
            if preset == 'Fist':
                # Keep the existing clearance between the folded pinky and the palm.
                delta -= pinky_offsets[sign] + attachment[sign]
            else:
                posed = seated + delta
                delta += fit_pinky_attachment(posed, triangles, sign) - attachment[sign]
            coords = to_blender(opened + delta)
            key = obj.shape_key_add(name=name)
            key.data.foreach_set('co', np.asarray(coords, dtype=np.float32).ravel())
            affected = np.linalg.norm(delta, axis=1) > .000002
            delta = np.where(affected[:, None], read_shape(key) - opened, 0)
            output_arrays[name + '_position'] = np.einsum('nij,nj->ni', inv, delta)
            normal_delta = bind_normals(opened + delta) - open_normal
            output_arrays[name + '_normal'] = np.where(affected[:, None], normal_delta, 0)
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
