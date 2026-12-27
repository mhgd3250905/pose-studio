// Next 04 (R89) independent wool-felt mannequin character adapter for Pose Studio V4.
// Bridges Studio's canonical T-pose proxy skeleton, action library, MoCap tracks,
// IK/ROM, camera rigs, live 3D stages, and exports onto Next 04's 9-part watertight
// SDF mannequin, 51-joint hierarchy, dual-quaternion joint-light shaders, and shuffled
// LOD wool-fiber pile — without altering Next 03 or standalone R89 pages.

import * as THREE from './vendor/three.module.min.js';
import { createTailor04 } from './felt04-tailor.js';
import { shoulderShader04 } from './felt04-shoulder.js';
import { surfaceSampler04 } from './felt04-surface.js';
import { createRig } from './felt04/articulation.js';
import { footwork } from './footwork.js';
import {
  FELT04_MATERIALS,
  FELT04_MAT_IDS,
  FELT04_MAT_MAP,
  FELT04_SUITS,
  FELT04_SUIT_IDS,
  FELT04_SUIT_MAP,
  FELT04_TOPS,
  FELT04_TOP_IDS,
  FELT04_TOP_MAP,
  FELT04_BOTTOMS,
  FELT04_BOTTOM_IDS,
  FELT04_BOTTOM_MAP,
  FELT04_DEFAULT_TOP_COLOR,
  FELT04_DEFAULT_BOTTOM_COLOR,
  FELT04_TOP_SWATCHES,
  FELT04_BOTTOM_SWATCHES,
  FELT04_FACE_IDS,
  FELT04_HAIRS,
  FELT04_HAIR_IDS,
  FELT04_HAIR_MAP,
  FELT04_DEFAULT_HAIR_COLOR,
  FELT04_HAIR_SWATCHES,
  FELT04_SHOE_STYLES,
  FELT04_SHOE_STYLE_IDS,
  FELT04_SHOE_STYLE_MAP,
  FELT04_SHOE_COLORWAYS,
  FELT04_DEFAULT_SHOE_STYLE,
  FELT04_SUIT_GLSL,
  normalizeFelt04Material,
  normalizeFelt04Suit,
  normalizeFelt04Top,
  normalizeFelt04Bottom,
  normalizeFelt04Hex,
  normalizeFelt04Face,
  normalizeFelt04Hair,
  normalizeFelt04HairColor,
  normalizeFelt04ShoeStyle,
  resolveFelt04ShoePalette,
} from './felt04-materials.js';

export {
  FELT04_MATERIALS, FELT04_MAT_IDS, FELT04_MAT_MAP,
  FELT04_SUITS, FELT04_SUIT_IDS, FELT04_SUIT_MAP,
  FELT04_TOPS, FELT04_TOP_IDS, FELT04_TOP_MAP,
  FELT04_BOTTOMS, FELT04_BOTTOM_IDS, FELT04_BOTTOM_MAP,
  FELT04_DEFAULT_TOP_COLOR, FELT04_DEFAULT_BOTTOM_COLOR,
  FELT04_TOP_SWATCHES, FELT04_BOTTOM_SWATCHES,
  FELT04_FACE_IDS,
  FELT04_HAIRS, FELT04_HAIR_IDS, FELT04_HAIR_MAP,
  FELT04_DEFAULT_HAIR_COLOR, FELT04_HAIR_SWATCHES,
  FELT04_SHOE_STYLES, FELT04_SHOE_STYLE_IDS, FELT04_SHOE_STYLE_MAP,
  FELT04_SHOE_COLORWAYS, FELT04_DEFAULT_SHOE_STYLE,
  normalizeFelt04Material, normalizeFelt04Suit,
  normalizeFelt04Top, normalizeFelt04Bottom, normalizeFelt04Hex,
  normalizeFelt04Face, normalizeFelt04Hair, normalizeFelt04HairColor,
  normalizeFelt04ShoeStyle, resolveFelt04ShoePalette,
};

const V3 = THREE.Vector3;
const Q4 = THREE.Quaternion;
const M4 = THREE.Matrix4;
const D2R = Math.PI / 180;
const r4 = x => Math.round(x * 1e4) / 1e4;

export const FELT04_CHAR_ID = 'felt04';
export const FELT04_CHAR_NAME = 'Next 04 毛毡';
export const FELT04_STUDIO_HIP_Y = 883;

// Lower Studio Next 04 hip pivot from R89's 910 mm to 883 mm (Δy = -27 mm) so a 90° lifted
// thigh's lower edge (883 - 80 = 803 mm) aligns flush with the trunk bottom (803 mm) with
// zero standing change and zero protruding crotch lump. Idempotent across repeated calls.
function lowerStudioHipPivots(rig) {
  const pelvisRest = rig.byName.pelvis.rest;
  for (const s of rig.sides) {
    s.thigh.rest.y = FELT04_STUDIO_HIP_Y;
    s.thigh.bone.position.copy(s.thigh.rest).sub(pelvisRest).multiplyScalar(0.001);
    s.knee.bone.position.copy(s.knee.rest).sub(s.thigh.rest).multiplyScalar(0.001);
  }
  rig.update();
}

// Lightweight Euler=2 watertight marching steps (mm) paired with palm-only forearm,
// flush-knee / sculpted-foot lower limbs, and 30 analytical overlapping phalanges:
// The 39 body shells share a 300k triangle budget checked in tests/felt04-studio.mjs.
export const STUDIO_SEGMENT_SPECS = Object.freeze([
  { field: 'trunk', part: 'core', id: null, bounds: [0, 215, 789, 1791, -135, 145], step: 5.4, mirror: true, tone: 0 },
  { field: 'upper', part: 'arm', id: 'UpperArm', bounds: [88, 276, 1089, 1465, -93, 89], step: 6.0, mirror: false, tone: 1 },
  { field: 'elbow', part: 'arm', id: 'Forearm', bounds: [152, 323, 745, 1187, -82, 115], step: 4.0, mirror: false, tone: 2, palmOnly: true },
  { field: 'thigh', part: 'leg', id: 'Thigh', bounds: [0, 190, 425, 1005, -125, 117], step: 6.4, mirror: false, tone: 1 },
  { field: 'knee', part: 'leg', id: 'Shin', bounds: [28, 222, -9, 565, -97, 215], step: 3.4, mirror: false, tone: 2 },
]);

const STUDIO_ORDERED = [
  'pelvis', 'spineLower', 'spineUpper', 'torso', 'neck', 'head',
  'leftScapula', 'leftUpperArm', 'leftForearm', 'leftHand',
  'rightScapula', 'rightUpperArm', 'rightForearm', 'rightHand',
  'leftThigh', 'leftShin', 'leftFoot',
  'rightThigh', 'rightShin', 'rightFoot',
  'leftToe', 'rightToe',
];

const STUDIO_PARENT = {
  spineLower: 'pelvis', spineUpper: 'spineLower', torso: 'spineUpper', neck: 'torso', head: 'neck',
  leftScapula: 'torso', leftUpperArm: 'leftScapula', leftForearm: 'leftUpperArm', leftHand: 'leftForearm',
  rightScapula: 'torso', rightUpperArm: 'rightScapula', rightForearm: 'rightUpperArm', rightHand: 'rightForearm',
  leftThigh: 'pelvis', leftShin: 'leftThigh', leftFoot: 'leftShin', leftToe: 'leftFoot',
  rightThigh: 'pelvis', rightShin: 'rightThigh', rightFoot: 'rightShin', rightToe: 'rightFoot',
};

// Map each Studio bone to its corresponding Next 04 rig bone id.
// spineUpper + torso share Next 04's chest pivot (spineUpper merged into torso so
// torso stays editable for UI/IK while composing q(spineUpper) * q(torso)).
const STUDIO_TO_FELT = {
  pelvis: 'pelvis',
  spineLower: 'waist',
  spineUpper: 'chest',
  torso: 'chest',
  neck: 'neck',
  head: 'head',
  leftScapula: 'leftCollar',
  leftUpperArm: 'leftUpperArm',
  leftForearm: 'leftForearm',
  leftHand: 'leftHand',
  rightScapula: 'rightCollar',
  rightUpperArm: 'rightUpperArm',
  rightForearm: 'rightForearm',
  rightHand: 'rightHand',
  leftThigh: 'leftThigh',
  leftShin: 'leftShin',
  leftFoot: 'leftFoot',
  leftToe: 'leftToe',
  rightThigh: 'rightThigh',
  rightShin: 'rightShin',
  rightFoot: 'rightFoot',
  rightToe: 'rightToe',
};

// Reverse map (Next 04 bone id -> active Studio joint id for picking & sampling).
const FELT_TO_STUDIO = {
  pelvis: 'pelvis',
  waist: 'spineLower',
  chest: 'torso',
  neck: 'neck',
  head: 'head',
  leftCollar: 'leftScapula',
  leftUpperArm: 'leftUpperArm',
  leftForearm: 'leftForearm',
  leftHand: 'leftHand',
  rightCollar: 'rightScapula',
  rightUpperArm: 'rightUpperArm',
  rightForearm: 'rightForearm',
  rightHand: 'rightHand',
  leftThigh: 'leftThigh',
  leftShin: 'leftShin',
  leftFoot: 'leftFoot',
  leftToe: 'leftToe',
  rightThigh: 'rightThigh',
  rightShin: 'rightShin',
  rightFoot: 'rightFoot',
  rightToe: 'rightToe',
};

function mirrorQ(q) {
  return new Q4(q.x, -q.y, -q.z, q.w);
}

function basisQuat(ex, ey, ez) {
  const m = new M4().makeBasis(ex, ey, ez);
  return new Q4().setFromRotationMatrix(m).normalize();
}

// Compute each Next 04 bone's rest anatomical orientation R0 relative to Studio's
// canonical T-pose frame (+X left, +Y up, +Z front).
// Under Q_felt_world(j) = Q_studio_world(j) * R0(j)^-1, local rotations satisfy:
//   q_felt_local(j) = R0(parent) * q_studio_local(j) * R0(j)^-1
// and proxy bone offset v_proxy = R0(parent)^-1 * (rest_j - rest_parent) guarantees
// bit-for-bit identical world joint positions between proxyBones and Next 04 rig!
function computeRestBasis(rig) {
  const R0 = {};
  for (const j of rig.joints) R0[j.id] = new Q4();

  const { byName } = rig;
  const exUpper = byName.leftForearm.rest.clone().sub(byName.leftUpperArm.rest).normalize();
  // Next 04 standing elbow hinge is along +X (maps to Studio T-pose +Y).
  const ezUpper = new V3().crossVectors(exUpper, new V3(1, 0, 0)).normalize();
  const eyUpper = new V3().crossVectors(ezUpper, exUpper).normalize();
  R0.leftUpperArm = basisQuat(exUpper, eyUpper, ezUpper);
  R0.rightUpperArm = mirrorQ(R0.leftUpperArm);

  const exFore = byName.leftHand.rest.clone().sub(byName.leftForearm.rest).normalize();
  const ezFore = new V3().crossVectors(exFore, new V3(1, 0, 0)).normalize();
  const eyFore = new V3().crossVectors(ezFore, exFore).normalize();
  R0.leftForearm = basisQuat(exFore, eyFore, ezFore);
  R0.rightForearm = mirrorQ(R0.leftForearm);

  // Next 04 left hand frame (articulation.js): thumb/radial is (-sin(0.63), 0, cos(0.63)),
  // distal runs wrist -> middle MCP (leftDigit10), dorsal (+Y in T-pose) = radial x distal.
  const hx = byName.leftDigit10.rest.clone().sub(byName.leftHand.rest).normalize();
  const radHint = new V3(-Math.sin(0.63), 0, Math.cos(0.63));
  const hy = new V3().crossVectors(radHint, hx).normalize();
  const hz = new V3().crossVectors(hx, hy).normalize();
  R0.leftHand = basisQuat(hx, hy, hz);
  R0.rightHand = mirrorQ(R0.leftHand);

  return R0;
}

