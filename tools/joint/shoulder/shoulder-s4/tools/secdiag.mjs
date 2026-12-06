// 截面诊断：姿势下沿当前上臂轴 s 处截面点，转回上臂骨局部系（与静止截面同系），按极角 24 扇区比较最大半径
import fs from 'node:fs'; import { loadModel, skinAll, T } from '../lib/rig.mjs';
const [mf, pf, pid, side='left'] = process.argv.slice(2); const M = await loadModel(mf); const P = JSON.parse(fs.readFileSync(pf)).find(p => p.id === pid);
const sg = side === 'left' ? 1 : -1; const prims = [0, 1];
function secPts(out, W, s) { const A = new T.Vector3().setFromMatrixPosition(W[side + 'UpperArm']), B = new T.Vector3().setFromMatrixPosition(W[side + 'Forearm']); const ax = B.clone().sub(A); const l = ax.length(); ax.normalize(); const p0 = A.clone().addScaledVector(ax, s * l);
  const Rinv = new T.Quaternion().setFromRotationMatrix(W[side + 'UpperArm']).invert(); const pts = []; const P0 = M.restW[side + 'UpperArm'];
  for (const pi of prims) { const p = M.P[pi]; const Y = out[pi]; const I = p.idx.arr; for (let t = 0; t < I.length; t += 3) { const vv = [I[t], I[t+1], I[t+2]]; if (!(sg * ((p.X[3*vv[0]] + p.X[3*vv[1]] + p.X[3*vv[2]]) / 3 - P0.x) > 0) ) {} const c0 = p.X[3*vv[0]]; if (!(sg * (c0 - P0.x) > 0)) continue;
    const d = vv.map(i => (Y[3*i]-p0.x)*ax.x + (Y[3*i+1]-p0.y)*ax.y + (Y[3*i+2]-p0.z)*ax.z); for (let e = 0; e < 3; e++) { const a = vv[e], b = vv[(e+1)%3]; if ((d[e] > 0) === (d[(e+1)%3] > 0)) continue; const k = d[e] / (d[e] - d[(e+1)%3]);
      const v = new T.Vector3(Y[3*a] + k*(Y[3*b]-Y[3*a]) - p0.x, Y[3*a+1] + k*(Y[3*b+1]-Y[3*a+1]) - p0.y, Y[3*a+2] + k*(Y[3*b+2]-Y[3*a+2]) - p0.z); if (v.length() > 0.075) continue; v.applyQuaternion(Rinv); pts.push([v, pi, a]); } } }
  return pts; }
function prof(pts) { const S = new Array(24).fill(0); const who = new Array(24).fill(''); for (const [v, pi] of pts) { const a = Math.atan2(v.z, v.y) * 180 / Math.PI; const k = Math.floor(((a + 360) % 360) / 15); const r = Math.hypot(v.y, v.z); if (r > S[k]) { S[k] = r; who[k] = pi; } } return [S, who]; }
const L0 = {}; const r0 = skinAll(M, {}, [0, 0.9633, 0.0082], { mask: M.dqsMask, prims });
const L = {}; for (const [k, v] of Object.entries(P.q)) L[k] = new T.Quaternion(...v); const r1 = skinAll(M, L, P.p || [0, 0.9633, 0.0082], { mask: M.dqsMask, prims });
for (const s of [0.15, 0.25, 0.4]) { const [a] = prof(secPts(r0.out, r0.W, s)); const [b, w] = prof(secPts(r1.out, r1.W, s)); console.log('s', s, '扇区(15°) 静止/姿势 mm：'); console.log(a.map((x, i) => `${i*15}:${(x*1000).toFixed(0)}/${(b[i]*1000).toFixed(0)}${w[i]}`).join(' ')); }
