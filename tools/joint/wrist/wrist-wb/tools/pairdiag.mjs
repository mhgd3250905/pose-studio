// 肘区相交对按两三角形的主骨分类：node tools/pairdiag.mjs poses.json id side
import fs from 'node:fs';
import { loadModel, skinAll, T, WA } from '../lib/rig.mjs';
import { countIsect } from '../lib/isect.mjs';
const [pf, id, side] = process.argv.slice(2); const M = await loadModel('../offload-next3/models/r3.glb'); const P = JSON.parse(fs.readFileSync(pf)).find(p => p.id === id);
const sg = side === 'left' ? 1 : -1; const p0 = M.P[0]; const I = p0.idx.arr; const ix = []; for (let t = 0; t < I.length; t += 3) if ((p0.X[3*I[t]] + p0.X[3*I[t+1]] + p0.X[3*I[t+2]]) * sg > 0) ix.push(I[t], I[t+1], I[t+2]);
const Wd = new Int32Array(p0.pos.n); { const m = new Map(); let u = 0; for (let i = 0; i < p0.pos.n; i++) { const k = `${Math.round(p0.X[3*i]*1e4)},${Math.round(p0.X[3*i+1]*1e4)},${Math.round(p0.X[3*i+2]*1e4)}`; let v = m.get(k); if (v === undefined) { v = u++; m.set(k, v); } Wd[i] = v; } }
const dom = i => { let b = -1, w = 0; for (let c = 0; c < 4; c++) if (p0.W.arr[4*i+c] > w) { w = p0.W.arr[4*i+c]; b = p0.J.arr[4*i+c]; } return M.R.names[b].replace(side, ''); };
const run = (L) => { const { out, W } = skinAll(M, L, [0, 0.9633, 0.0082], { mask: M.dqsMask, prims: [0] }); const c = new T.Vector3().setFromMatrixPosition(W[side + 'Forearm']).toArray();
  const ci = countIsect([{ X: out[0], ix: Uint32Array.from(ix), Wd }], c, 0.08); const rs = countIsect([{ X: p0.X, ix: Uint32Array.from(ix), Wd }], c, 0.08); const R = new Set(rs.hitPairs.map(([A, B]) => A.t + ':' + B.t));
  const H = {}; let n = 0; for (const [A, B] of ci.hitPairs) { if (R.has(A.t + ':' + B.t)) continue; const a = dom(ix[A.t]), b = dom(ix[B.t]); const k = [a, b].sort().join('×'); H[k] = (H[k] || 0) + 1; n++; } return [n, H]; };
const L0 = {}; for (const [k, v] of Object.entries(P.q)) L0[k] = new T.Quaternion(...v);
WA.on = false; console.log('base', JSON.stringify(run(Object.fromEntries(Object.entries(L0).map(([k, v]) => [k, v.clone()])))));
WA.on = true; WA.mode = 'sep'; console.log('sep ', JSON.stringify(run(Object.fromEntries(Object.entries(L0).map(([k, v]) => [k, v.clone()])))));
