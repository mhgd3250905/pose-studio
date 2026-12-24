import assert from 'node:assert/strict';
import {segments} from '../site/felt04/segments.js';
import {createRig,weights} from '../site/felt04/articulation.js';
import {jointLight} from '../site/felt04/joint-light.js';
import {floorFit,hipPoses,hipFlexion} from '../site/felt04/hips.js';
import {segmentSlices} from '../site/felt04/mannequin-field.js';

const rig=createRig(),forms=segments(),mark=jointLight(rig,{});
assert.equal(forms.length,9);
const used=new Set(),pieces=new Map();
for(const g of forms){
  const {bone,part}=g.userData;
  const p=g.attributes.position,tri=g.index.array,edges=new Map();
  for(let i=0;i<tri.length;i++){
    const a=tri[i],b=tri[i+(i%3===2?-2:1)];
    const key=p.count*Math.min(a,b)+Math.max(a,b);
    edges.set(key,(edges.get(key)||0)+(a<b?1:-1));
  }
  for(const value of edges.values())assert.equal(value,0,'Unpaired or flipped edge in '+bone);
  assert.equal(p.count-edges.size+tri.length/3,2,'Surface topology of '+bone);
  weights(rig,g);mark(g);
  for(const attr of Object.values(g.attributes))assert.ok(attr.array.every(Number.isFinite),bone);
  const owner=new Set(),ids=g.attributes.joints04.array,w=g.attributes.blend04.array;
  for(let i=0;i<p.count;i++){
    const b=w[2*i],c=w[2*i+1];
    assert.ok(b>=0&&c>=0&&b+c<=1.000001);
    if(1-b-c>1e-5)owner.add(ids[3*i]);
    if(b>1e-5)owner.add(ids[3*i+1]);
    if(c>1e-5)owner.add(ids[3*i+2]);
  }
  for(const id of owner)used.add(id);
  const names=new Set(Array.from(owner,id=>rig.joints[id].id));
  if(bone){
    const side=bone.startsWith('left')?'left':'right';
    const expected=new Set([bone]);
    if(bone===side+'Forearm'){
      expected.add(side+'Hand');
      for(let k=0;k<5;k++)for(let l=0;l<3;l++)expected.add(side+'Digit'+k+l);
    }else if(bone===side+'Shin'){
      expected.add(side+'Foot');expected.add(side+'Toe');
    }
    assert.deepEqual(names,expected,bone);
    assert.ok(!pieces.has(bone));
    pieces.set(bone,g);
  }else{
    assert.equal(part,'core');
    assert.deepEqual(names,new Set(['pelvis','waist','chest','leftCollar','rightCollar','neck','head']));
  }
}
assert.equal(used.size,51);
const trunk=segmentSlices('trunk'),thigh=segmentSlices('thigh');
for(const y of [845,865,895,915]){
  assert.ok(trunk(y)(85,67)>0,'Anterior socket must recede');
  assert.ok(thigh(y)(85,67)<0,'Front plane must move with leg');
}
const fit=floorFit(rig,{children:forms.map(geometry=>({geometry}))});
for(const [name,,pose] of hipPoses){
  for(const j of rig.joints)j.bone.rotation.set(...(pose[j.id]||[0,0,0]).map(d=>d*Math.PI/180));
  rig.update();fit();
  for(const side of rig.sides){
    const flex=hipFlexion(side.thigh.bone.quaternion);
    if(name==='深蹲')assert.ok(flex>.99);
    if(['站姿','侧抬腿','横叉'].includes(name))assert.equal(flex,0);
  }
  assert.ok(rig.byName.pelvis.world.y>.095&&rig.byName.pelvis.world.y<.94,name);
}
console.log('9 closed meshes, 51 active joints, continuous neck, hands, feet and anterior hip coverage passed.');
