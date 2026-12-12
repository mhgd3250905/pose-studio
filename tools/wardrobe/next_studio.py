"""blender -b Next.blend --python-exit-code 1 -P tools/wardrobe/next_studio.py -- out/next/base.glb site/model/wardrobe/next Next-Studio.blend

Make an editable Blender inspection rig. Includes the Next knee shapes and
fractional rotations. The adaptive solver and garment correctives run on web.
"""
from pathlib import Path
import runpy
import sys

import bpy
import numpy as np
from mathutils import Quaternion

helpers = runpy.run_path(str(Path(__file__).with_name('build-next.py')))
Model, decode = helpers['Model'], helpers['decode']


def read_rig(source):
    doc = source.document
    skin = doc['skins'][0]
    names = [doc['nodes'][i]['name'] for i in skin['joints']]
    inverse = decode(source, skin['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1)
    bind = inverse[0].astype(float)
    bind[:3, 3] += doc['nodes'][skin['joints'][0]]['translation']
    return names, inverse, bind


def create_rig(names, inverse, bind, helpers):
    points = dict(zip(names, (bind @ np.linalg.inv(inverse))[:, :3, 3]))
    # These virtual pivots mirror app.js PIVOT_FIX, after rebinding in world space.
    points.update(spineLower=(0, 1, -.01), spineUpper=(0, 1.14, -.02), torso=(0, 1.28, -.02),
                  leftScapula=(.05, 1.36, -.03), rightScapula=(-.05, 1.36, -.03))
    parents, ends = {}, {}

    def chain(*ids):
        for a, b in zip(ids, ids[1:]):
            parents[b] = a
            ends.setdefault(a, b)

    chain('pelvis', 'spineLower', 'spineUpper', 'torso', 'neck', 'head')
    for side in ('left', 'right'):
        chain('torso', *(side + name for name in ('Scapula', 'UpperArm', 'Forearm', 'Hand')))
        chain('pelvis', *(side + name for name in ('Thigh', 'Shin', 'Foot', 'Toe')))
        parents[side+'Patella'] = side+'Thigh'
        for name in names:
            if not name.startswith(side):
                continue
            if 'HipBlend' in name:
                parents[name] = 'pelvis'
            elif 'ShoulderBlend' in name:
                parents[name] = side+'Scapula'
            elif 'Twist' in name or 'WristBend' in name:
                parents[name] = side+'Forearm'
    assert len(names) == 56 and set(parents) == set(names) - {'pelvis'}
    arm = bpy.data.armatures.new('Pose Studio • Next')
    rig = bpy.data.objects.new('00 • Next rig', arm)
    bpy.context.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    rig.show_in_front = True
    arm.display_type = 'STICK'
    bpy.ops.object.mode_set(mode='EDIT')
    groups = [arm.collections.new(label) for label in ('Pose • 22', 'Deform • 34')]
    for name in names:
        bone = arm.edit_bones.new(name)
        helper = any(key in name for key in ('Patella', 'Twist', 'Bend', 'Blend'))
        sign = 1 if name.startswith('left') else -1
        x, y, z = points[name]
        bone.head = (x, -z, y)
        if name in ends:
            x, y, z = points[ends[name]]
        elif name == 'head':
            y += .16
        elif name.endswith('Toe'):
            z += .065
        elif name.endswith('Hand'):
            x += sign * .123
        elif name.endswith('Patella'):
            z += .046
        elif 'HipBlend' in name:
            y -= .052
        else:
            x += sign * .026
        bone.tail = (x, -z, y)
        groups[int(helper)].assign(bone)
    for child, parent in parents.items():
        arm.edit_bones[child].parent = arm.edit_bones[parent]
    for spec in helpers:
        dst, src = (arm.edit_bones[spec[k]] for k in ('name', 'src'))
        assert dst.parent == src.parent
        dst.tail = dst.head + src.vector.normalized() * dst.length
        dst.roll = src.roll
    bpy.ops.object.mode_set(mode='OBJECT')
    for spec in helpers:
        constraint = rig.pose.bones[spec['name']].constraints.new('COPY_ROTATION')
        constraint.target = rig
        constraint.subtarget = spec['src']
        constraint.owner_space = constraint.target_space = 'LOCAL'
        constraint.influence = spec['f']
    groups[1].is_visible = False
    rig['pose_studio'] = 'Knee shapes and helper rotations. Use the web preview for full corrective and garment behaviour.'
    return rig


def add_knee_keys(obj, rig, source, bind):
    """Translate the web knee driver into native Blender shape keys."""
    doc = source.document
    cfg = doc['extras']['jointFix']['corrK']
    skin = doc['meshes'][0]['primitives'][cfg['prim']]
    points = decode(source, skin['attributes']['POSITION']) @ bind[:3, :3].T + bind[:3, 3]
    xyz = np.array([tuple(v.co) for v in obj.data.vertices])
    assert np.allclose(points[:, [0, 2, 1]] * [1, -1, 1], xyz, atol=1e-6)
    obj.shape_key_add(name='Basis', from_mix=False)
    angles = cfg['flex']
    for i, slot in enumerate(cfg['targets']):
        side, fi = slot['side'], slot['fi']
        target = skin['targets'][cfg['offset'] + i]
        delta = source.old_sparse(target['POSITION']) @ bind[:3, :3].T
        key = obj.shape_key_add(name=f"{side} knee {angles[fi]}°", from_mix=False)
        new = xyz + delta[:, [0, 2, 1]] * [1, -1, 1]
        key.data.foreach_set('co', new.astype('f').ravel())
        driver = key.driver_add('value').driver
        # Bone-local Y is the longitudinal axis. Discard twist about it.
        for axis in ('X', 'Z'):
            var = driver.variables.new()
            var.name = 'q' + axis.lower()
            var.type = 'TRANSFORMS'
            t = var.targets[0]
            t.id = rig
            t.bone_target = cfg['sides'][side]['src']
            t.transform_space = 'LOCAL_SPACE'
            t.rotation_mode = 'QUATERNION'
            t.transform_type = 'ROT_' + axis
        angle = '(114.591559026*asin(min(1,sqrt(qx*qx+qz*qz))))'
        low, peak = angles[fi-1:fi+1]
        slope = f'({angle}-{low})/{peak-low}'
        if fi + 1 < len(angles):
            high = angles[fi+1]
            slope += f',({high}-{angle})/{high-peak}'
        driver.expression = f'max(0,min(1,{slope}))'


def color(obj, label, rgba):
    mat = bpy.data.materials.get(label) or bpy.data.materials.new(label)
    mat.diffuse_color = rgba
    obj.color = rgba
    obj.data.materials.clear()
    obj.data.materials.append(mat)


def dress(folder, names, inverse, bind, patterns=None):
    garments = []
    for label, garment, colors in patterns or (
        ('04 • Tank', 'tank', ((.94, .90, .82, 1), (.73, .71, .66, 1))),
        ('05 • Shorts', 'shorts', ((.055, .078, .145, 1), (.033, .043, .088, 1))),
    ):
        source = Model((folder / (garment + '.glb')).read_bytes())
        ids, ibm, transform = read_rig(source)
        assert ids == names and np.allclose(ibm, inverse) and np.allclose(bind, transform)
        for i, src in enumerate(source.document['meshes'][0]['primitives']):
            a = src['attributes']
            points = decode(source, a['POSITION']) @ bind[:3, :3].T + bind[:3, 3]
            faces = decode(source, src['indices']).reshape(-1, 3)
            joints, weights = (decode(source, a[k]) for k in ('JOINTS_0', 'WEIGHTS_0'))
            weights = weights / weights.sum(axis=1, keepdims=True)
            name = label + ({0: '', 1: ' • Trim'}.get(i, f' • {i + 1}'))
            ob, _, _ = helpers['build_object'](name, points, faces.tolist(), joints, weights, names)
            color(ob, name, colors[i])
            garments.append(ob)
    return garments


def mask(ob, label, region):
    ids = np.flatnonzero(region).tolist()
    if not ids:
        return
    group = ob.vertex_groups.new(name=label)
    group.add(ids, 1., 'REPLACE')
    mod = ob.modifiers.new(label, 'MASK')
    mod.vertex_group = label
    mod.invert_vertex_group = True
    return mod


def main():
    base, folder, output = map(Path, sys.argv[sys.argv.index('--')+1:])
    if not bpy.app.background or output.resolve() == Path(bpy.data.filepath).resolve() or output.exists():
        raise ValueError('Run in background with an unused output path')
    body = sorted((o for o in bpy.context.scene.objects if o.type == 'MESH'), key=lambda o: o.name)
    names, inverse, bind = read_rig(Model(base.read_bytes()))
    assert len(body) == 3 and all([g.name for g in o.vertex_groups] == names for o in body)
    source = Model((folder.parent / 'body-next.glb').read_bytes())
    rig = create_rig(names, inverse, bind, source.document['extras']['jointFix']['helpers'])
    add_knee_keys(body[1], rig, source, bind)
    clothes = dress(folder, names, inverse, bind)
    for ob in body:
        color(ob, 'Skin • warm clay', (.68, .424, .303, 1))
    # Non-destructive coverage for this outfit. Toggle the named masks off when
    # editing the undressed mesh. The source meshes and vertex order are intact.
    ob = body[1]
    x, z, y = np.array([tuple(v.co) for v in ob.data.vertices]).T
    z = -z
    shoulder = .138 + .063 * np.clip((1.381-y)/.14, 0, 1)
    neck = 1.431 - .084*np.maximum(0, (z+.005) / np.hypot(x, z+.005).clip(.001))**2
    mask(ob, 'Under tank', (np.abs(x) < shoulder) & (y > .975) & (y < neck))
    mask(ob, 'Under shorts', (np.abs(x) < .22) & (y > .632) & (y < 1.002))
    for obj in body + clothes:
        obj.parent = rig
        mod = obj.modifiers.new('Pose Studio skin', 'ARMATURE')
        mod.object = rig
    bpy.ops.object.select_all(action='DESELECT')
    rig.hide_set(True)
    bpy.context.view_layer.objects.active = body[1]
    for area in bpy.context.screen.areas:
        if area.type == 'VIEW_3D':
            space = area.spaces.active
            space.overlay.show_overlays = False
            space.shading.type = 'SOLID'
            space.shading.color_type = 'MATERIAL'
            view = space.region_3d
            view.view_perspective = 'ORTHO'
            view.view_rotation = Quaternion((.70710678, .70710678, 0, 0))
            view.view_distance = 2.45
            view.view_location = (0, 0, .85)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(output))
    print('Studio:', output, len(rig.data.bones), 'bones,', len(body + clothes), 'weighted meshes')


if __name__ == '__main__':
    main()
