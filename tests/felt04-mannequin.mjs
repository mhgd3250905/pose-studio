import assert from 'node:assert/strict';
import {mannequinGeometry} from '../site/felt04/mannequin.js';
import {makeSlices} from '../site/felt04/mannequin-field.js';
import {createRig,weights} from '../site/felt04/articulation.js';
const g=mannequinGeometry(),p=g.attributes.position,idx=g.index.array;
g.computeBoundingBox();
assert.ok(Math.abs(g.boundingBox.min.y)<.1,'Soles rest on the floor');
assert.ok(Math.abs(g.boundingBox.max.y-1777)<.2,'Crown height');
assert.ok(Math.abs(g.boundingBox.max.x+g.boundingBox.min.x)<.1,'Symmetric reach');
const edges=new Map();
for(let j=0;j<idx.length;j++){
  const a=idx[j],b=idx[j+(j%3===2?-2:1)];
  const key=p.count*Math.min(a,b)+Math.max(a,b);
  edges.set(key,(edges.get(key)||0)+1);
}
for(const value of edges.values())assert.equal(value,2,'Open or shared edge');
assert.equal(p.count-edges.size+idx.length/3,2,'Unexpected tunnel or detached piece');
for(const attr of Object.values(g.attributes))assert.ok(attr.array.every(Number.isFinite));
// The old thigh relief stopped at 814 mm, leaving a 1.6 mm ledge.
const slice=makeSlices();
for(const x of [65,90,115]){
  const before=slice(813.99),after=slice(814.01);
  for(let z=65;z<110;z++)assert.ok(Math.abs(before(x,z)-after(x,z))<.03);
}
const rig=createRig();
weights(rig,g);
const {joints04,blend04}=g.attributes;
for(let i=0;i<p.count;i++){
  const a=blend04.getX(i),b=blend04.getY(i);
  assert.ok(a>=0&&b>=0&&a+b<=1.000001);
}
const used=new Set(joints04.array);
assert.equal(used.size,rig.joints.length);
for(const j of rig.joints)assert.ok(used.has(j.index),j.id);
for(const q of rig.duals)assert.ok(q.length()<.0001);
console.log('Mannequin',p.count,'vertices',idx.length/3,'faces. Closed edges and Euler check passed.');
