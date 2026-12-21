// Pose Studio Next 03 Parametric Body Proportion & Constrained Pin-Height System (P0-1).
// Piecewise-smooth anatomical warp architecture inspired by azakhary/humanoit
// (src/epic/proportions.js & contour.js, MIT License), independently implemented
// for Next 03's 56-joint + 30-finger rig, DQS skinning, 13-module tissue engine,
// 13 hairstyles, 3D comic face expressions, and 10+ wardrobe cuts.
//
// Zero-regression invariant: when all parameters equal 0 (default 'standard'),
// aBodyDelta is all zero and all bone positions / boneInverses / hair / face
// remain bit-identical to the original body-next3.glb.

import * as THREE from 'three';

const { abs, max, min, sign, hypot } = Math;

export const BODY_PARAMS = Object.freeze([
  // Frame & skeletal proportions (warp both mesh and skeleton pivots)
  { id: 'height',        group: 'frame',   label: '身高',     min: -15, max: 15, step: 0.5, unit: '%', default: 0 },
  { id: 'headSize',      group: 'frame',   label: '头部大小', min: -25, max: 28, step: 1,   unit: '%', default: 0 },
  { id: 'shoulderWidth', group: 'frame',   label: '肩宽',     min: -20, max: 25, step: 1,   unit: '%', default: 0 },
  { id: 'legLength',     group: 'frame',   label: '腿长',     min: -18, max: 22, step: 1,   unit: '%', default: 0 },
  { id: 'armLength',     group: 'frame',   label: '臂长',     min: -18, max: 20, step: 1,   unit: '%', default: 0 },
  { id: 'torsoLength',   group: 'frame',   label: '躯干长',   min: -15, max: 18, step: 1,   unit: '%', default: 0 },
  // Silhouette & muscle fullness (zero skeletal pivot drift on pure fullness)
  { id: 'chestDepth',    group: 'contour', label: '胸廓厚宽', min: -22, max: 30, step: 1,   unit: '%', default: 0 },
  { id: 'waistWidth',    group: 'contour', label: '腰围',     min: -26, max: 30, step: 1,   unit: '%', default: 0 },
  { id: 'hipWidth',      group: 'contour', label: '臀胯宽',   min: -22, max: 30, step: 1,   unit: '%', default: 0 },
  { id: 'muscle',        group: 'contour', label: '肌肉维度', min: -24, max: 35, step: 1,   unit: '%', default: 0 },
  { id: 'limbThickness', group: 'contour', label: '四肢围度', min: -24, max: 28, step: 1,   unit: '%', default: 0 },
  { id: 'handFootScale', group: 'contour', label: '手脚比例', min: -20, max: 22, step: 1,   unit: '%', default: 0 },
].map(Object.freeze));

const PARAM_MAP = new Map(BODY_PARAMS.map(p => [p.id, p]));

export const DEFAULT_BODY_SHAPE = Object.freeze({
  pinHeight: true,
  height: 0,
  headSize: 0,
  shoulderWidth: 0,
  legLength: 0,
  armLength: 0,
  torsoLength: 0,
  chestDepth: 0,
  waistWidth: 0,
  hipWidth: 0,
  muscle: 0,
  limbThickness: 0,
  handFootScale: 0,
});

export const BODY_PRESETS = Object.freeze([
  {
    id: 'standard',
    name: '标准默认',
    sub: 'Next 03 原版比例',
    values: { ...DEFAULT_BODY_SHAPE },
  },
  {
    id: 'athletic',
    name: '运动健美',
    sub: '宽肩窄腰 · 饱满肌群',
    values: {
      pinHeight: true, height: 3, headSize: -6, shoulderWidth: 10, legLength: 6, armLength: 4, torsoLength: 2,
      chestDepth: 12, waistWidth: -6, hipWidth: 2, muscle: 18, limbThickness: 8, handFootScale: 2,
    },
  },
  {
    id: 'lean',
    name: '纤瘦高挑',
    sub: '小头 · 修长腿线',
    values: {
      pinHeight: true, height: 5, headSize: -11, shoulderWidth: -4, legLength: 13, armLength: 7, torsoLength: -2,
      chestDepth: -10, waistWidth: -14, hipWidth: -8, muscle: -8, limbThickness: -13, handFootScale: -4,
    },
  },
  {
    id: 'street-anime',
    name: '街舞潮漫',
    sub: '张力廓形 · 漫画大手脚',
    values: {
      pinHeight: true, height: -1, headSize: 10, shoulderWidth: 8, legLength: 8, armLength: 6, torsoLength: -4,
      chestDepth: 4, waistWidth: -11, hipWidth: -3, muscle: 7, limbThickness: -4, handFootScale: 16,
    },
  },
  {
    id: 'petite',
    name: '娇小轻盈',
    sub: '约 160 cm · 柔美曲线',
    values: {
      pinHeight: true, height: -8, headSize: -8, shoulderWidth: -9, legLength: 3, armLength: -5, torsoLength: -4,
      chestDepth: -7, waistWidth: -10, hipWidth: 8, muscle: -11, limbThickness: -10, handFootScale: -10,
    },
  },
  {
    id: 'heavy',
    name: '壮硕厚实',
    sub: '宽厚重磅 · 稳重下盘',
    values: {
      pinHeight: true, height: 6, headSize: -5, shoulderWidth: 12, legLength: -2, armLength: 4, torsoLength: 5,
      chestDepth: 20, waistWidth: 16, hipWidth: 16, muscle: 22, limbThickness: 18, handFootScale: 10,
    },
  },
].map(p => Object.freeze({ ...p, values: Object.freeze({ ...DEFAULT_BODY_SHAPE, ...p.values }) })));

export function normalizeBodyShape(input) {
  const out = { ...DEFAULT_BODY_SHAPE };
  if (!input || typeof input !== 'object') return out;
  if (typeof input.pinHeight === 'boolean') out.pinHeight = input.pinHeight;
  for (const p of BODY_PARAMS) {
    const raw = Number(input[p.id]);
    if (!Number.isFinite(raw)) continue;
    const clamped = min(p.max, max(p.min, raw));
    out[p.id] = Math.round(clamped / p.step) * p.step;
  }
  return out;
}

