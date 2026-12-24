"""Build the fitted tops and loose bottoms for Next 03. Run with Python + NumPy.

Body stations are the fitting dummy, not the exported cloth. Draft new quad
panels on a coarser grid, leaving the openings free. Distances are in mm.
"""
from pathlib import Path
import runpy

import numpy as np

from next_surface import bell, ramp, sample, section_boundary

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1] / 'site/model/wardrobe'
Model = runpy.run_path(str(HERE / 'pack-body.py'))['Model']
SOURCE = (ROOT / 'body-next3.glb').read_bytes()


class Form:
    """Read the uncompressed continuous surface in its authored T pose."""

    def __init__(self):
        model = Model(SOURCE)
        d = model.document
        assert d['extras']['nextBody']['version'] == 3

        def read(i):
            a = model.accessors[i]
            view = model.views[a['bufferView']]
            assert not view.get('byteStride') and not a.get('byteOffset')
            dt = {5126: '<f4', 5121: 'u1'}[a['componentType']]
            return np.frombuffer(model.old_data(view), dt).reshape(a['count'], -1)

        rig = d['skins'][0]
        bind = read(rig['inverseBindMatrices'])[0]
        self.scale = bind[0] * 1000.
        self.origin = (bind[12:15] + np.array(d['nodes'][rig['joints'][0]]['translation'])) * 1000
        attrs = d['meshes'][0]['primitives'][1]['attributes']
        self.p = read(attrs['POSITION']).astype(float)*self.scale + self.origin
        self.normal = read(attrs['NORMAL'])
        self.rig = {key: read(attrs[key]) for key in ['JOINTS_0', 'WEIGHTS_0', '_DQS']}
        self.upper = self.start(1, 1170, 120)

    def start(self, axis, value, count):
        ids = np.flatnonzero(abs(self.p[:, axis]-value) < .001)
        assert len(ids) >= count and ids[count-1]-ids[0] == count-1
        return ids[0]

    def trunk(self, y):
        # next02_body.build starts at the lower rib and lofts both ways.
        first = self.upper + (y-1170)//5*120 if y > 1165 else (1165-y)//5*120
        assert abs(self.p[first+30, 1]-y) < 2
        return first + np.arange(0, 120, 2)


class Pattern:
    def __init__(self, form):
        self.form = form
        self.ids, self.faces = [], []
        self.splits = []
        self.curves = []

    def row(self, anchors):
        first = len(self.ids)
        self.ids.extend(anchors)
        return np.arange(first, len(self.ids))

    def sew(self, a, b, reverse=False, closed=True):
        assert len(a) == len(b)
        for i in range(len(a) if closed else len(a)-1):
            j = (i+1) % len(a)
            f = (a[i], a[j], b[j], b[i])
            if reverse:
                f = f[::-1]
            self.faces.extend([(f[0], f[1], f[2]), (f[2], f[3], f[0])])

    def refine(self, p, rims, width):
        """Subdivide the cloth near a binding. Split both faces along a shared
        edge, including the transition into the lower-density body panels.
        The open edges follow the cubic B-spline subdivision rule.
        """
        dist = np.minimum.reduce([edge_distance(p,r) for r in rims])
        split = {}
        def midpoint(a,b):
            if max(dist[a],dist[b]) > width:
                return None
            return split.setdefault((min(a,b),max(a,b)),len(p)+len(split))
        faces = []
        for a,b,c in self.faces:
            ab,bc,ca = midpoint(a,b),midpoint(b,c),midpoint(c,a)
            count = 3-(ab,bc,ca).count(None)
            if count==0:
                faces.append((a,b,c))
            elif count==3:
                faces.extend([(a,ab,ca),(ab,b,bc),(ca,bc,c),(ab,bc,ca)])
            else:
                while ab is None or ca is not None:
                    a,b,c,ab,bc,ca = b,c,a,bc,ca,ab
                faces.append((a,ab,c))
                if bc is None:
                    faces.append((ab,b,c))
                else:
                    faces.extend([(ab,b,bc),(ab,bc,c)])
        self.faces = faces
        pairs = np.array(list(split))
        self.splits.append(pairs)
        self.curves.append(rims)
        self.ids.extend(np.asarray(self.ids)[pairs[:,0]])
        points = np.vstack((p,p[pairs].mean(axis=1)))
        edges = []
        for rim in rims:
            mids = [midpoint(a,b) for a,b in zip(rim,np.roll(rim,-1))]
            edges.append(np.column_stack((rim,mids)).ravel())
            q = p[rim]
            points[rim] = .75*q+.125*(np.roll(q,1,axis=0)+np.roll(q,-1,axis=0))
        return points,edges

    def interpolate_rig(self, original):
        # Average by joint name/index, never by the sorted weight column.
        rig = {k:data[original] for k,data in self.form.rig.items()}
        if not self.splits:
            return rig
        n = len(original)
        field = np.zeros((n,int(rig['JOINTS_0'].max())+1))
        np.add.at(field,(np.arange(n)[:,None],rig['JOINTS_0']),rig['WEIGHTS_0'])
        dq = rig['_DQS']
        for pairs,rims in zip(self.splits,self.curves):
            field = np.vstack((field,field[pairs].mean(axis=1)))
            dq = np.vstack((dq,dq[pairs].mean(axis=1)))
            for rim in rims:
                for data in (field,dq):
                    row = data[rim]
                    data[rim] = .75*row+.125*(np.roll(row,1,axis=0)+np.roll(row,-1,axis=0))
        order = np.argsort(-field,axis=1,kind='stable')[:,:4]
        w = np.take_along_axis(field,order,axis=1)
        return {'JOINTS_0':order, 'WEIGHTS_0':w/w.sum(axis=1,keepdims=True), '_DQS':dq}

    def export(self, name, p, follow, response, finish, binding, rims, **extra):
        form = self.form
        slot = 'top' if (name.startswith('fitted-') or name in ('puffer-jacket', 'oversized-long', 'jumpsuit')) else 'bottom'
        ids = np.array(self.ids)
        original_count = len(ids)-sum(map(len,self.splits))
        tris = np.asarray(self.faces)
        # Verify only the intentional openings remain, including the Y joins.
        boundary = section_boundary(tris)
        assert np.array_equal(np.sort(boundary.ravel()), np.sort(np.repeat(np.concatenate(rims), 2)))
        assert len(np.unique(tris)) == len(p) < 65536
        a, b, c = p[tris].transpose(1, 0, 2)
        face = np.cross(b-a, c-a)
        assert np.min(np.linalg.norm(face, axis=1)) > .01
        n = np.zeros_like(p)
        for corner in tris.T:
            np.add.at(n, corner, face)
        n /= np.linalg.norm(n, axis=1)[:, None]
        assert np.mean((n*form.normal[ids]).sum(axis=1)) > .8
        # Roll each opening over a small semicircular section. Duplicate the
        # rig links and panel coordinates across the return, so a bend cannot
        # pull a binding off the garment. Keep shading normals on the visible
        # panel independent of the direction of the turned-under fabric.
        directed = {(f[k],f[(k+1)%3]) for f in self.faces for k in range(3)}
        edge_ids, rolled, normals = [], [], []
        for rim in rims:
            if (rim[0],rim[1]) not in directed:
                rim = rim[::-1]
            assert all(edge in directed for edge in zip(rim,np.roll(rim,-1)))
            tangent = np.roll(p[rim],-1,axis=0)-np.roll(p[rim],1,axis=0)
            out = np.cross(tangent,n[rim])
            out /= np.linalg.norm(out,axis=1)[:,None]
            prev = rim
            radius = 2.2 if name=='baggy-denim' else (1.85 if name=='puffer-jacket' else (1.4 if name=='jumpsuit' else (1.25 if slot=='top' else 1.9)))
            for angle in (np.pi/3,2*np.pi/3,np.pi):
                normal = n[rim]*np.cos(angle)+out*np.sin(angle)
                rolled.append(p[rim]+radius*(normal-n[rim]))
                normals.append(normal)
                edge_ids.append(rim)
                loop = self.row(ids[rim])
                self.sew(prev,loop,reverse=True)
                prev = loop
        index = np.r_[np.arange(len(p)),np.concatenate(edge_ids)]
        p = np.vstack([p,*rolled])
        n = np.vstack([n,*normals])
        ids = ids[index]
        tris = np.asarray(self.faces)
        assert len(section_boundary(tris))==sum(map(len,rims))
        assert len(p)<65536
        model = Model(SOURCE)
        d = model.document
        for key in list(d):
            if key not in ('scene','scenes','nodes','skins','accessors','bufferViews'):
                del d[key]
        wardrobe_meta = {'id':name, 'slot':slot, 'fit':'next3'}
        if name == 'jumpsuit':
            wardrobe_meta['fullBody'] = True
        d.update(asset={'version':'2.0','generator':'Pose Studio / Next 03'},
                 buffers=[{}], extras={'wardrobe':wardrobe_meta})
        for node in d['nodes']:
            if 'mesh' in node:
                node['name'] = name
        rig = d['skins'][0]
        rig['inverseBindMatrices'] = model.copy_accessor(rig['inverseBindMatrices'])

        def attr(array, ct=5126, bounds=False):
            raw = np.asarray(array, dtype={5126:'<f4', 5121:'u1', 5123:'<u2'}[ct])
            assert np.isfinite(raw).all()
            w = 1 if raw.ndim == 1 else raw.shape[1]
            fields = {'min':raw.min(axis=0).tolist(), 'max':raw.max(axis=0).tolist()} if bounds else {}
            return model.accessor(bufferView=model.view(raw.tobytes(), target=34963 if ct==5123 else 34962),
                                  componentType=ct, type='SCALAR' if w==1 else 'VEC'+str(w),
                                  count=len(raw), **fields)

        fields = self.interpolate_rig(ids[:original_count])
        weights = {k:v[index] for k,v in fields.items()}
        if self.splits:
            extra['_STITCH'] = np.vstack((np.full((original_count,2),-1),*self.splits))
        if slot == 'bottom':
            # Free trouser hems do not inherit the ankle's foot rotation.
            at_ankle = p[:,1] < 150
            names = [d['nodes'][i]['name'] for i in rig['joints']]
            for side,sign in [('left',1),('right',-1)]:
                weights['JOINTS_0'][at_ankle & (p[:,0]*sign>0)] = [names.index(side+'Shin'),0,0,0]
            weights['WEIGHTS_0'][at_ankle] = [1,0,0,0]
        attrs = {k:attr(v, 5121 if k=='JOINTS_0' else 5126) for k,v in weights.items()}
        attrs.update(POSITION=attr((p-form.origin)/form.scale, bounds=True), NORMAL=attr(n),
                     _FINISH=attr(finish[index]*.001), _BINDING=attr(binding[index]),
                     _DRAPE=attr(np.column_stack((ids,follow[index],response[index]))))
        attrs.update({key:attr(value[index]) for key,value in extra.items()})
        d['materials'] = [{'name':name, 'doubleSided':True, 'pbrMetallicRoughness':{
            'metallicFactor':0., 'roughnessFactor':.93,
            'baseColorFactor':[.92,.89,.81,1.] if slot=='top' else [.034,.047,.076,1.]}}]
        d['meshes'] = [{'name':name, 'primitives':[dict(attributes=attrs, material=0, indices=attr(tris.ravel(),5123))]}]
        output = ROOT / 'next3' / (name+'.glb')
        output.parent.mkdir(exist_ok=True)
        model.write(output)
        print(output.name, len(p), 'vertices,', len(tris), 'triangles,', output.stat().st_size, 'bytes')


