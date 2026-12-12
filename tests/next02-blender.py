"""Reopen the packaged Blender scene in a fresh process and exercise native controls.

blender --factory-startup -b Pose-Studio-Next-02.blend -t 3 --python-exit-code 1 -P tests/next02-blender.py
Set POSE_BODY=next3 to verify Pose-Studio-Next-03.blend against body-next3.glb.
Nothing in the opened file is saved.
"""
import hashlib
import json
import os
import sys
from pathlib import Path
from math import radians, degrees

import bpy
from mathutils import Quaternion
import numpy as np

BODY = os.getenv('POSE_BODY') or 'next2'
VERSION = {'next2': 2, 'next3': 3}[BODY]
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tools/wardrobe'))
import next_studio as studio

scene = bpy.context.scene
rig = bpy.data.objects['00 • Next rig']
head, body, hands = sorted(bpy.data.collections['01 • 人体底模'].objects, key=lambda ob: ob.name)
bones = rig.pose.bones
body_keys = body.data.shape_keys.key_blocks
knee_keys = [t for t in body_keys if ' knee ' in t.name]
elbow_keys = [t for t in body_keys if ' elbow ' in t.name]
hand_keys = hands.data.shape_keys.key_blocks


def update():
    scene.update_tag()
    bpy.context.view_layer.update()


def coords(ob):
    mesh = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
    xyz = np.empty(len(mesh.vertices)*3, dtype='f')
    mesh.vertices.foreach_get('co', xyz)
    assert np.isfinite(xyz).all()
    return xyz.reshape(-1, 3).astype(float)


def boundary(ob):
    faces = [list(p.vertices) for p in ob.data.polygons]
    e = np.asarray([(a, f[(i+1) % len(f)]) for f in faces for i, a in enumerate(f)])
    edge, count = np.unique(np.sort(e, axis=1), axis=0, return_counts=True)
    assert count.max() <= 2
    return np.unique(edge[count == 1])