export function isDefaultBodyShape(shape) {
  if (!shape || typeof shape !== 'object') return true;
  for (const p of BODY_PARAMS) {
    if (Math.abs(Number(shape[p.id]) || 0) > 1e-4) return false;
  }
  return true;
}

export function matchBodyPreset(shape) {
  const s = normalizeBodyShape(shape);
  for (const preset of BODY_PRESETS) {
    let ok = true;
    for (const p of BODY_PARAMS) {
      if (Math.abs((s[p.id] || 0) - (preset.values[p.id] || 0)) > 0.25) { ok = false; break; }
    }
    if (ok) return preset.id;
  }
  return null;
}

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const mix = (a, b, t) => a + (b - a) * t;
function smooth(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
function bell(x) { return Math.exp(-x * x); }

// Default Next 03 T-pose anatomical landmarks in world metres (measured from body-next3.glb).
export const NEXT3_LANDMARKS = Object.freeze({
  soleY: 0.0,
  footX: 0.0828, footY: 0.09, footZ: -0.0208,
  kneeX: 0.082,  kneeY: 0.506, kneeZ: 0.0049,
  thighX: 0.0815, thighY: 0.9157, thighZ: 0.0037,
  pelvisY: 0.9633, pelvisZ: 0.0082,
  waistY: 1.0772, waistZ: -0.01,
  chestY: 1.2236, chestZ: -0.02,
  shoulderX: 0.1879, shoulderY: 1.3701, shoulderZ: -0.0042,
  neckY: 1.4096, neckZ: -0.0024,
  headY: 1.542, headZ: 0.0109,
  crownY: 1.745,
  elbowX: 0.4432, elbowY: 1.3517, elbowZ: -0.025,
  wristX: 0.6703, wristY: 1.3393, wristZ: -0.009,
});

// Create a continuous C1 proportion warp W(x, y, z) -> [X, Y, Z] in canonical T-pose world metres.
// Supports Constrained Pin-Height mode: when pinHeight === true, vertical proportion edits
// (legLength / torsoLength / headSize) automatically solve vertical compensation so
// crownY - soleY matches targetHeight = baseHeight * (1 + height/100) to < 0.05 mm.
export function createProportionField(rawShape, lm = NEXT3_LANDMARKS) {
  const s = normalizeBodyShape(rawShape);
  const identity = isDefaultBodyShape(s);
  const baseHeight = max(0.5, lm.crownY - lm.soleY);
  // Next 03's chin sits 48.6 mm below the head joint for a 186.9 mm
  // joint-to-crown span. Finish the neck blend here so the entire face,
  // scalp, hair and expressions share a single affine transform.
  const jawY = lm.headY - (lm.crownY - lm.headY) * 0.26;
  const headSpan = lm.crownY - jawY;

  if (identity) {
    return {
      shape: s,
      identity: true,
      heightScale: 1,
      headScale: [1, 1, 1],
      headOriginDelta: [0, 0, 0],
      footScale: 1,
      warp(x, y, z, out) { out[0] = x; out[1] = y; out[2] = z; return out; },
      measure() {
        return {
          statureCm: +(baseHeight * 100).toFixed(1),
          shoulderCm: +(lm.shoulderX * 2 * 100 * 1.18).toFixed(1),
          legCm: +(lm.thighY * 100).toFixed(1),
          armCm: +((lm.wristX - lm.shoulderX) * 100).toFixed(1),
          headRatio: +(baseHeight / headSpan).toFixed(2),
        };
      },
    };
  }

  const hPct = s.height / 100;
  const head = s.headSize / 100;
  const shoulder = s.shoulderWidth / 100;
  const leg = s.legLength / 100;
  const arm = s.armLength / 100;
  const torso = s.torsoLength / 100;
  const chest = s.chestDepth / 100;
  const waist = s.waistWidth / 100;
  const hip = s.hipWidth / 100;
  const muscle = s.muscle / 100;
  const limb = s.limbThickness / 100;
  const extremity = s.handFootScale / 100;

  // Compute raw vertical shifts before Pin-Height compensation.
  const legSpan = lm.thighY - lm.footY;
  const torsoSpan = lm.shoulderY - lm.pelvisY;

  let dLeg = leg * legSpan;
  let dTorso = torso * torsoSpan;
  const dHeadTop = head * headSpan;

  // Constrained Pin-Height solver: keep crown-to-sole height strictly equal to targetHeight
  // by solving the exact vertical scale + torso/leg residual compensation.
  const targetHeight = baseHeight * (1 + hPct);
  let yUniform = 1 + hPct;
  let xUniform = 1 + hPct * 0.65;
  let zUniform = 1 + hPct * 0.65;

  if (s.pinHeight) {
    // Raw uncompensated height with vertical proportion changes applied on top of uniform height
    const rawSpan = (baseHeight + dLeg + dTorso + dHeadTop) * yUniform;
    // Compensate smoothly across torso and leg vertical spans (keeps headSize faithful to user slider!)
    const excess = rawSpan - targetHeight;
    if (Math.abs(excess) > 1e-6) {
      // Distribute compensation to whichever segment was NOT dragged strongly, or split evenly
      const wLeg = 1 / (1 + 4 * abs(leg));
      const wTorso = 1 / (1 + 4 * abs(torso));
      const wSum = wLeg + wTorso;
      const corr = -excess / yUniform;
      dLeg += corr * (wLeg / wSum);
      dTorso += corr * (wTorso / wSum);
    }
  }

  // Exact foot sole shift so soleY remains strictly grounded at Y = 0
  const soleShiftY = -lm.soleY;
  const thighDy = dLeg;
  const kneeDy = dLeg * 0.52;
  const shoulderDy = dLeg + dTorso;

  const {
    footX, footY, footZ,
    kneeX, kneeY,
    thighX, thighY,
    pelvisY, waistY, chestY,
    shoulderX, shoulderY, shoulderZ,
    neckY, headY, headZ,
    elbowX, elbowY, elbowZ,
    wristX, wristY, wristZ,
  } = lm;

  function evalRaw(x0, y0, z0, out) {
    const sd = x0 >= 0 ? 1 : -1;
    const ax = abs(x0);
    const y = y0;
    const z = z0;

    // Anatomical vertical region masks (C1 smooth transitions)
    const mLeg = smooth(thighY + 0.04, thighY - 0.14, y);
    const mFoot = smooth(footY + 0.06, footY - 0.015, y);
    const mKnee = smooth(footY, kneeY, y);
    const mShin = smooth(kneeY + 0.10, kneeY - 0.08, y);
    const mWaist = smooth(pelvisY - 0.06, waistY + 0.03, y);
    const mChest = smooth(waistY + 0.01, chestY + 0.08, y);
    const mNeck = smooth(shoulderY - 0.01, neckY + 0.05, y);
    const mSkull = smooth(neckY, jawY, y);

    // Arm mask in canonical T-pose (broadened medial blend eliminates sharp shoulder-cuff step)
    const mArm = smooth(shoulderX * 0.62, shoulderX + 0.09, ax) * smooth(1.15, 1.26, y);

    // 1. Vertical displacement (piecewise smooth leg -> pelvis -> torso -> neck -> skull)
    const yShiftLeg = mix(kneeDy * mKnee, thighDy, smooth(kneeY, thighY, y));
    const yShiftBody = mix(yShiftLeg, shoulderDy, smooth(pelvisY, shoulderY, y));
    // Natural trapezius upward slope on broader/more muscular builds (prevents boxy flat shoulder pads)
    const trapLift = max(0, shoulder * 0.42 + muscle * 0.52) * 0.015
      * bell((ax - shoulderX * 0.48) / 0.078) * bell((y - (shoulderY + 0.025)) / 0.055) * (1 - mSkull);
    let Y = y + yShiftBody + trapLift;

    // The displacement at the jaw is zero relative to the shoulders.
    if (mSkull > 0) Y = mix(Y, y + shoulderDy + (y - jawY) * head, mSkull);

    // 2. Torso & leg horizontal width / depth (Hermite-like smooth station blending)
    const torsoW = mix(mix(hip, waist, mWaist), chest * 0.78 + muscle * 0.24, mChest);
    const torsoD = mix(mix(hip * 0.78 + muscle * 0.16, waist * 0.82, mWaist), chest + muscle * 0.30, mChest);

    // Collar/shoulder frame blend: keep neck base width coupled gently to headSize
    // so shrinking the head avoids a conical neck taper without shifting shoulder width.
    const mCollar = smooth(chestY - 0.02, shoulderY + 0.03, y);
    const neckBodyW = clamp(muscle * 0.22 + chest * 0.16 + shoulder * 0.28, -0.14, 0.16);
    const headNeck = head < 0 ? head * 0.55 : head * 0.20;
    const neckW = clamp(neckBodyW + headNeck, -0.22, 0.20);
    const neckHeadDelta = neckW - neckBodyW;
    const shoulderTaper = shoulder * (1 - 0.16 * smooth(shoulderY, neckY, y));
    const frameW = mix(neckW, shoulderTaper, smooth(shoulderX * 0.22, shoulderX * 0.95, ax));

    // Leg center X & thigh/calf fullness (with quadriceps/calf muscle shaping)
    const legCenterX = mix(mix(footX, kneeX, mKnee), thighX, smooth(kneeY, thighY, y));
    const thighMuscle = muscle * 0.38 * bell((y - (thighY + kneeY) * 0.54) / 0.16);
    const calfMuscle = muscle * 0.34 * bell((y - (kneeY + footY) * 0.56) / 0.12);
    const legW = mix(limb * 0.72 + calfMuscle, limb * 0.85 + thighMuscle + hip * 0.35, smooth(kneeY - 0.04, thighY - 0.12, y));
    const legD = mix(limb * 0.78 + calfMuscle * 1.05, limb * 0.90 + thighMuscle * 1.10 + hip * 0.30, smooth(kneeY - 0.04, thighY - 0.12, y));

    // Lateral hip shift for leg centerlines when hipWidth changes (subtle so thighs stay balanced)
    const hipCenterShift = hip * thighX * 0.22 * smooth(0, thighX * 0.65, ax);

    const xTrunk = ax * (1 + mix(torsoW, frameW, mCollar));
    const xLeg = legCenterX + hipCenterShift + (ax - legCenterX) * (1 + legW * smooth(0, thighX * 0.55, ax));
    let X = mix(xTrunk, xLeg, mLeg);

    // Subtle chest pectoral / upper-back muscle forward relief; couple neck-column depth
    // around headZ over the full collar-to-jaw span so shrinking the head avoids a nape
    // pinch, throat crease, or forward-tilted neck shelf.
    const pecRelief = muscle * 0.016 * bell((y - (chestY + 0.06)) / 0.09) * smooth(0, 0.04, z) * (1 - smooth(shoulderX * 0.8, shoulderX * 1.15, ax));
    const mNeckHeadZ = smooth(shoulderY - 0.02, jawY - 0.02, y) * (1 - smooth(shoulderX * 0.32, shoulderX * 0.90, ax));
    const zTrunk = z * (1 + mix(torsoD, neckBodyW * 0.7, mNeck))
      + (z - headZ) * (neckHeadDelta * 0.85 * mNeckHeadZ)
      + pecRelief;
    const zLeg = z * (1 + legD);
    let Z = mix(zTrunk, zLeg, mLeg);

    // Foot scale around ankle pivot (keeps sole on floor!)
    if (mFoot > 0) {
      const fScale = 1 + extremity * 0.85;
      const fxNew = footX + hipCenterShift + (ax - footX) * fScale;
      const fzNew = footZ + (z - footZ) * fScale;
      const fyNew = y * mix(1, 1 + extremity * 0.35, smooth(footY, 0.01, y));
      X = mix(X, fxNew, mFoot);
      Z = mix(Z, fzNew, mFoot);
      Y = mix(Y, fyNew, mFoot * 0.5);
    }

    // Skull X/Z scale
    if (mSkull > 0) {
      X = mix(X, ax * (1 + head), mSkull);
      Z = mix(Z, headZ + (z - headZ) * (1 + head), mSkull);
    }

    // 3. Arms & Hands (segment projection along shoulder -> elbow -> wrist)
    if (mArm > 0) {
      const dx1 = elbowX - shoulderX, dy1 = elbowY - shoulderY, dz1 = elbowZ - shoulderZ;
      const len1Sq = dx1 * dx1 + dy1 * dy1 + dz1 * dz1 || 1e-6;
      const tUpper = clamp(((ax - shoulderX) * dx1 + (y - shoulderY) * dy1 + (z - shoulderZ) * dz1) / len1Sq, 0, 1);

      const dx2 = wristX - elbowX, dy2 = wristY - elbowY, dz2 = wristZ - elbowZ;
      const len2Sq = dx2 * dx2 + dy2 * dy2 + dz2 * dz2 || 1e-6;
      const tFore = clamp(((ax - elbowX) * dx2 + (y - elbowY) * dy2 + (z - elbowZ) * dz2) / len2Sq, 0, 1);

      const mHand = smooth(wristX - 0.025, wristX + 0.025, ax);
      const axisX = shoulderX + dx1 * tUpper + dx2 * tFore;
      const axisY = shoulderY + dy1 * tUpper + dy2 * tFore;
      const axisZ = shoulderZ + dz1 * tUpper + dz2 * tFore;

      // Continuous deltoid -> bicep/tricep -> forearm muscle profile (avoids sleeve-cuff pinch)
      const deltoid = muscle * 0.24 * bell((tUpper - 0.16) / 0.32);
      const bicep = muscle * 0.34 * bell((tUpper - 0.54) / 0.38);
      const upperBase = muscle * 0.14;
      const forearmM = muscle * 0.28 * bell((tFore - 0.35) / 0.34);
      const armRad = mix(limb * 0.76 + upperBase + deltoid + bicep, limb * 0.70 + forearmM, smooth(elbowX - 0.05, elbowX + 0.05, ax));
      const radScale = mix(armRad, extremity * 0.88, mHand);

      // Shoulder origin translates laterally by shoulderX * shoulder, vertically by shoulderDy
      const shShiftX = shoulderX * shoulder;
      const armShiftX = (axisX - shoulderX) * arm + shShiftX;
      const armShiftY = (axisY - shoulderY) * arm + shoulderDy;
      const armShiftZ = (axisZ - shoulderZ) * arm;

      // Hand scales radially + axially from wrist pivot
      const hAxisX = mix(axisX, wristX, mHand);
      const hAxisY = mix(axisY, wristY, mHand);
      const hAxisZ = mix(axisZ, wristZ, mHand);
      const extraHandX = mHand * (ax - wristX) * (extremity * 0.88);
      // Slightly soften upward vertical bulge over shoulder cap for organic deltoid curvature
      const capSoftY = (y > hAxisY && tUpper < 0.35) ? mix(0.72, 1.0, smooth(0.05, 0.35, tUpper)) : 1.0;

      const armX = ax + armShiftX + extraHandX + (ax - hAxisX) * (1 - mHand) * radScale;
      const armY = y + armShiftY + (y - hAxisY) * radScale * capSoftY;
      const armZ = z + armShiftZ + (z - hAxisZ) * radScale;

      X = mix(X, armX, mArm);
      Y = mix(Y, armY, mArm);
      Z = mix(Z, armZ, mArm);
    }

    // 4. Global stature scaling (keeps soles pinned at Y = 0)
    out[0] = sd * X * xUniform;
    out[1] = (Y + soleShiftY) * yUniform;
    out[2] = Z * zUniform;
    return out;
  }

  // Exact 2-point final grounding & Pin-Height polish (guarantees sole = 0.0000 and crown = targetHeight)
  const pSole = evalRaw(footX, lm.soleY, footZ, [0, 0, 0]);
  const pCrown = evalRaw(0, lm.crownY, headZ, [0, 0, 0]);
  const rawStature = max(0.3, pCrown[1] - pSole[1]);
  const finalYScale = s.pinHeight ? (targetHeight / rawStature) : 1;
  const finalYOffset = -pSole[1] * finalYScale;

  function warp(x, y, z, out = [0, 0, 0]) {
    evalRaw(x, y, z, out);
    out[1] = out[1] * finalYScale + finalYOffset;
    return out;
  }

  // Compute exact head local transform for rigid hair & 3D comic face expressions
  const pHeadOrig = [0, headY, headZ];
  const pHeadNew = warp(0, headY, headZ, [0, 0, 0]);
  const headScale = [(1 + head) * xUniform, (1 + head) * yUniform * finalYScale, (1 + head) * zUniform];

  const finalHeight = (pCrown[1] - pSole[1]) * finalYScale;

  function measure() {
    const pSh = warp(shoulderX, shoulderY, shoulderZ, [0, 0, 0]);
    const pWr = warp(wristX, wristY, wristZ, [0, 0, 0]);
    const pTh = warp(thighX, thighY, lm.thighZ, [0, 0, 0]);
    const pFt = warp(footX, lm.soleY, footZ, [0, 0, 0]);
    const headLen = headSpan * headScale[1];
    return {
      statureCm: +(finalHeight * 100).toFixed(1),
      shoulderCm: +(abs(pSh[0]) * 2 * 100 * 1.18).toFixed(1),
      legCm: +((pTh[1] - pFt[1]) * 100).toFixed(1),
      armCm: +(hypot(pWr[0] - pSh[0], pWr[1] - pSh[1], pWr[2] - pSh[2]) * 100).toFixed(1),
      headRatio: +(finalHeight / headLen).toFixed(2),
    };
  }

  return {
    shape: s,
    identity: false,
    heightScale: finalHeight / baseHeight,
    headScale,
    headOriginDelta: [
      pHeadNew[0] - pHeadOrig[0],
      pHeadNew[1] - pHeadOrig[1],
      pHeadNew[2] - pHeadOrig[2],
    ],
    footScale: (1 + extremity * 0.85) * xUniform,
    warp,
    measure,
  };
}

// ---------- GPU + CPU aBodyDelta Shader & Skinning Patch (Zero Morph-Texture Rebuilds) ----------
let chunksPatched = false;
export function patchBodyDeltaChunks() {
  if (chunksPatched) return;
  chunksPatched = true;
  const C = THREE.ShaderChunk;
  if (!C.skinning_pars_vertex.includes('aBodyDelta')) {
    C.skinning_pars_vertex = C.skinning_pars_vertex + '\n#ifdef USE_SKINNING\nattribute vec3 aBodyDelta;\n#endif\n';
  }
  if (!C.begin_vertex.includes('aBodyDelta')) {
    C.begin_vertex = C.begin_vertex + '\n#ifdef USE_SKINNING\ntransformed += aBodyDelta;\n#endif\n';
  }
}

export function ensureBodyDeltaAttribute(mesh) {
  if (!mesh?.isSkinnedMesh || !mesh.geometry?.attributes?.position) return null;
  const g = mesh.geometry;
  const count = g.attributes.position.count;
  let attr = g.attributes.aBodyDelta;
  if (!attr || attr.count !== count) {
    attr = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
    attr.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aBodyDelta', attr);
  }
  if (!mesh.__bodyDeltaCpu) {
    mesh.__bodyDeltaCpu = true;
    const prev = mesh.applyBoneTransform.bind(mesh);
    mesh.__applyBoneTransformRaw = prev;
    mesh.applyBoneTransform = function (index, vector) {
      const d = this.geometry.attributes.aBodyDelta;
      if (d) {
        const k = index * 3, a = d.array;
        vector.x += a[k];
        vector.y += a[k + 1];
        vector.z += a[k + 2];
      }
      return prev(index, vector);
    };
  }
  // Propagate shared attribute to outline clone children (they share geometry, so automatic!)
  return attr;
}

// Compute canonical bind-space world coordinates for a mesh using its pristine rest skeleton.
function captureCanonicalMesh(mesh, canonicalBoneWorlds, canonicalBoneInverses, skeleton) {
  const g = mesh.geometry;
  const posAttr = g.attributes.position;
  const count = posAttr.count;
  const worldPos = new Float32Array(count * 3);
  const invWorldToLocal = new THREE.Matrix4();
  const bind = new THREE.Matrix4();

  // At canonical rest pose, every bone has W_rest * boneInverse_rest = M_root_rest (uniform across skeleton)
  const sk = mesh.skeleton || skeleton;
  const pelvisIdx = sk.bones.findIndex(b => b.name === 'pelvis');
  const bi = pelvisIdx >= 0 ? pelvisIdx : 0;
  bind.multiplyMatrices(canonicalBoneWorlds[bi], canonicalBoneInverses[bi]).multiply(mesh.bindMatrix);
  invWorldToLocal.copy(bind).invert();

  const v = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    v.fromBufferAttribute(posAttr, i).applyMatrix4(bind);
    worldPos[i * 3] = v.x;
    worldPos[i * 3 + 1] = v.y;
    worldPos[i * 3 + 2] = v.z;
  }

  return {
    mesh,
    count,
    worldPos,
    bind,
    invWorldToLocal,
    shapeDelta: new Float32Array(count * 3),
    clothPush: new Float32Array(count * 3),
    hasShape: false,
    hasPush: false,
    lattice: null,
  };
}

