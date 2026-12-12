"""Build the self-contained Next 02 or Next 03 Blender rig.

node tools/wardrobe/next02-face.mjs
blender -b Next02-source.blend --python-exit-code 1 -P tools/wardrobe/next02_studio.py -- out/next/base.glb site/model/wardrobe/next2 out/next02-blender/face.json Pose-Studio-Next-02.blend
For Next 03 set POSE_BODY=next3 for both steps. Keep the next2 outfit folder.
"""
from pathlib import Path
import hashlib
import json
import os
import sys

import bpy
import numpy as np
from mathutils import Quaternion

sys.path.insert(0, str(Path(__file__).resolve().parent))
import next_studio as studio

BODY = os.getenv('POSE_BODY') or 'next2'
VERSION = {'next2': 2, 'next3': 3}[BODY]
LABEL = f'Next {VERSION:02d}'
GUIDE = LABEL + ' 使用说明'

SUIT = '01 服装套装'
HAIR = '02 发型'
FACE = '03 表情'
LEFT, RIGHT = '04 左手', '05 右手'
TOP, PANTS, SHOE = '06 上衣', '07 裤子', '08 鞋子'


def options(key, labels, default=0):
    scene = bpy.context.scene
    scene[key] = default
    description = '，'.join(f'{i} {s}' for i, s in enumerate(labels))
    scene.id_properties_ui(key).update(min=0, max=len(labels) - 1, description=description)
    bpy.data.texts[GUIDE].write(f'{key}\n{description}\n\n')


def drive(obj, field, expression, controls, index=-1):
    driver = obj.driver_add(field, index).driver
    for name, key in controls.items():
        var = driver.variables.new()
        var.type = 'SINGLE_PROP'
        var.name = name
        t = var.targets[0]
        t.id_type = 'SCENE'
        t.id = bpy.context.scene
        t.data_path = f'["{key}"]'
    driver.expression = expression


def visibility(obj, hide, controls):
    for field in ('hide_viewport', 'hide_render'):
        drive(obj, field, hide, controls)


def layer_visible(slot, variant):
    # Each slot follows the outfit unless the user has overridden it.
    return f'look!=0 and (look if choice==0 else choice)=={variant+1}', {'look': SUIT, 'choice': slot}


def cover(ob, label, region, slot, variant):
    mod = studio.mask(ob, label, region)
    if mod:
        for field in ('show_viewport', 'show_render'):
            drive(mod, field, *layer_visible(slot, variant))


def assign(obj, collection):
    for old in list(obj.users_collection):
        old.objects.unlink(obj)
    collection.objects.link(obj)


def collection(name):
    result = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(result)
    return result


def skin(obj, rig):
    obj.parent = rig
    mod = obj.modifiers.new('Pose Studio skin', 'ARMATURE')
    mod.object = rig


def check_weights(ob, source):
    # Vertex positions alone cannot distinguish revisions of the weights.
    # Verify the actual rig before recording the source hashes.
    core = source.document['meshes'][0]['primitives'][1]['attributes']
    ids, values = (studio.decode(source, core[k]) for k in ('JOINTS_0', 'WEIGHTS_0'))
    count = len(ob.data.vertices)
    expected = np.zeros((count, len(ob.vertex_groups)), dtype='f')
    np.add.at(expected, (np.arange(count)[:, None], ids), values)
    actual = np.zeros_like(expected)
    for v in ob.data.vertices:
        for g in v.groups:
            actual[v.index, g.group] = g.weight
    if not np.allclose(actual, expected, atol=1e-6):
        raise ValueError(f'Regenerate the matching Next{VERSION:02d}-source.blend and body-{BODY}.glb pair')


def hand_keys(ob, source, bind):
    cfg = source.document['extras']['handShapes']
    skin = source.document['meshes'][0]['primitives'][cfg['prim']]
    ob.shape_key_add(name='Basis', from_mix=False)
    xyz = np.array([tuple(v.co) for v in ob.data.vertices])
    for i, name in enumerate(cfg['names']):
        accessor = skin['targets'][cfg['offset'] + i]['POSITION']
        delta = source.old_sparse(accessor) @ bind[:3, :3].T
        key = ob.shape_key_add(name=name, from_mix=False)
        move = xyz + delta[:, [0, 2, 1]] * [1, -1, 1]
        key.data.foreach_set('co', move.astype('f').ravel())
        index = next(j for j, tail in enumerate(('Relaxed', 'Support', 'Fist'), 1) if name.endswith(tail))
        drive(key, 'value', f'hand=={index}', {'hand': LEFT if name.startswith('left') else RIGHT})


