"""Build a separate, editable Blender body and a three.js compatible glTF.
See docs/NEXT-BODY.md, docs/NEXT-02.md and docs/NEXT-03.md. Run in a disposable background Blender.
"""
import hashlib
from pathlib import Path
import runpy
import sys

import bpy
import bmesh
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from next_surface import chest, fitted_core, rig_core, section_boundary, ramp
from next_arms import sculpt
Model = runpy.run_path(str(HERE / 'pack-body.py'))['Model']


def decode(source, idx):
    a = source.accessors[idx]
    v = source.views[a['bufferView']]
    dt = np.dtype({5120:'i1', 5121:'u1', 5122:'<i2', 5123:'<u2', 5125:'<u4', 5126:'<f4'}[a['componentType']])
    k = {'SCALAR':1, 'VEC3':3, 'VEC4':4, 'MAT4':16}[a['type']]
    data = np.ndarray((a['count'],k), dt, source.old_data(v), a.get('byteOffset',0),
                      strides=(v.get('byteStride',dt.itemsize*k), dt.itemsize))
    if a.get('normalized'):
        return np.maximum(-1., data.astype(float)/np.iinfo(dt).max)
    return data.copy()


def attr(model, array, dims='VEC3', ct=5126, bounds=False):
    a = np.asarray(array,dtype={5126:'<f4',5125:'<u4',5121:'u1'}[ct])
    extra = {'min':a.min(axis=0).tolist(),'max':a.max(axis=0).tolist()} if bounds else {}
    assert np.isfinite(a).all()
    view = model.view(a.tobytes(), target=34963 if ct==5125 else 34962)
    return model.accessor(bufferView=view,componentType=ct,type=dims,count=len(a),**extra)


def remap_targets(model, decoded, source, ids, n):
    blank = model.accessor(type='VEC3', componentType=5126, count=n, min=[0]*3, max=[0]*3)
    targets = []
    for t in source['targets']:
        assert list(t) == ['POSITION']
        delta = decoded.old_sparse(t['POSITION'])
        retained = delta[ids]
        assert np.count_nonzero(delta) == np.count_nonzero(retained), 'Cut crosses shoulder morph'
        idx = np.flatnonzero(np.any(retained != 0,axis=1)).astype('<u4')
        if len(idx):
            val = retained[idx].astype('<f4')
            sparse = {'count':len(idx),'indices':{'bufferView':model.view(idx.tobytes()),'componentType':5125},
                      'values':{'bufferView':model.view(val.tobytes())}}
            value = model.accessor(type='VEC3', componentType=5126, count=n, sparse=sparse,
                                   min=np.minimum(0,val.min(axis=0)).tolist(), max=np.maximum(0,val.max(axis=0)).tolist())
        else:
            value = blank
        targets.append({'POSITION':value})
    return targets


