// 常规姿势小腹/髋前轮廓对比：各模型相对 V5 的顶点位移差（裤+上衣下摆，枢轴以上 y>0.92 前侧 z>0.03），p95/max（mm）
import fs from 'node:fs'; import { loadModel, skinAll, T } from './rig.mjs';
const J = JSON.parse(fs.readFileSync('qa/jobs-final.json', 'utf8')).filter(j => j.id.startsWith('fit-'));
const V = await loadModel(`${process.env.PS_WORK}/versions/v5-2026-11-18/model/coach-v3r3-wristfix.glb`);
const Ms = {}; for (const f of process.argv.slice(2)) Ms[f.split('/').pop()] = await loadModel(f);
for (const j of J) { const L0 = () => { const L = {}; for (const [k, v] of Object.entries(j.pose.q)) L[k] = new T.Quaternion(...v); return L; };
  const a = skinAll(V, L0(), j.pose.p, { prims: [1, 2] }).out; const row = [j.id];
  for (const [n, M] of Object.entries(Ms)) { const b = skinAll(M, L0(), j.pose.p, { mask: M.dqsMask, prims: [1, 2] }).out; const d = [];
    const NRM = {}; for (const pi of [1, 2]) { const ix = V.P[pi].idx.arr, A = a[pi], Nn = new Float64Array(A.length); for (let t = 0; t < ix.length; t += 3) { const [p, q, r] = [ix[t], ix[t+1], ix[t+2]]; const ux = A[3*q]-A[3*p], uy = A[3*q+1]-A[3*p+1], uz = A[3*q+2]-A[3*p+2], vx = A[3*r]-A[3*p], vy = A[3*r+1]-A[3*p+1], vz = A[3*r+2]-A[3*p+2]; const n = [uy*vz-uz*vy, uz*vx-ux*vz, ux*vy-uy*vx]; for (const v of [p, q, r]) for (let c = 0; c < 3; c++) Nn[3*v+c] += n[c]; } NRM[pi] = Nn; }
    for (const pi of [1, 2]) { const X = V.P[pi].X; for (let i = 0; i < V.P[pi].pos.n; i++) { const y = X[3*i+1], z = X[3*i+2]; if (y < +(process.env.Y0||0.92) || y > +(process.env.Y1||1.12) || z < 0.03) continue; const N = NRM[pi], nl = Math.hypot(N[3*i], N[3*i+1], N[3*i+2]) || 1; const dd = [0,1,2].map(c => b[pi][3*i+c]-a[pi][3*i+c]); d.push(Math.abs((dd[0]*N[3*i]+dd[1]*N[3*i+1]+dd[2]*N[3*i+2]) / nl) * 1000); } }
    d.sort((x, y) => x - y); row.push(`${n}: p95 ${d[Math.floor(.95*(d.length-1))].toFixed(1)} max ${d[d.length-1].toFixed(1)}`); }
  console.log(row.join(' | ')); }
