// 衬衫×裤子 交叉相交对：raw（= w2-dscan xs 口径，跨图元共位的缝边三角形也计入）与 adj（跨图元共焊接顶点的对跳过 = 只计真穿插）
// node tools/xs2.mjs <glb> <poses.json> <out.json>  （续跑；BUD 秒）
import fs from 'node:fs'; import { loadModel, skinAll, T, WA } from '../lib/rig.mjs'; import { topo } from '../lib/c2-lib.mjs'; import { countIsect } from '../lib/isect.mjs';
WA.on = true; WA.mode = 'sepa';
const [mf, pf, of] = process.argv.slice(2); const M = await loadModel(mf); const poses = JSON.parse(fs.readFileSync(pf, 'utf8'));
const TP1 = topo(M.P[1]), TP2 = topo(M.P[2]); const m = new Map(); let u = 0; const J = pi => { const X = M.P[pi].X, n = M.P[pi].pos.n, W = new Int32Array(n); for (let i = 0; i < n; i++) { const k = `${Math.round(X[3*i]*1e5)},${Math.round(X[3*i+1]*1e5)},${Math.round(X[3*i+2]*1e5)}`; let v = m.get(k); if (v === undefined) { v = u++; m.set(k, v); } W[i] = v; } return W; };
const W2 = J(2), W1 = J(1);
const R = fs.existsSync(of) ? JSON.parse(fs.readFileSync(of, 'utf8')) : {}; const t0 = Date.now(); const BUD = +(process.env.BUD || 1e9);
for (const P of [{ id: 'REST', q: {} }, ...poses]) { if (R[P.id]) continue; if ((Date.now() - t0) / 1000 > BUD) break; const L = {}; for (const [k, v] of Object.entries(P.q)) L[k] = new T.Quaternion(...v);
  const { out, W } = skinAll(M, L, P.p || [0, 0.9633, 0.0082], { mask: M.dqsMask, prims: [1, 2] }); const c = new T.Vector3().setFromMatrixPosition(W.pelvis).toArray();
  const raw = countIsect([{ X: out[2], ix: TP2.ix, Wd: TP2.Wd }, { X: out[1], ix: TP1.ix, Wd: TP1.Wd }], c, 0.34, { pairsOf: (a, b) => a !== b }).pairs;
  const adj = countIsect([{ X: out[2], ix: TP2.ix, Wd: W2 }, { X: out[1], ix: TP1.ix, Wd: W1 }], c, 0.34, { pairsOf: (a, b) => a !== b, crossAdj: true }).pairs;
  R[P.id] = { raw, adj }; fs.writeFileSync(of, JSON.stringify(R)); }
console.error(`${Object.keys(R).length}/${poses.length + 1}`);