def check_core(raw):
    # Check the actual saved neutral body. Both generations have identical
    # vertex counts, so a manifest and counts alone cannot identify stale hips.
    source = studio.Model(raw)
    names, _, bind = studio.read_rig(source)
    core = source.document['meshes'][0]['primitives'][1]
    attr = core['attributes']
    xyz = studio.decode(source, attr['POSITION']) @ bind[:3, :3].T + bind[:3, 3]
    source_xyz = xyz[:, [0, 2, 1]] * [1, -1, 1]
    vertices = body.data.vertices
    actual = np.empty(len(vertices)*3, dtype='f')
    vertices.foreach_get('co', actual)
    peak = np.linalg.norm(actual.reshape(-1, 3)-source_xyz, axis=1).max()*1000
    assert peak < .001, peak
    body.data.calc_loop_triangles()
    indices = np.empty(3*len(body.data.loop_triangles), dtype='i')
    body.data.loop_triangles.foreach_get('vertices', indices)
    assert np.array_equal(indices, studio.decode(source, core['indices']).ravel())
    assert [g.name for g in body.vertex_groups][:len(names)] == names
    ids = studio.decode(source, attr['JOINTS_0'])
    expected = np.zeros((len(vertices), len(names)), dtype='f')
    np.add.at(expected, (np.arange(len(vertices))[:, None], ids), studio.decode(source, attr['WEIGHTS_0']))
    weights = np.zeros_like(expected)
    for v in vertices:
        for g in v.groups:
            if g.group < len(names):
                weights[v.index, g.group] = g.weight
    assert np.allclose(expected, weights, rtol=0, atol=1e-6)
    print('PASS', BODY, len(vertices), 'core points', len(indices)//3, 'triangles, skin weights, max error mm', peak)


def check_assets():
    manifest = bpy.data.texts[f'Next {VERSION:02d} 使用说明'].as_string()
    model = ROOT / 'site/model'
    files = [model / 'hair-v4.glb', model / f'wardrobe/body-{BODY}.glb', *sorted((model / 'wardrobe/next2').glob('*.glb'))]
    assert len(files) == 7
    for path in files:
        assert f'{path.name}  SHA-256  {hashlib.sha256(path.read_bytes()).hexdigest()}' in manifest, path
    assert len(bones) == 56 and len(rig.data.collections['Pose • 22'].bones) == 22
    assert len(knee_keys) == 10 and len(elbow_keys) == 12 and len(hand_keys) == 7
    assert len([c for b in bones for c in b.constraints if c.target == rig]) == 22
    assert len([d for d in rig.animation_data.drivers if d.data_path.endswith('rotation_euler')]) == 16
    raw = files[1].read_bytes()
    gltf = json.loads(raw[20:20+int.from_bytes(raw[12:16], 'little')])
    assert gltf['extras']['nextBody']['version'] == VERSION
    check_core(raw)
    counts = [gltf['accessors'][p['attributes']['POSITION']]['count'] for p in gltf['meshes'][0]['primitives']]
    assert [len(o.data.vertices) for o in (head, body, hands)] == counts
    assert counts[2] == 13398
    assert len([p for p in body.data.polygons if len(p.vertices) == 4]) >= 35000
    for ob in scene.objects:
        if ob.type == 'MESH':
            assert ob.parent == rig and ob.modifiers['Pose Studio skin'].object == rig, ob.name
    volume = body.modifiers['Preserve volume']
    assert volume.use_multi_modifier and volume.use_deform_preserve_volume and volume.object == rig
    print('PASS: 7 asset hashes, 56 bones, 22 constraints, 16 twist drivers, 10 knee, 12 elbow and 6 hand keys')


def check_styles():
    def garments(expected, masks):
        update()
        assert {o['garment'] for o in scene.objects if 'garment' in o and not o.hide_viewport} == set(expected)
        assert {m.name for o in (head, body) for m in o.modifiers if m.type == 'MASK' and m.show_viewport} == set(masks)
        assert all(o.hide_viewport == o.hide_render for o in scene.objects if o.type == 'MESH')
        assert all(m.show_viewport == m.show_render for o in (head, body) for m in o.modifiers)

    garments([], [])
    assert len([o for o in scene.objects if o.type == 'MESH' and not o.hide_viewport]) == 3
    assert all(o.data.materials[0] == head.data.materials[0] for o in (body, hands))
    original = [coords(ob) for ob in (head, body, hands)]
    for ob, xyz in zip((head, body, hands), original):
        assert len(xyz) == len(ob.data.vertices)
        for m in ob.modifiers:
            if m.type == 'MASK':
                assert m.vertex_group in ob.vertex_groups and m.invert_vertex_group
    scene['01 服装套装'] = 1
    garments(['box-tee', 'barrel-pants', 'low-sneakers'], ['短袖遮挡', '长裤遮挡', '低帮鞋遮挡'])
    scene['01 服装套装'] = 2
    garments(['tank', 'shorts'], ['背心遮挡', '短裤遮挡'])
    scene['06 上衣'] = scene['08 鞋子'] = 1
    garments(['box-tee', 'shorts', 'low-sneakers'], ['短袖遮挡', '短裤遮挡', '低帮鞋遮挡'])
    scene['06 上衣'] = scene['08 鞋子'] = scene['01 服装套装'] = 0
    shots = set()
    for i in range(12):
        scene['02 发型'] = i
        scene['03 表情'] = i+1
        update()
        hair = {o.name.split(' • ')[1] for o in bpy.data.collections['04 • 发型'].objects if not o.hide_viewport}
        assert len(hair) == (i != 11)
        face = tuple(o.name for o in bpy.data.collections['05 • 漫画表情'].objects if not o.hide_viewport)
        assert any(name.startswith('eye-') for name in face)
        shots.add(face)
    assert len(shots) == 12
    scene['03 表情'] = 0
    garments([], [])
    for ob, xyz in zip((head, body, hands), original):
        assert np.allclose(coords(ob), xyz, atol=1.e-6), ob.name
    print('PASS: unmasked plain body, two outfits, mix & match, 11 hairstyles plus bare head, 12 comic expressions')


def turn(name, axis, angle):
    b = bones[name]
    q = b.bone.matrix_local.to_quaternion()
    b.rotation_quaternion = q.inverted() @ Quaternion(axis, radians(angle)) @ q


def local_rotation(name):
    p = bones[name]
    return rig.convert_space(pose_bone=p, matrix=p.matrix, from_space='POSE', to_space='LOCAL').to_quaternion()


def local_angle(name):
    return degrees(local_rotation(name).angle)


def motion():
    initial = [coords(o) for o in (head, body, hands)]
    head_edge, body_edge, cuff_edge = map(boundary, (head, body, hands))
    assert len(cuff_edge) == 66 and len(body_edge) == len(head_edge) + len(cuff_edge)
    # Both interfaces must be bijections, including the small step at the
    # back of each wrist. Surface proximity alone can hide an overlapping rim.
    def pair(a):
        distances = np.linalg.norm(a[:, None]-initial[1][body_edge], axis=2)
        return body_edge[distances.argmin(axis=1)]
    neck = pair(initial[0][head_edge])
    wrist = pair(initial[2][cuff_edge])
    assert len(np.unique(np.r_[neck, wrist])) == len(body_edge)

    def seam():
        d = np.linalg.norm(coords(body)[neck] - coords(head)[head_edge], axis=1)
        return d.max()*1000

    def wrists():
        return np.linalg.norm(coords(body)[wrist] - coords(hands)[cuff_edge], axis=1).max()*1000

    gaps = [seam()]
    cuffs = [wrists()]
    elbow_clearance = []
    for side, sign, key in [('left', 1, '04 左手'), ('right', -1, '05 右手')]:
        for n in [70, 90, 120, 150, 0]:
            bones[side+'Shin'].rotation_quaternion = Quaternion((1, 0, 0), radians(n))
            update()
            weights = [t.value for t in knee_keys if side in t.name]
            assert abs(local_angle(side+'Patella')-n/2) < .02
            assert abs(sum(weights) - int(n != 0)) < .0002
            if n == 120:
                assert abs(weights[2]-1) < .0002
        pivot = np.array(bones[side+'Forearm'].bone.head_local)
        rest = initial[1] - pivot
        inner = (abs(rest[:, 0]) < .115) & (rest[:, 1] < -.014)
        assert inner.sum() > 500
        for n in [45, *range(70, 156, 5), 0]:
            turn(side+'Forearm', (0, 0, 1), -sign*n)
            update()
            weights = [t.value for t in elbow_keys if side in t.name]
            assert abs(sum(weights)-int(n != 0)) < .005
            name = f'{side} elbow {n}°'
            if name in body_keys:
                assert body_keys[name].value > .94
            if n:
                # Relative to the moving bisector, both sides of the inner
                # fold must remain on their original side of the plane.
                x, y, _ = (coords(body)[inner] - pivot).T
                h = radians(sign*n*.5)
                distance = (x*np.cos(h)-y*np.sin(h))*np.sign(rest[inner, 0])
                elbow_clearance.append(distance.min()*1000)
            cuffs.append(wrists())
        for n in [1, 2, 3, 0]:
            scene[key] = n
            update()
            weights = [t.value for t in hand_keys if side in t.name]
            assert weights == [int(n == j) for j in [1, 2, 3]]
            cuffs.append(wrists())
            delta = np.linalg.norm(coords(hands) - initial[2], axis=1)
            assert delta[initial[2][:, 0]*sign < 0].max() < .00001
            if n:
                assert delta.max() > .002
        turn(side+'Toe', (1, 0, 0), -45)
        update()
        delta = np.linalg.norm(coords(body) - initial[1], axis=1)
        front = (sign*initial[1][:, 0] > 0) & (initial[1][:, 1] < -.15) & (initial[1][:, 2] < .08)
        assert delta[front].max() > .02 and delta[initial[1][:, 1] > 0].max() < .00001
        turn(side+'Toe', (1, 0, 0), 0)
        turn(side+'Hand', (1, 0, 0), 45)
        update()
        assert abs(local_angle(side+'ForearmTwist3')-22.5) < .05
        cuffs.append(wrists())
        turn(side+'Hand', (0, 1, 0), 60)
        update()
        assert abs(local_angle(side+'WristBend1')-20) < .05
        cuffs.append(wrists())
        # Mixed flexion and twist must not lose pronation. Test while
        # switching to the support shape, as for a weight-bearing hand.
        scene[key] = 2
        bones[side+'Hand'].rotation_quaternion = (Quaternion((1, 0, 0), radians(70))
                                                @ Quaternion((0, 1, 0), radians(sign*65)))
        update()
        for i in range(1, 7):
            swing, twist = local_rotation(side+'ForearmTwist'+str(i)).to_swing_twist('Y')
            assert abs(degrees(twist) - sign*65*i/6) < .05 and swing.angle < .001
        for i in (1, 2):
            swing, twist = local_rotation(side+'WristBend'+str(i)).to_swing_twist('Y')
            assert abs(degrees(twist)-sign*65) < .05 and abs(degrees(swing.angle)-70*i/3) < .05
        cuffs.append(wrists())
        scene[key] = 0
        turn(side+'Hand', (0, 1, 0), 0)
        for n in [-45, 35, 72, 0]:
            turn(side+'UpperArm', (0, 1, 0), sign*n)
            update()
            gaps.append(seam())
            cuffs.append(wrists())
    print('PEAK mm: neck attachment', max(gaps), 'wrist pairs', max(cuffs))
    print('MIN mm: inner elbow to bisector within ±115 mm', min(elbow_clearance))
    assert max(gaps) < .01, gaps
    assert max(cuffs) < .01, cuffs
    assert min(elbow_clearance) > 0, elbow_clearance
    for o, xyz in zip((head, body, hands), initial):
        assert np.linalg.norm(coords(o)-xyz, axis=1).max() < .00001
    for data in [*scene.objects, *bpy.data.shape_keys, *bpy.data.materials]:
        if data.animation_data:
            assert all(d.driver.is_valid for d in data.animation_data.drivers), data.name
    print('PASS: shoulder, elbow, forearm twist, wrist bend, hand, knee, forefoot and reset')


assert bpy.app.background
check_assets()
check_styles()
motion()
