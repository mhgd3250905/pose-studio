"""Blender 4.5 LTS: blender --background --factory-startup --python-exit-code 1
--python tools/joint/forefoot/author-high-flex.py -- STUDY.glb AUTHORED.json

Use prepare-blender-source.mjs to make STUDY.glb from the base rig, then
pass AUTHORED.json to pack-high-flex.mjs. These tools only append toe morphs.
"""
import argparse
import json
import math
from pathlib import Path
import struct
import sys

import bpy
from mathutils import Quaternion, Vector
import numpy as np


parser = argparse.ArgumentParser()
parser.add_argument('input')
parser.add_argument('output')
args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:])
anchor_angle = -85.
relaxation = (1.4, 96, 9)
assert 'FINISHED' in bpy.ops.import_scene.gltf(filepath=str(Path(args.input).resolve()),
                                               merge_vertices=False, disable_bone_shape=True)
rig, = [o for o in bpy.context.scene.objects if o.type == 'ARMATURE']
obj, = [o for o in bpy.context.scene.objects if o.type == 'MESH' and o.find_armature() == rig]


def coords(source=obj):
    current = source.evaluated_get(bpy.context.evaluated_depsgraph_get())
    mesh = current.to_mesh()
    try:
        p = np.empty(len(mesh.vertices) * 3, dtype=np.float32)
        mesh.vertices.foreach_get('co', p)
        matrix = np.array(current.matrix_world)
        return p.reshape(-1, 3) @ matrix[:3, :3].T + matrix[:3, 3]
    finally:
        current.to_mesh_clear()


def weight(name):
    group = obj.vertex_groups[name]
    return np.array([next((g.weight for g in v.groups if g.group == group.index), 0.)
                     for v in obj.data.vertices], dtype=np.float32)


def rotate(side, angle):
    toe = rig.pose.bones[side + 'Toe']
    axis = (rig.matrix_world @ toe.bone.matrix_local).to_quaternion().inverted() @ Vector((1, 0, 0))
    toe.rotation_mode = 'QUATERNION'
    toe.rotation_quaternion = Quaternion(axis, math.radians(angle))
    bpy.context.view_layer.update()


rest = coords()
with Path(args.input).open('rb') as model:
    source_header = model.read(20)
    source = json.loads(model.read(struct.unpack_from('<I', source_header, 12)[0]))
counts = [source['accessors'][p['attributes']['POSITION']]['count'] for p in source['meshes'][0]['primitives']]
layers = np.repeat(np.arange(len(counts)), counts)
assert len(layers) == len(rest), 'Imported geometry changed vertex count or primitive layout'
edges = np.empty(len(obj.data.edges) * 2, dtype=np.int32)
obj.data.edges.foreach_get('vertices', edges)
a, b = edges.reshape(-1, 2).T
lengths = np.linalg.norm(rest[a] - rest[b], axis=1)
z = -rest[:, 1]


def side_info(side):
    old = weight(side + 'Toe')
    foot = weight(side + 'Foot')
    shoe = old + foot > .99
    near = shoe & (z >= .064) & (z <= .173) & (rest[:, 2] < .092)
    base = (lengths >= .0005)
    return shoe, {'crease': base & (np.abs(old[a] - old[b]) >= .04),
                  'band': base & near[a] & near[b]}


def stats(points, filters):
    ratios = np.linalg.norm(points[a] - points[b], axis=1)
    result = {}
    for key, mask in filters.items():
        r = ratios[mask] / lengths[mask]
        result[key] = dict(n=len(r), p10=float(np.quantile(r, .1)), p50=float(np.quantile(r, .5)),
                           p90=float(np.quantile(r, .9)), p95=float(np.quantile(r, .95)),
                           under=int(np.count_nonzero(r < .7)), over=int(np.count_nonzero(r > 1.3)))
    return result


def ease(t):
    u = np.clip(t, 0., 1.)
    return u * u * (3 - 2 * u)


