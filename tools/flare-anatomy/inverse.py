"""Offline relative load estimate for a periodic Next 04 clip. SI, per kg.
No authored heat tracks or phase markers enter this module.
"""
import json
import sys
from pathlib import Path

import numpy as np
from scipy.signal import butter, sosfiltfilt
from scipy.spatial.transform import Rotation
from scipy.optimize import nnls

G = 9.81
norm = lambda v: np.linalg.norm(v, axis=-1)
dot = lambda a, b: np.sum(a*b, axis=-1)


def low(x, hz, fps):
    # Filter the middle cycle so the 161 -> 000 seam has two real neighbours.
    n = len(x)
    sos = butter(4, hz, fs=fps, output="sos")
    return sosfiltfilt(sos, np.concatenate([x]*5), axis=0)[2*n:3*n]


def vel(x, fps):
    return (np.roll(x, -1, 0)-np.roll(x, 1, 0))*(fps/2)


def acc(x, fps):
    return (np.roll(x, -1, 0)+np.roll(x, 1, 0)-2*x)*fps**2


def project_simplex(x, total, active):
    # Nonnegative contact ray coefficients with prescribed total normal force.
    x = np.where(active, x, -1e8)
    u = np.sort(x, axis=1)[:, ::-1]
    avg = (u.cumsum(1)-total[:, None])/np.arange(1, u.shape[1]+1)
    return np.maximum(x-avg.max(1)[:, None], 0)


def contacts(centres, hands, locked, force, moment, mu):
    # Four points in a palm patch. Each admits eight friction-cone rays.
    # Fit the 6D required wrench about COM, with cyclic hand-force continuity.
    n = len(force)
    pts = np.array([[x, 0, z] for x in (-.048, .048) for z in (-.038, .038)])
    corners = hands[:, :, None, :]+pts
    phi = np.arange(8)*np.pi/4
    rays = np.stack([mu*np.cos(phi), np.ones(8), mu*np.sin(phi)], 1)
    arm = corners-centres[:, None, None, :]
    cross = np.cross(arm[:, :, :, None], rays)
    R = np.tile(rays, (8, 1))
    A = np.concatenate([np.broadcast_to(R, (n, 64, 3)), cross.reshape(n, 64, 3)/1.8], 2)
    goal = np.column_stack([force, moment/1.8])
    active = np.repeat(locked, 32, axis=1)
    normal = force[:, 1].clip(min=0)
    # Fixed-step projected acceleration. The temporal penalty acts on the
    # resultant per hand, not the choice of load at individual corners.
    lam = .08
    lipschitz = np.linalg.eigvalsh(A.transpose(0, 2, 1)@A).max()+4*lam*32+.02
    x = active*normal[:, None]/active.sum(1)[:, None]
    y = x
    for k in range(360):
        residual = np.einsum('ij,ijk->ik', y, A)-goal
        grad = np.einsum('ik,ijk->ij', residual, A)+.015*y
        hand = y.reshape(n, 2, 32)@R[:32]
        delta = 2*hand-np.roll(hand, 1, 0)-np.roll(hand, -1, 0)
        grad += lam*(delta@R[:32].T).reshape(n, -1)
        z = project_simplex(y-grad/lipschitz, normal, active)
        y, x = z+(z-x)*(k/(k+3)), z
    per_point = x.reshape(n, 2, 4, 8)@rays
    grf = per_point.sum(2)
    torque = np.cross(arm, per_point).sum((1, 2))
    assert np.all(norm(grf[~locked]) < 1e-8)
    assert np.all(norm(per_point[..., [0, 2]]) <= mu*per_point[..., 1]+1e-8)
    assert np.allclose(grf[:, :, 1].sum(1), normal)
    return corners, per_point, norm(grf.sum(1)-force)/G, norm(torque-moment)/(G*1.8)


