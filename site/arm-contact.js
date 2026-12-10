import { Quaternion, Vector3 } from 'three';
import { measureArmVolume, solveArmVolume } from './arm-volume.js';

// Keep the authored angles available when the outfit or collision option changes.
// Repeated renders of the same pose must not keep pushing the arms apart.
export function createArmContact(bones, { applicable, locks, grounded, changed, enabled = true }) {
  const sides = ['left', 'right'];
  const joints = sides.flatMap(side => ['Scapula','UpperArm','Forearm','Hand'].map(part => side + part));
  const watch = ['pelvis', 'spineLower', 'spineUpper', 'torso', ...joints];
  const copy = () => new Map(joints.map(id => [id, bones[id].quaternion.clone()]));
  const same = (a,b) => {
    if (a.equals(b)) return true;
    const s = a.dot(b) < 0 ? -1 : 1;
    return Math.max(Math.abs(a.x-s*b.x), Math.abs(a.y-s*b.y), Math.abs(a.z-s*b.z), Math.abs(a.w-s*b.w)) < 1e-9;
  };
  const last = watch.map(() => new Quaternion());
  const lastRoot = new Vector3();
  let active = false, lockKey = -1, input = null, output = null, report = null;
  function restore(keep = 0) {
    if (output) for (const id of joints) {
      if (keep & (id.startsWith('left') ? 1 : 2)) continue;
      if (same(bones[id].quaternion, output.get(id))) bones[id].quaternion.copy(input.get(id));
    }
    input = output = null;
  }
  function update() {
    const on = enabled && applicable();
    if (!on) {
      if (active) { restore(); bones.pelvis.updateWorldMatrix(true, true); }
      active = false; lockKey = -1; report = null; return;
    }
    const bits = locks();
    if (active && bits === lockKey && lastRoot.equals(bones.pelvis.position)
        && watch.every((id,i) => same(bones[id].quaternion,last[i]))) return;
    // A newly captured hand anchor belongs to the currently displayed pose.
    restore(active ? bits & ~lockKey : 0);
    const fixed = bits | (grounded?.() ?? 0);
    const raw = copy(), opts = { top: 'box-tee', locked: sides.filter((side,i)=>fixed & (1<<i)) };
    report = solveArmVolume(bones, opts);
    if (report.changed) { input = raw; output = copy(); }
    for (const [i,id] of watch.entries()) last[i].copy(bones[id].quaternion);
    lastRoot.copy(bones.pelvis.position);
    active = true; lockKey = bits;
  }
  return { update,
    copyAuthored(q) {
      if (output) for (const id of joints) if (same(bones[id].quaternion,output.get(id))) q[id] = input.get(id).toArray();
    },
    reset() { active = false; input = output = report = null; lockKey = -1; },
    get enabled() { return enabled; }, setEnabled(v) { enabled=!!v; update(); changed?.(); },
    get applicable() { return applicable(); }, get report() { return report; },
    measure: () => measureArmVolume(bones, { top: 'box-tee' }) };
}
