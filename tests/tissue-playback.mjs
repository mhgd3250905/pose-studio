// node tests/tissue-playback.mjs — real body, clothes, skinning and solver. No WebGL.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { makeRig } from '../tools/bake-tissue.mjs';
import { CLIP, SCALE, readClip } from '../site/tissue-playback.js';

let frame = null, requests = 0;
const source = fs.readFileSync(CLIP);
const fetchNative = globalThis.fetch;
globalThis.fetch = async url => {
  assert.equal(url.href,CLIP.href);
  requests++;
  return new Response(source);
};
const rig = await makeRig({outfit:true,playback:()=>frame});
const {tissue,skinned,geometry,fix,bones,pose,frames} = rig;
assert.equal(await tissue.playbackReady,true);
globalThis.fetch = fetchNative;
assert.equal(requests,1);
assert.ok(skinned.some(m=>m.userData.wardrobe?.slot==='top'));
assert.ok(skinned.some(m=>m.userData.wardrobe?.slot==='bottom'));
const bytes = new Uint8Array(gunzipSync(source)).buffer;
const count = geometry.attributes.position.count;
assert.throws(()=>readClip(bytes,rig.hash^1,count),/body/);
assert.throws(()=>readClip(bytes.slice(0,bytes.byteLength-10),rig.hash,count));

const start = performance.now();
for (let i=0;i<frames.length;i++) {
  pose(frame=i);
  assert.equal(tissue.cachedFrame,i);
}
console.log('Next 03 cached pose CPU ms/frame',((performance.now()-start)/frames.length).toFixed(2));

const visible = new Set(geometry.index.array.subarray(0,geometry.drawRange.count));
const attrs = skinned.map(m=>m.geometry.attributes.position.array);
let maxDelta = 0, maxNormal = 0;
for (const i of [0,39,83,146,161,7]) {
  frame = null;
  pose(i);
  const full = attrs.map(a=>a.slice()), normal = geometry.attributes.normal.array, original = normal.slice();
  const dqs = geometry.attributes.dqsW.array.slice();
  frame = i;
  fix.update();
  assert.equal(tissue.cachedFrame,i);
  for (const [m,array] of attrs.entries()) for (let k=0;k<array.length;k++)
    maxDelta = Math.max(maxDelta,Math.abs(full[m][k]-array[k]));
  for (const id of visible) {
    const k = id*3;
    maxNormal = Math.max(maxNormal,Math.hypot(normal[k]-original[k],normal[k+1]-original[k+1],normal[k+2]-original[k+2]));
  }
  assert.deepEqual(geometry.attributes.dqsW.array,dqs);
  // Pausing and exporting can request this very same frame at full accuracy.
  frame = null;
  fix.update();
  assert.equal(tissue.cachedFrame,null);
  for (const [m,array] of attrs.entries()) assert.deepEqual(array,full[m]);
  assert.deepEqual(normal,original);
}
assert.ok(maxDelta<=.5/SCALE+1e-6,'position error '+maxDelta);
assert.ok(maxNormal<.015,'visible normal error '+maxNormal);
pose(frame=62);
bones.leftThigh.quaternion.identity();
fix.update();
assert.equal(tissue.cachedFrame,null,'manually edited pose used a stale sample');
pose(frame);
assert.equal(tissue.cachedFrame,frame);
tissue.setEnabled(false);
assert.equal(tissue.cachedFrame,null);
tissue.setEnabled(true);
assert.equal(tissue.cachedFrame,frame);
console.log('Next 03 playback OK',{frames:frames.length,maxDelta,maxNormal});