def dynamics(frames, fps, hz, mu=.8):
    p = np.array([f['joints'] for f in frames])
    lock = np.array([f['lock'] for f in frames], dtype=bool)
    assert lock.any(1).all()
    rot = Rotation.from_quat(p[:, :, 3:].reshape(-1, 4)).as_matrix().reshape(*p.shape[:2], 3, 3)
    xyz = p[:, :, :3]
    def tip(i, offset):
        return xyz[:, i]+rot[:, i]@offset
    # Mass fractions, COM ratios and proxy landmarks follow site/app.js SEGS
    # and felt04-character.js. Inertia is a cylinder approximation, not measured.
    seg = []
    def body(m, a, b, t, radius, joint):
        seg.append((m, a+(b-a)*t, b-a, radius, joint))
    body(.0694, xyz[:, 4], tip(4, [0, .231, -.015]), .5, .09, 4)
    hip = (xyz[:, 8]+xyz[:, 14])/2
    body(.4346, xyz[:, 3], hip, .55, .137, 2)
    palms = []
    for i,s in [(5, 1), (11, -1)]:
        body(.0271, xyz[:, i], xyz[:, i+1], .577, .045, i)
        body(.0162, xyz[:, i+1], xyz[:, i+2], .457, .034, i+1)
        body(.0061, xyz[:, i+2], tip(i+2, [s*.188, 0, 0]), .8, .031, i+2)
        body(.1416, xyz[:, i+3], xyz[:, i+4], .4095, .077, i+3)
        body(.0433, xyz[:, i+4], xyz[:, i+5], .4459, .048, i+4)
        body(.0137, xyz[:, i+5], tip(i+5, [0, -.076, .131]), .6, .041, i+5)
        palms.append(tip(i+2, [s*.088, -.018, 0]))
    hands = np.stack(palms, axis=1)
    hands[:, :, 1] = 0
    m = np.array([b[0] for b in seg])
    assert np.isclose(m.sum(), 1)
    r = np.array([b[3] for b in seg])
    ids = [b[4] for b in seg]
    length = np.mean(norm(np.stack([b[2] for b in seg], 1)), 0)
    C = low(np.stack([b[1] for b in seg], 1), hz, fps)
    axis = low(np.stack([b[2] for b in seg], 1), hz, fps)
    axis /= norm(axis)[..., None]
    # Transverse angular momentum from the long axis, axial spin from SO(3).
    Q = rot[:, ids]
    dQ = np.roll(Q, -1, 0)@np.roll(Q, 1, 0).swapaxes(-1, -2)
    omega = Rotation.from_matrix(dQ.reshape(-1, 3, 3)).as_rotvec().reshape(C.shape)*fps/2
    spin = dot(low(omega, hz, fps), axis)
    It = m*(length**2/12+r**2/4)
    Ia = m*r**2/2
    H = It[:, None]*np.cross(axis, vel(axis, fps))+(Ia*spin)[..., None]*axis
    dH = vel(H, fps)
    F = (acc(C, fps)+[0,G,0])*m[:, None]
    com = (C*m[:, None]).sum(1)
    demand = F.sum(1)
    moment = (np.cross(C-com[:, None], F)+dH).sum(1)
    points, reactions, ferr, merr = contacts(com, hands, lock, demand, moment, mu)
    J = low(xyz, hz, fps)

    def torque(origin, indices, contact=()):
        pivot = origin[:, None]
        t = (np.cross(C[:, indices]-pivot, F[:, indices])+dH[:, indices]).sum(1)
        for h in contact:
            t -= np.cross(points[:, h]-pivot, reactions[:, h]).sum(1)
        return t
    def local(v, i):
        return np.einsum('ijk,ij->ik', rot[:, i], v)
    # Cut the tree at the lumbopelvic junction and each proximal joint.
    M = {'trunk':local(torque((J[:,8]+J[:,14])/2, [0,1,2,3,4,8,9,10], [0,1]),0)}
    for side,(i,k,s) in enumerate([(5,2,1),(11,8,-1)]):
        name = 'L' if not side else 'R'
        for off,label in enumerate(['shoulder','elbow','wrist','hip','knee','ankle']):
            end = k+(3 if off<3 else 6)
            t = torque(J[:, i+off], slice(k+off,end), [side] if off<3 else [])
            M[name+label] = local(t,[2,i,i+1,0,i+3,i+4][off])
        # Effective moment about medial shoulder girdle, not a measured
        # scapulothoracic joint moment.
        collar = J[:,2]+.36*(J[:,i]-J[:,2])
        M[name+'girdle'] = local(torque(collar,slice(k,k+3),[side]),2)
        M[name+'upper'] = local(J[:, i+1]-J[:, i],2)
    return M, reactions.sum(2), ferr, merr, demand, lock


