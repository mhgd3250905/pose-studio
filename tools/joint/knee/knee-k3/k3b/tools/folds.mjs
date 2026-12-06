// 翻折边定位：node tools/folds.mjs <glb> <poseId> [side=left] → 每条翻折边：静止相对膝枢轴 (dx 外侧+, dy 上+, dz 前+) cm、两面姿势后夹角、各自是否被膝 morph 移动
import fs from 'node:fs';
import { loadModel, skinAll, T } from '../lib/rig.mjs';
import { topo } from '../lib/c2-lib.mjs';
const [MF, PID, SDn = 'left'] = process.argv.slice(2); const M = await loadModel(MF); const P = JSON.parse(fs.readFileSync(process.env.POSES || 'out/poses-k3.json', 'utf8')).find(q => q.id === PID);
const L = {}; for (const [k, v] of Object.entries(P.q)) L[k] = new T.Quaternion(...v); const { out, W } = skinAll(M, L, [0, 0.9633, 0.0082], { mask: M.dqsMask, prims: [2] });
const p = M.P[2], tp = topo(p), ix = p.idx.arr, Y = out[2]; const sg = SDn === 'left' ? 1 : -1; const K = M.restW[SDn + 'Shin']; const c = new T.Vector3().setFromMatrixPosition(W[SDn + 'Shin']);
const fn = (X, t) => { const a = ix[t], b = ix[t+1], cc = ix[t+2]; const u = [X[3*b]-X[3*a], X[3*b+1]-X[3*a+1], X[3*b+2]-X[3*a+2]], v = [X[3*cc]-X[3*a], X[3*cc+1]-X[3*a+1], X[3*cc+2]-X[3*a+2]]; const q = [u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]]; const l = Math.hypot(...q) || 1; return q.map(x => x / l); };
const rows = [];
for (const [t1, t2] of tp.edges) { const a = ix[t1]; if ((p.X[3*a]) * sg <= 0) continue; if (Math.hypot(Y[3*a]-c.x, Y[3*a+1]-c.y, Y[3*a+2]-c.z) > 0.12) continue;
  const n1 = fn(Y, t1), n2 = fn(Y, t2); const d = n1[0]*n2[0]+n1[1]*n2[1]+n1[2]*n2[2]; if (d > -0.5) continue; const m1 = fn(p.X, t1), m2 = fn(p.X, t2); if (m1[0]*m2[0]+m1[1]*m2[1]+m1[2]*m2[2] < 0.5) continue;
  rows.push([(sg * (p.X[3*a] - K.x) * 100).toFixed(1), ((p.X[3*a+1] - K.y) * 100).toFixed(1), ((p.X[3*a+2] - K.z) * 100).toFixed(1), (Math.acos(d) * 180 / Math.PI).toFixed(0)].join(',')); }
console.log(PID, SDn, rows.length, rows.sort().join('  '));
