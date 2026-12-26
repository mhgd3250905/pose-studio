#!/usr/bin/env python3
"""
Universal MotionLab (smplx-motion@1 + motionlab-camera@1) -> Pose Studio Next 03 / Next 04 Retargeter.

Works generally across ANY MotionLab delivery bundle containing:
  - motion.json            (required: smplx-motion@1, 22-joint Y-up world SMPL-H/SMPL-X animation)
  - camera.json            (optional: motionlab-camera@1, VGGT/refined worldToCamera + flowIntrinsics)
  - rest-and-mapping.json  (optional: exact SMPL-H rest offsets, parents, bone lengths)
  - full52.json            (optional: 52-joint SMPL-H skeleton with 30 finger joints)
  - mhr127-camera.json     (optional: SAM 3D Body 127-joint camera-space skeleton for proportions & support arms)
  - keypoints70.json       (optional: 2D/3D keypoints for ray-consistent XZ & airborne detection)
  - sam-full.npz + fields.json (optional: MHR 204-dim finger params & vertices)
  - tracking.json          (optional: 2D tracking boxes & low-confidence uncertain frame indices)
  - contacts.json          (optional: upstream body contact report)

Supports two clean retargeting modes + two camera modes:
  --mode baseline   : Faithful world-space motion.json playback (Version A fixed / Version B dynamic camera).
  --mode optimized  : Target rig proportion matching, direct zig-zag-free spine + shoulder-position solver,
                      continuous lossless limb twist repair, multi-source straight-arm handstand fusion,
                      30-finger retargeting, 2D+3D airborne detection, and optional ray-consistent XZ alignment
                      (Version C Pass 1, ready for Pass 2 headless Pose Studio mesh/IK/QP refinement).
  --camera fixed    : Auto-framed fixed broadcast camera showing true world-space travel & spin.
  --camera dynamic  : Native Pose Studio `cameraTrack` converted cleanly from camera.json (worldToCamera +
                      fixedCenterM + flowIntrinsics), synced to Studio world coordinates without double compensation.
"""

import argparse
import subprocess
import json
import math
import sys
from pathlib import Path
import numpy as np
from scipy.ndimage import gaussian_filter1d, median_filter
from scipy.optimize import minimize
from scipy.spatial.transform import Rotation as R

# Share exact Next 03 proportion warper, ROM math, and finger/airborne utilities from retarget_mhr127.py
sys.path.insert(0, str(Path(__file__).resolve().parent))
import retarget_mhr127 as rm


def felt04_bind():
    """Read the actual playback rig, including the Studio hip pivot and root scale."""
    src = Path(__file__).resolve().parents[2] / "site"
    program = """
        import {createFelt04Kinematics} from './felt04-character.js';
        const {restWorld,rootScale}=createFelt04Kinematics();
        process.stdout.write(JSON.stringify({restWorld,rootScale}));
    """
    data = json.loads(subprocess.check_output(
        ["node", "--input-type=module", "-e", program], cwd=src))
    rest = {key: np.asarray(data["restWorld"][key], dtype=float) for key in rm.NEXT3_ORDER}
    def distance(a, b):
        return float(np.linalg.norm(rest["left"+a] - rest["left"+b]))
    segments = dict(hip_w=distance_between_sides(rest, "Thigh"),
                    sh_w=distance_between_sides(rest, "UpperArm"),
                    thigh=distance("Thigh", "Shin"), shin=distance("Shin", "Foot"),
                    foot=distance("Foot", "Toe"), upperArm=distance("UpperArm", "Forearm"),
                    forearm=distance("Forearm", "Hand"),
                    torso_hip2sh=rest["leftUpperArm"][1]-rest["leftThigh"][1])
    segments.update(arm=segments["upperArm"]+segments["forearm"],
                    leg=segments["thigh"]+segments["shin"])
    return rest, float(data["rootScale"]), segments


def distance_between_sides(rest, part):
    return float(np.linalg.norm(rest["left"+part] - rest["right"+part]))

SMPL_TO_NEXT3 = {
    "pelvis": "pelvis",
    "left_hip": "leftThigh",
    "right_hip": "rightThigh",
    "spine1": "spineLower",
    "spine2": "spineUpper",
    "spine3": "torso",
    "left_knee": "leftShin",
    "right_knee": "rightShin",
    "left_ankle": "leftFoot",
    "right_ankle": "rightFoot",
    "left_foot": "leftToe",
    "right_foot": "rightToe",
    "neck": "neck",
    "head": "head",
    "left_collar": "leftScapula",
    "right_collar": "rightScapula",
    "left_shoulder": "leftUpperArm",
    "right_shoulder": "rightUpperArm",
    "left_elbow": "leftForearm",
    "right_elbow": "rightForearm",
    "left_wrist": "leftHand",
    "right_wrist": "rightHand",
}

DEFAULT_LOOK = {
    "art": "court-ink",
    "scene": "dancehall",
    "wardrobe": {
        "look": "flow-03",
        "top": "fitted-tee",
        "bottom": "loose-pants",
        "footwear": "flow-shoes",
        "colors": {
            "top": "#f2f2ef",
            "bottom": "jet",
            "footwear": "triple-white",
        },
    },
    "hair": {"style": "buzz", "color": "black"},
    "face": {"eye": "focus", "mouth": "flat", "brow": "flat"},
}


def fit_body_shape_from_smpl(J_world, jidx):
    """Fallback automatic Next 03 bodyShape fitting directly from SMPL-H/SMPL-X 22-joint 3D positions."""
    def med_len(a, b):
        return float(np.median(np.linalg.norm(J_world[:, jidx[b]] - J_world[:, jidx[a]], axis=1)))

    thigh = 0.5 * (med_len("left_hip", "left_knee") + med_len("right_hip", "right_knee"))
    shin = 0.5 * (med_len("left_knee", "left_ankle") + med_len("right_knee", "right_ankle"))
    leg = thigh + shin
    foot = 0.5 * (med_len("left_ankle", "left_foot") + med_len("right_ankle", "right_foot"))
    uarm = 0.5 * (med_len("left_shoulder", "left_elbow") + med_len("right_shoulder", "right_elbow"))
    farm = 0.5 * (med_len("left_elbow", "left_wrist") + med_len("right_elbow", "right_wrist"))
    arm = uarm + farm
    hip_w = med_len("left_hip", "right_hip")
    sh_w = med_len("left_shoulder", "right_shoulder")
    # Estimate hip->shoulder vertical span & stature cleanly from SMPL-H ratios
    torso_h = med_len("pelvis", "spine3") + med_len("spine3", "neck") * 0.72 + 0.08
    stature = leg + torso_h + 0.34 + 0.088

    # Normalize against SMPL-H neutral scale so proportions (arm/leg/torso/shoulder ratios) match Next 03 cleanly
    ref_stature = 1.71
    s = ref_stature / max(stature, 1.2)
    target = dict(
        stature=ref_stature,
        hip_w=hip_w * s,
        thigh=thigh * s,
        shin=shin * s,
        leg=leg * s,
        foot=foot * s,
        torso_hip2sh=torso_h * s,
        sh_w=sh_w * s,
        upperArm=uarm * s,
        forearm=farm * s,
        arm=arm * s,
        hand=0.155,
        sh2crown=0.34,
    )
    opt_keys = ["height", "headSize", "shoulderWidth", "legLength", "armLength", "torsoLength", "hipWidth", "handFootScale"]
    bounds = [(-12, 12), (-6, 6), (-18, 22), (-16, 18), (-16, 18), (-14, 16), (-18, 24), (-8, 10)]

    def eval_segs(p):
        w = rm.create_proportion_warper(p)
        sole = w([rm.NEXT3_LM["footX"], rm.NEXT3_LM["soleY"], rm.NEXT3_LM["footZ"]])
        ft = w(rm.NEXT3_JOINTS_REST["leftFoot"])
        toe = w(rm.NEXT3_JOINTS_REST["leftToe"])
        kn = w(rm.NEXT3_JOINTS_REST["leftShin"])
        th = w(rm.NEXT3_JOINTS_REST["leftThigh"])
        sh = w(rm.NEXT3_JOINTS_REST["leftUpperArm"])
        el = w(rm.NEXT3_JOINTS_REST["leftForearm"])
        wr = w(rm.NEXT3_JOINTS_REST["leftHand"])
        mt = w([0.829, 1.341, -0.015])
        cr = w([0.0, rm.NEXT3_LM["crownY"], rm.NEXT3_LM["headZ"]])
        return dict(
            stature=cr[1] - sole[1],
            hip_w=th[0] * 2.0,
            thigh=float(np.linalg.norm(th - kn)),
            shin=float(np.linalg.norm(kn - ft)),
            leg=float(np.linalg.norm(th - kn) + np.linalg.norm(kn - ft)),
            foot=float(np.linalg.norm(toe - ft)),
            torso_hip2sh=sh[1] - th[1],
            sh_w=sh[0] * 2.0,
            upperArm=float(np.linalg.norm(el - sh)),
            forearm=float(np.linalg.norm(wr - el)),
            arm=float(np.linalg.norm(el - sh) + np.linalg.norm(wr - el)),
            hand=float(np.linalg.norm(mt - wr)),
            sh2crown=cr[1] - sh[1],
        )

    def loss(x):
        p = {k: float(v) for k, v in zip(opt_keys, x)}
        p["pinHeight"] = True
        s_ev = eval_segs(p)
        return (
            4.5 * (s_ev["stature"] - target["stature"]) ** 2 +
            5.0 * (s_ev["leg"] - target["leg"]) ** 2 +
            6.0 * (s_ev["torso_hip2sh"] - target["torso_hip2sh"]) ** 2 +
            6.0 * (s_ev["arm"] - target["arm"]) ** 2 +
            3.5 * (s_ev["sh_w"] - target["sh_w"]) ** 2 +
            1.5 * (s_ev["foot"] - target["foot"]) ** 2 +
            0.00002 * sum((v / 20.0) ** 2 for v in x)
        )

    res = minimize(loss, [-1.0, -4.0, -3.0, -4.0, 6.0, 6.0, 0.0, -2.0], bounds=bounds, method="L-BFGS-B", options={"eps": 1e-3})
    shape = {
        "pinHeight": True,
        "height": 0, "headSize": 0, "shoulderWidth": 0, "legLength": 0,
        "armLength": 0, "torsoLength": 0,
        "chestDepth": 0, "waistWidth": 0, "hipWidth": 0,
        "muscle": 0, "limbThickness": 0, "handFootScale": 0,
    }
    for k, v in zip(opt_keys, res.x):
        shape[k] = round(v * 2.0) / 2.0 if k == "height" else int(round(v))
    return shape, target, eval_segs(shape)


def extract_full52_fingers(full52):
    """Extract 30-finger Next 03 angles directly from full52.json SMPL-H hand joints (fallback when sam-full.npz absent)."""
    if full52 is None:
        return None
    jnames = full52["joints"]
    jidx = {n: i for i, n in enumerate(jnames)}
    N = len(full52["frames"])
    # Pre-collect Euler XYZ degrees per finger bone and lightly smooth
    bone_e = {}
    for side in ("left", "right"):
        for d in ("thumb", "index", "middle", "ring", "pinky"):
            for k in (1, 2, 3):
                bn = f"{side}_{d}{k}"
                if bn in jidx:
                    idx = jidx[bn]
                    arr = np.array([R.from_quat(fr["rot"][idx]).as_euler("XYZ", degrees=True) for fr in full52["frames"]], dtype=float)
                    bone_e[bn] = gaussian_filter1d(arr, sigma=1.0, axis=0, mode="nearest")
    out = []
    for t in range(N):
        frame_f = {}
        for side in ("left", "right"):
            sgn = -1.0 if side == "left" else 1.0
            h = {}
            for d in ("index", "middle", "ring", "pinky"):
                e1 = bone_e.get(f"{side}_{d}1", np.zeros((N, 3)))[t]
                e2 = bone_e.get(f"{side}_{d}2", np.zeros((N, 3)))[t]
                e3 = bone_e.get(f"{side}_{d}3", np.zeros((N, 3)))[t]
                b1 = float(sgn * e1[2])
                b2 = float(sgn * e2[2])
                b3 = float(sgn * e3[2])
                sp = float((-sgn) * e1[1] * 0.5)
                lims = rm.FINGER_LIMITS[d]
                h[d] = [round(rm._clamp(v, lims[k][0], lims[k][1]), 1) for k, v in enumerate((b1, b2, b3, sp))]
            t1 = bone_e.get(f"{side}_thumb1", np.zeros((N, 3)))[t]
            t2 = bone_e.get(f"{side}_thumb2", np.zeros((N, 3)))[t]
            t3 = bone_e.get(f"{side}_thumb3", np.zeros((N, 3)))[t]
            tvals = [
                float(rm._clamp(abs(t1[0]) * 0.4 + sgn * t1[1] * 0.5, -20, 55)),
                float(rm._clamp(sgn * t2[1] * 0.8 + abs(t2[0]) * 0.3, -10, 65)),
                float(rm._clamp(sgn * t3[1] * 0.8 + abs(t3[0]) * 0.3, -10, 80)),
                float(rm._clamp(-sgn * t1[2] * 0.5, -30, 35)),
                float(rm._clamp(max(0.0, abs(t1[0]) * 0.6), 0, 70)),
            ]
            tlims = rm.FINGER_LIMITS["thumb"]
            h["thumb"] = [round(rm._clamp(tvals[k], tlims[k][0], tlims[k][1]), 1) for k in range(5)]
            frame_f[side] = h
        out.append(frame_f)
    return out