def elbow_keys(ob, rig, source, bind):
    cfg = source.document['extras']['jointFix']['corrE']
    skin = source.document['meshes'][0]['primitives'][cfg['prim']]
    xyz = np.array([tuple(v.co) for v in ob.data.vertices])
    for i, spec in enumerate(cfg['targets']):
        side, fi = spec['side'], spec['fi']
        target = skin['targets'][cfg['offset'] + i]['POSITION']
        delta = source.old_sparse(target) @ bind[:3, :3].T
        low, peak = cfg['flex'][fi-1:fi+1]
        key = ob.shape_key_add(name=f'{side} elbow {peak}°', from_mix=False)
        moved = xyz + delta[:, [0, 2, 1]] * [1, -1, 1]
        key.data.foreach_set('co', moved.astype('f').ravel())
        driver = key.driver_add('value').driver
        # Swing about the rest forearm direction is independent of twist.
        for axis in ('X', 'Z'):
            var = driver.variables.new()
            var.type, var.name = 'TRANSFORMS', 'q'+axis.lower()
            t = var.targets[0]
            t.id, t.bone_target = rig, cfg['sides'][side]['src']
            t.transform_space, t.rotation_mode = 'LOCAL_SPACE', 'QUATERNION'
            t.transform_type = 'ROT_'+axis
        angle = '(114.591559026*asin(min(1,sqrt(qx*qx+qz*qz))))'
        slope = f'({angle}-{low})/{peak-low}'
        if fi+1 < len(cfg['flex']):
            high = cfg['flex'][fi+1]
            slope += f',({high}-{angle})/{high-peak}'
        driver.expression = f'max(0,min(1,{slope}))'


def add_volume(ob, rig, source, part):
    # Blend the same linear and dual-quaternion skinning fields as jointfix.js.
    # Both modifiers operate on the shape-key result, without a second pose.
    attrs = source.document['meshes'][0]['primitives'][part]['attributes']
    weights = studio.decode(source, attrs['_DQS']).ravel()
    if not np.any(weights > 0):
        return
    group = ob.vertex_groups.new(name='Preserve volume')
    for i in np.flatnonzero(weights > 0):
        group.add([int(i)], float(weights[i]), 'REPLACE')
    mod = ob.modifiers.new(group.name, 'ARMATURE')
    mod.object = rig
    mod.use_deform_preserve_volume = True
    mod.use_multi_modifier = True
    mod.vertex_group = group.name


def interface_normals(ob, source, part):
    """Keep glTF's shared shading on the split neck and hand interfaces.

    The original hands have one sharply folded sliver near each cuff. Its
    authored normals are shared with the new arm. Leave the rest auto-smooth
    so that editing and shape keys can continue to update the normals.
    """
    prim = source.document['meshes'][0]['primitives'][part]
    normals = studio.decode(source, prim['attributes']['NORMAL'])
    tris = studio.decode(source, prim['indices']).reshape(-1, 3)
    edges = studio.helpers['section_boundary'](tris)
    keep = np.zeros(len(normals), dtype=bool)
    keep[edges] = True
    if part == 2:
        keep |= np.array([abs(v.co.x) < .654 for v in ob.data.vertices])
    normals[~keep] = 0
    ob.data.normals_split_custom_set_from_vertices((normals[:, [0, 2, 1]]*[1, -1, 1]).tolist())


def wrist_motion(rig):
    """Distribute hand twist along the forearm; blend hand bend at the wrist."""
    for side in ('left', 'right'):
        hand = side + 'Hand'
        for segment, count in [('ForearmTwist', 6), ('WristBend', 2)]:
            for i in range(1, count+1):
                dst = rig.pose.bones[f'{side}{segment}{i}']
                # The local Y axes follow the fingers. Extract the twist
                # independently of the swing, as in wristfix-r3.js. Copying
                # Euler Y can lose most of the twist in a bent wrist.
                dst.rotation_mode = 'XYZ'
                driver = dst.driver_add('rotation_euler', 1).driver
                var = driver.variables.new()
                var.type, var.name = 'TRANSFORMS', 'twist'
                t = var.targets[0]
                t.id, t.bone_target = rig, hand
                t.transform_space = 'LOCAL_SPACE'
                t.rotation_mode, t.transform_type = 'SWING_TWIST_Y', 'ROT_Y'
                driver.expression = f'twist * {i} / {count}' if segment == 'ForearmTwist' else 'twist'
                if segment == 'WristBend':
                    bend = dst.constraints.new('COPY_ROTATION')
                    bend.target, bend.subtarget = rig, hand
                    bend.target_space = bend.owner_space = 'LOCAL'
                    bend.influence = i / (count+1)