// Next 04's ease rest mesh already includes a relaxed natural finger curve (hand-form.js).
// Note: hand-form.js `tilt` ([1+i*4, 15+i*6, 28+i*7]) is CUMULATIVE from the palm plane,
// so each hierarchical joint's LOCAL rest bend is the consecutive difference:
//   index:  [1, 15-1, 28-15] = [1, 14, 13]
//   middle: [5, 21-5, 35-21] = [5, 16, 14]
//   ring:   [9, 27-9, 42-27] = [9, 18, 15]
//   pinky:  [13, 33-13, 49-33] = [13, 20, 16]
const REST_CURL_DEG = [
  [1, 14, 13],   // index
  [5, 16, 14],   // middle
  [9, 18, 15],   // ring
  [13, 20, 16],  // pinky
];
const STUDIO_DIGIT_ORDER = ['index', 'middle', 'ring', 'pinky', 'thumb'];

/**
 * Pure kinematic bridge (Node-testable, zero DOM/WebGL):
 * Creates Studio T-pose proxyBones, exact rest transforms, sync(), and finger mapping
 * around a Next 04 51-joint rig.
 */
// Next 04's own angles are also used for Agent readback, transitions and partial edits.
// Express the knuckle fan explicitly so custom spreads remain independently editable.
const DEFAULT_OPEN_FINGERS = {
  thumb: [0, 0, 0, 0, 0], index: [0, 0, 0, 0], middle: [0, 0, 0, 0], ring: [0, 0, 0, 0], pinky: [0, 0, 0, 0],
};
const FIST_FINGERS = {
  thumb: [33, 35.2, 42, 34.6, 19], index: [78, 90, 54, -10], middle: [80, 90, 55, -2], ring: [82, 91, 56, 6], pinky: [83, 91, 51, 17],
};
export const FELT04_HAND_POSES = {
  footwork,
  open: DEFAULT_OPEN_FINGERS,
  relaxed: { thumb: [7, 3, 1, 0, 0], index: [8, 7, 3, 0], middle: [10, 8, 4, 0], ring: [12, 10, 5, 0], pinky: [12, 8, 4, 0] },
  fist: FIST_FINGERS,
  grip: { thumb: [41.3, 23.5, 11.6, 35, 26.3], index: [56, 68, 42, -10], middle: [61, 71, 45, -2], ring: [63, 72, 47, 6], pinky: [65, 73, 48, 17] },
  support: { thumb: [-2, 0, 0, 0, 0], index: [3, 1, 0, 0], middle: [6, 2, 0, 0], ring: [9, 2, 0, 0], pinky: [7, 1, 0, 0] },
  point: { ...FIST_FINGERS, thumb: [5, 22, 15, 5, 24], index: [0, 3, 1, 0] },
  victory: { ...FIST_FINGERS, thumb: [24, 25, 10, 0, 29], index: [0, 2, 0, 9], middle: [1, 2, 0, -5] },
  like: { ...FIST_FINGERS, thumb: [-14, 0, 0, 32, 0] },
  pinch: { thumb: [19.7, 16.5, 13.2, 5.9, 14.1], index: [31.4, 57.1, 56.6, -1.1], middle: [30, 36, 13, 0], ring: [40, 45, 23, 0], pinky: [45, 54, 28, 0] },
};

