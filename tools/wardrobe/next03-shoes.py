"""Generate the original Next 03 low-top in mm. Run python tools/wardrobe/next03-shoes.py.

One half-last drives the uppers, the rubber, and the detailing. Build the
other shoe by reflecting the last, including the medial cut and toe sweep.
Only the armature and its bind transform come from the Next 03 GLB.
"""
from pathlib import Path
import runpy

import numpy as np

from next_surface import bell, ramp

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]/'site/model/wardrobe'
Model = runpy.run_path(str(HERE/'pack-body.py'))['Model']
COUNT = 80
ANGLES = np.arange(COUNT) * (2*np.pi/COUNT)


def xyz(x, y, z):
    return np.stack(np.broadcast_arrays(x, y, z), axis=-1)


def unit(v):
    return v / np.linalg.norm(v, axis=-1, keepdims=True)


class Pieces:
    """One batch per material, including separate stitched panels."""

    def __init__(self, name, color):
        self.name, self.color = name, color
        self.points, self.triangles = [], []

    def strip(self, points, loop=False, reverse=False):
        rows, cols, _ = points.shape
        idx = len(self.points) + np.arange(rows*cols).reshape(rows, cols)
        self.points.extend(points.reshape(-1, 3))
        if loop:
            idx = np.column_stack([idx,idx[:,0]])
        a,b,c,d = idx[:-1,:-1],idx[:-1,1:],idx[1:,1:],idx[1:,:-1]
        for tri in [(a,b,c),(c,d,a)]:
            self.triangles.extend(np.stack(tri[::-1] if reverse else tri, axis=-1).reshape(-1,3))
        return idx[:,:cols]

    def both(self):
        left = np.asarray(self.points)
        f = np.asarray(self.triangles)
        p = np.vstack([left,left*[-1,1,1]])
        faces = np.vstack([f,f[:,::-1]+len(left)])
        a,b,c = p[faces].transpose(1,0,2)
        n = np.cross(b-a,c-a)
        assert np.linalg.norm(n,axis=1).min() > .001
        normal = np.zeros_like(p)
        for ids in faces.T:
            np.add.at(normal,ids,n)
        return p, faces, unit(normal)


# Width, heel, toe, side height, tongue rise, heel rise. The front of
# the collar rises well above the two cut-outs for the malleoli.
SECTIONS = np.array([
    [49,-64,203,22,  0, 2],
    [50,-65,199,33,  1, 2],
    [50,-65,188,43,  4, 3],
    [48,-65,169,51,  8, 4],
    [46,-64,137,57,  9, 5],
    [44,-63,109,64,  9, 5],
    [42,-62, 86,70, 11, 6],
    [40,-61, 66,76, 15, 8],
    [39,-60, 52,82, 20, 9],
    [39,-59, 43,89, 23,11],
    [38,-57, 37,94, 23,12],
    [35,-55, 33,96, 22,12],
    [31,-52, 29,94, 21,11],
    [29,-50, 27,89, 18,10],
    [29,-48, 26,77, 10, 5],
    [27,-44, 24,65,  1, 2],
], dtype=float)


def contour(a, w, rear, tip, sole=False):
    s,c = np.sin(a),np.cos(a)
    z = rear + (tip-rear)*(.5+.5*c)
    heel = 1-ramp(z,-30,65)
    medial = ramp(-s,-.15,.75)
    instep = bell(z,39,48)
    toe = ramp(z,40,158)
    x = 83 - 10*toe + s*w*(1+.40*c*c)*(
        1-.10*heel+.08*toe-instep*(.045+.095*medial)*(1 if sole else ramp(tip,90,178)))
    return x,z


def rocker(z):
    return 9*ramp(z,148,211)+3*ramp(-z,35,72)


def last(a, t):
    """Continuous interpolated upper, evaluated also for applique patterns."""
    t = np.asarray(t)
    k = np.floor(t).astype(int).clip(0,len(SECTIONS)-2)
    q = (t-k)[...,None]
    p0,p1 = SECTIONS[k],SECTIONS[k+1]
    before = SECTIONS[np.maximum(k-1,0)]
    after = SECTIONS[np.minimum(k+2,len(SECTIONS)-1)]
    p = p0+(p1-p0)*q*q*(3-2*q)+.5*q*(1-q)*((p1-before)*(1-q)-(after-p0)*q)
    w,rear,tip,h,front,back = np.moveaxis(p,-1,0)
    x,z = contour(a,w,rear,tip)
    c = np.cos(a)
    y = h + front*np.maximum(0,c)**3+back*np.maximum(0,-c)**2
    y += rocker(z)*(1-ramp(t,0,4))
    return xyz(x,y,z)


