// 顶点差（可续跑）：node tools/vdiff.mjs <A.glb> <B.glb> <poses.json> <out.json>   每姿势全部 8 图元蒙皮后逐顶点差（mm）；记变化姿势、最大差、corrSA 权重
// 「肩组」= 衬衫 prim1 上 corrSA 有增量的顶点（腋前褶整形区）；报区外最大差（应 0）
import fs from 'node:fs'; import { loadModel, skinAll, T, WA } from '../lib/rig.mjs'; import { corrWeightsS } from '../site/jointcorr-shoulder.js';
WA.on = true; WA.mode = 'sepa';
const [a, b, pf, of] = process.argv.slice(2); const MA = await loadModel(a), MB = await loadModel(b);
const SV = new Set(); const X = MB.XG.find(x => x.k === 'corrSA'); if (X) for (const d of X.D[1]) for (let i = 0; i < d.length / 3; i++) if (d[3*i] || d[3*i+1] || d[3*i+2]) SV.add(i);
const R = fs.existsSync(of) ? JSON.parse(fs.readFileSync(of, 'utf8')) : { changed: {}, done: [] }; const done = new Set(R.done); const t0 = Date.now(); const BUD = +(process.env.TMAX || 100) * 1000;
const poses = (j => Array.isArray(j) ? j : [{ id: 'STAND', ...j }])(JSON.parse(fs.readFileSync(pf, 'utf8')));
for (const P of poses) { if (done.has(P.id)) continue; if (Date.now() - t0 > BUD) break; const L = {}, LB = {}; for (const [k, v] of Object.entries(P.q || {})) { L[k] = new T.Quaternion(...v); LB[k] = new T.Quaternion(...v); }
  const pp = P.p || [0, 0.9633286653284275, 0.0082285]; const A = skinAll(MA, L, pp, { mask: MA.dqsMask }).out, B = skinAll(MB, LB, pp, { mask: MB.dqsMask }).out; let pm = 0, po = 0, cnt = 0;
  for (const pi of Object.keys(A)) { const x = A[pi], y = B[pi]; for (let i = 0; i < x.length / 3; i++) { const d = Math.hypot(x[3*i]-y[3*i], x[3*i+1]-y[3*i+1], x[3*i+2]-y[3*i+2]) * 1000; if (d > 0) { cnt++; pm = Math.max(pm, d); if (!(+pi === 1 && SV.has(i))) po = Math.max(po, d); } } }
  if (cnt) { const Q = {}; for (const [k, q] of Object.entries(LB)) Q[k] = [q.x, q.y, q.z, q.w]; R.changed[P.id] = { cnt, max: +pm.toFixed(3), outside: +po.toFixed(4), w: X ? corrWeightsS(X.cfg, Q).map(v => +v.toFixed(4)) : null }; }
  R.done.push(P.id); }
R.total = poses.length; R.nDone = R.done.length; R.nChanged = Object.keys(R.changed).length; R.maxOutside = Math.max(0, ...Object.values(R.changed).map(c => c.outside)); R.shoulderVerts = SV.size;
fs.writeFileSync(of, JSON.stringify(R)); console.log(pf.split('/').pop(), `done ${R.nDone}/${R.total} changed ${R.nChanged} maxOutside ${R.maxOutside}`);
