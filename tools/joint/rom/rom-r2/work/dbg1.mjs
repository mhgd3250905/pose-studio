import fs from 'node:fs'; import * as N from '../site/rom.js'; const T=N.makeTable();
const fr=JSON.parse(fs.readFileSync('../site/anim/bboy-airchair-a-v3r3.json')).frames[0]; const P={}; for (const [k,v] of Object.entries(fr.q)) P[k]={x:v[0],y:v[1],z:v[2],w:v[3]};
const r=N.clampPose(P,T); const Q=r.P;
for (const id of ['leftForearm','leftHand','leftUpperArm']) { const e=N.qToEuler(Q[id]); const m=N.measureJoint(id,Q,T); console.log(id, e.map(x=>x.toFixed(2)), 'worst',m.worst, JSON.stringify(m.v), [0,1,2].map(i=>N.axisRange(id,e,i,Q,T).map(x=>x.toFixed(2)))); }