def axes(a,t):
    tangent = last(a+.002,t)-last(a-.002,t)
    rise = last(a,t+.01)-last(a,t-.01)
    return unit(np.cross(tangent,rise))


def raised(a,t,height):
    return last(a,t)+axes(a,t)*np.asarray(height)[...,None]


def build():
    leather = Pieces('sneaker-upper',[.86,.82,.72])
    panels = Pieces('sneaker-trim',[.059,.097,.15])
    gum = Pieces('sneaker-sole',[.52,.28,.11])
    a = ANGLES
    # Cupsole with a flat contact patch. Run the underside grid across
    # the hinge rather than triangulating the outline as one rigid fan.
    def ring(w,rear,tip,h):
        x,z = contour(a,w,rear,tip,True)
        return xyz(x, h+rocker(z)+2.6*bell(z,32,28)*ramp(80-x,5,44), z)

    sole = np.array([ring(*r) for r in [
        (45,-60,199, .7), (49,-64,203,1), (51,-66,206,2.5),
        (52,-67,207,5), (52,-67,207,9), (51,-66,206,10.5)]])
    rows = gum.strip(sole,True)
    # Join each cross-section with the previous one, sharing all rim vertices.
    base_start = len(gum.triangles)
    prev = [rows[0,0]]
    for i in range(1,COUNT//2+1):
        start, end = rows[0,i],rows[0,-i]
        curr = [start]
        if start != end:
            for p in np.linspace(sole[0,i],sole[0,-i],9)[1:-1]:
                curr.append(len(gum.points))
                gum.points.append(p)
            curr.append(end)
        for j in range(max(len(prev),len(curr))-1):
            if len(prev)>1:
                gum.triangles.append((prev[j],prev[j+1],curr[min(j,len(curr)-1)]))
            if len(curr)>1:
                gum.triangles.append((curr[j],prev[min(j+1,len(prev)-1)],curr[j+1]))
        prev = curr

    # The tread must face down consistently. Mixed winding produces
    # zebra stripes in the screen-space outline pass on handstands.
    x,y,z = np.asarray(gum.points)[np.asarray(gum.triangles[base_start:])].transpose(1,0,2)
    assert np.all(np.cross(y-x,z-x)[:,1] < 0)

    foam = np.array([sole[-1], ring(52,-67,207,11.5),ring(52,-67,207,14),
                     ring(51.5,-66,206,21),ring(50.5,-65,205,23),last(a,0)])
    leather.strip(foam,True)
    # Fine foxing along the welt and a curved seam around the toe cap.
    panels.strip(np.array([ring(52.2,-66.8,206.6,h) for h in (17.8,19.2)]),True)
    s = np.linspace(-1,1,49)[None,:]
    panels.strip(raised(.62*s, 2.76+1.63*s*s+np.array([[-.039],[.039]]), .86))
    leather.strip(last(a,np.linspace(0,9,22)[:,None]),True)
    panels.strip(last(a,np.linspace(9,15,13)[:,None]),True)

    # Raised colour panels: a rounded rear counter, curved quarter panel,
    # two shaped eyestays, and the padded tongue.
    u = np.linspace(-1,1,19)[None,:]
    v = np.linspace(0,1,12)[:,None]
    panels.strip(raised(np.pi+u*(.91+.39*v), .18+v*(9.88-1.29*u**4), 1.5))
    leather.strip(raised(np.pi+.35*u, 6.5+u*u+(4.3-u*u)*v, 2.8))
    panels.strip(raised(.60*u, 4.2+v*(6.75-.8*u*u), 1.6))
    for side in [-1,1]:
        angle = np.linspace(0,1,26)[None,:]
        top = 4.45-2.16*np.sin(np.pi*angle)+4.45*ramp(angle,.23,1)
        bottom = 3.1-2.17*np.sin(np.pi*angle)+2.97*ramp(angle,.23,1)
        panels.strip(raised(side*(.69+1.48*angle+.18*(1-v)),
                            bottom+(top-bottom)*v, 1.8),reverse=side<0)
        # A lower inset leaves the heel foam free.
        panels.strip(raised(side*(1.20+1.15*angle+.14*(1-v)),
                            .23+(.46+1.3*angle)*v, 1.65), reverse=side<0)
        # The crescent widens at the last eyelet.
        panels.strip(raised(side*(.56+.15*u+.07*v),
                            3.9+.3*u*u+v*(5.9-.4*u*u), 2.),reverse=side<0)

    # Wide, flat laces. Each cross-section rolls down below the eyelet row.
    for i,t in enumerate([4.65,5.53,6.53,7.6,8.75]):
        s = np.linspace(-1,1,17)[:,None]
        ang = .59*s
        height = t + (-1)**i*.07*s
        normal = axes(ang,height)
        center = raised(ang,height,4.2-3*ramp(abs(s),.8,1))
        length = unit(np.gradient(center,axis=0))
        perp = unit(np.cross(normal,length))
        phi = np.arange(10)*np.pi/5
        lace = center + (1.7*np.cos(phi))[...,None]*normal+(3.6*np.sin(phi))[...,None]*perp
        leather.strip(lace, True, reverse=True)
    return leather,panels,gum


def export():
    model = Model((ROOT/'body-next3.glb').read_bytes())
    d = model.document
    for key in list(d):
        if key not in ('scene','scenes','nodes','skins','accessors','bufferViews'):
            del d[key]
    rig = d['skins'][0]
    bind_view = model.accessors[rig['inverseBindMatrices']]['bufferView']
    bind = np.frombuffer(model.old_data(model.views[bind_view]),'<f4')
    origin = (bind[12:15]+np.array(d['nodes'][rig['joints'][0]]['translation']))*1000
    scale = bind[0]*1000.
    rig['inverseBindMatrices'] = model.copy_accessor(rig['inverseBindMatrices'])
    names = [d['nodes'][i]['name'] for i in rig['joints']]
    for node in d['nodes']:
        if 'mesh' in node:
            node['name']='flow-shoes'
    d.update(asset={'version':'2.0','generator':'Pose Studio / Next 03'},
             buffers=[{}],materials=[],meshes=[{'name':'flow-shoes','primitives':[]}],
             extras={'wardrobe':{'id':'flow-shoes','fit':'next3','slot':'footwear'}})

    def attr(values,ct=5126,bounds=False):
        raw = np.asarray(values,dtype={5126:'<f4',5121:'u1',5123:'<u2'}[ct])
        assert np.isfinite(raw).all()
        extent = dict(min=raw.min(axis=0).tolist(),max=raw.max(axis=0).tolist()) if bounds else {}
        kind = 'SCALAR' if raw.ndim==1 else 'VEC'+str(raw.shape[1])
        return model.accessor(bufferView=model.view(raw.tobytes(),target=34963 if ct==5123 else 34962),
                              componentType=ct,type=kind,count=len(raw),**extent)

    for i,part in enumerate(build()):
        p,faces,n = part.both()
        x,y,z = p.T
        assert len(p)<65536 and np.min(abs(x))>10
        assert np.min(y)>.69
        # The tongue and padded rim travel part way with the tibia. The
        # leather flexes over a longer span than the thin sole to avoid
        # rolling the toe box through itself at a full toe support.
        radius = 46 + 46*ramp(y,19,59)
        toe = ramp(z,125-radius,125+radius)
        shin = ramp(y,33,118)*(1-ramp(z,12,101))*.56
        weights = np.column_stack((1-toe-shin,toe,shin,np.zeros(len(x))))
        assert weights.min()>=0 and np.allclose(weights.sum(axis=1),1)
        joints = np.zeros((len(p),4),dtype='u1')
        for side,mask in [('left',x>0),('right',x<0)]:
            joints[mask,:3] = [names.index(side+b) for b in ('Foot','Toe','Shin')]
        attrs = dict(POSITION=attr((p-origin)/scale,bounds=True),NORMAL=attr(n),
                     JOINTS_0=attr(joints,5121),WEIGHTS_0=attr(weights))
        d['materials'].append({'name':part.name,'doubleSided':True,'pbrMetallicRoughness':{
            'metallicFactor':0.,'roughnessFactor':.86,'baseColorFactor':part.color+[1.]}})
        d['meshes'][0]['primitives'].append(dict(attributes=attrs,indices=attr(faces.ravel(),5123),material=i))
        print(part.name,len(p),'vertices,',len(faces),'triangles,',p.min(axis=0),p.max(axis=0))

    target = ROOT/'next3/flow-shoes.glb'
    target.parent.mkdir(exist_ok=True)
    model.write(target)
    print(target,target.stat().st_size,'bytes')


if __name__ == '__main__':
    export()
