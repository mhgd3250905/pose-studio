// #3 诊断：腰缝（衬衫 prim1 × 裤 prim2 同位顶点）在各 morph 组上的增量是否一致
import { loadModel } from '../lib/rig.mjs';
const M = await loadModel(process.argv[2]); const jf = M.jf; const g = M.g;
const X1 = M.P[1].pos.arr, X2 = M.P[2].pos.arr; const m = new Map();
for (let i = 0; i < M.P[1].pos.n; i++) m.set(`${Math.round(X1[3*i]*1e5)},${Math.round(X1[3*i+1]*1e5)},${Math.round(X1[3*i+2]*1e5)}`, i);
const pairs = []; for (let j = 0; j < M.P[2].pos.n; j++) { const i = m.get(`${Math.round(X2[3*j]*1e5)},${Math.round(X2[3*j+1]*1e5)},${Math.round(X2[3*j+2]*1e5)}`); if (i != null) pairs.push([i, j]); }
console.log('shirt|pants 同位对', pairs.length, '精确相等', pairs.filter(([i,j])=>X1[3*i]===X2[3*j]&&X1[3*i+1]===X2[3*j+1]&&X1[3*i+2]===X2[3*j+2]).length);
const prims = g.json.meshes[0].primitives; const nT = prims[0].targets.length; const { readAccS: acc } = await import('../lib/rig.mjs');
const cache = {}; const rd = (pi, k) => { const a = prims[pi].targets[k].POSITION; return cache[a] ??= acc(g, a); };
const names = g.json.meshes[0].extras.targetNames; const bad = {};
for (let k = 0; k < nT; k++) { const A = rd(1, k), B = rd(2, k); let n = 0, mx = 0; const vs = new Set();
  for (const [i, j] of pairs) { const d = Math.hypot(A[3*i]-B[3*j], A[3*i+1]-B[3*j+1], A[3*i+2]-B[3*j+2]); if (d > 1e-7) { n++; vs.add(j); mx = Math.max(mx, d); } }
  if (n) bad[k] = { name: names[k], n, mxmm: +(mx*1000).toFixed(3), verts: [...vs] }; }
const all = new Set(Object.values(bad).flatMap(b => b.verts));
for (const [k, b] of Object.entries(bad)) console.log(k, b.name, b.n, b.mxmm);
console.log('不一致裤侧顶点', all.size, [...all].slice(0, 40).join(','));
