// 撕裂像素 → 世界点 → 最近蒙皮顶点（CPU 同页面）→ 静止坐标（沿前臂 d、绕轴角度）与权重
import fs from 'node:fs'; import { loadModel, skinAll, T, WA } from '../lib/rig.mjs';
const [tf, pf, id, vi, side] = process.argv.slice(2); const M = await loadModel('../offload-next3/models/r3.glb'); const P = JSON.parse(fs.readFileSync(pf)).find(p => p.id === id);
const pts = JSON.parse(fs.readFileSync(tf))[id][+vi].pts; WA.on = true; WA.mode = process.env.WAMODE || 'sepa'; if (!P.q || !Object.keys(P.q).length) WA.on = false;
const L = {}; for (const [k, v] of Object.entries(P.q)) L[k] = new T.Quaternion(...v); const { out, W: BW } = skinAll(M, L, [0, 0.9633, 0.0082], { mask: M.dqsMask, prims: [0, 4] });
const E = M.restW[side + 'Forearm'], H = M.restW[side + 'Hand']; const ax = H.clone().sub(E); const len = ax.length(); ax.normalize();
const Bi = BW[side + 'Forearm'].clone().invert(); for (const pi of [0, 4]) { const Y = out[pi]; const v = new T.Vector3(); for (let i = 0; i < Y.length / 3; i++) { v.set(Y[3*i], Y[3*i+1], Y[3*i+2]).applyMatrix4(Bi); Y[3*i] = v.x; Y[3*i+1] = v.y; Y[3*i+2] = v.z; } }
const hist = {}; const W = {}; for (const p of pts) { let best = 1e9, bi = -1, bp = -1; for (const pi of [0, 4]) { const Y = out[pi]; for (let i = 0; i < Y.length / 3; i++) { const d = (Y[3*i]-p[0])**2 + (Y[3*i+1]-p[1])**2 + (Y[3*i+2]-p[2])**2; if (d < best) { best = d; bi = i; bp = pi; } } }
  const X = M.P[bp].X; const v = new T.Vector3(X[3*bi], X[3*bi+1], X[3*bi+2]).sub(E); const d = v.dot(ax); const r = v.clone().sub(ax.clone().multiplyScalar(d)); const ang = Math.atan2(r.y, r.z * (side === 'left' ? 1 : -1)) * 180 / Math.PI;
  const k = `prim${bp} d${Math.round(d * 100)}cm ang${Math.round(ang / 15) * 15}`; hist[k] = (hist[k] || 0) + 1; if (!W[k]) { const w = []; for (let c = 0; c < 4; c++) if (M.P[bp].W.arr[4*bi+c]) w.push(M.R.names[M.P[bp].J.arr[4*bi+c]].replace(side, '') + ':' + M.P[bp].W.arr[4*bi+c].toFixed(2)); W[k] = w.join(' ') + ` dist ${(Math.sqrt(best)*1000).toFixed(1)}mm`; } }
for (const [k, n] of Object.entries(hist).sort((a, b) => b[1] - a[1])) console.log(n, k, W[k]);