def knee_shapes(model, skin, points, joints, weights, names, scale):
    """Bake soft contact on the inside of each leg into the existing flex driver.

    In the bisector frame the two bones rotate by opposite half-angles. Project
    approaching tissue onto opposite sides of the contact plane and unskin
    those offsets. No animation names or run-time vertex searches are needed.
    """
    flex = [35, 70, 95, 120, 145, 165]
    cfg = dict(prim=1, offset=0, flex=flex, sides={}, targets=[])
    for side,sign in [('left',1), ('right',-1)]:
        cfg['sides'][side] = {'src':side+'Shin', 'a':[0,-1,0]}
        ids = np.flatnonzero((points[:,0]*sign>0) & (abs(points[:,1]-.506)<.285))
        x,h,z = (points[ids]*1000-[sign*81.9641,506,4.9111]).T
        def frac(bone):
            return (weights[ids]*(joints[ids]==names.index(side+bone))).sum(axis=1)
        pat = frac('Patella')
        diff = frac('Thigh') - frac('Shin')
        diff[h>184] = 1
        rear = 1-ramp(z, -31, 8)
        for fi, angle in enumerate(flex[1:],1):
            c,s = np.cos(np.deg2rad(angle*.5)), np.sin(np.deg2rad(angle*.5))
            a,b = c+pat*(1-c), s*diff
            # Antagonistic contact only. Keep the lateral surface and
            # the extensor arc free to move around the patella.
            bend = ramp(angle, 35, 124)
            approach = a*abs(h) + z*abs(b)
            closing = 15*bend * np.tanh(abs(h)/26) * np.exp(-(h/95)**2)
            gap = approach-closing
            width = 2.2 - 1.85*ramp(angle, 82, 120)
            # A finite crease radius keeps the two rows next to the fold
            # from collapsing onto the same plane at high flexion.
            bound = 2.8*bend*np.tanh(abs(h)/4)*(.045+.955*np.exp(-(h/18)**2))
            limit = .5*(gap+bound+np.hypot(gap-bound,width))
            influence = (1-ramp(abs(h), 184, 285))*rear
            dy = (limit*np.tanh(abs(h)/3)-approach)*np.sign(h)*influence
            # Both surfaces follow the same curved contact plane. They meet
            # behind the fold without forcing the femur and shin apart.
            dy += 4.5*bend*influence*np.exp(-(x/18)**2)
            # Maintain length through the inside fold as the gap closes.
            dz = 17*bend*influence*np.exp(-np.abs(h/27)**1.45)
            # Soft-tissue fullness distal and proximal to the folded joint.
            dz += 9*bend*ramp(z, -8, 48)*(1-np.exp(-(h/42)**2))*np.exp(-(h/116)**4)
            inv = 1/(a*a+b*b)
            delta = np.column_stack((np.zeros_like(h), (a*dy-b*dz)*inv,
                                     (b*dy+a*dz)*inv))/(1000*scale)
            take = np.linalg.norm(delta,axis=1)>1e-6
            idx = ids[take].astype('<u4')
            val = delta[take].astype('<f4')
            sparse = {'count':len(idx),'indices':{'bufferView':model.view(idx.tobytes()),'componentType':5125},
                      'values':{'bufferView':model.view(val.tobytes())}}
            slot = len(cfg['targets'])
            targets = skin['targets']
            assert 'sparse' not in model.document['accessors'][targets[slot]['POSITION']]
            targets[slot] = {'POSITION':model.accessor(type='VEC3', componentType=5126, count=len(points),
                    sparse=sparse,min=np.minimum(0,val.min(axis=0)).tolist(),max=np.maximum(0,val.max(axis=0)).tolist())}
            cfg['targets'].append(dict(side=side,fi=fi))
    model.document['extras']['jointFix']['corrK'] = cfg


def build_object(label, points, polygons, joints, weights, names, recalc=False):
    mesh = bpy.data.meshes.new(label)
    mesh.from_pydata((points[:,[0,2,1]]*[1,-1,1]).tolist(), [], polygons)
    if mesh.validate():
        raise RuntimeError('Invalid input mesh '+label)
    if recalc:
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        bm.to_mesh(mesh)
        bm.free()
    mesh.update()
    mesh.polygons.foreach_set('use_smooth', np.ones(len(mesh.polygons),dtype=bool))
    ob = bpy.data.objects.new(label, mesh)
    bpy.context.collection.objects.link(ob)
    groups = [ob.vertex_groups.new(name=name) for name in names]
    for i,(jj,ww) in enumerate(zip(joints,weights)):
        for b,w in zip(jj,ww):
            if w>0:
                groups[b].add([i],float(w),'REPLACE')
    mesh.calc_loop_triangles()
    tris = np.array([tuple(t.vertices) for t in mesh.loop_triangles],dtype=np.uint32)
    normals = np.array([tuple(v.normal) for v in mesh.vertices])[:,[0,2,1]]*[1,1,-1]
    return ob, tris, normals


