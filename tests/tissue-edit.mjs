// node tests/tissue-edit.mjs — real Next 03 skin and clothes, without WebGL.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { makeRig } from '../tools/bake-tissue.mjs';

const read = id => JSON.parse(fs.readFileSync(new URL('../site/anim/'+id+'-v3r3.json',import.meta.url),'utf8')).frames[0];
const sit = read('base-sit'), chair = read('bboy-airchair-a'), stand = read('bboy-stand'), neutral = read('base-tpose');
let drag = false, source = null;
const rig = await makeRig({outfit:true,interactive:()=>drag,staticPose:()=>source});
const control = await makeRig({outfit:true});
const {pose,fix,tissue} = rig;
function snapshot({skinned}) {
  const hashes = {};
  for (const [i,mesh] of skinned.entries()) {
    const hash = createHash('sha256');
    for (const id of ['position','normal','toonN','dqsW','skinIndex','skinWeight']) {
      const attr = mesh.geometry.attributes[id];
      if (attr) hash.update(attr.array);
    }
    hashes[i+' '+mesh.name] = hash.digest('hex');
  }
  return hashes;
}
function verify(frame) {
  assert.equal(tissue.preview,false);
  control.pose(frame);
  assert.deepEqual(snapshot(rig),snapshot(control));
  assert.deepEqual(tissue.report,control.tissue.report);
}
const timings = [];
for (const [base,id,angle] of [[sit,'leftThigh',-.54],[chair,'leftUpperArm',.64],
    [stand,'torso',.26],[chair,'head',-.30],[sit,'leftShin',.84]]) {
  pose(base);
  drag = true;
  const frame = structuredClone(base);
  const start = rig.bones[id].quaternion.clone(), step = start.clone();
  const ms = [];
  for (let k=1;k<=24;k++) {
    frame.q[id] = step.setFromAxisAngle({x:1,y:0,z:0},angle*k/24).premultiply(start).toArray();
    const t = performance.now();
    pose(frame);
    ms.push(performance.now()-t);
    assert.equal(tissue.preview,true);
  }
  ms.sort((a,b)=>a-b);
  timings.push([id,+ms[12].toFixed(2),+ms[22].toFixed(2)]);
  for (const mesh of rig.skinned) {
    for (const key of ['position','normal','toonN','dqsW']) {
      const attr = mesh.geometry.attributes[key];
      if (attr) assert.ok(attr.array.every(Number.isFinite),mesh.name+' '+key);
    }
  }
  const last = snapshot(rig);
  fix.update();
  assert.deepEqual(snapshot(rig),last);
  // A release may happen without a final pointermove. The bones are unchanged.
  drag = false;
  fix.update();
  verify(frame);
}
console.log('Next 03 edit CPU ms/frame [joint, median, p95]',timings);

// Start from a cached pose, leave it, then come back during the same drag.
pose(source=sit);
pose(source=stand);
pose(source=sit);
assert.equal(tissue.poseCache.active,true);
const initial = snapshot(rig), {hits,misses} = tissue.poseCache;
drag = true;
fix.update();
assert.equal(tissue.preview,false,'a click without motion should keep the solved pose');
assert.equal(tissue.poseCache.active,true);
pose(chair);
pose(sit);
assert.equal(tissue.poseCache.active,false);
assert.equal(tissue.poseCache.hits,hits);
assert.equal(tissue.poseCache.misses,misses);
assert.deepEqual(snapshot(rig),initial);
drag = false;
fix.update();
assert.equal(tissue.poseCache.active,true);
assert.deepEqual(snapshot(rig),initial);

// A CPU/export sample or disable must unwind the transient correction.
source = null;
drag = true;
pose(chair);
tissue.setEnabled(false);
assert.equal(tissue.preview,false);
drag = false;
tissue.setEnabled(true);
verify(chair);

// Both rigs receive fresh garments. The preview must never retain old buffers.
globalThis.location = new URL('http://localhost/?clean=1');
globalThis.window = new EventTarget();
globalThis.fetch = async url=>new Response(fs.readFileSync(new URL(url)));
drag = true;
pose(sit);
for (const r of [rig,control]) await r.wardrobe.applyLook('flow-sprint');
fix.update();
assert.equal(tissue.preview,true);
assert.ok(rig.skinned.some(m=>m.userData.wardrobe?.id==='loose-shorts'));
drag = false;
fix.update();
verify(sit);

const sample = 39;
const live = await makeRig({interactive:()=>drag,playback:()=>sample});
assert.equal(await live.tissue.playbackReady,true);
live.pose(sample);
const cached = snapshot(live);
drag = true;
live.pose(neutral);
assert.equal(live.tissue.cachedFrame,null);
live.pose(sample);
assert.equal(live.tissue.preview,true);
drag = false;
live.fix.update();
assert.equal(live.tissue.cachedFrame,sample);
assert.deepEqual(snapshot(live),cached);
console.log('Next 03 edit, unchanged release, static/playback caches, outfits and disable/restore OK');

// DQS reuse is exact when an existing matrix is changed in place or the
// skeleton is swapped between two CPU probes, without an intervening frame.
const mesh = rig.skinned[1], skeleton = mesh.skeleton;
const {dqsW,skinIndex,skinWeight} = mesh.geometry.attributes;
for (const find of [b=>b.userData.spineTwistProxy,b=>b.name==='leftHipBlend2']) {
  const index = skeleton.bones.findIndex(find);
  assert.ok(index>=0);
  const id = dqsW.array.findIndex((_,i)=>dqsW.getX(i)>.05 &&
    [0,1,2,3].some(k=>skinIndex.getComponent(i,k)===index && skinWeight.getComponent(i,k)>.1));
  assert.ok(id>=0);
  const readPoint = m=>m.getVertexPosition(id,rig.bones.pelvis.position.clone()).toArray();
  const check = () => {
    const fresh = mesh.clone(false);
    fix.cpuPatch(fresh);
    assert.deepEqual(readPoint(mesh),readPoint(fresh));
  };
  const original = readPoint(mesh);
  for (const matrix of [skeleton.bones[index].matrixWorld,skeleton.boneInverses[index]]) {
    const saved = matrix.elements[12];
    matrix.elements[12] += .1;
    check();
    assert.notDeepEqual(readPoint(mesh),original);
    matrix.elements[12] = saved;
    assert.deepEqual(readPoint(mesh),original);
  }
  mesh.skeleton = live.skinned[1].skeleton;
  check();
  mesh.skeleton = skeleton;
  assert.deepEqual(readPoint(mesh),original);
}
console.log('CPU skinning tracks helper, proxy, inverse and skeleton changes');
