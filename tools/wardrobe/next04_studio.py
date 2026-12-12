"""Rig the segmented Next 04 body in Blender without any garment meshes.

Run on Next04-source.blend with arguments after -- :
DECODED_BASE.glb body-next4.glb FACE_FROM_NEXT03.json OUTPUT.blend
Reopen the rigged file and use -- --check body-next4.glb to verify it.
"""
from pathlib import Path
from math import radians
import hashlib
import json
import os
import sys
import bpy
import numpy as np
from mathutils import Quaternion

sys.path.insert(0, str(Path(__file__).resolve().parent))
# Reuse the editor controls. The existing script reads POSE_BODY on import.
os.environ['POSE_BODY'] = 'next3'
import next02_studio as controls
import next_studio as studio

GUIDE = 'Next 04 使用说明'
GROUP = '01 • 人体底模'


def read_model(path):
    raw = path.read_bytes()
    model = studio.Model(raw)
    assert model.document['extras']['nextBody']['version'] == 4
    return model, hashlib.sha256(raw).hexdigest()


def build(base, path, face, output):
    if output.exists() or output.suffix.lower() != '.blend':
        raise ValueError('Choose an unused .blend output path')
    source, digest = read_model(path)
    names, inverse, bind = studio.read_rig(source)
    extras = source.document['extras']
    hands = studio.Model(base.read_bytes())
    capture = json.loads(face.read_text(encoding='utf8'))
    # The head is byte-identical to the parent model; reuse its face panels.
    assert capture['bodySHA256'] == extras['nextBody']['from']
    scene = bpy.context.scene
    parts = sorted((o for o in scene.objects if o.type == 'MESH'), key=lambda o: o.name)
    assert len(parts) == 3 and all([g.name for g in ob.vertex_groups] == names for ob in parts)
    controls.check_weights(parts[1], source)
    controls.GUIDE = GUIDE
    text = bpy.data.texts.new(GUIDE)
    text.write('Pose Studio · Next 04\n\n姿势模式下选择 00 • Next rig，打开视口叠加可显示骨架。\n'
               '躯干和双腿独立封口，关节内部允许重叠。场景自定义属性可调发型、表情和手型。\n'
               '本工程提供基础蒙皮、屈膝和屈肘等控制。旋转滑移、表面接触与漫画描边需在网页预览。\n\n'
               f'{path.name}  SHA-256  {digest}\n\n')
    controls.options(controls.HAIR, [a['name'] for a in capture['hairstyles']], 11)
    controls.options(controls.FACE, ['无眉眼']+[a['name'] for a in capture['presets']])
    for slot in (controls.LEFT, controls.RIGHT):
        controls.options(slot, ['张开', '自然微屈', '撑地', '握拳'])
    rig = studio.create_rig(names, inverse, bind, extras['jointFix']['helpers'])
    controls.wrist_motion(rig)
    studio.add_knee_keys(parts[1], rig, source, bind)
    controls.elbow_keys(parts[1], rig, source, bind)
    controls.hand_keys(parts[2], source, bind)
    controls.add_head(rig, parts[0], capture, Path(__file__).resolve().parents[2]/'site/model/wardrobe/next4')
    group = controls.collection(GROUP)
    for part, ob in enumerate(parts):
        data = hands if part == 2 else source
        studio.color(ob, '人物', (.54, .64, .67, 1))
        controls.interface_normals(ob, data, part)
        controls.skin(ob, rig)
        controls.add_volume(ob, rig, data, part)
        controls.assign(ob, group)
    controls.configure(scene, parts)
    bpy.context.view_layer.update()
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(output.resolve()), compress=True)


def verify(path):
    source, digest = read_model(path)
    assert digest in bpy.data.texts[GUIDE].as_string()
    rig = bpy.data.objects['00 • Next rig']
    bones = rig.pose.bones
    scene = bpy.context.scene
    assert len(bones) == 56 and not any('garment' in o for o in scene.objects)
    head, core, hand = sorted(bpy.data.collections[GROUP].objects, key=lambda o: o.name)
    names, _, bind = studio.read_rig(source)
    assert [g.name for g in core.vertex_groups][:len(names)] == names
    prim = source.document['meshes'][0]['primitives'][1]
    p = studio.decode(source, prim['attributes']['POSITION'])@bind[:3,:3].T+bind[:3, 3]
    xyz = np.array([tuple(v.co) for v in core.data.vertices])
    diff = np.max(np.linalg.norm(xyz-p[:,[0, 2, 1]]*[1, -1, 1], axis=1))*1000
    assert diff < .001
    quads = sum(len(f.vertices) == 4 for f in core.data.polygons)
    assert quads > 50000
    keys = core.data.shape_keys.key_blocks
    assert len(keys) == 23 and len(hand.data.shape_keys.key_blocks) == 7
    assert len(head.data.shape_keys.key_blocks) == 2
    assert not any(o.modifiers.get('MASK') for o in (head, core, hand))

    def vertices():
        scene.update_tag()
        bpy.context.view_layer.update()
        mesh = core.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
        pos = np.empty(len(xyz)*3, dtype='f')
        mesh.vertices.foreach_get('co', pos)
        assert np.isfinite(pos).all()
        return pos.reshape(-1, 3)

    rest = vertices()
    ranges = source.document['extras']['nextBody']['segments']
    part = lambda side: slice(*ranges[side])
    for side in ('left', 'right'):
        other = 'right' if side == 'left' else 'left'
        for name, axis, angle in [('Thigh', (1, 0, 0), -90), ('Shin', (1, 0, 0), 120)]:
            bone = bones[side+name]
            q = bone.bone.matrix_local.to_quaternion()
            bone.rotation_quaternion = q.inverted()@Quaternion(axis, radians(angle))@q
            posed = vertices()
            assert np.max(abs(posed[part(side)]-rest[part(side)])) > .15
            assert np.max(abs(posed[part(other)]-rest[part(other)])) < 1e-6
            assert np.max(abs(posed[part('pelvis')]-rest[part('pelvis')])) < 1e-6
        assert keys[side+' knee 120°'].value > .999
        for name in ('Thigh', 'Shin'):
            bones[side+name].rotation_quaternion.identity()
        assert np.max(abs(vertices()-rest)) < 1e-6
    assert set(o.name for o in scene.objects if o.type == 'MESH' and not o.hide_viewport)=={ob.name for ob in (head, core, hand)}
    faces = set()
    for i in range(12):
        scene[controls.HAIR] = i
        scene[controls.FACE] = i+1
        scene.update_tag()
        bpy.context.view_layer.update()
        hair = any(not ob.hide_viewport for ob in bpy.data.collections['04 • 发型'].objects)
        assert hair == (i != 11)
        face = tuple(ob.name for ob in bpy.data.collections['05 • 漫画表情'].objects if not ob.hide_viewport)
        assert any(name.startswith('eye-') for name in face)
        faces.add(face)
    assert len(faces) == 12
    print('PASS 11 hairstyles plus bare head, 12 comic expressions')
    print('PASS Next04', digest, 'vertices', len(xyz), 'quads', quads, 'max error mm', diff)
    print('PASS 56 bones, independent leg rotations, knee driver, reset, no clothing')


if __name__=='__main__':
    if not bpy.app.background:
        raise ValueError('Background Blender only')
    args = sys.argv[sys.argv.index('--')+1:]
    if args[0] == '--check':
        verify(Path(args[1]))
    else:
        build(*map(Path, args))