def build_second(model,decoded,mesh,names,scale,origin,version):
    from next02_body import build
    from next02_limb import elbow_shapes
    old = mesh['primitives']
    def extract(src):
        a = src['attributes']
        read = lambda key: decode(decoded,a[key])
        return dict(points=read('POSITION').astype(float)*scale+origin,
                    tris=decode(decoded,src['indices']).reshape(-1,3),
                    joints=read('JOINTS_0'), weights=read('WEIGHTS_0'),
                    dq=read('_DQS')[:,0], normals=read('NORMAL'))
    hand = extract(old[2])
    head,core,neck,cuffs = build(extract(old[0]),hand,names,version)
    if version == 3:
        from next03_face import sculpt_face
        sculpt_face(head, names)
    cfg = model.document['extras']['jointFix']
    # The former shoulder, spine and elbow corrective fields were indexed on
    # the previous topology. The new body contains no legacy corrective slots.
    for key in ('corrE','corrS','corrS3','corrP','corrSF','shoulderS1','waistW1'):
        cfg.pop(key,None)
    meta = model.document['extras']['handShapes']
    start = meta['offset']
    targets = old[2]['targets'][start:start+len(meta['names'])]
    meta['offset'] = 10
    mesh['extras']['targetNames'] = [f'{s}Knee{a}' for s in ('left','right') for a in (70,95,120,145,165)] + meta['names'] + [f'{s}Elbow{i}' for s in ('left','right') for i in range(6)]
    nkeys = len(mesh['extras']['targetNames'])
    mesh['weights'] = [0.]*nkeys
    result,objs = [],[]
    for part,(label,data) in enumerate([('01 • Head and neck',head),
            ('02 • Continuous body',core),('03 • Hands',hand)]):
        p,j,w = data['points'],data['joints'],data['weights']
        polygons = data['tris'].tolist() if part!=1 else data['polys']
        ob,f,normals = build_object(label,p,polygons,j,w,names,part==1)
        objs.append(ob)
        blank = model.accessor(type='VEC3',componentType=5126,count=len(p),min=[0]*3,max=[0]*3)
        slots = [{'POSITION':blank} for _ in range(nkeys)]
        if part==2:
            nxt = model.copy_primitive({**old[part],'targets':targets})
            nxt['targets'] = slots[:10]+nxt['targets']+slots[16:]
        else:
            if part==0:
                head['normals'] = normals
            else:
                edge = np.unique(section_boundary(f))
                assert np.array_equal(edge,np.sort(np.concatenate([neck[0],*[c[0] for c in cuffs]])))
                normals[neck[0]] = head['normals'][neck[1]]
                for ids,original in cuffs:
                    normals[ids] = hand['normals'][original]
            tint = decode(decoded,old[part]['attributes']['COLOR_0'])[0]
            attrs = dict(POSITION=attr(model,(p-origin)/scale,bounds=True),NORMAL=attr(model,normals),
                         JOINTS_0=attr(model,j,'VEC4',5121),WEIGHTS_0=attr(model,w,'VEC4'),
                         _REGION=model.accessor(componentType=5126,count=len(p),type='SCALAR'),
                         _DQS=attr(model,data['dq'],'SCALAR'),
                         COLOR_0=attr(model,np.broadcast_to(tint,(len(p),4)),'VEC4'))
            nxt = dict(attributes=attrs,material=old[part]['material'],mode=4,
                       indices=attr(model,f.ravel(),'SCALAR',5125),targets=slots)
            if part==1:
                knee_shapes(model,nxt,p,j,w,names,scale)
                elbow_shapes(model,nxt,p,j,w,names,scale,data['dq'])
                print('NEW BODY',len(p),'points,',sum(len(poly)==4 for poly in polygons),'quads,',
                      len(f),'triangles,',len(edge),'neck and wrist rim vertices')
        result.append(nxt)
    mesh['primitives'] = result
    return objs,len(neck[0])+sum(len(c[0]) for c in cuffs)




