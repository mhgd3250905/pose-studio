import { loadModel, T } from '../lib/rig.mjs';
const M = await loadModel('../offload-next3/models/r3.glb');
const N = M.R.names; console.log(N.join(' '));
for (const s of ['left','right']) { const a = M.restW[s+'Hand'].clone().sub(M.restW[s+'Forearm']); console.log(s, 'forearm', M.restW[s+'Forearm'].toArray().map(v=>v.toFixed(4)), 'hand', M.restW[s+'Hand'].toArray().map(v=>v.toFixed(4)), 'len', a.length().toFixed(4), 'a', a.normalize().toArray().map(v=>v.toFixed(4)));
  for (let k=1;k<=6;k++) console.log('  tw'+k, M.restW[s+'ForearmTwist'+k].toArray().map(v=>v.toFixed(4))); for (let k=1;k<=2;k++) console.log('  wb'+k, M.restW[s+'WristBend'+k].toArray().map(v=>v.toFixed(4))); }
// weight formats
const g = M.g; for (const pi of [0,4]) { const pr = g.json.meshes[0].primitives[pi]; for (const at of ['JOINTS_0','WEIGHTS_0','_DQS','POSITION']) { const a = g.json.accessors[pr.attributes[at]]; console.log(pi, at, a.componentType, a.type, a.normalized, 'bv', a.bufferView, 'off', a.byteOffset, 'stride', g.json.bufferViews[a.bufferView].byteStride); } }
// hand prim vertices near wrist: bone influence histogram by axial coordinate
for (const s of ['left']) { const E = M.restW[s+'Forearm'], H = M.restW[s+'Hand']; const ax = H.clone().sub(E); const L = ax.length(); ax.normalize();
 for (const pi of [0,4]) { const p = M.P[pi]; const bins = {};
  for (let i=0;i<p.pos.n;i++) { const v = new T.Vector3(p.X[3*i],p.X[3*i+1],p.X[3*i+2]); if (v.x*(s==='left'?1:-1) < 0.3) continue; const d = v.clone().sub(H).dot(ax); const r = v.clone().sub(H).sub(ax.clone().multiplyScalar(d)).length(); if (d < -0.12 || d > 0.06 || r > 0.06) continue;
   const b = Math.floor(d*100); const B = bins[b] ||= { n:0, w:{}, dqs:0 }; B.n++; for (let c=0;c<4;c++){ const w=p.W.arr[4*i+c]; if(!w) continue; const nm=N[p.J.arr[4*i+c]].replace(s,''); B.w[nm]=(B.w[nm]||0)+w; } if (p.dqs) B.dqs += p.dqs[i]; }
  console.log('prim', pi); for (const b of Object.keys(bins).map(Number).sort((a,b)=>a-b)) { const B = bins[b]; console.log(' d', b, 'cm n', B.n, 'dqs', (B.dqs/B.n).toFixed(2), Object.entries(B.w).sort((x,y)=>y[1]-x[1]).map(([k,v])=>k+':'+(v/B.n).toFixed(2)).join(' ')); } } }
