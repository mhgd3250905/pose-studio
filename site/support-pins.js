import { Quaternion, Vector3 } from 'three';
import { forefootLimit } from './rom.js';

// The palm points are pad vertices from coach-v6j's planted hands, in wrist-local metres.
const PALM_OFFSETS = { leftHand: [0.04572, -0.02605, 0.03023], rightHand: [-0.04588, -0.02584, 0.03034] };

export function supportOptions(bones, forefootOffsets, palmOffsets = PALM_OFFSETS) {
  return [
    { id: 'leftHand', end: 'leftHand', label: '左手掌', offset: palmOffsets?.leftHand ?? PALM_OFFSETS.leftHand },
    { id: 'rightHand', end: 'rightHand', label: '右手掌', offset: palmOffsets?.rightHand ?? PALM_OFFSETS.rightHand },
    { id: 'leftToe', end: 'leftFoot', label: '左前脚掌', offset: forefootOffsets.leftToe },
    { id: 'rightToe', end: 'rightFoot', label: '右前脚掌', offset: forefootOffsets.rightToe },
  ].filter(({ id, end, offset }) => bones[id] && bones[end] && offset);
}

const point = (bones, anchor) => new Vector3(...anchor.offset).applyMatrix4(bones[anchor.id].matrixWorld);
const rotation = bone => bone.getWorldQuaternion(new Quaternion());
const degrees = Math.PI / 180;
const tolerance = 0.002;
const xAxis = new Vector3(1, 0, 0);
const [toeMin, toeMax] = forefootLimit[0].map(angle => angle * degrees);

export function captureSupports(bones, options) {
  bones.pelvis.updateWorldMatrix(true, true);
  return options.map(option => ({ ...option, target: point(bones, option),
    rotation: rotation(bones[option.id]), endRotation: rotation(bones[option.end]) }));
}

export function supportResiduals(bones, anchors) {
  if (!anchors.length) return [];
  bones.pelvis.updateWorldMatrix(true, true);
  return anchors.map(anchor => ({ id: anchor.id, label: anchor.label, metres: point(bones, anchor).distanceTo(anchor.target) }));
}

function setRotation(bone, worldRotation, hinge) {
  const local = rotation(bone.parent).invert().multiply(worldRotation);
  if (hinge) {
    const length = Math.hypot(local.x, local.w);
    if (length < 1e-8) return;
    local.set(local.x / length, 0, 0, local.w / length);
  }
  bone.quaternion.copy(local);
  bone.updateWorldMatrix(false, true);
}

function solveIndependently(anchors, { bones, chains, selected, solveLimb, limit }) {
  for (const anchor of anchors) {
    const { id, end, target } = anchor;
    const contact = bones[id], endpoint = bones[end];
    const involved = [...new Set([...chains[end], id])].map(key => bones[key]);
    // Preserve the edited local ankle/hand angle. An unedited foot can keep its old world orientation.
    const editedEnd = selected === end ? endpoint.quaternion.clone() : null;
    const editedToe = id !== end && selected === id ? contact.quaternion.clone() : null;
    const desiredEndRotation = editedEnd ? null : anchor.endRotation;
    const orient = () => {
      if (editedEnd) {
        endpoint.quaternion.copy(editedEnd);
        endpoint.updateWorldMatrix(false, true);
      } else setRotation(endpoint, desiredEndRotation, false);
      limit(end);
      endpoint.updateWorldMatrix(false, true);
      if (id !== end) {
        if (editedToe) contact.quaternion.copy(editedToe);
        else setRotation(contact, anchor.rotation, true);
        limit(id);
        contact.updateWorldMatrix(false, true);
      }
    };

    orient();
    let best = point(bones, anchor).distanceTo(target);
    let bestRotations = involved.map(bone => bone.quaternion.clone());
    for (let pass = 0; pass < 5 && best > 0.0003; pass++) {
      const correction = target.clone().sub(point(bones, anchor));
      solveLimb(end, endpoint.getWorldPosition(new Vector3()).add(correction), desiredEndRotation);
      orient();
      const next = point(bones, anchor).distanceTo(target);
      if (next >= best - 1e-6) break;
      best = next;
      bestRotations = involved.map(bone => bone.quaternion.clone());
    }
    involved.forEach((bone, i) => bone.quaternion.copy(bestRotations[i]));
    involved[0].updateWorldMatrix(true, true);
  }
  return supportResiduals(bones, anchors);
}

function kneeBend(thigh, knee, contact, target) {
  const root = thigh.getWorldPosition(new Vector3());
  const middle = knee.getWorldPosition(new Vector3());
  const a = root.clone().sub(middle), b = contact.clone().sub(middle);
  const axis = xAxis.clone().applyQuaternion(rotation(knee));
  // The dot product of the two links is sinusoidal as the knee rotates. Use the
  // solution closest to its current bend so a small heel edit cannot fold the leg.
  const parallel = a.dot(axis) * b.dot(axis);
  const cosine = a.dot(b) - parallel, sine = a.dot(axis.clone().cross(b));
  const amplitude = Math.hypot(cosine, sine);
  if (amplitude < 1e-9) return null;
  const dot = (a.lengthSq() + b.lengthSq() - root.distanceToSquared(target)) / 2;
  const phase = Math.atan2(sine, cosine);
  const sweep = Math.acos(Math.max(-1, Math.min(1, (dot - parallel) / amplitude)));
  const kneeAngle = localPitch(knee.quaternion);
  const nearby = [phase - sweep, phase + sweep].map(a => Math.atan2(Math.sin(a), Math.cos(a)))
    .filter(turn => Math.abs(turn) < 12 * degrees && kneeAngle + turn >= -0.001);
  return nearby.sort((a, b) => Math.abs(a) - Math.abs(b))[0] ?? null;
}

