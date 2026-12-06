import { loadModel, T } from '../lib/rig.mjs';
const M = await loadModel('../offload-next3/models/r3.glb'); const N = M.R.names;
for (const s of ['left','right']) { const E = M.restW[s+'Forearm'], H = M.restW[s+'Hand']; const ax = H.clone().sub(E); const L = ax.length(); ax.normalize(); const p = M.P[0]; const bins = {};
  for (let i=0;i<p.pos.n;i++) { const v = new T.Vector3(p.X[3*i],p.X[3*i+1],p.X[3*i+2]); if (v.x*(s==='left'?1:-1) < 0.25) continue; const d = v.clone().sub(E).dot(ax); const r = v.clone().sub(E).sub(ax.clone().multiplyScalar(d)).length(); if (d < -0.08 || d > 0.12 || r > 0.07) continue;
   const b = Math.floor(d*100); const B = bins[b] ||= { n:0, w:{}, r:0 }; B.n++; B.r+=r; for (let c=0;c<4;c++){ const w=p.W.arr[4*i+c]; if(!w) continue; const nm=N[p.J.arr[4*i+c]].replace(s,''); B.w[nm]=(B.w[nm]||0)+w; } }
  console.log(s); for (const b of Object.keys(bins).map(Number).sort((a,b)=>a-b)) { const B = bins[b]; console.log(' d', b, 'n', B.n, 'r', (B.r/B.n*100).toFixed(1), Object.entries(B.w).sort((x,y)=>y[1]-x[1]).filter(x=>x[1]/B.n>0.005).map(([k,v])=>k+':'+(v/B.n).toFixed(2)).join(' ')); } }