def recruit(M, regions):
    """Synergy proxies. Column entries are signed, representative effective
    moment arms (mm), not subject-specific lengths. Paired columns allow
    opposing actions. Unshown synergists keep load off unrelated groups.
    """
    count = len(M['trunk'])
    load = {s+g:np.zeros(count) for s in 'LR' for g in regions}
    errors = {}

    def fit(key, targets, cols):
        # Sum of squared tensile efforts plus a soft reserve moment.
        # NNLS cannot infer antagonist co-contraction from a net moment.
        A = np.array([arm for _,arm in cols]).T*.001
        Areg = np.vstack((A, .004*np.eye(len(cols))))
        rhs = np.pad(targets, ((0,0),(0,len(cols))))
        X = np.array([nnls(Areg,b)[0] for b in rhs])
        errors[key] = norm(X@A.T-targets)
        for (name,_),x in zip(cols,X.T):
            if name in load:
                load[name] += x

    # Trunk flexion, axial turn to subject's left, side bend to right.
    fit('lumbar',M['trunk'],[
        ('Lobliques',[45,-50,-65]), ('Robliques',[45,50,65]),
        ('Lerectors',[-48,8,-39]), ('Rerectors',[-48,-8,39]),
        ('internalL',[35,46,-53]), ('internalR',[35,-46,53]),
        ('rectus',[70,0,0])])
    for s,sign in [('L',1),('R',-1)]:
        # Shoulder about the chest. Horizontal adduction axis follows the
        # humerus. External rotation is about its long axis.
        arm = M[s+'upper']
        arm = arm/norm(arm)[:,None]
        fore = np.cross(arm, [0.,0.,1.])
        fore /= np.maximum(norm(fore)[:,None],1e-6)
        ext = -sign*arm
        elev = np.cross(ext,fore)
        sh = M[s+'shoulder']
        elbow = -sign*M[s+'elbow'][:,1]
        fit(s+'arm',np.stack([dot(sh,fore),dot(sh,elev),dot(sh,ext),elbow],1),[
            (s+'deltoids',[30,14,-8,0]), (s+'deltoids',[0,34,0,0]),
            (s+'deltoids',[-23,9,9,0]),(s+'pectorals',[37,-28,-17,0]),
            ('lat',[-31,-35,-15,0]),(s+'rotator-cuff',[0,20,6,0]),
            (s+'rotator-cuff',[-4,0,21,0]),(s+'rotator-cuff',[5,0,-20,0]),
            (s+'biceps',[8,0,0,35]),(s+'triceps',[-6,-4,0,-23]),
            (s+'forearms',[0,0,0,18])])
        wrist=M[s+'wrist']
        fit(s+'wrist',wrist[:,1:],[(s+'forearms',a) for a in [[14,0],[-14,0],[0,16],[0,-16]]])
        gird=M[s+'girdle']
        fit(s+'scapula',sign*np.stack([-gird[:,1],gird[:,2]],1),[
            (s+'serratus',[75,46]),(s+'scapular',[-56,64]),
            (s+'scapular',[-64,-42]),('pecMinor',[56,-55])])
        # Pelvis-frame hip flexion, abduction and outward turn;
        # thigh-frame knee flexion and shank-frame plantarflexion.
        h=M[s+'hip']
        fit(s+'leg',np.stack([-h[:,0],sign*h[:,2],sign*h[:,1],
                             M[s+'knee'][:,0],M[s+'ankle'][:,0]],1),[
            (s+'hip-flexors',[37,0,6,0,0]),(s+'glutes',[-46,8,21,0,0]),
            (s+'glutes',[0,49,-10,0,0]),(s+'hip-rotators',[0,8,30,0,0]),
            (s+'hip-rotators',[13,23,-24,0,0]),(s+'adductors',[8,-44,-9,0,0]),
            (s+'adductors',[-19,-32,8,0,0]),(s+'hamstrings',[-40,0,0,29,0]),
            (s+'hamstrings',[0,0,0,24,0]),(s+'quadriceps',[0,0,0,-41,0]),
            (s+'quadriceps',[29,0,0,-35,0]),(s+'calves',[0,0,0,16,45]),
            (s+'calves',[0,0,0,0,47]),(s+'calves',[0,0,0,0,-30])])
    return np.stack(list(load.values()),1),errors


