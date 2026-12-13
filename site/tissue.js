// The controller is installed at bind pose. CPU sampling and final renders
// use the same post-corrective update, with no clock or history input.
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
import { createPlaybackCache } from './tissue-playback.js';
import { createStaticCache } from './tissue-static.js';
import { createEditPreview } from './tissue-edit.js';

export function createTissue({ bones, skinned, version = 2, hipSlide = true, hipRoll = true, hipPlane = true, pelvicBend = true, neckBend = true, neckYaw = true, kneeFold = true, enabled = true, onChange, playback, staticPose, interactive, bake }) {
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
  const motion = playback && enabled && frames && hipPlane && pelvicBend && neckBend && neckYaw && kneeFold
    ? createPlaybackCache(context, playback) : null;
  const poses = staticPose && !playback && enabled && frames && pelvicBend
    ? createStaticCache(context, staticPose) : null;
  const edit = version === 3 && interactive && !bake ? createEditPreview(context) : null;
  let preview = false;
  function beforeTrunk(capture) {
    modules.nape?.restore();
    if (preview) edit.restore();
    if (capture) edit.capture();
    if (normals) normals.restore();
    motion?.restore();
    poses?.restore();
    modules.glute?.restore();
    modules.flexion.restore();
    modules.thighs?.restore();
  }
  function update() {
    if (!enabled) return;
    if (modules.pelvicBend) modules.neck.update();
    // Unwind shared zones in reverse before recalculating a changed pose.
    // Pausing or exporting the same frame must also restore the live solver.
    const quick = !!edit && !!interactive();
    const capture = quick && !preview;
    const sample = quick ? null : motion?.sample();
    const frame = quick ? null : poses?.source();
    const refresh = !quick && (preview || sample !== motion?.applied ||
      (!!poses?.applied && poses.applied.frame !== frame));
    const changed = modules.trunk.prepare(() => beforeTrunk(capture), refresh);
    if (changed) {
      modules.waist.restore();
      modules.pelvicBend?.restore();
      modules.hips.restore();
      modules.twist?.restore();
      if (capture) edit.diff();
      preview = quick;
    }
    modules.knees.update();
    modules.arms.update(quick);
    modules.support.update();
    const held = changed && frame && poses.find(frame);
    if (changed && quick) {
      modules.twist?.blendBridge();
      edit.apply();
    } else if (changed && (sample || held)) {
      // Retain the exact bridge blend, contact, shading and garment response.
      modules.twist.blendBridge();
      const cached = sample || held;
      (sample ? motion : poses).apply(cached);
      normals.update(cached.turns, cached.bend, !!sample);
    } else if (changed) {
      bake?.begin();
      modules.twist?.update();
      modules.hips.update();
      modules.pelvicBend?.update();
      modules.waist.update();
      modules.trunk.update();
      modules.thighs?.update();
      modules.flexion.update();
      modules.glute?.update();
      if (normals) {
        const turns = frames.map(f => Math.max(f.turn, f.fold)), bend = modules.pelvicBend?.report.load;
        if (frame) poses.store(frame,turns,bend,modules);
        bake?.end(turns, bend);
        normals.update(turns, bend);
      }
    }
    if (!modules.pelvicBend) modules.neck.update();
    if (changed && !quick) edit?.remember();
    if (changed) modules.nape?.update(quick);
    if (drape) drape.update();
  }
  function setEnabled(value) {
    if (enabled === !!value) return;
    enabled = !!value;
    modules.nape?.restore();
    if (preview) edit.restore();
    preview = false;
    if (normals) normals.restore();
    motion?.restore();
    poses?.restore();
    for (const part of list.slice().reverse()) part.setEnabled(enabled);
    if (enabled) update();
    else if (drape) drape.restore();
    onChange?.();
  }
  if (!enabled) for (const part of list) part.setEnabled(false);
  return { version, update, setEnabled,
    get preview() { return preview; },
    playbackReady: motion?.ready,
    get poseCache() { return poses?.stats(); },
    get cachedFrame() { return motion?.applied?.frame ?? null; },
    get enabled() { return enabled; },
    get report() { return Object.fromEntries(Object.entries(modules).map(([id, part]) => [id, poses?.applied?.report[id] ?? part.report])); }
  };
}
