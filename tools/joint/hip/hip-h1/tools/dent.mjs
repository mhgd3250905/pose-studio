// 髋外侧凹陷诊断：每顶点到髋枢轴的径向距离 rest r0 vs pose r1（两个刚体变换都保距，缩短 = 体积塌陷）
// node tools/dent.mjs <glb> <pose.json> [side]
import fs from 'fs'; import { loadModel, skinAll, T } from '../lib/rig.mjs';
const M = await loadModel(process.argv[2]); const o = JSON.parse(fs.readFileSync(process.argv[3])); const side = process.argv[4] || 'left'; const sg = side === 'left' ? 1 : -1;
const L = {}; for (const [k, v] of Object.entries(o.q)) L[k] = new T.Quaternion(...v);
const { out, W } = skinAll(M, L, o.p || [0, 0.9633, 0.0082], { mask: M.dqsMask });
const c0 = M.restW[side + 'Thigh'], c1 = new T.Vector3().setFromMatrixPosition(W[side + 'Thigh']);
// 把 pose 变回骨盆坐标（便于报告位置）：pelvis 世界矩阵逆
const Pinv = W.pelvis.clone().invert(); const P0 = new T.Matrix4().makeTranslation(M.restW.pelvis.x, M.restW.pelvis.y, M.restW.pelvis.z);
const rows = [];
for (const pi of [0, 1, 2]) { const p = M.P[pi], X = p.X, Y = out[pi];
  for (let i = 0; i < p.pos.n; i++) { const x = X[3*i], y = X[3*i+1], z = X[3*i+2]; const r0 = Math.hypot(x - c0.x, y - c0.y, z - c0.z); if (r0 > 0.25) continue;
    const r1 = Math.hypot(Y[3*i] - c1.x, Y[3*i+1] - c1.y, Y[3*i+2] - c1.z); rows.push([pi, i, x, y, z, r0, r1, r0 - r1]); } }
const lat = r => (r[2] - c0.x) * sg; // 外侧为正
rows.sort((a, b) => b[7] - a[7]);
console.log('pivot', c0.toArray().map(v => v.toFixed(3)).join(','), 'n', rows.length);
for (const r of rows.slice(0, +(process.env.TOP || 15))) console.log(`prim${r[0]} v${r[1]} rest(${r[2].toFixed(3)},${r[3].toFixed(3)},${r[4].toFixed(3)}) lat ${(lat(r)*100).toFixed(1)}cm dy ${((r[3]-c0.y)*100).toFixed(1)} dz ${((r[4]-c0.z)*100).toFixed(1)} r0 ${(r[5]*100).toFixed(1)} 缩 ${(r[7]*1000).toFixed(1)}mm`);
const reg = { '外侧上': r => lat(r) > 0.04 && r[3] - c0.y > -0.12, '外侧下': r => lat(r) > 0.04 && r[3] - c0.y <= -0.12, 中: r => Math.abs(lat(r)) <= 0.04, 内侧: r => lat(r) < -0.04 };
for (const [k, f] of Object.entries(reg)) { const s = rows.filter(f); const sh = s.map(r => r[7]); const pos = sh.filter(v => v > 0.005);
  console.log(k, 'n', s.length, '缩>5mm', pos.length, '最大缩', (Math.max(...sh) * 1000).toFixed(1), 'mm 均缩(>5)', pos.length ? (pos.reduce((a, b) => a + b, 0) / pos.length * 1000).toFixed(1) : 0); }
if (process.env.DUMP) fs.writeFileSync(process.env.DUMP, JSON.stringify(rows.filter(r => r[7] > 0.003).map(r => [r[0], r[1], +(r[7]*1000).toFixed(1)])));
