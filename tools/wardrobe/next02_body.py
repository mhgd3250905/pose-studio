"""Next 02. New torso and shoulder topology, between head and hand sockets.

All design sections are in mm. All GLB output and bindings are in metres.
Only attachment boundaries come from the old head and hands. No garment
outline or old upper-body triangle is used to construct the trunk or limbs.
"""
import numpy as np
from next_surface import bell, ramp, sample, section_boundary, append_lower, rig_core
from next02_limb import extend


# Height, half-width, back, front and squareness. The lower ribs are part
# of the same loft as the waist. Author the neutral spinal sweep directly.
CHEST = [
    (941,139,-89,101,0), (980,127,-79,101,.012),
    (1020,115,-72,95,.025), (1060,110,-71,92,.035),
    (1090,111,-71,94,.04), (1130,116,-73,99,.05),
    (1170,124,-76,104,.07), (1210,133,-81,108,.085),
    (1240,140,-85,110,.095), (1270,147,-89,111,.10)]


def chest_row(y, theta):
    w, rear, front, flat = sample(CHEST, y)
    s, c = np.sin(theta), np.cos(theta)
    x = w*s*(1+.32*flat*c*c)
    z = .5*(front+rear)+.5*(front-rear)*c*(1+flat*s*s)
    ab = bell(y,1110,83)*(2.1*bell(abs(x),40,25)-1.5*bell(x,0,15))
    pec = bell(y,1291,46)*(6.2*bell(abs(x),70,41)-3.2*bell(x,0,14))
    z += np.maximum(c,0)*(ab+pec)
    z += np.maximum(-c,0)*(4.5*bell(x,0,20)-2.9*bell(abs(x),56,41))
    return np.column_stack((x, np.full(len(theta),y), z))


def ordered(loop, points, axes):
    adj = {}
    for a,b in loop:
        adj.setdefault(a,[]).append(b)
        adj.setdefault(b,[]).append(a)
    assert all(len(e)==2 for e in adj.values())
    ids = [next(iter(adj))]
    for _ in range(1,len(adj)):
        ids.append(next(v for v in adj[ids[-1]] if v not in ids))
    angle = np.arctan2(points[ids,axes[0]],points[ids,axes[1]])
    if np.unwrap(angle)[-1] < np.unwrap(angle)[0]:
        ids.reverse()
        angle = angle[::-1]
    return np.roll(ids,-np.argmin(abs(angle)))


def head_socket(source):
    p, f = source['points'],source['tris']
    # Cut below the jaw, within the neck, above the shoulder weighting.
    kept, inverse = np.unique(f[(p[f,1]>=1.465).all(axis=1)],return_inverse=True)
    tris = inverse.reshape(-1,3)
    assert len(kept)>8000 and np.max(abs(p[kept,0])) < .14
    head = {k:a[kept] for k,a in source.items() if k!='tris'}
    head['tris'] = tris
    rim = ordered(section_boundary(tris), head['points'], (0,2))
    return head,rim


def relax(points, faces, fixed):
    # Smooth across the four shoulder poles, not along a fictitious sleeve.
    p = np.asarray(points)
    edges = np.asarray([(u,f[(i+1)%len(f)]) for f in faces for i,u in enumerate(f)])
    a,b = np.unique(np.sort(edges,axis=1),axis=0).T
    degree = np.bincount(a,minlength=len(p))+np.bincount(b,minlength=len(p))
    assert degree.min()>=2
    x,y,_ = p.T
    strength = .45*bell(y,854,48)*bell(x,0,34)
    strength += ramp(y,1175,1265)*(.18+.45*bell(abs(x),132,62))
    strength[fixed] = 0.
    for _ in range(19):
        total = np.stack([np.bincount(a,weights=r[b],minlength=len(p))+
                          np.bincount(b,weights=r[a],minlength=len(p)) for r in p.T],axis=1)
        p += (total/degree[:,None]-p)*strength[:,None]
    return p


