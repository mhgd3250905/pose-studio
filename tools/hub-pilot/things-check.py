"""Independent GLB re-import. Test visible root meshes, excluding decorative child curves."""
from pathlib import Path
import itertools
import json
import sys
import bpy
from mathutils.bvhtree import BVHTree

folder, dest = [Path(v).resolve() for v in sys.argv[sys.argv.index('--')+1:]]
results = {}
for e in json.loads((folder/'entries.json').read_text(encoding='utf-8')):
    if 'animation' not in e:
        continue
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.fps = 30
    bpy.ops.import_scene.gltf(filepath=str(folder/'files'/(e['files']['glb']['sha256']+'.glb')))
    objects = [o for o in s.objects if o.type=='MESH' and not o.parent]
    assert len(objects)==e['components']
    checks = {}
    for frame in [1,15,30,45,60,75,90,105,120]:
        s.frame_set(frame)
        trees = {}
        for obj in objects:
            mesh = obj.data
            trees[obj.name] = BVHTree.FromPolygons(
                [obj.matrix_world @ v.co for v in mesh.vertices],
                [tuple(p.vertices) for p in mesh.polygons], all_triangles=True)
        checks[frame] = [[a,b,len(hit)] for a,b in itertools.combinations(trees,2)
                         if (hit:=trees[a].overlap(trees[b]))]
    results[e['id']] = checks
(dest/'contacts.json').write_text(json.dumps(results,ensure_ascii=False,indent=2),encoding='utf-8')
