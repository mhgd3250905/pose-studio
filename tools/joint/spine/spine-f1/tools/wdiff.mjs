// 诊断：v6j 与 V5 同拓扑，比较衬衫/裤/皮肤蒙皮权重（按骨名）在躯干区的差异
import { loadModel } from '../lib/rig.mjs';
const A = await loadModel('site/model/coach-v6j.glb'), B = await loadModel(`${process.env.PS_WORK}/versions/v5-2026-11-18/model/coach-v3r3-wristfix.glb`);
for (const pi of [0,1,2]) { const pa = A.P[pi], pb = B.P[pi]; let rest = 0; for (let j=0;j<pa.X.length;j++) rest=Math.max(rest,Math.abs(pa.X[j]-pb.X[j]));
  const bins = {}; let nd = 0;
  for (let i=0;i<pa.pos.n;i++){ const wa={}, wb={}; for(let c=0;c<4;c++){ const w=pa.W.arr[4*i+c]; if(w) wa[A.R.names[pa.J.arr[4*i+c]]]=(wa[A.R.names[pa.J.arr[4*i+c]]]||0)+w; const v=pb.W.arr[4*i+c]; if(v) wb[B.R.names[pb.J.arr[4*i+c]]]=(wb[B.R.names[pb.J.arr[4*i+c]]]||0)+v; }
    let d=0; for(const k of new Set([...Object.keys(wa),...Object.keys(wb)])) d+=Math.abs((wa[k]||0)-(wb[k]||0)); if (d<0.02) continue; nd++;
    const y=pa.X[3*i+1]; if (y<0.85||y>1.5||Math.abs(pa.X[3*i])>0.2) continue; const yb=(Math.floor(y*20)/20).toFixed(2);
    const key=Object.keys(wa).concat(Object.keys(wb)).filter((v,ix,s)=>s.indexOf(v)===ix).sort().join('+'); bins[yb]=bins[yb]||{n:0,keys:{}}; bins[yb].n++; bins[yb].keys[key]=(bins[yb].keys[key]||0)+1; }
  console.log('prim',pi,'restMaxDiff',rest.toFixed(5),'diffVerts',nd); for (const [y,b] of Object.entries(bins).sort()) console.log(' y',y,b.n, Object.entries(b.keys).sort((a,b)=>b[1]-a[1]).slice(0,3).map(e=>e[0]+':'+e[1]).join(' | ')); }
console.log(A.R.names.join(' ')); for (const n of ['pelvis','spineLower','spineUpper','torso','neck']) console.log(n, A.restW[n].toArray().map(v=>v.toFixed(3)));