def _split_signed_arc(total, lims, weights):
    """Distribute `total` (deg) monotonically across 3 spine segments with identical sign,
    never reversing sign and redistributing any ROM overflow to sibling segments."""
    if abs(total) < 1e-6:
        return [0.0, 0.0, 0.0]
    sgn = 1.0 if total >= 0.0 else -1.0
    rem = min(abs(total), sum(lims))
    out = [0.0, 0.0, 0.0]
    w = [max(0.05, float(wi)) for wi in weights]
    for _ in range(3):
        if rem <= 1e-6:
            break
        free = [i for i in range(3) if lims[i] - out[i] > 1e-6]
        if not free:
            break
        w_sum = sum(w[i] for i in free)
        added_any = 0.0
        for i in free:
            share = rem * (w[i] / w_sum)
            cap = lims[i] - out[i]
            add = min(share, cap)
            out[i] += add
            added_any += add
        rem -= added_any
        if added_any <= 1e-6:
            break
    return [sgn * v for v in out]


def distribute_spine_arc(R_rel, shift_x=0.0, shift_z=0.0, do_closure=True):
    """Biomechanically smooth 3-segment Next 03 spine distribution matching R_rel = R_pelvis^T @ R_torso.
    Eliminates S-bend / Z-bend counter-flexion while preserving full bend, backbend, lateral bend, and twist."""
    tau, sw, _, _ = rm.swing_twist_mat(R_rel, (0.0, 1.0, 0.0))
    sx, sz = float(sw[0]), float(sw[2])

    sh_x = rm._clamp(float(shift_x), -0.14, 0.14)
    sh_z = rm._clamp(float(shift_z), -0.14, 0.14)
    w_flex = (0.42 + sh_x, 0.31, 0.27 - sh_x)
    w_ext = (0.42 + sh_x, 0.29, 0.29 - sh_x)
    w_lat = (0.39 + sh_z, 0.27, 0.34 - sh_z)
    w_tw = (0.30, 0.35, 0.35)

    x_lims = (46.5, 32.5, 29.5) if sx >= 0 else (26.8, 18.2, 18.2)
    z_lims = (26.8, 18.2, 22.8)
    y_lims = (26.8, 26.8, 26.8)

    xs = _split_signed_arc(sx, x_lims, w_flex if sx >= 0 else w_ext)
    zs = _split_signed_arc(sz, z_lims, w_lat)
    ys = _split_signed_arc(tau, y_lims, w_tw)

    segs = (
        (48.0, 28.0, 28.0, 28.0),
        (34.0, 19.0, 19.0, 28.0),
        (31.0, 19.0, 24.0, 28.0),
    )
    qs = []
    for i in range(3):
        fl, el, ll, rl = segs[i]
        xi, zi, yi = xs[i], zs[i], rm._clamp(ys[i], -rl, rl)
        e = math.hypot(xi / (fl if xi >= 0.0 else el), zi / ll)
        if e > 1.0:
            xi /= e
            zi /= e
        qs.append(rm.compose_st((xi, 0.0, zi), (0.0, 1.0, 0.0), yi))

    if not do_closure:
        return qs[0], qs[1], qs[2]

    # 1-pass SO(3) closure across all 3 segments to handle finite 3D rotation non-commutativity cleanly
    R_cur = qs[0] @ qs[1] @ qs[2]
    err_deg = rm.geodesic_deg(R_cur, R_rel)
    if 0.15 < err_deg < 35.0:
        qx, qy, qz, qw = rm._mat_to_quat_xyzw(R_cur.T @ R_rel)
        rv = rm._quat_to_rotvec_deg(qx, qy, qz, qw) * (math.pi / 180.0)
        R12 = qs[1] @ qs[2]
        v0 = R12 @ (rv * 0.36)
        v1 = qs[2] @ (rv * 0.32)
        v2 = rv * 0.32
        q0 = rm.clamp_spine_segment(qs[0] @ rm._rotvec_to_mat(v0[0], v0[1], v0[2]), *segs[0])
        q1 = rm.clamp_spine_segment(qs[1] @ rm._rotvec_to_mat(v1[0], v1[1], v1[2]), *segs[1])
        q2 = rm.clamp_spine_segment(qs[2] @ rm._rotvec_to_mat(v2[0], v2[1], v2[2]), *segs[2])
        if abs(sx) >= 12.0:
            sgn_x = 1.0 if sx >= 0 else -1.0
            e0 = rm.swing_twist_mat(q0, (0.0, 1.0, 0.0))[1][0]
            e1 = rm.swing_twist_mat(q1, (0.0, 1.0, 0.0))[1][0]
            e2 = rm.swing_twist_mat(q2, (0.0, 1.0, 0.0))[1][0]
            if e0 * sgn_x >= -1.0 and e1 * sgn_x >= -1.0 and e2 * sgn_x >= -1.0:
                qs = [q0, q1, q2]
        else:
            qs = [q0, q1, q2]
    return qs[0], qs[1], qs[2]


def smooth_camera_rotations_so3(R_wc_list, sigma=2.0):
    """Zero-phase SO(3) tangent-space Gaussian smoothing of world-to-camera rotations.
    Removes high-frequency VGGT per-frame estimation chatter without lag or drift."""
    N = len(R_wc_list)
    if N < 3 or sigma <= 0.01:
        return [R.copy() for R in R_wc_list]
    R0 = R_wc_list[0]
    rv = np.zeros((N, 3), dtype=float)
    for i in range(N):
        dR = R_wc_list[i] @ R0.T
        rot = R.from_matrix(dR)
        v = rot.as_rotvec()
        if i > 0 and np.linalg.norm(v - rv[i - 1]) > math.pi:
            ang = np.linalg.norm(v)
            if ang > 1e-8:
                v = v * ((ang - 2.0 * math.pi) / ang)
        rv[i] = v
    rvs = np.stack([gaussian_filter1d(rv[:, k], sigma=float(sigma), mode="nearest") for k in range(3)], axis=1)
    return [R.from_rotvec(rvs[i]).as_matrix() @ R0 for i in range(N)]


def is_fixed_camera(camera):
    """MotionLab marks fixed input explicitly; -1 is the older sampling sentinel."""
    camera = camera or {}
    return camera.get("cameraMode") == "fixed" or camera.get("samplingInterval") == -1


def build_camera_track_from_motionlab(
    cam_json,
    scale,
    anchor_xz,
    fps,
    use_unrefined=False,
    keyframe_times=None,
    cam_smooth_sigma=0.0,
    cam_delta_w=None,
):
    """
    Convert motionlab-camera@1 (`worldToCamera` + `flowIntrinsics`) into Pose Studio's native `cameraTrack`
    synchronized with Pose Studio's world transform:
        P_studio = scale * Ry(180) * (P_world - [anchorX, 0, anchorZ])

    Optionally applies:
      - `cam_smooth_sigma`: zero-phase SO(3) smoothing on camera rotation (eliminates VGGT per-frame jitter)
      - `cam_delta_w`: per-frame metric camera translation in world space (N, 3) recovered by transferring
        screen-framing offset from the dancer's floor-locked feet to the virtual camera position!
    """
    C3 = np.diag([1.0, -1.0, -1.0])
    Ry180 = np.diag([-1.0, 1.0, -1.0])
    anc = np.array([float(anchor_xz[0]), 0.0, float(anchor_xz[1])], dtype=float)
    K = np.array(cam_json["flowIntrinsics"], dtype=float)
    W, H = cam_json["resolution"]
    fx, fy = float(K[0, 0]), float(K[1, 1])
    fovy_deg = math.degrees(2.0 * math.atan((H * 0.5) / fy))

    frames = cam_json["frames"]
    N = len(frames)
    if is_fixed_camera(cam_json):
        # Keep the source lens, tilt and framing on the native playback track.
        # A track with timestamps does not imply a moving camera.
        frames = [frames[0]] * N
        cam_delta_w = None
        cam_smooth_sigma = 0.0
    mat_key = "unrefinedWorldToCamera" if use_unrefined else "worldToCamera"
    R_wc_raw = []
    C_fixed = []
    for fr in frames:
        M = np.array(fr[mat_key], dtype=float)
        R_wc = M[:3, :3]
        t_wc = M[:3, 3]
        R_wc_raw.append(R_wc)
        C_fixed.append(-R_wc.T @ t_wc)

    R_wc_use = smooth_camera_rotations_so3(R_wc_raw, sigma=cam_smooth_sigma)

    keys = []
    rolls_deg = []
    p_s_arr = np.zeros((N, 3), dtype=float)
    for i in range(N):
        p_cw = C_fixed[i].copy()
        if cam_delta_w is not None and i < len(cam_delta_w):
            p_cw = p_cw + np.array(cam_delta_w[i], dtype=float)
        # Three.js camera-to-world rotation: inv(C @ R_wc) = R_wc^T @ C
        R_cw = R_wc_use[i].T @ C3

        p_s = scale * (Ry180 @ (p_cw - anc))
        p_s_arr[i] = p_s
        R_s = Ry180 @ R_cw
        fwd_s = -R_s[:, 2]
        fwd_s /= max(np.linalg.norm(fwd_s), 1e-12)
        up_s = R_s[:, 1]
        up_s /= max(np.linalg.norm(up_s), 1e-12)

        # Aim point at dancer plane distance along forward ray
        p_s_base = scale * (Ry180 @ (C_fixed[i] - anc))
        dist = max(2.0, float(np.linalg.norm(p_s_base)))
        tgt_s = p_s + fwd_s * dist

        # Exact roll relative to world-Y-up lookAt basis (matching site/app.js cam.rotateZ(-roll))
        back0 = -fwd_s
        right0 = np.cross(np.array([0.0, 1.0, 0.0]), back0)
        rn = np.linalg.norm(right0)
        if rn > 1e-6:
            right0 /= rn
            up0 = np.cross(back0, right0)
            roll_deg = math.degrees(math.atan2(float(np.dot(up_s, right0)), float(np.dot(up_s, up0))))
        else:
            roll_deg = 0.0
        roll_deg = rm._clamp(roll_deg, -28.0, 28.0)
        rolls_deg.append(roll_deg)

        t_val = float(keyframe_times[i]) if (keyframe_times is not None and i < len(keyframe_times)) else round(i / fps, 6)
        key = {
            "t": t_val,
            "p": [round(float(x), 5) for x in p_s],
            "target": [round(float(x), 5) for x in tgt_s],
            "f": round(float(fovy_deg), 4),
        }
        if abs(roll_deg) > 0.05:
            key["roll"] = round(float(roll_deg), 3)
        keys.append(key)

    init_cam = {
        "position": keys[0]["p"],
        "target": keys[0]["target"],
        "fov": keys[0]["f"],
    }
    track = {"keys": keys}
    cam_meta = {
        "resolution": [int(W), int(H)],
        "fx": round(fx, 3),
        "fy": round(fy, 3),
        "fovyDeg": round(fovy_deg, 4),
        "rollRangeDeg": [round(min(rolls_deg), 3), round(max(rolls_deg), 3)],
        "camSmoothSigma": round(float(cam_smooth_sigma), 2),
        "camTravelXzM": [round(float(np.ptp(p_s_arr[:, 0])), 3), round(float(np.ptp(p_s_arr[:, 2])), 3)],
        "scale": round(float(scale), 6),
        "anchorXZ": [round(float(anchor_xz[0]), 6), round(float(anchor_xz[1]), 6)],
    }
    return init_cam, track, cam_meta


def compute_fixed_world_camera(pelv_studio_seq):
    """Compute a clean auto-framed fixed front camera showing full world-space movement."""
    xs = pelv_studio_seq[:, 0]
    zs = pelv_studio_seq[:, 2]
    cx = float(0.5 * (xs.min() + xs.max()))
    cz = float(0.5 * (zs.min() + zs.max()))
    span_x = max(1.5, float(xs.max() - xs.min()) + 1.15)
    fov = 36.0
    tan_x = math.tan(math.radians(fov * 0.5)) * 0.75
    dist = rm._clamp((span_x * 0.56) / tan_x + float(zs.max() - cz) * 0.55 + 0.45, 4.35, 6.20)
    return {
        "position": [round(cx, 3), 1.18, round(cz + dist, 3)],
        "target": [round(cx, 3), 0.78, round(cz, 3)],
        "fov": fov,
    }