def sleeve_stations(form, side, long):
    # The base arm changes pitch at the elbow and halves its sampling
    # density before the wrist. Use 32 points per ring on the cloth.
    start = form.start(0, side*245, 64)
    offsets = np.arange(0,64,2)
    for x in [250,260,270,280,290,300,305,310,315,320]:
        yield start + 64*((x-245)//5) + offsets
    if not long:
        return
    elbow = form.start(0, side*390, 64)
    wrist = form.start(0, side*502, 64)
    for j in range(17,29,2):
        yield start + 64*j + offsets
    for j in range(0,32,2):
        yield elbow + 64*j + offsets
    for j in range(0,23,2):
        yield wrist + 64*j + offsets
    for j in range(8):
        yield wrist + 23*64 + 32*j + np.arange(32)


def scoop(form, ids, p, neck, panels, ribs, openings):
    # Re-space the rows on the chest and upper back. A deeper front curve
    # and shallow back curve blend into two broad, unbroken shoulder straps.
    def redistribute(line, end):
        points = p[line].copy()
        s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(points,axis=0),axis=1))]
        t = s * (np.interp(end,np.arange(len(line)),s) / s[-1])
        for k in range(3):
            p[line,k] = np.interp(t,s,points[:,k])
        # Select the closest point of the original cut for tissue tracking.
        ids[line] = ids[line[np.abs(t[:,None]-s).argmin(axis=1)]]

    curves = ([4,4.06,4.32,4.75,5.53,6.7,9.5,12.2,13.6],
              [6.2,6.24,6.36,6.6,6.96,7.6,9.3,11.6,13.5])
    for side, panel in enumerate(panels):
        for i in range(-8,9):
            k = 33-i if side else 9+i
            line = np.r_[panel[:,9+i],neck[1:,k]]
            assert line[7] == neck[0,k]
            redistribute(line,curves[side][abs(i)])

    # Lower the two armholes along the ribcage, retaining the underarm
    # clearance when the upper arm comes down.
    for sign in [-1,1]:
        for k in range(10,21):
            redistribute(ribs[:,sign*k],len(ribs)-1-2.7*np.sin((k-9)*np.pi/12)**.58)
    # Carve a shallow crescent into each side rather than leaving a straight
    # line down from the shoulder. Blend it back across the next two columns.
    for panel in panels:
        for sign in [1,-1]:
            for k,scale in [(7,.10),(8,.32),(9,.7)]:
                edge = panel[:,9+sign*k]
                inner = panel[:,9+sign*(k-1)]
                amount = scale*bell(p[edge,1],1339,65)
                p[edge] += amount[:,None]*(p[inner]-p[edge])
    # Fair the straps and bindings in the tangent plane so the curved
    # shoulder keeps its ease. Protect the front edge in forward flexion.
    for rim in [neck[-1],*openings]:
        n = form.normal[ids[rim]]
        for _ in range(6):
            q = p[rim]
            shift = np.roll(q,1,axis=0)+np.roll(q,-1,axis=0)-2*q
            p[rim] += .18*(shift-n*np.sum(n*shift,axis=1)[:,None])
    p += (2.0*bell(p[:,1],1370,54)*ramp(p[:,2],25,68))[:,None]*form.normal[ids]


def edge_distance(p, rim):
    # Shortest distance to the actual finished edge for a curved binding.
    result = np.full(len(p),80.)
    for a,b in zip(p[rim],np.roll(p[rim],-1,axis=0)):
        v = b-a
        t = np.clip((p-a)@v/(v@v),0,1)
        result = np.minimum(result,np.linalg.norm(p-a-t[:,None]*v,axis=1))
    return result


