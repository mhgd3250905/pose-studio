// 翻折边/局部相交定位：node tools/folddiag.mjs <glb> <poseId>
import fs from 'node:fs';
import { loadModel, skinAll, T } from './rig.mjs';
import { weld, countIsect } from './isect.mjs';
const [mf, pid] = process.argv.slice(2); const M = await loadModel(mf); const P = JSON.parse(fs.readFileSync('qa/sweep-poses.json')).find(p => p.id === pid);
const L = {}; for (const [k, v] of Object.entries(P.q)) L[k] = new T.Quaternion(...v);
const { out, W } = skinAll(M, L, [0, 0.9633, 0.0082], { mask: M.dqsMask, prims: [2] });
const p = M.P[2], X = out[2], R = p.X, ix = p.idx.arr, Wd = weld(R, p.pos.n);
const E = new Map(); for (let t = 0; t < ix.length; t += 3) for (let e = 0; e < 3; e++) { const a = Wd[ix[t + e]], b = Wd[ix[t + (e + 1) % 3]]; const k = a < b ? a * 1e6 + b : b * 1e6 + a; const l = E.get(k); if (l) l.push(t); else E.set(k, [t]); }
const fn = (X, t) => { const a = ix[t], b = ix[t + 1], c = ix[t + 2]; const u = [X[3*b]-X[3*a], X[3*b+1]-X[3*a+1], X[3*b+2]-X[3*a+2]], v = [X[3*c]-X[3*a], X[3*c+1]-X[3*a+1], X[3*c+2]-X[3*a+2]]; const n = [u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]]; const l = Math.hypot(...n) || 1; return n.map(x => x / l); };
const area = (X, t) => { const a = ix[t], b = ix[t + 1], c = ix[t + 2]; const u = [X[3*b]-X[3*a], X[3*b+1]-X[3*a+1], X[3*b+2]-X[3*a+2]], v = [X[3*c]-X[3*a], X[3*c+1]-X[3*a+1], X[3*c+2]-X[3*a+2]]; return Math.hypot(u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]) / 2; };
const cen = (X, t) => [0, 1, 2].map(c => (X[3 * ix[t] + c] + X[3 * ix[t + 1] + c] + X[3 * ix[t + 2] + c]) / 3);
const c0 = new T.Vector3().setFromMatrixPosition(W.pelvis);
const bins = {}; const nm = M.R.names;
for (const l of E.values()) { if (l.length !== 2) continue; const [t1, t2] = l; const cc = cen(X, t1); if (Math.hypot(cc[0]-c0.x, cc[1]-c0.y, cc[2]-c0.z) > 0.34) continue;
  const n1 = fn(X, t1), n2 = fn(X, t2); if (n1[0]*n2[0]+n1[1]*n2[1]+n1[2]*n2[2] > -0.5) continue; const m1 = fn(R, t1), m2 = fn(R, t2); if (m1[0]*m2[0]+m1[1]*m2[1]+m1[2]*m2[2] < 0.5) continue;
  const r = cen(R, t1); const key = `x${(r[0]*100/3|0)*3} y${(r[1]*100/3|0)*3} z${(r[2]*100/3|0)*3}`; bins[key] = (bins[key] || 0) + 1; }
console.log('fold bins (rest cm):', Object.entries(bins).sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, v]) => k + ':' + v).join('  '));
// 面积比分布（区域内）
const ar = []; let neg = 0; for (let t = 0; t < ix.length; t += 3) { const cc = cen(X, t); if (Math.hypot(cc[0]-c0.x, cc[1]-c0.y, cc[2]-c0.z) > 0.34) continue; const a0 = area(R, t); if (a0 < 1e-9) continue; const n0 = fn(R, t); ar.push(area(X, t) / a0); }
ar.sort((a, b) => a - b); console.log('area ratio p1/p5/p50', ar[ar.length * 0.01 | 0].toFixed(2), ar[ar.length * 0.05 | 0].toFixed(2), ar[ar.length >> 1].toFixed(2), 'n', ar.length);
