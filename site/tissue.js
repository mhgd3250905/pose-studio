// The controller is installed at bind pose. CPU sampling and every render
// pass use the same post-corrective update, with no clock or history input.
import { createArmTissue } from './tissue-arm.js';
import { createSupportTissue } from './tissue-foot.js';
import { createLegTissue } from './tissue-leg.js';
import { createTrunkTissue } from './tissue-trunk.js';
import { createHipTissue } from './tissue-hip.js';
import { createWaistTissue } from './tissue-waist.js';
import { createFlexionTissue } from './tissue-flexion.js';
import { createNeckTissue } from './tissue-neck.js';

export function createTissue({ bones, skinned, enabled = true, onChange }) {
  const context = { bones, skinned };
  const modules = {
    knees: createLegTissue(context),
    arms: createArmTissue(context),
    support: createSupportTissue(context),
    hips: createHipTissue(context),
    waist: createWaistTissue(context),
    trunk: createTrunkTissue(context),
    flexion: createFlexionTissue(context),
    neck: createNeckTissue(context),
  };
  const list = Object.values(modules);
  function update() {
    if (!enabled) return;
    // Unwind shared zones in reverse before recalculating a changed pose.
    const changed = modules.trunk.prepare(modules.flexion.restore);
    if (changed) {
      modules.waist.restore();
      modules.hips.restore();
    }
    modules.knees.update();
    modules.arms.update();
    modules.support.update();
    if (changed) {
      modules.hips.update();
      modules.waist.update();
      modules.trunk.update();
      modules.flexion.update();
    }
    modules.neck.update();
  }
  function setEnabled(value) {
    if (enabled === !!value) return;
    enabled = !!value;
    for (const part of list.slice().reverse()) part.setEnabled(enabled);
    if (enabled) update();
    onChange?.();
  }
  if (!enabled) for (const part of list) part.setEnabled(false);
  return { version: 2, update, setEnabled,
    get enabled() { return enabled; },
    get report() { return Object.fromEntries(Object.entries(modules).map(([id, part]) => [id, part.report])); }
  };
}
