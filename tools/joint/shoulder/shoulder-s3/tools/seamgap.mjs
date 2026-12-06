// 图元缝线间隙：node tools/seamgap.mjs <glb> → 开哥交叉姿势下 皮肤 prim0 与上衣 prim1 同位顶点（静止距 <0.1 mm）姿势后最大/均值分离 mm
import fs from 'node:fs'; import { loadModel, skinAll, T, WA } from '../lib/rig.mjs'; WA.on = true; WA.mode = 'sepa';
const M = await loadModel(process.argv[2]); const code = JSON.parse(fs.readFileSync('../audit-a1/out/pose-crossarm-raw.json', 'utf8').trim().split('\n').pop());
const A = M.P[0].X, B = M.P[1].X; const g = new Map(); const key = (x, y, z) => `${Math.round(x / 0.002)},${Math.round(y / 0.002)},${Math.round(z / 0.002)}`;
for (let j = 0; j < B.length / 3; j++) { const k = key(B[3*j], B[3*j+1], B[3*j+2]); (g.get(k) || g.set(k, []).get(k)).push(j); }
const pairs = []; for (let i = 0; i < A.length / 3; i++) { const k = key(A[3*i], A[3*i+1], A[3*i+2]); for (const j of (g.get(k) || [])) if (Math.hypot(A[3*i]-B[3*j], A[3*i+1]-B[3*j+1], A[3*i+2]-B[3*j+2]) < 1e-4) pairs.push([i, j]); }
for (const [nm, q] of [['kaige', code.q], ['scap25e30', { rightScapula: [0, 0.2164, 0.2588, 0.9415] }]]) { const L = {}; for (const [k, v] of Object.entries(q)) L[k] = new T.Quaternion(...v).normalize();
  const { out: O } = skinAll(M, L, [0, 0.9633, 0.0082], { mask: M.dqsMask, prims: [0, 1] }); let mx = 0, s = 0; for (const [i, j] of pairs) { const d = Math.hypot(O[0][3*i]-O[1][3*j], O[0][3*i+1]-O[1][3*j+1], O[0][3*i+2]-O[1][3*j+2]); mx = Math.max(mx, d); s += d; }
  console.log(nm, 'pairs', pairs.length, 'max mm', (mx * 1000).toFixed(3), 'mean', (s / pairs.length * 1000).toFixed(4)); }
