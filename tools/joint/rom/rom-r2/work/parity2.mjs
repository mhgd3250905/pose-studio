import * as P0 from '../../rom-r1/rom.mjs';
import * as N from '../site/rom.js';
const T3=P0.T; let md=0, me=0;
for (let k=0;k<5000;k++){ const e=[(Math.random()*2-1)*179,(Math.random()*2-1)*89,(Math.random()*2-1)*179]; const q=N.eulerToQ(e);
 const t=new T3.Quaternion().setFromEuler(new T3.Euler(...e.map(x=>x*Math.PI/180),'XYZ')); md=Math.max(md,Math.abs(q.x-t.x)+Math.abs(q.y-t.y)+Math.abs(q.z-t.z)+Math.abs(q.w-t.w));
 const ee=N.qToEuler(q); const q2=N.eulerToQ(ee); me=Math.max(me,N.qangle(q,q2)); }
console.log('eulerToQ vs three', md, 'roundtrip deg', me);
// scapula small angles
let mx=0; for(let k=0;k<3000;k++){ const e=[(Math.random()*2-1)*40,(Math.random()*2-1)*40,(Math.random()*2-1)*40]; const q=N.eulerToQ(e); const t=new T3.Quaternion(q.x,q.y,q.z,q.w);
 const a=P0.measure('leftScapula',t).worst, b=N.measureJoint('leftScapula',{leftScapula:q},N.makeTable()).worst; mx=Math.max(mx,Math.abs(a-b)); }
console.log('scap small parity', mx);
