import { loadModel } from '../lib/rig.mjs';
const A = await loadModel(process.argv[2]), B = await loadModel(process.argv[3]);
for (const [pi, joint, rad] of [[0,'leftForearm',0.1],[0,'rightForearm',0.1],[2,'leftShin',0.12],[2,'rightShin',0.12]]) {
  const p = A.P[pi], q = B.P[pi], c = A.restW[joint]; let n=0, dw=0, dpos=0, dq=0, dqsMax=0, bones=new Map();
  for (let i=0;i<p.pos.n;i++){ const d=Math.hypot(p.X[3*i]-c.x,p.X[3*i+1]-c.y,p.X[3*i+2]-c.z); if(d>rad) continue; n++;
    dpos=Math.max(dpos,Math.hypot(p.X[3*i]-q.X[3*i],p.X[3*i+1]-q.X[3*i+1],p.X[3*i+2]-q.X[3*i+2]));
    const wa={},wb={}; for(let k=0;k<4;k++){ const ja=A.R.names[p.J.arr[4*i+k]], jb=B.R.names[q.J.arr[4*i+k]]; if(p.W.arr[4*i+k]) wa[ja]=(wa[ja]||0)+p.W.arr[4*i+k]; if(q.W.arr[4*i+k]) wb[jb]=(wb[jb]||0)+q.W.arr[4*i+k]; }
    for (const k of new Set([...Object.keys(wa),...Object.keys(wb)])) { dw=Math.max(dw,Math.abs((wa[k]||0)-(wb[k]||0))); bones.set(k,(bones.get(k)||0)+(wa[k]||0)); }
    if (p.dqs) dqsMax=Math.max(dqsMax,p.dqs[i]); }
  console.log(pi, joint, 'verts', n, 'maxΔpos', dpos.toExponential(2), 'maxΔw', dw.toFixed(4), 'DQS share max', dqsMax, 'bones', [...bones].map(([k,v])=>k+':'+v.toFixed(0)).join(' '));
}
