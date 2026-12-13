// node tests/tissue-static.mjs — repeat live poses, then change clothes, edit and export.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { makeRig } from '../tools/bake-tissue.mjs';

const dir = new URL('../site/anim/',import.meta.url);
const frames = fs.readdirSync(dir).filter(f=>/^(?:bboy|base)-.*-v3r3\.json$/.test(f)).map(name=>
  JSON.parse(fs.readFileSync(new URL(name,dir),'utf8')).frames[0]);
assert.equal(frames.length,10);
let source = null;
const {pose,bones,fix,tissue,skinned,wardrobe} = await makeRig({outfit:true,staticPose:()=>source});
function snapshot() {
  const hash = createHash('sha256');
  for (const mesh of skinned) {
    for (const attr of ['position','normal','toonN','dqsW']) {
      const data = mesh.geometry.attributes[attr];
      if (data) hash.update(data.array);
    }
  }
  return hash.digest('hex');
}
const timings = [], original = [];
for (let run=0;run<3;run++) {
  let total = 0;
  for (const [i,frame] of frames.entries()) {
    source = frame;
    const start = performance.now();
    pose(frame);
    total += performance.now()-start;
    assert.equal(tissue.poseCache.active,run>0);
    const result = {hash:snapshot(),report:tissue.report};
    if (run===0) original.push(structuredClone(result));
    else assert.deepEqual(result,original[i]);
  }
  timings.push(+(total/frames.length).toFixed(1));
}
const {hits,misses,size,bytes} = tissue.poseCache;
assert.equal(hits,20);
assert.equal(misses,10);
assert.equal(size,10);
assert.ok(bytes<5*1024*1024);
console.log('Static poses CPU ms/pose',timings,{hits,misses,size,bytes});

// A real change of the shirt and leg meshes must not retain or overwrite their buffers.
globalThis.location = new URL('http://localhost/?clean=1');
globalThis.window = new EventTarget();
globalThis.fetch = async url=>new Response(fs.readFileSync(new URL(url)));
const sit = frames.find(fr=>Math.abs(fr.q.leftShin[0])>.6);
assert.ok(sit);
pose(source=sit);
for (const outfit of ['flow-sprint','flow-warmup','flow-03']) {
  await wardrobe.applyLook(outfit);
  fix.update();
  assert.equal(tissue.poseCache.active,true);
  const cached = snapshot();
  source = null; // export of the same pose
  fix.update();
  assert.equal(tissue.poseCache.active,false);
  assert.equal(snapshot(),cached);
  pose(source=frames[0]);
  pose(source=sit);
}
const before = snapshot();
bones.leftThigh.quaternion.x += 1e-9;
fix.update();
assert.equal(tissue.poseCache.active,false);
pose(source=sit);
assert.equal(tissue.poseCache.active,true);
assert.equal(snapshot(),before);
tissue.setEnabled(false);
assert.equal(tissue.poseCache.active,false);
tissue.setEnabled(true);
assert.equal(snapshot(),before);
console.log('Static pose cache, edited joints, outfit swaps and full-quality restores OK');
