import { loadModel, T } from '../lib/rig.mjs';
const A = await loadModel(process.argv[2]), B = await loadModel(process.argv[3]); const p = A.P[1], q = B.P[1]; const s = {}; let n = 0;
for (let i = 0; i < p.pos.n; i++) { const d = Math.hypot(p.pos.arr[3*i]-q.pos.arr[3*i], p.pos.arr[3*i+1]-q.pos.arr[3*i+1], p.pos.arr[3*i+2]-q.pos.arr[3*i+2]); if (d < 1e-7) continue; n++;
  for (let c = 0; c < 4; c++) { const w = p.W.arr[4*i+c]; if (!w) continue; const nm = A.R.names[p.J.arr[4*i+c]]; s[nm] = (s[nm] || 0) + w * d; } }
const tot = Object.values(s).reduce((a, b) => a + b, 0); console.log(n, Object.entries(s).sort((a, b) => b[1] - a[1]).map(([k, v]) => k + ' ' + (v / tot * 100).toFixed(1) + '%').join(', '));
for (const nm of ['pelvis', 'spineLower', 'spineUpper', 'torso', 'leftThigh']) console.log(nm, A.restW[nm].toArray().map(v => v.toFixed(3)));