def fitted_top(form, name):
    tank, long = name=='fitted-tank', name=='fitted-long'
    cut = Pattern(form)
    # 60 stitches round the ribs. Leave a 12-stitch armhole on each side.
    hem = row = cut.row(form.trunk(975))
    ribs = [row]
    for y in [980, 985, 990, 995, *range(1000,1271,10)]:
        new = cut.row(form.trunk(y))
        cut.sew(row, new)
        row = new
        ribs.append(row)
    panels = []
    start = form.upper+21*120
    for panel in range(2):
        step = np.arange(-9,10)
        seam = [row[30-step if panel else step]]
        for k in range(1,14,2):
            edge = cut.row(start+37*k+np.arange(0,37,2))
            cut.sew(seam[-1], edge, reverse=bool(panel), closed=False)
            seam.append(edge)
        panels.append(np.asarray(seam))
        start += 14*37
    front, back = panels
    caps, sleeves = [], []
    for side, k in [(1,-1),(-1,0)]:
        cap = np.r_[front[-1,k], cut.row(start+np.arange(1,11,2)), back[-1,k]]
        caps.append(cap)
        loop = np.r_[cap[3::-1], front[-2::-1,k], row[side*np.arange(10,21)],
                     back[:-1,k], cap[-1:3:-1]]
        start += 11
        if tank:
            sleeves.append(loop)
            start += 20*64
            continue
        for j in range(1,20,2):
            nxt = cut.row(start+j*64+np.arange(0,64,2))
            cut.sew(loop, nxt, reverse=side<0)
            loop = nxt
        start += 20*64
        for anchors in sleeve_stations(form,side,long):
            nxt = cut.row(anchors)
            cut.sew(loop, nxt, reverse=side<0)
            loop = nxt
        sleeves.append(loop)
    collar = np.r_[front[-1,:-1], caps[0][:-1], back[-1,:0:-1], caps[1][:0:-1]]
    neck = [collar]
    for j in range(7):
        loop = cut.row(start+j*96+np.arange(0,96,2))
        cut.sew(neck[-1], loop)
        neck.append(loop)
    ids = np.asarray(cut.ids)
    body = form.p[ids]
    x,y,z = body.T
    ax = abs(x)
    # Ease the waist out over the trouser band, bridge the sternum and
    # shoulder blades. Small bias folds collect just above the hem.
    bottom = 1-ramp(y,990,1120)
    slack = 6 + 12*bottom + 4*bell(y,1100,94)
    slack += bell(x,0,34)*bell(y,1300,110)*4
    slack += 3.5*ramp(ax,200,276)
    if long:
        # Shape the outside of the elbow and taper smoothly to a knitted wrist.
        slack += 1.2*bell(ax,446,39)*(1-ramp(z,-48,-14))
        slack -= 3.7*ramp(ax,550,609)
        slack += 0.65*bell(ax,592,16)
    else:
        slack += ramp(ax,200,276)*0.65*bell(ax,309,15)
    slack += 1.2*bell(y,985,12)
    slack += 0.9*bell(y,1048,28)*ramp(ax,45,100)
    slack += 0.6*bell(y,1036,28)*ramp(z,5,75)
    neck = np.asarray(neck)
    slack[neck] = np.array([6,6,6,6.5,7.4,8.6,9,7.5])[:,None]
    p = body+form.normal[ids]*slack[:,None]
    p[:,1] -= bottom*(4+3*ramp(-z,20,80)-5*ramp(ax,65,126))
    p[:,2] -= 2.5*bottom*bell(x,0,43)*ramp(-z,25,68)
    if tank:
        scoop(form, ids, p, neck, panels, np.asarray(ribs[-10:]), sleeves)
        cut.ids = ids.tolist()
        rims = [neck[-1],*sleeves]
        for width in (39,20):
            p,rims = cut.refine(p,rims,width)
        # Inspect the actual cut before rolling the edge. A sudden change
        # of tangent here will also show up along both rows of stitching.
        for rim in rims:
            delta = np.roll(p[rim],-1,axis=0)-p[rim]
            length = np.linalg.norm(delta,axis=1)
            tangent = delta/length[:,None]
            cosine = (tangent*np.roll(tangent,1,axis=0)).sum(axis=1)
            assert length.max() < 7 and cosine.min() > np.cos(np.deg2rad(6))
        dist = np.minimum.reduce([edge_distance(p,r) for r in rims])
        finish = np.column_stack((dist,form.p[cut.ids,1]-975))
        # Keep the binding free of sleeve squeeze, even with arms at rest.
        cut.export(name,p,np.ones(len(p)),np.zeros(len(p)),finish,finish.min(axis=1)<9,
                   [hem,*rims],_TAILORING=p*.001)
        return
    drop = np.linspace(0,1,len(neck))[:,None]*ramp(z[neck],5,70)
    p[neck,1] -= 12*drop
    p[neck,2] += 3*drop
    # Measure the folded neck along the surface, and the cuff and hem
    # along their respective warp directions.
    distance = np.full(len(ids), 80.)
    distance[neck[-1]] = 0
    for a,b in zip(neck[-2::-1],neck[:0:-1]):
        distance[a] = distance[b]+np.linalg.norm(p[a]-p[b],axis=1)
    end = 629 if long else 320
    if long:
        p[:,0] += np.sign(x)*(end-ax)*ramp(ax,618,626)
    edges = np.minimum(y-975,end-abs(p[:,0]) if long else end-ax)
    finish = np.column_stack((distance,edges))
    bind = np.minimum(distance,edges)<9
    # Compress just the inside of the sleeve and the opposing side panel.
    fold = ramp(ax,87,127)*ramp(y,1070,1150)*(1-ramp(y,1320,1360))
    fold *= 1-ramp(abs(z+6),27,64)
    if long:
        fold *= 1-ramp(ax,320,370)
    cut.export(name,p,np.ones(len(ids)),.96*fold,finish,bind,[hem,neck[-1],*sleeves],
               _TAILORING=p*.001)


