"""Blender 4.5 offline conversion. Run only with --factory-startup --disable-autoexec."""
from pathlib import Path
from hashlib import sha256
from zipfile import ZipFile
import json
import sys

import bpy
from mathutils import Vector, Matrix

source, dest = (Path(v).resolve() for v in sys.argv[sys.argv.index('--')+1:])
dest.mkdir(parents=True, exist_ok=False)
report = []
sha = lambda b: sha256(b).hexdigest()
groups = [
    ('sandwich', '实物/塞百问', 'Sandwich_3D2D', .025, ['deluxe', 'classic']),
    ('muffin', '实物/汉堡王麦芬/厚涂手绘版', 'Breakfast_Muffins_3D2D', .03,
     ['cheese-egg', 'beef-cheese', 'beef-egg', 'all', 'parts']),
    ('hoodie', '人物/短发卫衣男/PoseHub-V5手绘参考版', 'PoseHub_V5_Sketch_Style', 1, ['v5-sketch']),
]
muffin_parts = ['bottom','top','bun-bottom','bun-top','cheese','egg','beef']


def paint(mesh, cache):
    material_indices = [p.material_index for p in mesh.polygons]
    # Reproject the original Generated XY / XZ image pair onto explicit glTF UVs.
    original = list(mesh.materials)
    mesh.materials.clear()
    if not original:
        raise ValueError(mesh.name)
    uv = mesh.uv_layers.new(name='Paint') if family == 'muffin' else None
    if uv:
        while mesh.uv_layers[0] != uv:
            mesh.uv_layers.remove(mesh.uv_layers[0])
        coords = [v.co[:] for v in mesh.vertices]
        spans = [(min(c), max(c)-min(c)) for c in zip(*coords)]
        norm = [[max(.001, min(.999, (a-lo)/max(span, .00001))) for a,(lo,span) in zip(c,spans)] for c in coords]
    mapping = []
    for m in original:
        images = [n.image for n in m.node_tree.nodes if n.type == 'TEX_IMAGE'] if uv else []
        k = len(mesh.materials)
        level = 0
        if len(images) == 2:
            ramp = next(n.color_ramp for n in m.node_tree.nodes if n.type == 'VALTORGB')
            level = sum(e.position for e in ramp.elements)/2
        mapping.append((k,level))
        for im in images or [None]:
            key = (m.name, im.name if im else '')
            if key not in cache:
                mat = bpy.data.materials.new('Studio '+(im.name if im else m.name))
                mat.use_nodes = True
                n = mat.node_tree.nodes
                bsdf = n.get('Principled BSDF')
                bsdf.inputs['Roughness'].default_value = .88
                bsdf.inputs['Base Color'].default_value = m.diffuse_color
                if im:
                    assert im.packed_file
                    tex = n.new('ShaderNodeTexImage')
                    tex.image = im
                    mat.node_tree.links.new(tex.outputs[0], bsdf.inputs['Base Color'])
                cache[key] = mat
            mesh.materials.append(cache[key])
    for p, idx in zip(mesh.polygons, material_indices):
        k,level = mapping[idx]
        side = level and sum(norm[i][2] for i in p.vertices)/len(p.vertices) < level
        p.material_index = k + int(bool(side))
        if uv:
            for v,li in zip(p.vertices,p.loop_indices):
                uv.data[li].uv = (norm[v][0], norm[v][2 if side else 1])


def write_glb(scene, key, objects, info, animated=False):
    bpy.context.window.scene = scene
    scene.frame_set(1)
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:
        o.select_set(True)
    filepath = dest / (key+'.glb')
    bpy.ops.export_scene.gltf(filepath=str(filepath), export_format='GLB',
        use_selection=True, use_active_scene=True, export_animations=animated,
        export_animation_mode='SCENE', export_anim_scene_split_object=False, export_frame_range=True, export_force_sampling=True,
        export_yup=True, export_extras=False, export_cameras=False, export_lights=False,
        export_skins=False, export_morph=False, export_materials='EXPORT')
    assert 0 < filepath.stat().st_size <= 32*1024*1024
    report.append(dict(id=key, sha256=sha(filepath.read_bytes()), animated=animated, **info))


