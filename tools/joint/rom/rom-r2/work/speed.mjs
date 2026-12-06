import * as N from '../site/rom.js'; const T=N.makeTable();
const P={leftUpperArm:N.eulerToQ([20,-40,30]),leftScapula:N.eulerToQ([0,0,10]),leftShin:N.eulerToQ([60,0,0]),leftThigh:N.eulerToQ([-70,10,20])};
for (const id of ['leftUpperArm','leftShin','leftThigh','leftScapula','leftHand','neck']) { const e=N.qToEuler(P[id]||{x:0,y:0,z:0,w:1}); const t=process.hrtime.bigint(); let r; for(let k=0;k<20;k++) r=[0,1,2].map(i=>N.axisRange(id,e,i,P,T)); console.log(id, (Number(process.hrtime.bigint()-t)/20e6).toFixed(2)+'ms', JSON.stringify(r.map(x=>x.map(v=>+v.toFixed(1))))); }