def attach_head(name, xyz, faces, rgba, rig, folder, hide, controls):
    mesh = bpy.data.meshes.new(name)
    origin = np.array(rig.data.bones['head'].head_local)
    mesh.from_pydata((xyz[:, [0, 2, 1]] * [1, -1, 1] + origin).tolist(), [], faces.tolist())
    mesh.validate()
    mesh.update()
    mesh.polygons.foreach_set('use_smooth', np.ones(len(mesh.polygons), dtype=bool))
    obj = bpy.data.objects.new(name, mesh)
    folder.objects.link(obj)
    obj.vertex_groups.new(name='head').add(list(range(len(mesh.vertices))), 1., 'REPLACE')
    skin(obj, rig)
    studio.color(obj, 'Palette ' + ' '.join(f'{c:.4f}' for c in rgba[:3]), rgba)
    visibility(obj, hide, controls)
    return obj


def add_head(rig, ob, capture, folder):
    # Reproduce the application's smoothed face, retaining a reversible
    # unmodified Basis and all of the original hand/arm/neck attachment IDs.
    origin = np.array(rig.data.bones['head'].head_local)
    ob.shape_key_add(name='Basis', from_mix=False)
    key = ob.shape_key_add(name='Comic face', from_mix=False)
    for i, x, y, z in capture['facePatch']:
        key.data[i].co = origin + (x, -z, y)
    key.value = 1.
    group = collection('05 • 漫画表情')
    for panel in capture['panels']:
        kind, name = panel['name'].split('-', 1)
        values = [i for i, p in enumerate(capture['presets'], 1) if p[kind] == name]
        if not values:
            continue
        hide = ' and '.join(f'expr!={i}' for i in values)
        # Merge the two sides within each colour while preserving each
        # expression's editable lashes, eyebrows, outlines and fills.
        palette = {}
        for part in panel['parts']:
            xyz, ids = palette.setdefault(tuple(part['rgb']), ([], []))
            ids.extend(i + len(xyz) for i in part['indices'])
            xyz.extend(part['xyz'])
        for j, (rgb, (xyz, ids)) in enumerate(palette.items()):
            attach_head(f"{panel['name']} • {j+1}", np.array(xyz), np.array(ids).reshape(-1, 3),
                        (*rgb, 1.), rig, group, hide, {'expr': FACE})
    hair = studio.Model((folder.parent.parent / 'hair-v4.glb').read_bytes())
    hairstyles = {style['id']: i for i, style in enumerate(capture['hairstyles'])}
    palette = dict(hair=(.037, .029, .061, 1), fade=(.065, .053, .088, 1),
                   cap=(.64, .035, .044, 1), beanie=(.69, .045, .061, 1))
    group = collection('04 • 发型')
    for mesh in hair.document['meshes']:
        style = mesh['name'].removeprefix('hair_')
        i = hairstyles[style]
        for src in mesh['primitives']:
            name = hair.document['materials'][src['material']]['name']
            xyz = studio.decode(hair, src['attributes']['POSITION'])
            faces = studio.decode(hair, src['indices']).reshape(-1, 3)
            attach_head(f"{i:02} • {style} • {name}", xyz, faces, palette[name], rig, group,
                        f'style!={i}', {'style': HAIR})


