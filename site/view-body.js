// Read-only Next 03 player. The snapshot contains solved local rotations,
// so no base animation, editor state or IK solver is needed here.
import { GLTFLoader } from 'three/addons/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/meshopt_decoder.module.js';
import { prepareWardrobe } from './wardrobe.js';
import { HAIR_STYLE_IDS } from './hair-catalog.js';
import { installWristFix } from './wristfix-r3.js';
import { installJointFix } from './jointfix.js';
import { applyToon } from './toon-r6.js';
import { createTissue } from './tissue.js';
import { glideValue } from './scapula03.js';
import * as Fingers from './finger-rig.js';

const sides = ['left', 'right'];
const parents = { spineLower: 'pelvis', spineUpper: 'spineLower', torso: 'spineUpper', neck: 'torso', head: 'neck' };
for (const s of sides) {
  parents[s+'Scapula'] = 'torso';
  parents[s+'UpperArm'] = s+'Scapula';
  parents[s+'Forearm'] = s+'UpperArm';
  parents[s+'Hand'] = s+'Forearm';
  parents[s+'Thigh'] = 'pelvis';
  parents[s+'Shin'] = s+'Thigh';
  parents[s+'Foot'] = s+'Shin';
  parents[s+'Toe'] = s+'Foot';
}
const joints = ['pelvis', ...Object.keys(parents)];

// The GLB stores most bones as siblings. Attach in bind space, including
// the helper bones driven by the wrist and joint render hooks.
function bindSkeleton(root, bones) {
  const attach = (child, parent) => bones[parent].attach(bones[child]);
  for (const [child, parent] of Object.entries(parents)) attach(child, parent);
  for (const s of sides) {
    attach(s+'Patella', s+'Shin');
    for (const [prefix, parent] of [[s+'ForearmTwist', s+'Forearm'], [s+'WristBend', s+'Forearm'],
      [s+'ShoulderBlend', s+'Scapula'], [s+'HipBlend', 'pelvis']]) {
      for (let i = 1; bones[prefix+i]; i++) attach(prefix+i, parent);
    }
  }
  for (const bone of Object.values(bones)) bone.quaternion.identity();
  root.updateMatrixWorld(true);
}

function bindHands(mesh, bones) {
  const rig = Fingers.createFingerRig(mesh, bones);
  const layers = [mesh, ...mesh.children.filter(o => o.userData.__outline && o.geometry === mesh.geometry)];
  const targets = sides.flatMap(side => ['relaxed', 'support', 'fist'].map(preset => ({
    side, preset, index: mesh.morphTargetDictionary[side+'Hand'+preset[0].toUpperCase()+preset.slice(1)],
  })));
  return ({ hands, fingers }) => {
    const angles = {};
    for (const side of sides) {
      angles[side] = fingers?.[side] ?? Fingers.poses[hands?.[side] ?? 'open'];
      rig.apply(side, angles[side]);
    }
    for (const { side, preset, index } of targets) {
      const weight = Fingers.correction(angles[side], preset);
      for (const layer of layers) layer.morphTargetInfluences[index] = weight;
    }
  };
}

export async function createViewBody({ scene, renderer, camera, grid, floor, look }) {
  const style = look.hair.style;
  if (!HAIR_STYLE_IDS.includes(style) || !look.wardrobe) throw new Error('缺少有效的人物造型');
  const hairAsset = style === 'none' ? null : new URL(`./hair/${style}.glb`, import.meta.url).href;
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const apparel = await prepareWardrobe({ loader, nextBody: 'next3', fixedOutfit: look.wardrobe });
  const { scene: root, parser: { json } } = apparel.body;
  if (json.extras?.nextBody?.version !== 3) throw new Error('展示人体版本不匹配');
  const bones = Object.create(null), skinned = [];
  // Never upload the padded morph targets before jointfix compacts them.
  root.visible = false;
  scene.add(root);
  root.updateMatrixWorld(true);
  root.traverse(o => {
    if (o.isBone) bones[o.name] = o;
    if (o.isSkinnedMesh) { o.frustumCulled = false; skinned.push(o); }
  });
  bindSkeleton(root, bones);
  let tissue;
  const wrist = installWristFix({ bones, renderer });
  const joint = installJointFix({ bones, renderer, skinned, json, meshCorrectives: apparel.meshCorrectives,
    afterPose: () => tissue?.update() });
  if (!wrist || !joint) throw new Error('人体关节数据不匹配');
  const toon = applyToon({ scene, root, bones, skinned, grid, floor, renderer, camera, hairAsset });
  toon.setWardrobeColors(apparel.colors);
  await Promise.all([toon.hairReady, toon.outlineReady]);
  if (toon.outlineMode() !== 'ss') throw new Error('展示画风未能加载');
  toon.setHair(look.hair);
  if (hairAsset && !toon.hairInfo?.meshes.length) throw new Error('展示发型不匹配');
  if (floor) floor.userData.light = [floor.material.color.getHex(), floor.material.opacity];
  toon.setArtStyle(look.art);
  toon.setFaceExpr(look.face);

  // Next 03 primitive 2 contains both hands. Bind before tissue snapshots
  // the rest mesh, and apply garment coverage only after both are ready.
  const applyHands = bindHands(skinned[2], bones);
  root.updateMatrixWorld(true);
  tissue = createTissue({ version: 3, bones, skinned });
  apparel.applyCoverage();
  root.visible = true;

  function apply(frame) {
    bones.pelvis.position.fromArray(frame.p);
    for (const id of joints) bones[id].quaternion.fromArray(frame.q[id]).normalize();
    bones.torso.userData.scapula03 = glideValue(frame.scapula03);
    joint.updateScapula();
    applyHands(frame);
    toon.setFaceExpr(frame.face ?? look.face);
    root.updateMatrixWorld(true);
  }
  return { root, bones, skinned, toon, apply };
}