def puffer_jacket(form, name='puffer-jacket'):
    """Sleek lightweight stand-collar puffer jacket (no hood) with sculpted 3D quilted baffles."""
    cut = Pattern(form)
    # Dense 5 mm trunk rings (950..1270) so horizontal quilted down baffles and stitch valleys are silky smooth.
    hem = row = cut.row(form.trunk(950))
    ribs = [row]
    for y in range(955, 1271, 5):
        new = cut.row(form.trunk(y))
        cut.sew(row, new)
        row = new
        ribs.append(row)
    panels = []
    start = form.upper+21*120
    for panel in range(2):
        step = np.arange(-9,10)
        seam = [row[30-step if panel else step]]
        for k in range(1,14,2):
            edge = cut.row(start+37*k+np.arange(0,37,2))
            cut.sew(seam[-1], edge, reverse=bool(panel), closed=False)
            seam.append(edge)
        panels.append(np.asarray(seam))
        start += 14*37
    front, back = panels
    caps, sleeves = [], []
    for side, k in [(1,-1),(-1,0)]:
        cap = np.r_[front[-1,k], cut.row(start+np.arange(1,11,2)), back[-1,k]]
        caps.append(cap)
        loop = np.r_[cap[3::-1], front[-2::-1,k], row[side*np.arange(10,21)],
                     back[:-1,k], cap[-1:3:-1]]
        start += 11
        for j in range(1,20,2):
            nxt = cut.row(start+j*64+np.arange(0,64,2))
            cut.sew(loop, nxt, reverse=side<0)
            loop = nxt
        start += 20*64
        for anchors in sleeve_stations(form, side, True):
            nxt = cut.row(anchors)
            cut.sew(loop, nxt, reverse=side<0)
            loop = nxt
        sleeves.append(loop)
    collar = np.r_[front[-1,:-1], caps[0][:-1], back[-1,:0:-1], caps[1][:0:-1]]
    neck = [collar]
    for j in range(7):
        loop = cut.row(start+j*96+np.arange(0,96,2))
        cut.sew(neck[-1], loop)
        neck.append(loop)
    # 5 sculpted tubular stand-collar rings (no hood!) anchored to ring j=6 (~47% neck / 45% torso)
    # so head turns glide freely inside the roomy stand collar without twisting the front zipper.
    stand_anchors = start + 6*96 + np.arange(0, 96, 2)
    stand_rows = []
    for _ in range(5):
        loop = cut.row(stand_anchors)
        cut.sew(neck[-1], loop)
        neck.append(loop)
        stand_rows.append(loop)

    ids = np.asarray(cut.ids)
    body = form.p[ids]
    x,y,z = body.T
    ax = abs(x)
    # Sleek urban lightweight down silhouette: straight relaxed boxy-tailored torso drape
    # filling out the natural waist taper, clean lightly-bloused hem, natural (non-bulky) shoulder line.
    bottom = 1-ramp(y, 975, 1145)
    hem_tuck = 1-ramp(y, 950, 985)
    waist_fill = bell(y, 1085, 108) # fills natural waist hollow for clean straight jacket drape
    torso_mask = 1-ramp(ax, 190, 238)
    sleeve_mask = ramp(ax, 232, 266)

    slack = np.full(len(ids), 13.8)
    slack += (9.5*waist_fill + 7.5*bottom - 4.8*hem_tuck) * torso_mask
    # Smoothly bridge chest & upper-back anatomical hollows so it reads as tailored lightweight outerwear.
    slack += 5.8*bell(x, 0, 48)*bell(y, 1280, 130)*ramp(z, 10, 68)
    slack += 5.4*bell(x, 0, 56)*bell(y, 1295, 118)*ramp(-z, 10, 65)
    # Soft natural shoulder drop (no football-pad bulge!)
    slack += 1.2*bell(ax, 200, 42)*ramp(y, 1290, 1370)

    # 3D sculpted horizontal down baffles on torso (5 crisp pinched stitch seams, 78 mm pitch).
    # Sharp concave stitch valleys trigger real directional shading & screen-space crease ink across all 16 art styles!
    torso_seams = (1028.0, 1106.0, 1184.0, 1262.0, 1340.0)
    torso_groove = np.zeros(len(ids))
    for sy in torso_seams:
        torso_groove += bell(y, sy, 6.4)
    torso_groove = np.minimum(1.0, torso_groove)
    slack += (4.4 - 6.4*torso_groove) * torso_mask * ramp(y, 958, 982) * (1-ramp(y, 1356, 1402))

    # Crisp subtle vertical center-front zipper placket channel + sewn side-seam definition.
    front_zip = bell(x, 0, 11.5)*ramp(z, 25, 68)
    slack -= 3.4*front_zip*(1-ramp(y, 1425, 1455))
    slack -= 1.6*bell(z+8, 0, 16)*ramp(ax, 105, 150)*torso_mask*(1-ramp(y, 1310, 1365))

    # Sleeves: sleek lightweight down profile with crisp pinched baffle stitch valleys
    # tapering smoothly to a clean elastic-bound matte wrist cuff.
    sleeve_seams = (292.0, 364.0, 436.0, 508.0, 580.0)
    sleeve_groove = np.zeros(len(ids))
    for sx in sleeve_seams:
        sleeve_groove += bell(ax, sx, 7.2)
    sleeve_groove = np.minimum(1.0, sleeve_groove)
    cuff_taper = ramp(ax, 545, 622)
    slack += (2.8 - 4.8*sleeve_groove) * sleeve_mask * (1-ramp(ax, 594, 616))
    slack -= 2.2*sleeve_mask*(1-cuff_taper) # sleek lightweight sleeve diameter
    slack -= 7.4*cuff_taper
    slack += 0.55*bell(ax, 608, 15)

    # Smooth transition across neck yoke rings 0..7 before rising into the stand-up puffer collar.
    neck_arr = np.asarray(neck[:8])
    yoke_ease = np.array([13.8, 13.1, 12.4, 11.7, 11.0, 10.3, 9.6, 9.0])[:, None]
    slack[neck_arr] = yoke_ease

    p = body + form.normal[ids]*slack[:, None]
    # Gentle hem drape at back/front while staying cleanly above cargo pockets.
    p[:,1] -= bottom*(2.5+2.0*ramp(-z, 20, 80)-3.5*ramp(ax, 65, 128))*torso_mask

    # Sculpt the 5 vertical padded stand-up collar rings (no hood!) cleanly around the neck,
    # rising to y = 1474 mm in front (safely below chin at 1485 mm) and 1490 mm at back/sides.
    base_ring = p[neck[7]].copy()
    ang = np.arctan2(base_ring[:,0], base_ring[:,2]) # 0=front (+Z), +-pi=back (-Z)
    cs, sn = np.cos(ang), np.sin(ang)
    front_fac = ramp(cs, -0.15, 0.90)
    collar_base_y = base_ring[:,1]
    # Target clean oval stand-collar profile around the neck center (x=0, z=3 mm)
    c_rx = 84.0
    c_zf = 78.0
    c_zb = -72.0
    oval_x = c_rx * sn
    oval_z = 0.5*(c_zf + c_zb) + 0.5*(c_zf - c_zb) * cs
    # Outward unit radial vector of the stand collar oval
    rad = np.column_stack((oval_x / c_rx, np.zeros_like(oval_x), (oval_z - 3.0) / 75.0))
    rad /= np.linalg.norm(rad, axis=1)[:, None]
    # Subtle center-front zipper recess continuing straight up the stand collar
    zip_dip = 2.4 * np.exp(-(oval_x / 11.5)**2) * ramp(cs, 0.35, 0.95)
    # 5 vertical stations: crisp collar-base stitch crease -> lower/mid/upper puffer pillow -> clean top rim
    stand_spec = [
        (0.18,  4.5, -2.0), # collar base stitch tuck
        (0.45, 14.0,  2.8), # lower collar puff
        (0.70, 24.5,  4.2), # mid collar peak puff
        (0.88, 34.0,  2.8), # upper collar puff
        (1.00, 40.5, -1.0), # crisp lightly-tucked top collar rim
    ]
    for loop, (blend_oval, dy, puff) in zip(stand_rows, stand_spec):
        # Front rises ~32 mm (to ~1474 mm, cleanly clearing chin); sides/back rise ~40.5 mm (to ~1490 mm)
        rise_scale = 1.0 - 0.21*front_fac
        tx = (1.0 - blend_oval)*base_ring[:,0] + blend_oval*oval_x
        tz = (1.0 - blend_oval)*base_ring[:,2] + blend_oval*oval_z
        ty = collar_base_y + dy*rise_scale
        ring = np.column_stack((tx, ty, tz)) + rad*(puff - zip_dip)[:, None]
        p[loop] = ring

    # Square off the wrist cuff opening cleanly at x = +-629 mm (same as fitted-long).
    end = 629.0
    p[:,0] += np.sign(x)*(end - ax)*ramp(ax, 618, 626)

    # Measure distances from top collar rim, bottom hem, and wrist cuffs for crisp edge binding & stitching.
    distance = np.full(len(ids), 80.0)
    distance[neck[-1]] = 0.0
    for a,b in zip(neck[-2::-1], neck[:0:-1]):
        distance[a] = distance[b] + np.linalg.norm(p[a] - p[b], axis=1)
    edges = np.minimum(y - 950.0, end - abs(p[:,0]))
    finish = np.column_stack((distance, edges))
    bind = np.minimum(distance, edges) < 9.0

    # Gentle underarm compression so puffed inner sleeves never collide into puffed side ribs when arms drop.
    fold = ramp(ax, 85, 128)*ramp(y, 1065, 1150)*(1-ramp(y, 1320, 1365))
    fold *= 1-ramp(abs(z+6), 28, 68)
    fold *= 1-ramp(ax, 325, 378)

    # Stand-collar upper rings stay cleanly with neck-base skin without over-tracking jaw/scalp deformations.
    follow = np.ones(len(ids))
    cut.export(name, p, follow, 0.88*fold, finish, bind, [hem, neck[-1], *sleeves],
               _TAILORING=p*.001)