def run(data, out):
    fps, frames, regions = data['fps'],data['frames'],data['regions']
    n = len(frames)
    results = {}
    for hz in [3.5,4,5]:
        M, grf, fe, me, required, lock = dynamics(frames, fps, hz)
        loads, reserve = recruit(M,regions)
        # Display response only. Do not filter the geometry or raw estimates.
        smooth = np.maximum(0,low(loads,7,fps))
        # Both sides of each group share a scale, using a pooled reference.
        ref = np.percentile(smooth.reshape(n*2,-1), 97,axis=0)
        rel = smooth/np.tile(np.maximum(ref, 3.),2)
        results[hz]=(M,grf,fe,me,required,lock,loads,reserve,rel,ref)
    M,grf,fe,me,required,lock,loads,reserve,rel,ref=results[4]
    assert np.isfinite(rel).all() and np.all(required[:,1]>0)
    # Diagnostic thresholds are review flags, not experimental validation.
    residual=(fe>.08)|(me>.12)
    spread=np.mean(np.abs(results[3.5][8].clip(0,1)-results[5][8].clip(0,1)),axis=1)
    sensitive=spread>.16
    shared=lock.all(1)
    curve=np.column_stack([np.full(n,.06),.045+.925*rel.clip(0,1)])
    flags=residual.astype(int)+2*sensitive+4*shared
    def values(x):return np.asarray(x).round(6).tolist()
    rows=[s+'_'+k for s in ['left','right'] for k in regions]
    audit=dict(fps=fps,groupOrder=rows,filterHz=4,friction=.8,
               forces_N_per_kg=values(grf),required_N_per_kg=values(required),
               jointMoments_Nm_per_kg={k:values(v) for k,v in M.items() if not k.endswith('upper')},
               reserve_Nm_per_kg={k:values(v) for k,v in reserve.items()},
               proxy_N_per_kg=values(loads),displayReference=values(ref),
               residualForceBW=values(fe),residualMomentBWH=values(me),
               sensitivity=values(spread),flags=flags.tolist())
    (out/'diagnostics.json').write_text(json.dumps(audit,ensure_ascii=False),encoding='utf8')
    info=dict(curve=values(curve),flags=flags.tolist(),force=values(fe),moment=values(me))
    (out/'curve.json').write_text(json.dumps(info),encoding='utf8')
    print('4 Hz | high residual, filter-sensitive, shared:',residual.sum(),sensitive.sum(),shared.sum())
    print('median residuals',np.median(fe),np.median(me),'max colour step', np.max(np.abs(curve-np.roll(curve,1,0))))
    print('support vertical, left and right hip torque norms')
    for f in [0,41,73,82,121,132]:
        print(f,grf[f,:,1].round(3),*[round(norm(M[s+'hip'][f]),3) for s in 'LR'])


if __name__=='__main__':
    run(json.load(sys.stdin),Path(sys.argv[1]))