def resolve_motion_positions(joints, quality, fixed_camera):
    """Keep the final fitted trajectory. Legacy moving shots used a framing offset."""
    quality = quality or {}
    fit = quality.get("supportFit") or {}
    if fit.get("applied") is True and quality.get("accepted", True):
        return joints, False, fit.get("segments") or []
    # rootDeltaM is a delta against the native body solver, not camera motion.
    # Only retain the historical subtraction for moving clips without a fit.
    frames = quality.get("frames")
    if not fixed_camera and isinstance(frames, list) and len(frames) == len(joints):
        delta = np.array([f.get("rootDeltaM", [0., 0., 0.]) for f in frames], dtype=float)
        if np.max(np.abs(delta[:, [0, 2]])) > .02:
            delta[:, 1] = 0.
            return joints - delta[:, None, :], True, []
    return joints, False, []


def support_sites(frame):
    """Join MotionLab's active names to their own confidence and contact mode."""
    if frame.get("state") != "support":
        return {}
    candidates = {c["part"]: c for c in frame.get("candidates", []) if "part" in c}
    sites = {}
    for entry in frame.get("supports", []):
        name = entry.get("part") if isinstance(entry, dict) else entry
        site = entry if isinstance(entry, dict) else candidates.get(name, {})
        if site.get("mode") != "candidate" and site.get("confidence", frame.get("confidence", 0)) >= .55:
            sites[name] = site.get("mode")
    return sites


def support_holds(joints, jidx, fit_segments, support, confidence, air, resets, uncertain, fps):
    """Convert explicit world-space holds to Studio joint-centre targets, end exclusive."""
    n = len(joints)
    frames = (support or {}).get("frames") or []
    if len(frames) != n:
        frames = [{} for _ in range(n)]
    sites = [support_sites(frame) for frame in frames]
    usable = np.array([not air[i] and f.get("state") != "airborne" and i not in uncertain
                       for i, f in enumerate(frames)])
    minimum = max(3, round(fps * .10))
    holds = []
    for side in ("left_", "right_"):
        for joint, surfaces in (("wrist", ["palm"]), ("ankle", ["heel", "forefoot"])):
            part = side + joint
            if part not in jidx:
                continue
            masks = np.zeros(n, dtype=bool)
            rolling = np.zeros(n, dtype=bool)
            for i, active in enumerate(sites):
                modes = [active[side+s] for s in surfaces if side+s in active]
                masks[i] = bool(modes) and all(mode == "locked" for mode in modes)
                rolling[i] = "sliding" in modes or "pivot" in modes
            # Palm/sole motion can be transient while its fitted wrist/ankle
            # stays put. Do not elevate sustained rolling or sliding into a hold.
            for seg in fit_segments:
                if seg.get("part") != part:
                    continue
                a, b = seg.get("start"), seg.get("end")
                if not (isinstance(a, int) and isinstance(b, int) and 0 <= a < b <= n):
                    continue
                if rolling[a:b].mean() < .5:
                    masks[a:b] = True
            masks &= usable
            if part in confidence:
                masks &= confidence[part] >= .45
            start = None
            for t in range(n + 1):
                if start is not None and (t == n or not masks[t] or t in resets):
                    if t - start >= minimum:
                        points = joints[start:t, jidx[part]]
                        target = np.median(points, axis=0)
                        holds.append(dict(part=part, start=start, end=t, target=target.tolist()))
                    start = None
                if t < n and masks[t] and start is None:
                    start = t
    return sorted(holds, key=lambda h: h["start"])