export function createFelt04Kinematics(rig = createRig(), nativePelvisRest = null) {
  lowerStudioHipPivots(rig);
  const R0 = computeRestBasis(rig);
  const R0Inv = Object.fromEntries(Object.entries(R0).map(([k, q]) => [k, q.clone().invert()]));

  const proxyRoot = new THREE.Group();
  proxyRoot.name = 'Pose Studio · Next 04 Proxy Rig';
  const proxyBones = {};

  for (const id of STUDIO_ORDERED) {
    const node = new THREE.Object3D();
    node.name = id;
    const parentId = STUDIO_PARENT[id];
    const feltId = STUDIO_TO_FELT[id];
    if (!parentId) {
      node.position.copy(rig.byName[feltId].rest).multiplyScalar(0.001);
      proxyRoot.add(node);
    } else if (id === 'torso') {
      // Shares spineUpper's pivot (chest) so spineUpper + torso compose cleanly onto chest.
      node.position.set(0, 0, 0);
      proxyBones[parentId].add(node);
    } else {
      const parentFeltId = STUDIO_TO_FELT[parentId];
      const off = rig.byName[feltId].rest.clone().sub(rig.byName[parentFeltId].rest).multiplyScalar(0.001);
      off.applyQuaternion(R0Inv[parentFeltId]);
      node.position.copy(off);
      proxyBones[parentId].add(node);
    }
    proxyBones[id] = node;
  }
  proxyRoot.updateMatrixWorld(true);

  const pelvisRest = proxyBones.pelvis.position.clone();
  const nativeHipY = nativePelvisRest?.y > 0.2 ? nativePelvisRest.y : 0.963329;
  const rootScale = pelvisRest.y / nativeHipY;

  const restWorld = {};
  const _w = new V3();
  for (const id of STUDIO_ORDERED) {
    proxyBones[id].getWorldPosition(_w);
    restWorld[id] = _w.toArray().map(r4);
  }

  const boneAxes = {
    upperArm: proxyBones.leftForearm.position.toArray(),
    forearm: proxyBones.leftHand.position.toArray(),
    thigh: proxyBones.leftShin.position.toArray(),
    shin: proxyBones.leftFoot.position.toArray(),
  };

  // Precomputed sync entries for fast per-frame mapping.
  const directEntries = [];
  for (const id of STUDIO_ORDERED) {
    if (id === 'pelvis' || id === 'spineUpper' || id === 'torso') continue;
    const feltId = STUDIO_TO_FELT[id];
    const parentFeltId = STUDIO_TO_FELT[STUDIO_PARENT[id]];
    directEntries.push({
      proxy: proxyBones[id],
      feltBone: rig.byName[feltId].bone,
      rParent: R0[parentFeltId],
      rSelfInv: R0Inv[feltId],
      isIdentityRest: R0[parentFeltId].w > 0.999999 && R0Inv[feltId].w > 0.999999,
    });
  }

  const feltPelvis = rig.byName.pelvis.bone;
  const feltChest = rig.byName.chest.bone;
  const _tmpP = new V3();
  const _tmpQ = new Q4();

  function sync() {
    proxyRoot.updateMatrixWorld(true);
    proxyBones.pelvis.getWorldPosition(_tmpP);
    feltPelvis.position.copy(_tmpP);
    feltPelvis.quaternion.copy(proxyBones.pelvis.quaternion);

    // Compose spineUpper * torso -> Next 04 chest (both R0 = Identity).
    feltChest.quaternion.copy(proxyBones.spineUpper.quaternion).multiply(proxyBones.torso.quaternion);

    for (let i = 0; i < directEntries.length; i++) {
      const e = directEntries[i];
      if (e.isIdentityRest) {
        e.feltBone.quaternion.copy(e.proxy.quaternion);
      } else {
        e.feltBone.quaternion.copy(e.rParent).multiply(e.proxy.quaternion).multiply(e.rSelfInv);
      }
    }

    rig.update();
    rig.updateSeat?.();
    rig.updateShoulders?.();
  }

  // Apply Studio finger angles (open/relaxed/fist/grip/support/etc. or custom per-digit)
  // onto Next 04's 30 overlapping finger phalanges (15 per hand), with exact L/R axial mirror.
  const _sin63 = Math.sin(0.63);
  const _cos63 = Math.cos(0.63);
  const _eU_L = rig.byName.leftDigit10.rest.clone().sub(rig.byName.leftHand.rest).normalize();
  const _eV_L = new V3(-_sin63, 0, _cos63).normalize(); // radial (+v, toward thumb)
  const _eW_L = new V3().crossVectors(_eU_L, _eV_L).normalize(); // palmar (+w)
  const _curlL = _eV_L.clone().negate();
  const _wrapWorldL = _eW_L.clone().multiplyScalar(-0.60).addScaledVector(_eU_L, 0.80).normalize();
  const _curlAxis = new V3();
  const _spreadAxis = new V3();
  const _oppAxis = new V3();
  const _wrapLocal = new V3();
  const _alignedCurl = new V3();
  const _qCurl = new Q4();
  const _qSpread = new Q4();
  const _qSpreadInv = new Q4();
  const _qOpp = new Q4();
  const _q0Inv = new Q4();

  function setMirroredAxis(out, leftAxis, s) {
    return out.set(leftAxis.x, leftAxis.y * s, leftAxis.z * s);
  }

  function applyFingers(sideName, fingerMap) {
    const s = sideName === 'left' ? 1 : -1;
    const sideEntry = rig.sides[sideName === 'left' ? 1 : 0];
    if (!sideEntry) return;
    const pose = fingerMap || DEFAULT_OPEN_FINGERS;

    // Exact axial reflection across X=0: (ax, ay, az) -> (ax, s*ay, s*az).
    setMirroredAxis(_curlAxis, _curlL, s);
    setMirroredAxis(_spreadAxis, _eW_L, s);
    setMirroredAxis(_oppAxis, _eU_L, s);

    for (let k = 0; k < 5; k++) {
      const dName = STUDIO_DIGIT_ORDER[k];
      const vals = pose[dName] || DEFAULT_OPEN_FINGERS[dName];
      const chain = sideEntry.digits[k];
      if (!chain || !vals) continue;

      if (k < 4) {
        const restCurl = REST_CURL_DEG[k];
        const spreadDeg = vals[3] || 0;
        const hasSpread = Math.abs(spreadDeg) > 0.01;
        if (hasSpread) {
          _qSpread.setFromAxisAngle(_spreadAxis, spreadDeg * D2R);
          _qSpreadInv.copy(_qSpread).invert();
          _alignedCurl.copy(_curlAxis).applyQuaternion(_qSpreadInv).normalize();
        }

        for (let l = 0; l < 3; l++) {
          const targetDeg = vals[l] || 0;
          const deltaDeg = targetDeg - restCurl[l];
          if (l === 0) {
            _qCurl.setFromAxisAngle(_curlAxis, deltaDeg * D2R);
            if (hasSpread) chain[l].bone.quaternion.copy(_qCurl).multiply(_qSpread);
            else chain[l].bone.quaternion.copy(_qCurl);
          } else {
            // Express hand-frame curl axis in bone[0]'s post-spread local frame so PIP & DIP
            // curl straight into the palm instead of fanning back outward.
            chain[l].bone.quaternion.setFromAxisAngle(hasSpread ? _alignedCurl : _curlAxis, deltaDeg * D2R);
          }
        }
      } else {
        // Thumb: Studio angles [cmcFlex, mcpFlex, ipFlex, cmcSpread, opposition]
        const cmcFlex = vals[0] || 0;
        const mcpFlex = vals[1] || 0;
        const ipFlex = vals[2] || 0;
        const cmcSpread = vals[3] || 0;
        const opp = vals[4] || 0;

        const oppDeg = opp * 1.15 + Math.max(0, cmcFlex) * 0.58;
        const flexDeg = (cmcFlex - 4) * 0.44;
        const spDeg = cmcSpread * 0.55;

        _qOpp.setFromAxisAngle(_oppAxis, oppDeg * D2R);
        _qCurl.setFromAxisAngle(_curlAxis, flexDeg * D2R);
        _qSpread.setFromAxisAngle(_spreadAxis, spDeg * D2R);
        chain[0].bone.quaternion.copy(_qOpp).multiply(_qCurl).multiply(_qSpread);

        // Local wrap axis in CMC's rotated frame curves MCP & IP snugly across the front
        // of packed index/middle middle-phalanges (~3 o'clock) with natural distal tuck.
        _q0Inv.copy(chain[0].bone.quaternion).invert();
        setMirroredAxis(_wrapLocal, _wrapWorldL, s).applyQuaternion(_q0Inv).normalize();
        chain[1].bone.quaternion.setFromAxisAngle(_wrapLocal, (mcpFlex - 4) * 0.96 * D2R);
        chain[2].bone.quaternion.setFromAxisAngle(_wrapLocal, (ipFlex - 4) * (ipFlex < 4 ? 1.42 : 1) * D2R);
      }
    }
  }

  function applyHands(handPose = {}, customFingers = {}) {
    for (const side of ['left', 'right']) {
      const preset = FELT04_HAND_POSES[handPose?.[side] || 'open'] || DEFAULT_OPEN_FINGERS;
      const resolved = customFingers?.[side] ? { ...preset, ...customFingers[side] } : preset;
      applyFingers(side, resolved);
    }
    rig.update();
  }

  // Precompute periodic support-hand-pinned retargeting ({ p, qDelta }) for non-native
  // playback of Studio animations carrying per-frame hand locks (e.g. Thomas Flare R2):
  //   1) Wide-filtered periodic pelvis orbit removes any double-support horizontal twitch
  //   2) R2 matches shoulder height to full arm reach and centres the two straddle passes
  //   3) Analytical 2-bone arm IK pins locked wrists to fixed stage anchors (0.00 mm slide)
  //      and fades arm quaternion deltas cleanly over 12 unlocked frames (zero takeoff/landing snap).
  const _supportAnimCache = new WeakMap();
  const _palmSamples = [1, -1].map(s => {
    const side = rig.sides[s === 1 ? 1 : 0];
    const pts = [
      { j: side.wrist, off: new V3(s * 14, -22, 8) },
      { j: side.wrist, off: new V3(s * 24, -65, 22) },
      { j: side.wrist, off: new V3(s * -10, -24, -8) },
      { j: side.wrist, off: new V3(s * 18, -38, -14) },
    ];
    for (let k = 0; k < 5; k++) {
      pts.push({ j: side.digits[k][0], off: new V3(0, 0, 0) });
      pts.push({ j: side.digits[k][2], off: new V3(0, -18, 0) });
    }
    return pts;
  });
  const _pv = new V3();
  function _minPalmY(pts) {
    let m = Infinity;
    for (let i = 0; i < pts.length; i++) {
      const { j, off } = pts[i];
      _pv.copy(off).applyQuaternion(rig.rotations[j.index]);
      const y = j.world.y + _pv.y * 0.001;
      if (y < m) m = y;
    }
    return m;
  }
  function _solveArmIK2(side, targetWorld, straight) {
    const uBone = proxyBones[side + 'UpperArm'];
    const fBone = proxyBones[side + 'Forearm'];
    const hBone = proxyBones[side + 'Hand'];
    proxyBones.pelvis.updateMatrixWorld(true);
    const pS = uBone.getWorldPosition(new V3());
    const pE = fBone.getWorldPosition(new V3());
    const pW = hBone.getWorldPosition(new V3());
    const qWOrig = hBone.getWorldQuaternion(new Q4());
    const L1 = pS.distanceTo(pE), L2 = pE.distanceTo(pW);
    const toT = targetWorld.clone().sub(pS);
    const rawDist = toT.length();
    const dir = toT.clone().divideScalar(rawDist || 1);
    // A straight chain has no bend plane. A near-zero pole would flip at R2 46→47.
    const newE = pS.clone().addScaledVector(dir, L1);
    if (!straight) {
      const dist = THREE.MathUtils.clamp(rawDist, Math.abs(L1 - L2) + 1e-4, (L1 + L2) - 5e-4);
      const curSW = pW.clone().sub(pS).normalize();
      const pole = pE.clone().sub(pS);
      pole.addScaledVector(curSW, -pole.dot(curSW));
      if (pole.lengthSq() < 1e-8) pole.set(0, 0, -1).applyQuaternion(uBone.getWorldQuaternion(new Q4()));
      pole.addScaledVector(dir, -pole.dot(dir));
      if (pole.lengthSq() < 1e-8) pole.set(0, 1, 0).cross(dir);
      pole.normalize();
      const cosA = THREE.MathUtils.clamp((L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist), -1, 1);
      newE.copy(pS).addScaledVector(dir, L1 * cosA).addScaledVector(pole, L1 * Math.sqrt(1 - cosA * cosA));
    }

    const dqU = new Q4().setFromUnitVectors(pE.clone().sub(pS).normalize(), newE.clone().sub(pS).normalize());
    const uParQ = uBone.parent.getWorldQuaternion(new Q4());
    uBone.quaternion.copy(uParQ.clone().invert().multiply(dqU.multiply(uBone.getWorldQuaternion(new Q4())))).normalize();
    uBone.updateMatrixWorld(true);

    const pW2 = hBone.getWorldPosition(new V3()), pE2 = fBone.getWorldPosition(new V3());
    const dqF = new Q4().setFromUnitVectors(pW2.clone().sub(pE2).normalize(), targetWorld.clone().sub(pE2).normalize());
    const fParQ = fBone.parent.getWorldQuaternion(new Q4());
    fBone.quaternion.copy(fParQ.clone().invert().multiply(dqF.multiply(fBone.getWorldQuaternion(new Q4())))).normalize();
    fBone.updateMatrixWorld(true);

    const hParQ = hBone.parent.getWorldQuaternion(new Q4());
    hBone.quaternion.copy(hParQ.clone().invert().multiply(qWOrig)).normalize();
    hBone.updateMatrixWorld(true);
  }

  // R2 has two different transfers: a centred rear straddle and a front
  // sweep where the shoulders travel across the hands ahead of the hips.
  function fitFlareSupport(frames, raw, out, reach, left, right) {
    const N = frames.length;
    const rot = (f, id) => new Q4().fromArray(frames[f].q[id]).normalize();
    const mirror = q => new Q4(q.x, -q.y, -q.z, q.w);
    const xAxis = q => new V3(1, 0, 0).applyQuaternion(q);
    const zAxis = new V3(0, 0, 1);
    const halfSpan = proxyBones.leftScapula.position.x + proxyBones.leftUpperArm.position.x;
    const angle = t => t * 2 * Math.PI / N;
    const contact = raw.findIndex((r, i) => i && r.lock[0] && !raw[i - 1].lock[0]);
    const release = raw.findIndex((r, i) => i > contact && !r.lock[1]) - 1;
    const catchFrame = raw.findIndex((r, i) => i > release && r.lock[1]);
    const lead = N / 2 - contact;
    const { smoothstep } = THREE.MathUtils;
    // Keep the original orbit through front support. Ease out the leg
    // correction before the fastest sweep, then release hip roll with the hand.
    const front = raw.map((_, f) => smoothstep(-Math.cos(angle(f)), -0.25, 0.72));
    const pairWeight = front.map((w, f) => 1 - w * smoothstep(f, contact - 12, N / 2 + 1));
    const shoulders = raw.map((r, f) => r.shoulder.clone().add(out[f].p));
    const centres = shoulders.map((c, f) => {
      const peer = shoulders[(N - f) % N];
      const mix = (1 - front[f]) * (0.35 + 0.15 * Math.cos(angle(f)) ** 4);
      return c.clone().lerp(new V3(-peer.x, peer.y, peer.z), mix);
    });
    const legs = frames.map((_, f) => {
      const pelvis = rot(f, 'pelvis');
      return ['left', 'right'].map(side => ({
        thigh: pelvis.clone().multiply(rot(f, side + 'Thigh')), foot: rot(f, side + 'Foot'),
      }));
    });
    function sweep(f) {
      // Invert frame = phase - lead * (1 - cos(phase)) / 2.
      let t = f;
      for (let i = 0; i < 4; i++) {
        t -= (t - lead * (1 - Math.cos(angle(t))) / 2 - f) / (1 - lead * Math.PI / N * Math.sin(angle(t)));
      }
      const peer = (2 * N + f - 2 * t) % N;
      const j = Math.floor(peer), u = peer - j;
      // Keep the original fast low sweep and high-leg dwell on right support.
      // Carry more of that arc into left support, retaining its own recovery.
      const lateral = Math.sin(angle(t));
      const blend = 0.12 + 0.38 * Math.cos(angle(t)) ** 6 + 0.46 * Math.max(0, -lateral) ** 4;
      // Let the low leg sweep back and up before opening the straddle.
      // Restore full pairing only as we reach frame zero.
      const releaseMirror = 0.7 * smoothstep(f, 115, 130) * (1 - smoothstep(f, 131, N));
      const leg = (side, part) => {
        const other = legs[j][1 - side][part].clone().slerp(legs[(j + 1) % N][1 - side][part], u);
        return legs[f][side][part].clone().slerp(mirror(other), blend * pairWeight[f] * (1 - releaseMirror));
      };
      return { phase: angle(t), leg };
    }
    // On the return to rear support the low leg used to travel almost entirely
    // in depth while the pelvis rose. Lead the turn with the whole leg, first
    // reaching low, then lifting through the outside of the sweep. Keep both
    // the correction and its slope zero at either end of the support phase.
    function leadReturnSweep(f, thigh) {
      if (f <= release + 1 || f >= catchFrame) return;
      const t = (f - release - 1) / (catchFrame - release - 1);
      const weight = Math.sin(Math.PI * t) ** 2;
      const up = new V3(0, 1, 0);
      const liftAxis = proxyBones.leftShin.position.clone().applyQuaternion(thigh).cross(up).normalize();
      const lift = -THREE.MathUtils.degToRad(8) * Math.sin(2 * Math.PI * t + 0.25);
      thigh.premultiply(new Q4().setFromAxisAngle(liftAxis, lift * weight));
      thigh.premultiply(new Q4().setFromAxisAngle(up, -THREE.MathUtils.degToRad(28) * weight));
    }
    // At double support both fixed-length arms must reach the ground together.
    // Solve the small chest roll that makes both required centre heights equal.
    // The palms in this clip have different locked rotations. Use the wrist
    // heights measured from each open hand's contact patch, independent of
    // the finger pose that happened to be active when loading the clip.
    left.y = .03916;
    right.y = .04046;
    left.z = right.z = 0;
    const poses = centres.map((c, f) => {
      const pelvis = rot(f, 'pelvis');
      const waist = pelvis.clone().multiply(rot(f, 'spineLower'));
      const chest = waist.clone().multiply(rot(f, 'spineUpper')).multiply(rot(f, 'torso'));
      const axis = xAxis(chest);
      const { phase, leg } = sweep(f);
      const level = new Q4().slerp(new Q4().setFromUnitVectors(axis, new V3(1, 0, 0)), pairWeight[f] * Math.cos(phase) ** 22);
      const half = axis.applyQuaternion(level).multiplyScalar(halfSpan);
      const height = (anchor, sign, angle) => {
        const h = half.clone().applyAxisAngle(zAxis, angle).multiplyScalar(sign);
        const dx = c.x + h.x - anchor.x, dz = c.z + h.z - anchor.z;
        return anchor.y - h.y + Math.sqrt(reach * reach - dx * dx - dz * dz);
      };
      const [l, r] = raw[f].lock;
      let roll = 0;
      if (l && r) {
        for (let i = 0; i < 6; i++) roll += (height(left, 1, roll) - height(right, -1, roll)) / (2 * halfSpan);
      }
      return { pelvis, waist, chest, leg, level, height, roll, dual: l && r };
    });
    const lower = proxyBones.spineLower.position, upper = proxyBones.spineUpper.position;
    const hipMid = proxyBones.leftThigh.position.clone().lerp(proxyBones.rightThigh.position, 0.5);
    const hipToWaist = lower.clone().sub(hipMid);
    // Pass through a square pelvis one frame before the front hand catch.
    // Offset the authored R2 rotation, preserving its angular velocity as we
    // pass through level. Ease the offset away over the outgoing sweep.
    const crossing = contact - 1;
    const entry = crossing - 8;
    const square = new Q4().setFromUnitVectors(xAxis(poses[crossing].pelvis), new V3(1, 0, 0));
    // Keep the descending leg's travel through the next centre crossing.
    // Match the other leg to it without retiming either side of the sweep.
    const frontLeg = poses[crossing].leg;
    function frontBias(part) {
      const l = frontLeg(0, part), r = frontLeg(1, part);
      const centre = l.clone().slerp(mirror(r), 0.1);
      return [centre.clone().multiply(l.invert()), mirror(centre).multiply(r.invert())];
    }
    const thighBias = frontBias('thigh'), footBias = frontBias('foot');
    const support = poses.map(({ pelvis, chest, level, dual, roll }, f) => {
      // Continue the last correction briefly into flight on either side of contact.
      for (let k = 1; !dual && k <= 10; k++) {
        const a = poses[(f + N - k) % N], b = poses[(f + k) % N];
        if (!a.dual && !b.dual) continue;
        roll = (a.dual ? a : b).roll * (1 + Math.cos(Math.PI * k / 11)) / 2;
        break;
      }
      const turn = new Q4().setFromAxisAngle(zAxis, roll).multiply(level);
      const newChest = turn.clone().multiply(chest);
      const balanced = pelvis.clone().slerp(mirror(poses[(N - f) % N].pelvis), 0.35 * (1 - front[f]));
      const align = new Q4().setFromUnitVectors(xAxis(balanced), xAxis(newChest));
      const hipWeight = (1 - Math.sin(angle(f)) ** 6) * (1 - front[f] * smoothstep(f, contact, release));
      return { roll, turn, newChest, newPelvis: new Q4().slerp(align, hipWeight).multiply(balanced) };
    });
    // A constant offset preserves the R2 turn through the loop seam while
    // matching the centred pose at zero, independent of the locked shoulders.
    const rearOffset = support[0].newPelvis.clone().multiply(poses[0].pelvis.clone().invert());
    const entryOffset = support[entry].newPelvis.clone().multiply(poses[entry].pelvis.clone().invert());
    for (let f = 0; f < N; f++) {
      const { pelvis, waist, chest, leg, height } = poses[f];
      const { roll, turn, newChest, newPelvis } = support[f];
      if (f > entry - 2 && f < release + 10) {
        const offset = entryOffset.clone().slerp(square, smoothstep(f, entry, crossing));
        offset.slerp(new Q4(), smoothstep(f, crossing, release + 10));
        newPelvis.slerp(offset.multiply(pelvis), smoothstep(f, entry - 2, entry + 2));
      }
      const rearPhase = f > N / 2 ? f - N : f;
      const rearMix = smoothstep(rearPhase, -45, -24) * (1 - smoothstep(rearPhase, 6, 24));
      if (rearMix > 0) newPelvis.slerp(rearOffset.clone().multiply(pelvis), rearMix);
      const openWeight = smoothstep(f, crossing - 13, crossing) * (1 - smoothstep(f, crossing, crossing + 10));
      const delta = out[f].qDelta;
      const set = (id, q) => { delta[id] = rot(f, id).invert().multiply(q).normalize(); };
      set('pelvis', newPelvis);
      // Turning the pelvis also moves the waist pivot. Aim the fixed-length
      // lumbar segment back towards the authored chest position, then undo
      // that rotation above it so the locked shoulders retain their pose.
      const waistQ = turn.clone().multiply(waist);
      const link = upper.clone().applyQuaternion(waistQ);
      const target = upper.clone().applyQuaternion(waist)
        .add(hipToWaist.clone().applyQuaternion(pelvis))
        .sub(hipToWaist.clone().applyQuaternion(newPelvis));
      const swing = new Q4().setFromUnitVectors(link.clone().normalize(), target.normalize());
      const correction = new Q4().slerp(swing, front[f]);
      const newWaist = correction.clone().multiply(waistQ);
      set('spineLower', newPelvis.clone().invert().multiply(newWaist));
      set('spineUpper', newWaist.clone().invert().multiply(waistQ).multiply(rot(f, 'spineUpper')));
      for (const [i, side] of ['left', 'right'].entries()) {
        const thigh = side + 'Thigh', foot = side + 'Foot';
        const worldThigh = leg(i, 'thigh');
        const localFoot = leg(i, 'foot');
        if (openWeight > 0) {
          worldThigh.premultiply(new Q4().slerp(thighBias[i], openWeight));
          localFoot.premultiply(new Q4().slerp(footBias[i], openWeight));
        }
        // Reach outward just before the low right leg rounds the corner.
        // Rotate in the frontal plane so the original depth timing survives.
        // The pulse and its slope vanish at 27 and 39, before the acceleration.
        if (side === 'right' && f > 27 && f < 39) {
          const t = Math.PI * (f - 27) / 12;
          const reachWeight = Math.sin(t) ** 2 * (1 + 0.25 * Math.sin(2 * t));
          worldThigh.premultiply(new Q4().setFromAxisAngle(zAxis, THREE.MathUtils.degToRad(3) * reachWeight));
        }
        // The tall shell-toe outsole grazes the floor near the low sweep.
        // Keep a smooth clearance envelope without moving the support arm.
        if (side === 'right' && f > 17 && f < 31) {
          const lift = Math.sin(Math.PI * (f - 17) / 14) ** 2;
          const axis = proxyBones.rightShin.position.clone().applyQuaternion(worldThigh)
            .cross(new V3(0, 1, 0)).normalize();
          worldThigh.premultiply(new Q4().setFromAxisAngle(axis, .005 * lift));
        }
        if (side === 'left') leadReturnSweep(f, worldThigh);
        set(thigh, newPelvis.clone().invert().multiply(worldThigh));
        set(foot, localFoot);
        // Counter-rotate the shoulder to retain palm orientation in world space.
        const upper = side + 'UpperArm';
        set(upper, newChest.clone().invert().multiply(chest).multiply(rot(f, upper)));
      }
      const c = centres[f];
      c.y = raw[f].lock[0] ? height(left, 1, roll) : height(right, -1, roll);
      // Reconstruct the root from the shoulders using both corrected links.
      const offset = raw[f].shoulder.clone().sub(lower.clone().applyQuaternion(pelvis))
        .applyQuaternion(turn).add(lower.clone().applyQuaternion(newPelvis))
        .sub(link).add(link.clone().applyQuaternion(correction));
      out[f].p.copy(c).sub(offset);
    }
  }

  function lowerForReach(frames, pelPos, armLen, anchorL, anchorR) {
    const N = frames.length;
    const stretch = new Float64Array(N);
    for (let f = 0; f < N; f++) {
      const fr = frames[f];
      for (const id of STUDIO_ORDERED) {
        const q = fr.q?.[id];
        if (q) proxyBones[id].quaternion.fromArray(q).normalize();
        else proxyBones[id].quaternion.identity();
      }
      proxyBones.pelvis.position.copy(pelPos[f]);
      proxyBones.pelvis.updateMatrixWorld(true);
      let over = 0;
      if (fr.lock?.[0]) over = Math.max(over, proxyBones.leftUpperArm.getWorldPosition(_pv).distanceTo(anchorL) - (armLen - 0.004));
      if (fr.lock?.[1]) over = Math.max(over, proxyBones.rightUpperArm.getWorldPosition(_pv).distanceTo(anchorR) - (armLen - 0.004));
      stretch[f] = over;
    }
    for (let f = 0; f < N; f++) {
      let s = 0, w = 0;
      for (let k = -6; k <= 6; k++) { const g = Math.exp(-(k * k) / 8); s += stretch[(f + k + N) % N] * g; w += g; }
      pelPos[f].y -= Math.max(stretch[f], s / w);
    }
  }

  function adaptSupportAnimClip(frames, studioAbsToChar, clipId) {
    if (!Array.isArray(frames) || frames.length < 2) return null;
    const flare = clipId === 'flare-arm8legs-front-r2' && frames.length === 162;
    const cached = _supportAnimCache.get(frames);
    if (cached?.flare === flare) return cached.clip;
    let hasL = false, hasR = false;
    for (let i = 0; i < frames.length; i++) {
      const lk = frames[i]?.lock;
      if (!lk) continue;
      if (lk[0]) hasL = true;
      if (lk[1]) hasR = true;
    }
    if (!hasL && !hasR) { _supportAnimCache.set(frames, { flare, clip: null }); return null; }

    const savedP = proxyBones.pelvis.position.clone();
    const savedQ = {};
    for (const id of STUDIO_ORDERED) savedQ[id] = proxyBones[id].quaternion.clone();

    const N = frames.length;
    const raw = new Array(N);
    const spanSum = new V3();
    let spanCount = 0, dropL = 0, nL = 0, dropR = 0, nR = 0;
    const tmpAbs = new V3();
    for (let f = 0; f < N; f++) {
      const fr = frames[f];
      for (const id of STUDIO_ORDERED) {
        const q = fr.q?.[id];
        if (q) proxyBones[id].quaternion.fromArray(q).normalize();
        else proxyBones[id].quaternion.identity();
      }
      const p0 = studioAbsToChar(tmpAbs.fromArray(fr.p), new V3());
      proxyBones.pelvis.position.copy(p0);
      sync();
      const lh = rig.byName.leftHand.world.clone();
      const rh = rig.byName.rightHand.world.clone();
      const lhMin = _minPalmY(_palmSamples[0]);
      const rhMin = _minPalmY(_palmSamples[1]);
      const lk = fr.lock || [0, 0];
      if (lk[0] && lk[1]) { spanSum.add(lh).sub(rh); spanCount++; }
      if (lk[0]) { dropL += lh.y - lhMin; nL++; }
      if (lk[1]) { dropR += rh.y - rhMin; nR++; }
      raw[f] = { lock: lk, p0, lh, rh, lhMin, rhMin };
      if (flare) raw[f].shoulder = rig.byName.leftUpperArm.world.clone().lerp(rig.byName.rightUpperArm.world, 0.5).sub(p0);
    }

    // +0.010 m accounts for Next 04's fleshy palm-pad & phalanx thickness below bone sample points.
    const PALM_PAD_Y = 0.010;
    const avgSpan = spanCount > 0 ? spanSum.divideScalar(spanCount) : new V3(0.46, 0, 0);
    const anchorL = new V3(avgSpan.x * 0.5, (nL ? dropL / nL : 0.035) + PALM_PAD_Y, avgSpan.z * 0.5);
    const anchorR = new V3(-avgSpan.x * 0.5, (nR ? dropR / nR : 0.035) + PALM_PAD_Y, -avgSpan.z * 0.5);

    // Broad periodic XZ smoothing (sigma=12) keeps pelvis glide completely free of sideways
    // double-support yanks, while Y smoothing (sigma=3) tracks natural torso elevation.
    const rawDelta = raw.map(r => {
      const [l, ri] = r.lock;
      const wl = (l && !ri) ? 1 : (!l && ri) ? 0 : 0.5, wr = 1 - wl;
      return new V3(
        wl * (anchorL.x - r.lh.x) + wr * (anchorR.x - r.rh.x),
        -(wl * r.lhMin + wr * r.rhMin) + PALM_PAD_Y,
        wl * (anchorL.z - r.lh.z) + wr * (anchorR.z - r.rh.z),
      );
    });
    const pelPos = raw.map((r, f) => {
      let sx = 0, sz = 0, wx = 0, sy = 0, wy = 0;
      for (let k = -30; k <= 30; k++) {
        const d = rawDelta[(f + k + N) % N];
        const gxz = Math.exp(-(k * k) / 288);
        sx += d.x * gxz; sz += d.z * gxz; wx += gxz;
        if (Math.abs(k) <= 9) {
          const gy = Math.exp(-(k * k) / 18);
          sy += d.y * gy; wy += gy;
        }
      }
      return r.p0.clone().add(new V3(sx / wx, sy / wy, sz / wx));
    });

    const armLen = proxyBones.leftForearm.position.length() + proxyBones.leftHand.position.length();
    const out = pelPos.map(p => ({ p, qDelta: {} }));
    if (flare) {
      fitFlareSupport(frames, raw, out, armLen, anchorL, anchorR);
    } else {
      lowerForReach(frames, pelPos, armLen, anchorL, anchorR);
    }
    for (let f = 0; f < N; f++) out[f].pShift = pelPos[f].clone().sub(raw[f].p0);

    // Solve exact 2-bone arm IK deltas on locked frames so planted hands have 0.00 mm slide.
    const armKeys = ['leftUpperArm', 'leftForearm', 'leftHand', 'rightUpperArm', 'rightForearm', 'rightHand'];
    const lockDeltas = Array.from({ length: N }, () => ({}));
    for (let f = 0; f < N; f++) {
      const fr = frames[f];
      for (const id of STUDIO_ORDERED) {
        const q = fr.q?.[id];
        if (q) proxyBones[id].quaternion.fromArray(q).normalize();
        else proxyBones[id].quaternion.identity();
      }
      const q0 = {};
      for (const [id, dq] of Object.entries(out[f].qDelta)) proxyBones[id].quaternion.multiply(dq);
      for (const k of armKeys) q0[k] = proxyBones[k].quaternion.clone();
      proxyBones.pelvis.position.copy(pelPos[f]);
      if (fr.lock?.[0]) _solveArmIK2('left', anchorL, flare);
      if (fr.lock?.[1]) _solveArmIK2('right', anchorR, flare);
      for (const [si, side] of [[0, 'left'], [1, 'right']]) {
        if (!fr.lock?.[si]) continue;
        for (const part of ['UpperArm', 'Forearm', 'Hand']) {
          const k = side + part;
          lockDeltas[f][k] = q0[k].clone().invert().multiply(proxyBones[k].quaternion).normalize();
        }
      }
    }

    // Smoothly fade quaternion deltas back to Identity across 12 unlocked frames at takeoff & landing.
    const I = new Q4();
    const FADE = 12;
    for (const [si, side] of [[0, 'left'], [1, 'right']]) {
      const keys = [side + 'UpperArm', side + 'Forearm', side + 'Hand'];
      for (let f = 0; f < N; f++) {
        if (frames[f].lock?.[si]) {
          for (const k of keys) (out[f].qDelta[k] ??= new Q4()).multiply(lockDeltas[f][k]);
          continue;
        }
        let backK = 0, fwdK = 0;
        for (let k = 1; k <= FADE; k++) { if (frames[(f - k + N) % N].lock?.[si]) { backK = k; break; } }
        for (let k = 1; k <= FADE; k++) { if (frames[(f + k) % N].lock?.[si]) { fwdK = k; break; } }
        if (!backK && !fwdK) continue;
        for (const k of keys) {
          const dq = I.clone();
          if (backK && (!fwdK || backK <= fwdK)) {
            const t = 1 - backK / (FADE + 1);
            dq.slerp(lockDeltas[(f - backK + N) % N][k], t * t * (3 - 2 * t));
          } else {
            const t = 1 - fwdK / (FADE + 1);
            dq.slerp(lockDeltas[(f + fwdK) % N][k], t * t * (3 - 2 * t));
          }
          (out[f].qDelta[k] ??= new Q4()).multiply(dq);
        }
      }
    }

    // Restore live proxy pose cleanly.
    proxyBones.pelvis.position.copy(savedP);
    for (const id of STUDIO_ORDERED) proxyBones[id].quaternion.copy(savedQ[id]);
    sync();

    _supportAnimCache.set(frames, { flare, clip: out });
    return out;
  }

  // Surface landmarks (metres, in T-pose proxy local coordinates).
  const tip = {
    head: [0, 0.231, -0.015],
    leftHand: [0.188, 0, 0],
    rightHand: [-0.188, 0, 0],
    leftFoot: [0, -0.076, 0.131],
    rightFoot: [0, -0.076, 0.131],
  };
  const pinOff = {
    head: [0, 0.231, -0.015],
    leftHand: [0.088, -0.018, 0],
    rightHand: [-0.088, -0.018, 0],
    leftFoot: [0, -0.076, 0.055],
    rightFoot: [0, -0.076, 0.055],
  };
  const palmOffsets = {
    left: [0.088, -0.018, 0],
    right: [-0.088, -0.018, 0],
  };
  const forefootMeta = {
    leftToe: { pin: [0, -0.019, 0.032], tip: [0, -0.019, 0.068] },
    rightToe: { pin: [0, -0.019, 0.032], tip: [0, -0.019, 0.068] },
  };

  const mergedInto = { spineUpper: 'torso' };
  const disabledJoints = new Set(['spineUpper']);

  return {
    rig,
    R0,
    R0Inv,
    proxyRoot,
    proxyBones,
    pelvisRest,
    restWorld,
    rootScale,
    boneAxes,
    tip,
    pinOff,
    palmOffsets,
    forefootMeta,
    forefootPresent: ['leftToe', 'rightToe'],
    mergedInto,
    disabledJoints,
    sync,
    applyFingers,
    applyHands,
    adaptSupportAnimClip,
  };
}

