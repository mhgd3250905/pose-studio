// 局部相交定位：node tools/localdiag.mjs <glb> <poseId>
import fs from 'node:fs';
import { loadModel, skinAll, T } from './rig.mjs';
import { weld, countIsect } from './isect.mjs';
const [mf, pid] = process.argv.slice(2); const M = await loadModel(mf); const P = JSON.parse(fs.readFileSync('qa/sweep-poses.json')).find(p => p.id === pid);
const L = {}; for (const [k, v] of Object.entries(P.q)) L[k] = new T.Quaternion(...v);
const { out, W } = skinAll(M, L, P.p || [0, 0.9633, 0.0082], { mask: M.dqsMask, prims: [2] });
const p = M.P[2], ix = p.idx.arr, R = p.X, Wd = weld(R, p.pos.n);
const c = new T.Vector3().setFromMatrixPosition(W.pelvis).toArray();
const ci = countIsect([{ X: out[2], ix, Wd }], c, 0.34);
const cen = t => [0, 1, 2].map(k => (R[3 * ix[t] + k] + R[3 * ix[t + 1] + k] + R[3 * ix[t + 2] + k]) / 3);
const bins = {}; let n = 0;
for (const [A, B] of ci.hitPairs) { const a = cen(A.t), b = cen(B.t); if (Math.hypot(a[0]-b[0], a[1]-b[1], a[2]-b[2]) >= 0.05) continue; n++;
  const key = `x${Math.round(a[0]*100/3)*3} y${Math.round(a[1]*100/3)*3} z${Math.round(a[2]*100/3)*3}`; bins[key] = (bins[key] || 0) + 1; }
console.log(pid, 'local', n, Object.entries(bins).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => k + ':' + v).join('  '));