def oversized_long(form, name='oversized-long'):
    """Relaxed boxy streetwear athletic long-sleeve pullover: un-cinched straight drape
    covering belt & upper hip (hem at y=900 mm), roomy sleeves tapering cleanly to a
    ribbed wrist cuff, clearing all Next 03 loose pants with generous hip ease."""
    cut = Pattern(form)
    # Dense 5 mm rings from upper-hip hem (900 mm) through waist (995 mm), then 10 mm up torso.
    hem = row = cut.row(form.trunk(900))
    ribs = [row]
    for y in [*range(905, 1000, 5), *range(1000, 1271, 10)]:
        new = cut.row(form.trunk(y))
        cut.sew(row, new)
        row = new
        ribs.append(row)

    panels = []
    start = form.upper + 21*120
    for panel in range(2):
        step = np.arange(-9, 10)
        seam = [row[30-step if panel else step]]
        for k in range(1, 14, 2):
            edge = cut.row(start + 37*k + np.arange(0, 37, 2))
            cut.sew(seam[-1], edge, reverse=bool(panel), closed=False)
            seam.append(edge)
        panels.append(np.asarray(seam))
        start += 14*37
    front, back = panels

    caps, sleeves = [], []
    for side, k in [(1, -1), (-1, 0)]:
        cap = np.r_[front[-1, k], cut.row(start + np.arange(1, 11, 2)), back[-1, k]]
        caps.append(cap)
        loop = np.r_[cap[3::-1], front[-2::-1, k], row[side*np.arange(10, 21)],
                     back[:-1, k], cap[-1:3:-1]]
        start += 11
        for j in range(1, 20, 2):
            nxt = cut.row(start + j*64 + np.arange(0, 64, 2))
            cut.sew(loop, nxt, reverse=side < 0)
            loop = nxt
        start += 20*64
        for anchors in sleeve_stations(form, side, True):
            nxt = cut.row(anchors)
            cut.sew(loop, nxt, reverse=side < 0)
            loop = nxt
        sleeves.append(loop)

    collar = np.r_[front[-1, :-1], caps[0][:-1], back[-1, :0:-1], caps[1][:0:-1]]
    neck = [collar]
    for j in range(7):
        loop = cut.row(start + j*96 + np.arange(0, 96, 2))
        cut.sew(neck[-1], loop)
        neck.append(loop)

    ids = np.asarray(cut.ids)
    body = form.p[ids]
    x, y, z = body.T
    ax = abs(x)

    torso_mask = 1 - ramp(ax, 192, 240)
    sleeve_mask = ramp(ax, 232, 266)
    hem_zone = 1 - ramp(y, 900, 1035)
    waist_fill = bell(y, 1075, 118)
    chest_zone = ramp(y, 1140, 1290)

    # Boxy straight-drop athletic pullover: completely un-cinched straight vertical column
    # from chest through waist to upper-hip hem (clears all Next 03 loose pants cleanly).
    side_flank = ramp(ax, 52, 132)
    slack = np.full(len(ids), 14.5)
    slack += ((17.5 + 11.5*side_flank)*waist_fill + (14.5 + 4.0*side_flank)*hem_zone + 2.0*chest_zone) * torso_mask
    # Bridge sternum & upper back hollows for a crisp, structured heavyweight jersey silhouette.
    slack += 6.5*bell(x, 0, 52)*bell(y, 1280, 135)*ramp(z, 8, 68)
    slack += 5.5*bell(x, 0, 58)*bell(y, 1255, 130)*ramp(-z, 8, 68)
    # Subtle soft gravity fullness along the back & front lower hem (never clingy).
    slack += 3.5*hem_zone*ramp(-z, 18, 78)*torso_mask
    slack += 2.8*hem_zone*ramp(z, 22, 82)*torso_mask
    # Gentle smooth drape fullness along hem & wrist cuff (zero harsh static pinch creases).
    slack += 0.8*bell(y, 938, 28)*ramp(ax, 55, 125)*torso_mask
    slack += 0.6*bell(y, 908, 13)*torso_mask

    # Clean, structured relaxed streetwear sleeves: smooth straight-relaxed tube from dropped shoulder
    # through elbow & forearm, tapering gently & cleanly into the ribbed wrist cuff (no mid-arm bulge).
    cuff_taper = ramp(ax, 540, 624)
    slack += (2.0 - 5.2*cuff_taper) * sleeve_mask
    slack += 0.5*bell(ax, 586, 18)*sleeve_mask

    # Clean ribbed athletic crew neck.
    neck = np.asarray(neck)
    slack[neck] = np.array([13.0, 11.2, 9.6, 8.4, 8.2, 8.8, 9.2, 7.6])[:, None]

    p = body + form.normal[ids]*slack[:, None]

    # Relaxed boxy shoulder line & straight hem drop (no side hike-up).
    p[:, 1] -= (3.5 + 2.5*ramp(-z, 20, 82))*hem_zone*torso_mask
    # Gentle front crew neck drop (natural collar sit).
    drop = np.linspace(0, 1, len(neck))[:, None]*ramp(z[neck], 5, 70)
    p[neck, 1] -= 10*drop
    p[neck, 2] += 3*drop

    # Clean vertical wrist cuff edge at ax = 626 mm.
    end = 626.0
    p[:, 0] += np.sign(x)*(end - ax)*ramp(ax, 616, 626)

    # Measure edge distances from collar rim, bottom hem, and wrist cuffs.
    distance = np.full(len(ids), 80.0)
    distance[neck[-1]] = 0.0
    for a, b in zip(neck[-2::-1], neck[:0:-1]):
        distance[a] = distance[b] + np.linalg.norm(p[a] - p[b], axis=1)
    edges = np.minimum(y - 900.0, end - abs(p[:, 0]))
    finish = np.column_stack((distance, edges))
    bind = np.minimum(distance, edges) < 9.0

    # Axilla compression when arms hang naturally so boxy torso never clips roomy sleeves.
    fold = ramp(ax, 88, 130)*ramp(y, 1060, 1145)*(1 - ramp(y, 1320, 1365))
    fold *= 1 - ramp(abs(z + 6), 28, 66)
    fold *= 1 - ramp(ax, 325, 375)

    cut.export(name, p, np.ones(len(ids)), 0.90*fold, finish, bind, [hem, neck[-1], *sleeves],
               _TAILORING=p*.001)

# Height, crease line, half width, back, front. The trouser block deliberately
# spans the hollow behind the shin instead of following the calf contour.
LEG = [
    (115,85,56,-71,49), (133,85,60,-75,56), (159,85,65,-81,63),
    (197,86,69,-85,71), (250,87,70,-91,69), (360,88,74,-98,69),
    (455,88,76,-88,80), (510,88,78,-80,91), (585,89,81,-79,97),
    (685,91,86,-81,106), (760,92,89,-85,110), (870,92,90,-98,111)]
# Wide straight open-hem parachute cut: roomy through thigh & articulated knee with clean
# architectural drape, staying wide and straight (half width 92 mm) right to the open hem.
PARACHUTE_LEG = [
    (82,104,92,-92,102), (108,104,93,-95,105), (136,105,94,-98,108),
    (185,106,95,-101,110), (250,107,96,-104,112), (360,108,97,-105,114),
    (455,109,98,-102,118), (510,109,98,-99,119), (585,107,97,-97,117),
    (685,103,95,-95,115), (760,98,93,-94,114), (870,92,90,-98,111)]