// Deterministic Fisher-Yates shuffle of all instanced attributes on a pile geometry
// so shrinking geometry.instanceCount for interactive/playback LOD stays 100% uniform
// across the entire body with zero bald patches and zero shader recompilation.
function shufflePileInstances(pileGeo, seedInit = 4049) {
  const n = pileGeo.instanceCount;
  if (!n || n <= 1) return;
  const perm = new Uint32Array(n);
  for (let i = 0; i < n; i++) perm[i] = i;
  let seed = seedInit >>> 0;
  for (let i = n - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = seed % (i + 1);
    const tmp = perm[i]; perm[i] = perm[j]; perm[j] = tmp;
  }
  for (const [key, attr] of Object.entries(pileGeo.attributes)) {
    if (!attr.isInstancedBufferAttribute) continue;
    const itemSize = attr.itemSize;
    const src = attr.array;
    const dst = new src.constructor(src.length);
    for (let i = 0; i < n; i++) {
      const s = perm[i] * itemSize;
      const d = i * itemSize;
      for (let k = 0; k < itemSize; k++) dst[d + k] = src[s + k];
    }
    attr.array.set(dst);
    attr.needsUpdate = true;
  }
}

// Reuse the bound scalp fibres on non-wool bodies without submitting the
// whole torso. Keep the shuffled order and all joint weights for LOD/poses.
function scalpPile04(corePile) {
  const src = corePile.geometry;
  const g = new THREE.InstancedBufferGeometry();
  const ids = [];
  for (let i=0; i<src.instanceCount; i++) {
    if (src.attributes.anchor.getY(i)>1600) ids.push(i);
  }
  g.setIndex(src.index);
  for (const [name, attr] of Object.entries(src.attributes)) {
    if (!attr.isInstancedBufferAttribute) {
      g.setAttribute(name,attr);
      continue;
    }
    const size = attr.itemSize;
    const data = new attr.array.constructor(size*ids.length);
    for (let i=0; i<ids.length; i++) {
      for (let k=0; k<size; k++) data[i*size+k]=attr.array[ids[i]*size+k];
    }
    g.setAttribute(name,new THREE.InstancedBufferAttribute(data,size,attr.normalized));
  }
  g.instanceCount = ids.length;
  const pile = new THREE.Mesh(g,corePile.material);
  pile.name = 'Felt04.ScalpPile';
  pile.frustumCulled = false;
  pile.visible = false;
  pile.userData.maxInstances = ids.length;
  corePile.parent.add(pile);
  return pile;
}