function localPitch(q) {
  const a = 2 * Math.atan2(q.x, q.w);
  return Math.atan2(Math.sin(a), Math.cos(a));
}

function findNearbyFoot(anchor, { bones, chains, limit }, ankleSteps) {
  const { id, end, target } = anchor;
  const [thighId, kneeId] = chains[end];
  const thigh = bones[thighId], knee = bones[kneeId], ankle = bones[end], toe = bones[id];
  const joints = [thigh, knee, ankle, toe];
  const start = joints.map(bone => bone.quaternion.clone());
  const origin = thigh.getWorldPosition(new Vector3());
  const direction = target.clone().sub(origin).normalize();
  const savedToe = localPitch(start[3]);
  const pitch = new Quaternion();
  let best = null;
  for (const ankleStep of ankleSteps) for (const toeStep of [0, -2, 2, -4, 4, -6, 6, -8, 8, -10, 10, -12, 12]) {
    joints.forEach((bone, i) => bone.quaternion.copy(start[i]));
    ankle.quaternion.multiply(pitch.setFromAxisAngle(xAxis, ankleStep));
    toe.quaternion.setFromAxisAngle(xAxis, Math.max(toeMin, Math.min(toeMax, savedToe + toeStep * degrees)));
    thigh.updateWorldMatrix(false, true);
    const turn = kneeBend(thigh, knee, point(bones, anchor), target);
    if (turn == null) continue;
    knee.quaternion.multiply(pitch.setFromAxisAngle(xAxis, turn));
    knee.updateWorldMatrix(false, true);
    const facing = point(bones, anchor).sub(origin).normalize();
    const swing = new Quaternion().setFromUnitVectors(facing, direction);
    setRotation(thigh, swing.multiply(rotation(thigh)), false);
    const error = point(bones, anchor).distanceTo(target);
    const roll = rotation(toe).angleTo(anchor.rotation);
    if (error > tolerance || roll > 12 * degrees) continue;
    const score = error * 1000 + (Math.abs(turn) * 0.1 + roll * 0.2 + Math.abs(ankleStep) * 0.07) / degrees;
    if (!best || score < best.score) best = { score, rotations: joints.map(bone => bone.quaternion.clone()) };
  }
  joints.forEach((bone, i) => bone.quaternion.copy((best?.rotations ?? start)[i]));
  if (best) {
    for (const name of [thighId, kneeId, end, id]) limit(name);
  }
  thigh.updateWorldMatrix(false, true);
  return best?.score ?? Infinity;
}

export function solveSupports(anchors, options) {
  const { bones, chains, selected, pelvisStart } = options;
  const activeFoot = anchors.find(a => a.end === selected && a.id !== a.end);
  if (!activeFoot) return solveIndependently(anchors, options);
  const branchIds = new Set(anchors.flatMap(a => [...chains[a.end], a.id]));
  const limbs = [...branchIds].map(id => bones[id]);
  const snapshot = () => limbs.map(b => b.quaternion.clone());
  const restore = rotations => limbs.forEach((b, i) => b.quaternion.copy(rotations[i]));
  const original = snapshot(), pelvis = bones.pelvis, position = pelvis.position.clone();
  const ordinary = solveIndependently(anchors, options);
  if ((ordinary.find(e => e.id === activeFoot.id)?.metres ?? 0) <= tolerance) return ordinary;

  const ordinaryPose = snapshot();
  const step = activeFoot.target.clone().sub(point(bones, activeFoot));
  step.y = 0;
  step.clampLength(0, 0.018);
  const ankle = bones[selected];
  const former = rotation(ankle.parent).invert().multiply(activeFoot.endRotation);
  const edit = localPitch(former.invert().multiply(ankle.quaternion));
  const follow = Math.max(-8 * degrees, Math.min(8 * degrees, edit));
  const hands = anchors.filter(a => a.id === a.end), forefeet = anchors.filter(a => a.id !== a.end);
  let best = null;
  // Give the heel a little extra reach. This recovery runs only on a direct ankle
  // edit and keeps a candidate only if every selected contact can be preserved.
  for (const scale of [1.15, 0.9, 1.35]) {
    restore(original);
    pelvis.position.copy(position);
    pelvis.updateWorldMatrix(true, true);
    const shifted = pelvis.parent.worldToLocal(pelvis.getWorldPosition(new Vector3()).addScaledVector(step, scale));
    const fromStart = shifted.sub(pelvisStart ?? position).clampLength(0, 0.025);
    pelvis.position.copy(pelvisStart ?? position).add(fromStart);
    pelvis.updateWorldMatrix(false, true);
    let score = fromStart.length() * 64;
    for (const foot of forefeet) score += findNearbyFoot(foot, options, foot === activeFoot ? [0] : [0, follow, follow * 0.75, follow * 1.25]);
    if (!Number.isFinite(score)) continue;
    solveIndependently(hands, options);
    const errors = supportResiduals(bones, anchors);
    if (errors.some(e => e.metres > tolerance)) continue;
    score += Math.max(...errors.map(e => e.metres)) * 1000;
    if (!best || score < best.score) best = { score, errors, rotations: snapshot(), position: pelvis.position.clone() };
  }
  pelvis.position.copy(best?.position ?? position);
  restore(best?.rotations ?? ordinaryPose);
  pelvis.updateWorldMatrix(false, true);
  return best?.errors ?? ordinary;
}
