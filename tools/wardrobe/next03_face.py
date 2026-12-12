"""Next 03. A continuous cartoon face in the original hair and neck sockets."""
import numpy as np
from mathutils import Vector, geometry
from next_surface import bell, ramp, section_boundary


# Bicubic control net in mm. Rows run from under the chin to the forehead,
# columns from the midline across the cheek. Slightly tilt the design plane
# so the front and underside of the chin can share one smooth profile.
# v = y + .4*(z-120), v0 = 1460, dx = dv = 10 mm.
SECTIONS = np.array([
    [70, 68, 64, 57, 48, 39, 24,  6],
    [79, 78, 73, 65, 55, 44, 28, 10],
    [99, 97, 92, 81, 67, 52, 33, 14],
    [113,112,107, 97, 83, 64, 41, 20],
    [120,119,115,107, 95, 78, 53, 26],
    [123,122,119,112,101, 87, 67, 33],
    [125,124,121,115,106, 94, 76, 40],
    [126,125,122,117,110, 99, 83, 53],
    [126,125,123,118,112,102, 88, 61],
    [126,125,123,119,113,105, 92, 67],
    [126,125,123,120,114,106, 94, 72],
    [125,125,123,120,114,106, 95, 74],
    [125,124,122,119,114,106, 95, 74],
    [124,123,121,118,113,105, 94, 73],
    [123,122,120,117,112,104, 93, 72],
    [123,122,120,117,112,104, 93, 70],
    [123,122,120,117,112,105, 93, 69],
    [123,122,120,117,112,104, 91, 67],
    [122,121,119,116,111,101, 86, 62],
    [120,119,117,113,107, 96, 79, 50],
    [117,116,114,109,101, 90, 70, 42],
    [112,111,108,103, 95, 81, 61, 34],
    [106,105,102, 95, 84, 70, 50, 24],
],dtype=float)


def basis(u):
    i = np.floor(u).astype(int)
    t = u-i
    weights = np.stack(((1-t)**3, 4-6*t*t+3*t**3, 1+3*t+3*t*t-3*t**3, t**3), axis=1)/6
    return i[:,None]+np.arange(-1,3), weights


def profile(x, v):
    col, a = basis(abs(x)/10)
    row, b = basis((v-1460)/10)
    grid = SECTIONS[np.clip(row,0,len(SECTIONS)-1)[:,:,None],np.minimum(abs(col),7)[:,None,:]]
    z = np.einsum('nij,ni,nj->n', grid, b, a)
    # A single low, rounded bridge. No underlying eye socket or mouth cavity.
    z += 1.4*bell(abs(x),37,18)*bell(v,1564,29)
    z -= 2.0*bell(x,0,24)*bell(v,1505,15)
    return z + bell(x,0,14)*(5.9*bell(v,1576,15)+1.8*bell(v,1590,25))


def retile(uv, triangles, ids):
    """Fit a staggered lattice to a single closed rim, reusing the old
    interior IDs. Only rigid head vertices can change their neighbours."""
    border = section_boundary(triangles)
    rim, degree = np.unique(border, return_counts=True)
    assert (degree==2).all()
    n = len(rim)
    edges = np.searchsorted(rim,border)
    outline = uv[rim]
    x0, y0 = outline.min(axis=0)
    x1, y1 = outline.max(axis=0)
    step = np.sqrt((x1-x0)*(y1-y0)/len(ids))*.99
    i,j = np.meshgrid(np.arange((x1-x0)/step),np.arange((y1-y0)/(.866*step)))
    x = x0+(i.ravel()+.5*(j.ravel()%2))*step
    y = y0+j.ravel()*.866*step
    inside = np.zeros(len(x),bool)
    dist = np.full(len(x),np.inf)
    for (u,v),(r,s) in outline[edges]:
        if s!=v:
            inside ^= ((y>v)!=(y>s)) & (x < u+(r-u)*(y-v)/(s-v))
        dx,dy = r-u,s-v
        t = np.clip(((x-u)*dx+(y-v)*dy)/(dx*dx+dy*dy),0,1)
        dist = np.minimum(dist, (x-u-t*dx)**2+(y-v-t*dy)**2)
    keep = np.argsort(np.where(inside,dist,-1))[-len(ids):]
    assert inside[keep].all() and dist[keep].min()>.25
    uv[ids] = np.column_stack([x[keep],y[keep]])
    order = np.r_[rim,ids]
    pts = [Vector(pair) for pair in uv[order]]
    points,_,faces,source,_,_ = geometry.delaunay_2d_cdt(pts,edges.tolist(),[],1,1.e-5)
    assert len(points)==len(order) and all(len(a)==1 for a in source)
    tri = order[np.array(source).ravel()[faces]]
    assert len(tri)==len(triangles) and len(np.unique(tri))==n+len(ids)
    assert np.array_equal(section_boundary(tri),border)
    a,b,c = uv[tri].transpose(1,0,2)
    assert np.all((b[:,0]-a[:,0])*(c[:,1]-a[:,1]) > (c[:,0]-a[:,0])*(b[:,1]-a[:,1]))
    return tri


def fair_jaw(p,tri):
    """Round the underside and outer jaw without moving the socket ring."""
    x,y,z = p.T*1000
    contour = 1-ramp(y,1504,1532)+ramp(y,1504,1532)*ramp(abs(x),34,57)*(1-ramp(y,1534,1598))
    weight = ramp(y,1474,1490)*ramp(z,23,48)*(1-ramp(abs(x),66,75))*contour
    # Blender shares the first ring's normals with the torso. Protect
    # its entire triangle fan, not only the seam positions.
    rim = np.unique(section_boundary(tri))
    weight[tri[np.isin(tri,rim).any(axis=1)]] = 0
    a,b = np.vstack([tri[:,[0,1]],tri[:,[1,2]],tri[:,[2,0]]]).T
    inverse = 1/np.maximum(.001,np.linalg.norm(p[a]-p[b],axis=1))
    sums = np.bincount(a,weights=inverse)
    for _ in range(7):
        near = np.stack([np.bincount(a,weights=r[b]*inverse) for r in p.T],axis=1)
        p += .40*weight[:,None]*(near/sums[:,None]-p)


def sculpt_face(head, names):
    xyz = head['points']*1000
    x,y,z = xyz.T
    uv = np.column_stack([x, y+.4*(z-120)])
    tri = head['tris']
    u,v = uv[tri].mean(axis=1).T
    mask = (abs(u)<54)&(v>1508)&(v<1637)&(z[tri].mean(axis=1)>75)
    ids = np.setdiff1d(np.unique(tri[mask]),np.unique(tri[~mask]))
    assert np.all(head['weights'][ids,0]==1) and np.all(head['joints'][ids,0]==names.index('head'))
    tri[mask] = retile(uv,tri[mask],ids)
    u,v = uv.T
    blend = (1-ramp(abs(u),56,69))*ramp(z,48,76)*ramp(v,1472,1504)*(1-ramp(v,1639,1668))
    blend *= 1-ramp(y,1648,1668)
    blend[ids] = 1
    front = z + blend*(profile(u,v)-z)
    changed = blend>0
    head['points'][changed] = np.column_stack([u,v-.4*(front-120),front])[changed]*.001
    fair_jaw(head['points'],tri)
    print('NEXT 03 FACE',len(ids),'retiled vertices,',changed.sum(),'sculpted vertices')
