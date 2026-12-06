// 裤 prim2 世界位置差：每姿势 max |候选 − 底| mm 与 >50 mm 顶点数（查大位移尖刺）
import fs from 'node:fs'; import { loadModel, skinAll, T } from '../lib/rig.mjs';
const [a, b, pf] = process.argv.slice(2); const MA = await loadModel(a), MB = await loadModel(b); const P = JSON.parse(fs.readFileSync(pf, 'utf8')); const rows = [];
for (const p of P) { if (p.id === 'REST') continue; const L = () => Object.fromEntries(Object.entries(p.q).map(([k, v]) => [k, new T.Quaternion(...v)]));
  const X = skinAll(MA, L(), [0, 0.9633, 0.0082], { mask: MA.dqsMask, prims: [2] }).out[2], Y = skinAll(MB, L(), [0, 0.9633, 0.0082], { mask: MB.dqsMask, prims: [2] }).out[2];
  let mx = 0, n50 = 0; for (let i = 0; i < X.length / 3; i++) { const d = Math.hypot(X[3*i]-Y[3*i], X[3*i+1]-Y[3*i+1], X[3*i+2]-Y[3*i+2]) * 1000; if (d > mx) mx = d; if (d > 50) n50++; } rows.push([p.id, +mx.toFixed(1), n50]); }
rows.sort((x, y) => y[1] - x[1]); console.log(JSON.stringify(rows.slice(0, 12))); console.log('max', rows[0]);
