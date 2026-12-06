import { loadModel } from '../lib/rig.mjs';
const M = await loadModel(process.argv[2]); console.log('thighL', M.restW.leftThigh, 'pelvis', M.restW.pelvis, 'spineLower', M.restW.spineLower);
const m = new Map(); const p1 = M.P[1], p2 = M.P[2]; for (let i = 0; i < p2.pos.n; i++) m.set(`${Math.round(p2.X[3*i]*1e5)},${Math.round(p2.X[3*i+1]*1e5)},${Math.round(p2.X[3*i+2]*1e5)}`, i);
let n = 0, diff = 0, ys = []; for (let i = 0; i < p1.pos.n; i++) { const j = m.get(`${Math.round(p1.X[3*i]*1e5)},${Math.round(p1.X[3*i+1]*1e5)},${Math.round(p1.X[3*i+2]*1e5)}`); if (j === undefined) continue; n++; ys.push(p1.X[3*i+1]);
  const a = {}, b = {}; for (let c = 0; c < 4; c++) { a[p1.J.arr[4*i+c]] = (a[p1.J.arr[4*i+c]] || 0) + p1.W.arr[4*i+c]; b[p2.J.arr[4*j+c]] = (b[p2.J.arr[4*j+c]] || 0) + p2.W.arr[4*j+c]; }
  let d = 0; for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) d += Math.abs((a[k] || 0) - (b[k] || 0)); if (d > 1e-4) diff++; const k1 = M.dqsMask ? M.dqsMask(1, i) : 0, k2 = M.dqsMask ? M.dqsMask(2, j) : 0; if (Math.abs(k1 - k2) > 1e-6) diff += 1000; }
console.log('shirt verts colocated with pants', n, 'weight/dqs differ', diff, 'y range', Math.min(...ys).toFixed(3), Math.max(...ys).toFixed(3));