def make_edge_relaxation(shoe):
    """Weld coincident material borders so their corrective stays identical."""
    region = shoe & (z >= .061) & (z <= .181) & (rest[:, 2] < .094)
    IDs = np.flatnonzero(region)
    group = np.full(len(rest), -1, dtype=np.int32)
    _, anchor, duplicate = np.unique(np.rint(rest[IDs] * 1e6).astype(np.int64), axis=0,
                                     return_index=True, return_inverse=True)
    group[IDs] = duplicate
    representatives = IDs[anchor]
    has = region[a] & region[b] & (lengths >= .00015)
    uv = np.column_stack([group[a[has]], group[b[has]]])
    uv.sort(axis=1)
    u, v = np.unique(uv, axis=0).T
    edges = np.linalg.norm(rest[representatives[u]] - rest[representatives[v]], axis=1)
    mobile = ease((z[representatives] - .081) / .021) * ease((.162 - z[representatives]) / .013)
    count = len(representatives)
    seam_region = region & (rest[:, 2] < .020) & (z > .081) & (z < .162)
    upper = np.flatnonzero(seam_region & (layers == 6))
    sole = np.flatnonzero(seam_region & (layers == 7))
    assert len(upper) and len(sole), 'The imported wrap and sole should be separately identifiable'
    pairing = []
    for start in range(0, len(sole), 256):
        chunk = sole[start:start + 256]
        distances = np.linalg.norm(rest[chunk, None] - rest[upper][None], axis=-1)
        closest = np.argmin(distances, axis=1)
        pairing.extend((group[a], group[upper[c]]) for i, (a, c) in enumerate(zip(chunk, closest))
                       if distances[i, c] < .0045 and group[a] != group[upper[c]])
    join_u, join_v = np.unique(np.asarray(pairing), axis=0).T
    join_force = 4.5
    degree = np.bincount(u, minlength=count) + np.bincount(v, minlength=count)
    join_degree = np.bincount(join_u, minlength=count) + np.bincount(join_v, minlength=count)
    degree = np.maximum(1., degree + join_force * join_degree)[:, None]
    freedom = mobile[u] + mobile[v]
    wu = np.divide(mobile[u], freedom, out=np.zeros_like(freedom), where=freedom > 1e-8)
    wv = np.divide(mobile[v], freedom, out=np.zeros_like(freedom), where=freedom > 1e-8)
    join_freedom = mobile[join_u] + mobile[join_v]
    join_wu = np.divide(mobile[join_u], join_freedom, out=np.zeros_like(join_freedom), where=join_freedom > 1e-8)
    join_wv = np.divide(mobile[join_v], join_freedom, out=np.zeros_like(join_freedom), where=join_freedom > 1e-8)

    def accumulate(i, values):
        return np.column_stack([np.bincount(i, weights=c, minlength=count) for c in values.T])

    def apply(posed, gain, iterations, maximum_mm):
        original = posed[representatives]
        work = original.copy()
        original_seam = original[join_v] - original[join_u]
        cap = maximum_mm / 1000
        for _ in range(iterations):
            vec = work[v] - work[u]
            length = np.linalg.norm(vec, axis=1)
            aim = np.clip(length, edges * .88, edges * 1.19)
            residual = np.divide(length - aim, length, out=np.zeros_like(length), where=length > 1e-8)
            force = vec * residual[:, None]
            seam = join_force * (work[join_v] - work[join_u] - original_seam)
            adjustment = (accumulate(u, force * wu[:, None]) - accumulate(v, force * wv[:, None])
                          + accumulate(join_u, seam * join_wu[:, None]) - accumulate(join_v, seam * join_wv[:, None]))
            update = adjustment / degree
            step = gain * update * mobile[:, None]
            step[:, 0] *= .32
            work += step
            delta = work - original
            distance = np.linalg.norm(delta, axis=1)
            factor = np.minimum(1., np.divide(cap, distance, out=np.ones_like(distance), where=distance > 1e-8))
            work = original + delta * factor[:, None]
        delta = work - original
        result = posed.copy()
        result[IDs] += delta[duplicate]
        return result
    return apply


def evaluate_pose_shape(side, posed, goal):
    """Build a Blender shape key on the evaluated shoe and return its evaluated vertices."""
    mesh = bpy.data.meshes.new(side + ' high-flex corrective study')
    mesh.from_pydata(posed.tolist(), [], [tuple(p.vertices) for p in obj.data.polygons])
    mesh.update()
    sculpt = bpy.data.objects.new(side + ' high-flex corrective study', mesh)
    bpy.context.collection.objects.link(sculpt)
    sculpt.shape_key_add(name='Before', from_mix=False)
    key = sculpt.shape_key_add(name='Soften forefoot at high flex', from_mix=False)
    key.data.foreach_set('co', goal.astype(np.float32).reshape(-1))
    key.value = 1.
    bpy.context.view_layer.update()
    result = coords(sculpt)
    bpy.data.objects.remove(sculpt, do_unlink=True)
    bpy.data.meshes.remove(mesh)
    return result


out = {}
for side in ('left', 'right'):
    shoe, filters = side_info(side)
    rotate(side, anchor_angle)
    posed = coords()
    previous = stats(posed, filters)
    hint = make_edge_relaxation(shoe)(posed, *relaxation)
    final = evaluate_pose_shape(side, posed, hint)
    equivalence = np.max(np.abs(hint - final))
    assert equivalence < 2e-6, (side, equivalence)
    correction = final - posed
    changed = np.where(np.linalg.norm(correction, axis=1) > 2e-6)[0]
    out[side] = dict(original=previous, corrected=stats(final, filters), error=float(equivalence),
                     anchors=rest[changed].tolist(), delta=correction[changed].tolist(),
                     maximum_mm=float(1000 * np.max(np.linalg.norm(correction, axis=1))))
    rotate(side, 0)
Path(args.output).write_text(json.dumps(dict(angle=anchor_angle, shape=relaxation, **out)), encoding='utf-8')
print('BLENDER_HIGH_FLEX_DONE ' + json.dumps({side: {key: v for key, v in result.items()
      if key in ('original', 'corrected', 'maximum_mm', 'error')} for side, result in out.items()}), flush=True)
