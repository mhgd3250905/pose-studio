// node tests/mocap-leg-clearance.mjs
import assert from 'node:assert/strict';
import {Vector3} from '../site/vendor/three.module.min.js';
import {makeTable, setBoneAxes} from '../site/rom.js';
import {createFelt04Kinematics} from '../site/felt04-character.js';
import {legSample,separateLegs} from '../site/mocap-leg-clearance.js';

const k=createFelt04Kinematics();
setBoneAxes(k.boneAxes);
const table=makeTable({prof:'guard'});
k.proxyRoot.updateWorldMatrix(true,true);
assert.equal(legSample(k.proxyBones).depth,0);
const pose={leftThigh:[0,0,0],rightThigh:[0,0,0],leftShin:[0,0,0],rightShin:[0,0,0],leftHand:[10,0,0]};
const limb={hip:new Vector3(),points:Array.from({length:10},()=>({x:0,y:-.3,z:.42,r:.045}))};
for(const free of [null,'left','right']){
  const rows=Array.from({length:4},()=>({axis:new Vector3(0,1,0),left:limb,right:limb,depth:.09,free}));
  const frames=rows.map(()=>({pose:structuredClone(pose)}));
  const result=separateLegs(rows,frames,table,30);
  if(!free){
    assert.deepEqual(result.remainingFrames,[0,1,2,3]);
    assert.equal(result.adjustedFrames,0);
    assert.deepEqual(frames[0].pose,pose);
    continue;
  }
  assert.equal(result.adjustedFrames,4);
  assert.ok(result.peakAfterMm<5);
  const hip=free+'Thigh';
  const signs=frames.map(f=>Math.sign(f.pose[hip][1]));
  assert.equal(new Set(signs).size,1);
  assert.notEqual(signs[0],0);
  for(const f of frames)assert.deepEqual({...f.pose,[hip]:pose[hip]},pose);
}
console.log('04 leg clearance protects planted legs and only turns the free hip');
