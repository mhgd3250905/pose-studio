import assert from 'node:assert/strict';
import {shoulderParts} from '../site/felt04/mannequin.js';
import {createRig,weights} from '../site/felt04/articulation.js';
import {makeSlices} from '../site/felt04/mannequin-field.js';

const rig=createRig();
const parts=shoulderParts();
assert.equal(parts.length,3);
for(const [i,g] of parts.entries()){
  const p=g.attributes.position,tri=g.index.array;
  const edges=new Map();
  for(let k=0;k<tri.length;k++){
    const a=tri[k],b=tri[k+(k%3===2?-2:1)];
    const key=p.count*Math.min(a,b)+Math.max(a,b);
    edges.set(key,(edges.get(key)||0)+1);
  }
  for(const v of edges.values())assert.equal(v,2,'Shoulder part has an open edge');
  assert.equal(p.count-edges.size+tri.length/3,2,'Unexpected hole or disconnected piece');
  weights(rig,g);
  const {joints04:j,blend04:w}=g.attributes;
  if(i===0){
    for(const id of new Set(j.array)){
      assert.doesNotMatch(rig.joints[id].id,/UpperArm|Forearm|Hand|Digit/);
    }
  }else{
    const side=rig.sides[2-i];
    for(let k=0;k<p.count;k++){
      assert.ok(side.sign*p.getX(k)>0);
      if(p.getY(k)<1200)continue;
      assert.equal(j.getX(k),side.upper.index);
      assert.equal(w.getX(k),0);
      assert.equal(w.getY(k),0);
    }
  }
  console.log(g.userData.part,p.count,'vertices, closed and independently bound');
}
// A finite core around the pivot must stay inside both parts even on rotation.
const {x,y,z}=rig.byName.leftUpperArm.rest;
for(const part of ['arm','torso']){
  const field=makeSlices(part);
  for(let dy=-14;dy<=14;dy+=2){
    const slice=field(y+dy);
    for(let dx=-14;dx<=14;dx+=2)for(let dz=-14;dz<=14;dz+=2){
      if(dx*dx+dy*dy+dz*dz<=14**2)assert.ok(slice(x+dx,z+dz)<0,part);
    }
  }
}
console.log('Shoulder overlap at rest and weight isolation passed.');
