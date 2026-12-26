// node tests/mocap-support.mjs
import assert from 'node:assert/strict';
import * as THREE from '../site/vendor/three.module.min.js';
import {createFelt04Kinematics} from '../site/felt04-character.js';
import {fitSupports} from '../site/mocap-support.js';

for (const side of ['left', 'right']) {
  const {proxyBones:bones, proxyRoot} = createFelt04Kinematics();
  // Include an off-origin rotated parent to catch world/local mixups.
  proxyRoot.position.set(.25,.2,-.13);
  proxyRoot.rotation.y = .45;
  proxyRoot.updateWorldMatrix(true,true);
  const ps = {mob:{bones,THREE}};
  const pos = id => bones[id].getWorldPosition(new THREE.Vector3());
  const rot = id => bones[id].getWorldQuaternion(new THREE.Quaternion());
  const ids = [side+'Hand', 'leftFoot', 'rightFoot'];
  const lengths = Object.entries(bones).map(([id,b]) => [id,b.position.length()]);
  const goals = ids.map(id => ({id, point:pos(id), rotation:rot(id), weight:1, pin:true}));
  goals[0].point.add(new THREE.Vector3(-.005,-.06,.035));
  fitSupports(ps,goals);
  for (const g of goals) {
    assert.ok(g.point.distanceTo(pos(g.id)) < .002, g.id+' contact drift');
    assert.ok(g.rotation.angleTo(rot(g.id)) < 1e-6, g.id+' orientation changed');
  }
  for (const [id,length] of lengths) {
    if (id !== 'pelvis') assert.ok(Math.abs(bones[id].position.length()-length)<1e-8, id+' stretched');
  }
}
console.log('04 hands and feet preserve world orientation and segment lengths');