def run():
    args = sys.argv[sys.argv.index('--')+1:]
    version = {'--next2':2, '--next3':3}.get(args[-1],1)
    second = version >= 2
    base, unpacked, out, blend = map(Path, args[:-1] if second else args)
    reserved = {1:'body-next.glb', 2:'body-next2.glb', 3:'body-next3.glb'}
    if out.name.lower() in reserved.values() and out.name.lower() != reserved[version]:
        raise ValueError('Each Next version requires a separate output')
    if not bpy.app.background or out.resolve() in {base.resolve(),unpacked.resolve()}:
        raise ValueError('Use factory startup, background mode and a separate output')
    raw = base.read_bytes()
    model, decoded = Model(raw), Model(unpacked.read_bytes())
    assert model.accessors == decoded.accessors
    doc = model.document
    rig = doc['skins'][0]
    names = [doc['nodes'][j]['name'] for j in rig['joints']]
    bind = decode(decoded,rig['inverseBindMatrices'])[0].reshape(4,4).T.astype(float)
    bind[:3,3] += doc['nodes'][rig['joints'][0]]['translation']
    assert np.allclose(bind[:3,:3],np.eye(3)*bind[0,0])
    scale, origin = bind[0,0], bind[:3,3]
    mesh = doc['meshes'][0]
    original = mesh['primitives']
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if second:
        objs,interface = build_second(model,decoded,mesh,names,scale,origin,version)
    else:
        objs = []
        for part,label in enumerate(['01 • Head and arms','02 • Sculpted core, pelvis and legs','03 • Hands']):
            src = original[part]
            a = src['attributes']
            read = lambda key: decode(decoded, a[key])
            p0 = read('POSITION')
            start = p0.astype(float)*scale + origin
            j, w = read('JOINTS_0'), read('WEIGHTS_0')
            tris = decode(decoded, src['indices']).reshape(-1,3)
            if part == 1:
                surface, polys, kept = fitted_core(start,tris)
                surface = sculpt(chest(surface))
                j,w,dq = rig_core(surface, j,w,read('_DQS')[:,0],kept,names)
                ob, faces, normal = build_object(label,surface,polys,j,w,names,True)
                boundary = section_boundary(faces)
                assert np.all(surface[boundary,1]>1.3), 'Unsealed trunk, leg or sole'
                # Preserve matching normals at neck and upper-arm cuts.
                seam = np.unique(boundary)
                normal[seam] = read('NORMAL')[kept[seam]]
                n = len(surface)
                tint = np.broadcast_to(read('COLOR_0')[0], (n,4))
                attrs = {'POSITION':attr(model,(surface-origin)/scale,bounds=True), 'NORMAL':attr(model,normal),
                         'JOINTS_0':attr(model,j,'VEC4',5121), 'WEIGHTS_0':attr(model,w,'VEC4'),
                         '_REGION':model.accessor(componentType=5126,count=n,type='SCALAR'),
                         '_DQS':attr(model,dq,'SCALAR'), 'COLOR_0':attr(model,tint,'VEC4')}
                nxt = {'attributes':attrs, 'material':src['material'], 'mode':4,
                       'indices':attr(model,faces.ravel(),'SCALAR',5125),
                       'targets':remap_targets(model,decoded,src,kept,n)}
                knee_shapes(model,nxt,surface,j,w,names,scale)
                print('NEW CORE', n-len(kept),'authored vertices,',len(faces),'triangles,',len(boundary),'edges at yoke')
            else:
                surface = sculpt(chest(start)) if part==0 else start
                ob, faces, normal = build_object(label,surface,tris.tolist(),j,w,names)
                if part == 0:
                    changed = np.linalg.norm(surface-start,axis=1)>1.e-8
                    assert not np.any(changed & (start[:,1]>1.49))
                    normal[~changed] = read('NORMAL')[~changed]
                    # Preserve the paired, authored seam normals on both primitives.
                    edge_ids = np.unique(section_boundary(tris))
                    normal[edge_ids] = read('NORMAL')[edge_ids]
                    pos = np.where(changed[:,None],(surface-origin)/scale,p0)
                    preserved = {k:v for k,v in a.items() if k not in ('POSITION','NORMAL')}
                    nxt = model.copy_primitive({**src, 'attributes':preserved})
                    nxt['attributes'].update(POSITION=attr(model,pos,bounds=True), NORMAL=attr(model,normal))
                else:
                    nxt = model.copy_primitive(src)
            objs.append(ob)
            original[part] = nxt
        interface = len(kept)
    rig['inverseBindMatrices'] = model.copy_accessor(rig['inverseBindMatrices'])
    extras = doc['extras']
    for side in ['left','right']:
        extras['jointFix']['helpers'].append({'name':side+'Patella','src':side+'Shin',
                                             'parent':side+'Thigh','f':.5})
    extras['nextBody'] = {'version':version, 'from':hashlib.sha256(raw).hexdigest(),
                          'core':1, 'interfaceVertices':interface, 'legLoops':80}
    if version == 3:
        extras['nextBody']['faceSurface'] = 'loft-v1'
    bpy.context.view_layer.objects.active = objs[1]
    objs[1].select_set(True)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(blend.resolve()))
    model.write(out)
    print('NEXT BODY',out,out.stat().st_size)


if __name__ == '__main__':
    run()