def torso_weights(body,names):
    j,w,dq = rig_core(body,None,None,None,None,names)
    x,y,z = (body*1000.).T
    field = np.zeros((len(x),len(names)))
    np.add.at(field,(np.arange(len(x))[:,None],j),w)
    # Preserve the shared pelvic saddle, two influences per side.
    saddle = (y>775)&(y<1015)&(abs(x)<72)
    h,u,v = y[saddle],x[saddle],z[saddle]
    span = ramp(h,775,856)*50+.1
    left = ramp(u/span,-1,1)
    level = np.clip((1026-h-11*ramp(v,0,86)+11*ramp(-v,0,80))/265,0,1)*6
    narrow = np.zeros_like(field[saddle])
    for prefix,share in [('left',left),('right',1-left)]:
        seg = ['pelvis']+[prefix+'HipBlend'+str(i) for i in range(1,6)]+[prefix+'Thigh']
        for i,name in enumerate(seg):
            narrow[:,names.index(name)] += np.maximum(0,1-abs(level-i))*share
    blend = ramp(h,775,825)*(1-ramp(h,936,1015))*(1-ramp(abs(u),47,72))
    field[saddle] += (narrow-field[saddle])*blend[:,None]

    # Pass load from ribs to scapula and then to the deltoid. Shoulder
    # rotation is distributed along the arc around the humeral head.
    for sign,side in [(1,'left'),(-1,'right')]:
        ids = np.flatnonzero((sign*x>=0)&(y>1180))
        u,h,v = sign*x[ids],y[ids],z[ids]
        arm = ramp(u,54,158)*ramp(h,1192,1312)*(1-ramp(h,1420,1470))
        chain = [side+'Scapula']+[side+'ShoulderBlend'+str(i) for i in range(1,4)]+[side+'UpperArm']
        level = 5*ramp(u,49,320)-.5
        field[ids] *= 1-arm[:,None]
        for i,name in enumerate(chain):
            t = abs(level-i)
            share = np.where(t<.5,.75-t*t,.5*np.maximum(1.5-t,0)**2)
            if i==0:
                share += .5*np.maximum(.5-level,0)**2
            if i==4:
                share += .5*np.maximum(level-3.5,0)**2
            field[ids,names.index(name)] += arm*share
    neck = ramp(y,1388,1470)*(1-ramp(abs(x),62,126))
    field *= (1-neck)[:,None]
    field[:,names.index('neck')] += neck
    dq = np.maximum(dq, .48*ramp(y,1190,1300)*ramp(abs(x),66,156)*(1-ramp(abs(x),215,289)))
    ids = np.flatnonzero(saddle | (y>1180))
    selected = np.argsort(-field[ids],axis=1,kind='stable')[:,:4]
    values = np.take_along_axis(field[ids],selected,axis=1)
    j[ids] = selected
    w[ids] = values/values.sum(axis=1,keepdims=True)
    assert np.min(w)>=0 and np.allclose(w.sum(axis=1),1)
    return j,w,dq