def bounds(objects):
    points = [o.matrix_world @ Vector(p) for o in objects for p in o.bound_box]
    return [(min(c),max(c)) for c in zip(*points)]


def anchor(objects):
    x,y,z = bounds(objects)
    return Vector((sum(x)/2,sum(y)/2,z[0]))


def vec(v):
    return [round(x,7) for x in (v.x,v.z,-v.y)]


for family, folder, filename, scale, variants in groups:
    directory = source / folder
    blend = directory / (filename+'.blend')
    archive, = directory.glob('*.zip')
    archive_hash = sha(archive.read_bytes())
    with ZipFile(archive) as z:
        member, = [p for p in z.namelist() if Path(p).name == blend.name]
        fingerprint = sha(z.read(member))
        assert fingerprint == sha(blend.read_bytes())
    bpy.ops.wm.open_mainfile(filepath=str(blend), load_ui=False, use_scripts=False)
    sources = sorted(bpy.data.scenes, key=lambda s:s.name)
    cache = {}
    for index, variant in enumerate(variants):
        s = sources[index]
        bpy.context.window.scene = s
        s.frame_set(1)
        dg = bpy.context.evaluated_depsgraph_get()
        roots = [o for o in s.objects if o.type in {'MESH','CURVE'} and not o.hide_render and
                 (family=='hoodie' or not o.parent)]
        animated = family!='hoodie' and variant!='parts'
        tracks = {}
        if animated:
            for f in range(1,121):
                s.frame_set(f)
                for o in roots:
                    tracks.setdefault(o.name,[]).append(o.matrix_world.copy())
            s.frame_set(1)
        export = bpy.data.scenes.new('Studio '+variant)
        export.render.fps = s.render.fps
        export.frame_end = 120
        members = {}
        for o in roots:
            meshes = []
            for child in ([o] if family=='hoodie' else [o,*o.children_recursive]):
                if child.hide_render or child.type not in {'MESH','CURVE'}:
                    continue
                mesh = bpy.data.meshes.new_from_object(child.evaluated_get(dg), depsgraph=dg)
                if not mesh.polygons:
                    continue

                paint(mesh,cache)
                mesh.transform(child.matrix_world)
                mesh.transform(Matrix.Scale(scale,4))
                model = bpy.data.objects.new('Part '+child.name, mesh)
                export.collection.objects.link(model)
                if meshes:
                    model.parent = meshes[0]
                meshes.append(model)
            if meshes:
                members[o.name] = meshes
        bpy.context.window.scene = export
        bpy.context.view_layer.update()
        objects = [m for group in members.values() for m in group]
        origin = anchor(objects)
        key = family+'-'+variant
        info = dict(family=family, blend=fingerprint, archive=archive_hash, scene=s.name,
                    scale=scale, components=len(members), fps=s.render.fps)
        for j,(name,group) in enumerate(members.items()):
            pivot = anchor(group)
            for model in group:
                model.data.transform(Matrix.Translation(-pivot))
            root = group[0]
            root.location = pivot-origin
            if animated:
                poses = tracks[name]
                for f,pose in enumerate(poses,1):
                    assert all(abs(pose[i][j]-poses[0][i][j]) < .0001 for i in range(3) for j in range(3))
                    root.location = pivot-origin+(pose.translation-poses[0].translation)*scale
                    root.keyframe_insert('location',frame=f)
                assert (poses[0].translation-poses[-1].translation).length < .0001
            if variant in ('parts','deluxe'):
                suffix = muffin_parts[j] if family=='muffin' else name.lower().replace('_','-')
                saved = root.animation_data.action if root.animation_data else None
                if saved:
                    root.animation_data.action = None
                root.location = (0,0,0)
                write_glb(export, family+'-part-'+suffix, group,
                          {**info, 'components':1, 'piece':name, 'assembledAt':vec(pivot-origin) if animated else None})
                if saved:
                    root.animation_data.action = saved
                root.location = pivot-origin
        if variant!='parts':
            write_glb(export,key,objects,info,animated)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=.016, depth=.165, rotation=(1.5707963267948966,0,0))
obj=bpy.context.object
obj.name='Studio grip 32x165 mm'
write_glb(bpy.context.scene,'grip-32',[obj],dict(family='grip',components=1))
(dest/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