def skin_masks(body, leg_heights):
    for ob in body[:2]:
        x, nz, y = np.array([tuple(v.co) for v in ob.data.vertices]).T
        z, ax = -nz, abs(x)
        dz = z + .005
        cv = dz / np.maximum(.00001, np.hypot(x, dz))
        front, rear = np.maximum(0, cv)**1.85, np.maximum(0, -cv)**1.85
        rim = 1.456 - .064*front - .020*rear
        neck = (y < rim - .030) | ((np.hypot(x/.118, dz/.115) > 1.05) & (y < 1.445))
        cover(ob, '短袖遮挡', (ax < .369) & (y >= .94) & (y <= 1.452) & neck, TOP, 0)
        strap = .138 + .065 * np.clip((1.381-y)/.14, 0, 1)
        edge = 1.456 - .088*front - .048*rear
        cover(ob, '背心遮挡', (ax < strap) & (y > .94) & (y < edge - .032), TOP, 1)
        for i, low in enumerate(leg_heights):
            cover(ob, ('长裤遮挡', '短裤遮挡')[i], (ax < .22) & (y > low) & (y < 1.05), PANTS, i)
        cover(ob, '低帮鞋遮挡', (y < .072) | ((y < .087) & (z > .025)), SHOE, 0)


def tee_binding(ob, source):
    # The webpage shades this band from the cut's original edge distances.
    primitive = source.document['meshes'][0]['primitives'][0]
    att = source.accessors[primitive['attributes']['_FINISH']]
    assert att['type'] == 'VEC2' and att['componentType'] == 5126
    view = source.views[att['bufferView']]
    field = np.frombuffer(source.old_data(view), dtype='<f4', count=att['count']*2,
                          offset=att.get('byteOffset', 0)).reshape(-1, 2)
    f = studio.decode(source, primitive['indices']).reshape(-1, 3)
    band = (field[f].mean(axis=1) < [.018, .030]).any(axis=1)
    mat = bpy.data.materials.new('双针包边')
    mat.diffuse_color = (.734, .68, .605, 1)
    ob.data.materials.append(mat)
    ob.data.polygons.foreach_set('material_index', band.astype('i'))


def add_looks(folder, names, inverse, bind, rig, body):
    white = (.922, .888, .815, 1)
    patterns = [
        ('白色短袖', 'box-tee', (white,), TOP, 0),
        ('深靛长裤', 'barrel-pants', ((.025, .045, .097, 1), (.019, .033, .067, 1)), PANTS, 0),
        ('低帮鞋', 'low-sneakers', ((.060, .098, .153, 1), (.855, .815, .718, 1),
                                  (.515, .285, .112, 1)), SHOE, 0),
        ('白色背心', 'tank', (white, (.74, .70, .61, 1)), TOP, 1),
        ('运动短裤', 'shorts', ((.034, .046, .076, 1), (.020, .029, .047, 1)), PANTS, 1)]
    looks = [collection('02 • 短袖长裤与鞋'), collection('03 • 背心短裤')]
    legs = []
    for label, item, colors, slot, variant in patterns:
        source = studio.Model((folder / (item+'.glb')).read_bytes())
        meta = source.document['extras']['wardrobe']
        if slot == PANTS:
            legs.append(meta['legY'])
        obs = studio.dress(folder, names, inverse, bind, [(label, item, colors)])
        if item == 'box-tee':
            tee_binding(obs[0], source)
        for ob in obs:
            ob['garment'] = item
            assign(ob, looks[variant])
            show, inputs = layer_visible(slot, variant)
            visibility(ob, f'not ({show})', inputs)
            skin(ob, rig)
    skin_masks(body, legs)


def configure(scene, body):
    scene.render.engine = 'BLENDER_WORKBENCH'
    scene.render.resolution_x, scene.render.resolution_y = 1152, 1080
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = 'Standard'
    scene.world = scene.world or bpy.data.worlds.new('Studio')
    scene.world.color = (.69, .659, .615)
    scene.render.film_transparent = False
    data = bpy.data.cameras.new('正面检查')
    camera = bpy.data.objects.new(data.name, data)
    scene.collection.objects.link(camera)
    camera.location = (0, -5, .865)
    camera.rotation_euler.x = np.pi*.5
    data.type = 'ORTHO'
    data.ortho_scale = 2.12
    scene.camera = camera
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = body[1]
    view_shadings = [scene.display.shading]
    for area in bpy.context.screen.areas:
        if area.type == 'VIEW_3D':
            space = area.spaces.active
            space.overlay.show_overlays = False
            space.shading.type = 'SOLID'
            view_shadings.append(space.shading)
            view = space.region_3d
            view.view_perspective = 'ORTHO'
            view.view_rotation = Quaternion((.70710678, .70710678, 0, 0))
            view.view_distance = 2.3
            view.view_location = (0, 0, .86)
        elif area.type == 'PROPERTIES':
            area.spaces.active.context = 'SCENE'
    for shading in view_shadings:
        shading.color_type = 'MATERIAL'
        shading.light = 'STUDIO'
        shading.studio_light = 'paint.sl'
        shading.background_type = 'WORLD'
        shading.show_object_outline = False
        shading.show_specular_highlight = False
        shading.show_cavity = False


