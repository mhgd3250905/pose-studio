import fs from 'node:fs'; import * as N from '../site/rom.js'; const T=N.makeTable();
const j=JSON.parse(fs.readFileSync('../site/anim/flare-arm8legs-v3r3.json')); const agg={}; let any01=0, any05=0;
for (const fr of j.frames){ const P={}; for (const [k,v] of Object.entries(fr.q)) P[k]={x:v[0],y:v[1],z:v[2],w:v[3]}; const o=N.poseOver(P,T,0.1); if(o.length) any01++; if (N.poseOver(P,T,0.5).length) any05++; for(const x of o){ const g=agg[x.id]??=[0,0]; g[0]++; g[1]=Math.max(g[1],x.worst);} }
console.log(any01, any05, JSON.stringify(agg));
console.log(fs.existsSync('../site/anim/flare-arm8legs.json'), j.frames.length);
