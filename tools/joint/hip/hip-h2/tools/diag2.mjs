// h2 诊断 2：大腿局部柱坐标下的半径剖面（静止 vs 姿势），12 方位扇区 × t 档；node tools/diag2.mjs <glb> <poses.json> id side
import fs from 'node:fs'; import { loadModel, skinAll, T, WA } from '../lib/rig.mjs';
WA.on = true; WA.mode = 'sepa';
const [mf, pf, id, side = 'left'] = process.argv.slice(2); const M = await loadModel(mf); const P = JSON.parse(fs.readFileSync(pf, 'utf8')).find(p => p.id === id);
const sg = side === 'left' ? 1 : -1; const d0 = new T.Vector3(...M.corr.cfg.sides[side].d0).normalize(); const e1 = new T.Vector3(0, 0, 1).cross(d0).normalize(), e2 = d0.clone().cross(e1); // e1 ≈ ±x，e2 ≈ +z(前)
const L = {}; for (const [k, v] of Object.entries(P.q)) L[k] = new T.Quaternion(...v);
const { out, W } = skinAll(M, L, P.p || [0, 0.9633, 0.0082], { mask: M.dqsMask, prims: [1, 2] }); const Wi = W[side + 'Thigh'].clone().invert(); const c0 = M.restW[side + 'Thigh'];
const TS = [0.0, 0.03, 0.06, 0.09, 0.12, 0.15, 0.2], NS = 12; const R0 = TS.map(() => new Array(NS).fill(0)), R1 = TS.map(() => new Array(NS).fill(0));
for (const pi of [1, 2]) { const p = M.P[pi]; for (let i = 0; i < p.pos.n; i++) { const x = p.X[3*i], y = p.X[3*i+1], z = p.X[3*i+2]; if (x * sg < 0.005) continue;
  const lr = new T.Vector3(x - c0.x, y - c0.y, z - c0.z); const lp = new T.Vector3(out[pi][3*i], out[pi][3*i+1], out[pi][3*i+2]).applyMatrix4(Wi);
  for (const [l, R] of [[lr, R0], [lp, R1]]) { const t = l.dot(d0); const k = TS.findIndex(s => Math.abs(t - s) < 0.008); if (k < 0) continue; const a = l.dot(e1) * sg, b = l.dot(e2); const rho = Math.hypot(a, b); if (rho > 0.16) continue;
    const s = ((Math.round((Math.atan2(b, a) + Math.PI) / (2 * Math.PI) * NS) % NS) + NS) % NS; if (rho > R[k][s]) R[k][s] = rho; } } }
console.log(`${id} ${side}  扇区 0 = 内侧(−外) ... 3 = 后? 方位角 atan2(前, 外)：s = round((θ+π)/(2π)·12)；θ=0 外侧 s6，θ=+90 前 s9，θ=−90 后 s3，θ=180 内侧 s0`);
TS.forEach((t, k) => console.log(`t ${t.toFixed(2)}  rest ${R0[k].map(r => (r * 100).toFixed(1).padStart(5)).join('')}\n         pose ${R1[k].map(r => (r * 100).toFixed(1).padStart(5)).join('')}`));
