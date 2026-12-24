#!/usr/bin/env python3
"""
Reusable RGB MoCap (SAM 3D Body / MHR127) -> Pose Studio Next 03 Retargeting Pipeline.

Reads a MoCap bundle directory containing:
  - native/mhr127.json          (required: 127-joint 3D skeleton, bind pose, global/local rotations)
  - native/keypoints70.json     (optional: 2D projections & camera intrinsics K for ray-consistent depth)
  - native/sam-full.npz         (optional: pred_vertices, pred_cam_t, mhr_model_params for exact floor & fingers)

Outputs:
  - Editable Pose Studio CLI animation sequence JSON (pose-agent@4 / Next 03)
  - Detailed retargeting & diagnostic report JSON (fitted bodyShape, repaired outliers, airborne windows, contacts)

Design principles:
  1. Direct MHR127 -> Next 03 kinematics (bypasses lossy SMPL-X intermediate & eliminates spine zig-zag).
  2. Automatic continuous body-proportion matching onto Pose Studio's exact 12-param createProportionField().
  3. Automatic geodesic outlier & flip repair (1-frame and 2-frame occlusion pops) preserving real fast spins.
  4. Ray-consistent monocular depth stabilization (cleans camZ pumping while preserving 2D pixel alignment).
  5. Lossless swing-twist limb repair (ported from site/rom.js) + anatomical 4->3 spine distribution (zero false ROM).
  6. 30-finger MHR127 retargeting + support-hand flat palm blending during weight-bearing handstands/freezes.
  7. Physics-aware Breaking airborne vs grounded classifier (preserves genuine jumps while eliminating floor drift).
"""

import argparse
import json
import math
from pathlib import Path
import numpy as np
from scipy.ndimage import median_filter, gaussian_filter1d
from scipy.optimize import minimize
from scipy.signal import savgol_filter
from scipy.spatial.transform import Rotation as R, Slerp

# ==============================================================================
# 1. Exact Next 03 Rest Skeleton & createProportionField() (matching site/body-shape.js)
# ==============================================================================
NEXT3_LM = dict(
    soleY=0.0,
    footX=0.0828, footY=0.0900, footZ=-0.0208,
    kneeX=0.0820, kneeY=0.5060, kneeZ=0.0049,
    thighX=0.0815, thighY=0.9157, thighZ=0.0037,
    pelvisY=0.9633, pelvisZ=0.0082,
    waistY=1.0772, waistZ=-0.0100,
    chestY=1.2236, chestZ=-0.0200,
    shoulderX=0.1879, shoulderY=1.3701, shoulderZ=-0.0042,
    neckY=1.4096, neckZ=-0.0024,
    headY=1.5420, headZ=0.0109,
    crownY=1.7450,
    elbowX=0.4432, elbowY=1.3517, elbowZ=-0.0250,
    wristX=0.6703, wristY=1.3393, wristZ=-0.0090,
    toeX=0.0830, toeY=0.0260, toeZ=0.1250,
)

NEXT3_JOINTS_REST = {
    "pelvis":        np.array([ 0.0000, 0.9633,  0.0082]),
    "spineLower":    np.array([ 0.0000, 1.0772, -0.0100]),
    "spineUpper":    np.array([ 0.0000, 1.2236, -0.0200]),
    "torso":         np.array([ 0.0000, 1.3701, -0.0042]),
    "neck":          np.array([ 0.0000, 1.4096, -0.0024]),
    "head":          np.array([ 0.0000, 1.5420,  0.0109]),
    "leftScapula":   np.array([ 0.1879, 1.3701, -0.0042]),
    "leftUpperArm":  np.array([ 0.1879, 1.3701, -0.0042]),
    "leftForearm":   np.array([ 0.4432, 1.3517, -0.0250]),
    "leftHand":      np.array([ 0.6703, 1.3393, -0.0090]),
    "rightScapula":  np.array([-0.1879, 1.3701, -0.0042]),
    "rightUpperArm": np.array([-0.1879, 1.3701, -0.0042]),
    "rightForearm":  np.array([-0.4432, 1.3517, -0.0250]),
    "rightHand":     np.array([-0.6703, 1.3393, -0.0090]),
    "leftThigh":     np.array([ 0.0815, 0.9157,  0.0037]),
    "leftShin":      np.array([ 0.0820, 0.5060,  0.0049]),
    "leftFoot":      np.array([ 0.0828, 0.0900, -0.0208]),
    "leftToe":       np.array([ 0.0830, 0.0260,  0.1250]),
    "rightThigh":    np.array([-0.0815, 0.9157,  0.0037]),
    "rightShin":     np.array([-0.0820, 0.5060,  0.0049]),
    "rightFoot":     np.array([-0.0828, 0.0900, -0.0208]),
    "rightToe":      np.array([-0.0830, 0.0260,  0.1250]),
}

NEXT3_PARENTS = {
    "pelvis": None,
    "spineLower": "pelvis", "spineUpper": "spineLower", "torso": "spineUpper",
    "neck": "torso", "head": "neck",
    "leftScapula": "torso", "leftUpperArm": "leftScapula", "leftForearm": "leftUpperArm", "leftHand": "leftForearm",
    "rightScapula": "torso", "rightUpperArm": "rightScapula", "rightForearm": "rightUpperArm", "rightHand": "rightForearm",
    "leftThigh": "pelvis", "leftShin": "leftThigh", "leftFoot": "leftShin", "leftToe": "leftFoot",
    "rightThigh": "pelvis", "rightShin": "rightThigh", "rightFoot": "rightShin", "rightToe": "rightFoot",
}

NEXT3_ORDER = [
    "pelvis", "spineLower", "spineUpper", "torso", "neck", "head",
    "leftScapula", "leftUpperArm", "leftForearm", "leftHand",
    "rightScapula", "rightUpperArm", "rightForearm", "rightHand",
    "leftThigh", "leftShin", "leftFoot", "leftToe",
    "rightThigh", "rightShin", "rightFoot", "rightToe",
]

BODY_PARAM_SPEC = [
    ("height", -15, 15, 0.5),
    ("headSize", -25, 28, 1),
    ("shoulderWidth", -20, 25, 1),
    ("legLength", -18, 22, 1),
    ("armLength", -18, 20, 1),
    ("torsoLength", -15, 18, 1),
    ("chestDepth", -22, 30, 1),
    ("waistWidth", -26, 30, 1),
    ("hipWidth", -22, 30, 1),
    ("muscle", -24, 35, 1),
    ("limbThickness", -24, 28, 1),
    ("handFootScale", -20, 22, 1),
]