export function createBodyShapeController({
  root,
  bones,
  skinned,
  jointFix,
  toonCtrl,
  fingerRig,
  onShapeApplied,
  createLatticeBind,
  bodyCollider,
}) {
  patchBodyDeltaChunks();

  const bodyMeshes = skinned.filter(m => !m.userData?.wardrobe && !m.userData?.__outline);
  const primaryMesh = bodyMeshes[0];
  if (!primaryMesh) return null;

  const mainSkeleton = primaryMesh.skeleton;
  // Save canonical boneInverses BEFORE any proportion edit so wardrobe.js sharesBind() always validates cleanly!
  const canonicalMainInverses = mainSkeleton.boneInverses.map(m => m.clone());
  mainSkeleton.userData = mainSkeleton.userData || {};
  mainSkeleton.userData.canonicalBoneInverses = canonicalMainInverses;

  // Capture ALL unique skeletons (main body + fingerRig extended skeleton on handMesh)
  const allSkeletons = new Set();
  for (const m of skinned) if (m.skeleton) allSkeletons.add(m.skeleton);

  // Snapshot current live pose so we can sample true canonical rest pose cleanly, then restore live pose!
  const allBones = new Set();
  for (const sk of allSkeletons) for (const b of sk.bones) allBones.add(b);
  for (const b of Object.values(bones)) allBones.add(b);
  const boneList = [...allBones];

  const savedLivePose = boneList.map(b => ({ b, p: b.position.clone(), q: b.quaternion.clone(), s: b.scale.clone() }));
  // Canonical bone local rest positions (must be captured at bind/rest when createBodyShapeController is installed!)
  const canonicalBoneLocal = new Map();
  const canonicalBoneWorld = new Map();
  const canonicalBoneWorldMat = new Map();
  const canonicalSkelInverses = new Map();

  for (const b of boneList) {
    canonicalBoneLocal.set(b, b.position.clone());
    b.quaternion.identity();
    b.scale.set(1, 1, 1);
  }
  root.updateMatrixWorld(true);

  for (const b of boneList) {
    canonicalBoneWorld.set(b, b.getWorldPosition(new THREE.Vector3()));
    canonicalBoneWorldMat.set(b, b.matrixWorld.clone());
  }
  for (const sk of allSkeletons) {
    canonicalSkelInverses.set(sk, sk.boneInverses.map(m => m.clone()));
    sk.userData = sk.userData || {};
    sk.userData.canonicalBoneInverses = canonicalSkelInverses.get(sk);
  }

  // Measure actual Next 03 landmarks from live bones & body meshes
  const mainBoneWorlds = mainSkeleton.bones.map(b => canonicalBoneWorldMat.get(b));
  const records = new Map();
  let minY = Infinity, maxY = -Infinity;
  for (const m of bodyMeshes) {
    ensureBodyDeltaAttribute(m);
    const rec = captureCanonicalMesh(m, mainBoneWorlds, canonicalMainInverses, mainSkeleton);
    records.set(m, rec);
    for (let i = 1; i < rec.worldPos.length; i += 3) {
      const y = rec.worldPos[i];
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }

  const bPos = name => canonicalBoneWorld.get(bones[name]);
  const landmarks = {
    ...NEXT3_LANDMARKS,
    soleY: Number.isFinite(minY) ? minY : 0,
    crownY: Number.isFinite(maxY) ? maxY : 1.745,
    ...(bPos('leftFoot') ? { footX: abs(bPos('leftFoot').x), footY: bPos('leftFoot').y, footZ: bPos('leftFoot').z } : {}),
    ...(bPos('leftShin') ? { kneeX: abs(bPos('leftShin').x), kneeY: bPos('leftShin').y, kneeZ: bPos('leftShin').z } : {}),
    ...(bPos('leftThigh') ? { thighX: abs(bPos('leftThigh').x), thighY: bPos('leftThigh').y, thighZ: bPos('leftThigh').z } : {}),
    ...(bPos('pelvis') ? { pelvisY: bPos('pelvis').y, pelvisZ: bPos('pelvis').z } : {}),
    ...(bPos('spineLower') ? { waistY: bPos('spineLower').y, waistZ: bPos('spineLower').z } : {}),
    ...(bPos('spineUpper') ? { chestY: bPos('spineUpper').y, chestZ: bPos('spineUpper').z } : {}),
    ...(bPos('leftUpperArm') ? { shoulderX: abs(bPos('leftUpperArm').x), shoulderY: bPos('leftUpperArm').y, shoulderZ: bPos('leftUpperArm').z } : {}),
    ...(bPos('neck') ? { neckY: bPos('neck').y, neckZ: bPos('neck').z } : {}),
    ...(bPos('head') ? { headY: bPos('head').y, headZ: bPos('head').z } : {}),
    ...(bPos('leftForearm') ? { elbowX: abs(bPos('leftForearm').x), elbowY: bPos('leftForearm').y, elbowZ: bPos('leftForearm').z } : {}),
    ...(bPos('leftHand') ? { wristX: abs(bPos('leftHand').x), wristY: bPos('leftHand').y, wristZ: bPos('leftHand').z } : {}),
  };

  // Initialize fast spatial-clustered canonical body collider proxy (~9k tris vs 153k tris)
  bodyCollider?.initCanonical?.(records);

  // Canonical rest world positions for combined unmasked body collider (used by sparse 22mm garment lattice!)
  let canonicalBodyWorld = null;
  let canonicalBodyIndices = null;
  let canonicalBodyTree = null;
  function ensureCanonicalBodyTree() {
    if (canonicalBodyTree || !bodyCollider) return canonicalBodyTree;
    const proxy = bodyCollider.proxyCanonicalSurface;
    if (proxy) {
      canonicalBodyWorld = proxy.positions;
      canonicalBodyIndices = proxy.indices;
      canonicalBodyTree = { positions: canonicalBodyWorld, indices: canonicalBodyIndices };
      return canonicalBodyTree;
    }
    // Fallback: full unmasked canonical world positions
    let totalV = 0;
    for (const part of bodyCollider.parts) totalV += part.vertCount;
    canonicalBodyWorld = new Float32Array(totalV * 3);
    for (const part of bodyCollider.parts) {
      const rec = records.get(part.mesh);
      if (rec) canonicalBodyWorld.set(rec.worldPos, part.vertOffset * 3);
    }
    canonicalBodyIndices = bodyCollider.indices;
    canonicalBodyTree = { positions: canonicalBodyWorld, indices: canonicalBodyIndices };
    return canonicalBodyTree;
  }

  // Capture canonical hair & face transforms (children of bones.head)
  const hairGroup = toonCtrl?.hairGroup || bones.head?.children?.find(c => c.userData?.__hair) || null;
  const faceGroup = toonCtrl?.faceGroup || bones.head?.children?.find(c => c.name === 'face-expr' || c.userData?.__faceExpr) || null;
  const canonicalHairPos = hairGroup ? hairGroup.position.clone() : null;
  const canonicalFacePos = faceGroup ? faceGroup.position.clone() : null;

  // Restore saved live pose
  for (const item of savedLivePose) {
    item.b.position.copy(item.p);
    item.b.quaternion.copy(item.q);
    item.b.scale.copy(item.s);
  }
  root.updateMatrixWorld(true);

  let state = { ...DEFAULT_BODY_SHAPE };
  let field = createProportionField(state, landmarks);
  let version = 0;

  // Combine shapeDelta + clothPush into GPU/CPU aBodyDelta buffer
  function composeDeltas(mesh) {
    const rec = records.get(mesh);
    if (!rec) return;
    const attr = ensureBodyDeltaAttribute(mesh);
    if (!attr) return;
    const out = attr.array;
    const sd = rec.shapeDelta;
    const cp = rec.clothPush;
    const hasS = rec.hasShape;
    const hasP = rec.hasPush;
    if (!hasS && !hasP) {
      out.fill(0);
    } else if (hasS && !hasP) {
      out.set(sd);
    } else if (!hasS && hasP) {
      out.set(cp);
    } else {
      for (let i = 0; i < out.length; i++) out[i] = sd[i] + cp[i];
    }
    mesh.userData.__shapeDelta = hasS ? sd : null;
    attr.needsUpdate = true;
  }

  function setClothPush(mesh, deltaArray, active) {
    const rec = records.get(mesh);
    if (!rec) return;
    if (!active || !deltaArray) {
      if (!rec.hasPush) return;
      rec.clothPush.fill(0);
      rec.hasPush = false;
    } else {
      rec.clothPush.set(deltaArray);
      rec.hasPush = true;
    }
    composeDeltas(mesh);
  }

  const tmpV = new THREE.Vector3();
  const tmpW = [0, 0, 0];

  function applyMeshShape(rec, currentField) {
    const { mesh, count, worldPos, invWorldToLocal, shapeDelta } = rec;
    if (currentField.identity) {
      if (rec.hasShape) {
        shapeDelta.fill(0);
        rec.hasShape = false;
        composeDeltas(mesh);
      }
      return;
    }

    const isWardrobe = !!mesh.userData?.wardrobe;
    const slot = mesh.userData?.wardrobe?.slot;

    // Footwear keeps crisp rigid sneaker/boot silhouette scaled around the warped ankle pivot
    if (isWardrobe && slot === 'footwear') {
      const fScale = currentField.footScale;
      const e = invWorldToLocal.elements;
      const footL0 = canonicalBoneWorld.get(bones.leftFoot);
      const footR0 = canonicalBoneWorld.get(bones.rightFoot);
      const footL1 = footL0 ? currentField.warp(footL0.x, footL0.y, footL0.z, [0, 0, 0]) : null;
      const footR1 = footR0 ? currentField.warp(footR0.x, footR0.y, footR0.z, [0, 0, 0]) : null;
      for (let i = 0; i < count; i++) {
        const k = i * 3;
        const x = worldPos[k], y = worldPos[k + 1], z = worldPos[k + 2];
        const f0 = x >= 0 ? footL0 : footR0;
        const f1 = x >= 0 ? footL1 : footR1;
        let wx, wy, wz;
        if (f0 && f1) {
          wx = f1[0] + (x - f0.x) * fScale;
          wy = max(0, f1[1] + (y - f0.y) * fScale);
          wz = f1[2] + (z - f0.z) * fScale;
        } else {
          currentField.warp(x, y, z, tmpW);
          wx = tmpW[0]; wy = tmpW[1]; wz = tmpW[2];
        }
        const dx = wx - x, dy = wy - y, dz = wz - z;
        // Transform pure vector delta from world metres back to mesh bind local space
        shapeDelta[k]     = e[0] * dx + e[4] * dy + e[8]  * dz;
        shapeDelta[k + 1] = e[1] * dx + e[5] * dy + e[9]  * dz;
        shapeDelta[k + 2] = e[2] * dx + e[6] * dy + e[10] * dz;
      }
      rec.hasShape = true;
      composeDeltas(mesh);
      return;
    }

    // For top/bottom garments: use sparse 22mm 3D lattice transfer over the body warp
    // when available so thick puffer baffles, collars, pockets, and loose folds stay coherent!
    if (isWardrobe && createLatticeBind && ensureCanonicalBodyTree()) {
      if (!rec.lattice) {
        rec.lattice = createLatticeBind(canonicalBodyWorld, canonicalBodyIndices, worldPos);
      }
      // Evaluate warped body delta once per apply pass (cached on currentField)
      if (!currentField.__bodyWorldDelta) {
        const bd = new Float32Array(canonicalBodyWorld.length);
        for (let i = 0; i < canonicalBodyWorld.length; i += 3) {
          const bx = canonicalBodyWorld[i], by = canonicalBodyWorld[i + 1], bz = canonicalBodyWorld[i + 2];
          currentField.warp(bx, by, bz, tmpW);
          bd[i] = tmpW[0] - bx;
          bd[i + 1] = tmpW[1] - by;
          bd[i + 2] = tmpW[2] - bz;
        }
        currentField.__bodyWorldDelta = bd;
      }
      const worldDelta = rec.lattice.transferDelta(currentField.__bodyWorldDelta);
      const e = invWorldToLocal.elements;
      for (let i = 0; i < count; i++) {
        const k = i * 3;
        const dx = worldDelta[k], dy = worldDelta[k + 1], dz = worldDelta[k + 2];
        shapeDelta[k]     = e[0] * dx + e[4] * dy + e[8]  * dz;
        shapeDelta[k + 1] = e[1] * dx + e[5] * dy + e[9]  * dz;
        shapeDelta[k + 2] = e[2] * dx + e[6] * dy + e[10] * dz;
      }
      rec.hasShape = true;
      composeDeltas(mesh);
      return;
    }

    // Direct smooth warp for body meshes (and fallback if lattice unavailable)
    const e = invWorldToLocal.elements;
    for (let i = 0; i < count; i++) {
      const k = i * 3;
      const x = worldPos[k], y = worldPos[k + 1], z = worldPos[k + 2];
      currentField.warp(x, y, z, tmpW);
      const dx = tmpW[0] - x, dy = tmpW[1] - y, dz = tmpW[2] - z;
      shapeDelta[k]     = e[0] * dx + e[4] * dy + e[8]  * dz;
      shapeDelta[k + 1] = e[1] * dx + e[5] * dy + e[9]  * dz;
      shapeDelta[k + 2] = e[2] * dx + e[6] * dy + e[10] * dz;
    }
    rec.hasShape = true;
    composeDeltas(mesh);
  }

  function registerMesh(mesh) {
    if (!mesh?.isSkinnedMesh || mesh.userData?.__outline || records.has(mesh)) return;
    ensureBodyDeltaAttribute(mesh);
    const rec = captureCanonicalMesh(mesh, mainBoneWorlds, canonicalMainInverses, mainSkeleton);
    records.set(mesh, rec);
    if (!field.identity) applyMeshShape(rec, field);
  }

  function unregisterMesh(mesh) {
    records.delete(mesh);
  }

  // Register any initial garments already in skinned[]
  for (const m of skinned) {
    if (m.userData?.wardrobe && !m.userData?.__outline) registerMesh(m);
  }

  // Apply skeleton rest-position warp + exact boneInverse recomputation while preserving live pose rotations!
  function applySkeletonShape(currentField) {
    // 1. Snapshot live pose (quaternions + pelvis relative offset from previous rest)
    const prevPelvisRest = canonicalBoneLocal.get(bones.pelvis);
    const livePelvisOffset = bones.pelvis.position.clone().sub(currentPelvisRestLocal);
    const liveQuats = new Map();
    for (const b of boneList) liveQuats.set(b, b.quaternion.clone());

    // 2. Temporarily set rest pose (identity rotations) to compute exact warped local positions & boneInverses
    for (const b of boneList) {
      b.quaternion.identity();
      b.scale.set(1, 1, 1);
    }

    if (currentField.identity) {
      for (const b of boneList) b.position.copy(canonicalBoneLocal.get(b));
      root.updateMatrixWorld(true);
      for (const sk of allSkeletons) {
        const orig = canonicalSkelInverses.get(sk);
        for (let i = 0; i < sk.boneInverses.length; i++) sk.boneInverses[i].copy(orig[i]);
      }
      currentPelvisRestLocal.copy(prevPelvisRest);
    } else {
      // Compute warped world position for every bone
      const warpedWorld = new Map();
      for (const b of boneList) {
        const w0 = canonicalBoneWorld.get(b);
        const w1 = currentField.warp(w0.x, w0.y, w0.z, [0, 0, 0]);
        warpedWorld.set(b, new THREE.Vector3(w1[0], w1[1], w1[2]));
      }

      // Traverse hierarchy top-down (root -> children) so parent matrixWorld is up-to-date
      const visited = new Set();
      function placeBone(b) {
        if (visited.has(b)) return;
        if (b.parent && b.parent.isBone && !visited.has(b.parent)) placeBone(b.parent);
        visited.add(b);
        // Proxy twist bones sit at exact local origin (0,0,0) under their host bone
        if (b.userData?.neckTwistProxy || b.userData?.spineTwistProxy || b.userData?.limbTwistProxy) {
          b.position.set(0, 0, 0);
          b.updateMatrixWorld(false);
          return;
        }
        const targetW = warpedWorld.get(b);
        if (targetW && b.parent) {
          b.parent.updateMatrixWorld(true);
          tmpV.copy(targetW);
          b.parent.worldToLocal(tmpV);
          b.position.copy(tmpV);
        }
        b.updateMatrixWorld(false);
      }
      root.updateMatrixWorld(true);
      for (const b of boneList) placeBone(b);
      root.updateMatrixWorld(true);

      currentPelvisRestLocal.copy(bones.pelvis.position);

      // Recompute exact boneInverses: boneInverse_new = inv(W_bone_new) * W_bone_old * boneInverse_old
      // Since at rest pose M_skin = W_bone * boneInverse * bindMatrix, this preserves the EXACT
      // original bindMatrix relationship (including GLB root scale/offset) with zero drift!
      const invNew = new THREE.Matrix4();
      const comp = new THREE.Matrix4();
      for (const sk of allSkeletons) {
        const origInv = canonicalSkelInverses.get(sk);
        for (let i = 0; i < sk.bones.length; i++) {
          const b = sk.bones[i];
          const wOld = canonicalBoneWorldMat.get(b);
          if (!wOld) continue;
          invNew.copy(b.matrixWorld).invert();
          comp.multiplyMatrices(invNew, wOld);
          sk.boneInverses[i].multiplyMatrices(comp, origInv[i]);
        }
      }
    }

    // Sync scapula rest anchor in jointfix.js so 118mm clavicle glide starts from warped shoulder width
    jointFix?.syncRestPositions?.();

    // Scale & seat hair-root and 3D comic faceRig cleanly inside head local space
    const [hsx, hsy, hsz] = currentField.headScale;
    const hGrp = toonCtrl?.hairGroup || bones.head?.children?.find(c => c.userData?.__hair) || hairGroup;
    const fGrp = toonCtrl?.faceGroup || bones.head?.children?.find(c => c.name === 'face-expr' || c.userData?.__faceExpr) || faceGroup;
    if (hGrp) {
      hGrp.scale.set(hsx, hsy, hsz);
      if (canonicalHairPos) hGrp.position.copy(canonicalHairPos);
    }
    if (fGrp) {
      fGrp.scale.set(hsx, hsy, hsz);
      if (canonicalFacePos) fGrp.position.copy(canonicalFacePos);
    }

    // 3. Restore live pose rotations & scaled pelvis offset
    for (const b of boneList) b.quaternion.copy(liveQuats.get(b));
    bones.pelvis.position.copy(currentPelvisRestLocal).add(livePelvisOffset);
    root.updateMatrixWorld(true);
  }

  const currentPelvisRestLocal = canonicalBoneLocal.get(bones.pelvis).clone();

  function apply(nextShape, { silent = false } = {}) {
    const normalized = normalizeBodyShape(nextShape);
    state = normalized;
    field = createProportionField(state, landmarks);
    version++;

    // Apply mesh deformations first (body + garments), then update skeleton pivots & boneInverses
    for (const rec of records.values()) applyMeshShape(rec, field);
    applySkeletonShape(field);

    onShapeApplied?.({
      state: { ...state },
      field,
      pelvisRestLocal: currentPelvisRestLocal.clone(),
      heightScale: field.heightScale,
      silent,
      version,
    });
    return { ...state };
  }

  function set(patch, opts = {}) {
    if (!patch || typeof patch !== 'object') return { ...state };
    return apply({ ...state, ...patch }, opts);
  }

  function setPreset(id, opts = {}) {
    const preset = BODY_PRESETS.find(p => p.id === id);
    if (!preset) return { ...state };
    return apply({ ...preset.values }, opts);
  }

  function reset(opts = {}) {
    return apply({ ...DEFAULT_BODY_SHAPE }, opts);
  }

  return {
    params: BODY_PARAMS,
    presets: BODY_PRESETS,
    defaults: DEFAULT_BODY_SHAPE,
    get state() { return { ...state }; },
    get field() { return field; },
    get version() { return version; },
    get identity() { return field.identity; },
    get pelvisRestLocal() { return currentPelvisRestLocal.clone(); },
    measurements: () => field.measure(),
    matchPreset: () => matchBodyPreset(state),
    set,
    setPreset,
    reset,
    registerMesh,
    unregisterMesh,
    getCanonicalWorld: mesh => records.get(mesh)?.worldPos || null,
    setClothPush,
    composeDeltas,
  };
}
