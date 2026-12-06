// 躯干权重沿高度分布（静止）：node tools/twinfo.mjs <glb>
import { loadModel } from '../lib/rig.mjs';
const M = await loadModel(process.argv[2]); const nm = M.R.names;
for (const b of ['pelvis','spineLower','spineUpper','torso','neck','leftThigh','leftScapula']) console.log(b, M.restW[b].toArray().map(v=>v.toFixed(4)).join(','));
console.log('jf keys', Object.keys(M.jf||{}).join(','), '\nhelpers', (M.jf.helpers||[]).map(h=>h.name+'<'+h.src).join(' '));
const G = n => /^(left|right)/.test(n) ? n.replace(/^(left|right)/,'') : n;
M.g.json.meshes[0].primitives.forEach((pr,pi)=>console.log('prim',pi,M.g.json.materials[pr.material]?.name, M.P[pi].pos.n));
for (const pi of [0,1,2]) { const p = M.P[pi]; if (!p) continue; console.log('== prim', pi, 'n', p.pos.n);
  const bins = {}; for (let i = 0; i < p.pos.n; i++) { const x = p.X[3*i], y = p.X[3*i+1], z = p.X[3*i+2]; if (y < 0.80 || y > 1.50) continue; if (Math.abs(x) > 0.20) continue;
    const k = (Math.floor(y*100)/100).toFixed(2); const B = bins[k] || (bins[k] = {n:0, w:{}, dq:0}); B.n++; B.dq += p.dqs ? p.dqs[i] : 0;
    for (let q=0;q<4;q++){ const w=p.W.arr[4*i+q]; if(!w) continue; const n=G(nm[p.J.arr[4*i+q]]); B.w[n]=(B.w[n]||0)+w; } }
  for (const k of Object.keys(bins).sort()) { const B = bins[k]; console.log(k, String(B.n).padStart(4), Object.entries(B.w).filter(([,v])=>v/B.n>0.01).sort((a,b)=>b[1]-a[1]).map(([n,v])=>n+' '+(v/B.n).toFixed(2)).join(', '), 'dqs', (B.dq/B.n).toFixed(2)); } }