def _clamp(x, a, b): return a if x < a else (b if x > b else x)
def _mix(a, b, t): return a + (b - a) * t
def _smooth(a, b, x):
    t = _clamp((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)
def _bell(x): return math.exp(-x * x)

def create_proportion_warper(params, lm=NEXT3_LM):
    pinHeight = bool(params.get("pinHeight", True))
    hPct = params.get("height", 0) / 100.0
    head = params.get("headSize", 0) / 100.0
    shoulder = params.get("shoulderWidth", 0) / 100.0
    leg = params.get("legLength", 0) / 100.0
    arm = params.get("armLength", 0) / 100.0
    torso = params.get("torsoLength", 0) / 100.0
    chest = params.get("chestDepth", 0) / 100.0
    waist = params.get("waistWidth", 0) / 100.0
    hip = params.get("hipWidth", 0) / 100.0
    muscle = params.get("muscle", 0) / 100.0
    limb = params.get("limbThickness", 0) / 100.0
    extremity = params.get("handFootScale", 0) / 100.0

    if all(abs(params.get(k, 0)) < 1e-12 for k, *_ in BODY_PARAM_SPEC):
        return lambda p: np.array(p, dtype=float)

    baseHeight = max(0.5, lm["crownY"] - lm["soleY"])
    jawY = lm["headY"] - (lm["crownY"] - lm["headY"]) * 0.26
    headSpan = lm["crownY"] - jawY
    legSpan = lm["thighY"] - lm["footY"]
    torsoSpan = lm["shoulderY"] - lm["pelvisY"]

    dLeg = leg * legSpan
    dTorso = torso * torsoSpan
    dHeadTop = head * headSpan
    targetHeight = baseHeight * (1.0 + hPct)
    yUniform = 1.0 + hPct
    xUniform = 1.0 + hPct * 0.65
    zUniform = 1.0 + hPct * 0.65

    if pinHeight:
        rawSpan = (baseHeight + dLeg + dTorso + dHeadTop) * yUniform
        excess = rawSpan - targetHeight
        if abs(excess) > 1e-6:
            wLeg = 1.0 / (1.0 + 4.0 * abs(leg))
            wTorso = 1.0 / (1.0 + 4.0 * abs(torso))
            wSum = wLeg + wTorso
            corr = -excess / yUniform
            dLeg += corr * (wLeg / wSum)
            dTorso += corr * (wTorso / wSum)

    soleShiftY = -lm["soleY"]
    thighDy = dLeg
    kneeDy = dLeg * 0.52
    shoulderDy = dLeg + dTorso

    footX, footY, footZ = lm["footX"], lm["footY"], lm["footZ"]
    kneeX, kneeY = lm["kneeX"], lm["kneeY"]
    thighX, thighY = lm["thighX"], lm["thighY"]
    pelvisY, waistY, chestY = lm["pelvisY"], lm["waistY"], lm["chestY"]
    shoulderX, shoulderY, shoulderZ = lm["shoulderX"], lm["shoulderY"], lm["shoulderZ"]
    neckY, headY, headZ = lm["neckY"], lm["headY"], lm["headZ"]
    elbowX, elbowY, elbowZ = lm["elbowX"], lm["elbowY"], lm["elbowZ"]
    wristX, wristY, wristZ = lm["wristX"], lm["wristY"], lm["wristZ"]

    def eval_raw(x0, y0, z0):
        sd = 1.0 if x0 >= 0 else -1.0
        ax = abs(x0)
        y, z = y0, z0
        mLeg = _smooth(thighY + 0.04, thighY - 0.14, y)
        mFoot = _smooth(footY + 0.06, footY - 0.015, y)
        mKnee = _smooth(footY, kneeY, y)
        mWaist = _smooth(pelvisY - 0.06, waistY + 0.03, y)
        mChest = _smooth(waistY + 0.01, chestY + 0.08, y)
        mNeck = _smooth(shoulderY - 0.01, neckY + 0.05, y)
        mSkull = _smooth(neckY, jawY, y)
        mArm = _smooth(shoulderX * 0.62, shoulderX + 0.09, ax) * _smooth(1.15, 1.26, y)

        yShiftLeg = _mix(kneeDy * mKnee, thighDy, _smooth(kneeY, thighY, y))
        yShiftBody = _mix(yShiftLeg, shoulderDy, _smooth(pelvisY, shoulderY, y))
        trapLift = max(0.0, shoulder * 0.42 + muscle * 0.52) * 0.015 * _bell((ax - shoulderX * 0.48) / 0.078) * _bell((y - (shoulderY + 0.025)) / 0.055) * (1.0 - mSkull)
        Y = y + yShiftBody + trapLift
        if mSkull > 0:
            Y = _mix(Y, y + shoulderDy + (y - jawY) * head, mSkull)

        torsoW = _mix(_mix(hip, waist, mWaist), chest * 0.78 + muscle * 0.24, mChest)
        torsoD = _mix(_mix(hip * 0.78 + muscle * 0.16, waist * 0.82, mWaist), chest + muscle * 0.30, mChest)
        mCollar = _smooth(chestY - 0.02, shoulderY + 0.03, y)
        neckBodyW = _clamp(muscle * 0.22 + chest * 0.16 + shoulder * 0.28, -0.14, 0.16)
        headNeck = head * 0.55 if head < 0 else head * 0.20
        neckW = _clamp(neckBodyW + headNeck, -0.22, 0.20)
        neckHeadDelta = neckW - neckBodyW
        shoulderTaper = shoulder * (1.0 - 0.16 * _smooth(shoulderY, neckY, y))
        frameW = _mix(neckW, shoulderTaper, _smooth(shoulderX * 0.22, shoulderX * 0.95, ax))

        legCenterX = _mix(_mix(footX, kneeX, mKnee), thighX, _smooth(kneeY, thighY, y))
        thighMuscle = muscle * 0.38 * _bell((y - (thighY + kneeY) * 0.54) / 0.16)
        calfMuscle = muscle * 0.34 * _bell((y - (kneeY + footY) * 0.56) / 0.12)
        legW = _mix(limb * 0.72 + calfMuscle, limb * 0.85 + thighMuscle + hip * 0.35, _smooth(kneeY - 0.04, thighY - 0.12, y))
        legD = _mix(limb * 0.78 + calfMuscle * 1.05, limb * 0.90 + thighMuscle * 1.10 + hip * 0.30, _smooth(kneeY - 0.04, thighY - 0.12, y))
        hipCenterShift = hip * thighX * 0.22 * _smooth(0.0, thighX * 0.65, ax)

        xTrunk = ax * (1.0 + _mix(torsoW, frameW, mCollar))
        xLeg = legCenterX + hipCenterShift + (ax - legCenterX) * (1.0 + legW * _smooth(0.0, thighX * 0.55, ax))
        X = _mix(xTrunk, xLeg, mLeg)

        pecRelief = muscle * 0.016 * _bell((y - (chestY + 0.06)) / 0.09) * _smooth(0.0, 0.04, z) * (1.0 - _smooth(shoulderX * 0.8, shoulderX * 1.15, ax))
        mNeckHeadZ = _smooth(shoulderY - 0.02, jawY - 0.02, y) * (1.0 - _smooth(shoulderX * 0.32, shoulderX * 0.90, ax))
        zTrunk = z * (1.0 + _mix(torsoD, neckBodyW * 0.7, mNeck)) + (z - headZ) * (neckHeadDelta * 0.85 * mNeckHeadZ) + pecRelief
        zLeg = z * (1.0 + legD)
        Z = _mix(zTrunk, zLeg, mLeg)

        if mFoot > 0:
            fScale = 1.0 + extremity * 0.85
            X = _mix(X, footX + hipCenterShift + (ax - footX) * fScale, mFoot)
            Z = _mix(Z, footZ + (z - footZ) * fScale, mFoot)
            Y = _mix(Y, y * _mix(1.0, 1.0 + extremity * 0.35, _smooth(footY, 0.01, y)), mFoot * 0.5)
        if mSkull > 0:
            X = _mix(X, ax * (1.0 + head), mSkull)
            Z = _mix(Z, headZ + (z - headZ) * (1.0 + head), mSkull)
        if mArm > 0:
            dx1, dy1, dz1 = elbowX - shoulderX, elbowY - shoulderY, elbowZ - shoulderZ
            len1Sq = dx1*dx1 + dy1*dy1 + dz1*dz1 or 1e-6
            tUpper = _clamp(((ax - shoulderX)*dx1 + (y - shoulderY)*dy1 + (z - shoulderZ)*dz1) / len1Sq, 0.0, 1.0)
            dx2, dy2, dz2 = wristX - elbowX, wristY - elbowY, wristZ - elbowZ
            len2Sq = dx2*dx2 + dy2*dy2 + dz2*dz2 or 1e-6
            tFore = _clamp(((ax - elbowX)*dx2 + (y - elbowY)*dy2 + (z - elbowZ)*dz2) / len2Sq, 0.0, 1.0)
            mHand = _smooth(wristX - 0.025, wristX + 0.025, ax)
            axisX = shoulderX + dx1 * tUpper + dx2 * tFore
            axisY = shoulderY + dy1 * tUpper + dy2 * tFore
            axisZ = shoulderZ + dz1 * tUpper + dz2 * tFore
            deltoid = muscle * 0.24 * _bell((tUpper - 0.16) / 0.32)
            bicep = muscle * 0.34 * _bell((tUpper - 0.54) / 0.38)
            forearmM = muscle * 0.28 * _bell((tFore - 0.35) / 0.34)
            armRad = _mix(limb * 0.76 + muscle * 0.14 + deltoid + bicep, limb * 0.70 + forearmM, _smooth(elbowX - 0.05, elbowX + 0.05, ax))
            radScale = _mix(armRad, extremity * 0.88, mHand)
            shShiftX = shoulderX * shoulder
            armShiftX = (axisX - shoulderX) * arm + shShiftX
            armShiftY = (axisY - shoulderY) * arm + shoulderDy
            armShiftZ = (axisZ - shoulderZ) * arm
            hAxisX = _mix(axisX, wristX, mHand)
            hAxisY = _mix(axisY, wristY, mHand)
            hAxisZ = _mix(axisZ, wristZ, mHand)
            extraHandX = mHand * (ax - wristX) * (extremity * 0.88)
            capSoftY = _mix(0.72, 1.0, _smooth(0.05, 0.35, tUpper)) if (y > hAxisY and tUpper < 0.35) else 1.0
            X = _mix(X, ax + armShiftX + extraHandX + (ax - hAxisX) * (1.0 - mHand) * radScale, mArm)
            Y = _mix(Y, y + armShiftY + (y - hAxisY) * radScale * capSoftY, mArm)
            Z = _mix(Z, z + armShiftZ + (z - hAxisZ) * radScale, mArm)
        return np.array([sd * X * xUniform, (Y + soleShiftY) * yUniform, Z * zUniform])

    pSole = eval_raw(footX, lm["soleY"], footZ)
    pCrown = eval_raw(0.0, lm["crownY"], headZ)
    rawStature = max(0.3, pCrown[1] - pSole[1])
    finalYScale = (targetHeight / rawStature) if pinHeight else 1.0
    finalYOffset = -pSole[1] * finalYScale

    def warp(pt):
        r = eval_raw(float(pt[0]), float(pt[1]), float(pt[2]))
        r[1] = r[1] * finalYScale + finalYOffset
        return r

    return warp

def fit_body_shape(J127, bind_j, jidx, sole_drop=0.088):
    """Automatically fit Pose Studio Next 03 bodyShape params to MHR127 bone lengths."""
    def med_len(a, b):
        return float(np.median(np.linalg.norm(J127[:, jidx[b]] - J127[:, jidx[a]], axis=1)))

    thigh = 0.5 * (med_len("l_upleg", "l_lowleg") + med_len("r_upleg", "r_lowleg"))
    shin = 0.5 * (med_len("l_lowleg", "l_foot") + med_len("r_lowleg", "r_foot"))
    leg = thigh + shin
    foot = 0.5 * (med_len("l_foot", "l_ball") + med_len("r_foot", "r_ball"))
    upper_arm = 0.5 * (med_len("l_uparm", "l_lowarm") + med_len("r_uparm", "r_lowarm"))
    forearm = 0.5 * (med_len("l_lowarm", "l_wrist") + med_len("r_lowarm", "r_wrist"))
    arm = upper_arm + forearm
    hand = 0.5 * (np.linalg.norm(bind_j[jidx["l_middle_null"]] - bind_j[jidx["l_wrist"]]) +
                  np.linalg.norm(bind_j[jidx["r_middle_null"]] - bind_j[jidx["r_wrist"]]))
    hip_w = med_len("l_upleg", "r_upleg")
    sh_w = med_len("l_uparm", "r_uparm")

    # Bind vertical torso & stature (scaled by median/bind spine ratio)
    bind_sh_y = 0.5 * (bind_j[jidx["l_uparm"], 1] + bind_j[jidx["r_uparm"], 1])
    bind_hip_y = 0.5 * (bind_j[jidx["l_upleg"], 1] + bind_j[jidx["r_upleg"], 1])
    bind_ankle_y = 0.5 * (bind_j[jidx["l_foot"], 1] + bind_j[jidx["r_foot"], 1])
    bind_crown_y = bind_j[jidx["c_head_null"], 1] + 0.010 # top of scalp above head_null
    bind_spine_len = (
        np.linalg.norm(bind_j[jidx["c_spine1"]] - bind_j[jidx["root"]]) +
        np.linalg.norm(bind_j[jidx["c_spine2"]] - bind_j[jidx["c_spine1"]]) +
        np.linalg.norm(bind_j[jidx["c_spine3"]] - bind_j[jidx["c_spine2"]])
    )
    med_spine_len = med_len("root", "c_spine1") + med_len("c_spine1", "c_spine2") + med_len("c_spine2", "c_spine3")
    sp_scale = med_spine_len / max(bind_spine_len, 1e-4)
    torso_hip2sh = (bind_sh_y - bind_hip_y) * sp_scale
    sh2crown = bind_crown_y - bind_sh_y
    stature = (bind_crown_y - bind_ankle_y + sole_drop)

    target = dict(
        stature=stature, hip_w=hip_w, thigh=thigh, shin=shin, leg=leg, foot=foot,
        torso_hip2sh=torso_hip2sh, sh_w=sh_w, upperArm=upper_arm, forearm=forearm,
        arm=arm, hand=hand, sh2crown=sh2crown,
    )

    opt_keys = ["height", "headSize", "shoulderWidth", "legLength", "armLength", "torsoLength", "hipWidth", "handFootScale"]
    # Keep headSize in a realistic Next 03 aesthetic range [-6, +6] (~7.5-7.8 heads tall, avoiding pin-head)
    # and handFootScale in [-8, +10] so handstand palms keep faithful reach.
    bounds = [(-15, 15), (-6, 6), (-20, 25), (-18, 22), (-18, 20), (-15, 18), (-22, 30), (-8, 10)]

    def eval_segs(p):
        w = create_proportion_warper(p)
        sole = w([NEXT3_LM["footX"], NEXT3_LM["soleY"], NEXT3_LM["footZ"]])
        ft = w(NEXT3_JOINTS_REST["leftFoot"])
        toe = w(NEXT3_JOINTS_REST["leftToe"])
        kn = w(NEXT3_JOINTS_REST["leftShin"])
        th = w(NEXT3_JOINTS_REST["leftThigh"])
        sh = w(NEXT3_JOINTS_REST["leftUpperArm"])
        el = w(NEXT3_JOINTS_REST["leftForearm"])
        wr = w(NEXT3_JOINTS_REST["leftHand"])
        mt = w([0.829, 1.341, -0.015])
        cr = w([0.0, NEXT3_LM["crownY"], NEXT3_LM["headZ"]])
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
        s = eval_segs(p)
        return (
            4.5 * (s["stature"] - target["stature"])**2 +
            5.0 * (s["leg"] - target["leg"])**2 +
            2.0 * (s["thigh"] - target["thigh"])**2 +
            2.0 * (s["shin"] - target["shin"])**2 +
            6.5 * (s["torso_hip2sh"] - target["torso_hip2sh"])**2 +
            6.5 * (s["arm"] - target["arm"])**2 +
            2.0 * (s["upperArm"] - target["upperArm"])**2 +
            2.0 * (s["forearm"] - target["forearm"])**2 +
            3.5 * (s["sh_w"] - target["sh_w"])**2 +
            2.0 * (s["sh2crown"] - target["sh2crown"])**2 +
            1.5 * (s["hand"] - target["hand"])**2 +
            1.0 * (s["foot"] - target["foot"])**2 +
            0.000015 * sum((v / 20.0)**2 for v in x)
        )

    res = minimize(loss, [-2.0, -10.0, -4.0, -6.0, 12.0, 10.0, 0.0, -2.0], bounds=bounds, method="L-BFGS-B", options={"eps": 1e-3})
    shape = {
        "pinHeight": True,
        "height": 0, "headSize": 0, "shoulderWidth": 0, "legLength": 0,
        "armLength": 0, "torsoLength": 0,
        # Athletic lean B-boy contour (zero skeletal pivot shift)
        "chestDepth": -2, "waistWidth": -6, "hipWidth": 0,
        "muscle": 6, "limbThickness": -4, "handFootScale": 0,
    }
    for k, v in zip(opt_keys, res.x):
        shape[k] = round(v * 2.0) / 2.0 if k == "height" else int(round(v))

    achieved = eval_segs(shape)
    return shape, target, achieved

# ==============================================================================
# 2. Rotation & Quaternion Utilities + Next 03 ROM Lossless Limb Repair
# ==============================================================================
def unit(v, eps=1e-9):
    n = np.linalg.norm(v, axis=-1, keepdims=True)
    return v / np.maximum(n, eps)

def rot_from_two_vecs(a, b):
    """Shortest rotation matrix mapping unit vector a -> unit vector b."""
    a = a / max(np.linalg.norm(a), 1e-12)
    b = b / max(np.linalg.norm(b), 1e-12)
    c = np.cross(a, b)
    d = float(np.clip(np.dot(a, b), -1.0, 1.0))
    if d > 0.9999999:
        return np.eye(3)
    if d < -0.999999:
        axis = np.array([1.0, 0.0, 0.0]) if abs(a[0]) < 0.9 else np.array([0.0, 1.0, 0.0])
        axis = np.cross(a, axis)
        axis /= np.linalg.norm(axis)
        return R.from_rotvec(axis * math.pi).as_matrix()
    vx = np.array([[0, -c[2], c[1]], [c[2], 0, -c[0]], [-c[1], c[0], 0]])
    return np.eye(3) + vx + (vx @ vx) * (1.0 / (1.0 + d))

def geodesic_deg(R1, R2):
    M = R1.T @ R2
    tr = float(np.clip((np.trace(M) - 1.0) * 0.5, -1.0, 1.0))
    return math.degrees(math.acos(tr))

def _mat_to_quat_xyzw(M):
    """Exact Shepperd matrix -> unit quaternion (x, y, z, w) with w >= 0 (~100x faster than scipy.Rotation)."""
    m00, m01, m02 = float(M[0, 0]), float(M[0, 1]), float(M[0, 2])
    m10, m11, m12 = float(M[1, 0]), float(M[1, 1]), float(M[1, 2])
    m20, m21, m22 = float(M[2, 0]), float(M[2, 1]), float(M[2, 2])
    tr = m00 + m11 + m22
    if tr > 0.0:
        s = math.sqrt(tr + 1.0) * 2.0
        w = 0.25 * s
        x = (m21 - m12) / s
        y = (m02 - m20) / s
        z = (m10 - m01) / s
    elif m00 > m11 and m00 > m22:
        s = math.sqrt(max(1e-18, 1.0 + m00 - m11 - m22)) * 2.0
        w = (m21 - m12) / s
        x = 0.25 * s
        y = (m01 + m10) / s
        z = (m02 + m20) / s
    elif m11 > m22:
        s = math.sqrt(max(1e-18, 1.0 + m11 - m00 - m22)) * 2.0
        w = (m02 - m20) / s
        x = (m01 + m10) / s
        y = 0.25 * s
        z = (m12 + m21) / s
    else:
        s = math.sqrt(max(1e-18, 1.0 + m22 - m00 - m11)) * 2.0
        w = (m10 - m01) / s
        x = (m02 + m20) / s
        y = (m12 + m21) / s
        z = 0.25 * s
    inv = 1.0 / max(math.sqrt(x * x + y * y + z * z + w * w), 1e-15)
    if w < 0.0:
        inv = -inv
    return x * inv, y * inv, z * inv, w * inv


def _quat_to_mat(x, y, z, w):
    """Exact unit quaternion (x, y, z, w) -> 3x3 rotation matrix."""
    xx, yy, zz = x * x, y * y, z * z
    xy, xz, yz = x * y, x * z, y * z
    wx, wy, wz = w * x, w * y, w * z
    return np.array([
        [1.0 - 2.0 * (yy + zz), 2.0 * (xy - wz),       2.0 * (xz + wy)],
        [2.0 * (xy + wz),       1.0 - 2.0 * (xx + zz), 2.0 * (yz - wx)],
        [2.0 * (xz - wy),       2.0 * (yz + wx),       1.0 - 2.0 * (xx + yy)],
    ], dtype=float)


def _rotvec_to_mat(rx, ry, rz):
    """Exact Rodrigues rotation vector (radians) -> 3x3 rotation matrix."""
    th2 = rx * rx + ry * ry + rz * rz
    if th2 < 1e-16:
        return np.array([[1.0, -rz, ry], [rz, 1.0, -rx], [-ry, rx, 1.0]], dtype=float)
    th = math.sqrt(th2)
    a = math.sin(th) / th
    b = (1.0 - math.cos(th)) / th2
    return np.array([
        [1.0 - b * (ry * ry + rz * rz), b * rx * ry - a * rz,           b * rx * rz + a * ry],
        [b * rx * ry + a * rz,          1.0 - b * (rx * rx + rz * rz),  b * ry * rz - a * rx],
        [b * rx * rz - a * ry,          b * ry * rz + a * rx,           1.0 - b * (rx * rx + ry * ry)],
    ], dtype=float)


def _quat_to_rotvec_deg(x, y, z, w):
    """Exact unit quaternion (w >= 0) -> rotation vector in degrees."""
    if w < 0.0:
        x, y, z, w = -x, -y, -z, -w
    vn = math.sqrt(x * x + y * y + z * z)
    if vn < 1e-12:
        k = 2.0 * (180.0 / math.pi)
        return np.array([x * k, y * k, z * k], dtype=float)
    ang = 2.0 * math.atan2(vn, w) * (180.0 / math.pi) / vn
    return np.array([x * ang, y * ang, z * ang], dtype=float)


def slerp_mat(R1, R2, t):
    # Fast exact geodesic interpolation on SO(3)
    x, y, z, w = _mat_to_quat_xyzw(R1.T @ R2)
    vn = math.sqrt(x * x + y * y + z * z)
    if vn < 1e-12:
        return R1.copy()
    ang = 2.0 * math.atan2(vn, w) * float(t) / vn
    return R1 @ _rotvec_to_mat(x * ang, y * ang, z * ang)


def swing_twist_mat(M, axis):
    """Decompose M = R_swing @ R_twist(axis, tau_deg) matching site/rom.js (pure quaternion math)."""
    ax0, ax1, ax2 = float(axis[0]), float(axis[1]), float(axis[2])
    al = math.sqrt(ax0 * ax0 + ax1 * ax1 + ax2 * ax2)
    ax0 /= al; ax1 /= al; ax2 /= al
    qx, qy, qz, qw = _mat_to_quat_xyzw(M)
    proj = qx * ax0 + qy * ax1 + qz * ax2
    tx, ty, tz, tw = ax0 * proj, ax1 * proj, ax2 * proj, qw
    tl = math.sqrt(tx * tx + ty * ty + tz * tz + tw * tw)
    if tl < 1e-9:
        tx, ty, tz, tw = 0.0, 0.0, 0.0, 1.0
    else:
        inv = 1.0 / tl
        tx *= inv; ty *= inv; tz *= inv; tw *= inv
    tau = math.degrees(2.0 * math.atan2(tx * ax0 + ty * ax1 + tz * ax2, tw))
    tau = ((tau + 180.0) % 360.0 + 360.0) % 360.0 - 180.0
    # q_sw = q * conj(q_tw)
    sx = qw * (-tx) + qx * tw + qy * (-tz) - qz * (-ty)
    sy = qw * (-ty) - qx * (-tz) + qy * tw + qz * (-tx)
    sz = qw * (-tz) + qx * (-ty) - qy * (-tx) + qz * tw
    sw = qw * tw - qx * (-tx) - qy * (-ty) - qz * (-tz)
    sw_rv = _quat_to_rotvec_deg(sx, sy, sz, sw)
    return tau, sw_rv, None, None


def compose_st(sw_deg, axis, tau_deg):
    rad = math.pi / 180.0
    R_sw = _rotvec_to_mat(float(sw_deg[0]) * rad, float(sw_deg[1]) * rad, float(sw_deg[2]) * rad)
    ax0, ax1, ax2 = float(axis[0]), float(axis[1]), float(axis[2])
    al = math.sqrt(ax0 * ax0 + ax1 * ax1 + ax2 * ax2)
    t = float(tau_deg) * rad / al
    R_tw = _rotvec_to_mat(ax0 * t, ax1 * t, ax2 * t)
    return R_sw @ R_tw


def mirror_mat(M):
    """Mirror right-side joint rotation to left-side equivalent (q' = (x, -y, -z, w))."""
    x, y, z, w = _mat_to_quat_xyzw(M)
    return _quat_to_mat(x, -y, -z, w)

def clamp_spine_segment(M, flex_lim, ext_lim, lat_lim, rot_lim):
    tau, sw, _, _ = swing_twist_mat(M, [0, 1, 0])
    sx, sz = sw[0], sw[2]
    e = math.hypot(sx / (flex_lim if sx >= 0 else ext_lim), sz / lat_lim)
    if e > 1.0:
        sx /= e
        sz /= e
    tau = _clamp(tau, -rot_lim, rot_lim)
    return compose_st([sx, 0.0, sz], [0, 1, 0], tau)

def repair_elbow_hinge(R_upper, R_fore, R_hand, side, upper_axis, fore_axis, prev_a=None):
    """
    Temporally continuous lossless arm twist redistribution (matching site/rom.js repairLimb):
    Rotates humerus twist by +a and forearm pre-twist by -a so elbow/wrist 3D positions
    and hand world orientation stay IDENTICAL while eliminating forearm 'off' (out-of-plane)
    and keeping elbow flexion cleanly inside [-6, 165] deg without single-frame branch flips.
    """
    is_r = (side == "right")
    Ru = mirror_mat(R_upper) if is_r else R_upper
    Rf = mirror_mat(R_fore) if is_r else R_fore
    Rh = mirror_mat(R_hand) if is_r else R_hand
    ua = np.array(upper_axis, dtype=float)
    if is_r: ua = np.array([-ua[0], ua[1], ua[2]])
    ua /= np.linalg.norm(ua)
    fa = np.array(fore_axis, dtype=float)
    if is_r: fa = np.array([-fa[0], fa[1], fa[2]])
    fa /= np.linalg.norm(fa)

    # Continuous search with temporal prior prev_a (eliminates 60-103 deg branch discontinuities!)
    ua0, ua1, ua2 = float(ua[0]), float(ua[1]), float(ua[2])
    def eval_a(a_deg):
        rad = math.radians(a_deg)
        Ra = _rotvec_to_mat(ua0 * rad, ua1 * rad, ua2 * rad)
        Rf2 = Ra.T @ Rf
        tau, sw, _, _ = swing_twist_mat(Rf2, (1.0, 0.0, 0.0))
        flex = -sw[1]
        off = sw[2]
        pen = max(0.0, abs(off) - 4.0)**2 * 5.0 + abs(off) * 0.45
        if flex < -5.0: pen += (-5.0 - flex)**2 * 4.0
        if flex > 162.0: pen += (flex - 162.0)**2 * 4.0
        pen += 0.004 * (a_deg * a_deg)
        if prev_a is not None:
            pen += 0.022 * ((a_deg - prev_a) ** 2)
        return pen, off, flex

    best_a = 0.0 if prev_a is None else float(_clamp(prev_a, -90.0, 90.0))
    best_s = eval_a(best_a)[0]
    for a in range(-90, 91, 6):
        s = eval_a(a)[0]
        if s < best_s:
            best_s, best_a = s, float(a)
    for step in (2.0, 0.5):
        c = best_a
        for k in range(-4, 5):
            a = c + k * step
            s = eval_a(a)[0]
            if s < best_s:
                best_s, best_a = s, a

    Ra = R.from_rotvec(ua * math.radians(best_a)).as_matrix()
    Ru2 = Ru @ Ra
    Rf2 = Ra.T @ Rf
    # Softly clamp any residual elbow off > 18 deg or hyperextension < -8 deg
    tau, sw, _, _ = swing_twist_mat(Rf2, [1, 0, 0])
    flex = _clamp(-sw[1], -8.0, 166.0)
    off = _clamp(sw[2], -18.0, 18.0)
    Rf2_clean = compose_st([0.0, -flex, off], [1, 0, 0], tau)
    # Compensate tiny hand delta so palm orientation doesn't shift
    Rh2 = Rf2_clean.T @ Rf2 @ Rh

    if is_r:
        return mirror_mat(Ru2), mirror_mat(Rf2_clean), mirror_mat(Rh2), best_a
    return Ru2, Rf2_clean, Rh2, best_a

def repair_knee_hinge(R_thigh, R_shin, R_foot, side, thigh_axis, prev_a=None):
    """Temporally continuous lossless leg twist redistribution keeping knee valgus/varus & hyperextension clean."""
    is_r = (side == "right")
    Rt = mirror_mat(R_thigh) if is_r else R_thigh
    Rs = mirror_mat(R_shin) if is_r else R_shin
    Rf = mirror_mat(R_foot) if is_r else R_foot
    ta = np.array(thigh_axis, dtype=float)
    if is_r: ta = np.array([-ta[0], ta[1], ta[2]])
    ta /= np.linalg.norm(ta)

    ta0, ta1, ta2 = float(ta[0]), float(ta[1]), float(ta[2])
    def eval_a(a_deg):
        rad = math.radians(a_deg)
        Ra = _rotvec_to_mat(ta0 * rad, ta1 * rad, ta2 * rad)
        Rs2 = Ra.T @ Rs
        tau, sw, _, _ = swing_twist_mat(Rs2, (0.0, 1.0, 0.0))
        fl, vv = sw[0], sw[2]
        pen = max(0.0, abs(vv) - 5.0)**2 * 5.0 + abs(vv) * 0.40
        if fl < -6.0: pen += (-6.0 - fl)**2 * 4.0
        if fl > 165.0: pen += (fl - 165.0)**2 * 4.0
        pen += max(0.0, abs(tau) - 35.0)**2 * 0.5 + 0.004 * (a_deg * a_deg)
        if prev_a is not None:
            pen += 0.022 * ((a_deg - prev_a) ** 2)
        return pen

    best_a = 0.0 if prev_a is None else float(_clamp(prev_a, -60.0, 60.0))
    best_s = eval_a(best_a)
    for a in range(-60, 61, 5):
        s = eval_a(a)
        if s < best_s: best_s, best_a = s, float(a)
    for step in (1.5, 0.4):
        c = best_a
        for k in range(-4, 5):
            a = c + k * step
            s = eval_a(a)
            if s < best_s: best_s, best_a = s, a

    Ra = R.from_rotvec(ta * math.radians(best_a)).as_matrix()
    Rt2 = Rt @ Ra
    Rs2 = Ra.T @ Rs
    tau, sw, _, _ = swing_twist_mat(Rs2, [0, 1, 0])
    fl = _clamp(sw[0], -8.0, 166.0)
    s_fl = _smooth(0.0, 90.0, fl)
    er = 18.0 + (60.0 - 18.0) * s_fl
    ir = 18.0 + (50.0 - 18.0) * s_fl
    vlim = 10.0 + (20.0 - 10.0) * _smooth(0.0, 30.0, fl)
    vv = _clamp(sw[2], -vlim, vlim)
    tau_c = _clamp(tau, -ir, er)
    Rs2_c = compose_st([fl, 0.0, vv], [0, 1, 0], tau_c)
    Rf2 = Rs2_c.T @ Rs2 @ Rf

    if is_r:
        return mirror_mat(Rt2), mirror_mat(Rs2_c), mirror_mat(Rf2), best_a
    return Rt2, Rs2_c, Rf2, best_a

def mat_to_euler_xyz_minimal(M):
    """XYZ Euler degrees, choosing smaller |ex|+|ey|+|ez| equivalent (matching site/rom.js qToEuler)."""
    e = R.from_matrix(M).as_euler("XYZ", degrees=True)
    wrap = lambda a: ((a + 180.0) % 360.0 + 360.0) % 360.0 - 180.0
    a = np.array([wrap(e[0]), e[1], wrap(e[2])])
    b = np.array([wrap(a[0] + 180.0), (180.0 if a[1] >= 0 else -180.0) - a[1], wrap(a[2] + 180.0)])
    return b if np.abs(b).sum() < np.abs(a).sum() - 1e-9 else a

# ==============================================================================
# 3. Geodesic Outlier Repair & Velocity-Adaptive Smoothing on SO(3)
# ==============================================================================
def repair_rotation_outliers(G_seq, cam_z, thresh_deg=44.0, name=""):
    """
    Detect 1-frame and 2-frame geodesic flip/glitch outliers in a (N,3,3) rotation sequence
    by comparing R[t] against constant-angular-velocity slerp(R[t-1], R[t+1], 0.5)
    (and 2-frame bracket slerp(R[t-1], R[t+2], u)).
    Preserves true fast continuous spins where midpoint error is tiny!
    """
    N = len(G_seq)
    out = G_seq.copy()
    dz = np.zeros(N)
    if cam_z is not None:
        dz[1:] = np.abs(np.diff(cam_z))
    repaired = []

    # Pass 1: 1-frame spikes
    bad1 = np.zeros(N, dtype=bool)
    for t in range(1, N - 1):
        mid = slerp_mat(out[t - 1], out[t + 1], 0.5)
        err = geodesic_deg(out[t], mid)
        d_prev = geodesic_deg(out[t - 1], out[t])
        d_next = geodesic_deg(out[t], out[t + 1])
        d_span = geodesic_deg(out[t - 1], out[t + 1])
        # Trigger if midpoint error is large AND it jumps out & back (or jumps with huge camZ spike)
        eff_thresh = thresh_deg * 0.75 if (dz[t] > 0.30 or (t + 1 < N and dz[t + 1] > 0.30)) else thresh_deg
        if err > eff_thresh and min(d_prev, d_next) > eff_thresh * 0.75 and d_span < (d_prev + d_next) * 0.78:
            bad1[t] = True

    for t in range(1, N - 1):
        if bad1[t]:
            # Find nearest clean left & right
            l = t - 1
            while l > 0 and bad1[l]: l -= 1
            r = t + 1
            while r < N - 1 and bad1[r]: r += 1
            u = (t - l) / (r - l)
            out[t] = slerp_mat(out[l], out[r], u)
            repaired.append((t, "1f", round(geodesic_deg(G_seq[t], out[t]), 1)))

    # Pass 2: 2-frame spikes (e.g. f=266..267 or f=296..297)
    bad2 = np.zeros(N, dtype=bool)
    for t in range(1, N - 2):
        if bad1[t] or bad1[t + 1]: continue
        p1 = slerp_mat(out[t - 1], out[t + 2], 1.0 / 3.0)
        p2 = slerp_mat(out[t - 1], out[t + 2], 2.0 / 3.0)
        e1 = geodesic_deg(out[t], p1)
        e2 = geodesic_deg(out[t + 1], p2)
        d_in = geodesic_deg(out[t - 1], out[t])
        d_out = geodesic_deg(out[t + 1], out[t + 2])
        if max(e1, e2) > thresh_deg * 1.15 and min(d_in, d_out) > thresh_deg * 0.85 and (e1 > thresh_deg * 0.7 and e2 > thresh_deg * 0.7):
            bad2[t] = True
            bad2[t + 1] = True

    for t in range(1, N - 1):
        if bad2[t]:
            l = t - 1
            while l > 0 and bad2[l]: l -= 1
            r = t + 1
            while r < N - 1 and bad2[r]: r += 1
            u = (t - l) / (r - l)
            out[t] = slerp_mat(out[l], out[r], u)
            repaired.append((t, "2f", round(geodesic_deg(G_seq[t], out[t]), 1)))

    return out, repaired

def smooth_quats_adaptive(R_seq, sigma_slow=0.85, sigma_fast=0.35, v_fast_deg=24.0):
    """
    Velocity-adaptive hemisphere-aligned quaternion smoothing on SO(3):
    Applies gentle smoothing in steady/slow poses to remove jitter while dropping
    down to light smoothing during explosive Breaking snaps & spins!
    """
    N = len(R_seq)
    Q = R.from_matrix(R_seq).as_quat() # (N, 4) xyzw
    for t in range(1, N):
        if np.dot(Q[t], Q[t - 1]) < 0:
            Q[t] = -Q[t]
    vel = np.zeros(N)
    for t in range(1, N):
        vel[t] = geodesic_deg(R_seq[t - 1], R_seq[t])
    vel[0] = vel[1] if N > 1 else 0.0
    # Local max velocity in ±1 frame so sharp snaps aren't smeared before/after
    vel_loc = np.maximum(vel, np.maximum(np.roll(vel, 1), np.roll(vel, -1)))
    vel_loc[0], vel_loc[-1] = vel[0], vel[-1]

    Q_slow = gaussian_filter1d(Q, sigma=sigma_slow, axis=0, mode="nearest")
    Q_slow /= np.linalg.norm(Q_slow, axis=1, keepdims=True)
    Q_fast = gaussian_filter1d(Q, sigma=sigma_fast, axis=0, mode="nearest")
    Q_fast /= np.linalg.norm(Q_fast, axis=1, keepdims=True)

    out = np.empty_like(R_seq)
    for t in range(N):
        alpha = _smooth(v_fast_deg * 0.35, v_fast_deg, vel_loc[t])
        q = Q_slow[t] * (1.0 - alpha) + Q_fast[t] * alpha
        q /= max(np.linalg.norm(q), 1e-12)
        out[t] = R.from_quat(q).as_matrix()
    return out

# ==============================================================================
# 4. Ray-Consistent Depth Stabilization & Breaking Airborne Detector
# ==============================================================================
def stabilize_root_ray_consistent(J127, jidx, sam_npz, kp70, mhr):
    """
    Smooth monocular depth (pelvis Z in camera space) along the 2D projection ray
    so depth wobble is removed WITHOUT shifting 2D screen alignment!
    Returns ray-stabilized pelvis position in Pose Studio coords (+X left, +Y up, +Z front),
    plus ray-stabilized mesh lowest Y and 2D lowest pixel v per frame.
    """
    N = len(J127)
    origin = np.array(mhr["worldOriginAfterRotation"], dtype=float)
    cv2w = np.array(mhr["opencvToWorldRotation"], dtype=float)
    Ry180 = np.diag([-1.0, 1.0, -1.0])

    if sam_npz is not None and kp70 is not None:
        cam_t = sam_npz["pred_cam_t"].astype(float)
        pjc = sam_npz["pred_joint_coords"].astype(float)
        verts = sam_npz["pred_vertices"].astype(float)
        K = np.array(kp70["intrinsics"], dtype=float)
        fx, fy, cx, cy = K[0, 0], K[1, 1], K[0, 2], K[1, 2]

        # Pelvis in OpenCV camera coords
        pelv_cam = pjc[:, 1] + cam_t
        rx = pelv_cam[:, 0] / pelv_cam[:, 2]
        ry = pelv_cam[:, 1] / pelv_cam[:, 2]

        # Robust multi-stage Z stabilization:
        # 1. Median despiking (kills single-frame +0.69m pops like f=280)
        z_raw = pelv_cam[:, 2].copy()
        z_med5 = median_filter(z_raw, size=5, mode="nearest")
        z_clean = np.where(np.abs(z_raw - z_med5) > 0.14, z_med5, z_raw)
        z_med9 = median_filter(z_clean, size=9, mode="nearest")
        z_clean = np.where(np.abs(z_clean - z_med9) > 0.18, z_med9, z_clean)
        # 2. Gentle Savitzky-Golay (preserves genuine forward/back movement across stage while removing 3-10Hz pumping!)
        win = min(19, N if N % 2 == 1 else N - 1)
        z_smooth = savgol_filter(z_clean, window_length=win, polyorder=2)
        # Light smoothing on 2D ray (sigma=0.6 frames) to kill pixel quantization jitter without lag
        rx_s = gaussian_filter1d(rx, sigma=0.55, mode="nearest")
        ry_s = gaussian_filter1d(ry, sigma=0.55, mode="nearest")

        pelv_cam_new = np.column_stack([rx_s * z_smooth, ry_s * z_smooth, z_smooth])
        delta_cam = pelv_cam_new - pelv_cam

        # Shifted world coords (mhr world -> Pose Studio world via Ry180)
        v_cam_new = verts + (cam_t + delta_cam)[:, None, :]
        # Raw 2D lowest vertex pixel (from original un-shifted camera vertices so image evidence is pure!)
        v_cam_orig = verts + cam_t[:, None, :]
        low_v_idx = np.argmax(v_cam_orig[:, :, 1], axis=1)
        low_cam = v_cam_orig[np.arange(N), low_v_idx]
        low_px_v = fy * low_cam[:, 1] / low_cam[:, 2] + cy

        v_world_new = v_cam_new @ cv2w.T - origin[None, None, :]
        mesh_minY = v_world_new[:, :, 1].min(axis=1)

        J_world_new = (pjc + (cam_t + delta_cam)[:, None, :]) @ cv2w.T - origin[None, None, :]
        J_studio = J_world_new @ Ry180.T
        return J_studio, mesh_minY, low_px_v, z_raw, z_smooth

    # Fallback when only mhr127.json is provided
    J_studio = J127 @ Ry180.T
    pelv = J_studio[:, jidx["root"]].copy()
    z_raw = pelv[:, 2].copy()
    z_med = median_filter(z_raw, size=5, mode="nearest")
    z_clean = np.where(np.abs(z_raw - z_med) > 0.14, z_med, z_raw)
    win = min(19, N if N % 2 == 1 else N - 1)
    z_smooth = savgol_filter(z_clean, window_length=win, polyorder=2)
    J_studio[:, :, 2] += (z_smooth - z_raw)[:, None]
    mesh_minY = J_studio[:, :, 1].min(axis=1) - 0.04
    return J_studio, mesh_minY, None, z_raw, z_smooth

def detect_airborne_flight(mesh_minY, low_px_v=None, fps=30):
    """
    General physics-based airborne jump detector for Breaking & acrobatics.
    Distinguishes genuine flight (sharp vertical excursion above rolling floor baseline
    + 2D image upward pixel jump + ballistic arc) from slow monocular floor drift!
    Returns:
      airborne_mask (N bool), target_clearance_m (N float: 0 when grounded, >0 during flight)
    """
    N = len(mesh_minY)
    # Rolling robust floor baseline (±25 frames ≈ ±0.83s, 20th percentile)
    win = min(25, max(8, N // 6))
    floor_base = np.zeros(N)
    px_base = np.zeros(N) if low_px_v is not None else None
    for t in range(N):
        lo, hi = max(0, t - win), min(N, t + win + 1)
        floor_base[t] = np.percentile(mesh_minY[lo:hi], 22)
        if low_px_v is not None:
            px_base[t] = np.percentile(low_px_v[lo:hi], 78) # larger v = lower in image (floor)

    floor_base = gaussian_filter1d(floor_base, sigma=6.0, mode="nearest")
    lift_3d = mesh_minY - floor_base
    if low_px_v is not None:
        px_base = gaussian_filter1d(px_base, sigma=6.0, mode="nearest")
        lift_px = px_base - low_px_v # positive when lowest body point rises UP in image!
    else:
        lift_px = None

    # Core flight seed: lift_3d > 0.16 m (and if 2D pixels available, lift_px > 45 px!)
    core = lift_3d > 0.16
    if lift_px is not None:
        core &= (lift_px > 45.0)

    # Expand each contiguous flight core to exact takeoff / landing where lift drops below 0.05m (or 20px)
    airborne = np.zeros(N, dtype=bool)
    clearance = np.zeros(N, dtype=float)
    windows = []
    t = 0
    while t < N:
        if not core[t]:
            t += 1
            continue
        t0 = t
        while t < N and core[t]:
            t += 1
        t1 = t - 1
        # Require at least 3 frames of core flight (~0.10s) to reject 1-frame noise
        if (t1 - t0 + 1) < 3:
            continue
        # Expand left to takeoff
        a = t0
        while a > 0 and lift_3d[a - 1] > 0.085 and (lift_px is None or lift_px[a - 1] > 28.0):
            a -= 1
        # Expand right to landing
        b = t1
        while b < N - 1 and lift_3d[b + 1] > 0.075 and (lift_px is None or lift_px[b + 1] > 24.0):
            b += 1

        # Linearly interpolate true floor height between pre-takeoff ground and post-landing ground!
        pre_y = mesh_minY[max(0, a - 1)]
        post_y = mesh_minY[min(N - 1, b + 1)]
        for k in range(a, b + 1):
            u = (k - (a - 1)) / max(1.0, (b + 1) - (a - 1))
            local_floor = pre_y * (1.0 - u) + post_y * u
            airborne[k] = True
            clearance[k] = max(0.0, mesh_minY[k] - local_floor)
        # Ballistic parabolic polish: blend smooth gravity parabola with denoised arc so
        # mid-air height never wobbles frame-to-frame (eliminates +/-8cm single-frame bumps!)
        if b - a + 1 >= 5:
            ks = np.arange(a, b + 1, dtype=float)
            seg = clearance[a:b + 1].copy()
            seg_s = gaussian_filter1d(seg, sigma=1.15, mode="nearest")
            # Fit least-squares parabolic arch y(k) = c * (k - (a - 1)) * ((b + 1) - k) pinned to 0 at endpoints
            phi = (ks - (a - 1.0)) * ((b + 1.0) - ks)
            c_fit = float(np.dot(phi, seg_s) / max(np.dot(phi, phi), 1e-9))
            parab = np.maximum(0.0, c_fit * phi)
            clearance[a:b + 1] = np.maximum(0.0, 0.62 * parab + 0.38 * seg_s)
        windows.append((int(a), int(b), round(float(clearance[a:b + 1].max()) * 100.0, 1)))

    return airborne, clearance, windows

# ==============================================================================
# 5. Finger Extraction from MHR 204-dim Model Parameters
# ==============================================================================
FINGER_LIMITS = {
    "thumb":  [(-20, 55), (-10, 65), (-10, 80), (-30, 35), (0, 70)],
    "index":  [(-25, 90), (0, 110), (0, 80), (-20, 20)],
    "middle": [(-25, 90), (0, 110), (0, 80), (-20, 20)],
    "ring":   [(-25, 90), (0, 110), (0, 80), (-20, 20)],
    "pinky":  [(-25, 90), (0, 110), (0, 80), (-20, 20)],
}
SUPPORT_FINGERS = {
    "thumb":  [-4.0, 0.0, 0.0, 14.0, 0.0],
    "index":  [2.0, 1.0, 0.0, 8.0],
    "middle": [3.0, 1.0, 0.0, 1.0],
    "ring":   [4.0, 1.0, 0.0, -5.0],
    "pinky":  [4.0, 1.0, 0.0, -11.0],
}

def extract_mhr_fingers(sam_npz, fields_json):
    """Map MHR 204-dim finger params -> Pose Studio Next 03 fingers angles (smoothed)."""
    if sam_npz is None or fields_json is None:
        return None
    p204 = sam_npz["mhr_model_params"].astype(float)
    pnames = fields_json["params204"]
    pidx = {n: i for i, n in enumerate(pnames)}
    N = p204.shape[0]
    deg = np.degrees(p204)
    # Lightly smooth finger params so fingers look crisp, never jittery
    deg = gaussian_filter1d(deg, sigma=1.1, axis=0, mode="nearest")

    out = []
    for t in range(N):
        frame_f = {}
        for side, pref in [("left", "l"), ("right", "r")]:
            h = {}
            for d in ["index", "middle", "ring", "pinky"]:
                b1 = float(deg[t, pidx[f"{pref}_{d}1_rz"]])
                b2 = float(deg[t, pidx[f"{pref}_{d}2_rz"]])
                b3 = float(deg[t, pidx[f"{pref}_{d}3_rz"]])
                sp = float(deg[t, pidx[f"{pref}_{d}1_ry"]]) * (0.6 if side == "left" else -0.6)
                vals = [b1, b2, b3, sp]
                lims = FINGER_LIMITS[d]
                h[d] = [round(_clamp(vals[k], lims[k][0], lims[k][1]), 1) for k in range(4)]
            # Thumb: base, middle, tip, spread, opposition
            tb1 = float(deg[t, pidx[f"{pref}_thumb1_rz"]]) + 8.0
            tb2 = float(deg[t, pidx[f"{pref}_thumb2_rz"]]) * 0.85
            tb3 = float(deg[t, pidx[f"{pref}_thumb3_rz"]]) * 0.85
            tsp = -float(deg[t, pidx[f"{pref}_thumb1_ry"]]) * 0.5
            topp = max(0.0, -float(deg[t, pidx[f"{pref}_thumb1_rx"]]) * 1.1 + float(deg[t, pidx[f"{pref}_thumb0_ry"]]) * 0.6)
            tvals = [tb1, tb2, tb3, tsp, topp]
            tlims = FINGER_LIMITS["thumb"]
            h["thumb"] = [round(_clamp(tvals[k], tlims[k][0], tlims[k][1]), 1) for k in range(5)]
            frame_f[side] = h
        out.append(frame_f)
    return out

def blend_fingers(f_a, f_b, w):
    w = _clamp(w, 0.0, 1.0)
    out = {}
    for d in ["thumb", "index", "middle", "ring", "pinky"]:
        lims = FINGER_LIMITS[d]
        out[d] = [round(_clamp(f_a[d][k] * (1.0 - w) + f_b[d][k] * w, lims[k][0], lims[k][1]), 1) for k in range(len(lims))]
    return out

# ==============================================================================
# 6. Core Direct MHR127 -> Next 03 Retargeter
# ==============================================================================
def retarget_mhr127_to_next03(data_dir, out_seq_path, out_report_path=None, look_override=None):
    data_dir = Path(data_dir)
    mhr = json.loads((data_dir / "native/mhr127.json").read_text(encoding="utf-8"))
    kp70_path = data_dir / "native/keypoints70.json"
    kp70 = json.loads(kp70_path.read_text(encoding="utf-8")) if kp70_path.exists() else None
    sam_path = data_dir / "native/sam-full.npz"
    sam_npz = np.load(sam_path, allow_pickle=False) if sam_path.exists() else None
    fields_path = data_dir / "native/fields.json"
    fields_json = json.loads(fields_path.read_text(encoding="utf-8")) if fields_path.exists() else None

    jnames = mhr["joints"]
    jidx = {n: i for i, n in enumerate(jnames)}
    fps = float(mhr.get("fps", 30))
    N = len(mhr["frames"])

    J127 = np.array([fr["joints3d"] for fr in mhr["frames"]], dtype=float) # (N, 127, 3) mhr world
    G127 = np.array([R.from_quat(fr["globalRot"]).as_matrix() for fr in mhr["frames"]], dtype=float)
    bind_j = np.array(mhr["bind"]["joints3d"], dtype=float)
    bind_G = R.from_quat(mhr["bind"]["globalRot"]).as_matrix()

    native2w = np.diag([-1.0, 1.0, -1.0])
    # In Pose Studio coords (+X left, +Y up, +Z front), pure bind-delta global rotation of MHR joint j:
    # R_studio_global[t, j] = (native2w @ G127[t, j]) @ bind_G[j].T
    R_nat = native2w[None, None, :, :] @ G127 # (N, 127, 3, 3)

    # --- Step A: Fit Next 03 bodyShape proportions ---
    # Measure sole_drop from frame 0 vertices if available
    sole_drop = 0.088
    if sam_npz is not None:
        v0 = (sam_npz["pred_vertices"][0] + sam_npz["pred_cam_t"][0]) @ np.array(mhr["opencvToWorldRotation"]).T - np.array(mhr["worldOriginAfterRotation"])
        sd = float(J127[0, jidx["l_foot"], 1] - v0[:, 1].min())
        if 0.04 < sd < 0.14:
            sole_drop = sd
    body_shape, target_segs, achieved_segs = fit_body_shape(J127, bind_j, jidx, sole_drop=sole_drop)
    warper = create_proportion_warper(body_shape)
    n3_rest = {k: warper(v) for k, v in NEXT3_JOINTS_REST.items()}
    n3_off = {k: (n3_rest[k] - n3_rest[NEXT3_PARENTS[k]] if NEXT3_PARENTS[k] else np.zeros(3)) for k in NEXT3_ORDER}

    # --- Step B: Ray-consistent depth stabilization & airborne flight detection ---
    J_st, mesh_minY, low_px_v, z_raw, z_smooth = stabilize_root_ray_consistent(J127, jidx, sam_npz, kp70, mhr)
    airborne_mask, air_clearance, air_windows = detect_airborne_flight(mesh_minY, low_px_v, fps=fps)

    # --- Step C: Compute pure bind-calibrated world rotations for key MHR joints & repair outliers ---
    def basis(d, fwd):
        x = unit(d)
        y = unit(np.cross(fwd, x))
        return np.column_stack((x, y, np.cross(x, y)))

    # Build bind-to-T-pose calibration matrices (expressed in Next 03 Studio coords) for every mapped MHR joint
    # Remember: bind_j & bind_G are in MHR native coords (+X left, +Y up, +Z front) = SAME axes as Pose Studio!
    cal = {}
    # Midline joints: root, spine0..3, neck, head -> direct bind delta (identity in bind!)
    for m_name in ["root", "c_spine0", "c_spine1", "c_spine2", "c_spine3", "c_neck", "c_head", "l_clavicle", "r_clavicle"]:
        cal[m_name] = bind_G[jidx[m_name]].T

    # Limb calibration from MHR bent-A bind pose -> Next 03 exact warped T-pose bone vectors!
    for side, p in [("left", "l"), ("right", "r")]:
        hip_j, knee_j, ank_j, ball_j = jidx[f"{p}_upleg"], jidx[f"{p}_lowleg"], jidx[f"{p}_foot"], jidx[f"{p}_ball"]
        # Legs: align MHR bind bone vector -> Next 03 warped rest bone vector
        for m_name, a_j, b_j, n3_child in [
            (f"{p}_upleg", hip_j, knee_j, f"{side}Shin"),
            (f"{p}_lowleg", knee_j, ank_j, f"{side}Foot"),
            (f"{p}_transversetarsal", ank_j, ball_j, f"{side}Toe"),
            (f"{p}_ball", ank_j, ball_j, f"{side}Toe"),
        ]:
            # Rotation taking Next 03 rest dir -> MHR bind dir, then pre-multiplied by bind_G^T
            v_mhr = bind_j[b_j] - bind_j[a_j]
            v_n3 = n3_off[n3_child]
            corr = rot_from_two_vecs(v_n3, v_mhr)
            cal[m_name] = bind_G[jidx[m_name]].T @ corr

        # Arms: MHR bind is bent-elbow A-pose -> align upper arm & forearm + preserve elbow hinge plane!
        sh_j, el_j, wr_j = jidx[f"{p}_uparm"], jidx[f"{p}_lowarm"], jidx[f"{p}_wrist"]
        v_up_mhr = bind_j[el_j] - bind_j[sh_j]
        v_fo_mhr = bind_j[wr_j] - bind_j[el_j]
        plane = np.cross(v_up_mhr, v_fo_mhr) # elbow bend axis in bind pose
        # In Next 03 T-pose, left arm points +X, elbow bends toward +Z (plane = +X x +Z = -Y); right points -X, bends +Z (-X x +Z = +Y)
        v_up_n3 = n3_off[f"{side}Forearm"]
        v_fo_n3 = n3_off[f"{side}Hand"]
        # For upper arm: align v_up_n3 -> v_up_mhr, and elbow-flex forward (+Z) -> cross(plane, v_up_mhr)
        fwd_up_mhr = np.cross(plane, v_up_mhr)
        fwd_fo_mhr = np.cross(plane, v_fo_mhr)
        # Check sign so +Z (forward in Studio) aligns with forward-bending forearm!
        if np.dot(fwd_up_mhr, np.array([0, 0, 1.0])) < 0:
            fwd_up_mhr = -fwd_up_mhr
            fwd_fo_mhr = -fwd_fo_mhr
        corr_up = basis(v_up_mhr, fwd_up_mhr) @ basis(v_up_n3, np.array([0.0, 0.0, 1.0])).T
        corr_fo = basis(v_fo_mhr, fwd_fo_mhr) @ basis(v_fo_n3, np.array([0.0, 0.0, 1.0])).T
        cal[f"{p}_uparm"] = bind_G[sh_j].T @ corr_up
        cal[f"{p}_lowarm"] = bind_G[el_j].T @ corr_fo

        # Hand: align wrist -> middle finger knuckle & thumb-to-pinky palm width to Next 03 hand T-pose (+X/-X forward, +Z thumb side)
        mid1_j = jidx[f"{p}_middle1"]
        idx1_j = jidx[f"{p}_index1"]
        pnk1_j = jidx[f"{p}_pinky1"]
        v_hand_mhr = bind_j[mid1_j] - bind_j[wr_j]
        v_lat_mhr = bind_j[idx1_j] - bind_j[pnk1_j] # pinky -> index points toward +Z (thumb side) in Next 03 T-pose!
        v_hand_n3 = np.array([1.0 if side == "left" else -1.0, 0.0, 0.0])
        corr_hand = basis(v_hand_mhr, v_lat_mhr) @ basis(v_hand_n3, np.array([0.0, 0.0, 1.0])).T
        cal[f"{p}_wrist"] = bind_G[wr_j].T @ corr_hand

    # Calibrated world rotations in Pose Studio frame: Gw[m_name] has shape (N, 3, 3)
    Gw = {}
    for m_name, C in cal.items():
        Gw[m_name] = R_nat[:, jidx[m_name]] @ C[None, :, :]

    # Foot ankle direction exact alignment (merge multi-joint MHR ankle into single ankle->ball vector)
    for side, p in [("left", "l"), ("right", "r")]:
        ank_j, ball_j = jidx[f"{p}_foot"], jidx[f"{p}_ball"]
        key = f"{p}_transversetarsal"
        v_off = n3_off[f"{side}Toe"]
        for t in range(N):
            v_tgt = J_st[t, ball_j] - J_st[t, ank_j]
            if np.linalg.norm(v_tgt) > 0.05:
                v_cur = Gw[key][t] @ v_off
                Gw[key][t] = rot_from_two_vecs(v_cur, v_tgt) @ Gw[key][t]

    # --- Step D: Automatic Geodesic Outlier Repair (catches f=127, 157, 266, 280, 296 etc.) ---
    outlier_log = {}
    outlier_specs = [
        ("root", 40.0), ("c_spine3", 40.0), ("c_neck", 45.0), ("c_head", 45.0),
        ("l_upleg", 48.0), ("r_upleg", 48.0), ("l_lowleg", 52.0), ("r_lowleg", 52.0),
        ("l_transversetarsal", 58.0), ("r_transversetarsal", 58.0),
        ("l_uparm", 52.0), ("r_uparm", 52.0), ("l_lowarm", 55.0), ("r_lowarm", 55.0),
        ("l_wrist", 58.0), ("r_wrist", 58.0),
    ]
    for m_name, thr in outlier_specs:
        Gw[m_name], rep = repair_rotation_outliers(Gw[m_name], z_raw, thresh_deg=thr, name=m_name)
        if rep:
            outlier_log[m_name] = rep

    # Also repair 3D joint positions on frames where root or a limb joint was flagged as an outlier!
    J_clean = J_st.copy()
    pelv_bad = sorted({t for t, _, _ in outlier_log.get("root", [])})
    if pelv_bad:
        bad_set = set(pelv_bad)
        for t in pelv_bad:
            if 0 < t < N - 1:
                l = t - 1
                while l > 0 and l in bad_set: l -= 1
                r = t + 1
                while r < N - 1 and r in bad_set: r += 1
                u = (t - l) / (r - l)
                # Shift entire skeleton at frame t onto interpolated root position (kills f=280 16.5cm teleport!)
                root_interp = J_st[l, jidx["root"]] * (1.0 - u) + J_st[r, jidx["root"]] * u
                delta_root = root_interp - J_st[t, jidx["root"]]
                J_clean[t, 1:] = J_st[t, 1:] + delta_root[None, :]
    for m_name, rep in outlier_log.items():
        if not rep or m_name == "root": continue
        bad_ts = sorted({t for t, _, _ in rep})
        child_map = {
            "l_upleg": ["l_lowleg", "l_foot", "l_ball"],
            "r_upleg": ["r_lowleg", "r_foot", "r_ball"],
            "l_lowleg": ["l_foot", "l_ball"],
            "r_lowleg": ["r_foot", "r_ball"],
            "l_uparm": ["l_lowarm", "l_wrist", "l_middle_null"],
            "r_uparm": ["r_lowarm", "r_wrist", "r_middle_null"],
            "l_lowarm": ["l_wrist", "l_middle_null"],
            "r_lowarm": ["r_wrist", "r_middle_null"],
            "l_wrist": ["l_middle_null"],
            "r_wrist": ["r_middle_null"],
        }
        for cname in child_map.get(m_name, []):
            ci = jidx[cname]
            bad_set = set(bad_ts)
            for t in bad_ts:
                if 0 < t < N - 1:
                    l = t - 1
                    while l > 0 and l in bad_set: l -= 1
                    r = t + 1
                    while r < N - 1 and r in bad_set: r += 1
                    u = (t - l) / (r - l)
                    p_rel = (J_clean[l, ci] - J_clean[l, jidx["root"]]) * (1.0 - u) + (J_clean[r, ci] - J_clean[r, jidx["root"]]) * u
                    J_clean[t, ci] = J_clean[t, jidx["root"]] + p_rel

    # --- Step D2: Physics-Based Inverted Balance CoM-Over-Support Pitch Stabilizer ---
    # Monocular front-view estimators suffer Z-pitch ambiguity during inverted head/hand holds
    # (tilting 30-45 deg backward/forward in Side View). Gently rotate world pitch (world X)
    # around the support contact when inverted & feet elevated, keeping Front View & internal angles intact!
    body_min_y = J_clean[:, 1:, 1].min(axis=1)
    inv_pitch_raw = np.zeros(N)
    for t in range(N):
        if airborne_mask[t]: continue
        py = J_clean[t, jidx["root"], 1]
        hy = J_clean[t, jidx["c_head_null"], 1]
        mn = body_min_y[t]
        lf_y = J_clean[t, jidx["l_foot"], 1] - mn
        rf_y = J_clean[t, jidx["r_foot"], 1] - mn
        if py < hy + 0.20 or min(lf_y, rf_y) < 0.35 or (py - mn) < 0.35:
            continue
        ys = J_clean[t, 1:, 1]
        sup = J_clean[t, 1:][ys - mn < 0.08].mean(axis=0)
        com = 0.55 * J_clean[t, jidx["root"]] + 0.45 * J_clean[t, jidx["c_spine2"]]
        dv = com - sup
        lean_z = math.degrees(math.atan2(dv[2], max(0.25, dv[1])))
        if abs(lean_z) > 14.0:
            excess = math.copysign(abs(lean_z) - 14.0, lean_z)
            inv_pitch_raw[t] = -_clamp(excess * 0.55, -18.0, 18.0)
    inv_pitch_deg = gaussian_filter1d(inv_pitch_raw, sigma=2.2, mode="nearest")
    for t in range(N):
        if abs(inv_pitch_deg[t]) > 0.15:
            Rx = R.from_euler("X", inv_pitch_deg[t], degrees=True).as_matrix()
            piv = J_clean[t, jidx["root"]].copy()
            for m_name in Gw:
                Gw[m_name][t] = Rx @ Gw[m_name][t]
            J_clean[t, 1:] = piv[None, :] + (J_clean[t, 1:] - piv[None, :]) @ Rx.T

    # Velocity-adaptive smoothing on global rotations (preserves Breaking snaps & spin speed!)
    for m_name in list(Gw.keys()):
        if m_name in ("root", "c_spine0", "c_spine1", "c_spine2", "c_spine3"):
            Gw[m_name] = smooth_quats_adaptive(Gw[m_name], sigma_slow=0.80, sigma_fast=0.32, v_fast_deg=22.0)
        elif "wrist" in m_name or "tarsal" in m_name:
            Gw[m_name] = smooth_quats_adaptive(Gw[m_name], sigma_slow=0.95, sigma_fast=0.40, v_fast_deg=28.0)
        else:
            Gw[m_name] = smooth_quats_adaptive(Gw[m_name], sigma_slow=0.72, sigma_fast=0.28, v_fast_deg=26.0)

    # --- Step E: Support Weights, Bilateral scapula03 Glide & Automatic Hand-to-Foot Grab Detection ---
    raw_fingers = extract_mhr_fingers(sam_npz, fields_json)

    # Recompute clean body floor minimum (excluding body_world idx 0!) for accurate contact intent
    body_min_y = J_clean[:, 1:, 1].min(axis=1)
    l_hand_w = np.zeros(N)
    r_hand_w = np.zeros(N)
    l_foot_w = np.zeros(N)
    r_foot_w = np.zeros(N)
    head_w = np.zeros(N)
    mhr_contact_intent = []
    for t in range(N):
        vm = body_min_y[t]
        ly = float(min(J_clean[t, jidx["l_wrist"], 1], J_clean[t, jidx["l_middle_null"], 1]) - vm)
        ry = float(min(J_clean[t, jidx["r_wrist"], 1], J_clean[t, jidx["r_middle_null"], 1]) - vm)
        lfy = float(min(J_clean[t, jidx["l_foot"], 1], J_clean[t, jidx["l_ball"], 1]) - vm)
        rfy = float(min(J_clean[t, jidx["r_foot"], 1], J_clean[t, jidx["r_ball"], 1]) - vm)
        hy = float(J_clean[t, jidx["c_head_null"], 1] - vm)
        mhr_contact_intent.append({
            "leftHand": round(ly, 4), "rightHand": round(ry, 4),
            "leftFoot": round(lfy, 4), "rightFoot": round(rfy, 4),
            "head": round(hy, 4),
        })
        if airborne_mask[t]: continue
        l_hand_w[t] = 1.0 - _smooth(0.035, 0.12, ly)
        r_hand_w[t] = 1.0 - _smooth(0.035, 0.12, ry)
        l_foot_w[t] = 1.0 - _smooth(0.035, 0.12, lfy)
        r_foot_w[t] = 1.0 - _smooth(0.035, 0.12, rfy)
        head_w[t] = 1.0 - _smooth(0.045, 0.14, hy)
    l_hand_w = gaussian_filter1d(l_hand_w, sigma=1.2, mode="nearest")
    r_hand_w = gaussian_filter1d(r_hand_w, sigma=1.2, mode="nearest")
    l_foot_w = gaussian_filter1d(l_foot_w, sigma=1.1, mode="nearest")
    r_foot_w = gaussian_filter1d(r_foot_w, sigma=1.1, mode="nearest")
    head_w = gaussian_filter1d(head_w, sigma=1.2, mode="nearest")

    # Compute Next 03 bilateral scapula03 protraction channel [-0.45, +1.0] from MHR clavicle forward shift
    bind_l_rel = bind_G[jidx["c_spine3"]].T @ (bind_j[jidx["l_uparm"]] - bind_j[jidx["c_spine3"]])
    bind_r_rel = bind_G[jidx["c_spine3"]].T @ (bind_j[jidx["r_uparm"]] - bind_j[jidx["c_spine3"]])
    scap03_raw = np.zeros(N)
    for t in range(N):
        Rc = Gw["c_spine3"][t]
        l_rel = Rc.T @ (J_clean[t, jidx["l_uparm"]] - J_clean[t, jidx["c_spine3"]])
        r_rel = Rc.T @ (J_clean[t, jidx["r_uparm"]] - J_clean[t, jidx["c_spine3"]])
        dz_avg = 0.5 * ((l_rel[2] - bind_l_rel[2]) + (r_rel[2] - bind_r_rel[2]))
        # Subtract neutral standing baseline (~2.5cm forward vs bind) so standing sits near 0 and crouches reach +0.7..+1.0
        scap03_raw[t] = _clamp((dz_avg - 0.025) / 0.045, -0.45, 1.0)
    scap03_seq = gaussian_filter1d(scap03_raw, sigma=1.5, mode="nearest")

    # General Automatic Hand-to-Foot Grab Detector (Nike/Airbaby/Toe-Grab freezes in Breaking)
    arm_len_med = float(np.median(
        np.linalg.norm(J_clean[:, jidx["l_lowarm"]] - J_clean[:, jidx["l_uparm"]], axis=1) +
        np.linalg.norm(J_clean[:, jidx["l_wrist"]] - J_clean[:, jidx["l_lowarm"]], axis=1)
    ))
    self_contacts = []
    for h_side, h_n3 in [("l", "leftHand"), ("r", "rightHand")]:
        oh = "r" if h_side == "l" else "l"
        best_cand = None
        for f_side, f_n3 in [("r", "rightFoot"), ("l", "leftFoot")]:
            raw_g = np.zeros(N, dtype=bool)
            for t in range(N):
                if airborne_mask[t]: continue
                mn = body_min_y[t]
                py = J_clean[t, jidx["root"], 1] - mn
                hy_head = J_clean[t, jidx["c_head_null"], 1] - mn
                if hy_head < 0.45 or (py - hy_head) > 0.15:
                    continue
                sh = J_clean[t, jidx[f"{h_side}_uparm"]]
                mid = J_clean[t, jidx[f"{h_side}_middle_null"]]
                ball = J_clean[t, jidx[f"{f_side}_ball"]]
                ank = J_clean[t, jidx[f"{f_side}_foot"]]
                hy = min(J_clean[t, jidx[f"{h_side}_wrist"], 1], mid[1]) - mn
                fy = min(ank[1], ball[1]) - mn
                ohy = min(J_clean[t, jidx[f"{oh}_wrist"], 1], J_clean[t, jidx[f"{oh}_middle_null"], 1]) - mn
                if hy < 0.45 or fy < 0.45 or ohy > 0.10:
                    continue
                v_arm = mid - sh
                v_to_f = ball - sh
                ext = np.linalg.norm(v_arm) / max(arm_len_med, 0.30)
                cos2 = float(np.dot(v_arm[:2], v_to_f[:2]) / (np.linalg.norm(v_arm[:2]) * np.linalg.norm(v_to_f[:2]) + 1e-9))
                d2_xy = float(np.linalg.norm(mid[:2] - ball[:2]))
                d3 = float(min(np.linalg.norm(mid - ball), np.linalg.norm(mid - ank)))
                if ext > 0.72 and cos2 > 0.88 and d2_xy < 0.35 and d3 < 0.62:
                    raw_g[t] = True
            for t in range(1, N - 1):
                if raw_g[t - 1] and raw_g[t + 1]:
                    raw_g[t] = True
            t = 0
            while t < N:
                if not raw_g[t]: t += 1; continue
                a = t
                while t < N and raw_g[t]: t += 1
                b = t - 1
                if (b - a + 1) >= 6:
                    # Prefer longer/more extended leg (contralateral toe-grab beats tucked ipsilateral foot!)
                    score = (b - a + 1) + (2.0 if h_side != f_side else 0.0)
                    if best_cand is None or score > best_cand[0]:
                        best_cand = (score, a, b, f_n3)
        if best_cand is not None:
            _, a, b, f_n3 = best_cand
            w_arr = np.zeros(N)
            # Smooth 3-frame ramp-in and ramp-out around the detected grab window
            ramp = 3
            for k in range(max(0, a - ramp), min(N, b + ramp + 1)):
                if k < a:
                    w_arr[k] = _smooth(a - ramp - 0.5, a + 0.5, k)
                elif k > b:
                    w_arr[k] = 1.0 - _smooth(b - 0.5, b + ramp + 0.5, k)
                else:
                    w_arr[k] = 1.0
            self_contacts.append({
                "hand": h_n3,
                "foot": f_n3,
                "startFrame": int(a),
                "endFrame": int(b),
                "weights": [round(float(x), 3) for x in w_arr],
            })

    # Anchor XZ to frame 0 hip center so character starts nicely centered on stage
    hip_mid_src = 0.5 * (J_clean[:, jidx["l_upleg"]] + J_clean[:, jidx["r_upleg"]])
    # Pelvis position in Pose Studio so warped Next 03 hip midpoint coincides with MHR hip midpoint
    n3_hip_mid_local = 0.5 * (n3_off["leftThigh"] + n3_off["rightThigh"])
    pelv_world_seq = np.zeros((N, 3))
    for t in range(N):
        pelv_world_seq[t] = hip_mid_src[t] - Gw["root"][t] @ n3_hip_mid_local
    anchor_xz = np.array([pelv_world_seq[0, 0], 0.0, pelv_world_seq[0, 2]])
    pelv_world_seq[:, 0] -= anchor_xz[0]
    pelv_world_seq[:, 2] -= anchor_xz[2]
    # Also shift J_clean XZ by same anchor so world-space checks match
    J_anchored = J_clean.copy()
    J_anchored[:, :, 0] -= anchor_xz[0]
    J_anchored[:, :, 2] -= anchor_xz[2]

    # Precompute finger-tip/toe/head/back surface pads on warped Next 03 skeleton for Pass 1 grounding
    # (Pass 2 inside headless Pose Studio will refine to exact sub-millimeter skinned mesh minY!)
    pelv_rest = n3_rest["pelvis"]
    frames_out = []
    local_rots_all = {jid: np.zeros((N, 3, 3)) for jid in NEXT3_ORDER}

    # Helper matching site/jointfix.js updateScapula() exact shoulder translation in torso space
    def next03_scap_offset(q_scap, side_sign, u_glide):
        # Extract protraction (pDeg) and elevation (eDeg) matching scapPE in jointfix.js
        # In Next 03: +X left, +Y up, +Z front -> local protraction is yaw around Y (-side*ry), elevation is roll (+side*rz)
        e = mat_to_euler_xyz_minimal(q_scap)
        p_deg = _clamp(-side_sign * e[1], -28.0, 35.0)
        e_deg = _clamp(side_sign * e[2], -18.0, 30.0)
        p_rad, e_rad = math.radians(p_deg), math.radians(e_deg)
        arc = math.radians((25.0 if u_glide > 0 else 20.0) * u_glide)
        extra = 0.118 - (0.032 if u_glide >= 0 else 0.058)
        forward = extra * math.sin(arc)
        medial = extra * (1.0 - math.cos(arc))
        L = 0.032 if p_deg >= 0 else 0.058
        dz = L * math.sin(p_rad) + forward
        dx = -side_sign * ((L * (1.0 - math.cos(p_rad)) + medial) * 1.15)
        dy = 0.036 * math.sin(e_rad)
        return np.array([dx, dy, dz])

    prev_spine_x = np.zeros(9)
    prev_elbow_a = {"left": None, "right": None}
    prev_knee_a = {"left": None, "right": None}

    for t in range(N):
        R_loc = {}
        R_w = {}

        # 1. Pelvis & Spine: Pelvis-Compensated Shoulder-Position-Matched 4->3 Spine Solver!
        # Bridges Next 03's 12.5cm rigid pelvis->spineLower offset & clavicle glide so shoulders,
        # head, and hands match MHR127's exact 3D reach in crouches, planks, stabs & headspins
        # while keeping chest world orientation (~0 deg error) and world leg orientations IDENTICAL!
        R_p0 = Gw["root"][t]
        R_c_tgt = Gw["c_spine3"][t]
        s0 = R_p0.T @ Gw["c_spine0"][t]
        s1 = Gw["c_spine0"][t].T @ Gw["c_spine1"][t]
        s2 = Gw["c_spine1"][t].T @ Gw["c_spine2"][t]
        s3 = Gw["c_spine2"][t].T @ R_c_tgt
        s1_a = slerp_mat(np.eye(3), s1, 0.55); s1_b = s1_a.T @ s1
        s2_a = slerp_mat(np.eye(3), s2, 0.55); s2_b = s2_a.T @ s2
        q_lo0 = clamp_spine_segment(s0 @ s1_a, 46.0, 27.0, 27.0, 28.0)
        q_up0 = clamp_spine_segment((q_lo0.T @ (s0 @ s1_a)) @ (s1_b @ s2_a), 32.0, 18.0, 18.0, 28.0)

        # Precompute Next 03 clavicle rotations (0.72x transfer, clamped to safe Next 03 arc) & exact glide shift
        u_sc = float(scap03_seq[t])
        q_lscap = slerp_mat(np.eye(3), R_c_tgt.T @ Gw["l_clavicle"][t], 0.72)
        q_rscap = slerp_mat(np.eye(3), R_c_tgt.T @ Gw["r_clavicle"][t], 0.72)
        off_lsh = n3_off["leftScapula"] + next03_scap_offset(q_lscap, +1.0, u_sc)
        off_rsh = n3_off["rightScapula"] + next03_scap_offset(q_rscap, -1.0, u_sc)
        off_smid = 0.5 * (off_lsh + off_rsh)

        mp = J_anchored[t, jidx["root"]]
        lsh_tgt = J_anchored[t, jidx["l_uparm"]] - mp
        rsh_tgt = J_anchored[t, jidx["r_uparm"]] - mp
        smid_tgt = 0.5 * (lsh_tgt + rsh_tgt)

        def spine_loss(x):
            dp = R.from_rotvec(x[0:3]).as_matrix()
            Rp = R_p0 @ dp
            q_lo = clamp_spine_segment(q_lo0 @ R.from_rotvec(x[3:6]).as_matrix(), 48.0, 28.0, 28.0, 28.0)
            q_up = clamp_spine_segment(q_up0 @ R.from_rotvec(x[6:9]).as_matrix(), 34.0, 19.0, 19.0, 28.0)
            q_to_raw = (Rp @ q_lo @ q_up).T @ R_c_tgt
            q_to = clamp_spine_segment(q_to_raw, 31.0, 19.0, 24.0, 28.0)
            R1 = Rp @ q_lo
            R2 = R1 @ q_up
            R3 = R2 @ q_to
            p_tor = Rp @ n3_off["spineLower"] + R1 @ n3_off["spineUpper"] + R2 @ n3_off["torso"]
            sl = p_tor + R3 @ off_lsh
            sr = p_tor + R3 @ off_rsh
            sm = p_tor + R3 @ off_smid
            tr = float(np.clip((np.trace(R3.T @ R_c_tgt) - 1.0) * 0.5, -1.0, 1.0))
            ang_c = math.acos(tr)
            dp_ang = float(np.linalg.norm(x[0:3]))
            return (
                18.0 * float(np.sum((sm - smid_tgt) ** 2)) +
                5.0 * float(np.sum((sl - lsh_tgt) ** 2) + np.sum((sr - rsh_tgt) ** 2)) +
                0.45 * (ang_c * ang_c) +
                0.10 * (dp_ang * dp_ang) +
                max(0.0, dp_ang - math.radians(17.0)) ** 2 * 24.0 +
                0.025 * float(np.sum(x[3:9] ** 2)) +
                0.10 * float(np.sum((x - prev_spine_x) ** 2))
            )

        res_sp = minimize(spine_loss, prev_spine_x * 0.75, method="BFGS", options={"maxiter": 40, "gtol": 1e-4})
        x_sp = res_sp.x
        # Safety cap pelvis compensation strictly <= 18 deg
        dp_norm = float(np.linalg.norm(x_sp[0:3]))
        if dp_norm > math.radians(18.0):
            x_sp[0:3] *= math.radians(18.0) / dp_norm
        prev_spine_x = x_sp.copy()

        R_w["pelvis"] = R_p0 @ R.from_rotvec(x_sp[0:3]).as_matrix()
        R_loc["pelvis"] = R_w["pelvis"]
        q_lo_c = clamp_spine_segment(q_lo0 @ R.from_rotvec(x_sp[3:6]).as_matrix(), 48.0, 28.0, 28.0, 28.0)
        q_up_c = clamp_spine_segment(q_up0 @ R.from_rotvec(x_sp[6:9]).as_matrix(), 34.0, 19.0, 19.0, 28.0)
        q_to_c = clamp_spine_segment((R_w["pelvis"] @ q_lo_c @ q_up_c).T @ R_c_tgt, 31.0, 19.0, 24.0, 28.0)

        R_loc["spineLower"] = q_lo_c
        R_loc["spineUpper"] = q_up_c
        R_loc["torso"] = q_to_c
        R_w["spineLower"] = R_w["pelvis"] @ q_lo_c
        R_w["spineUpper"] = R_w["spineLower"] @ q_up_c
        R_w["torso"] = R_w["spineUpper"] @ q_to_c

        # 3. Neck & Head (direct MHR deltas, respecting Next 03 headNeckRot <= 105 deg!)
        q_neck = R_w["torso"].T @ Gw["c_neck"][t]
        q_neck = clamp_spine_segment(q_neck, 70.0, 70.0, 60.0, 60.0)
        R_w["neck"] = R_w["torso"] @ q_neck
        q_head = R_w["neck"].T @ Gw["c_head"][t]
        q_head = clamp_spine_segment(q_head, 52.0, 56.0, 42.0, 55.0)
        tau_n, sw_n, _, _ = swing_twist_mat(q_neck, [0, 1, 0])
        tau_h, sw_h, _, _ = swing_twist_mat(q_head, [0, 1, 0])
        if abs(tau_n + tau_h) > 98.0:
            sc = 98.0 / abs(tau_n + tau_h)
            q_neck = compose_st([sw_n[0], 0.0, sw_n[2]], [0, 1, 0], tau_n * sc)
            q_head = compose_st([sw_h[0], 0.0, sw_h[2]], [0, 1, 0], tau_h * sc)
            R_w["neck"] = R_w["torso"] @ q_neck
        R_loc["neck"] = q_neck
        R_loc["head"] = q_head
        R_w["head"] = R_w["neck"] @ q_head

        # 4. Clavicles & Arms (0.72x clavicle glide + exact MHR limb orientations + continuous elbow repair!)
        for side, p in [("left", "l"), ("right", "r")]:
            sc_id, ua_id, fa_id, ha_id = f"{side}Scapula", f"{side}UpperArm", f"{side}Forearm", f"{side}Hand"
            q_scap = q_lscap if side == "left" else q_rscap
            R_w[sc_id] = R_w["torso"] @ q_scap

            q_ua = R_w[sc_id].T @ Gw[f"{p}_uparm"][t]
            q_fa = Gw[f"{p}_uparm"][t].T @ Gw[f"{p}_lowarm"][t]
            q_ha = Gw[f"{p}_lowarm"][t].T @ Gw[f"{p}_wrist"][t]

            v_ua_tgt = J_anchored[t, jidx[f"{p}_lowarm"]] - J_anchored[t, jidx[f"{p}_uparm"]]
            v_ua_cur = (R_w[sc_id] @ q_ua) @ n3_off[fa_id]
            if np.linalg.norm(v_ua_tgt) > 0.12:
                sw_ua = rot_from_two_vecs(v_ua_cur, v_ua_tgt)
                R_ua_w = sw_ua @ (R_w[sc_id] @ q_ua)
                q_ua = R_w[sc_id].T @ R_ua_w
            R_w[ua_id] = R_w[sc_id] @ q_ua

            v_fa_tgt = J_anchored[t, jidx[f"{p}_wrist"]] - J_anchored[t, jidx[f"{p}_lowarm"]]
            R_fa_w_raw = R_w[ua_id] @ q_fa
            v_fa_cur = R_fa_w_raw @ n3_off[ha_id]
            if np.linalg.norm(v_fa_tgt) > 0.10:
                sw_fa = rot_from_two_vecs(v_fa_cur, v_fa_tgt)
                R_fa_w = sw_fa @ R_fa_w_raw
                q_fa = R_w[ua_id].T @ R_fa_w
            R_w[fa_id] = R_w[ua_id] @ q_fa
            q_ha = R_w[fa_id].T @ Gw[f"{p}_wrist"][t]

            # Temporally continuous lossless twist redistribution!
            q_ua, q_fa, q_ha, prev_elbow_a[side] = repair_elbow_hinge(
                q_ua, q_fa, q_ha, side, n3_off[fa_id], n3_off[ha_id], prev_a=prev_elbow_a[side]
            )

            is_r = (side == "right")
            qh_l = mirror_mat(q_ha) if is_r else q_ha
            tau_w, sw_w, _, _ = swing_twist_mat(qh_l, [1, 0, 0])
            ext_w, uln_w = sw_w[2], sw_w[1]
            ew = math.hypot(ext_w / 108.0, uln_w / 88.0)
            if ew > 1.0:
                ext_w /= ew
                uln_w /= ew
                qh_l = compose_st([0.0, uln_w, ext_w], [1, 0, 0], tau_w)
                q_ha = mirror_mat(qh_l) if is_r else qh_l

            R_loc[sc_id], R_loc[ua_id], R_loc[fa_id], R_loc[ha_id] = q_scap, q_ua, q_fa, q_ha
            R_w[ua_id] = R_w[sc_id] @ q_ua
            R_w[fa_id] = R_w[ua_id] @ q_fa
            R_w[ha_id] = R_w[fa_id] @ q_ha

        # 5. Legs & Feet + Forefoot Toe Hinge (recomputed against compensated pelvis so world legs stay 100% faithful!)
        for side, p in [("left", "l"), ("right", "r")]:
            th_id, sh_id, ft_id, to_id = f"{side}Thigh", f"{side}Shin", f"{side}Foot", f"{side}Toe"
            q_th = R_w["pelvis"].T @ Gw[f"{p}_upleg"][t]
            v_th_tgt = J_anchored[t, jidx[f"{p}_lowleg"]] - J_anchored[t, jidx[f"{p}_upleg"]]
            v_th_cur = (R_w["pelvis"] @ q_th) @ n3_off[sh_id]
            if np.linalg.norm(v_th_tgt) > 0.18:
                q_th = R_w["pelvis"].T @ (rot_from_two_vecs(v_th_cur, v_th_tgt) @ (R_w["pelvis"] @ q_th))
            R_w[th_id] = R_w["pelvis"] @ q_th

            q_sh = R_w[th_id].T @ Gw[f"{p}_lowleg"][t]
            v_sh_tgt = J_anchored[t, jidx[f"{p}_foot"]] - J_anchored[t, jidx[f"{p}_lowleg"]]
            v_sh_cur = (R_w[th_id] @ q_sh) @ n3_off[ft_id]
            if np.linalg.norm(v_sh_tgt) > 0.18:
                q_sh = R_w[th_id].T @ (rot_from_two_vecs(v_sh_cur, v_sh_tgt) @ (R_w[th_id] @ q_sh))
            R_w[sh_id] = R_w[th_id] @ q_sh

            q_ft = R_w[sh_id].T @ Gw[f"{p}_transversetarsal"][t]
            v_ft_tgt = J_anchored[t, jidx[f"{p}_ball"]] - J_anchored[t, jidx[f"{p}_foot"]]
            v_ft_cur = (R_w[sh_id] @ q_ft) @ n3_off[to_id]
            if np.linalg.norm(v_ft_tgt) > 0.05:
                q_ft = R_w[sh_id].T @ (rot_from_two_vecs(v_ft_cur, v_ft_tgt) @ (R_w[sh_id] @ q_ft))

            # Temporally continuous lossless knee hinge repair!
            q_th, q_sh, q_ft, prev_knee_a[side] = repair_knee_hinge(
                q_th, q_sh, q_ft, side, n3_off[sh_id], prev_a=prev_knee_a[side]
            )

            is_r = (side == "right")
            qf_l = mirror_mat(q_ft) if is_r else q_ft
            tau_a, sw_a, _, _ = swing_twist_mat(qf_l, [0, 0, 1])
            pf_a, abd_a = sw_a[0], sw_a[1]
            ea = math.hypot(pf_a / (85.0 if pf_a >= 0 else 55.0), abd_a / (42.0 if abd_a >= 0 else 48.0))
            if ea > 1.0:
                pf_a /= ea
                abd_a /= ea
            tau_a = _clamp(tau_a, -60.0, 50.0)
            qf_l = compose_st([pf_a, abd_a, 0.0], [0, 0, 1], tau_a)
            q_ft = mirror_mat(qf_l) if is_r else qf_l

            q_ball_rel = Gw[f"{p}_transversetarsal"][t].T @ Gw[f"{p}_ball"][t]
            ball_e = mat_to_euler_xyz_minimal(q_ball_rel)
            toe_x = _clamp(ball_e[0], -75.0, 35.0)
            q_to = R.from_euler("XYZ", [toe_x, 0.0, 0.0], degrees=True).as_matrix()

            R_loc[th_id], R_loc[sh_id], R_loc[ft_id], R_loc[to_id] = q_th, q_sh, q_ft, q_to
            R_w[th_id] = R_w["pelvis"] @ q_th
            R_w[sh_id] = R_w[th_id] @ q_sh
            R_w[ft_id] = R_w[sh_id] @ q_ft
            R_w[to_id] = R_w[ft_id] @ q_to

        for jid in NEXT3_ORDER:
            local_rots_all[jid][t] = R_loc[jid]

    # Post-retarget local-rotation spike repair (catches any residual 1f/2f local pops before smoothing!)
    local_outlier_log = {}
    for jid in NEXT3_ORDER:
        if jid == "pelvis": continue
        thr = 40.0 if ("Hand" in jid or "Forearm" in jid) else 44.0
        local_rots_all[jid], rep_l = repair_rotation_outliers(local_rots_all[jid], z_raw, thresh_deg=thr, name=jid)
        if rep_l:
            local_outlier_log[jid] = rep_l

    # Gentle final temporal polish on local joint rotations after ROM clamping (preserves sharp Breaking accents!)
    for jid in NEXT3_ORDER:
        if jid == "pelvis": continue
        sig_s = 0.72 if ("Hand" in jid or "Foot" in jid) else 0.55
        local_rots_all[jid] = smooth_quats_adaptive(local_rots_all[jid], sigma_slow=sig_s, sigma_fast=0.25, v_fast_deg=22.0)

    # --- Step F: Approximate FK Grounding (Pass 1) + Smooth Pelvis XZ ---
    # Compute approximate Next 03 FK bone positions to estimate initial pelvisOffset.y cleanly
    # (Pass 2 inside Pose Studio will refine Y, palm flatness, and secondary contacts on exact skinned mesh!)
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
        W_p = {"pelvis": pelv_world_seq[t].copy()}
        W_r = {"pelvis": local_rots_all["pelvis"][t]}
        min_y = 1e9
        for jid in NEXT3_ORDER:
            par = NEXT3_PARENTS[jid]
            if par is not None:
                W_p[jid] = W_p[par] + W_r[par] @ n3_off[jid]
                W_r[jid] = W_r[par] @ local_rots_all[jid][t]
            if jid in BONE_PAD:
                y_bot = W_p[jid][1] - BONE_PAD[jid]
                if y_bot < min_y: min_y = y_bot
        # Also include head crown point (+0.20m along head +Y)
        crown_p = W_p["head"] + W_r["head"] @ np.array([0.0, 0.195, 0.0])
        if crown_p[1] - 0.02 < min_y: min_y = crown_p[1] - 0.02
        target_min_y = air_clearance[t] if airborne_mask[t] else 0.0
        pelv_y_pass1[t] = pelv_world_seq[t, 1] + (target_min_y - min_y)

    # Lightly smooth pelvis XZ & Y (keeping flight arcs crisp!)
    pelv_world_seq[:, 0] = gaussian_filter1d(pelv_world_seq[:, 0], sigma=0.75, mode="nearest")
    pelv_world_seq[:, 2] = gaussian_filter1d(pelv_world_seq[:, 2], sigma=1.10, mode="nearest")
    pelv_world_seq[:, 1] = gaussian_filter1d(pelv_y_pass1, sigma=0.65, mode="nearest")

    # Assemble Pose Studio CLI keyframes
    for t in range(N):
        pose_deg = {}
        for jid in NEXT3_ORDER:
            e = mat_to_euler_xyz_minimal(local_rots_all[jid][t])
            if jid in ("leftToe", "rightToe"):
                pose_deg[jid] = [round(float(_clamp(e[0], -85.0, 38.0)), 3), 0, 0]
            else:
                pose_deg[jid] = [round(float(e[0]), 3), round(float(e[1]), 3), round(float(e[2]), 3)]

        p_off = pelv_world_seq[t] - pelv_rest
        kf = {
            "t": round(t / fps, 6),
            "pose": pose_deg,
            "pelvisOffset": [round(float(p_off[0]), 5), round(float(p_off[1]), 5), round(float(p_off[2]), 5)],
            "scapula03": round(float(scap03_seq[t]), 3),
            "ground": False,
        }
        # Hands & 30 fingers
        if raw_fingers is not None:
            lf = blend_fingers(raw_fingers[t]["left"], SUPPORT_FINGERS, l_hand_w[t])
            rf = blend_fingers(raw_fingers[t]["right"], SUPPORT_FINGERS, r_hand_w[t])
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

    look = {
        "art": "court-ink",
        "scene": "dancehall",
        "bodyShape": body_shape,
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
    if look_override:
        look.update(look_override)

    seq_obj = {
        "title": f"{data_dir.name}-next03-retargeted",
        "base": "bboy-stand",
        "fps": int(round(fps)),
        "duration": round((N - 1) / fps, 6),
        "rom": {"on": False, "profile": "guard"},
        "look": look,
        "camera": {
            "position": [0.0, 1.32, 4.65],
            "target": [0.0, 0.78, 0.0],
            "fov": 35,
        },
        "keyframes": frames_out,
        # Metadata consumed by Pass 2 exact-mesh refiner (ignored cleanly if stripped before final CLI delivery)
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
        },
    }

    out_seq_path = Path(out_seq_path)
    out_seq_path.parent.mkdir(parents=True, exist_ok=True)
    out_seq_path.write_text(json.dumps(seq_obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    report = {
        "source": str(data_dir),
        "frames": N,
        "fps": fps,
        "bodyShape": body_shape,
        "segmentMatchCm": {
            k: {
                "target": round(target_segs[k] * 100.0, 2),
                "achieved": round(achieved_segs[k] * 100.0, 2),
                "error": round((achieved_segs[k] - target_segs[k]) * 100.0, 2),
            }
            for k in target_segs
        },
        "depthStabilization": {
            "rawMaxDeltaZ_m": round(float(np.abs(np.diff(z_raw)).max()), 4),
            "smoothMaxDeltaZ_m": round(float(np.abs(np.diff(z_smooth)).max()), 4),
            "rawZRange_m": [round(float(z_raw.min()), 3), round(float(z_raw.max()), 3)],
            "smoothZRange_m": [round(float(z_smooth.min()), 3), round(float(z_smooth.max()), 3)],
        },
        "airborneWindows": [
            {"startFrame": a, "endFrame": b, "startSec": round(a / fps, 3), "endSec": round(b / fps, 3), "peakClearanceCm": pk}
            for a, b, pk in air_windows
        ],
        "selfContacts": [
            {"hand": sc["hand"], "foot": sc["foot"], "startFrame": sc["startFrame"], "endFrame": sc["endFrame"]}
            for sc in self_contacts
        ],
        "invertedPitchCorrectionMaxDeg": round(float(np.abs(inv_pitch_deg).max()), 2),
        "repairedOutliers": outlier_log,
        "repairedLocalOutliers": local_outlier_log,
    }
    if out_report_path:
        p = Path(out_report_path)
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    return report

if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="Retarget MHR127 MoCap bundle to Pose Studio Next 03 sequence JSON")
    ap.add_argument("data_dir", help="Path to MoCap bundle directory (containing native/mhr127.json)")
    ap.add_argument("--out", required=True, help="Output Pass-1 sequence JSON path")
    ap.add_argument("--report", help="Output diagnostic report JSON path")
    ap.add_argument("--look-json", help="Optional JSON file overriding look (wardrobe/scene/art/hair/face)")
    args = ap.parse_args()
    look_ovr = json.loads(Path(args.look_json).read_text(encoding="utf-8")) if args.look_json else None
    rep = retarget_mhr127_to_next03(args.data_dir, args.out, args.report, look_override=look_ovr)
    print(json.dumps(rep, ensure_ascii=False, indent=2))
