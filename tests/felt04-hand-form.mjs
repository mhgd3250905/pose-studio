import assert from 'node:assert/strict';
import {form} from '../site/felt04/hand-form.js';

// Detect clipped fingertips, accidental bridges and ambiguous grid crossings.
for(const pose of ['upper','ease','spread','curl']){
  const geometry=form(pose==='upper'?'upper':'lower',pose);
  const index=geometry.index.array,points=geometry.attributes.position;
  const edges=new Map();
  let longest=0;
  for(let j=0;j<index.length;j++){
    const u=index[j],v=index[j%3===2?j-2:j+1];
    const key=Math.min(u,v)*points.count+Math.max(u,v);
    edges.set(key,(edges.get(key)||0)+1);
    longest=Math.max(longest,Math.hypot(points.getX(u)-points.getX(v),
      points.getY(u)-points.getY(v),points.getZ(u)-points.getZ(v)));
  }
  assert.ok(longest<4,pose+' has a stretched edge');
  assert.ok([...edges.values()].every(n=>n===2),pose+' has an open or shared edge');
  assert.equal(points.count-edges.size+index.length/3,2,pose+' topology changed');
  console.log(pose,points.count,'vertices');
}
