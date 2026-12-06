// 静止网格比对：node tools/chk-rest.mjs a.glb b.glb [c.glb]  → 各图元位置差；c 给出时报告 a→b 改动顶点与 c 的 corrS 稀疏顶点的重叠
import { loadModel } from '../lib/rig.mjs';
const [a, b, c] = process.argv.slice(2); const A = await loadModel(a), B = await loadModel(b);
for (const p of A.P) { const q = B.P[p.pi]; let n = 0, mx = 0; const mv = []; for (let i = 0; i < p.pos.n; i++) { const d = Math.hypot(p.pos.arr[3*i]-q.pos.arr[3*i], p.pos.arr[3*i+1]-q.pos.arr[3*i+1], p.pos.arr[3*i+2]-q.pos.arr[3*i+2]); if (d > 1e-7) { n++; mv.push(i); } mx = Math.max(mx, d); }
  console.log('prim', p.pi, 'n', p.pos.n, 'diff', n, 'max mm', (mx*1000).toFixed(3));
  if (c && n && B.corrS && B.corrS.D[p.pi]) { const S = new Set(); for (const D of B.corrS.D[p.pi]) for (let i = 0; i < p.pos.n; i++) if (D[3*i] || D[3*i+1] || D[3*i+2]) S.add(i); console.log('  corrS 顶点', S.size, '与改动重叠', mv.filter(i => S.has(i)).length); let ymin = 9; for (const i of S) ymin = Math.min(ymin, q.pos.arr[3*i+1]); let ymax = 0; for (const i of mv) ymax = Math.max(ymax, q.pos.arr[3*i+1]); console.log('  corrS 最低 y', ymin.toFixed(3), '改动最高 y', ymax.toFixed(3)); } }