// Map any Next 04 joint index (including 30 digits) to its active Studio joint id.
function feltJointToStudioId(feltJoint) {
  if (FELT_TO_STUDIO[feltJoint.id]) return FELT_TO_STUDIO[feltJoint.id];
  if (feltJoint.id.startsWith('leftDigit')) return 'leftHand';
  if (feltJoint.id.startsWith('rightDigit')) return 'rightHand';
  return 'pelvis';
}

// Picking volumes are only used by gpuPick. Contact and framing follow the
// deformed vertices, including the selected footwear, via surfaceSampler04.
function buildFelt04Picking(rig, JIDX) {
  const pickMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  const pickSet = new Set();
  const rigidPick = [];
  const attachedNodes = [];

  function addPickCapsule(feltId, studioId, p0Mm, p1Mm, rX, rZ = rX) {
    const joint = rig.byName[feltId];
    if (!joint) return;
    const ji = JIDX[studioId] ?? 0;
    const a = new V3(...p0Mm).sub(joint.rest).multiplyScalar(0.001);
    const b = new V3(...p1Mm).sub(joint.rest).multiplyScalar(0.001);
    const seg = b.clone().sub(a);
    const len = Math.max(0.01, seg.length());
    const rad = Math.max(0.015, Math.min(rX, rZ) * 0.001);
    const g = new THREE.CapsuleGeometry(rad, len, 4, 10);
    // Scale cross section if elliptical
    const sx = (rX * 0.001) / rad;
    const sz = (rZ * 0.001) / rad;
    g.scale(sx, 1, sz);
    const q = new Q4().setFromUnitVectors(new V3(0, 1, 0), seg.clone().normalize());
    g.applyQuaternion(q);
    const mid = a.clone().add(b).multiplyScalar(0.5);
    g.translate(mid.x, mid.y, mid.z);
    const count = g.attributes.position.count;
    g.setAttribute('pickJ', new THREE.Float32BufferAttribute(new Float32Array(count).fill(ji), 1));
    const m = new THREE.Mesh(g, pickMat);
    m.name = 'Felt04.Pick.' + feltId;
    m.castShadow = false;
    m.receiveShadow = false;
    m.frustumCulled = false;
    m.userData.feltProxy = true;
    joint.bone.add(m);
    attachedNodes.push(m);
    pickSet.add(m);
    rigidPick.push(m);
  }

  addPickCapsule('pelvis', 'pelvis', [0, 845, -8], [0, 1030, 0], 148, 98);
  addPickCapsule('waist', 'spineLower', [0, 1040, 4], [0, 1215, 0], 138, 92);
  addPickCapsule('chest', 'torso', [0, 1225, -4], [0, 1455, -8], 168, 108);
  addPickCapsule('neck', 'neck', [0, 1470, -8], [0, 1568, 2], 56, 54);
  addPickCapsule('head', 'head', [0, 1605, 8], [0, 1745, -8], 78, 96);

  for (const s of [1, -1]) {
    const side = s === 1 ? 'left' : 'right';
    addPickCapsule(side + 'Collar', side + 'Scapula', [s * 65, 1420, -4], [s * 172, 1396, -8], 56, 62);
    addPickCapsule(side + 'UpperArm', side + 'UpperArm', [s * 180, 1396, -8], [s * 220, 1134, -19], 54, 58);
    addPickCapsule(side + 'Forearm', side + 'Forearm', [s * 220, 1134, -19], [s * 247, 880, 19], 40, 40);
    addPickCapsule(side + 'Hand', side + 'Hand', [s * 247, 880, 19], [s * 265, 700, 48], 42, 46);
    addPickCapsule(side + 'Thigh', side + 'Thigh', [s * 85, FELT04_STUDIO_HIP_Y, -8], [s * 104, 494, 10], 82, 92);
    addPickCapsule(side + 'Shin', side + 'Shin', [s * 104, 494, 10], [s * 131, 76, 0], 56, 62);
    addPickCapsule(side + 'Foot', side + 'Foot', [s * 131, 45, -18], [s * 148, 36, 125], 45, 42);
    addPickCapsule(side + 'Toe', side + 'Toe', [s * 151, 22, 125], [s * 158, 18, 196], 48, 24);
  }

  return {
    skinned: [],
    rigidPick,
    pickSet,
    samples: [],
    cleanup() {
      for (const n of attachedNodes) {
        n.removeFromParent();
        n.geometry?.dispose?.();
      }
      pickMat.dispose();
    },
  };
}

function captureFelt04Thumbnail(root, rig, renderer, rawRender) {
  if (!renderer || !rawRender) return null;
  const size = 160;
  const rt = new THREE.WebGLRenderTarget(size, size, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
  });
  const tmpScene = new THREE.Scene();
  tmpScene.background = new THREE.Color(0x282522);
  const sky = new THREE.HemisphereLight(0xeaf1ff, 0xf9dfca, 1.08);
  const key = new THREE.DirectionalLight(0xfff7ef, 2.12);
  key.position.set(-3.7, 4.25, 3.6);
  const rim = new THREE.DirectionalLight(0xffedd3, 2.12);
  rim.position.set(2.6, 2.3, -3.2);
  tmpScene.add(sky, key, rim);

  const prevParent = root.parent;
  const prevVis = root.visible;
  const prevTgt = renderer.getRenderTarget();
  const prevCC = renderer.getClearColor(new THREE.Color());
  const prevCA = renderer.getClearAlpha();
  const prevAC = renderer.autoClear;
  const prevViewport = new THREE.Vector4();
  const prevScissor = new THREE.Vector4();
  const prevScissorTest = renderer.getScissorTest();
  renderer.getViewport(prevViewport);
  renderer.getScissor(prevScissor);

  try {
    root.visible = true;
    tmpScene.add(root);
    root.updateMatrixWorld(true);
    const head = rig.byName.head.world.clone();
    const cam = new THREE.PerspectiveCamera(26, 1, 0.02, 20);
    const target = head.clone().add(new V3(0, -0.02, 0));
    cam.position.copy(target).add(new V3(0.16, 0.03, 0.96));
    cam.lookAt(target);
    cam.updateMatrixWorld(true);

    renderer.setRenderTarget(rt);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, size, size);
    renderer.autoClear = true;
    renderer.setClearColor(0x282522, 1);
    renderer.clear();
    rawRender(tmpScene, cam);

    const pixels = new Uint8Array(size * size * 4);
    renderer.readRenderTargetPixels(rt, 0, 0, size, size, pixels);
    const c = document.createElement('canvas');
    c.width = size; c.height = size;
    const g = c.getContext('2d');
    const idata = g.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      const srcRow = (size - 1 - y) * size * 4;
      const dstRow = y * size * 4;
      idata.data.set(pixels.subarray(srcRow, srcRow + size * 4), dstRow);
    }
    g.putImageData(idata, 0, 0);
    return c.toDataURL('image/webp', 0.86);
  } catch (err) {
    console.warn('Next 04 thumbnail capture skipped:', err);
    return null;
  } finally {
    tmpScene.remove(root);
    if (prevParent) prevParent.add(root);
    root.visible = prevVis;
    renderer.setRenderTarget(prevTgt);
    renderer.setViewport(prevViewport);
    renderer.setScissor(prevScissor);
    renderer.setScissorTest(prevScissorTest);
    renderer.autoClear = prevAC;
    renderer.setClearColor(prevCC, prevCA);
    rt.dispose();
  }
}