def main():
    base, folder, facefile, output = map(Path, sys.argv[sys.argv.index('--') + 1:])
    if not bpy.app.background or output.exists():
        raise ValueError('Run in Blender background mode with an unused output path')
    capture = json.loads(facefile.read_text(encoding='utf8'))
    model = folder.parent / f'body-{BODY}.glb'
    raw = model.read_bytes()
    assert hashlib.sha256(raw).hexdigest() == capture['bodySHA256']
    source = studio.Model(raw)
    assert source.document['extras']['nextBody']['version'] == VERSION
    scene = bpy.context.scene
    body = sorted((o for o in scene.objects if o.type == 'MESH'), key=lambda o: o.name)
    unpacked = studio.Model(base.read_bytes())
    names, inverse, bind = studio.read_rig(unpacked)
    assert len(body) == 3 and all([g.name for g in o.vertex_groups] == names for o in body)
    check_weights(body[1], source)
    text = bpy.data.texts.new(GUIDE)
    text.write(f'Pose Studio · {LABEL}\n\n场景属性 → 自定义属性中调整以下数字。悬停也可看选项。\n'
               '姿势模式使用 00 • Next rig。视口右上角叠加按钮可显示骨架。\n'
               '套装 0 显示完整的浅灰底模并关闭所有衣物遮挡。发型 11 和表情 0 可以单独隐藏头发和眉眼。\n'
               '网页中的软组织接触、服饰动态修正与漫画光照需在 Pose Studio 内查看。\n\n')
    if VERSION == 3:
        text.write('本工程沿用 Next 02 的五件样衣。髋部动态体积修正在网页端运行。\n\n')
    options(SUIT, ['完整灰模', '白短袖、靛蓝长裤、低帮鞋', '白背心、短裤、赤足'])
    options(HAIR, [style['name'] for style in capture['hairstyles']], default=11)
    options(FACE, ['无眉眼'] + [preset['name'] for preset in capture['presets']])
    for side in (LEFT, RIGHT):
        options(side, ['张开', '自然微屈', '撑地', '握拳'])
    options(TOP, ['跟随套装', '白色短袖', '白色背心'])
    options(PANTS, ['跟随套装', '长裤', '短裤'])
    options(SHOE, ['跟随套装', '低帮鞋', '赤足'])
    for path in [model, folder.parent.parent / 'hair-v4.glb', *sorted(folder.glob('*.glb'))]:
        text.write(f'{path.name}  SHA-256  {hashlib.sha256(path.read_bytes()).hexdigest()}\n')
    rig = studio.create_rig(names, inverse, bind, source.document['extras']['jointFix']['helpers'])
    wrist_motion(rig)
    studio.add_knee_keys(body[1], rig, source, bind)
    elbow_keys(body[1], rig, source, bind)
    hand_keys(body[2], source, bind)
    add_head(rig, body[0], capture, folder)
    add_looks(folder, names, inverse, bind, rig, body)
    group = collection('01 • 人体底模')
    for part, ob in enumerate(body):
        studio.color(ob, '人物', (.54, .57, .6, 1))
        # The unchanged hand primitive retains meshopt compression.
        data = unpacked if part == 2 else source
        interface_normals(ob, data, part)
        skin(ob, rig)
        add_volume(ob, rig, data, part)
        assign(ob, group)
    for i, (plain, warm) in enumerate(zip((.54, .57, .6), (.94, .658, .487))):
        drive(bpy.data.materials['人物'], 'diffuse_color', f'{plain} if look==0 else {warm}', {'look': SUIT}, i)
    configure(scene, body)
    bpy.context.view_layer.update()
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(output.resolve()), compress=True)
    print(LABEL.upper(), output, len(bpy.data.meshes), 'meshes', len(rig.data.bones), 'bones')


if __name__ == '__main__':
    main()
