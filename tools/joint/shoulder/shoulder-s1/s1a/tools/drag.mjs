// 同姿势两模型上衣/皮肤顶点位移（只看左侧），按静止位置分区：node tools/drag.mjs a.glb b.glb pose1,pose2
import fs from 'node:fs'; import { loadModel, skinAll, T } from '../lib/rig.mjs';
const [A, B, ids] = process.argv.slice(2); const MA = await loadModel(A), MB = await loadModel(B); const poses = JSON.parse(fs.readFileSync('out/poses-sns.json', 'utf8'));
const P0 = MA.restW.leftUpperArm;
const zone = (x, y, z) => { const dx = x - P0.x, dy = y - P0.y, dz = z - P0.z; const r = Math.hypot(dx, dy, dz);
  if (dx > 0.03) return '上臂/肩外'; if (dy < -0.1) return (r < 0.18 ? '侧胸r<18' : '侧胸r≥18'); if (dy > 0.03) return '肩顶/颈肩'; return dz > 0.03 ? '胸前' : dz < -0.03 ? '背' : '腋'; };
for (const id of ids.split(',')) { const P = poses.find(p => p.id === id); const L = () => Object.fromEntries(Object.entries(P.q).map(([k, v]) => [k, new T.Quaternion(...v)]));
  const a = skinAll(MA, L(), [0, 0.9633, 0.0082], { mask: MA.dqsMask, prims: [1] }).out[1], b = skinAll(MB, L(), [0, 0.9633, 0.0082], { mask: MB.dqsMask, prims: [1] }).out[1]; const X = MA.P[1].X;
  const st = {}; for (let i = 0; i < X.length / 3; i++) { if (X[3*i] < 0.02) continue; const d = Math.hypot(a[3*i]-b[3*i], a[3*i+1]-b[3*i+1], a[3*i+2]-b[3*i+2]); if (d < 1e-6) continue; const z = zone(X[3*i], X[3*i+1], X[3*i+2]); const s = st[z] || (st[z] = { n: 0, sum: 0, mx: 0 }); s.n++; s.sum += d; s.mx = Math.max(s.mx, d); }
  console.log(id, P.A.th, P.A.ph, Object.entries(st).map(([z, s]) => `${z} n${s.n} 均${(s.sum / s.n * 1000).toFixed(1)}mm 最大${(s.mx * 1000).toFixed(1)}`).join(' | ')); }
