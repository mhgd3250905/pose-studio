// Next 03. The bilateral glide is an absolute channel. The pose stores
// its rotations already baked, so editing only applies the difference.
import {Quaternion, Vector3} from 'three';

const rad = Math.PI / 180;
const sides = ['left', 'right'];
const vec = () => new Vector3();
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
export const glideValue = x => Number.isFinite(x) ? Math.max(-1, Math.min(1, x)) : 0;
export const glideFlex = x => (x > 0 ? 14 : 6) * x;
export const glideAngle = x => (x > 0 ? 25 : 20) * x;

export function captureGlide(S, { wp, wq }) {
  const arms = sides.map(side => {
    const arm = side + 'UpperArm', hand = side + 'Hand';
    const shoulder = wp(arm), axis = wp(hand).sub(shoulder);
    return {arm, hand, axis, shoulder, orientation: wq(arm)};
  });
  const feet = S.pins.filter(id => id.endsWith('Foot'));
  return { ...S, arms, feet, braced: arms.filter(a => S.pins.includes(a.hand)) };
}

// Rotate the body about the planted ankles. The moving shoulder must stay
// one original arm length from its wrist. Solve the circle/sphere intersection
// in the plane normal to the axle, selecting the solution nearest this pose.
function pitch(shoulder, wrist, length, pivot, axis) {
  const u = shoulder.clone().sub(pivot), v = wrist.clone().sub(pivot);
  const parallel = axis.dot(u) * axis.dot(v);
  const cos = u.dot(v) - parallel, sin = vec().crossVectors(axis, u).dot(v);
  const radius = Math.hypot(cos, sin);
  if (radius < 1e-8) return 0;
  const dist = (u.lengthSq() + v.lengthSq() - length * length) / 2 - parallel;
  const centre = Math.atan2(sin, cos), span = Math.acos(Math.max(-1, Math.min(1, dist / radius)));
  const a = wrap(centre + span), b = wrap(centre - span);
  return Math.abs(a) < Math.abs(b) ? a : b;
}

export function applyGlide(S, value, rig) {
  const {bones, wp, wq, setWorldQ, turn, limit, updateGlide, solveLimbIK} = rig;
  const {pelvis} = bones;
  const u = glideValue(value);
  pelvis.position.copy(S.pelvisPos0);
  for (const [id, q] of Object.entries(S.q0)) bones[id].quaternion.copy(q);
  if (u === S.start) {
    updateGlide(u);
    return;
  }
  // The thorax follows the shoulder girdle slightly. The larger chest
  // gesture remains independent, including any pre-existing side bend.
  const flex = glideFlex(u) - glideFlex(S.start);
  const glide = glideAngle(u) - glideAngle(S.start);
  turn('spineLower', -.28 * flex, 0, 0);
  turn('spineUpper', .54 * flex, 0, 0);
  turn('torso', .46 * flex, 0, 0);
  turn('neck', -.6 * flex, 0, 0);
  turn('leftScapula', 0, -glide, 0);
  turn('rightScapula', 0, glide, 0);
  updateGlide(u);

  if (S.braced.length) {
    const root = wp('pelvis');
    if (S.feet.length) {
      const pivot = S.T0[S.feet[0]];
      const axis = S.feet.length === 2 ? S.T0[S.feet[1]].clone().sub(pivot).normalize()
        : new Vector3(1, 0, 0).applyQuaternion(wq('pelvis'));
      const angles = S.braced.map(a => pitch(wp(a.arm), S.T0[a.hand], a.axis.length(), pivot, axis));
      // In an asymmetric balance pose the two circles need not intersect
      // at the same angle. Keep the nearer solutions, then refine below.
      const mean = angles.reduce((sum, x) => sum + x, 0) / angles.length;
      const tilt = new Quaternion().setFromAxisAngle(axis, Math.max(-.15, Math.min(.15, mean)));
      root.sub(pivot).applyQuaternion(tilt).add(pivot);
      setWorldQ('pelvis', tilt.multiply(wq('pelvis')));
    } else {
      // Hands only, e.g. a handstand. Translate the trunk under the supports.
      for (const a of S.braced) root.addScaledVector(a.shoulder.clone().sub(wp(a.arm)), 1 / S.braced.length);
    }
    pelvis.position.copy(pelvis.parent.worldToLocal(root));
    pelvis.updateWorldMatrix(true, true);
    for (const foot of S.feet) {
      setWorldQ(foot, S.Q0[foot]);
      limit(foot);
    }
  }

  for (const a of S.arms) {
    const target = S.T0[a.hand];
    if (!target) {
      setWorldQ(a.arm, a.orientation);
      limit(a.arm);
      continue;
    }
    // Align the complete arm, leaving both elbow angle and forearm roll
    // alone. A general two-link IK solve shortens even fully extended arms.
    const align = new Quaternion().setFromUnitVectors(a.axis.clone().normalize(), target.clone().sub(wp(a.arm)).normalize());
    setWorldQ(a.arm, align.multiply(a.orientation));
    limit(a.arm);
    setWorldQ(a.hand, S.Q0[a.hand]);
    limit(a.hand);
    if (wp(a.hand).distanceTo(target) > .0005)
      solveLimbIK(a.hand, target, S.Q0[a.hand], {forceKeep: true, quiet: true});
  }
}
