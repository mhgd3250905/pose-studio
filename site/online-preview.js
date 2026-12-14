import { Object3D, Vector3 } from 'three';
import { encodeFrame,rigNames } from './view-codec.js';

// A pose-only teaching preview. Sample a detached rig so the stage, playback
// position and undo history are unchanged even if a save fails.
const joints = ('pelvis spineLower spineUpper torso neck head leftUpperArm leftForearm leftHand ' +
  'rightUpperArm rightForearm rightHand leftThigh leftShin leftFoot rightThigh rightShin rightFoot').split(' ');
const tips = { head:[0,.2,0], leftFoot:[0,-.04,.12], rightFoot:[0,-.04,.12] };

function positions(bones) {
  const vec = new Vector3(), row = [];
  const append = p => row.push(Math.round(p.x*1000),Math.round(p.y*1000),Math.round(p.z*1000));
  for (const id of joints) append(vec.setFromMatrixPosition(bones[id].matrixWorld));
  for (const [id,tip] of Object.entries(tips)) append(vec.fromArray(tip).applyMatrix4(bones[id].matrixWorld));
  return row;
}

function resolved(bones,channels) {
  const q = {};
  for (const id of rigNames) if (bones[id]) q[id]=bones[id].quaternion.toArray();
  return encodeFrame({...channels,q,p:bones.pelvis.position.toArray()});
}

export function bakePreview(src,bones,sample,channels) {
  const frames = [], motion = [];
  for (let i=0; i<src.totalFrames; i++) {
    const f = Math.max(0,Math.min(1,(i-src.holdStartFrames)/(src.motionFrames-1)));
    sample(src.tStart+f*(src.tEnd-src.tStart));
    frames.push(positions(bones));
    motion.push(resolved(bones,channels()));
  }
  return {fps:src.fps,frames,motion};
}

export function capturePreview() {
  const { bones, agent } = window.__poseStudio;
  const src = window.__STUDIO_ONLINE__?.staticOnly ? null : agent.previewSource();
  if (src?.preview) return src.preview;
  if (!src) {
    bones.pelvis.updateWorldMatrix(true,true);
    return {fps:24,frames:[positions(bones)],motion:[resolved(bones,agent.viewChannels())]};
  }
  const count = src?.totalFrames ?? src?.frames?.length ?? 1;
  if (count > 3600) throw Error('在线预览最多支持 3600 帧，当前工程请先在本机备份');
  const copies = new Map();
  function copy(node) {
    if (!copies.has(node)) {
      const part = new Object3D();
      part.position.copy(node.position);
      part.quaternion.copy(node.quaternion);
      part.scale.copy(node.scale);
      copies.set(node, part);
      if (node !== bones.pelvis) copy(node.parent).add(part);
    }
    return copies.get(node);
  }
  for (const id of joints) copy(bones[id]);
  const rig = Object.fromEntries(Object.keys(bones).filter(id => copies.has(bones[id]))
    .map(id => [id,copies.get(bones[id])]));
  const frames = [], motion = [], channels=agent.viewChannels();
  for (const fr of src.frames) {
    rig.pelvis.position.fromArray(fr.p);
    for (const id of Object.keys(rig)) rig[id].quaternion.fromArray(fr.q[id] ?? [0,0,0,1]);
    rig.pelvis.updateMatrixWorld(true);
    frames.push(positions(rig));
    motion.push(encodeFrame({...channels,p:fr.p,q:fr.q,scapula03:fr.scapula03}));
  }
  return { fps:src.fps, frames, motion };
}

export function playbackSnapshot() {
  const {fps,motion} = capturePreview();
  const agent = window.__poseStudio.agent;
  // Untracked sequences use the author's current framing, even after orbiting.
  const camera = !window.__STUDIO_ONLINE__?.staticOnly && agent.previewSource()?.track ? null : agent.viewChannels().camera;
  const frames = camera ? motion.map(row=>[
    ...row.slice(0,-8), ...[...camera.p,...camera.t,camera.f].map(x=>Math.round(x*10000)),camera.o?1:0
  ]) : motion;
  const stage=document.getElementById('stage');
  const aspect=stage.clientWidth/stage.clientHeight;
  return {format:'next3-v1',fps,frames,aspect:Number.isFinite(aspect) && aspect>0 ? aspect : 1};
}