def retarget_motionlab_to_next03(
    data_dir,
    out_seq_path,
    out_report_path=None,
    mode="optimized",
    camera_mode="dynamic",
    ray_align=1.0,
    cam_smooth=2.0,
    auto_grab=False,
    look_override=None,
):
    data_dir = Path(data_dir)
    mot = json.loads((data_dir / "motion.json").read_text(encoding="utf-8"))
    cam_path = data_dir / "camera.json"
    cam_json = json.loads(cam_path.read_text(encoding="utf-8")) if cam_path.exists() else None
    source_fixed = cam_json is None or is_fixed_camera(cam_json)
    fixed_camera = camera_mode == "fixed" or source_fixed
    rest_path = data_dir / "rest-and-mapping.json"
    rest = json.loads(rest_path.read_text(encoding="utf-8")) if rest_path.exists() else None
    full52_path = data_dir / "full52.json"
    full52 = json.loads(full52_path.read_text(encoding="utf-8")) if full52_path.exists() else None
    mhr_path = data_dir / "mhr127-camera.json"
    mhr_cam = json.loads(mhr_path.read_text(encoding="utf-8")) if mhr_path.exists() else None
    kp70_path = data_dir / "keypoints70.json"
    kp70 = json.loads(kp70_path.read_text(encoding="utf-8")) if kp70_path.exists() else None
    sam_path = data_dir / "sam-full.npz"
    sam_npz = np.load(sam_path, allow_pickle=False) if sam_path.exists() else None
    fields_path = data_dir / "fields.json"
    fields_json = json.loads(fields_path.read_text(encoding="utf-8")) if fields_path.exists() else None
    trk_path = data_dir / "tracking.json"
    trk = json.loads(trk_path.read_text(encoding="utf-8")) if trk_path.exists() else None
    views_path = data_dir / "views.npz"
    views_npz = np.load(views_path, allow_pickle=False) if views_path.exists() else None
    body_npz_path = data_dir / "body-full.npz"
    body_npz = np.load(body_npz_path, allow_pickle=False) if body_npz_path.exists() else None
    felt = (look_override or {}).get("character") in ("felt04", "next04")

    jnames = mot["joints"]
    jidx = {n: i for i, n in enumerate(jnames)}
    fps = float(mot.get("fps", 30.0))
    N = len(mot["frames"])
    Ry180 = np.diag([-1.0, 1.0, -1.0])

    # Load SMPL-H world joints3d & local rotations
    J_world = np.array([fr["joints3d"] for fr in mot["frames"]], dtype=float)  # (N, 22, 3)
    R_smpl_loc = np.zeros((N, len(jnames), 3, 3), dtype=float)
    for t, fr in enumerate(mot["frames"]):
        for j in range(len(jnames)):
            R_smpl_loc[t, j] = R.from_quat(fr["rot"][j]).as_matrix()

    parents_smpl = rest["parents"][:len(jnames)] if rest else [-1, 0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 9, 9, 12, 13, 14, 16, 17, 18, 19]
    offsets_smpl = np.array(rest["offsetsM"][:len(jnames)], dtype=float) if rest else None

    # Compute source leg length for exact metric scale matching
    def med_dist(a, b):
        return float(np.median(np.linalg.norm(J_world[:, jidx[b]] - J_world[:, jidx[a]], axis=1)))
    src_leg_len = 0.5 * (
        med_dist("left_hip", "left_knee") + med_dist("left_knee", "left_ankle") +
        med_dist("right_hip", "right_knee") + med_dist("right_knee", "right_ankle")
    )
    anchor_xz = [float(J_world[0, 0, 0]), float(J_world[0, 0, 2])]

    # ==========================================================================
    # MODE 1: BASELINE (Faithful world-space playback for Version A & Version B)
    # ==========================================================================
    if mode == "baseline":
        # If MotionLab already supplied an audited baseline next03-sequence.json, preserve its exact
        # joint rotations, root coordinates, scale & anchorXZ so Version A & B are 100% faithful to upstream!
        ref_chk_path = data_dir / "next03-sequence.json.check.json"
        ref_seq_path = data_dir / "next03-sequence.json"
        if not felt and ref_seq_path.exists() and ref_chk_path.exists():
            ref_chk = json.loads(ref_chk_path.read_text(encoding="utf-8"))
            base_seq = json.loads(ref_seq_path.read_text(encoding="utf-8"))
            scale = float(ref_chk["scale"])
            anchor_xz = [float(ref_chk["anchorXZ"][0]), float(ref_chk["anchorXZ"][1])]
            # Clean default Studio wardrobe & dancehall scene so A/B/C share identical visual presentation
            look = json.loads(json.dumps(DEFAULT_LOOK))
            look["bodyShape"] = ref_chk.get("bodyShape", {
                "pinHeight": True, "height": 0, "headSize": 0, "shoulderWidth": 0, "legLength": 0,
                "armLength": 0, "torsoLength": 0, "chestDepth": 0, "waistWidth": 0, "hipWidth": 0,
                "muscle": 0, "limbThickness": 0, "handFootScale": 0,
            })
            if look_override:
                look.update(look_override)
            base_seq["look"] = look
            base_seq["title"] = f"{data_dir.name}-baseline-{camera_mode}"
            pelv_studio = np.array([
                rm.NEXT3_JOINTS_REST["pelvis"] + np.array(kf["pelvisOffset"], dtype=float)
                for kf in base_seq["keyframes"]
            ])
        else:
            # The supplied 03 preview has the wrong pelvis pivot and scale for 04.
            bind, offset_scale = rm.NEXT3_JOINTS_REST, 1.
            if felt:
                bind, offset_scale, _ = felt04_bind()
            leg_length = float(
                np.linalg.norm(bind["leftThigh"] - bind["leftShin"]) +
                np.linalg.norm(bind["leftShin"] - bind["leftFoot"])
            )
            scale = leg_length / max(src_leg_len, 0.4)
            pelv_studio = np.zeros((N, 3))
            kfs = []
            for t in range(N):
                pw = J_world[t, 0]
                ps = np.array([(anchor_xz[0] - pw[0]) * scale, pw[1] * scale, (anchor_xz[1] - pw[2]) * scale])
                pelv_studio[t] = ps
                pose_deg = {}
                for j, sname in enumerate(jnames):
                    n3 = SMPL_TO_NEXT3.get(sname)
                    if not n3: continue
                    M = (Ry180 @ R_smpl_loc[t, j]) if j == 0 else R_smpl_loc[t, j]
                    e = rm.mat_to_euler_xyz_minimal(M)
                    pose_deg[n3] = [round(float(rm._clamp(e[0], -85, 38)), 3), 0, 0] if n3.endswith("Toe") else [round(float(e[0]), 3), round(float(e[1]), 3), round(float(e[2]), 3)]
                po = (ps - bind["pelvis"]) / offset_scale
                kfs.append({
                    "t": round(t / fps, 6),
                    "pose": pose_deg,
                    "pelvisOffset": [round(float(x), 5) for x in po],
                    "scapula03": 0,
                    "ground": False,
                })
            look = json.loads(json.dumps(DEFAULT_LOOK))
            if look_override: look.update(look_override)
            base_seq = {
                "title": f"{data_dir.name}-baseline-{camera_mode}",
                "base": "bboy-stand",
                "fps": int(round(fps)),
                "duration": round((N - 1) / fps, 6),
                "rom": {"on": False, "profile": "guard"},
                "look": look,
                "keyframes": kfs,
            }

        cam_meta = None
        if camera_mode == "dynamic" and cam_json is not None:
            kf_ts = [kf["t"] for kf in base_seq["keyframes"]]
            init_cam, cam_track, cam_meta = build_camera_track_from_motionlab(cam_json, scale, anchor_xz, fps, keyframe_times=kf_ts)
            base_seq["camera"] = init_cam
            base_seq["cameraTrack"] = cam_track
        else:
            base_seq.pop("cameraTrack", None)
            base_seq["camera"] = compute_fixed_world_camera(pelv_studio)

        out_seq_path = Path(out_seq_path)
        out_seq_path.parent.mkdir(parents=True, exist_ok=True)
        out_seq_path.write_text(json.dumps(base_seq, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        rep = {
            "source": str(data_dir),
            "mode": "baseline",
            "targetRig": "felt04" if felt else "next03",
            "cameraMode": "fixed" if fixed_camera else camera_mode,
            "frames": N,
            "fps": fps,
            "scale": round(scale, 6),
            "anchorXZ": [round(anchor_xz[0], 6), round(anchor_xz[1], 6)],
            "cameraMeta": cam_meta,
            "uncertainFrames": trk.get("uncertain", []) if trk else [],
        }
        if out_report_path:
            p = Path(out_report_path)
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_text(json.dumps(rep, ensure_ascii=False, indent=2), encoding="utf-8")
        return rep

    # ==========================================================================
    # MODE 2: OPTIMIZED (Version C — Target Rig Retargeting & Refinement)
    # ==========================================================================
    # --- Step A: Fit uniform Next 03 bodyShape proportions + SMPL-X betas build contour ---
    if mhr_cam is not None:
        mhr_jidx = {n: i for i, n in enumerate(mhr_cam["joints"])}
        J_mhr_cam = np.array([fr["joints3d"] for fr in mhr_cam["frames"]], dtype=float)
        bind_mhr = np.array(mhr_cam["bind"]["joints3d"], dtype=float)
        body_shape, target_segs, achieved_segs = rm.fit_body_shape(J_mhr_cam, bind_mhr, mhr_jidx, sole_drop=0.088)
        prop_source = "mhr127-camera.json"
    else:
        body_shape, target_segs, achieved_segs = fit_body_shape_from_smpl(J_world, jidx)
        prop_source = "motion.json"

    # Adapt soft torso/limb build contour from SMPL-X `betas` when present (keeps exact bone lengths untouched!)
    betas_vec = None
    if rest is not None and isinstance(rest.get("betas"), list) and len(rest["betas"]) >= 2:
        betas_vec = np.array(rest["betas"], dtype=float).reshape(-1)
    elif body_npz is not None and "betas" in body_npz.files:
        betas_vec = np.array(body_npz["betas"], dtype=float).reshape(-1)
    if betas_vec is not None and len(betas_vec) >= 2 and np.all(np.isfinite(betas_vec[:2])):
        # In SMPL-X, beta[0] correlates with overall volume/height-mass, beta[1] with slim(+) vs stocky(-)
        b0 = rm._clamp(float(betas_vec[0]), -2.0, 2.0)
        b1 = rm._clamp(float(betas_vec[1]), -2.0, 2.0)
        build_idx = rm._clamp(0.55 * b0 - 0.65 * b1, -1.8, 1.8)
        body_shape["waistWidth"] = int(round(rm._clamp(-4.0 + build_idx * 5.0, -12, 10)))
        body_shape["chestDepth"] = int(round(rm._clamp(-1.0 + build_idx * 4.0, -8, 10)))
        body_shape["limbThickness"] = int(round(rm._clamp(-2.0 + build_idx * 4.5, -10, 10)))
        body_shape["muscle"] = int(round(rm._clamp(5.0 + 2.0 * abs(b0), 2, 12)))

    offset_scale = 1.
    if felt:
        # Both characters expose the Studio joint names, but only Next 03
        # implements the shape sliders. Target lengths come from the live rig.
        n3_rest, offset_scale, achieved_segs = felt04_bind()
        body_shape = {}
    else:
        warper = rm.create_proportion_warper(body_shape)
        n3_rest = {k: warper(v) for k, v in rm.NEXT3_JOINTS_REST.items()}
    n3_off = {k: (n3_rest[k] - n3_rest[rm.NEXT3_PARENTS[k]] if rm.NEXT3_PARENTS[k] else np.zeros(3)) for k in rm.NEXT3_ORDER}

    # Exact metric scale matching target rig leg length to FlowHMR SMPL-H leg length
    n3_leg_len = float(np.linalg.norm(n3_off["leftShin"]) + np.linalg.norm(n3_off["leftFoot"]))
    scale = n3_leg_len / max(src_leg_len, 0.4)

    # Transform MHR127 camera-space joints AND 4-view rotation-selected `views.npz` 70-point joints into Y-up world space!
    J_mhr_world = None
    mhr_jidx = None
    if mhr_cam is not None and cam_json is not None:
        mhr_jidx = {n: i for i, n in enumerate(mhr_cam["joints"])}
        J_mhr_cam = np.array([fr["joints3d"] for fr in mhr_cam["frames"]], dtype=float)
        J_mhr_world = np.zeros_like(J_mhr_cam)
        for t in range(N):
            Minv = np.linalg.inv(np.array(cam_json["frames"][t]["worldToCamera"], dtype=float))
            J_mhr_world[t] = (Minv[:3, :3] @ J_mhr_cam[t].T).T + Minv[:3, 3][None, :]

    v_sel = None
    v_tgt_pix = None
    v_jidx = None
    v_pix_sel = None
    J_view70_world = None
    views_rotated_count = 0
    if views_npz is not None and "selected" in views_npz.files and len(views_npz["selected"]) == N:
        v_sel = np.array(views_npz["selected"], dtype=int)
        views_rotated_count = int(np.sum(v_sel > 0))
        if "targetPixels" in views_npz.files and "jointNames" in views_npz.files:
            v_tgt_pix = np.array(views_npz["targetPixels"], dtype=float)
            v_jidx = {str(n): i for i, n in enumerate(views_npz["jointNames"])}
        if "pixels" in views_npz.files:
            pix_all = np.array(views_npz["pixels"], dtype=float)  # (N, 4, 70, 2)
            v_pix_sel = np.full((N, pix_all.shape[2], 2), np.nan, dtype=float)
            for t in range(N):
                s_i = int(v_sel[t])
                if 0 <= s_i < pix_all.shape[1]:
                    v_pix_sel[t] = pix_all[t, s_i]
        if cam_json is not None and "xyz" in views_npz.files:
            xyz_all = np.array(views_npz["xyz"], dtype=float)  # (N, 4, 70, 3) OpenCV cam meters
            J_view70_world = np.full((N, xyz_all.shape[2], 3), np.nan, dtype=float)
            for t in range(N):
                s_i = int(v_sel[t])
                if 0 <= s_i < xyz_all.shape[1]:
                    Minv = np.linalg.inv(np.array(cam_json["frames"][t]["worldToCamera"], dtype=float))
                    J_view70_world[t] = (Minv[:3, :3] @ xyz_all[t, s_i].T).T + Minv[:3, 3][None, :]

    # Load quality.json & support.json early so per-joint confidence & contact signals assist Steps B/C/D
    qual_path = data_dir / "quality.json"
    qual_json = json.loads(qual_path.read_text(encoding="utf-8")) if qual_path.exists() else None
    sup_path = data_dir / "support.json"
    sup_json = json.loads(sup_path.read_text(encoding="utf-8")) if sup_path.exists() else None

    # --- Step B: Global SMPL-H rotations in Pose Studio frame + Confidence-Aware Outlier Repair ---
    G_studio = {sname: np.zeros((N, 3, 3), dtype=float) for sname in jnames}
    for t in range(N):
        Gs = [None] * len(jnames)
        for j in range(len(jnames)):
            p = parents_smpl[j]
            if p < 0:
                Gs[j] = Ry180 @ R_smpl_loc[t, j]
            else:
                Gs[j] = Gs[p] @ R_smpl_loc[t, j]
            G_studio[jnames[j]][t] = Gs[j]

    # Map quality.json per-joint confidence (12 joints) so occluded individual joints get tighter spike protection
    q_joint_conf = {}
    q_temporal_resets = set()
    if qual_json is not None and isinstance(qual_json.get("frames"), list) and len(qual_json["frames"]) == N:
        q_jnames = qual_json.get("joints") or (list(v_jidx.keys()) if v_jidx else [])
        for qi, qn in enumerate(q_jnames):
            arr = np.ones(N, dtype=float)
            for t, fr in enumerate(qual_json["frames"]):
                jc = fr.get("jointConfidence")
                if isinstance(jc, list) and qi < len(jc):
                    arr[t] = float(jc[qi])
            q_joint_conf[str(qn)] = arr
        for fr in qual_json["frames"]:
            if fr.get("temporalReset"):
                q_temporal_resets.add(int(fr.get("f", -1)))

    uncertain_set = set(int(x) for x in (trk.get("uncertain", []) if trk else []))
    outlier_log = {}
    for sname in jnames:
        thr = 38.0 if sname in ("pelvis", "spine3", "neck", "head") else 46.0
        G_studio[sname], rep = rm.repair_rotation_outliers(G_studio[sname], None, thresh_deg=thr, name=sname)
        jc_arr = q_joint_conf.get(sname)
        # Tighter midpoint guard on tracker-uncertain OR low per-joint confidence frames
        check_ts = set(uncertain_set)
        if jc_arr is not None:
            for t in np.where(jc_arr < 0.42)[0]:
                check_ts.add(int(t))
        if check_ts:
            for t in sorted(check_ts):
                if 0 < t < N - 1:
                    mid = rm.slerp_mat(G_studio[sname][t - 1], G_studio[sname][t + 1], 0.5)
                    err = rm.geodesic_deg(G_studio[sname][t], mid)
                    lim = 24.0 if (jc_arr is not None and jc_arr[t] < 0.42) else 26.0
                    if err > lim:
                        G_studio[sname][t] = mid
                        rep.append((t, "low_conf" if (jc_arr is not None and jc_arr[t] < 0.42) else "uncertain", round(err, 1)))
        if rep:
            outlier_log[sname] = rep

    # --- Step C: World-Space Root Trajectory, 3D Camera Dolly/Pan Transfer & Multi-Source Airborne Detection ---
    def world_to_studio_pts(pts_w):
        out = np.empty_like(pts_w)
        out[..., 0] = (anchor_xz[0] - pts_w[..., 0]) * scale
        out[..., 1] = pts_w[..., 1] * scale
        out[..., 2] = (anchor_xz[1] - pts_w[..., 2]) * scale
        return out

    J_world_phys, stripped_root_delta, fit_segments = resolve_motion_positions(
        J_world, qual_json, source_fixed)
    if stripped_root_delta:
        anchor_xz = [float(J_world_phys[0, 0, 0]), float(J_world_phys[0, 0, 2])]
    J_st = world_to_studio_pts(J_world_phys)  # (N, 22, 3)

    # Extract per-frame support lock/slide hints from `support.json` (motionlab-contacts@1) when present.
    # NOTE: When `rootDeltaM` was stripped above, `support.json` was computed on the pre-stripped
    # `motion.json` (where camera-chasing shift caused planted feet to appear as sliding), so skip
    # trusting its `sliding` tag and let Pass 2 measure foot velocity directly on the grounded skeleton.
    support_sliding_mask = [False] * N
    if (not stripped_root_delta) and sup_json is not None and isinstance(sup_json.get("frames"), list) and len(sup_json["frames"]) == N:
        for t, sfr in enumerate(sup_json["frames"]):
            sups = sfr.get("supports") or []
            if not sups:
                continue
            if all(isinstance(s, dict) for s in sups):
                if all(s.get("mode") == "sliding" for s in sups):
                    support_sliding_mask[t] = True
            else:
                sup_names = {str(s) for s in sups}
                cands = [
                    c for c in (sfr.get("candidates") or [])
                    if isinstance(c, dict) and str(c.get("part")) in sup_names
                ]
                if cands and all(c.get("mode") == "sliding" for c in cands):
                    support_sliding_mask[t] = True

    # 2. Full 3D Metric Camera Dolly + Pan Transfer (zero floor sliding + true near/far zoom + SO(3) anti-jitter!)
    # Keeps the dancer bolted to their physical floor position `P_phys` while transferring BOTH horizontal
    # camera walk AND forward/backward camera dolly (from original-video apparent depth `z_mot`) onto the
    # virtual camera's 3D world position, preferring 4-view fused `views.npz` 2D hips on inverted frames!
    ray_align_stats = None
    cam_delta_w = None
    cam_smooth_eff = float(cam_smooth) if cam_smooth is not None else 2.0
    pelv_w_phys = J_world_phys[:, 0].copy()
    pelv_w_mot = J_world[:, 0].copy()

    if not fixed_camera and (kp70 is not None or v_tgt_pix is not None) and ray_align > 0.01:
        K = np.array(cam_json["flowIntrinsics"], dtype=float)
        fx, fy, cx, cy = float(K[0, 0]), float(K[1, 1]), float(K[0, 2]), float(K[1, 2])
        kidx = {n: i for i, n in enumerate(kp70["joints"])} if kp70 is not None else {}
        lhip_k, rhip_k = kidx.get("left-hip", 9), kidx.get("right-hip", 10)
        vlh = v_jidx.get("left_hip") if v_jidx else None
        vrh = v_jidx.get("right_hip") if v_jidx else None

        R_wc_raw = [np.array(fr["worldToCamera"], dtype=float)[:3, :3] for fr in cam_json["frames"]]
        t_wc_raw = [np.array(fr["worldToCamera"], dtype=float)[:3, 3] for fr in cam_json["frames"]]
        C_fixed = np.array([-R_wc_raw[t].T @ t_wc_raw[t] for t in range(N)], dtype=float)
        R_wc_s = smooth_camera_rotations_so3(R_wc_raw, sigma=cam_smooth_eff)

        # Ignore low-confidence & temporal-reset frames when estimating smooth cameraman walk/dolly
        cam_bad = np.zeros(N, dtype=bool)
        for f in uncertain_set:
            if 0 <= f < N:
                cam_bad[f] = True
        for f in q_temporal_resets:
            if 0 <= f < N:
                cam_bad[f] = True
        if qual_json is not None and isinstance(qual_json.get("frames"), list):
            for fr in qual_json["frames"]:
                f = int(fr.get("f", -1))
                if 0 <= f < N and float(fr.get("confidence", 1.0)) < 0.50:
                    cam_bad[f] = True

        p_cam_phys = np.array([R_wc_s[t] @ (pelv_w_phys[t] - C_fixed[t]) for t in range(N)], dtype=float)
        # Use original motion.json depth `z_mot` so forward/backward camera dolly (拉近/拉远) is preserved 1:1!
        z_mot_raw = np.array([(R_wc_s[t] @ (pelv_w_mot[t] - C_fixed[t]))[2] for t in range(N)], dtype=float)
        z_ok = (~cam_bad) & np.isfinite(z_mot_raw) & (z_mot_raw > 0.8)
        if np.sum(z_ok) >= 2:
            z_interp = np.interp(np.arange(N), np.where(z_ok)[0], z_mot_raw[z_ok])
            z_med = median_filter(z_interp, size=9, mode="nearest")
            z_clean = np.where(np.abs(z_interp - z_med) > 0.25, z_med, z_interp)
            z_screen = gaussian_filter1d(z_clean, sigma=3.0, mode="nearest")
        else:
            z_screen = gaussian_filter1d(p_cam_phys[:, 2], sigma=3.0, mode="nearest")

        du_before = np.zeros(N)
        dc_raw = np.zeros((N, 3), dtype=float)
        valid = np.ones(N, dtype=bool)
        used_views_2d = 0
        for t in range(N):
            hip2d = None
            # Prefer 4-view fused `views.npz` targetPixels (fixes 2D hips on upside-down/rotated Breaking frames!)
            if v_tgt_pix is not None and vlh is not None and vrh is not None and (v_sel is None or v_sel[t] >= 0):
                hp = 0.5 * (v_tgt_pix[t, vlh] + v_tgt_pix[t, vrh])
                if np.all(np.isfinite(hp)):
                    hip2d = hp
                    used_views_2d += 1
            if hip2d is None and kp70 is not None:
                px = np.array(kp70["frames"][t]["pixels"], dtype=float)
                hp = 0.5 * (px[lhip_k] + px[rhip_k])
                if np.all(np.isfinite(hp)):
                    hip2d = hp
            pc0 = R_wc_s[t] @ (pelv_w_phys[t] - C_fixed[t])
            if hip2d is not None and pc0[2] > 0.5:
                du_before[t] = (fx * pc0[0] / pc0[2] + cx) - hip2d[0]
            if (hip2d is None) or cam_bad[t] or z_screen[t] < 0.8:
                valid[t] = False
                continue
            zc = float(z_screen[t])
            pc_ray = np.array([(hip2d[0] - cx) * zc / fx, p_cam_phys[t, 1], zc], dtype=float)
            p_screen_w = C_fixed[t] + R_wc_s[t].T @ pc_ray
            dc = pelv_w_phys[t] - p_screen_w
            dc_raw[t] = [dc[0], 0.0, dc[2]]

        vi = np.where(valid)[0]
        w_ra = rm._clamp(float(ray_align), 0.0, 1.0)
        if len(vi) >= 2:
            for ax in (0, 2):
                interp = np.interp(np.arange(N), vi, dc_raw[vi, ax])
                med = median_filter(interp, size=9, mode="nearest")
                clean = np.where(np.abs(interp - med) > 0.14, med, interp)
                dc_raw[:, ax] = gaussian_filter1d(clean, sigma=3.0, mode="nearest") * w_ra
            cam_delta_w = dc_raw

            du_after = np.zeros(N)
            dist_after = np.zeros(N)
            for t in range(N):
                hip2d = None
                if v_tgt_pix is not None and vlh is not None and vrh is not None and (v_sel is None or v_sel[t] >= 0):
                    hp = 0.5 * (v_tgt_pix[t, vlh] + v_tgt_pix[t, vrh])
                    if np.all(np.isfinite(hp)):
                        hip2d = hp
                if hip2d is None and kp70 is not None:
                    px = np.array(kp70["frames"][t]["pixels"], dtype=float)
                    hp = 0.5 * (px[lhip_k] + px[rhip_k])
                    if np.all(np.isfinite(hp)):
                        hip2d = hp
                pc1 = R_wc_s[t] @ (pelv_w_phys[t] - (C_fixed[t] + cam_delta_w[t]))
                dist_after[t] = float(np.linalg.norm(pelv_w_phys[t] - (C_fixed[t] + cam_delta_w[t])))
                if hip2d is not None and pc1[2] > 0.5:
                    du_after[t] = (fx * pc1[0] / pc1[2] + cx) - hip2d[0]
            ray_align_stats = {
                "mode": "camera-3d-dolly-and-pan-transfer",
                "strippedQualityRootDelta": stripped_root_delta,
                "usedViews4Dir2D": used_views_2d,
                "weight": w_ra,
                "camSmoothSigma": round(cam_smooth_eff, 2),
                "medAbsDuBeforePx": round(float(np.median(np.abs(du_before))), 1),
                "medAbsDuAfterPx": round(float(np.median(np.abs(du_after))), 1),
                "maxAbsDuBeforePx": round(float(np.max(np.abs(du_before))), 1),
                "maxAbsDuAfterPx": round(float(np.max(np.abs(du_after))), 1),
                "camTravelWorldXzM": [round(float(np.ptp(cam_delta_w[:, 0])), 3), round(float(np.ptp(cam_delta_w[:, 2])), 3)],
                "camDollyDistRangeM": [round(float(dist_after.min()), 2), round(float(dist_after.max()), 2)],
            }

    pelv_st_seq = J_st[:, 0].copy()

    # 3. Multi-Source 2D + 3D + support.json Physics Airborne Detector
    low_px_v = None
    if v_pix_sel is not None:
        lv = np.array([np.nanmax(v_pix_sel[t, :, 1]) if np.any(np.isfinite(v_pix_sel[t, :, 1])) else np.nan for t in range(N)], dtype=float)
        if np.sum(np.isfinite(lv)) >= 2:
            ok = np.isfinite(lv)
            low_px_v = np.interp(np.arange(N), np.where(ok)[0], lv[ok])
    if low_px_v is None and trk is not None and "boxes" in trk:
        low_px_v = np.array([b[3] for b in trk["boxes"]], dtype=float)
    elif low_px_v is None and kp70 is not None:
        low_px_v = np.array([np.array(fr["pixels"])[:, 1].max() for fr in kp70["frames"]], dtype=float)

    minY_flow = J_world[:, :, 1].min(axis=1) * scale
    minY_aux = None
    if J_mhr_world is not None or J_view70_world is not None:
        minY_aux = minY_flow.copy()
        for t in range(N):
            # Prefer rotation-selected 4-view 3D when rotated view won (e.g. inverted jumps/flips!)
            if J_view70_world is not None and v_sel is not None and v_sel[t] > 0 and np.all(np.isfinite(J_view70_world[t, :21, 1])):
                minY_aux[t] = float(np.nanmin(J_view70_world[t, :, 1])) * scale
            elif J_mhr_world is not None:
                minY_aux[t] = float(J_mhr_world[t, 1:, 1].min()) * scale
        mesh_minY_3d = np.maximum(minY_flow, gaussian_filter1d(minY_aux, sigma=0.7, mode="nearest"))
    else:
        mesh_minY_3d = minY_flow

    airborne_mask, air_clearance, air_windows = rm.detect_airborne_flight(mesh_minY_3d, low_px_v, fps=fps)

    # Fuse explicit `support.json` airborne parabola intervals (contiguous >= 3 frames with lowestGapM > 0.04m)
    if sup_json is not None and isinstance(sup_json.get("frames"), list) and len(sup_json["frames"]) == N:
        sup_air = np.array([
            (fr.get("state") == "airborne" and float(fr.get("lowestGapM", 0.0)) > 0.04)
            for fr in sup_json["frames"]
        ], dtype=bool)
        t_i = 0
        while t_i < N:
            if not sup_air[t_i]:
                t_i += 1
                continue
            a = t_i
            while t_i < N and sup_air[t_i]:
                t_i += 1
            b = t_i - 1
            if (b - a + 1) >= 3 and not np.any(airborne_mask[a:b + 1]):
                gaps = np.array([max(0.0, float(sup_json["frames"][k].get("lowestGapM", 0.0))) * scale for k in range(a, b + 1)])
                pk_cm = round(float(gaps.max()) * 100.0, 1)
                if pk_cm >= 6.0:
                    for k in range(a, b + 1):
                        airborne_mask[k] = True
                        air_clearance[k] = max(float(air_clearance[k]), float(gaps[k - a]))
                    air_windows.append((int(a), int(b), pk_cm))
        air_windows.sort(key=lambda w: w[0])

    # --- Step D: Multi-Source Support Weights (FlowHMR + MHR127 + 4-view views.npz + support.json), Straight-Arm & Fingers ---
    body_min_y_st = J_st[:, :, 1].min(axis=1)
    l_hand_w = np.zeros(N)
    r_hand_w = np.zeros(N)
    l_foot_w = np.zeros(N)
    r_foot_w = np.zeros(N)
    head_w = np.zeros(N)
    mhr_contact_intent = []

    k70_idx = {n: i for i, n in enumerate(kp70["joints"])} if kp70 is not None else {}
    k70_lw = k70_idx.get("left-wrist", 62)
    k70_rw = k70_idx.get("right-wrist", 41)
    k70_lm = k70_idx.get("left-middle-tip", 50)
    k70_rm = k70_idx.get("right-middle-tip", 29)
    k70_la = k70_idx.get("left-ankle", 13)
    k70_ra = k70_idx.get("right-ankle", 14)
    k70_lt = k70_idx.get("left-big-toe-tip", 15)
    k70_rt = k70_idx.get("right-big-toe-tip", 18)
    k70_ls = k70_idx.get("left-shoulder", 5)
    k70_rs = k70_idx.get("right-shoulder", 6)
    k70_le = k70_idx.get("left-elbow", 7)
    k70_re = k70_idx.get("right-elbow", 8)
    k70_nose = k70_idx.get("nose", 0)

    for t in range(N):
        vm = body_min_y_st[t]
        ly = float(J_st[t, jidx["left_wrist"], 1] - vm)
        ry = float(J_st[t, jidx["right_wrist"], 1] - vm)
        lfy = float(min(J_st[t, jidx["left_ankle"], 1], J_st[t, jidx["left_foot"], 1]) - vm)
        rfy = float(min(J_st[t, jidx["right_ankle"], 1], J_st[t, jidx["right_foot"], 1]) - vm)
        hy = float(J_st[t, jidx["head"], 1] - vm)

        # On rotated frames (`v_sel[t] > 0`), consult 4-view rotation-selected `views.npz` 3D instead of unrotated 0-deg MHR127!
        use_rot_view = (J_view70_world is not None and v_sel is not None and v_sel[t] > 0 and np.isfinite(J_view70_world[t, k70_lw, 1]))
        if use_rot_view:
            v70 = J_view70_world[t]
            vvm = float(np.nanmin(v70[:, 1])) * scale
            ly = min(ly, float(min(v70[k70_lw, 1], v70[k70_lm, 1]) * scale - vvm))
            ry = min(ry, float(min(v70[k70_rw, 1], v70[k70_rm, 1]) * scale - vvm))
            lfy = min(lfy, float(min(v70[k70_la, 1], v70[k70_lt, 1]) * scale - vvm))
            rfy = min(rfy, float(min(v70[k70_ra, 1], v70[k70_rt, 1]) * scale - vvm))
            hy = min(hy, float(v70[k70_nose, 1] * scale - vvm))
        elif J_mhr_world is not None:
            mvm = float(J_mhr_world[t, 1:, 1].min()) * scale
            ly = min(ly, float(min(J_mhr_world[t, mhr_jidx["l_wrist"], 1], J_mhr_world[t, mhr_jidx["l_middle_null"], 1]) * scale - mvm))
            ry = min(ry, float(min(J_mhr_world[t, mhr_jidx["r_wrist"], 1], J_mhr_world[t, mhr_jidx["r_middle_null"], 1]) * scale - mvm))
            lfy = min(lfy, float(min(J_mhr_world[t, mhr_jidx["l_foot"], 1], J_mhr_world[t, mhr_jidx["l_ball"], 1]) * scale - mvm))
            rfy = min(rfy, float(min(J_mhr_world[t, mhr_jidx["r_foot"], 1], J_mhr_world[t, mhr_jidx["r_ball"], 1]) * scale - mvm))
            hy = min(hy, float(J_mhr_world[t, mhr_jidx["c_head_null"], 1] * scale - mvm))

        # Incorporate explicit `support.json` multi-part contact labels (palms / heels / forefeet / head)
        sup_parts = set()
        if sup_json is not None and len(sup_json.get("frames") or []) == N:
            sup_parts = support_sites(sup_json["frames"][t])

        if "left_palm" in sup_parts: ly = min(ly, 0.025)
        if "right_palm" in sup_parts: ry = min(ry, 0.025)
        if "left_heel" in sup_parts or "left_forefoot" in sup_parts: lfy = min(lfy, 0.025)
        if "right_heel" in sup_parts or "right_forefoot" in sup_parts: rfy = min(rfy, 0.025)
        if "head" in sup_parts: hy = min(hy, 0.03)

        mhr_contact_intent.append({
            "leftHand": round(max(0.0, ly), 4),
            "rightHand": round(max(0.0, ry), 4),
            "leftFoot": round(max(0.0, lfy), 4),
            "rightFoot": round(max(0.0, rfy), 4),
            "head": round(max(0.0, hy), 4),
        })
        if airborne_mask[t]:
            continue
        l_hand_w[t] = max(1.0 - rm._smooth(0.035, 0.13, ly), 0.85 if "left_palm" in sup_parts else 0.0)
        r_hand_w[t] = max(1.0 - rm._smooth(0.035, 0.13, ry), 0.85 if "right_palm" in sup_parts else 0.0)
        l_foot_w[t] = max(1.0 - rm._smooth(0.035, 0.12, lfy), 0.85 if ("left_heel" in sup_parts or "left_forefoot" in sup_parts) else 0.0)
        r_foot_w[t] = max(1.0 - rm._smooth(0.035, 0.12, rfy), 0.85 if ("right_heel" in sup_parts or "right_forefoot" in sup_parts) else 0.0)
        head_w[t] = max(1.0 - rm._smooth(0.045, 0.15, hy), 0.85 if "head" in sup_parts else 0.0)

    l_hand_w = gaussian_filter1d(l_hand_w, sigma=1.1, mode="nearest")
    r_hand_w = gaussian_filter1d(r_hand_w, sigma=1.1, mode="nearest")
    l_foot_w = gaussian_filter1d(l_foot_w, sigma=1.0, mode="nearest")
    r_foot_w = gaussian_filter1d(r_foot_w, sigma=1.0, mode="nearest")
    head_w = gaussian_filter1d(head_w, sigma=1.1, mode="nearest")
    # Smoothing can leak nonzero weights across takeoff/landing boundaries.
    for weights in (l_hand_w, r_hand_w, l_foot_w, r_foot_w, head_w):
        weights[airborne_mask] = 0.

    holds = [] if stripped_root_delta else support_holds(
        J_st, jidx, fit_segments, sup_json,
        q_joint_conf, airborne_mask, q_temporal_resets,
        uncertain_set | set((trk or {}).get("missed", [])), fps,
    )

    # General Multi-Source Support-Arm Straightening (FlowHMR + 4-view views.npz + MHR127 world fusion!)
    arm_straighten_frames = {"left": [], "right": []}
    arm_blend_w = {"left": np.zeros(N), "right": np.zeros(N)}
    J_mhr_st_all = world_to_studio_pts(J_mhr_world) if J_mhr_world is not None else None
    J_v70_st_all = world_to_studio_pts(J_view70_world) if J_view70_world is not None else None
    if J_mhr_st_all is not None or J_v70_st_all is not None:
        for side, p, hw in [("left", "l", l_hand_w), ("right", "r", r_hand_w)]:
            sh_m, el_m, wr_m = jidx[f"{side}_shoulder"], jidx[f"{side}_elbow"], jidx[f"{side}_wrist"]
            sh_h = mhr_jidx[f"{p}_uparm"] if mhr_jidx else -1
            el_h = mhr_jidx[f"{p}_lowarm"] if mhr_jidx else -1
            wr_h = mhr_jidx[f"{p}_wrist"] if mhr_jidx else -1
            sh_v = k70_ls if side == "left" else k70_rs
            el_v = k70_le if side == "left" else k70_re
            wr_v = k70_lw if side == "left" else k70_rw
            raw_b = np.zeros(N)
            for t in range(N):
                if hw[t] < 0.45 or airborne_mask[t]:
                    continue
                if (J_st[t, 0, 1] - J_st[t, wr_m, 1]) < 0.40:
                    continue
                u1 = J_st[t, el_m] - J_st[t, sh_m]
                v1 = J_st[t, wr_m] - J_st[t, el_m]
                flow_flex = math.degrees(math.acos(rm._clamp(float(np.dot(u1, v1) / (np.linalg.norm(u1) * np.linalg.norm(v1) + 1e-9)), -1, 1)))
                use_v70 = (J_v70_st_all is not None and v_sel is not None and v_sel[t] > 0 and np.all(np.isfinite(J_v70_st_all[t, [sh_v, el_v, wr_v]])))
                if use_v70:
                    u2 = J_v70_st_all[t, el_v] - J_v70_st_all[t, sh_v]
                    v2 = J_v70_st_all[t, wr_v] - J_v70_st_all[t, el_v]
                elif J_mhr_st_all is not None:
                    u2 = J_mhr_st_all[t, el_h] - J_mhr_st_all[t, sh_h]
                    v2 = J_mhr_st_all[t, wr_h] - J_mhr_st_all[t, el_h]
                else:
                    continue
                mhr_flex = math.degrees(math.acos(rm._clamp(float(np.dot(u2, v2) / (np.linalg.norm(u2) * np.linalg.norm(v2) + 1e-9)), -1, 1)))
                if flow_flex > 28.0 and mhr_flex < flow_flex - 14.0:
                    raw_b[t] = rm._smooth(0.45, 0.85, hw[t]) * rm._smooth(14.0, 28.0, flow_flex - mhr_flex) * 0.88
            arm_blend_w[side] = gaussian_filter1d(raw_b, sigma=1.1, mode="nearest")
            arm_straighten_frames[side] = [int(t) for t in range(N) if arm_blend_w[side][t] > 0.25]

    # Compute bilateral scapula03 protraction channel [-0.45, +1.0] from FlowHMR shoulder forward displacement in chest space
    scap03_raw = np.zeros(N)
    if offsets_smpl is not None:
        bind_l_rel = offsets_smpl[jidx["left_collar"]] + offsets_smpl[jidx["left_shoulder"]]
        bind_r_rel = offsets_smpl[jidx["right_collar"]] + offsets_smpl[jidx["right_shoulder"]]
        for t in range(N):
            Rc = G_studio["spine3"][t]
            l_rel = Rc.T @ ((J_st[t, jidx["left_shoulder"]] - J_st[t, jidx["spine3"]]) / scale)
            r_rel = Rc.T @ ((J_st[t, jidx["right_shoulder"]] - J_st[t, jidx["spine3"]]) / scale)
            dz = 0.5 * ((l_rel[2] - bind_l_rel[2]) + (r_rel[2] - bind_r_rel[2]))
            scap03_raw[t] = rm._clamp(dz / 0.042, -0.45, 1.0)
    scap03_seq = gaussian_filter1d(scap03_raw, sigma=1.5, mode="nearest")

    # 30-finger retargeting: use SAM MHR204 on upright 0-deg frames, and fall back to quality-fused
    # `full52.json` fingers on rotated/inverted frames (`v_sel[t] > 0`) where 0-deg SAM is upside down!
    sam_fingers = rm.extract_mhr_fingers(sam_npz, fields_json) if (sam_npz is not None and fields_json is not None) else None
    f52_fingers = extract_full52_fingers(full52)
    if sam_fingers is not None and f52_fingers is not None and v_sel is not None and views_rotated_count > 0:
        raw_fingers = [f52_fingers[t] if v_sel[t] > 0 else sam_fingers[t] for t in range(N)]
        finger_source = "sam-full.npz+full52(rotated)"
    elif sam_fingers is not None:
        raw_fingers = sam_fingers
        finger_source = "sam-full.npz"
    elif f52_fingers is not None:
        raw_fingers = f52_fingers
        finger_source = "full52.json"
    else:
        raw_fingers = None
        finger_source = "preset"

    # Optional general Hand-to-Foot Self-Contact detection (opt-in via --auto-grab for pure generality!)
    self_contacts = []
    if auto_grab and J_mhr_world is not None:
        # Check sustained extended hand-to-foot freezes with strict non-inverted + low-relative-speed gating
        J_mhr_st = world_to_studio_pts(J_mhr_world)
        arm_len_med = float(np.median(
            np.linalg.norm(J_mhr_st[:, mhr_jidx["l_lowarm"]] - J_mhr_st[:, mhr_jidx["l_uparm"]], axis=1) +
            np.linalg.norm(J_mhr_st[:, mhr_jidx["l_wrist"]] - J_mhr_st[:, mhr_jidx["l_lowarm"]], axis=1)
        ))
        bmin = J_mhr_st[:, 1:, 1].min(axis=1)
        for h_side, h_n3 in [("l", "leftHand"), ("r", "rightHand")]:
            oh = "r" if h_side == "l" else "l"
            best_cand = None
            for f_side, f_n3 in [("r", "rightFoot"), ("l", "leftFoot")]:
                raw_g = np.zeros(N, dtype=bool)
                for t in range(N):
                    if airborne_mask[t]: continue
                    mn = bmin[t]
                    py = J_mhr_st[t, mhr_jidx["root"], 1] - mn
                    hy_h = J_mhr_st[t, mhr_jidx["c_head_null"], 1] - mn
                    if hy_h < 0.45 or (py - hy_h) > 0.15: continue
                    sh = J_mhr_st[t, mhr_jidx[f"{h_side}_uparm"]]
                    mid = J_mhr_st[t, mhr_jidx[f"{h_side}_middle_null"]]
                    ball = J_mhr_st[t, mhr_jidx[f"{f_side}_ball"]]
                    ank = J_mhr_st[t, mhr_jidx[f"{f_side}_foot"]]
                    hy = min(J_mhr_st[t, mhr_jidx[f"{h_side}_wrist"], 1], mid[1]) - mn
                    fy = min(ank[1], ball[1]) - mn
                    ohy = min(J_mhr_st[t, mhr_jidx[f"{oh}_wrist"], 1], J_mhr_st[t, mhr_jidx[f"{oh}_middle_null"], 1]) - mn
                    if hy < 0.45 or fy < 0.45 or ohy > 0.10: continue
                    v_arm = mid - sh
                    v_to_f = ball - sh
                    ext = np.linalg.norm(v_arm) / max(arm_len_med, 0.30)
                    cos2 = float(np.dot(v_arm[:2], v_to_f[:2]) / (np.linalg.norm(v_arm[:2]) * np.linalg.norm(v_to_f[:2]) + 1e-9))
                    d2_xy = float(np.linalg.norm(mid[:2] - ball[:2]))
                    d3 = float(min(np.linalg.norm(mid - ball), np.linalg.norm(mid - ank)))
                    if ext > 0.72 and cos2 > 0.88 and d2_xy < 0.35 and d3 < 0.62:
                        raw_g[t] = True
                for t in range(1, N - 1):
                    if raw_g[t - 1] and raw_g[t + 1]: raw_g[t] = True
                t = 0
                while t < N:
                    if not raw_g[t]: t += 1; continue
                    a = t
                    while t < N and raw_g[t]: t += 1
                    b = t - 1
                    if (b - a + 1) >= 6:
                        score = (b - a + 1) + (2.0 if h_side != f_side else 0.0)
                        if best_cand is None or score > best_cand[0]:
                            best_cand = (score, a, b, f_n3)
            if best_cand is not None:
                _, a, b, f_n3 = best_cand
                w_arr = np.zeros(N)
                for k in range(max(0, a - 3), min(N, b + 4)):
                    w_arr[k] = rm._smooth(a - 3.5, a + 0.5, k) if k < a else (1.0 - rm._smooth(b - 0.5, b + 3.5, k) if k > b else 1.0)
                self_contacts.append({"hand": h_n3, "foot": f_n3, "startFrame": int(a), "endFrame": int(b), "weights": [round(float(x), 3) for x in w_arr]})

    # --- Step E: Retarget Every Frame into Studio Local Rotations ---
    def next03_scap_offset(q_scap, side_sign, u_glide):
        e = rm.mat_to_euler_xyz_minimal(q_scap)
        p_deg = rm._clamp(-side_sign * e[1], -28.0, 35.0)
        e_deg = rm._clamp(side_sign * e[2], -18.0, 30.0)
        p_rad, e_rad = math.radians(p_deg), math.radians(e_deg)
        arc = math.radians((25.0 if u_glide > 0 else 20.0) * u_glide)
        extra = 0.118 - (0.032 if u_glide >= 0 else 0.058)
        forward = extra * math.sin(arc)
        medial = extra * (1.0 - math.cos(arc))
        L = 0.032 if p_deg >= 0 else 0.058
        return np.array([-side_sign * ((L * (1.0 - math.cos(p_rad)) + medial) * 1.15), 0.036 * math.sin(e_rad), L * math.sin(p_rad) + forward])

    local_rots_all = {jid: np.zeros((N, 3, 3), dtype=float) for jid in rm.NEXT3_ORDER}
    prev_spine_x = np.zeros(5)
    prev_elbow_a = {"left": None, "right": None}
    prev_knee_a = {"left": None, "right": None}

    for t in range(N):
        R_loc = {}
        R_w = {}

        # 1. Pelvis & Spine: Biomechanically Smooth Monotonic-Arc 3-Segment Spine Solver
        # Guarantees ZERO S-bend / Z-bend counter-flexion, preserves full forward bend / hunch / backbend
        # amplitude across spineLower -> spineUpper -> torso, and matches shoulder center smoothly!
        R_p0 = G_studio["pelvis"][t]
        R_c_tgt = G_studio["spine3"][t]

        u_sc = float(scap03_seq[t])
        q_lscap = rm.slerp_mat(np.eye(3), R_c_tgt.T @ G_studio["left_collar"][t], 0.72)
        q_rscap = rm.slerp_mat(np.eye(3), R_c_tgt.T @ G_studio["right_collar"][t], 0.72)
        if felt:
            off_lsh = n3_off["leftScapula"] + q_lscap @ n3_off["leftUpperArm"]
            off_rsh = n3_off["rightScapula"] + q_rscap @ n3_off["rightUpperArm"]
        else:
            off_lsh = n3_off["leftScapula"] + next03_scap_offset(q_lscap, +1.0, u_sc)
            off_rsh = n3_off["rightScapula"] + next03_scap_offset(q_rscap, -1.0, u_sc)
        off_smid = 0.5 * (off_lsh + off_rsh)

        mp = J_st[t, 0]
        lsh_tgt = J_st[t, jidx["left_shoulder"]] - mp
        rsh_tgt = J_st[t, jidx["right_shoulder"]] - mp
        smid_tgt = 0.5 * (lsh_tgt + rsh_tgt)

        def spine_loss(x):
            dp = rm._rotvec_to_mat(float(x[0]), float(x[1]), float(x[2]))
            Rp = R_p0 @ dp
            R_rel = Rp.T @ R_c_tgt
            q_lo, q_up, q_to = distribute_spine_arc(R_rel, shift_x=x[3], shift_z=x[4], do_closure=False)
            R1 = Rp @ q_lo
            R2 = R1 @ q_up
            R3 = R2 @ q_to
            p_tor = Rp @ n3_off["spineLower"] + R1 @ n3_off["spineUpper"] + R2 @ n3_off["torso"]
            sl = p_tor + R3 @ off_lsh
            sr = p_tor + R3 @ off_rsh
            sm = p_tor + R3 @ off_smid
            ang_c = math.acos(rm._clamp((float(R3[0, 0] * R_c_tgt[0, 0] + R3[1, 0] * R_c_tgt[1, 0] + R3[2, 0] * R_c_tgt[2, 0] + R3[0, 1] * R_c_tgt[0, 1] + R3[1, 1] * R_c_tgt[1, 1] + R3[2, 1] * R_c_tgt[2, 1] + R3[0, 2] * R_c_tgt[0, 2] + R3[1, 2] * R_c_tgt[1, 2] + R3[2, 2] * R_c_tgt[2, 2]) - 1.0) * 0.5, -1.0, 1.0))
            dp_ang = math.sqrt(float(x[0] * x[0] + x[1] * x[1] + x[2] * x[2]))
            return (
                12.0 * float(np.sum((sm - smid_tgt) ** 2)) +
                3.5 * float(np.sum((sl - lsh_tgt) ** 2) + np.sum((sr - rsh_tgt) ** 2)) +
                1.20 * (ang_c * ang_c) +
                0.28 * (dp_ang * dp_ang) +
                max(0.0, dp_ang - math.radians(11.0)) ** 2 * 36.0 +
                2.5 * float(x[3] * x[3] + x[4] * x[4]) +
                0.22 * float(np.sum((x - prev_spine_x) ** 2))
            )

        res_sp = minimize(spine_loss, prev_spine_x * 0.70, method="BFGS", options={"maxiter": 12, "gtol": 4e-4})
        x_sp = res_sp.x
        dp_norm = float(np.linalg.norm(x_sp[0:3]))
        if dp_norm > math.radians(12.0):
            x_sp[0:3] *= math.radians(12.0) / dp_norm
        x_sp[3] = rm._clamp(float(x_sp[3]), -0.14, 0.14)
        x_sp[4] = rm._clamp(float(x_sp[4]), -0.14, 0.14)
        prev_spine_x = x_sp.copy()

        R_w["pelvis"] = R_p0 @ rm._rotvec_to_mat(float(x_sp[0]), float(x_sp[1]), float(x_sp[2]))
        R_loc["pelvis"] = R_w["pelvis"]
        q_lo_c, q_up_c, q_to_c = distribute_spine_arc(R_w["pelvis"].T @ R_c_tgt, shift_x=x_sp[3], shift_z=x_sp[4], do_closure=True)

        R_loc["spineLower"], R_loc["spineUpper"], R_loc["torso"] = q_lo_c, q_up_c, q_to_c
        R_w["spineLower"] = R_w["pelvis"] @ q_lo_c
        R_w["spineUpper"] = R_w["spineLower"] @ q_up_c
        R_w["torso"] = R_w["spineUpper"] @ q_to_c

        # 2. Neck & Head (direct SMPL-H deltas, zero ALIGN_CHAINS 46-deg neck kink!)
        q_neck = rm.clamp_spine_segment(R_w["torso"].T @ G_studio["neck"][t], 68.0, 68.0, 58.0, 58.0)
        R_w["neck"] = R_w["torso"] @ q_neck
        q_head = rm.clamp_spine_segment(R_w["neck"].T @ G_studio["head"][t], 52.0, 55.0, 42.0, 54.0)
        tau_n, sw_n, _, _ = rm.swing_twist_mat(q_neck, [0, 1, 0])
        tau_h, sw_h, _, _ = rm.swing_twist_mat(q_head, [0, 1, 0])
        if abs(tau_n + tau_h) > 98.0:
            sc_nh = 98.0 / abs(tau_n + tau_h)
            q_neck = rm.compose_st([sw_n[0], 0.0, sw_n[2]], [0, 1, 0], tau_n * sc_nh)
            q_head = rm.compose_st([sw_h[0], 0.0, sw_h[2]], [0, 1, 0], tau_h * sc_nh)
            R_w["neck"] = R_w["torso"] @ q_neck
        R_loc["neck"], R_loc["head"] = q_neck, q_head
        R_w["head"] = R_w["neck"] @ q_head

        # 3. Clavicles & Arms (direct SMPL-H + optional MHR127 straight-arm support fusion + continuous twist repair!)
        for side, p in [("left", "l"), ("right", "r")]:
            sc_id, ua_id, fa_id, ha_id = f"{side}Scapula", f"{side}UpperArm", f"{side}Forearm", f"{side}Hand"
            q_scap = q_lscap if side == "left" else q_rscap
            R_w[sc_id] = R_w["torso"] @ q_scap

            q_ua = R_w[sc_id].T @ G_studio[f"{side}_shoulder"][t]
            q_fa = G_studio[f"{side}_shoulder"][t].T @ G_studio[f"{side}_elbow"][t]
            q_ha = G_studio[f"{side}_elbow"][t].T @ G_studio[f"{side}_wrist"][t]

            # Align limb vectors to FlowHMR (blended toward 4-view views.npz / MHR127 on over-bent weight-bearing support arms!)
            v_ua_flow = J_st[t, jidx[f"{side}_elbow"]] - J_st[t, jidx[f"{side}_shoulder"]]
            v_fa_flow = J_st[t, jidx[f"{side}_wrist"]] - J_st[t, jidx[f"{side}_elbow"]]
            wb = float(arm_blend_w[side][t])
            sh_v = k70_ls if side == "left" else k70_rs
            el_v = k70_le if side == "left" else k70_re
            wr_v = k70_lw if side == "left" else k70_rw
            if wb > 0.01 and J_v70_st_all is not None and v_sel is not None and v_sel[t] > 0 and np.all(np.isfinite(J_v70_st_all[t, [sh_v, el_v, wr_v]])):
                v_ua_alt = J_v70_st_all[t, el_v] - J_v70_st_all[t, sh_v]
                v_fa_alt = J_v70_st_all[t, wr_v] - J_v70_st_all[t, el_v]
                v_ua_tgt = rm.unit(v_ua_flow) * (1.0 - wb) + rm.unit(v_ua_alt) * wb
                v_fa_tgt = rm.unit(v_fa_flow) * (1.0 - wb) + rm.unit(v_fa_alt) * wb
            elif wb > 0.01 and J_mhr_st_all is not None:
                v_ua_mhr = J_mhr_st_all[t, mhr_jidx[f"{p}_lowarm"]] - J_mhr_st_all[t, mhr_jidx[f"{p}_uparm"]]
                v_fa_mhr = J_mhr_st_all[t, mhr_jidx[f"{p}_wrist"]] - J_mhr_st_all[t, mhr_jidx[f"{p}_lowarm"]]
                v_ua_tgt = rm.unit(v_ua_flow) * (1.0 - wb) + rm.unit(v_ua_mhr) * wb
                v_fa_tgt = rm.unit(v_fa_flow) * (1.0 - wb) + rm.unit(v_fa_mhr) * wb
            else:
                v_ua_tgt, v_fa_tgt = v_ua_flow, v_fa_flow

            v_ua_cur = (R_w[sc_id] @ q_ua) @ n3_off[fa_id]
            if np.linalg.norm(v_ua_tgt) > 0.10:
                q_ua = R_w[sc_id].T @ (rm.rot_from_two_vecs(v_ua_cur, v_ua_tgt) @ (R_w[sc_id] @ q_ua))
            R_w[ua_id] = R_w[sc_id] @ q_ua

            v_fa_cur = (R_w[ua_id] @ q_fa) @ n3_off[ha_id]
            if np.linalg.norm(v_fa_tgt) > 0.10:
                q_fa = R_w[ua_id].T @ (rm.rot_from_two_vecs(v_fa_cur, v_fa_tgt) @ (R_w[ua_id] @ q_fa))
            R_w[fa_id] = R_w[ua_id] @ q_fa
            q_ha = R_w[fa_id].T @ G_studio[f"{side}_wrist"][t]

            q_ua, q_fa, q_ha, prev_elbow_a[side] = rm.repair_elbow_hinge(
                q_ua, q_fa, q_ha, side, n3_off[fa_id], n3_off[ha_id], prev_a=prev_elbow_a[side]
            )
            is_r = (side == "right")
            qh_l = rm.mirror_mat(q_ha) if is_r else q_ha
            tau_w, sw_w, _, _ = rm.swing_twist_mat(qh_l, [1, 0, 0])
            ext_w, uln_w = sw_w[2], sw_w[1]
            ew = math.hypot(ext_w / 108.0, uln_w / 88.0)
            if ew > 1.0:
                ext_w /= ew; uln_w /= ew
                qh_l = rm.compose_st([0.0, uln_w, ext_w], [1, 0, 0], tau_w)
                q_ha = rm.mirror_mat(qh_l) if is_r else qh_l

            R_loc[sc_id], R_loc[ua_id], R_loc[fa_id], R_loc[ha_id] = q_scap, q_ua, q_fa, q_ha
            R_w[ua_id] = R_w[sc_id] @ q_ua
            R_w[fa_id] = R_w[ua_id] @ q_fa
            R_w[ha_id] = R_w[fa_id] @ q_ha

        # 4. Legs & Feet + Forefoot 1-DOF Hinge (recomputed against compensated pelvis so world legs stay exact!)
        for side in ("left", "right"):
            th_id, sh_id, ft_id, to_id = f"{side}Thigh", f"{side}Shin", f"{side}Foot", f"{side}Toe"
            q_th = R_w["pelvis"].T @ G_studio[f"{side}_hip"][t]
            v_th_tgt = J_st[t, jidx[f"{side}_knee"]] - J_st[t, jidx[f"{side}_hip"]]
            v_th_cur = (R_w["pelvis"] @ q_th) @ n3_off[sh_id]
            if np.linalg.norm(v_th_tgt) > 0.16:
                q_th = R_w["pelvis"].T @ (rm.rot_from_two_vecs(v_th_cur, v_th_tgt) @ (R_w["pelvis"] @ q_th))
            R_w[th_id] = R_w["pelvis"] @ q_th

            q_sh = R_w[th_id].T @ G_studio[f"{side}_knee"][t]
            v_sh_tgt = J_st[t, jidx[f"{side}_ankle"]] - J_st[t, jidx[f"{side}_knee"]]
            v_sh_cur = (R_w[th_id] @ q_sh) @ n3_off[ft_id]
            if np.linalg.norm(v_sh_tgt) > 0.16:
                q_sh = R_w[th_id].T @ (rm.rot_from_two_vecs(v_sh_cur, v_sh_tgt) @ (R_w[th_id] @ q_sh))
            R_w[sh_id] = R_w[th_id] @ q_sh

            q_ft = R_w[sh_id].T @ G_studio[f"{side}_ankle"][t]
            v_ft_tgt = J_st[t, jidx[f"{side}_foot"]] - J_st[t, jidx[f"{side}_ankle"]]
            v_ft_cur = (R_w[sh_id] @ q_ft) @ n3_off[to_id]
            if np.linalg.norm(v_ft_tgt) > 0.05:
                q_ft = R_w[sh_id].T @ (rm.rot_from_two_vecs(v_ft_cur, v_ft_tgt) @ (R_w[sh_id] @ q_ft))

            q_th, q_sh, q_ft, prev_knee_a[side] = rm.repair_knee_hinge(
                q_th, q_sh, q_ft, side, n3_off[sh_id], prev_a=prev_knee_a[side]
            )
            is_r = (side == "right")
            qf_l = rm.mirror_mat(q_ft) if is_r else q_ft
            tau_a, sw_a, _, _ = rm.swing_twist_mat(qf_l, [0, 0, 1])
            pf_a, abd_a = sw_a[0], sw_a[1]
            ea = math.hypot(pf_a / (85.0 if pf_a >= 0 else 55.0), abd_a / (42.0 if abd_a >= 0 else 48.0))
            if ea > 1.0:
                pf_a /= ea; abd_a /= ea
            tau_a = rm._clamp(tau_a, -60.0, 50.0)
            qf_l = rm.compose_st([pf_a, abd_a, 0.0], [0, 0, 1], tau_a)
            q_ft = rm.mirror_mat(qf_l) if is_r else qf_l

            toe_e = rm.mat_to_euler_xyz_minimal(R_smpl_loc[t, jidx[f"{side}_foot"]])
            toe_x = rm._clamp(toe_e[0], -75.0, 35.0)
            q_to = R.from_euler("XYZ", [toe_x, 0.0, 0.0], degrees=True).as_matrix()

            R_loc[th_id], R_loc[sh_id], R_loc[ft_id], R_loc[to_id] = q_th, q_sh, q_ft, q_to
            R_w[th_id] = R_w["pelvis"] @ q_th
            R_w[sh_id] = R_w[th_id] @ q_sh
            R_w[ft_id] = R_w[sh_id] @ q_ft
            R_w[to_id] = R_w[ft_id] @ q_to

        for jid in rm.NEXT3_ORDER:
            local_rots_all[jid][t] = R_loc[jid]

    # Post-retarget local spike guard & velocity-adaptive smoothing (preserves explosive Breaking speed!)
    local_outlier_log = {}
    for jid in rm.NEXT3_ORDER:
        if jid == "pelvis": continue
        thr = 40.0 if ("Hand" in jid or "Forearm" in jid) else 44.0
        local_rots_all[jid], rep_l = rm.repair_rotation_outliers(local_rots_all[jid], None, thresh_deg=thr, name=jid)
        if rep_l: local_outlier_log[jid] = rep_l
        sig_s = 0.65 if ("Hand" in jid or "Foot" in jid) else 0.45
        local_rots_all[jid] = rm.smooth_quats_adaptive(local_rots_all[jid], sigma_slow=sig_s, sigma_fast=0.20, v_fast_deg=22.0)

    # Approximate Pass 1 FK grounding (Pass 2 inside Pose Studio refines on exact skinned mesh!)
    BONE_PAD = {
        "pelvis": 0.105, "spineLower": 0.095, "spineUpper": 0.095, "torso": 0.110,
        "neck": 0.070, "head": 0.165,
        "leftUpperArm": 0.075, "rightUpperArm": 0.075, "leftForearm": 0.055, "rightForearm": 0.055,
        "leftHand": 0.075, "rightHand": 0.075,
        "leftThigh": 0.088, "rightThigh": 0.088, "leftShin": 0.065, "rightShin": 0.065,
        "leftFoot": 0.088, "rightFoot": 0.088, "leftToe": 0.028, "rightToe": 0.028,
    }
    pelv_y_pass1 = np.zeros(N)
    for t in range(N):
        W_p = {"pelvis": pelv_st_seq[t].copy()}
        W_r = {"pelvis": local_rots_all["pelvis"][t]}
        min_y = 1e9
        for jid in rm.NEXT3_ORDER:
            par = rm.NEXT3_PARENTS[jid]
            if par is not None:
                W_p[jid] = W_p[par] + W_r[par] @ n3_off[jid]
                W_r[jid] = W_r[par] @ local_rots_all[jid][t]
            if jid in BONE_PAD:
                min_y = min(min_y, W_p[jid][1] - BONE_PAD[jid])
        crown_p = W_p["head"] + W_r["head"] @ np.array([0.0, 0.195, 0.0])
        min_y = min(min_y, crown_p[1] - 0.02)
        target_min_y = air_clearance[t] if airborne_mask[t] else 0.0
        pelv_y_pass1[t] = pelv_st_seq[t, 1] + (target_min_y - min_y)

    pelv_st_seq[:, 0] = gaussian_filter1d(pelv_st_seq[:, 0], sigma=0.75, mode="nearest")
    pelv_st_seq[:, 2] = gaussian_filter1d(pelv_st_seq[:, 2], sigma=0.90, mode="nearest")
    pelv_st_seq[:, 1] = gaussian_filter1d(pelv_y_pass1, sigma=0.60, mode="nearest")

    pelv_rest = n3_rest["pelvis"]
    frames_out = []
    for t in range(N):
        pose_deg = {}
        for jid in rm.NEXT3_ORDER:
            e = rm.mat_to_euler_xyz_minimal(local_rots_all[jid][t])
            pose_deg[jid] = (
                [round(float(rm._clamp(e[0], -85.0, 38.0)), 3), 0, 0]
                if jid in ("leftToe", "rightToe")
                else [round(float(e[0]), 3), round(float(e[1]), 3), round(float(e[2]), 3)]
            )
        p_off = (pelv_st_seq[t] - pelv_rest) / offset_scale
        kf = {
            "t": round(t / fps, 6),
            "pose": pose_deg,
            "pelvisOffset": [round(float(x), 5) for x in p_off],
            "scapula03": 0. if felt else round(float(scap03_seq[t]), 3),
            "ground": False,
        }
        if raw_fingers is not None:
            lf = rm.blend_fingers(raw_fingers[t]["left"], rm.SUPPORT_FINGERS, l_hand_w[t])
            rf = rm.blend_fingers(raw_fingers[t]["right"], rm.SUPPORT_FINGERS, r_hand_w[t])
            kf["hands"] = {
                "left": "support" if l_hand_w[t] > 0.5 else "open",
                "right": "support" if r_hand_w[t] > 0.5 else "open",
            }
            kf["fingers"] = {"left": lf, "right": rf}
        else:
            kf["hands"] = {
                "left": "support" if l_hand_w[t] > 0.5 else "relaxed",
                "right": "support" if r_hand_w[t] > 0.5 else "relaxed",
            }
        frames_out.append(kf)

    look = json.loads(json.dumps(DEFAULT_LOOK))
    if not felt:
        look["bodyShape"] = body_shape
    if look_override:
        look.update(look_override)

    cam_meta = None
    seq_obj = {
        "title": f"{data_dir.name}-optimized-{camera_mode}",
        "base": "bboy-stand",
        "fps": int(round(fps)),
        "duration": round((N - 1) / fps, 6),
        "rom": {"on": False, "profile": "guard"},
        "look": look,
        "keyframes": frames_out,
        "_mocapMeta": {
            "source": str(data_dir),
            "airborneWindows": air_windows,
            "airborneTargetClearanceM": [round(float(x), 5) for x in air_clearance],
            "airborneMask": [bool(x) for x in airborne_mask],
            "leftHandSupportWeight": [round(float(x), 3) for x in l_hand_w],
            "rightHandSupportWeight": [round(float(x), 3) for x in r_hand_w],
            "leftFootSupportWeight": [round(float(x), 3) for x in l_foot_w],
            "rightFootSupportWeight": [round(float(x), 3) for x in r_foot_w],
            "headSupportWeight": [round(float(x), 3) for x in head_w],
            "mhrContactIntent": mhr_contact_intent,
            "selfContacts": self_contacts,
            "uncertainFrames": sorted(uncertain_set),
            "supportSlidingMask": support_sliding_mask,
            "fixedCamera": fixed_camera,
            "supportHolds": holds,
        },
    }
    if camera_mode == "dynamic" and cam_json is not None:
        kf_ts = [kf["t"] for kf in frames_out]
        init_cam, cam_track, cam_meta = build_camera_track_from_motionlab(
            cam_json,
            scale,
            anchor_xz,
            fps,
            keyframe_times=kf_ts,
            cam_smooth_sigma=cam_smooth_eff,
            cam_delta_w=cam_delta_w,
        )
        seq_obj["camera"] = init_cam
        seq_obj["cameraTrack"] = cam_track
    else:
        seq_obj["camera"] = compute_fixed_world_camera(pelv_st_seq)

    out_seq_path = Path(out_seq_path)
    out_seq_path.parent.mkdir(parents=True, exist_ok=True)
    out_seq_path.write_text(json.dumps(seq_obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    rep = {
        "source": str(data_dir),
        "mode": "optimized",
        "cameraMode": "fixed" if fixed_camera else camera_mode,
        "strippedQualityRootDelta": stripped_root_delta,
        "frames": N,
        "fps": fps,
        "proportionSource": prop_source,
        "fingerSource": finger_source,
        "viewsRotatedFrames": views_rotated_count,
        "targetRig": "felt04" if felt else "next03",
        "betasContourApplied": not felt and betas_vec is not None,
        "bodyShape": body_shape,
        "scale": round(float(scale), 6),
        "anchorXZ": [round(float(anchor_xz[0]), 6), round(float(anchor_xz[1]), 6)],
        "segmentMatchCm": {
            k: {
                "target": round(target_segs[k] * 100.0, 2),
                "achieved": round(achieved_segs[k] * 100.0, 2),
                "error": round((achieved_segs[k] - target_segs[k]) * 100.0, 2),
            }
            for k in target_segs if k in achieved_segs
        },
        "cameraMeta": cam_meta,
        "rayAlignStats": ray_align_stats,
        "airborneWindows": [
            {"startFrame": a, "endFrame": b, "startSec": round(a / fps, 3), "endSec": round(b / fps, 3), "peakClearanceCm": pk}
            for a, b, pk in air_windows
        ],
        "supportArmStraightenedFrames": arm_straighten_frames,
        "selfContacts": [{"hand": sc["hand"], "foot": sc["foot"], "startFrame": sc["startFrame"], "endFrame": sc["endFrame"]} for sc in self_contacts],
        "uncertainFrames": sorted(uncertain_set),
        "repairedOutliers": outlier_log,
        "repairedLocalOutliers": local_outlier_log,
    }
    if out_report_path:
        p = Path(out_report_path)
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(json.dumps(rep, ensure_ascii=False, indent=2), encoding="utf-8")
    return rep


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="Universal MotionLab (smplx-motion@1 + motionlab-camera@1) -> Pose Studio Next 03 / Next 04 Retargeter")
    ap.add_argument("data_dir", help="MotionLab delivery directory containing motion.json (and optional camera.json, mhr127-camera.json, etc.)")
    ap.add_argument("--out", required=True, help="Output Pose Studio sequence JSON path")
    ap.add_argument("--report", help="Output diagnostic report JSON path")
    ap.add_argument("--mode", choices=["baseline", "optimized"], default="optimized", help="baseline (faithful A/B) or optimized (Version C Pass 1)")
    ap.add_argument("--camera", choices=["fixed", "dynamic"], default="dynamic", help="fixed world camera or dynamic cameraTrack from camera.json")
    ap.add_argument("--ray-align", type=float, default=1.0, help="Blend weight (0..1) for camera translation transfer preserving floor contact & 2D framing")
    ap.add_argument("--cam-smooth", type=float, default=2.0, help="SO(3) Gaussian smoothing sigma (frames) for dynamic camera stabilization (0=raw)")
    ap.add_argument("--auto-grab", action="store_true", help="Enable automatic hand-to-foot grab IK detection (for Breaking toe-grab freezes)")
    ap.add_argument("--look-json", help="Optional JSON file overriding look (wardrobe/scene/art/hair/face)")
    args = ap.parse_args()
    look_ovr = json.loads(Path(args.look_json).read_text(encoding="utf-8")) if args.look_json else None
    rep = retarget_motionlab_to_next03(
        args.data_dir,
        args.out,
        args.report,
        mode=args.mode,
        camera_mode=args.camera,
        ray_align=args.ray_align,
        cam_smooth=args.cam_smooth,
        auto_grab=args.auto_grab,
        look_override=look_ovr,
    )
    print(json.dumps(rep, ensure_ascii=False, indent=2))