def build(source,hand,names,version=2):
    head,head_rim = head_socket(source)
    points,faces = [],[]
    def add(row):
        ids = np.arange(len(points),len(points)+len(row))
        points.extend(row.tolist())
        return ids

    def bridge(a,b,closed=True):
        assert len(a)==len(b)
        for i in range(len(a) if closed else len(a)-1):
            k = (i+1)%len(a)
            faces.append((a[i],a[k],b[k],b[i]))

    theta = np.arange(120)*np.pi/60
    loop = add(chest_row(1165,theta))
    thigh_rings = {1: [], -1: []} if version == 3 else None
    strips = append_lower(add,bridge,faces,points,loop,thigh_rings=thigh_rings)
    for i in range(120,len(points),120):
        y = points[i][1]
        if y<=941:
            break
        s = ramp(y,941,990)
        points[i:i+120] = ((1-s)*np.asarray(points[i:i+120])+s*chest_row(y,theta)).tolist()
    # Lower-body detail stops before the lumbar curve.
    low = np.asarray(points)
    x,y,z = low.T.copy()
    lateral = np.tanh((abs(x)-82)/39)
    leg = (1-ramp(y,755,841))*ramp(y,139,204)
    thigh = bell(y,684,86)
    calf = bell(y,351+23*lateral,67)
    low[:,0] += np.sign(x)*leg*lateral*(2.6*thigh + 2.3*calf + 1.0*bell(y,485,47))
    low[:,2] += leg*((3.4*thigh + 1.8*bell(y,570,34))*ramp(z,-5,75)-2.7*calf*(1-ramp(z,-59,7)))
    low[:,2] -= (1-ramp(z,-59,7))*bell(abs(x),67,48)*bell(y,902,61)*4.4
    ankle = bell(y,92-5*lateral,12)*bell(z,-19,20)
    low[:,0] += np.sign(x)*lateral*(1.8*ankle-1.35*bell(y,153,32))*(y>=65)
    points[:] = low.tolist()

    for y in range(1170,1271,5):
        row = add(chest_row(y,theta))
        bridge(loop,row)
        loop = row
    # Two panels rise from a shared 120-vertex rib ring. 24 edges on each
    # side turn into the armpit, with another 14 front, 14 back and 12 top.
    panels = []
    t = np.linspace(-1,1,37)
    for front in (True,False):
        idx = np.arange(-18,19) if front else 60-np.arange(-18,19)
        row = loop[idx]
        panel = [row]
        p0 = np.asarray(points)[row]
        for u in np.arange(1,15)/14:
            x = p0[:,0]*(1-u)+u*134*np.sin(.92*t)/np.sin(.92)
            y = 1270 + u*((126 if front else 146)+(21 if front else 2)*t*t)
            if front:
                z1 = 80-37*t*t
                z = (1-u)*p0[:,2]+u*z1+np.sin(np.pi*u)*(6+9*bell(abs(x),72,48)-2*bell(x,0,15))
            else:
                z1 = -76+21*t*t
                z = (1-u)*p0[:,2]+u*z1-np.sin(np.pi*u)*(4+8*bell(abs(x),79,46)-4*bell(x,0,22))
            new = add(np.column_stack((x,y,z)))
            bridge(row,new,False)
            panel.append(new)
            row = new
        panels.append(np.asarray(panel))
    front,back = panels
    openings,roof = {},{}
    for sign,k in [(1,-1),(-1,0)]:
        a,b = front[-1,k],back[-1,k]
        u = np.arange(1,12)/12
        edge = add(np.column_stack((sign*(134+4*np.sin(np.pi*u)),1417+18*np.sin(np.pi*u),
                                    43-98*u)))
        roof[sign] = np.r_[a,edge,b]
        rim = np.r_[roof[sign][6::-1],front[-2::-1,k],loop[sign*np.arange(19,42)],
                    back[:-1,k],roof[sign][-1:6:-1]]
        assert len(rim)==64 and len(np.unique(rim))==64
        # A rounded deltoid with a broad insertion. Move the inner fold
        # away from the shoulder centre as each ring approaches the arm.
        a = np.arange(64)*np.pi/32
        c,s = np.cos(a),np.sin(a)
        anchor = np.asarray(points)[rim]
        for u in np.arange(1,21)/20:
            x = anchor[:,0]*(1-u)+u*240*sign
            y = 1365+(48+12*(1-u)+6*np.sin(np.pi*u))*c
            z = -7+(49+18*(1-u))*s
            z += 2.8*np.sin(np.pi*u)*bell(c,.17,.51)*s
            profile = np.column_stack((x,y,z))
            frac = 1-(1-u)**2.2
            profile[:,1:] = anchor[:,1:]*(1-frac)+profile[:,1:]*frac
            ring = add(profile)
            bridge(rim,ring)
            rim = ring
        openings[sign] = rim
    # The top opening goes round both clavicles and both shoulder blades.
    collar = np.r_[front[-1,:-1],roof[1][:-1],back[-1,:0:-1],roof[-1][:0:-1]]
    assert len(collar)==96
    base = np.asarray(points)[collar]
    angles = np.unwrap(np.arctan2(base[:,0],base[:,2]))
    angles = .5*angles+.5*np.arange(-18,78)*np.pi/48
    target = np.column_stack((78*np.sin(angles),np.full(len(angles),1457.),
                              61*np.cos(angles)))
    for u in np.arange(1,11)/10:
        row = (1-u)*base+u*target
        row[:,1] -= np.sin(np.pi*u)*(6+4*bell(row[:,0],0,80))
        ring = add(row)
        bridge(collar,ring)
        collar = ring
    # Only the final transition to the old neck needs triangles.
    neck = add(head['points'][head_rim]*1000)
    collar = np.roll(collar,-18)
    ai = np.unwrap(np.arctan2(np.asarray(points)[collar,0],np.asarray(points)[collar,2]))
    ai = np.r_[ai,ai[0]+2*np.pi]
    ni = np.unwrap(np.arctan2(np.asarray(points)[neck,0],np.asarray(points)[neck,2]))
    ni = np.r_[ni,ni[0]+2*np.pi]
    i = k = 0
    while i<len(collar) or k<len(neck):
        a,b = collar[i%len(collar)],neck[k%len(neck)]
        if k==len(neck) or (i<len(collar) and ai[i+1]<=ni[k+1]):
            i += 1
            faces.append((a,collar[i%len(collar)],b))
        else:
            k += 1
            faces.append((a,neck[k%len(neck)],b))
    p = relax(points,faces,np.r_[neck,openings[1],openings[-1]])
    # The clavicles and upper pectorals share the same loops. Leave a
    # shallow suprasternal notch and follow the scapula down each side.
    x,y,z = p.T.copy()
    u = abs(x)
    front = ramp(z,12,81)
    back = 1-ramp(z,-62,-11)
    axilla = ramp(y,1180,1270)*(1-ramp(y,1408,1442))*(1-ramp(u,151,221))
    clavicle = 1370+.22*u
    pec = 4.5*bell(u,67,55)*bell(y,1304,53)-2*bell(x,0,16)*bell(y,1321,56)
    p[:,2] += front*axilla*(pec+2.7*bell(y,clavicle,14)*bell(u,72,62))
    p[:,2] -= back*axilla*(4.5*bell(u,95,49)*bell(y,1347-.2*u,66)
                             -3.1*bell(x,0,23)*bell(y,1290,99))
    p[:,1] -= 5*bell(u,148,42)*ramp(y,1379,1436)*(1-ramp(u,210,240))
    p[:,1] += 3*bell(u,91,35)*ramp(y,1400,1440)*(1-ramp(y,1448,1465))
    fair_neck(p,faces,neck,head,head_rim)
    j,w,dq = torso_weights(p*.001,names)
    j[neck],w[neck],dq[neck] = (head[key][head_rim] for key in ('joints','weights','dq'))
    points,j,w,dq = p.tolist(),j.tolist(),w.tolist(),dq.tolist()
    cuffs = []
    for sign in (1,-1):
        cuffs.append(extend(points,faces,openings[sign],sign,hand,j,w,dq,names))
    points,j,w,dq = map(np.asarray,(points,j,w,dq))
    between = (abs(points[:,0])>240)&(abs(points[:,0])<320)
    j[between],w[between],dq[between] = torso_weights(points[between]*.001,names)
    assert len(points)==len(j)==len(w)==len(dq)
    if version == 3:
        from next03_hip import sculpt_hip, sculpt_thighs
        sculpt_hip(points, strips)
        sculpt_thighs(points, thigh_rings)
    return head, dict(points=points*.001, polys=faces, joints=j,
                      weights=w, dq=dq), (neck,head_rim), cuffs