let cachedChar = null;
let cachedPromise = null;

/**
 * Load (or return cached) Next 04 R89 wool-felt character wired to Pose Studio's
 * activeChar contract. Lazy-imports felt04 SDF/shader modules so Next 03 boot has
 * zero extra cost until Next 04 is selected.
 */
export async function loadFelt04Character({ renderer, rawRender, nativePelvisRest, spikes03, dreads03, fresh = false } = {}) {
  if (!fresh && cachedChar && !cachedChar.disposed) return cachedChar;
  if (!fresh && cachedPromise) return cachedPromise;

  const task = (async () => {
    const [
      { sampleSurface, oppositeGeometry },
      { segmentSlices },
      { surfacePile },
      { bindStudy },
      { palmOnlyForearmSlices, studioTrunkSlices, smoothKneeThighSlices, smoothKneeShinSlices, buildOverlappingPhalanges, lockPalmWeightsToWrist, createExtendedJointLight },
      { createSeamFusingMaterial },
      { buildFelt04Sneakers, buildFelt04ComicFace },
      { createHair04 },
    ] = await Promise.all([
      import('./felt04/mannequin.js'),
      import('./felt04/mannequin-field.js'),
      import('./felt04/plush.js'),
      import('./felt04/binding.js'),
      import('./felt04-hands.js'),
      import('./felt04-materials.js'),
      import('./felt04-accessories.js'),
      import('./felt04-hair.js'),
    ]);

    const forms = [];
    for (const s of STUDIO_SEGMENT_SPECS) {
      const slices = s.palmOnly
        ? palmOnlyForearmSlices()
        : (s.field === 'trunk' ? studioTrunkSlices()
          : (s.field === 'thigh' ? smoothKneeThighSlices()
            : (s.field === 'knee' ? smoothKneeShinSlices() : segmentSlices(s.field))));
      const g = sampleSurface(slices, s.part, s.bounds, s.step, s.mirror);
      // Soften excessive baked foot-sole AO slightly so both body surface & 3.5 mm wool strands
      // stay clean without dark smudges when grounded on light mats.
      const colAttr = g.attributes.color;
      const posAttr = g.attributes.position;
      if (colAttr && posAttr) {
        const cArr = colAttr.array;
        for (let vi = 0; vi < posAttr.count; vi++) {
          const k = posAttr.getY(vi) < 95 ? 0.62 : 0.82;
          const o = vi * 3;
          cArr[o] = (1 - k) + k * cArr[o];
          cArr[o + 1] = (1 - k) + k * cArr[o + 1];
          cArr[o + 2] = (1 - k) + k * cArr[o + 2];
        }
        colAttr.needsUpdate = true;
      }
      if (s.mirror) {
        g.userData = { segmented: true, part: s.part, bone: null, tone: s.tone };
        forms.push(g);
      } else {
        g.userData = { segmented: true, part: s.part, bone: 'left' + s.id, tone: s.tone, palmOnly: !!s.palmOnly };
        forms.push(g);
        const r = oppositeGeometry(g);
        r.userData = { segmented: true, part: s.part, bone: 'right' + s.id, tone: s.tone, palmOnly: !!s.palmOnly };
        forms.push(r);
      }
    }
    // Append all 30 sleek analytical overlapping phalanges (15 left + 15 right).
    const phalanges = buildOverlappingPhalanges();
    for (const pg of phalanges) forms.push(pg);

    const model = new THREE.Group();
    model.name = 'Next04.Mannequin';
    model.userData.split = true;
    model.userData.hips = true;
    model.userData.segmented = true;

    // Shared live uniforms for switching across all 4 seam-fusing materials & surface apparel.
    let activeMatId = 'wool-felt';
    let activeSuitId = 'bare';
    let activeTopId = 'none';
    let activeBottomId = 'none';
    let activeTopColor = FELT04_DEFAULT_TOP_COLOR;
    let activeBottomColor = FELT04_DEFAULT_BOTTOM_COLOR;
    let activeShoes = false;
    let activeShoeStyle = FELT04_DEFAULT_SHOE_STYLE;
    let activeShoeColor = FELT04_SHOE_STYLE_MAP[FELT04_DEFAULT_SHOE_STYLE].defaultColor;
    let activeFaceId = 'none';
    let activeHairId = 'none';
    let activeHairColor = FELT04_DEFAULT_HAIR_COLOR;
    const defaultMatDef = FELT04_MAT_MAP[activeMatId];
    const matUniforms = {
      uFeltMode: { value: defaultMatDef.mode },
      uFeltBaseCol: { value: new THREE.Color(defaultMatDef.color) },
      uFeltSuit: { value: 0 },
      uFeltTop: { value: 0 },
      uFeltBottom: { value: 0 },
      uFeltTopCol: { value: new THREE.Color(activeTopColor) },
      uFeltBottomCol: { value: new THREE.Color(activeBottomColor) },
      uFeltShoes: { value: 0 },
      uFeltFace: { value: 0 },
      uFeltHasMouth: { value: 0 },
      uFeltCry: { value: 0 },
      uFeltHair: { value: 0 },
      uFeltHairCol: { value: new THREE.Color(activeHairColor) },
    };

    const partCodeOf = ud => {
      if (ud.part === 'core') return 0;
      if (ud.part === 'arm') return 1;
      if (ud.part === 'leg') return /Shin/.test(ud.bone || '') ? 3 : 2;
      return 4; // finger
    };

    const pileMeshes = [];
    let totalTriangles = 0;
    for (const [i, g] of forms.entries()) {
      totalTriangles += (g.index ? g.index.count : g.attributes.position.count) / 3;
      const partId = partCodeOf(g.userData);
      const mat = createSeamFusingMaterial(matUniforms, 0.8, partId);
      const body = new THREE.Mesh(g, mat);
      body.name = g.userData.bone || ['Felt04.Form', 'Felt04.LeftArm', 'Felt04.RightArm', 'Felt04.LeftLeg', 'Felt04.RightLeg'][i] || ('Felt04.Part' + i);
      body.castShadow = true;
      body.receiveShadow = true;
      body.frustumCulled = false;

      // Temporarily tint material.color to wool-felt base so surfacePile bakes warm wool dye
      // into strand vertex tints, then restore white so uFeltBaseCol drives live material color.
      mat.color.setHex(defaultMatDef.color);
      const isFinger = g.userData.part === 'finger';
      // Crisp airy hand-carded wool density (0.60 body, 0.36 fingers) so irregular wisps have
      // genuine airy background gaps between hairs instead of fusing into a solid rim fog wall!
      const pile = surfacePile(body, isFinger ? 2.65 : 4.55, isFinger ? 0.36 : 0.60, !isFinger);
      mat.color.setHex(0xffffff);

      pile.geometry.userData = { ...g.userData };
      pile.castShadow = false;
      pile.receiveShadow = false;
      pile.userData.feltPile = true;
      pile.userData.partId = partId;
      pile.userData.maxInstances = pile.geometry.instanceCount;
      body.add(pile);
      pileMeshes.push(pile);
      model.add(body);
    }
    model.scale.setScalar(0.001);

    const rig = bindStudy(model, createExtendedJointLight, shoulderShader04);
    lowerStudioHipPivots(rig);
    // 1) Extend hinge normal-fusion plateau across the full knee/elbow/knuckle cap overlap zone
    //    so smooth non-strand materials (flocked-suede / sculpt-clay / soft-wax) have zero
    //    normal-cliff crease line across the lower patella / cap intersection.
    // 2) Align `hipNap04` SDF centers & anterior apron with the lowered 883 mm Studio hip pivot
    //    so surface normals fuse seamlessly across the flush thigh-pelvis bottom contour.
    const patchStudioDeform = src => src
      .replace(
        'float nearRing=1.-smoothstep(.08,.94,abs(w-u)/pivot.w);\n    float nearPivot=1.-smoothstep(1.1,1.85,length(v)/pivot.w);\n    float facing=smoothstep(-.38,.34,dot(n,target));\n    return normalize(mix(n,target,.96*nearRing*nearPivot*facing));',
        `float nearRing=1.-smoothstep(.60,1.22,abs(w-u)/pivot.w);
    float nearPivot=1.-smoothstep(1.25,1.98,length(v)/pivot.w);
    float facing=smoothstep(-.48,.20,dot(n,target));
    return normalize(mix(n,target,.995*nearRing*nearPivot*facing));`
      )
      .replace(
        'vec3 v=local04(p,q,dual04[id])-vec3(side*85.,909.,-8.);',
        'vec3 v=local04(p,q,dual04[id])-vec3(side*85.,883.,-8.);'
      )
      .replace(
        'return lobe04(v,vec3(78.,83.,92.),q);',
        'return lobe04(v,vec3(80.,82.,92.),q);'
      )
      .replace(
        'float apron=(1.-smoothstep(865.,994.,v.y))*smoothstep(-9.,63.,v.z);',
        'float apron=(1.-smoothstep(838.,962.,v.y))*smoothstep(-9.,63.,v.z);'
      );
    for (const body of model.children) {
      const prevCompile = body.material.onBeforeCompile;
      body.material.onBeforeCompile = shader => {
        prevCompile(shader);
        shader.vertexShader = patchStudioDeform(shader.vertexShader);
      };
      const prevKey = body.material.customProgramCacheKey;
      body.material.customProgramCacheKey = () => prevKey() + '-knee2-hip3';
      body.material.needsUpdate = true;
      if (body.customDepthMaterial) {
        const prevDepth = body.customDepthMaterial.onBeforeCompile;
        body.customDepthMaterial.onBeforeCompile = shader => {
          prevDepth(shader);
          shader.vertexShader = patchStudioDeform(shader.vertexShader);
        };
        const prevDKey = body.customDepthMaterial.customProgramCacheKey;
        body.customDepthMaterial.customProgramCacheKey = () => prevDKey() + '-hip3';
        body.customDepthMaterial.needsUpdate = true;
      }
      if (body.children[0]?.material?.vertexShader) {
        body.children[0].material.vertexShader = patchStudioDeform(body.children[0].material.vertexShader);
      }
    }
    // With the hip pivot lowered to y=883 mm, the thigh's own lower edge (883 - 80 = 803 mm)
    // naturally aligns flush with the trunk bottom (803 mm) at 90°+ lifts without needing the
    // +27 mm artificial thighFill balloon. Keep only subtle buttock follow & flexion tuck.
    if (rig.updateSeat && pileMeshes[0]?.material?.uniforms?.fillLeft04) {
      const baseUpdateSeat = rig.updateSeat;
      const hipU = pileMeshes[0].material.uniforms;
      const seatScale = new V3(0.30, 0.45, 0.55);
      rig.updateSeat = () => {
        baseUpdateSeat();
        hipU.fillLeft04.value.setScalar(0);
        hipU.fillRight04.value.setScalar(0);
        hipU.seatLeft04.value.multiply(seatScale);
        hipU.seatRight04.value.multiply(seatScale);
        hipU.flex04.value.multiplyScalar(0.55);
      };
    }
    // Lock palm vertices (y <= 840) on palmOnly forearm meshes purely to wrist so moving
    // the 30 overlapping phalanges never stretches or pulls palm skin.
    for (const body of model.children) {
      if (body.geometry.userData.palmOnly) {
        lockPalmWeightsToWrist(rig, body.geometry, false);
        lockPalmWeightsToWrist(rig, body.children[0].geometry, true);
      }
    }
    // Use the same fibre length distribution, shading and screen coverage
    // for the dyed hair and body. Hair follows a rigid bone and needs no skinning.
    function finishPile(pMesh, seed) {
      shufflePileInstances(pMesh.geometry, seed);
      pMesh.material.uniforms.uFeltMode = matUniforms.uFeltMode;
      pMesh.material.uniforms.uFeltSuit = matUniforms.uFeltSuit;
      pMesh.material.uniforms.uFeltTop = matUniforms.uFeltTop;
      pMesh.material.uniforms.uFeltBottom = matUniforms.uFeltBottom;
      pMesh.material.uniforms.uFeltTopCol = matUniforms.uFeltTopCol;
      pMesh.material.uniforms.uFeltBottomCol = matUniforms.uFeltBottomCol;
      pMesh.material.uniforms.uFeltPart = { value: pMesh.userData.partId ?? 0 };
      pMesh.material.uniforms.uFeltShoes = matUniforms.uFeltShoes;
      pMesh.material.uniforms.uFeltFace = pMesh.userData.partId === 5 ? {value:0} : matUniforms.uFeltFace;
      pMesh.material.uniforms.uFeltHasMouth = matUniforms.uFeltHasMouth;
      pMesh.material.uniforms.uFeltCry = matUniforms.uFeltCry;
      pMesh.material.uniforms.uFeltHair = matUniforms.uFeltHair;
      pMesh.material.uniforms.uFeltHairCol = matUniforms.uFeltHairCol;
      pMesh.material.depthWrite = false;
      pMesh.material.vertexShader = 'uniform float uFeltMode;\n' + FELT04_SUIT_GLSL + pMesh.material.vertexShader
        .replace(
          'float fly=pow(seed.z,12.);\n  float len=mix(1.38+1.98*thick,1.62,cuff)*(.64+.64*seed.y+.82*fly);\n  if(section>2.5)len*=fibreLength;\n  vec3 tip=(.8*along+comb)*len;\n  vec3 curl=across*len*(.2+.32*seed.w);',
          `// Three-population hand-carded needle-felt wool (NO glowing Fresnel fog wall, NO bald CAD edge!):
  // 1) 77% short close-hugging matted nap (0.2-0.5 mm): tactile surface wool weave
  // 2) 18% clumped mid-length fuzzy loft (0.8-2.8 mm): uneven organic woolen contour
  // 3) 5% sparse wild curly flyaway whiskers (3.1-6.6 mm): distinct curling fibers w/ airy dark gaps!
  float fly = pow(seed.z, 12.0);
  float clumpField = feltNoise3(anchor * 0.085);
  float isMid = smoothstep(0.75, 0.80, seed.z);
  float isWild = smoothstep(0.945, 0.962, seed.z);
  float wildPow = pow(clamp((seed.z - 0.945) / 0.055, 0.0, 1.0), 1.15);
  float clumpGain = 0.62 + 0.78 * smoothstep(0.24, 0.80, clumpField);
  float len = mix(1.38+1.98*thick, 1.62, cuff) * mix(
    0.36 + 0.34 * seed.y,
    mix((0.68 + 0.56 * seed.y) * clumpGain, 0.96 + 1.05 * wildPow, isWild),
    isMid
  );
  if(section>2.5) len *= fibreLength;
  // Clip the buzz close to the skin, including long flyaways.
  if(uFeltPart < .5 && uFeltHair == 1. && anchor.y > 1600.) len = min(len,2.1);
  float hairCoverage = 1.;
  // Trim the dyed undercut and the front locks together. Limit length
  // by distance to the hairline, leaving the crown and back untouched.
  if ((uFeltHair == 1. || uFeltHair > 5.5) && anchor.y > 1600. && anchor.z > 0.) {
    float a = degrees(atan(max(abs(anchor.x), .001), anchor.z));
    float d = anchor.y - croppedEdge04(a);
    float trim = 1. - smoothstep(60., 84., a);
    // Keep the skin's own nap below the brow. At the far temple only
    // stubble should project against the silhouette, even in profile.
    if (uFeltPart < .5) {
      trim *= smoothstep(-6.,-2.,d);
      len = mix(len, min(len,1.7), trim*(1.-smoothstep(1716.,1732.,anchor.y)));
    }
    // Let short fibres cross the hairline, but keep long wisps off the forehead.
    bool spikeRoot = uFeltHair == 6. && uFeltPart > 4.5;
    float fringe = (spikeRoot ? 2.6 : 1.25) + .48*max(0.,d);
    len = mix(len, min(len,fringe), trim);
    hairCoverage = mix(1., smoothstep(-2.,2.,d + (spikeRoot ? 2. : 0.)), trim);
  }
  vec3 tip = (mix(0.92, 0.64, isWild) * along + mix(0.22, 0.08, isWild) * comb) * len;
  vec3 curl = across * len * mix(0.32 + 0.38 * seed.w, 0.48 + 0.62 * seed.w, isMid);`
        )
        .replace(
          'point=p+n*len*(-.05+(.53+lengthBias+.68*fly)*t-.32*t*t)+tip*t+curl*sin(4.1*t);\n  vec3 dir=n*len*(.53+lengthBias+.68*fly-.64*t)+tip+curl*4.1*cos(4.1*t);\n  radius=(.047+.048*seed.w+.014*thick)*(1.-.92*t);\n  bright=(.75+.68*seed.w)*(.92+.39*t);\n  if(section>2.5)radius*=1.33;\n  alpha=.77-.42*t;',
          `float lift = mix(0.42, mix(0.66, 0.96 + 0.18 * wildPow, isWild), isMid) + lengthBias * 0.55;
  float waveF = mix(4.0, mix(5.0, 5.8, isWild), isMid);
  point = p + n * len * (-0.08 + lift * t - 0.24 * t * t) + tip * t + curl * sin(waveF * t + seed.x * 6.283);
  vec3 dir = n * len * (lift - 0.48 * t) + tip + curl * waveF * cos(waveF * t + seed.x * 6.283);
  float baseR = mix(0.080 + 0.050 * seed.w, mix(0.110 + 0.065 * seed.w, 0.155 + 0.105 * seed.w, isWild), isMid);
  radius = baseR * (1.0 - mix(0.72, 0.78, isWild) * t);
  if(section>2.5) radius *= 1.15;
  bright = (0.82 + 0.32 * seed.w) * (0.94 + 0.15 * t);
  alpha = hairCoverage * mix(0.38 - 0.32 * t, mix(0.60 - 0.52 * t, 0.86 - 0.70 * t, isWild), isMid);`
        )
        .replace(
          'world.xy+=offset*position.x*radius*length(modelViewMatrix[1].xyz);',
          `// Coverage-AA minimum pixel width prevents WebGL from dropping thin curly wool whiskers
  // at both macro and full-body distances while keeping delicate wispy alpha falloff!
  float _viewH = (projectionMatrix[3][3] > 0.5 ? 2.0 : 2.0 * max(-world.z, 0.05)) / max(projectionMatrix[1][1], 0.01);
  float _pxM = _viewH / 720.0;
  float _physW = radius * length(modelViewMatrix[1].xyz);
  float _minW = _pxM * mix(0.20, mix(0.42, 0.58, isWild), isMid);
  float _drawW = max(_physW, _minW);
  float _covFloor = mix(0.07, mix(0.14, 0.34, isWild), isMid);
  alpha *= clamp(_physW / max(_drawW, 1e-7), _covFloor, 1.0);
  world.xy += offset * position.x * _drawW;`
        )
        .replace(
          'if(cuff>.5){col=tone;ao=1.;}',
          `if(cuff>.5){col=tone;ao=1.;}
  float _ss=0., hairMask; col=evalFelt04Suit(anchor, axis, col, _ss, 1.0, hairMask);
  if (uFeltPart > 4.5) col *= tint;
  if (uFeltPart < .5 && uFeltMode > .5) {
    if (hairMask < .01) { gl_Position=vec4(2.,2.,2.,1.); return; }
    alpha *= hairMask;
  }
  // Clean milky-ivory raw-wool melange + soft rosy cheek tufts + cocoa brow tufts!
  float mCloud = feltNoise3(anchor * 0.042);
  col *= mix(vec3(0.935, 0.912, 0.885), vec3(1.055, 1.045, 1.030), clamp(fract(seed.w * 1.73 + seed.x * 0.59) * 0.68 + mCloud * 0.35, 0.0, 1.0));
  if (uFeltFace > 0.5 && anchor.y > 1590.0 && anchor.z > 70.0) {
    float cD = length(vec2((abs(anchor.x) - 36.5) / 17.0, (anchor.y - 1622.0) / 12.5));
    float cM = pow(clamp(1.0 - cD, 0.0, 1.0), 1.45);
    col = mix(col, vec3(0.84, 0.30, 0.24), cM * 0.44);
  }`
        )
        .replace(
          'vec3 illumination=vec3(.26,.215,.208)+vec3(1.02,1.,.98)*soft*soft;\n  illumination+=vec3(.14,.085,.06)*max(-N.y,0.);\n  vec3 velvet=(clay?vec3(.1):vec3(.54,.39,.24))*(.53*edge+rim);\n  if(section>2.5)velvet*=.14+.86*sqrt(col);',
          `float wrapSoft = clamp(0.56 + 0.44 * dot(N, light), 0.0, 1.0);
  vec3 illumination = vec3(0.32, 0.308, 0.295) + vec3(0.70, 0.692, 0.680) * pow(wrapSoft, 1.35);
  illumination += vec3(0.10, 0.092, 0.084) * max(-N.y, 0.0);
  // Matte body-matched ivory wool transmission (clean off-white wisps, ZERO straw tint or bright fog!)
  vec3 velvet = (clay ? vec3(0.08) : (col * vec3(0.20, 0.192, 0.184))) * (0.20 * edge + 0.34 * rim);`
        )
        .replace('gl_Position=projectionMatrix*world;', `bool hideShoeFuzz = uFeltShoes > 0.5 && anchor.y < 86.0;
  float fax = abs(anchor.x);
  bool hideEyeBrowFuzz = uFeltFace > 0.5 && anchor.z > 72.0 && fax > 9.5 && fax < 50.0 && anchor.y > 1638.0 && anchor.y < 1698.0;
  bool hideMouthFuzz = uFeltFace > 0.5 && uFeltHasMouth > 0.5 && anchor.z > 82.0 && fax < 25.0 && anchor.y > 1574.0 && anchor.y < 1612.0;
  bool hideCryFuzz = uFeltFace > 0.5 && uFeltCry > 0.5 && anchor.z > 76.0 && fax > 18.0 && fax < 41.0 && anchor.y > 1598.0 && anchor.y < 1656.0;
  if (hideShoeFuzz || hideEyeBrowFuzz || hideMouthFuzz || hideCryFuzz) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  gl_Position=projectionMatrix*world;`);
      pMesh.material.needsUpdate = true;
    }

    pileMeshes.forEach((pile,i) => finishPile(pile,4049+i*97));

    const tailor = createTailor04(model.children);
    const scalpPile = scalpPile04(pileMeshes[0]);
    // Hair, articulated shoes and expressions share the active character rig.
    const sneakers = buildFelt04Sneakers(rig, model, matUniforms);
    const hair = createHair04(rig, matUniforms, finishPile, spikes03, dreads03);
    const comicFace = buildFelt04ComicFace(rig, forms[0]);

    const root = new THREE.Group();
    root.name = 'Pose Studio · Next 04 Character';
    root.add(model);
    root.add(rig.root);

    // Capture bust portrait thumbnail in neutral standing pose before entering T-pose.
    rig.update();
    rig.updateSeat?.();
    const thumb = captureFelt04Thumbnail(root, rig, renderer, rawRender);

    const kin = createFelt04Kinematics(rig, nativePelvisRest);

    // Put character in canonical T-pose matching Studio neutral rest.
    kin.sync();

    let currentLod = 1;
    let shadowPass = false;
    function applyPileState() {
      const matDef = FELT04_MAT_MAP[activeMatId] || defaultMatDef;
      const wantPile = !!matDef.usesPile && !shadowPass && currentLod > 0.001;
      for (let i = 0; i < pileMeshes.length; i++) {
        const p = pileMeshes[i];
        p.visible = wantPile;
        if (wantPile) {
          p.geometry.instanceCount = Math.max(1, Math.round(p.userData.maxInstances * currentLod));
        }
      }
      sneakers.setPileState(wantPile, currentLod);
      const showHair = activeHairId !== 'none' && !shadowPass && currentLod > .001;
      // The full wool body already contains these exact fibres.
      scalpPile.visible = showHair && !wantPile;
      if (scalpPile.visible) scalpPile.geometry.instanceCount = Math.round(scalpPile.userData.maxInstances*currentLod);
      hair.setPileState(showHair, currentLod);
    }
    function setMaterial(id) {
      const next = normalizeFelt04Material(id);
      const def = FELT04_MAT_MAP[next];
      activeMatId = next;
      matUniforms.uFeltMode.value = def.mode;
      matUniforms.uFeltBaseCol.value.setHex(def.color);
      comicFace.setMaterial(next);
      applyPileState();
      return def;
    }
    function setSuit(id) {
      const next = normalizeFelt04Suit(id);
      const def = FELT04_SUIT_MAP[next];
      activeSuitId = next;
      matUniforms.uFeltSuit.value = def.mode;
      return def;
    }
    function setTop(id) {
      const next = normalizeFelt04Top(id);
      const def = FELT04_TOP_MAP[next];
      activeTopId = next;
      matUniforms.uFeltTop.value = def.mode;
      tailor(activeTopId, activeBottomId);
      return def;
    }
    function setBottom(id) {
      const next = normalizeFelt04Bottom(id);
      const def = FELT04_BOTTOM_MAP[next];
      activeBottomId = next;
      matUniforms.uFeltBottom.value = def.mode;
      tailor(activeTopId, activeBottomId);
      return def;
    }
    function setTopColor(hex) {
      const next = normalizeFelt04Hex(hex, FELT04_DEFAULT_TOP_COLOR);
      activeTopColor = next;
      matUniforms.uFeltTopCol.value.set(next);
      return next;
    }
    function setBottomColor(hex) {
      const next = normalizeFelt04Hex(hex, FELT04_DEFAULT_BOTTOM_COLOR);
      activeBottomColor = next;
      matUniforms.uFeltBottomCol.value.set(next);
      return next;
    }
    function setShoes(on) {
      activeShoes = !!on;
      matUniforms.uFeltShoes.value = activeShoes ? 1 : 0;
      sneakers.setVisible(activeShoes);
      if (activeShoes) applyPileState();
      return activeShoes;
    }
    function setShoeStyle(styleId, colorId = null) {
      const res = sneakers.setStyle(styleId, colorId);
      activeShoeStyle = res.style;
      activeShoeColor = res.color;
      applyPileState();
      return res;
    }
    function setShoeColor(colorId) {
      const pal = sneakers.setColor(colorId);
      activeShoeColor = pal.id;
      return pal;
    }
    function setFace(id) {
      const next = normalizeFelt04Face(id);
      activeFaceId = next;
      matUniforms.uFeltFace.value = next === 'bead' ? 1 : 0;
      comicFace.setVisible(next === 'bead');
      return next;
    }
    function setFaceExpr(expr) {
      const st = comicFace.setExpr(expr);
      matUniforms.uFeltHasMouth.value = st.mouth && st.mouth !== 'none' ? 1 : 0;
      matUniforms.uFeltCry.value = st.eye === 'cry' ? 1 : 0;
      return st;
    }
    function setHair(id) {
      const next = normalizeFelt04Hair(id);
      if (next !== activeHairId) {
        hair.set(next);
        activeHairId = next;
        applyPileState();
      }
      matUniforms.uFeltHair.value = FELT04_HAIR_MAP[next].mode;
      return FELT04_HAIR_MAP[next];
    }
    function setHairColor(hex) {
      const next = normalizeFelt04HairColor(hex, FELT04_DEFAULT_HAIR_COLOR);
      activeHairColor = next;
      matUniforms.uFeltHairCol.value.set(next);
      return next;
    }
    function setPileLod(ratio) {
      const next = THREE.MathUtils.clamp(Number(ratio) || 0, 0, 1);
      if (Math.abs(next - currentLod) < 0.01) return;
      currentLod = next;
      applyPileState();
    }
    function setInteractive(interactive) {
      setPileLod(interactive ? 0.24 : 1.0);
    }
    function setShadowPass(inShadowPass) {
      if (shadowPass === !!inShadowPass) return;
      shadowPass = !!inShadowPass;
      applyPileState();
    }

    let lastPickingCleanup = null, sampleSurface04;
    function buildPickingAndSampling(JIDX) {
      lastPickingCleanup?.();
      const res = buildFelt04Picking(rig, JIDX);
      sampleSurface04 = surfaceSampler04(rig, forms, sneakers, pileMeshes[0].material.uniforms,
        rig.joints.map(j => JIDX[feltJointToStudioId(j)] ?? 0), hair);
      lastPickingCleanup = res.cleanup;
      return { skinned: res.skinned, rigidPick: res.rigidPick, pickSet: res.pickSet, samples: res.samples };
    }

    let disposed = false;
    function dispose() {
      if (disposed) return;
      disposed = true;
      lastPickingCleanup?.();
      lastPickingCleanup = null;
      scalpPile.geometry.dispose();
      hair.dispose();
      sneakers.dispose();
      comicFace.dispose();
      root.removeFromParent();
      kin.proxyRoot.removeFromParent();
      for (const body of model.children) {
        const pile = body.children[0];
        pile?.geometry?.dispose?.();
        pile?.material?.dispose?.();
        body.geometry?.dispose?.();
        body.material?.dispose?.();
        body.customDepthMaterial?.dispose?.();
      }
      if (cachedChar === charObj) cachedChar = null;
    }

    const boneSummary = {
      corePresent: 19,
      coreTotal: 20,
      forefoot: ['leftToe', 'rightToe'],
      merged: [{ id: 'spineUpper', target: 'torso' }],
      materialCount: FELT04_MATERIALS.length,
      partCount: forms.length,
      triangleCount: Math.round(totalTriangles),
      feltJoints: rig.joints.length,
      rootScale: r4(kin.rootScale),
      hipHeightCm: +(kin.pelvisRest.y * 100).toFixed(2),
    };

    // Finger-focus adapter matching finger-rig.js's `chains[side][digit][0..2]` contract
    // plus T-pose aligned wrist frame (`wrists`) for unobstructed handView camera framing.
    const fingerFocusRig = {
      chains: {
        left: {
          index:  rig.sides[1].digits[0].map(d => d.bone),
          middle: rig.sides[1].digits[1].map(d => d.bone),
          ring:   rig.sides[1].digits[2].map(d => d.bone),
          pinky:  rig.sides[1].digits[3].map(d => d.bone),
          thumb:  rig.sides[1].digits[4].map(d => d.bone),
        },
        right: {
          index:  rig.sides[0].digits[0].map(d => d.bone),
          middle: rig.sides[0].digits[1].map(d => d.bone),
          ring:   rig.sides[0].digits[2].map(d => d.bone),
          pinky:  rig.sides[0].digits[3].map(d => d.bone),
          thumb:  rig.sides[0].digits[4].map(d => d.bone),
        },
      },
      wrists: { left: kin.proxyBones.leftHand, right: kin.proxyBones.rightHand },
    };

    // The last vertex of each closed distal shell is its outward pole.
    // Read the same rig and shape rendered by WebGL, not requested angles.
    const tipMeshes = phalanges.filter(g => g.userData.bone.endsWith('2'));
    function fingerTips() {
      const result = { left:{}, right:{} };
      for (const g of tipMeshes) {
        const joint = rig.byName[g.userData.bone];
        const side = joint.id.startsWith('left') ? 'left' : 'right';
        const digit = STUDIO_DIGIT_ORDER[Number(joint.id.at(-2))];
        const { position } = g.attributes;
        result[side][digit] = new V3().fromBufferAttribute(position,position.count-1)
          .sub(joint.rest).applyQuaternion(rig.rotations[joint.index])
          .multiplyScalar(.001).add(joint.world).toArray().map(x=>+x.toFixed(6));
      }
      return result;
    }

    const unsupportedCapabilities = [
      'Next 03 穿搭与外置长发（Next 04 使用自己的修身服装与立体发型）',
      'Next 03 18 种画风滤镜（改用 4 种专属零接缝融接材质实时切换）',
      'Next 03 参数化体型与肩胛滑移（切回 Next 03 自动恢复原数据）',
    ];

    const charObj = {
      kind: FELT04_CHAR_ID,
      id: FELT04_CHAR_ID,
      storeId: FELT04_CHAR_ID,
      name: FELT04_CHAR_NAME,
      specVersion: 'R94',
      mappingVersion: 2,
      root,
      model,
      rig,
      proxyRoot: kin.proxyRoot,
      bones: kin.proxyBones,
      pelvisRest: kin.pelvisRest,
      restWorld: kin.restWorld,
      rootScale: kin.rootScale,
      boneAxes: kin.boneAxes,
      tip: kin.tip,
      pinOff: kin.pinOff,
      palmOffsets: kin.palmOffsets,
      forefootMeta: kin.forefootMeta,
      forefootPresent: kin.forefootPresent,
      mergedInto: kin.mergedInto,
      disabledJoints: kin.disabledJoints,
      boneSummary,
      fingerFocusRig,
      handPresets: FELT04_HAND_POSES,
      fingerTips,
      unsupportedCapabilities,
      materials: FELT04_MATERIALS,
      suits: FELT04_SUITS,
      tops: FELT04_TOPS,
      bottoms: FELT04_BOTTOMS,
      topSwatches: FELT04_TOP_SWATCHES,
      bottomSwatches: FELT04_BOTTOM_SWATCHES,
      shoeStyles: FELT04_SHOE_STYLES,
      shoeColorways: FELT04_SHOE_COLORWAYS,
      hairs: FELT04_HAIRS,
      hairSwatches: FELT04_HAIR_SWATCHES,
      get feltMaterial() { return activeMatId; },
      get feltSuit() { return activeSuitId; },
      get feltTop() { return activeTopId; },
      get feltBottom() { return activeBottomId; },
      get feltTopColor() { return activeTopColor; },
      get feltBottomColor() { return activeBottomColor; },
      get feltShoes() { return activeShoes; },
      get feltShoeStyle() { return activeShoeStyle; },
      get feltShoeColor() { return activeShoeColor; },
      get feltFace() { return activeFaceId; },
      get faceExpr() { return comicFace.state; },
      get feltHair() { return activeHairId; },
      get feltHairColor() { return activeHairColor; },
      setMaterial,
      setSuit,
      setTop,
      setBottom,
      setTopColor,
      setBottomColor,
      setShoes,
      setShoeStyle,
      setShoeColor,
      setFace,
      setFaceExpr,
      setHair,
      setHairColor,
      thumb,
      caps: {
        wardrobe: false,
        hair: false,
        face: true,
        bodyShape: false,
        fingers: true,
        scapula03: false,
        artStyles: false,
        tissue: false,
        feltMaterials: true,
        forefoot: { leftToe: true, rightToe: true },
      },
      sync: kin.sync,
      applyHands: kin.applyHands,
      applyFingers: kin.applyFingers,
      adaptSupportAnimClip: kin.adaptSupportAnimClip,
      setPileLod,
      setInteractive,
      setShadowPass,
      buildPickingAndSampling,
      get sampleSurface04() { return sampleSurface04; },
      get disposed() { return disposed; },
      dispose,
    };

    if (!fresh) cachedChar = charObj;
    return charObj;
  })();

  if (!fresh) cachedPromise = task;
  try {
    return await task;
  } finally {
    if (cachedPromise === task) cachedPromise = null;
  }
}
