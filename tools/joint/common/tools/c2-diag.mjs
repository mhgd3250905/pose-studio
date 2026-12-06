// C2 诊断：node tools/c2-diag.mjs <glb> <poseId...>  局部相交/翻折位置（静止坐标 cm 分箱）
import fs from 'node:fs';
import { loadModel, skinAll, T } from './rig.mjs';
import { weld, countIsect } from './isect.mjs';
const [mf, ...ids] = process.argv.slice(2); const M = await loadModel(mf); const PS = JSON.parse(fs.readFileSync('qa/sweep-poses.json'));
console.log('prims', M.P.map(p => [p.pi, p.mat, p.pos.n, p.idx.n / 3]));
for (const pid of ids) { const P = PS.find(p => p.id === pid);
  const L = {}; for (const [k, v] of Object.entries(P.q)) L[k] = new T.Quaternion(...v);
  const { out, W } = skinAll(M, L, [0, 0.9633, 0.0082], { mask: M.dqsMask, prims: [2] });
  const p = M.P[2], R = p.X, ix = p.idx.arr, Wd = weld(R, p.pos.n); const c0 = new T.Vector3().setFromMatrixPosition(W.pelvis).toArray();
  const ci = countIsect([{ X: out[2], ix, Wd }], c0, 0.34); const cen = (X, t) => [0, 1, 2].map(c => (X[3 * ix[t] + c] + X[3 * ix[t + 1] + c] + X[3 * ix[t + 2] + c]) / 3);
  const bins = {}; let loc = 0;
  for (const [A, B] of ci.hitPairs) { const a = cen(R, A.t), b = cen(R, B.t); if (Math.hypot(a[0]-b[0], a[1]-b[1], a[2]-b[2]) >= 0.05) continue; loc++;
    const k = `x${Math.round(a[0]*20)*5} y${Math.round(a[1]*20)*5} z${Math.round(a[2]*20)*5}`; bins[k] = (bins[k] || 0) + 1; }
  console.log(pid, 'local', loc, Object.entries(bins).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => k + ':' + v).join('  ')); }