# Heavyweight structured straight-wide street denim (Acne 2021M / Polar Big Boy proportions):
# clean straight fall from hip to open chain-stitched hem (half width 85 mm) with natural shoe stack.
DENIM_LEG = [
    (84,98,85,-86,99), (108,98,85,-88,100), (136,98,85,-90,100),
    (185,99,85,-92,100), (250,100,86,-94,102), (360,101,87,-95,104),
    (455,102,88,-93,106), (510,102,89,-92,108), (585,102,90,-93,110),
    (685,100,91,-93,112), (760,97,92,-93,114), (870,92,90,-98,111)]
SEAT = [
    (870,177,-101,114), (905,168,-102,113), (940,151,-99,111),
    (970,140,-89,110), (990,133,-83,107), (1005,129,-80,104),
    (1025,124,-78,102), (1030,122,-77,100)]


def loose_pants(form, *, shorts=False, parachute=False, denim=False):
    cut = Pattern(form)
    phi = np.arange(60)*np.pi/30
    points = []
    loops = []
    for h in [1030,1025,1020,1010,1005,1000,*range(990,869,-10)]:
        row = cut.row(form.trunk(h))
        if loops:
            cut.sew(loops[-1],row,reverse=True)
        loops.append(row)
        width,back,front = sample(SEAT,h)
        x = width*np.sin(phi)
        z = .5*(front+back)+.5*(front-back)*np.cos(phi)
        # Slightly raised back rise; smooth flat-front denim yoke vs pleated athletic rise.
        rise = ramp(h,920,1030)
        y = h - 6*rise*np.cos(phi) - 18*(1-ramp(h,870,950))
        if not denim:
            z += 1.4*bell(abs(x),64,28)*ramp(z,15,90)*bell(h,927,72)
        z -= (4.5 if denim else 6)*bell(abs(x),67,54)*ramp(-z,29,78)*bell(h,902,66)
        points.extend(np.column_stack((x,y,z)))

    # A single curved inseam joins both half-seats. Do not stack closed
    # tubes at the crotch. Keep the waistband and both hems independently open.
    u = np.arange(1,10)/10
    arch = cut.row(7200+np.arange(1,19,2))
    points.extend(np.column_stack((u*0,852-70*np.sin(np.pi*u),6.5-107.5*np.cos(np.pi*u))))
    theta = (np.arange(40)-5)*np.pi/20
    s,c = np.sin(theta),np.cos(theta)
    hems = []
    wide_long = parachute or denim
    hem_height = 600 if shorts else (84 if denim else (82 if parachute else 115))
    leg_table = DENIM_LEG if denim else (PARACHUTE_LEG if parachute else LEG)
    lower_levels = ([143,136,129,122,115,108,101,94,88,84] if denim
                    else ([143,136,129,122,115,108,101,94,88,82] if parachute
                          else [143,136,129,122,115]))
    levels = [*range(860,619,-10),*range(615,389,-5),*range(380,209,-10),
              *range(205,149,-5),*lower_levels]
    for sign in (1,-1):
        loop = np.r_[loops[-1][sign*np.arange(31)],arch]
        saddle = np.asarray(points)[loop]
        # The original body runs through 80 samples per leg. A free trouser
        # leg uses 40, doubling its row density near the hinge and turn-up.
        stations = np.flatnonzero((abs(form.p[:,1]-700)<.001) & (sign*form.p[:,0]>0))
        assert len(stations)==80 and stations[-1]-stations[0]==79
        first = stations[0]
        def tube(h):
            x,r,a,b = sample(leg_table,h)
            return np.column_stack((sign*(x+s*r),np.full_like(s,h),.5*(a+b)+.5*(b-a)*c))
        for h in levels:
            if h < hem_height:
                break
            if h >= 150:
                offset = (700-h)//5
            elif h >= 94:
                offset = 110+(150-h)//7
            else:
                offset = min(120, 118+(94-h)//6)
            row = cut.row(first+80*offset+np.arange(0,80,2))
            cut.sew(loop,row,reverse=sign>0)
            loop = row
            p = tube(h)
            p += ramp(h,705,870)*(saddle-tube(870))
            # Bias the breaks towards the outer knee and above the heel.
            # Keep inner-leg ease inside its own half of the pattern.
            outside = ramp(s,-.85,.55)
            if denim:
                # Heavyweight 14oz straight street denim: crisp sculptural silhouette with subtle
                # smooth shoe-stack drape above the sneaker vamp and gentle rear-knee ease.
                fold = 1.6*bell(h,136-8*s,28) + 0.7*bell(h,204+8*s,36)
                fold += 0.6*bell(h,482,40)*ramp(-c,-.15,.80)
                fold += (0.45*np.sin(4*theta+h*.002)+0.25*np.cos(6*theta-h*.003))*ramp(h,115,205)*(1-ramp(h,680,820))
                p[:,0] += sign*s*fold*outside
                p[:,2] += c*fold
                hem_blend = 1-ramp(h,hem_height,170)
                front_lift = 14.0*ramp(c,.12,.88)
                back_drop = -4.5*ramp(-c,.15,.85)
                p[:,1] += (front_lift + back_drop + 1.8*s)*hem_blend
            elif parachute:
                # Wide relaxed parachute silhouette with smooth gentle knee ease & soft shoe-stack fullness
                # (zero harsh static crease cliffs in standing poses while staying roomy in deep bends).
                front_knee = ramp(c,-.35,.72)
                fold = 1.6*bell(h,140-10*s,30) + 0.8*bell(h,210+10*s,38)
                fold += 1.4*bell(h,496,54)*front_knee + 0.7*bell(h,570,44)*outside
                fold += (0.55*np.sin(4*theta+h*.002)+0.30*np.cos(6*theta-h*.003))*ramp(h,110,200)*(1-ramp(h,690,835))
                p[:,0] += sign*s*fold*outside
                p[:,2] += c*fold
                # Front of the wide open hem gently breaks higher above the sneaker vamp/laces,
                # while the sides and back drape cleanly lower down over the heel collar (never hitting y=0).
                hem_blend = 1-ramp(h,hem_height,172)
                front_lift = 15.0*ramp(c,.10,.88)
                back_drop = -5.0*ramp(-c,.15,.85)
                p[:,1] += (front_lift + back_drop + 2.0*s)*hem_blend
            else:
                # Clean tailored relaxed athletic drape: subtle natural cuff fullness & smooth front-knee
                # ease without harsh static diagonal knee trenches or sharp ankle pinch creases.
                fold = 1.4*bell(h,168-10*s,28) + 0.7*bell(h,228+10*s,36)
                fold += 0.85*bell(h,488,48)*ramp(c,-.45,.75)
                fold += (0.5*np.sin(4*theta+h*.002)+0.3*np.cos(6*theta-h*.003))*ramp(h,140,215)*(1-ramp(h,670,820))
                p[:,0] += sign*s*fold*outside
                p[:,2] += c*fold
                if shorts:
                    # Let the opening skim past the quadriceps. A shallow curve
                    # lifts the outseam and a small ridge backs the folded tape.
                    flare = 1-ramp(h,hem_height,718)
                    tape = bell(h,hem_height+10,8)
                    p[:,0] += sign*s*outside*(8*flare+1.8*tape)
                    p[:,2] += c*((6+2*c)*flare+1.8*tape)
                    p[:,1] += (11*outside-4*c+4*bell(s,1,.18))*flare
                else:
                    p[:,1] += (2.5*s+3*c)*(1-ramp(h,115,170))
            points.extend(p)
        hems.append(loop)

    p = np.asarray(points)
    ids = np.asarray(cut.ids)
    # Relax the seat's two poles without flattening the front creases.
    edges = np.asarray(cut.faces)
    a,b = np.unique(np.sort(np.vstack([edges[:,[k,(k+1)%3]] for k in range(3)]),axis=1),axis=0).T
    degree = np.bincount(a,minlength=len(p))+np.bincount(b,minlength=len(p))
    mix = .55*bell(p[:,1],826,62)*bell(p[:,0],0,53)
    for _ in range(10):
        total = np.zeros_like(p)
        np.add.at(total,a,p[b])
        np.add.at(total,b,p[a])
        p += (total/degree[:,None]-p)*mix[:,None]
    x,y,z = p.T
    # Two distances from the sewn edges, and the coordinates of the tailoring panel.
    finish = np.column_stack((1030-form.p[ids,1],form.p[ids,1]-hem_height))
    bind = finish.min(axis=1)<7
    if denim:
        # Full signed rest (x, y, z) for asymmetric 5-pocket coin pocket, J-stitch fly, back V-yoke & patch pockets!
        tailoring = p
    else:
        if shorts:
            seam = z-9+6*bell(y,627,87)
        elif parachute:
            # Clean straight architectural outer side seam tracking the relaxed ballooning leg centerline.
            seam = z+6-12*ramp(y,180,680)+10*bell(y,495,180)
        else:
            seam = z+13-22*ramp(y,265,633)+20*bell(y,490,197)
        tailoring = np.column_stack((seam, y, abs(x)))
    follow = ramp(y,725,898)*(.46+.54*ramp(y,842,985))
    # Lifting the forefoot gathers fabric above the tongue, and vice versa.
    if wide_long:
        cuff = (ramp(z,-26,38)*26-ramp(-z,12,68)*16)*(1-ramp(y,hem_height+4,185))/form.scale
    else:
        cuff = (ramp(z,-21,32)*32-ramp(-z,9,58)*19)*(1-ramp(y,116,192))/form.scale
    name = 'loose-shorts' if shorts else ('baggy-denim' if denim else ('parachute-pants' if parachute else 'loose-pants'))
    cut.export(name,p,follow,cuff,finish,bind,[loops[0],*hems],_TAILORING=tailoring*.001)


def jumpsuit(form, name='jumpsuit'):
    """Seamless one-piece athletic martial-arts training jumpsuit (iconic Bruce Lee silhouette):
    low stand-up zip collar, sleek fitted torso/sleeves/legs with zero waist seam, ribbed cuffs
    at wrists & ankles, and 1:1 soft-tissue tracking across hips, knees, elbows & shoulders."""
    cut = Pattern(form)
    # Continuous trunk from hip-crotch join (y=870) up to chest (y=1270), dense 5 mm near hips/waist.
    hip_row = row = cut.row(form.trunk(870))
    for y in [*range(875, 1025, 5), *range(1030, 1271, 10)]:
        new = cut.row(form.trunk(y))
        cut.sew(row, new)
        row = new

    # Front & back chest panels (identical manifold join to fitted_top).
    panels = []
    start = form.upper + 21*120
    for panel in range(2):
        step = np.arange(-9, 10)
        seam = [row[30 - step if panel else step]]
        for k in range(1, 14, 2):
            edge = cut.row(start + 37*k + np.arange(0, 37, 2))
            cut.sew(seam[-1], edge, reverse=bool(panel), closed=False)
            seam.append(edge)
        panels.append(np.asarray(seam))
        start += 14*37
    front, back = panels

    # Full-length fitted sleeves to the wrist cuff.
    caps, sleeves = [], []
    for side, k in [(1, -1), (-1, 0)]:
        cap = np.r_[front[-1, k], cut.row(start + np.arange(1, 11, 2)), back[-1, k]]
        caps.append(cap)
        loop = np.r_[cap[3::-1], front[-2::-1, k], row[side*np.arange(10, 21)],
                     back[:-1, k], cap[-1:3:-1]]
        start += 11
        for j in range(1, 20, 2):
            nxt = cut.row(start + j*64 + np.arange(0, 64, 2))
            cut.sew(loop, nxt, reverse=side < 0)
            loop = nxt
        start += 20*64
        for anchors in sleeve_stations(form, side, True):
            nxt = cut.row(anchors)
            cut.sew(loop, nxt, reverse=side < 0)
            loop = nxt
        sleeves.append(loop)

    # Neck yoke + 4 sleek low stand-collar rings anchored to ring j=6 so head turns glide freely.
    collar = np.r_[front[-1, :-1], caps[0][:-1], back[-1, :0:-1], caps[1][:0:-1]]
    neck = [collar]
    for j in range(7):
        loop = cut.row(start + j*96 + np.arange(0, 96, 2))
        cut.sew(neck[-1], loop)
        neck.append(loop)
    stand_anchors = start + 6*96 + np.arange(0, 96, 2)
    stand_rows = []
    for _ in range(4):
        loop = cut.row(stand_anchors)
        cut.sew(neck[-1], loop)
        neck.append(loop)
        stand_rows.append(loop)

    # Single continuous crotch arch + sleek fitted legs straight down to ribbed ankle cuff (y=115 mm).
    arch = cut.row(7200 + np.arange(1, 19, 2))
    hem_height = 115
    leg_levels = [*range(860, 619, -10), *range(615, 389, -5), *range(380, 209, -10),
                  *range(205, 149, -5), 143, 136, 129, 122, 115]
    hems, leg_rows = [], []
    for sign in (1, -1):
        loop = np.r_[hip_row[sign*np.arange(31)], arch]
        stations = np.flatnonzero((abs(form.p[:, 1] - 700) < .001) & (sign*form.p[:, 0] > 0))
        assert len(stations) == 80 and stations[-1] - stations[0] == 79
        first = stations[0]
        for h in leg_levels:
            offset = (700 - h)//5 if h >= 150 else 110 + (150 - h)//7
            leg_row = cut.row(first + 80*offset + np.arange(0, 80, 2))
            cut.sew(loop, leg_row, reverse=sign > 0)
            loop = leg_row
            leg_rows.append((sign, leg_row))
        hems.append(loop)

    ids = np.asarray(cut.ids)
    body = form.p[ids]
    bn = form.normal[ids]
    x, y, z = body.T
    ax = abs(x)
    leg_side = np.zeros(len(ids))
    for sign, leg_row in leg_rows:
        leg_side[leg_row] = sign

    # Athletic stretch-jersey ease: sleek body-hugging contour without vacuum-sealed skin creases.
    torso_mask = (1 - ramp(ax, 195, 240)) * ramp(y, 840, 960)
    sleeve_mask = ramp(ax, 225, 265) * ramp(y, 1240, 1310)
    leg_mask = 1 - ramp(y, 830, 910)

    slack = np.full(len(ids), 5.2)
    # Bridge sternum, upper-spine & lumbar hollows cleanly on torso.
    slack += 3.6*bell(x, 0, 38)*bell(y, 1295, 115)*ramp(z, 10, 68)
    slack += 3.2*bell(x, 0, 44)*bell(y, 1270, 110)*ramp(-z, 10, 65)
    slack += 3.0*bell(x, 0, 46)*bell(y, 1055, 95)*ramp(-z, 12, 65)
    slack += 1.8*bell(y, 1070, 85)*torso_mask
    # Glute ease for athletic contour during splits & high kicks.
    slack += 2.2*bell(y, 865, 55)*ramp(-z, 15, 75)*(1 - ramp(ax, 55, 105))
    # Sleek tapered track legs: slight athletic ease on thigh/calf + gentle rear-shin bridge,
    # tapering into a crisp ribbed ankle cuff right above the sneakers.
    ankle_taper = 1 - ramp(y, 115, 168)
    slack += (1.2*bell(y, 640, 145) + 2.2*bell(y, 285, 110)*ramp(-z, 5, 58) - 1.6*ankle_taper) * leg_mask
    slack += 0.45*bell(y, 130, 12) * leg_mask
    # Sleek fitted sleeves tapering cleanly to a ribbed wrist cuff.
    cuff_taper = ramp(ax, 555, 626)
    slack += (0.8*bell(ax, 446, 38)*(1 - ramp(z, -48, -14)) - 2.2*cuff_taper) * sleeve_mask
    slack += 0.45*bell(ax, 604, 12) * sleeve_mask
    # Crisp subtle vertical center-front zipper channel (runs from stand collar down past waist).
    front_zip = bell(x, 0, 9.5)*ramp(z, 25, 68)*ramp(y, 925, 960)*(1 - ramp(y, 1435, 1465))
    slack -= 1.8*front_zip

    # Smooth yoke ease before rising into the sleek athletic stand-up collar.
    neck_arr = np.asarray(neck[:8])
    slack[neck_arr] = np.array([5.4, 5.4, 5.5, 5.7, 6.0, 6.4, 6.8, 6.6])[:, None]

    # Non-crossing athletic crotch gusset: on inner thighs where the body's left/right gap
    # is narrower than cloth ease, cap inward-X offset so legs never cross x=0 or fold the
    # crotch arch inside-out, redirecting the blocked ease smoothly downward into the gusset.
    disp = bn * slack[:, None]
    inward = np.maximum(0.0, -leg_side * disp[:, 0]) * (1 - ramp(y, 855, 895))
    min_x = 0.72 * ax
    avail_x = np.maximum(0.0, ax - min_x)
    excess = np.maximum(0.0, inward - avail_x)
    disp[:, 0] += leg_side * excess
    crotch_bell = bell(y, 812, 58) * bell(ax, 0, 52)
    disp[:, 1] -= excess * 0.95 + 7.5 * crotch_bell
    p = body + disp
    p[arch, 0] = 0.0

    # Relax the crotch saddle smoothly while preserving x=0 symmetry on the arch and
    # keeping left/right inner-thigh rows strictly on their own side of the midline.
    edges = np.asarray(cut.faces)
    a, b = np.unique(np.sort(np.vstack([edges[:, [k, (k + 1) % 3]] for k in range(3)]), axis=1), axis=0).T
    degree = np.bincount(a, minlength=len(p)) + np.bincount(b, minlength=len(p))
    relax_mix = 0.45 * bell(body[:, 1], 818, 56) * bell(body[:, 0], 0, 52)
    for _ in range(10):
        total = np.zeros_like(p)
        np.add.at(total, a, p[b])
        np.add.at(total, b, p[a])
        p += (total/degree[:, None] - p) * relax_mix[:, None]
        p[arch, 0] = 0.0
        viol = (leg_side != 0) & (leg_side * p[:, 0] < min_x)
        p[viol, 0] = leg_side[viol] * min_x[viol]
    # Keep front/back/bottom pelvis cleanly outside the body without pushing inner thighs across x=0.
    safe_n = bn.copy()
    in_cleft = (leg_side != 0) & (leg_side * safe_n[:, 0] < 0) & (y < 895)
    safe_n[in_cleft, 0] *= ramp(ax[in_cleft], 10.0, 22.0)
    yz_norm = np.linalg.norm(safe_n, axis=1)
    valid = yz_norm > 0.25
    safe_n[valid] /= yz_norm[valid, None]
    clearance = np.sum((p - body) * safe_n, axis=1)
    need = np.maximum(0.0, 3.8 - clearance) * (relax_mix > 0.01) * valid
    p += safe_n * need[:, None]
    p[arch, 0] = 0.0
    viol = (leg_side != 0) & (leg_side * p[:, 0] < min_x)
    p[viol, 0] = leg_side[viol] * min_x[viol]

    # Sculpt 4 sleek low athletic stand-collar rings (rising to ~1462 mm front, ~1474 mm sides/back).
    base_ring = p[neck[7]].copy()
    ang = np.arctan2(base_ring[:, 0], base_ring[:, 2])
    cs, sn = np.cos(ang), np.sin(ang)
    front_fac = ramp(cs, -0.15, 0.90)
    collar_base_y = base_ring[:, 1]
    c_rx, c_zf, c_zb = 72.5, 68.5, -63.5
    oval_x = c_rx * sn
    oval_z = 0.5*(c_zf + c_zb) + 0.5*(c_zf - c_zb) * cs
    rad = np.column_stack((oval_x/c_rx, np.zeros_like(oval_x), (oval_z - 2.5)/66.0))
    rad /= np.linalg.norm(rad, axis=1)[:, None]
    zip_dip = 1.6*np.exp(-(oval_x/9.5)**2)*ramp(cs, 0.35, 0.95)
    stand_spec = [
        (0.22,  4.0, -1.0),
        (0.55, 12.5,  1.2),
        (0.84, 21.5,  1.0),
        (1.00, 28.5, -0.8),
    ]
    for loop, (blend_oval, dy, puff) in zip(stand_rows, stand_spec):
        rise_scale = 1.0 - 0.16*front_fac
        tx = (1.0 - blend_oval)*base_ring[:, 0] + blend_oval*oval_x
        tz = (1.0 - blend_oval)*base_ring[:, 2] + blend_oval*oval_z
        ty = collar_base_y + dy*rise_scale
        p[loop] = np.column_stack((tx, ty, tz)) + rad*(puff - zip_dip)[:, None]

    # Square off wrist cuffs cleanly at ax = 628 mm & ankle cuffs cleanly at y = 115 mm.
    end = 628.0
    p[:, 0] += np.sign(x)*(end - ax)*ramp(ax, 618, 626)*sleeve_mask
    p[:, 1] += (hem_height - p[:, 1])*(1 - ramp(y, 115, 124))*leg_mask

    # Measure edge distances from collar rim (col 0) and wrist/ankle cuffs (col 1).
    distance = np.full(len(ids), 80.0)
    distance[neck[-1]] = 0.0
    for u, v in zip(neck[-2::-1], neck[:0:-1]):
        distance[u] = distance[v] + np.linalg.norm(p[u] - p[v], axis=1)
    cuff_edge = np.minimum(np.where(ax > 250, end - abs(p[:, 0]), 80.0), np.where(y < 400, p[:, 1] - hem_height, 80.0))
    finish = np.column_stack((distance, cuff_edge))
    bind = np.minimum(distance, cuff_edge) < 8.5

    # Underarm fold compression so snug sleeves never clip side ribs when arms rest down.
    fold = ramp(ax, 85, 128)*ramp(y, 1065, 1150)*(1 - ramp(y, 1320, 1365))
    fold *= 1 - ramp(abs(z + 6), 28, 66)
    fold *= 1 - ramp(ax, 325, 375)

    cut.export(name, p, np.ones(len(ids)), 0.88*fold, finish, bind, [neck[-1], *sleeves, *hems],
               _TAILORING=p*.001)


if __name__ == '__main__':
    import sys
    targets = set(sys.argv[1:])
    dummy = Form()
    builders = [
        ('fitted-tee', lambda: fitted_top(dummy, 'fitted-tee')),
        ('fitted-tank', lambda: fitted_top(dummy, 'fitted-tank')),
        ('fitted-long', lambda: fitted_top(dummy, 'fitted-long')),
        ('puffer-jacket', lambda: puffer_jacket(dummy)),
        ('oversized-long', lambda: oversized_long(dummy)),
        ('jumpsuit', lambda: jumpsuit(dummy)),
        ('loose-pants', lambda: loose_pants(dummy)),
        ('loose-shorts', lambda: loose_pants(dummy, shorts=True)),
        ('parachute-pants', lambda: loose_pants(dummy, parachute=True)),
        ('baggy-denim', lambda: loose_pants(dummy, denim=True)),
    ]
    for bid, fn in builders:
        if not targets or bid in targets:
            fn()
