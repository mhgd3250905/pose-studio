import { loadModel } from '../lib/rig.mjs';
const M = await loadModel('site/model/coach-v6j.glb');
for (const pi of [1, 2]) { const p = M.P[pi]; const X = p.X, ix = p.idx.arr; let pos = 0, neg = 0;
  for (let t = 0; t < ix.length; t += 3) { const a = ix[t], b = ix[t+1], c = ix[t+2]; const cy = (X[3*a+1] + X[3*b+1] + X[3*c+1]) / 3, cx = (X[3*a] + X[3*b] + X[3*c]) / 3, cz = (X[3*a+2] + X[3*b+2] + X[3*c+2]) / 3; if (Math.abs(cx) > 0.03 || cy < 0.9 || cy > 1.05 || cz < 0.03) continue;
    const u = [X[3*b]-X[3*a], X[3*b+1]-X[3*a+1], X[3*b+2]-X[3*a+2]], v = [X[3*c]-X[3*a], X[3*c+1]-X[3*a+1], X[3*c+2]-X[3*a+2]]; const nz = u[0]*v[1]-u[1]*v[0]; if (nz > 0) pos++; else neg++; }
  console.log('prim', pi, 'front faces nz>0', pos, 'nz<0', neg); }
