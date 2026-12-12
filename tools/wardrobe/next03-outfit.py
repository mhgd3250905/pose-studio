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
        slot = 'top' if name.startswith('fitted-') else 'bottom'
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
            radius = 1.25 if slot=='top' else 1.9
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
        d.update(asset={'version':'2.0','generator':'Pose Studio / Next 03'},
                 buffers=[{}], extras={'wardrobe':{'id':name, 'slot':slot, 'fit':'next3'}})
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
        # Shape the outside of the elbow and taper to a knitted wrist.
        slack += 1.2*bell(ax,446,39)*(1-ramp(z,-48,-14))
        slack -= 3.7*ramp(ax,550,609)
        slack += (1.8*bell(ax,573+.21*z,9)-1.2*bell(ax,587+.16*z,8)
                  + 1.5*bell(ax,600+.04*z,5))
    else:
        slack += ramp(ax,200,276)*1.6*bell(ax,309,9)
    slack += 1.6*bell(y,985,7)
    slack += (3*bell(y,1045+z*.25,14)-1.4*bell(y,1068+z*.27,11))*ramp(ax,45,100)
    slack += 1.9*bell(y,1032-.14*x,12)*ramp(z,5,75)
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

# Height, crease line, half width, back, front. The trouser block deliberately
# spans the hollow behind the shin instead of following the calf contour.
LEG = [
    (115,85,56,-71,49), (133,85,57,-72,52), (159,85,65,-81,63),
    (197,86,69,-85,71), (250,87,70,-91,69), (360,88,74,-98,69),
    (455,88,76,-88,80), (510,88,78,-80,91), (585,89,81,-79,97),
    (685,91,86,-81,106), (760,92,89,-85,110), (870,92,90,-98,111)]
SEAT = [
    (870,177,-101,114), (905,168,-102,113), (940,151,-99,111),
    (970,140,-89,110), (990,133,-83,107), (1005,129,-80,104),
    (1025,124,-78,102), (1030,122,-77,100)]


def loose_pants(form, *, shorts=False):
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
        # Slightly raised back rise, fullness released into two front pleats.
        rise = ramp(h,920,1030)
        y = h - 6*rise*np.cos(phi) - 18*(1-ramp(h,870,950))
        z += 3*bell(abs(x),64,19)*ramp(z,15,90)*bell(h,927,72)
        z -= 6*bell(abs(x),67,54)*ramp(-z,29,78)*bell(h,902,66)
        points.extend(np.column_stack((x,y,z)))

    # A single curved inseam joins both half-seats. Do not stack closed
    # tubes at the crotch. Keep the waistband and both hems independently open.
    u = np.arange(1,10)/10
    arch = cut.row(7200+np.arange(1,19,2))
    points.extend(np.column_stack((u*0,852-70*np.sin(np.pi*u),6.5-107.5*np.cos(np.pi*u))))
    theta = (np.arange(40)-5)*np.pi/20
    s,c = np.sin(theta),np.cos(theta)
    hems = []
    hem_height = 600 if shorts else 115
    levels = [*range(860,619,-10),*range(615,389,-5),*range(380,209,-10),
              *range(205,149,-5),143,136,129,122,115]
    for sign in (1,-1):
        loop = np.r_[loops[-1][sign*np.arange(31)],arch]
        saddle = np.asarray(points)[loop]
        # The original body runs through 80 samples per leg. A free trouser
        # leg uses 40, doubling its row density near the hinge and turn-up.
        stations = np.flatnonzero((abs(form.p[:,1]-700)<.001) & (sign*form.p[:,0]>0))
        assert len(stations)==80 and stations[-1]-stations[0]==79
        first = stations[0]
        def tube(h):
            x,r,a,b = sample(LEG,h)
            return np.column_stack((sign*(x+s*r),np.full_like(s,h),.5*(a+b)+.5*(b-a)*c))
        for h in levels:
            if h < hem_height:
                break
            offset = (700-h)//5 if h>=150 else 110+(150-h)//7
            row = cut.row(first+80*offset+np.arange(0,80,2))
            cut.sew(loop,row,reverse=sign>0)
            loop = row
            p = tube(h)
            p += ramp(h,705,870)*(saddle-tube(870))
            # Bias the breaks towards the outer knee and above the heel.
            # Keep inner-leg ease inside its own half of the pattern.
            outside = ramp(s,-.85,.55)
            fold = (5*bell(h,165-24*s,15)-3*bell(h,188-24*s,13)
                    + 3.5*bell(h,222+19*s,22)-2*bell(h,249+17*s,21))
            fold += (4*bell(h,469+30*s,25)-3*bell(h,437+30*s,19))*ramp(c,-.6,.72)
            fold += 3*bell(h,540-23*s,26)*outside
            fold += (2.6*np.sin(5*theta+h*.003)+1.7*np.cos(8*theta-h*.005))*ramp(h,130,205)*(1-ramp(h,670,820))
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
    # Two distances from the sewn edges, and the coordinates of the piping.
    finish = np.column_stack((1030-form.p[ids,1],form.p[ids,1]-hem_height))
    bind = finish.min(axis=1)<7
    seam = z-9+6*bell(y,627,87) if shorts else z+13-22*ramp(y,265,633)+20*bell(y,490,197)
    tailoring = np.column_stack((seam, y, abs(x)))
    follow = ramp(y,725,898)*(.46+.54*ramp(y,842,985))
    # Lifting the forefoot gathers fabric above the tongue, and vice versa.
    cuff = (ramp(z,-21,32)*32-ramp(-z,9,58)*19)*(1-ramp(y,116,192))/form.scale
    name = 'loose-shorts' if shorts else 'loose-pants'
    cut.export(name,p,follow,cuff,finish,bind,[loops[0],*hems],_TAILORING=tailoring*.001)


if __name__ == '__main__':
    dummy = Form()
    for style in ['fitted-tee','fitted-tank','fitted-long']:
        fitted_top(dummy, style)
    loose_pants(dummy)
    loose_pants(dummy, shorts=True)