def fair_neck(p,faces,rim,head,head_rim):
    """Relax the bridge on a temporarily welded mesh, pinned under the jaw."""
    xyz = np.vstack([p, head['points']*1000])
    index = np.arange(len(head['points']))+len(p)
    index[head_rim] = rim
    edges = np.asarray([(u,f[(i+1)%len(f)]) for f in faces for i,u in enumerate(f) if p[u,1]>1410])
    tri = index[head['tris']]
    edges = np.vstack([edges,tri[:,[0,1]],tri[:,[1,2]],tri[:,[2,0]]])
    a,b = np.unique(np.sort(edges,axis=1),axis=0).T
    x,y,z = xyz.T
    strength = .48*ramp(y,1420,1458)*(1-ramp(y,1467,1485))*(1-ramp(abs(x),88,120))
    m = np.maximum(1,np.bincount(a,minlength=len(xyz))+np.bincount(b,minlength=len(xyz)))
    for _ in range(14):
        total = np.stack([np.bincount(a,weights=r[b],minlength=len(xyz))+
                          np.bincount(b,weights=r[a],minlength=len(xyz)) for r in xyz.T],axis=1)
        xyz += (total/m[:,None]-xyz)*strength[:,None]
    p[:] = xyz[:len(p)]
    head['points'] = xyz[index]*.001
