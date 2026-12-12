// The controller is installed at bind pose. CPU sampling and every render
// pass use the same post-corrective update, with no clock or history input.
import { createArmTissue } from './tissue-arm.js';
import { createSupportTissue } from './tissue-foot.js';
import { createLegTissue } from './tissue-leg.js';
import { createTrunkTissue } from './tissue-trunk.js';
import { createHipTissue } from './tissue-hip.js';
import { createWaistTissue } from './tissue-waist.js';
import { createFlexionTissue } from './tissue-flexion.js';
import { createThighTwist } from './tissue-thigh-twist.js';
import { createRollNormals } from './tissue-roll-normals.js';
import { createThighTissue } from './tissue-thigh.js';
import { createSpineTissue } from './tissue-spine.js';
import { createGluteTissue } from './tissue-glute.js';
import { createNapeTissue } from './tissue-nape.js';
import { createNeckTissue } from './tissue-neck.js';
import { createDrape } from './wardrobe-drape.js';

export function createTissue({ bones, skinned, version = 2, hipSlide = true, hipRoll = true, hipPlane = true, pelvicBend = true, neckBend = true, neckYaw = true, kneeFold = true, enabled = true, onChange }) {
  const context = { bones, skinned, version };
  const drape = version === 3 && createDrape(skinned, bones);
  const slide = version === 3 && hipSlide;
  // Evaluate all hip constraints in the same frame as the sliding skin.
  // The actual bones still drive the pose, knee, foot and contact solvers.
  const frames = slide && hipRoll && [bones.leftThigh,bones.rightThigh].map(bone => ({
    quaternion: bone.quaternion.clone(), getWorldPosition: v => bone.getWorldPosition(v), turn: 0
  }));
  const upper = frames ? { ...context, frames, hipPlane, bones: { ...bones, leftThigh: frames[0], rightThigh: frames[1] } } : context;
  const normals = frames && createRollNormals(context);
  const modules = {
    knees: createLegTissue({ ...context, kneeFold: version === 3 && kneeFold }),
    arms: createArmTissue(context),
    support: createSupportTissue(context),
    ...(slide ? { twist: createThighTwist({ ...context, frames, hipPlane }) } : {}),
    hips: createHipTissue(upper),
    ...(frames && pelvicBend ? { pelvicBend: createSpineTissue(context) } : {}),
    waist: createWaistTissue(upper),
    trunk: createTrunkTissue({ ...context, watchCollar: (!!frames && pelvicBend) || (version === 3 && neckBend) }),
    ...(slide ? { thighs: createThighTissue(upper) } : {}),
    flexion: createFlexionTissue(upper),
    ...(version === 3 ? { glute: createGluteTissue(upper) } : {}),
    neck: createNeckTissue({ ...context, neckYaw: version === 3 && neckYaw }),
    ...(version === 3 && neckBend ? { nape: createNapeTissue(context) } : {}),
  };
  const list = Object.values(modules);
  function beforeTrunk() {
    modules.nape?.restore();
    if (normals) normals.restore();
    modules.glute?.restore();
    modules.flexion.restore();
    modules.thighs?.restore();
  }
  function update() {
    if (!enabled) return;
    if (modules.pelvicBend) modules.neck.update();
    // Unwind shared zones in reverse before recalculating a changed pose.
    const changed = modules.trunk.prepare(beforeTrunk);
    if (changed) {
      modules.waist.restore();
      modules.pelvicBend?.restore();
      modules.hips.restore();
      modules.twist?.restore();
    }
    modules.knees.update();
    modules.arms.update();
    modules.support.update();
    if (changed) {
      modules.twist?.update();
      modules.hips.update();
      modules.pelvicBend?.update();
      modules.waist.update();
      modules.trunk.update();
      modules.thighs?.update();
      modules.flexion.update();
      modules.glute?.update();
      if (normals) normals.update(frames.map(f => Math.max(f.turn, f.fold)), modules.pelvicBend?.report.load);
    }
    if (!modules.pelvicBend) modules.neck.update();
    if (changed) modules.nape?.update();
    if (drape) drape.update();
  }
  function setEnabled(value) {
    if (enabled === !!value) return;
    enabled = !!value;
    modules.nape?.restore();
    if (normals) normals.restore();
    for (const part of list.slice().reverse()) part.setEnabled(enabled);
    if (enabled) update();
    else if (drape) drape.restore();
    onChange?.();
  }
  if (!enabled) for (const part of list) part.setEnabled(false);
  return { version, update, setEnabled,
    get enabled() { return enabled; },
    get report() { return Object.fromEntries(Object.entries(modules).map(([id, part]) => [id, part.report])); }
  };
}
