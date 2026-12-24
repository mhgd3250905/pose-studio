import assert from 'node:assert/strict';
import * as T from '../site/vendor/three.module.min.js';
import {shoulderParts} from '../site/felt04/mannequin.js';
import {createRig,weights} from '../site/felt04/articulation.js';
import {hipPoses,floorFit,seatTravel} from '../site/felt04/hips.js';
import {makeSlices} from '../site/felt04/mannequin-field.js';

const rig=createRig(),parts=shoulderParts(true);
const twist=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),1.1);
const raised=new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),-1.5);
const travel=q=>seatTravel(q,new T.Vector3());
assert.ok(travel(twist).length()<1e-6);
assert.ok(travel(raised).z>0&&travel(raised).y<0);
assert.ok(travel(raised).distanceTo(travel(raised.clone().multiply(twist)))<1e-6);
assert.deepEqual(parts.map(g=>g.userData.part),['core','arm','arm','leg','leg']);
for(const [i,g] of parts.entries()){
  if(g.userData.part==='arm')continue;
  const p=g.attributes.position,tri=g.index.array,edges=new Map();
  for(let k=0;k<tri.length;k++){
    const a=tri[k],b=tri[k+(k%3===2?-2:1)];
    const key=p.count*Math.min(a,b)+Math.max(a,b);
    edges.set(key,(edges.get(key)||0)+1);
  }
  for(const v of edges.values())assert.equal(v,2,'Open edge');
  assert.equal(p.count-edges.size+tri.length/3,2,'Detached component');
  weights(rig,g);
  const {joints04:j,blend04:w}=g.attributes;
  if(i===0){
    for(const id of new Set(j.array))assert.doesNotMatch(rig.joints[id].id,/Thigh|Shin|Foot|Toe/);
  }else{
    const side=rig.sides[4-i];
    const allowed=[side.thigh,side.knee,side.heel,side.toe].map(b=>b.index);
    for(const id of new Set(j.array))assert.ok(allowed.includes(id));
    for(let k=0;k<p.count;k++){
      assert.ok(side.sign*p.getX(k)>0);
      if(p.getY(k)<660)continue;
      assert.equal(j.getX(k),side.thigh.index);
      assert.equal(w.getX(k)+w.getY(k),0);
    }
  }
}
const {x,y,z}=rig.byName.leftThigh.rest;
for(const part of ['core','leg']){
  const field=makeSlices(part);
  for(let dy=-48;dy<=48;dy+=4){
    const slice=field(y+dy);
    for(let dx=-48;dx<=48;dx+=4)for(let dz=-48;dz<=48;dz+=4){
      if(dx*dx+dy*dy+dz*dz<=48**2)assert.ok(slice(x+dx,z+dz)<0,part);
    }
  }
}
const fit=floorFit(rig,{children:parts.map(geometry=>({geometry}))});
for(const [name,,pose] of hipPoses){
  for(const j of rig.joints)j.bone.rotation.set(...(pose[j.id]||[0,0,0]).map(d=>d*Math.PI/180));
  rig.update();fit();
  const levels=[0,3,4].map(i=>{
    const {position:p,joints04:j,blend04:w}=parts[i].attributes;
    let low=Infinity;
    const point=new T.Vector3();
    for(let k=0;k<p.count;k++){
      if(p.getY(k)>985)continue;
      const a=w.getX(k),b=w.getY(k);
      if(Math.max(1-a-b,a,b)<.9999)continue;
      const bone=rig.joints[a>.99?j.getY(k):b>.99?j.getZ(k):j.getX(k)];
      point.fromBufferAttribute(p,k).sub(bone.rest).applyQuaternion(rig.rotations[bone.index]);
      low=Math.min(low,point.y+1000*bone.world.y);
    }
    return low;
  });
  console.log(name,'floor distances (mm)',levels.map(n=>n.toFixed(2)));
  assert.ok(Math.abs(Math.min(...levels))<1);
  if(name==='横叉')assert.ok(levels.every(n=>Math.abs(n)<1));
  if(name==='深蹲'||name==='站姿'){
    for(const {heel} of rig.sides){
      const up=new T.Vector3(0,1,0).applyQuaternion(rig.rotations[heel.index]);
      assert.ok(up.y>.99999);
    }
    assert.ok(levels.slice(1).every(n=>Math.abs(n)<1));
  }
}
console.log('Hip mesh, weights, overlap and pose checks passed.');
